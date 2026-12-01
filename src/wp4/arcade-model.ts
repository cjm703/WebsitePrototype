import type { DisplayMode, ModeColors } from "./appearance.ts";
import type { HeraldicMarkId } from "./heraldry.ts";
import type { SoundSlot } from "../lib/sound-definition.ts";
import type { Campaign } from "./model.ts";

export const arcadeGames = [
  { id: "snake", title: "Snake", description: "Collect food and keep the snake from hitting the walls or its tail.", rate: 2 },
  { id: "runner", title: "Alien Cat Runner", description: "Jump over obstacles and see how far you can run.", rate: 100 },
  { id: "partycolor", title: "Party Color", description: "Draw on a saved pixel canvas.", rate: 0 },
  { id: "osu", title: "Rhythm Circles", description: "Hit circles in time and build a combo.", rate: 500 },
  { id: "bossfight", title: "Boss Fight", description: "Dodge attacks and choose how to finish the fight.", rate: 50 },
  { id: "doodlejump", title: "Doodle Jump", description: "Jump between platforms and climb as high as you can.", rate: 200 },
  { id: "memory", title: "Rune memory", description: "Find the eight matching pairs.", rate: 100 },
  { id: "highlow", title: "High or low", description: "Guess which half of a d20 the next roll will land in.", rate: 3 },
] as const;
export type ArcadeGameId = (typeof arcadeGames)[number]["id"];

export const arcadeOptions = ["runner-volume", "rhythm-volume", "bossfight-muted", "bossfight-volume"] as const;
export type ArcadeOption = (typeof arcadeOptions)[number];
export type ArcadeState = {
  hiddenGames: string[];
  credits: number;
  owned: string[];
  partyColor: { canvasData: string; prompt: string };
  options: Partial<Record<ArcadeOption, string>>;
};

export const MAX_ARCADE_CREDITS = 1_000_000;
export const MAX_PARTY_CANVAS = 400_000;
export const partyCanvas = (value: unknown): value is string => typeof value === "string" &&
  (value === "" || value.length <= MAX_PARTY_CANVAS && /^data:image\/png;base64,iVBORw0KGgo[a-z0-9+/]*={0,2}$/i.test(value));
export function arcadeOption(key: ArcadeOption, value: unknown): value is string {
  return typeof value === "string" && (key === "bossfight-muted" ? value === "true" || value === "false" :
    /^\d{1,3}$/.test(value) && Number(value) <= 100);
}
export function newArcade(): ArcadeState {
  return { hiddenGames: [], credits: 0, owned: [], partyColor: { canvasData: "", prompt: "" }, options: {} };
}

type ProductBase = { id: string; name: string; price: number | null };
export type ArcadeProduct = ProductBase & (
  | { type: "Colors"; color: string }
  | { type: "Palettes"; colors: Record<DisplayMode, ModeColors> }
  | { type: "Marks"; mark: HeraldicMarkId }
  | { type: "Sounds"; slot: SoundSlot; sound: string }
);

export const arcadeProducts: ArcadeProduct[] = [
  { id: "russet", name: "Russet", type: "Colors", color: "#9d5639", price: 12 },
  { id: "verdigris", name: "Verdigris", type: "Colors", color: "#518476", price: 12 },
  { id: "elderberry", name: "Elderberry", type: "Colors", color: "#643d51", price: 12 },
  { id: "saffron", name: "Saffron", type: "Colors", color: "#c28c35", price: 12 },
  { id: "winter-branches", name: "Winter Branches", type: "Palettes", price: 30, colors: {
    light: { background: "#3d4543", panel: "#efead9", text: "#293733", accent: "#674149" },
    dark: { background: "#171c1e", panel: "#2b3030", text: "#eee5d6", accent: "#dfaaa9" },
  } },
  { id: "printers-ink", name: "Printer’s Ink", type: "Palettes", price: 30, colors: {
    light: { background: "#3f3b33", panel: "#f0e8d3", text: "#332e26", accent: "#783c32" },
    dark: { background: "#1b1916", panel: "#2d2822", text: "#f1e6d4", accent: "#dfaa93" },
  } },
  { id: "glazed-tile", name: "Glazed Tiles", type: "Palettes", price: 30, colors: {
    light: { background: "#414a40", panel: "#ebe2ca", text: "#312d25", accent: "#814732" },
    dark: { background: "#1d2621", panel: "#2e3028", text: "#eee6cd", accent: "#f0c09a" },
  } },
  { id: "moth-mark", name: "Moth", type: "Marks", mark: "moth", price: 20 },
  { id: "moon-mark", name: "Crescent moon", type: "Marks", mark: "moon", price: 20 },
  { id: "champion-mark", name: "Crown", type: "Marks", mark: "crown", price: null },
  { id: "victory-mark", name: "Laurels", type: "Marks", mark: "laurels", price: null },
  { id: "star-ping", name: "Star Ping", type: "Sounds", slot: "navClick", sound: "nav-star-ping", price: 15 },
  { id: "paper-swoosh", name: "Quick Swoosh", type: "Sounds", slot: "tabClick", sound: "tab-swoosh", price: 15 },
  { id: "thunder-roll", name: "Thunder Rumble", type: "Sounds", slot: "diceRoll", sound: "dice-thunder", price: 15 },
  { id: "level-up", name: "Level Up", type: "Sounds", slot: "successChime", sound: "chime-levelup", price: 15 },
];

export function ownedProducts(arcade: ArcadeState) { return arcadeProducts.filter(product => arcade.owned.includes(product.id)); }

export function buyArcadeProduct(arcade: ArcadeState, id: string): ArcadeState {
  const product = arcadeProducts.find(row => row.id === id);
  if (arcade.owned.includes(id)) return arcade;
  if (!product || product.price === null) throw new Error("This item is unavailable for purchase.");
  if (arcade.credits < product.price) throw new Error("You need more arcade credits for this item.");
  return { ...arcade, credits: arcade.credits - product.price, owned: [...arcade.owned, id] };
}

export function recordArcadeScore(campaign: Campaign, gameId: ArcadeGameId, rawScore: number, characterId: string, date: string): Campaign {
  const game = arcadeGames.find(row => row.id === gameId);
  if (!game || !game.rate || campaign.arcade.hiddenGames.includes(game.title) || !Number.isFinite(rawScore) || rawScore < 1) return campaign;
  if (characterId && !campaign.characters.some(row => row.id === characterId)) return campaign;
  const score = Math.min(1_000_000, Math.floor(rawScore));
  const old = campaign.scores.find(row => row.characterId === characterId && row.game === game.title);
  const awarded = gameId === "highlow" ? Math.max(0, Math.floor(score / game.rate) - Math.floor((old?.score ?? 0) / game.rate)) :
    Math.floor(score / game.rate);
  const credits = Math.min(MAX_ARCADE_CREDITS, campaign.arcade.credits + awarded);
  if (old && old.score >= score) {
    return credits === campaign.arcade.credits ? campaign : { ...campaign, arcade: { ...campaign.arcade, credits } };
  }
  const row = { id: old?.id ?? crypto.randomUUID(), characterId, game: game.title, score, date };
  return { ...campaign, arcade: { ...campaign.arcade, credits },
    scores: old ? campaign.scores.map(entry => entry.id === old.id ? row : entry) : [...campaign.scores, row] };
}
