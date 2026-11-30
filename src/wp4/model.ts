import { newExtras, parseExtras, type CampaignExtras } from "./campaign-model.ts";
import { validWikiBlocks, validWikiFacts, type WikiBlock, type WikiFact } from "./wiki-blocks.ts";
import { validWikiWorkspacePage, validEditorLibrary, type EditorDocument, type EditorLibrary } from "./editor-model.ts";
import { isHeraldicMark, type HeraldicMarkId } from "./heraldry.ts";

export const STORAGE_KEY = "wonderland-project-4:campaign:v1";
export const ATTRIBUTES = ["STR", "AGI", "CON", "KNOW", "WIS", "WILL"] as const;
export const PROFILE_SUBTITLE_LIMIT = 160;
export type Character = {
  id: string; name: string; ancestry: string; calling: string; level: number;
  profileSubtitle?: string;
  heraldicMark?: HeraldicMarkId;
  hp: number; maxHp: number; armor: number; stats: Record<typeof ATTRIBUTES[number], number>;
  inventory: string; abilities: string; notes: string;
  wounds?: number; maxWounds?: number; tempHp?: number; reduction?: number;
  movement?: string; fatigue?: number; maxFatigue?: number;
};
export type Quest = { id: string; title: string; body: string; reward: string; status: "Rumor" | "Active" | "Completed" };
export const LORE_CATEGORIES = ["Lore", "People", "Factions", "Items", "Rules"] as const;
export type Lore = {
  id: string; title: string; category: typeof LORE_CATEGORIES[number]; body: string;
  subtitle?: string; summary?: string; tagIds?: string[]; relatedIds?: string[]; created?: string; updated?: string;
  coverImageId?: string; infobox?: WikiFact[]; blocks?: WikiBlock[];
  editorPage?: EditorDocument;
};
export type WikiVersion = { id: string; articleId: string; archivedAt: string; article: Lore };
export type Place = { id: string; name: string; kind: string; notes: string; x: number; y: number; mapId?: string; layerId?: string; loreId?: string };
export type Session = { id: string; title: string; date: string; body: string };
export type Combatant = { id: string; name: string; initiative: number; hp: number; maxHp: number; characterId?: string };
export type Campaign = CampaignExtras & {
  format: "wp4"; version: 1; name: string; characters: Character[]; archivedCharacters: Character[]; quests: Quest[];
  lore: Lore[]; wikiVersions: WikiVersion[]; places: Place[]; sessions: Session[];
  dmProfileSubtitle?: string; wikiMainPageId?: string;
  editorLibrary?: EditorLibrary;
  encounter: { round: number; activeId: string | null; combatants: Combatant[] };
};

export function newCampaign(): Campaign {
  return {
    ...newExtras(),
    format: "wp4", version: 1, name: "New campaign", characters: [], archivedCharacters: [], quests: [],
    lore: [], wikiVersions: [], places: [], sessions: [], encounter: { round: 1, activeId: null, combatants: [] },
  };
}

export function id() { return crypto.randomUUID(); }
export function newCharacter(): Character {
  return { id: id(), name: "", ancestry: "", calling: "", level: 1, hp: 10, maxHp: 10, armor: 10,
    stats: { STR: 10, AGI: 10, CON: 10, KNOW: 10, WIS: 10, WILL: 10 }, inventory: "", abilities: "", notes: "" };
}

export function profileSubtitle(campaign: Campaign, profileId: string) {
  if (profileId === "dm") return campaign.dmProfileSubtitle?.trim() || "Campaign setup and player management";
  const character = campaign.characters.find(row => row.id === profileId);
  return character ? character.profileSubtitle?.trim() || [character.ancestry, character.calling, `Level ${character.level}`].filter(Boolean).join(" · ") : "";
}

export function initiativeOrder(combatants: Combatant[]) {
  return [...combatants].sort((a, b) => b.initiative - a.initiative || a.id.localeCompare(b.id));
}

export function nextTurn(encounter: Campaign["encounter"]): Campaign["encounter"] {
  const order = initiativeOrder(encounter.combatants);
  if (!order.length) return { ...encounter, activeId: null };
  const current = order.findIndex((row) => row.id === encounter.activeId);
  const next = (current + 1) % order.length;
  return { ...encounter, activeId: order[next].id, round: encounter.round + (current >= 0 && next === 0 ? 1 : 0) };
}

const object = (value: unknown): value is Record<string, any> => !!value && typeof value === "object" && !Array.isArray(value);
const string = (value: unknown, max = 50000) => typeof value === "string" && value.length <= max;
const validProfileSubtitle = (value: unknown) => value === undefined || string(value, PROFILE_SUBTITLE_LIMIT);
const reference = (value: unknown) => value === undefined || string(value, 100);
const references = (value: unknown) => value === undefined || Array.isArray(value) && value.length <= 2000 && value.every(entry => string(entry, 100));

