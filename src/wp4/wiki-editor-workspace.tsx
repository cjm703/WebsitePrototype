import { useCallback, useMemo } from "react";
import { useParams } from "react-router";
import { WikiEditor as SharedWikiEditor } from "@wp4-editor/wiki";
import type { SitePage } from "../app/components/wiki-editor";
import { useWP4Cloud } from "./cloud-context";
import { EditorWorkspace } from "./editor-workspace";
import { publishWikiPage, readWikiDrafts, wikiPalette, writeWikiDraft } from "./editor-runtime/wiki";
import { WIKI_STUDIO, wikiArticlePath } from "./navigation";
import { EmptyState, SetupLink, type PageProps } from "./ui";

const startingMainPage = { title: "Main Page", url: "/wiki/main-page", description: "Campaign wiki" };
const articleLink = (articleId: string) => `/wp4${wikiArticlePath(articleId)}`;

export function WikiEditorWorkspace({ campaign, editMainPage = false }: Pick<PageProps, "campaign"> & { editMainPage?: boolean }) {
  const { entryId } = useParams();
  const { settings } = useWP4Cloud();
  const palette = useMemo(() => wikiPalette(settings.appearance), [settings.appearance]);
  const articleId = (editMainPage ? campaign.wikiMainPageId : entryId) || "new";
  const onPublish = useCallback((page: SitePage, expected?: string) => publishWikiPage(page, expected, editMainPage), [editMainPage]);
  const onReadDrafts = useCallback(() => readWikiDrafts<SitePage>(editMainPage), [editMainPage]);
  const onWriteDraft = useCallback((draftId: string, page: SitePage | null) => writeWikiDraft(draftId, page, editMainPage), [editMainPage]);
  if (articleId !== "new" && !campaign.lore.some(entry => entry.id === articleId)) {
    return <EmptyState title="Article not found"><SetupLink to={WIKI_STUDIO}>Open Wiki Studio</SetupLink></EmptyState>;
  }
  return <EditorWorkspace type="wiki">
    <SharedWikiEditor key={editMainPage ? "main-page" : articleId} articleId={articleId} studioPath={WIKI_STUDIO} palette={palette}
      startingArticle={editMainPage ? startingMainPage : undefined} articleLink={articleLink} onPublish={onPublish} onReadDrafts={onReadDrafts} onWriteDraft={onWriteDraft}/>
  </EditorWorkspace>;
}
