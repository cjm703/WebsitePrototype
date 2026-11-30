import { InetPage } from "@wp4-editor/article";
import { EditorWorkspace } from "./editor-workspace";

export function WikiReaderWorkspace({ articleId, embedded = false }: { articleId: string; embedded?: boolean }) {
  return <EditorWorkspace type="article">
    <InetPage key={articleId} articleId={articleId} siteName="WP4" embedded={embedded}/>
  </EditorWorkspace>;
}
