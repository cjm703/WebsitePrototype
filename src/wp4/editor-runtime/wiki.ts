import type { SitePage } from "../../app/components/wiki-editor";
import type { StoredImageAsset } from "../../app/components/types";
import { createDefaultBlock, getWikiBlockSearchText, normalizeWikiArticleBlocks, normalizeWikiCanvasSettings,
  WIKI_BLOCK_LAYOUT_VERSION, type WikiArticleBlock, type WikiArticleRevision } from "../../lib/wiki-article-blocks";
import { normalizeAppearance } from "../appearance";
import { DRAFT_PREFIX, SETTING, record } from "../cloud-model";
import { htmlSummary, type EditorDocument } from "../editor-model";
import { LORE_CATEGORIES, validWikiArticle, type Campaign, type Lore } from "../model";
import { articleBlocks, type WikiBlock } from "../wiki-blocks";
import { wikiDraftKey } from "../wiki-persistence";
import { legacyTextHtml, editorPlayers } from "./catalog";
import { editorCampaign, editorConnection, saveEditorChanges } from "./connection";

type Palette = Pick<SitePage, "bgColor" | "headerColor" | "accentColor" | "textColor" | "fontFamily">;
const articleStyle = { fontFamily: "Georgia, serif" };

export function wikiPalette(appearance: unknown): Palette {
  const settings = normalizeAppearance(record(appearance) ? appearance : undefined);
  const colors = settings[settings.mode];
  return { ...articleStyle, bgColor: colors.panel, headerColor: colors.panel, accentColor: colors.accent, textColor: colors.text };
}

const paletteNow = () => wikiPalette(editorConnection().read().cloud?.settings[SETTING.appearance]);
const currentDate = () => new Date().toISOString();

function oldBlock(block: WikiBlock, campaign: Campaign, rowStart: number): WikiArticleBlock {
  const kinds = { text: "richText", heading: "heading", image: "image", callout: "calloutPanel", table: "referenceTable",
    facts: "keyValueBox", spoiler: "spoilerBlock", links: "wikiLinksList", divider: "divider" } as const;
  const result = createDefaultBlock(kinds[block.type], rowStart);
  result.id = block.id;
  result.layout.colSpan = block.width === "half" ? 24 : 48;
  if (block.tone === "framed") result.appearance.borderStyle = "solid";
  if ("title" in block) result.title = block.title;
  if ("text" in block) result.html = legacyTextHtml(block.text);
  switch (block.type) {
    case "heading": result.headingLevel = block.level; break;
    case "image":
      result.imageStorageAssetId = block.imageId;
      result.imageUrl = campaign.images.find(image => image.id === block.imageId)?.source;
      result.imageAlt = block.alt;
      result.imageCaption = block.caption;
      break;
    case "spoiler": result.visibility.mode = "spoiler"; break;
    case "table": result.columns = block.columns; result.rows = block.rows; break;
    case "facts": result.items = block.facts; break;
    case "links": result.articleIds = block.articleIds; break;
    case "divider": result.dividerLabel = block.title; break;
  }
  return result;
}

