import { editorProfile } from "./connection";

// Compatibility for the editor's in-memory fallbacks. Authoritative drafts,
// templates and editor records are loaded and saved through the API adapter.
const workingValues = new Map<string, string>();

export function safeGetItem(key: string) {
  if (key === "inet-user-id") return editorProfile();
  return workingValues.get(key) ?? null;
}

export function safeGetJson<T>(key: string, fallback: T): T {
  try { return JSON.parse(safeGetItem(key) ?? "null") ?? fallback; }
  catch { return fallback; }
}

export function safeSetJson(key: string, value: unknown) {
  workingValues.set(key, JSON.stringify(value));
}

export function safeRemoveItem(key: string) {
  workingValues.delete(key);
}

export function clearEditorWorkingValues() {
  workingValues.clear();
}
