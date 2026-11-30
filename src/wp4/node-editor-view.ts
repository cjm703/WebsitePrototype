import { maxTreeZoom, minTreeZoom } from "./node-tree-layout";

const key = "wonderland-project-4:node-editor-view:v1";
type EditorView = { tree: string | null; zoom: Record<string, number> };

export function loadNodeEditorView(): EditorView {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) ?? "null");
    const zoom = Object.fromEntries(Object.entries(saved?.zoom ?? {}).filter(([, value]) =>
      typeof value === "number" && value >= minTreeZoom && value <= maxTreeZoom)) as Record<string, number>;
    return { tree: typeof saved?.tree === "string" ? saved.tree : null, zoom };
  } catch {
    return { tree: null, zoom: {} };
  }
}

export function saveNodeEditorView(view: EditorView) {
  try { window.localStorage.setItem(key, JSON.stringify(view)); }
  catch { /* View preferences are optional when browser storage is unavailable. */ }
}