export function asSitePage(article: Lore, campaign: Campaign, palette: Palette): SitePage {
  const stored = article.editorPage;
  if (stored) {
    const page = stored as unknown as SitePage;
    const images = new Map(campaign.images.map(image => [image.id, image.source]));
    return { ...page, ...(stored.wp4Theme ? palette : {}), blocks: page.blocks?.map(block => ({ ...block,
      imageUrl: block.imageStorageAssetId ? images.get(block.imageStorageAssetId) ?? block.imageUrl ?? "" : block.imageUrl })) };
  }
  const blocks = [...articleBlocks(article)];
  if (article.coverImageId) blocks.unshift({ id: `cover-${article.id}`, type: "image", imageId: article.coverImageId, alt: "", caption: "" });
  let rowStart = 1;
  const authored = blocks.map(block => {
    const result = oldBlock(block, campaign, rowStart);
    rowStart += result.layout.rowSpan;
    return result;
  });
  const createdAt = article.created ? `${article.created}T00:00:00.000Z` : undefined;
  const updatedAt = article.updated ? `${article.updated}T00:00:00.000Z` : undefined;
  return {
    ...palette, id: article.id, title: article.title, url: `/wiki/${encodeURIComponent(article.id)}`,
    description: article.summary || "", category: article.category, subtitle: article.subtitle || "", subcategories: [], dateAdded: article.created || "",
    createdAt, updatedAt, serverUpdatedAt: updatedAt, sections: [], body: "", marqueeText: "", footerText: "", headerAlign: "left",
    pageIcon: "book", pageIconUrl: "", bodyTitle: "", bodySubtitle: "", underConstruction: false,
    showHitCounter: false, showDividers: true, hitCount: 0, infobox: article.infobox || [], articleQuality: "start", tags: [],
    relatedArticleIds: article.relatedIds || [], seeAlso: [], disambiguationNote: "", references: [], lastEditSummary: "", panels: [],
    layoutVersion: WIKI_BLOCK_LAYOUT_VERSION, blocks: authored, canvasSettings: normalizeWikiCanvasSettings(),
    wikiTags: article.tagIds || [], wikiTagFields: {}, playerVisibility: {}, relationships: [],
  };
}

function storedSite(page: SitePage, palette: Palette) {
  const usesTheme = Object.keys(palette).every(key => page[key as keyof Palette] === palette[key as keyof Palette]);
  const blocks = page.blocks?.map(block => block.imageStorageAssetId ? { ...block, imageUrl: undefined } : block);
  return { ...page, wp4Theme: usesTheme, body: blocks?.length ? "" : page.body, panels: blocks?.length ? [] : page.panels, blocks };
}

function asLore(page: SitePage, campaign: Campaign, palette: Palette): Lore {
  const previous = campaign.lore.find(article => article.id === page.id);
  const category = LORE_CATEGORIES.find(category => category === page.category) ?? "Lore";
  const blocks = normalizeWikiArticleBlocks(page.blocks);
  const searchable = blocks.filter(block => block.visibility.mode === "visible").map(getWikiBlockSearchText).join("\n");
  return {
    ...previous, id: page.id, title: page.title.trim().slice(0, 160), category,
    summary: htmlSummary(page.description).slice(0, 500), subtitle: page.subtitle.slice(0, 200),
    body: searchable.slice(0, 50000), tagIds: [...new Set(page.wikiTags ?? [])], relatedIds: [...new Set(page.relatedArticleIds ?? [])],
    created: page.createdAt?.slice(0, 10) || previous?.created, updated: page.updatedAt?.slice(0, 10) || previous?.updated,
    editorPage: storedSite(page, palette),
  };
}

export async function publishWikiPage(input: SitePage, expected?: string, setMain = false) {
  const palette = paletteNow();
  await saveEditorChanges(campaign => {
    const prior = campaign.lore.find(article => article.id === input.id);
    if (prior && asSitePage(prior, campaign, palette).serverUpdatedAt !== expected || !prior && expected) {
      throw new Error("This article changed elsewhere. Reopen it before publishing your draft.");
    }
    const article = asLore({ ...input, serverUpdatedAt: currentDate() }, campaign, palette);
    const targets = new Set(article.relatedIds);
    const lore = campaign.lore.map(previous => {
      if (previous.id === article.id) return article;
      const peers = new Set(previous.relatedIds);
      const related = targets.has(previous.id);
      if (peers.has(article.id) === related) return previous;
      if (related) peers.add(article.id);
      else peers.delete(article.id);
      const relatedIds = [...peers];
      return { ...previous, relatedIds, editorPage: previous.editorPage && { ...previous.editorPage, relatedArticleIds: relatedIds } };
    });
    if (!prior) lore.push(article);
    return { ...campaign, lore, wikiMainPageId: setMain ? article.id : campaign.wikiMainPageId };
  });
  const campaign = editorCampaign();
  return { sites: campaign.lore.map(article => asSitePage(article, campaign, palette)) };
}

