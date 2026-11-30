import { WIKI, wikiArticlePath } from "../navigation";

export function getWikiArticlePath(_publicPage: boolean, articleId: string) {
  return wikiArticlePath(articleId);
}

export const getWikiRootPath = (_publicPage: boolean) => WIKI;
export function getWikiSearchPath(_publicPage: boolean, search = "") {
  const params = new URLSearchParams(search);
  params.set("shelf", "Browse");
  if (params.has("wikiTag")) {
    params.set("tag", params.get("wikiTag")!);
    params.delete("wikiTag");
  }
  return `${WIKI}?${params}`;
}
export const getAuthenticatedPath = (_publicPage: boolean, path: string) => path;
