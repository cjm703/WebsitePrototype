import { editorObject, htmlSummary, type EditorDocument } from "./editor-model.ts";
import type { Lore } from "./model.ts";

export function wikiVisibility(article: Lore, profileId: string) {
  const overrides = article.editorPage?.playerVisibility;
  const mode = editorObject(overrides) && overrides[profileId];
  return mode === "hidden" || mode === "spoiler" ? mode : "visible";
}

const records = (value: unknown) => Array.isArray(value) ? value.filter(editorObject) : undefined;
const ids = (value: unknown, visible: Set<string>) => Array.isArray(value) ? value.filter(id => typeof id === "string" && visible.has(id)) : undefined;
const allowed = (record: EditorDocument, profileId: string) => record.mode !== "hidden" || !Array.isArray(record.assignedTo) ||
  !record.assignedTo.length || record.assignedTo.includes(profileId) || record.assignedTo.includes("all");

function visibleSubcategories(value: unknown, visible: Set<string>): EditorDocument[] | undefined {
  return records(value)?.flatMap(entry => entry.type === "article" ? (typeof entry.articleId === "string" && visible.has(entry.articleId) ? [entry] : []) :
    [{ ...entry, children: visibleSubcategories(entry.children, visible) ?? [] }]);
}

export function wikiForPlayer(articles: Lore[], profileId: string): Lore[] {
  const modes = new Map(articles.map(article => [article.id, wikiVisibility(article, profileId)]));
  const visible = new Set(articles.filter(article => modes.get(article.id) === "visible").map(article => article.id));
  return articles.flatMap(article => {
    const mode = modes.get(article.id);
    if (mode === "hidden") return [];
    const page = article.editorPage;
    if (!page) return [{ ...article, relatedIds: ids(article.relatedIds, visible), blocks: article.blocks?.map(block =>
      block.type === "links" ? { ...block, articleIds: ids(block.articleIds, visible) ?? [] } : block) }];

    const blocks = records(page.blocks)?.filter(block => !editorObject(block.visibility) || allowed(block.visibility, profileId)).map(block => ({
      ...block, articleIds: ids(block.articleIds, visible),
      visibility: editorObject(block.visibility) ? { ...block.visibility,
        assignedTo: Array.isArray(block.visibility.assignedTo) && block.visibility.assignedTo.length
          ? block.visibility.assignedTo.includes(profileId) || block.visibility.assignedTo.includes("all") ? [profileId] : ["restricted"]
          : [],
      } : block.visibility,
    }));
    const panels = records(page.panels)?.filter(panel => allowed({ mode: panel.visibilityMode, assignedTo: panel.assignedTo }, profileId));
    const relationships = records(page.relationships)?.filter(row => typeof row.targetArticleId === "string" && visible.has(row.targetArticleId));
    return [{
      ...article, relatedIds: ids(article.relatedIds, visible), blocks: undefined,
      body: mode === "spoiler" ? "" : (blocks ?? []).filter(block => !editorObject(block.visibility) || block.visibility.mode === "visible")
        .map(block => [block.title, block.subtitle, htmlSummary(typeof block.html === "string" ? block.html : ""), block.imageCaption].filter(entry => typeof entry === "string").join(" "))
        .join("\n").slice(0, 50000),
      summary: mode === "spoiler" ? "" : article.summary, subtitle: mode === "spoiler" ? "" : article.subtitle,
      editorPage: { ...page, blocks, panels, relationships, playerVisibility: mode === "spoiler" ? { [profileId]: mode } : {},
        relatedArticleIds: ids(page.relatedArticleIds, visible), subcategories: visibleSubcategories(page.subcategories, visible),
        body: Array.isArray(page.blocks) ? "" : page.body },
    }];
  });
}

export function wikiImageIds(articles: Lore[]) {
  return articles.flatMap(article => [article.coverImageId,
    ...(article.blocks ?? []).flatMap(block => block.type === "image" ? [block.imageId] : []),
    ...(records(article.editorPage?.blocks) ?? []).map(block => typeof block.imageStorageAssetId === "string" ? block.imageStorageAssetId : undefined),
  ]);
}
