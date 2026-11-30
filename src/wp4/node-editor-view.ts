import { maxTreeZoom, minTreeZoom } from "./node-tree-layout.ts";

export type EditorView = { tree: string | null; zoom: Record<string, number> };

export function nodeEditorView(raw: unknown): EditorView {
  const saved = raw as Partial<EditorView> | null;
  const zoom = Object.fromEntries(Object.entries(saved?.zoom ?? {}).slice(0, 2000).filter(([tree, value]) =>
    tree.length <= 160 && typeof value === "number" && value >= minTreeZoom && value <= maxTreeZoom));
  return { tree: typeof saved?.tree === "string" && saved.tree.length <= 160 ? saved.tree : null, zoom };
}