export function validWikiArticle(value: unknown, draft = false): value is Lore {
  if (!object(value)) return false;
  const row = value;
  return string(row.id, 100) && string(row.title, 160) && (draft || !!row.id && !!row.title.trim()) &&
    LORE_CATEGORIES.includes(row.category) && string(row.body) &&
    (row.subtitle === undefined || string(row.subtitle, 200)) && (row.summary === undefined || string(row.summary, 500)) &&
    references(row.tagIds) && references(row.relatedIds) && reference(row.coverImageId) &&
    (row.created === undefined || string(row.created, 10)) && (row.updated === undefined || string(row.updated, 10)) &&
    (row.infobox === undefined || validWikiFacts(row.infobox)) && (row.blocks === undefined || validWikiBlocks(row.blocks)) &&
    (row.editorPage === undefined || validWikiWorkspacePage(row.editorPage, row.id));
}

// Imports are deliberately strict so an original-site export, malformed file,
// or partially valid backup cannot replace a working WP4 campaign.
export function parseCampaign(input: unknown): Campaign {
  const fail = () => { throw new Error("This is not a valid WP4 version 1 backup. Your campaign has not been changed."); };
  const number = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
  const integer = (value: unknown, min: number, max: number) => number(value, min, max) && Number.isInteger(value);
  const rows = (value: unknown, validate: (row: Record<string, any>) => boolean) => {
    if (!Array.isArray(value) || value.length > 2000) return false;
    const ids = new Set<string>();
    return value.every(row => {
      if (!object(row) || !string(row.id, 100) || !row.id || ids.has(row.id) || !validate(row)) return false;
      ids.add(row.id); return true;
    });
  };
  if (!object(input) || input.format !== "wp4" || input.version !== 1 || !string(input.name, 120) || !input.name.trim() || !validProfileSubtitle(input.dmProfileSubtitle)) return fail();
  if (input.editorLibrary !== undefined && !validEditorLibrary(input.editorLibrary)) return fail();
  const character = (r: Record<string, any>) => string(r.name, 120) && !!r.name.trim() && string(r.ancestry, 120) && string(r.calling, 120) && integer(r.level, 1, 100) && integer(r.hp, 0, r.maxHp) && integer(r.maxHp, 1, 9999) && integer(r.armor, 0, 999) && object(r.stats) && ATTRIBUTES.every(key => integer(r.stats[key], 0, 99)) && string(r.inventory) && string(r.abilities) && string(r.notes) &&
    validProfileSubtitle(r.profileSubtitle) && (r.heraldicMark === undefined || isHeraldicMark(r.heraldicMark)) &&
    (r.maxWounds === undefined || integer(r.maxWounds, 0, 9999)) && (r.wounds === undefined || integer(r.wounds, 0, r.maxWounds ?? 9999)) &&
    (r.tempHp === undefined || integer(r.tempHp, 0, 9999)) && (r.reduction === undefined || integer(r.reduction, 0, 999)) &&
    (r.movement === undefined || string(r.movement, 120)) && (r.maxFatigue === undefined || integer(r.maxFatigue, 0, 9999)) &&
    (r.fatigue === undefined || integer(r.fatigue, 0, r.maxFatigue ?? 9999));
  if (!rows(input.characters, character) || input.archivedCharacters !== undefined && !rows(input.archivedCharacters, character)) return fail();
  const activeCharacterIds = new Set(input.characters.map((row: Character) => row.id));
  if (input.archivedCharacters?.some((row: Character) => activeCharacterIds.has(row.id))) return fail();
  if (!rows(input.quests, r => string(r.title, 160) && !!r.title.trim() && string(r.body) && string(r.reward, 500) && ["Rumor", "Active", "Completed"].includes(r.status))) return fail();
  if (!rows(input.lore, r => validWikiArticle(r))) return fail();
  if (input.wikiMainPageId !== undefined && !input.lore.some((row: Lore) => row.id === input.wikiMainPageId)) return fail();
  if (input.wikiVersions !== undefined && !rows(input.wikiVersions, row => string(row.archivedAt, 30) && /^\d{4}-\d{2}-\d{2}T/.test(row.archivedAt) &&
    Number.isFinite(Date.parse(row.archivedAt)) && validWikiArticle(row.article) && row.article.id === row.articleId)) return fail();
  if (!rows(input.places, r => string(r.name, 120) && !!r.name.trim() && string(r.kind, 120) && string(r.notes) &&
    number(r.x, 5, 95) && number(r.y, 8, 92) && reference(r.mapId) && reference(r.layerId) && reference(r.loreId))) return fail();
  if (!rows(input.sessions, r => string(r.title, 160) && !!r.title.trim() && string(r.date, 10) && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && !Number.isNaN(Date.parse(r.date)) && string(r.body))) return fail();
  if (!object(input.encounter) || !integer(input.encounter.round, 1, 1000000) || !rows(input.encounter.combatants, r => string(r.name, 120) && !!r.name.trim() && integer(r.initiative, -99, 999) && integer(r.hp, 0, r.maxHp) && integer(r.maxHp, 1, 9999))) return fail();
  if (input.encounter.activeId !== null && !input.encounter.combatants.some((r: Combatant) => r.id === input.encounter.activeId)) return fail();
  return { archivedCharacters: [], wikiVersions: [], ...structuredClone(input), ...parseExtras(input) } as Campaign;
}
