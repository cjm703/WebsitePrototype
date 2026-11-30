import type { LevelCategory, PlayerMagicList, TagDefinition } from "../app/components/types.tsx";

export type EditorFields = { html: string; tags: string[]; fields: Record<string, string>; everyone?: boolean };
export type ItemEditorFields = EditorFields & {
  weightTier?: "S" | "M" | "L" | "XL" | "Custom";
  locked?: boolean;
  duplicatedFrom?: string;
};
export type CardPlacements = { magic: PlayerMagicList[]; levels: LevelCategory[] };
export type EditorDocument = Record<string, unknown>;
export type EditorLibrary = {
  itemTags?: TagDefinition[];
  cardTags?: TagDefinition[];
  placements?: Record<string, CardPlacements>;
  wikiTemplates?: EditorDocument[];
  wikiBlockPresets?: EditorDocument[];
  wikiBlockStylePresets?: EditorDocument[];
  wikiCustomPanelStyles?: EditorDocument[];
  wikiImageDetails?: Record<string, EditorDocument>;
  wikiRevisions?: EditorDocument[];
};

export const editorObject = (value: unknown): value is EditorDocument => !!value && typeof value === "object" && !Array.isArray(value);
const editorString = (value: unknown, length: number) => typeof value === "string" && value.length <= length;
const stringList = (value: unknown, max = 500) => Array.isArray(value) && value.length <= max && value.every(entry => editorString(entry, 160));

export function validEditorFields(value: unknown): value is EditorFields {
  return editorObject(value) && editorString(value.html, 500000) && stringList(value.tags) && editorObject(value.fields) &&
    (value.everyone === undefined || typeof value.everyone === "boolean") &&
    Object.keys(value.fields).length <= 500 && Object.values(value.fields).every(entry => editorString(entry, 250000));
}

export function validItemEditorFields(value: unknown): value is ItemEditorFields {
  if (!editorObject(value)) return false;
  return (value.weightTier === undefined || ["S", "M", "L", "XL", "Custom"].includes(String(value.weightTier))) &&
    (value.locked === undefined || typeof value.locked === "boolean") &&
    (value.duplicatedFrom === undefined || editorString(value.duplicatedFrom, 160)) && validEditorFields(value);
}

// Workspace records are owned by the shared editors, including layouts and
// templates with nested fields. Bound their size and accept JSON values only.
export function validEditorDocument(value: unknown): value is EditorDocument {
  if (!editorObject(value)) return false;
  let remaining = 1000000;
  function valid(entry: unknown, depth: number): boolean {
    if (depth > 22 || --remaining < 0) return false;
    if (typeof entry === "string") return (remaining -= entry.length) >= 0;
    if (entry == null || typeof entry === "boolean") return true;
    if (typeof entry === "number") return Number.isFinite(entry);
    if (Array.isArray(entry)) return entry.length <= 5000 && entry.every(child => valid(child, depth + 1));
    return editorObject(entry) && Object.keys(entry).length <= 5000 && Object.entries(entry).every(([key, child]) =>
      key.length <= 180 && !["__proto__", "prototype", "constructor"].includes(key) && valid(child, depth + 1));
  }
  return valid(value, 0);
}

export function validWikiWorkspacePage(value: unknown, id: string): value is EditorDocument {
  if (!validEditorDocument(value) || value.id !== id) return false;
  const keys = ["title", "url", "description", "category", "subtitle", "body", "dateAdded", "bgColor", "headerColor", "accentColor", "textColor", "fontFamily"];
  return keys.every(key => editorString(value[key], 500000)) &&
    ["blocks", "panels", "sections"].every(key => value[key] === undefined || Array.isArray(value[key]) && value[key].every(editorObject)) &&
    (value.playerVisibility === undefined || editorObject(value.playerVisibility) && Object.values(value.playerVisibility).every(mode =>
      mode === "visible" || mode === "spoiler" || mode === "hidden"));
}

const documentList = (value: unknown) => Array.isArray(value) && value.length <= 1000 && value.every(validEditorDocument);

export function validEditorLibrary(value: unknown): value is EditorLibrary {
  if (!editorObject(value)) return false;
  const { itemTags, cardTags, placements, wikiTemplates, wikiBlockPresets, wikiBlockStylePresets, wikiCustomPanelStyles, wikiImageDetails, wikiRevisions } = value;
  const tagList = (entries: unknown) => documentList(entries) && (entries as TagDefinition[]).every(tag =>
    editorString(tag.id, 160) && editorString(tag.name, 160) && editorString(tag.description, 5000) && Array.isArray(tag.fields) && tag.fields.every(field =>
      editorObject(field) && editorString(field.id, 160) && editorString(field.name, 160)));
  const docGroups = [wikiTemplates, wikiBlockPresets, wikiBlockStylePresets, wikiCustomPanelStyles, wikiRevisions];
  return [itemTags, cardTags].every(tags => tags === undefined || tagList(tags)) && docGroups.every(group => group === undefined || documentList(group)) &&
    (wikiImageDetails === undefined || editorObject(wikiImageDetails) && Object.keys(wikiImageDetails).length <= 5000 && Object.values(wikiImageDetails).every(validEditorDocument)) &&
    (placements === undefined || editorObject(placements) && Object.keys(placements).length <= 2000 && Object.values(placements).every(entry => {
      if (!editorObject(entry) || !documentList(entry.magic) || !documentList(entry.levels)) return false;
      return (entry.magic as PlayerMagicList[]).every(list => editorString(list.id, 160) && editorString(list.name, 160) &&
        editorObject(list.tiers) && ["cantrip", "1", "2", "3", "4", "5", "6", "7", "8"].every(tier => stringList(list.tiers[tier as keyof typeof list.tiers])) &&
        (list.learnedCardIds === undefined || stringList(list.learnedCardIds))) && (entry.levels as LevelCategory[]).every(level =>
        editorString(level.id, 160) && editorString(level.name, 160) && (level.cardIds === undefined || stringList(level.cardIds)) &&
        (level.cardEntries === undefined || Array.isArray(level.cardEntries) && level.cardEntries.every(row =>
          editorObject(row) && editorString(row.cardId, 160) && typeof row.showInCards === "boolean")));
    }));
}

export function htmlSummary(html: string) {
  return html.replace(/<(?:br\s*\/?|\/(?:p|div|li|h[1-6]|tr))>/gi, "\n").replace(/<[^>]*>/g, "")
    .replace(/&(?:amp|lt|gt|quot|apos|#39|nbsp);/g, entity => ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&#39;": "'", "&nbsp;": " " })[entity] ?? entity)
    .trim().slice(0, 50000);
}
