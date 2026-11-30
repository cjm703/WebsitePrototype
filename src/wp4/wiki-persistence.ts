import { putRecord } from "./campaign-model";
import { id, validWikiArticle, type Campaign, type Lore, type WikiVersion } from "./model";
import { articleBlocks } from "./wiki-blocks";
import { DRAFT_PREFIX, record } from "./cloud-model";

export const wikiHistoryLimit = 12;
export const emptyArticle = (): Lore => ({ id: "", title: "", category: "Lore", body: "" });
export const wikiDraftKey = (articleId: string, mainPage = false) => {
  const name = mainPage ? "main-page" : articleId ? `article:${encodeURIComponent(articleId)}` : "new";
  return DRAFT_PREFIX + name;
};

export function sameWikiContent(left: Lore, right: Lore) {
  const content = (article: Lore) => JSON.stringify([
    article.title, article.category, article.subtitle || "", article.summary || "",
    article.coverImageId || "", article.tagIds ?? [], article.relatedIds ?? [], article.infobox ?? [], articleBlocks(article),
  ]);
  return content(left) === content(right);
}

export function recoverWikiDraft(value: unknown, articleId: string, published: Lore[]) {
  if (!record(value) || !validWikiArticle(value.article, true) || value.article.id !== articleId) return undefined;
  const version = published.find(row => row.id === (value.publishedId || articleId));
  return version && sameWikiContent(value.article, version) ? undefined : value.article;
}

export function publishWikiArticle(campaign: Campaign, article: Lore): Campaign {
  const previous = campaign.lore.find(row => row.id === article.id);
  if (!previous || sameWikiContent(previous, article)) return { ...campaign, lore: putRecord(campaign.lore, article) };
  const version: WikiVersion = { id: id(), articleId: article.id, archivedAt: new Date().toISOString(), article: previous };
  let count = 0;
  const history = [version, ...campaign.wikiVersions].filter(row => row.articleId !== article.id || ++count <= wikiHistoryLimit);
  return { ...campaign, lore: putRecord(campaign.lore, article), wikiVersions: history.slice(0, 2000) };
}
