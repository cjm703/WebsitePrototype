import { useState } from "react";
import { DMTagsSection } from "@wp4-editor/tags";
import { EditorWorkspace } from "./editor-workspace";
import { Notice } from "./ui";

export function TagEditorWorkspace() {
  const [error, setError] = useState<string | null>(null);
  return <EditorWorkspace type="tags">
    {error && <Notice>{error}</Notice>}
    <DMTagsSection editorTagsOnly onError={setError}/>
  </EditorWorkspace>;
}
