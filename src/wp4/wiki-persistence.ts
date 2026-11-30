import { putRecord } from "./campaign-model";
import { id, validWikiArticle, type Campaign, type Lore, type WikiVersion } from "./model";
import { articleBlocks } from "./wiki-blocks";

export const wikiHistoryLimit = 12;
export const emptyArticle = (): Lore => ({ id: "", title: "", category: "Lore", body: "" });
const draftKey = (articleId: string, mainPage: boolean) => {
  const name = mainPage ? "main-page" : articleId ? `article:${encodeURIComponent(articleId)}` : "new";
  return `wonderland-project-4:wiki-draft:v1:${name}`;
};

export function sameWikiContent(left: Lore, right: Lore) {
  const content = (article: Lore) => JSON.stringify([
    article.title, article.category, article.subtitle || "", article.summary || "",
    article.coverImageId || "", article.tagIds ?? [], article.relatedIds ?? [], article.infobox ?? [], articleBlocks(article),
  ]);
  return content(left) === content(right);
}

export function loadWikiDraft(storage: Pick<Storage, "getItem">, articleId: string, published: Lore[], mainPage = false) {
  try {
    const value = JSON.parse(storage.getItem(draftKey(articleId, mainPage)) || "null");
    if (!validWikiArticle(value?.article, true) || value.article.id !== articleId) return undefined;
    const version = published.find(row => row.id === (value.publishedId || articleId));
    if (version && sameWikiContent(value.article, version)) return undefined;
    return value.article;
  } catch {
    return undefined;
  }
}

export function saveWikiDraft(storage: Pick<Storage, "setItem">, article: Lore, { publishedId, mainPage = false }: {
  publishedId?: string; mainPage?: boolean;
} = {}) {
  storage.setItem(draftKey(article.id, mainPage), JSON.stringify({ article, publishedId }));
}

export function removeWikiDraft(storage: Pick<Storage, "removeItem">, articleId: string, mainPage = false) {
  storage.removeItem(draftKey(articleId, mainPage));
}

export function publishWikiArticle(campaign: Campaign, article: Lore): Campaign {
  const previous = campaign.lore.find(row => row.id === article.id);
  if (!previous || sameWikiContent(previous, article)) return { ...campaign, lore: putRecord(campaign.lore, article) };
  const version: WikiVersion = { id: id(), articleId: article.id, archivedAt: new Date().toISOString(), article: previous };
  let count = 0;
  const history = [version, ...campaign.wikiVersions].filter(row => row.articleId !== article.id || ++count <= wikiHistoryLimit);
  return { ...campaign, lore: putRecord(campaign.lore, article), wikiVersions: history.slice(0, 2000) };
}
