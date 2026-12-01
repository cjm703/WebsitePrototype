import { normalizeAppearance } from "./appearance.ts";
import { receiptAdjustmentModes, type CartLine } from "./campaign-model.ts";
import { normalizeSoundSettings, profileDecoration, savedColors } from "./customization-model.ts";
import { parseCampaign, validWikiArticle, type Campaign } from "./model.ts";
import { nodeEditorView } from "./node-editor-view.ts";
import type { adjustReceipt } from "./receipt-adjustments.ts";

export const CLOUD_PATH = "/wp4/api";
export const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;
export const DRAFT_PREFIX = "wonderland-project-4:wiki-draft:v1:";
export const SETTING = {
  appearance: "appearance", swatches: "theme-swatches", profile: "profile-decoration", sound: "sound-effects",
  cart: "commerce-cart", nodeEditor: "node-editor",
} as const;
export type Settings = Record<string, unknown>;
export type ImportedSetting = { profile_id: string; setting: string; value: unknown };
export type Snapshot = { campaign: Campaign; revision: number; partyBalance: number };
export type CloudState = Snapshot & { profileId: string; settings: Settings };
type Adjustment = Parameters<typeof adjustReceipt>[1];
export type CampaignCommand =
  | { kind: "checkout"; characterId: string; cart: CartLine[]; account: string; receiptId: string }
  | { kind: "adjust-receipt"; adjustment: Adjustment & { adjustmentId: string } }
  | { kind: "unlock-node"; characterId: string; talentId: string };
export type RunCommand = (command: CampaignCommand) => Promise<Snapshot>;

export function newSessionToken() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, "-").replace(/\//g, "_");
}

export function identifier(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 100;
}

export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function normalizeCart(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.slice(0, 500).flatMap(line => {
    if (!record(line) || !(line.shopId === "" || identifier(line.shopId)) || !identifier(line.itemId) ||
      typeof line.quantity !== "number" || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 1000000 || seen.has(line.itemId)) return [];
    seen.add(line.itemId);
    return [{ shopId: line.shopId, itemId: line.itemId, quantity: line.quantity }];
  });
}

export function cloudCampaign(raw: unknown) {
  const campaign = parseCampaign(raw);
  if ([...campaign.characters, ...campaign.archivedCharacters].some(row => row.id === "dm")) {
    throw new Error("The DM is a separate profile. Change any character ID named dm in the backup before importing.");
  }
  return campaign;
}

export function isSettingAllowed(key: string, profileId: string) {
  return key === SETTING.appearance || key === SETTING.swatches || key === SETTING.profile || key === SETTING.sound ||
    key === SETTING.cart || profileId === "dm" && (
    key === SETTING.nodeEditor || key.startsWith(DRAFT_PREFIX) && key.length <= 500
  );
}

export function parseSetting(key: string, value: unknown, profileId: string): unknown {
  if (!isSettingAllowed(key, profileId)) throw new Error("This setting is unavailable for this profile.");
  if (value === null) return null;
  if (key === SETTING.appearance && record(value)) return normalizeAppearance(value);
  if (key === SETTING.swatches && Array.isArray(value)) return savedColors(value);
  if (key === SETTING.profile && record(value)) return profileDecoration(value);
  if (key === SETTING.sound && record(value)) return normalizeSoundSettings(value);
  if (key === SETTING.cart && Array.isArray(value)) return normalizeCart(value);
  if (key === SETTING.nodeEditor && record(value)) return nodeEditorView(value);
  if (key.startsWith(DRAFT_PREFIX) && record(value) && validWikiArticle(value.article, true) &&
    (value.publishedId === undefined || identifier(value.publishedId))) return value;
  throw new Error("This profile setting could not be read.");
}

export function parseCommand(input: unknown): CampaignCommand {
  if (record(input)) {
    if (input.kind === "checkout" && identifier(input.characterId) && identifier(input.receiptId) &&
      (input.account === "" || identifier(input.account)) && Array.isArray(input.cart)) {
      const cart = normalizeCart(input.cart);
      if (cart.length && cart.length === input.cart.length) return { kind: "checkout", characterId: input.characterId, cart, account: input.account, receiptId: input.receiptId };
    }
    if (input.kind === "unlock-node" && identifier(input.characterId) && identifier(input.talentId)) {
      return { kind: "unlock-node", characterId: input.characterId, talentId: input.talentId };
    }
    const row = input.adjustment;
    if (input.kind === "adjust-receipt" && record(row) && identifier(row.receiptId) && identifier(row.itemId) &&
      (row.shopId === "" || identifier(row.shopId)) && identifier(row.adjustmentId) && typeof row.quantity === "number" &&
      typeof row.note === "string" && receiptAdjustmentModes.some(mode => mode === row.mode)) {
      return { kind: "adjust-receipt", adjustment: {
        receiptId: row.receiptId, itemId: row.itemId, shopId: row.shopId, quantity: row.quantity,
        note: row.note, adjustmentId: row.adjustmentId, mode: row.mode as Adjustment["mode"],
      } };
    }
  }
  throw new Error("This campaign action could not be read.");
}