export async function writeWikiDraft(draftId: string, page: SitePage | null, mainPage = false) {
  const connection = editorConnection();
  const key = wikiDraftKey(draftId === "new" ? "" : draftId, mainPage && draftId === "new");
  const article = page && asLore(page, editorCampaign(), paletteNow());
  connection.setSetting(key, article && { article });
  await connection.saveNow();
}

export async function readWikiDrafts<T>(loadMain = false) {
  const campaign = editorCampaign();
  const palette = paletteNow();
  const settings = editorConnection().read().cloud?.settings ?? {};
  const drafts = Object.entries(settings).flatMap(([key, value]) => {
    if (!key.startsWith(DRAFT_PREFIX) || !record(value) || !validWikiArticle(value.article, true)) return [];
    const suffix = key.slice(DRAFT_PREFIX.length);
    const newKey = loadMain ? "main-page" : "new";
    const articleId = suffix === newKey ? "new" : suffix.startsWith("article:") ? value.article.id : "";
    return articleId ? [[articleId, asSitePage(value.article, campaign, palette)]] : [];
  });
  return Object.fromEntries(drafts) as Record<string, T>;
}

export function wikiImages(campaign: Campaign): StoredImageAsset[] {
  return campaign.images.map(image => {
    const details = campaign.editorLibrary?.wikiImageDetails?.[image.id] as Partial<StoredImageAsset> | undefined;
    return { createdAt: "", updatedAt: "", ...details, id: image.id, name: image.name, src: image.source };
  });
}

export function wikiBootstrap(campaign = editorCampaign(), dm = true) {
  const library = campaign.editorLibrary;
  const palette = paletteNow();
  const sites = campaign.lore.map(article => asSitePage(article, campaign, palette));
  const wikiTags = campaign.tags.map(tag => ({ ...tag, fields: tag.fields ?? [] }));
  if (!dm) return { sites, wikiTags, customPanelStyles: library?.wikiCustomPanelStyles ?? [] };
  const legacyRevisions: WikiArticleRevision<SitePage>[] = campaign.wikiVersions.map(version => ({
    id: version.id, pageId: version.articleId, createdAt: version.archivedAt, label: "Earlier WP4 revision", createdBy: "dm", source: "save",
    snapshot: asSitePage(version.article, campaign, palette),
  }));
  const revisions = library?.wikiRevisions?.map(revision => ({ ...revision,
    snapshot: record(revision.snapshot) && { ...revision.snapshot, blocks: (revision.snapshot.blocks as WikiArticleBlock[] | undefined)?.map(block => ({ ...block,
      imageUrl: campaign.images.find(image => image.id === block.imageStorageAssetId)?.source ?? block.imageUrl })) },
  }));
  return { sites, players: editorPlayers(campaign.characters), wikiTags, customPanelStyles: library?.wikiCustomPanelStyles ?? [],
    imageStorage: wikiImages(campaign), wikiBlockPresets: library?.wikiBlockPresets ?? [], wikiBlockStylePresets: library?.wikiBlockStylePresets ?? [],
    wikiTemplates: library?.wikiTemplates ?? [], wikiArticleRevisions: revisions ?? legacyRevisions };
}

export function saveWikiImageLibrary(images: StoredImageAsset[]) {
  return saveEditorChanges(campaign => {
    const original = new Map(campaign.images.map(image => [image.id, image]));
    const wikiImageDetails: Record<string, EditorDocument> = {};
    const converted = images.map(({ id, name, src, ...details }) => {
      wikiImageDetails[id] = details;
      return { id, name, source: src, credit: original.get(id)?.credit ?? "" };
    });
    return { ...campaign, images: converted, editorLibrary: { ...campaign.editorLibrary, wikiImageDetails } };
  });
}

export function saveWikiVersions(revisions: EditorDocument[]) {
  const palette = paletteNow();
  const stored = revisions.slice(0, 1000).map(revision => ({ ...revision,
    snapshot: record(revision.snapshot) ? storedSite(revision.snapshot as unknown as SitePage, palette) : revision.snapshot,
  }));
  return saveEditorChanges(campaign => ({ ...campaign, editorLibrary: { ...campaign.editorLibrary, wikiRevisions: stored } }));
}
