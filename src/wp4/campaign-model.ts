import type { Campaign, Character, Place } from "./model.ts";
import { arcadeOption, arcadeOptions, MAX_ARCADE_CREDITS, newArcade, partyCanvas, type ArcadeState } from "./arcade-model.ts";
import { CALENDAR_NAME_MAX_LENGTH, DEFAULT_CALENDAR_NAMES, MONTHS_PER_YEAR, readCalendarDate, type CalendarNames } from "./campaign-calendar.ts";

import { validEditorFields, validItemEditorFields, type EditorFields, type ItemEditorFields } from "./editor-model.ts";
import type { TagField } from "../app/components/types.tsx";

export type Item = { id: string; name: string; category: string; rarity: string; description: string; price: number; weight: number; stock: number; damage: string; armor: number; shopId: string; effectId?: string; imageId?: string; editor?: ItemEditorFields };
export type Ability = { id: string; name: string; kind: string; cost: string; range: string; description: string; roll?: string; imageId?: string; editor?: EditorFields };
export type Effect = { id: string; name: string; description: string; duration: string };
export type Holding = { id: string; characterId: string; itemId: string; quantity: number; equipped: boolean };
export type Assignment = { id: string; characterId: string; recordId: string; kind: "ability" | "effect"; remainingTurns?: number };
export type ShopStatus = "Open" | "Closed";
export type Shop = {
  id: string; name: string; keeper: string; location: string; description: string; category?: string;
  status?: ShopStatus; playerAccess?: { characterId: string; status: ShopStatus }[];
};
export type CartLine = { shopId: string; itemId: string; quantity: number };
export type ReceiptLine = CartLine & { itemName: string; shopName: string; unitPrice: number; subtotal: number };
export type PurchaseReceipt = {
  id: string; purchasedAt: string; characterId: string; recipientName: string; accountId: string; accountName: string;
  total: number; lines: ReceiptLine[];
};
export const receiptAdjustmentModes = ["Return and refund", "Refund only", "Return only"] as const;
export type ReceiptAdjustmentMode = typeof receiptAdjustmentModes[number];
export type ReceiptAdjustment = {
  id: string; receiptId: string; itemId: string; shopId: string; quantity: number;
  mode: ReceiptAdjustmentMode; amount: number; recordedAt: string; note: string;
};
export type LedgerEntry = { id: string; title: string; amount: number; date: string; category: string; note: string; characterId?: string; receiptId?: string };
export type Loan = { id: string; name: string; direction: "Borrowed" | "Lent"; principal: number; remaining: number; due: string; note: string; characterId?: string };
export type Post = { id: string; title: string; authorId: string; body: string; date: string; pinned: boolean; replies: { id: string; authorId: string; body: string; date: string }[] };
export type TimelineEvent = { id: string; title: string; date: string; category: string; description: string; sessionId: string; questId: string };
export type CalendarEvent = { id: string; title: string; date: string; type: string; notes: string; sessionId?: string };
export type Room = { id: string; name: string; purpose: string; description: string; characterId: string };
export type Stronghold = { id: string; name: string; type: string; location: string; description: string; upkeep: number; income: number; rooms: Room[] };
export type Recipe = { id: string; name: string; description: string; outputId: string; quantity: number; gold: number; ingredients: { itemId: string; quantity: number }[] };
export const nodeShapes = ["Circle", "Diamond", "Hexagon", "Square", "Star", "Triangle"] as const;
export type NodeShape = typeof nodeShapes[number];
export type NodePosition = { x: number; y: number };
export type Talent = {
  id: string; name: string; tree: string; description: string; cost: number; prerequisiteId: string; abilityId: string;
  prerequisiteIds?: string[]; prerequisiteMode?: "All" | "Any";
  cardIds?: string[]; position?: NodePosition; rank?: number; hint?: string; externalSource?: string;
  shrouded?: boolean; shape?: NodeShape; color?: string;
};
export type TreeAccess = { id: string; tree: string; scope: "Everyone" | "Selected characters"; characterIds: string[] };
export type NodeLink = { id: string; fromId: string; toId: string };
export type TalentUnlock = { id: string; characterId: string; talentId: string };
export type Training = { id: string; characterId: string; points: number };
export type Clue = { id: string; title: string; type: string; source: string; notes: string; linkedId: string; pinned?: boolean; position?: number };
export type ClueConnection = { id: string; fromId: string; toId: string; label: string };
export type Investigation = { id: string; title: string; description: string; status: "Open" | "Closed"; clues: Clue[]; connections?: ClueConnection[] };
export type Notice = { id: string; title: string; body: string; date: string; category: string };
export type GameScore = { id: string; characterId: string; game: string; score: number; date: string };
export type ProgressRecord = { id: string; experience: number; target: number; milestone: string };
export type SourceRecord = { id: string; characterId: string; name: string; current: number; maximum: number; note: string };
export type InformationRecord = { id: string; characterId: string; title: string; folder: string; body: string };
export type BattleEntry = { id: string; round: number; author: string; kind: "Note" | "Roll" | "Turn" | "Health" | "Card" | "Item" | "Status"; body: string };
export type MusicTrack = { id: string; name: string; url: string };
export type MapSheet = { title: string; imageUrl: string; notes: string; imageId?: string };
export type MapLayer = { id: string; mapId: string; name: string; visibility: "Visible" | "Locked" | "Hidden" };
export type MapRoute = { id: string; mapId: string; name: string; fromId: string; toId: string };
export type MapFog = { id: string; mapId: string; name: string; left: number; top: number; right: number; bottom: number };
export type CampaignTag = { id: string; name: string; description: string; fields?: TagField[] };
export type CampaignImage = { id: string; name: string; source: string; credit: string };
export type WorkOrder = { id: string; characterId: string; recipeId: string; name: string; status: "In progress" | "Complete"; date: string };
export type SalvageRule = { id: string; itemId: string; outputId: string; quantity: number };
export type LoanOffer = { id: string; name: string; characterId: string; amount: number; fee: number; due: string; note: string };
export type CampaignExtras = {
  items: Item[]; abilities: Ability[]; effects: Effect[]; holdings: Holding[]; assignments: Assignment[];
  shops: Shop[]; ledger: LedgerEntry[]; receipts: PurchaseReceipt[]; receiptAdjustments: ReceiptAdjustment[];
  loans: Loan[]; posts: Post[]; timeline: TimelineEvent[];
  calendarEvents: CalendarEvent[]; strongholds: Stronghold[]; recipes: Recipe[]; talents: Talent[];
  unlocks: TalentUnlock[]; training: Training[]; treeAccess: TreeAccess[]; nodeLinks: NodeLink[];
  investigations: Investigation[]; notices: Notice[]; scores: GameScore[];
  progress: ProgressRecord[]; sources: SourceRecord[]; information: InformationRecord[];
  battle: { title: string; notes: string; log: BattleEntry[] }; music: MusicTrack[];
  mapSheets: (MapSheet & { id: string })[]; mapLayers: MapLayer[]; mapRoutes: MapRoute[]; mapFog: MapFog[];
  tags: CampaignTag[]; images: CampaignImage[]; workOrders: WorkOrder[]; salvageRules: SalvageRule[]; loanOffers: LoanOffer[];
  arcade: ArcadeState;
  calendar: { date: string; season: string; weather: string; temperature: string; wind: string; notes: string };
  calendarNames: CalendarNames;
  map: MapSheet;
};

export function newExtras(): CampaignExtras {
  return {
    items: [], abilities: [], effects: [], holdings: [], assignments: [], shops: [], ledger: [], receipts: [], receiptAdjustments: [], loans: [], posts: [],
    timeline: [], calendarEvents: [], strongholds: [], recipes: [], talents: [], unlocks: [], training: [],
    treeAccess: [], nodeLinks: [], investigations: [], notices: [], scores: [], progress: [], sources: [], information: [], music: [],
    mapSheets: [], mapLayers: [], mapRoutes: [], mapFog: [], tags: [], images: [], workOrders: [], salvageRules: [], loanOffers: [],
    battle: { title: "", notes: "", log: [] }, arcade: newArcade(),
    calendar: { date: "", season: "", weather: "", temperature: "", wind: "", notes: "" },
    calendarNames: { months: [...DEFAULT_CALENDAR_NAMES.months], yearDay: DEFAULT_CALENDAR_NAMES.yearDay },
    map: { title: "", imageUrl: "", notes: "" },
  };
}

type Validator = (value: unknown) => boolean;
const text = (max = 50000): Validator => value => typeof value === "string" && value.length <= max;
const named: Validator = value => typeof value === "string" && !!value.trim() && value.length <= 160;
const numeric = (min = 0, max = 1000000000, whole = false): Validator => value => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value));
const boolean: Validator = value => typeof value === "boolean";
const choice = (...choices: string[]): Validator => value => choices.includes(value as string);
const date: Validator = value => typeof value === "string" && (value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)));
const campaignDate: Validator = value => value === "" || readCalendarDate(value)!==null;
const calendarName: Validator = value => typeof value === "string" && !!value.trim() && value.length <= CALENDAR_NAME_MAX_LENGTH;
const reference = text(100);
const optional = (check: Validator): Validator => value => value === undefined || check(value);
const timestamp: Validator = value => typeof value === "string" && value.length <= 30 && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
export const webAssetUrl = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length > 2000 || !/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
};
export const imageSource = (value: unknown): value is string => webAssetUrl(value) ||
  typeof value === "string" && value.length <= 450000 && /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/i.test(value);
const mapShape = { title: text(160), imageUrl: (value: unknown) => value === "" || webAssetUrl(value), imageId: optional(reference), notes: text() };
function object(schema: Record<string, Validator>): Validator {
  return value => !!value && typeof value === "object" && !Array.isArray(value) && Object.entries(schema).every(([key, check]) => check((value as any)[key]));
}
const fogShape = object({ mapId: reference, name: named, left: numeric(0, 100), top: numeric(0, 100), right: numeric(0, 100), bottom: numeric(0, 100) });
function mapFogRegion(value: unknown) {
  if (!fogShape(value)) return false;
  const region = value as MapFog;
  return region.left < region.right && region.top < region.bottom;
}
function array(validate: Validator, identified = true): Validator {
  return value => {
    if (!Array.isArray(value) || value.length > 5000) return false;
    const ids = new Set();
    return value.every(row => {
      if (!validate(row)) return false;
      if (!identified) return true;
      if (!named(row?.id) || ids.has(row.id)) return false;
      ids.add(row.id); return true;
    });
  };
}
const schemas: Record<keyof CampaignExtras, Validator> = {
  items: array(object({ name: named, category: text(120), rarity: text(120), description: text(), price: numeric(), weight: numeric(), stock: numeric(0, 1000000, true), damage: text(120), armor: numeric(0, 999, true), shopId: reference, effectId: optional(reference), imageId: optional(reference), editor: optional(validItemEditorFields) })),
  abilities: array(object({ name: named, kind: text(120), cost: text(120), range: text(120), description: text(), roll: optional(text(40)), imageId: optional(reference), editor: optional(validEditorFields) })),
  effects: array(object({ name: named, description: text(), duration: text(120) })),
  holdings: array(object({ characterId: reference, itemId: reference, quantity: numeric(1, 1000000, true), equipped: boolean })),
  assignments: array(object({ characterId: reference, recordId: reference, kind: choice("ability", "effect"), remainingTurns: optional(numeric(1, 9999, true)) })),
  shops: array(object({
    name: named, keeper: text(120), location: text(160), description: text(), category: optional(text(120)),
    status: optional(choice("Open", "Closed")), playerAccess: optional(array(object({ characterId: reference, status: choice("Open", "Closed") }), false)),
  })),
  ledger: array(object({ title: named, amount: numeric(-1000000000), date, category: text(120), note: text(), characterId: optional(reference), receiptId: optional(reference) })),
  receipts: array(object({
    purchasedAt: timestamp, characterId: reference, recipientName: named, accountId: reference, accountName: named,
    total: numeric(0, Number.MAX_SAFE_INTEGER / 100),
    lines: array(object({
      shopId: reference, itemId: reference, quantity: numeric(1, 1000000, true), itemName: named, shopName: named,
      unitPrice: numeric(), subtotal: numeric(),
    }), false),
  })),
  receiptAdjustments: array(object({
    receiptId: reference, itemId: reference, shopId: reference, quantity: numeric(1, 1000000, true),
    mode: choice(...receiptAdjustmentModes), amount: numeric(), recordedAt: timestamp, note: text(1000),
  })),
  loans: array(object({ name: named, direction: choice("Borrowed", "Lent"), principal: numeric(), remaining: numeric(), due: date, note: text(), characterId: optional(reference) })),
  posts: array(object({ title: named, authorId: reference, body: text(), date, pinned: boolean, replies: array(object({ authorId: reference, body: text(), date })) })),
  timeline: array(object({ title: named, date, category: text(120), description: text(), sessionId: reference, questId: reference })),
  calendarEvents: array(object({ title: named, date:campaignDate, type: text(120), notes: text(), sessionId: optional(reference) })),
  strongholds: array(object({ name: named, type: text(120), location: text(160), description: text(), upkeep: numeric(), income: numeric(), rooms: array(object({ name: named, purpose: text(120), description: text(), characterId: reference })) })),
  recipes: array(object({ name: named, description: text(), outputId: reference, quantity: numeric(1, 1000000, true), gold: numeric(), ingredients: array(object({ itemId: reference, quantity: numeric(1, 1000000, true) }), false) })),
  talents: array(object({
    name: named, tree: text(120), description: text(), cost: numeric(0, 1000000, true), prerequisiteId: reference, abilityId: reference,
    prerequisiteIds: optional(array(reference, false)), prerequisiteMode: optional(choice("All", "Any")),
    cardIds: optional(array(reference, false)), position: optional(object({ x: numeric(0, 100), y: numeric(0, 100) })),
    rank: optional(numeric(0, 100, true)), hint: optional(text(500)), externalSource: optional(text(120)),
    shrouded: optional(boolean), shape: optional(choice(...nodeShapes)),
    color: optional(value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)),
  })),
  unlocks: array(object({ characterId: reference, talentId: reference })),
  training: array(object({ characterId: reference, points: numeric(0, 1000000, true) })),
  treeAccess: array(object({ tree: text(120), scope: choice("Everyone", "Selected characters"), characterIds: array(reference, false) })),
  nodeLinks: array(object({ fromId: reference, toId: reference })),
  investigations: array(object({ title: named, description: text(), status: choice("Open", "Closed"),
    clues: array(object({ title: named, type: text(120), source: text(500), notes: text(), linkedId: reference, pinned: optional(boolean), position: optional(numeric(-5000, 5000, true)) })),
    connections: optional(array(object({ fromId: reference, toId: reference, label: text(120) }))),
  })),
  notices: array(object({ title: named, body: text(), date, category: text(120) })),
  scores: array(object({ characterId: reference, game: text(120), score: numeric(0, 1000000, true), date })),
  progress: array(object({ experience: numeric(0, 1000000, true), target: numeric(0, 1000000, true), milestone: text() })),
  sources: array(object({ characterId: reference, name: named, current: numeric(0, 1000000, true), maximum: numeric(1, 1000000, true), note: text() })),
  information: array(object({ characterId: reference, title: named, folder: text(120), body: text() })),
  battle: object({ title: text(160), notes: text(), log: array(object({
    round: numeric(1, 1000000, true), author: text(160), kind: choice("Note", "Roll", "Turn", "Health", "Card", "Item", "Status"), body: text(),
  })) }),
  music: array(object({ name: named, url: webAssetUrl })),
  mapSheets: array(object({ ...mapShape, title: named })),
  mapLayers: array(object({ mapId: reference, name: named, visibility: choice("Visible", "Locked", "Hidden") })),
  mapRoutes: array(object({ mapId: reference, name: named, fromId: reference, toId: reference })),
  mapFog: array(mapFogRegion),
  tags: array(object({ name: named, description: text(), fields: optional(array(object({ name: named }))) })),
  images: array(object({ name: named, source: imageSource, credit: text(500) })),
  workOrders: array(object({ characterId: reference, recipeId: reference, name: named, status: choice("In progress", "Complete"), date })),
  salvageRules: array(object({ itemId: reference, outputId: reference, quantity: numeric(1, 1000000, true) })),
  loanOffers: array(object({ name: named, characterId: reference, amount: numeric(0.01), fee: numeric(), due: date, note: text() })),
  arcade: object({
    hiddenGames: array(text(120), false),
    credits: optional(numeric(0, MAX_ARCADE_CREDITS, true)),
    owned: optional(array(reference, false)),
    partyColor: optional(object({ prompt: text(500), canvasData: partyCanvas })),
    options: optional(object(Object.fromEntries(arcadeOptions.map(key => [key, optional(value => arcadeOption(key, value))])))),
  }),
  calendar: object({ date:campaignDate, season: text(120), weather: text(120), temperature: text(120), wind: text(120), notes: text() }),
  calendarNames: object({
    months: value => Array.isArray(value) && value.length === MONTHS_PER_YEAR && Array.from(value).every(calendarName),
    yearDay: calendarName,
  }),
  map: object({ ...mapShape, imageUrl: value => typeof value === "string" && value.length <= 2000 && (value === "" || /^https?:\/\//i.test(value)) }),
};

export function parseExtras(raw: Record<string, any>): CampaignExtras {
  const result = newExtras();
  for (const key of Object.keys(result) as (keyof CampaignExtras)[]) {
    if (raw[key] === undefined) continue; // Accept earlier WP4 version 1 backups.
    if (!schemas[key](raw[key])) throw new Error(`The WP4 backup has invalid ${key} data. Your campaign has not been changed.`);
    (result as any)[key] = key === "arcade" ? { ...result.arcade, ...structuredClone(raw[key]) } : structuredClone(raw[key]);
  }
  return result;
}

export function balance(campaign: Pick<CampaignExtras, "ledger">, characterId = ""): number {
  return Math.round(campaign.ledger.filter(row => (row.characterId || "") === characterId)
    .reduce((sum, row) => sum + row.amount, 0) * 100) / 100;
}
const makeId = () => crypto.randomUUID();
const dateToday = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`; };
export function recordGold(campaign: Campaign, amount: number, title: string, category: string, note = "", characterId = "", allowArchived = false): Campaign {
  const cents = Math.round(amount * 100);
  if (!Number.isFinite(amount) || !cents || Math.abs(amount) > 1000000000) throw new Error("Enter a valid amount of gold.");
  if (characterId && !campaign.characters.some(row => row.id === characterId) &&
    !(allowArchived && cents > 0 && campaign.archivedCharacters.some(row => row.id === characterId))) {
    throw new Error("Choose an available account.");
  }
  if (Math.round(balance(campaign, characterId) * 100) + cents < 0) throw new Error("This account does not have enough gold.");
  return { ...campaign, ledger: [{ id: makeId(), title: title.slice(0, 160), amount: cents / 100, date: dateToday(), category, note, characterId }, ...campaign.ledger] };
}
export function grantItem(campaign: Campaign, characterId: string, itemId: string, quantity: number): Campaign {
  if (!campaign.characters.some(c => c.id === characterId)) throw new Error("Choose a character.");
  if (!campaign.items.some(item => item.id === itemId)) throw new Error("Choose an item from the library.");
  const existing = campaign.holdings.find(h => h.characterId === characterId && h.itemId === itemId);
  if (!Number.isInteger(quantity) || quantity < 1 || (existing?.quantity ?? 0) + quantity > 1000000) throw new Error("Item quantities must be whole numbers between 1 and 1,000,000.");
  return { ...campaign, holdings: existing ? campaign.holdings.map(h => h.id === existing.id ? { ...h, quantity: h.quantity + quantity } : h) : [...campaign.holdings, { id: makeId(), characterId, itemId, quantity, equipped: false }] };
}
export function armorClass(campaign: Campaign, character: Character): number {
  return character.armor + campaign.holdings.filter(h => h.characterId === character.id && h.equipped).reduce((sum,h) => sum + (campaign.items.find(item => item.id === h.itemId)?.armor ?? 0),0);
}

export function shopTradingStatus(shop: Shop, characterId = ""): ShopStatus {
  return shop.playerAccess?.find(row => row.characterId === characterId)?.status ?? shop.status ?? "Open";
}

export const cartLineTotal = (unitPrice: number, quantity: number) => Math.round(unitPrice * quantity * 100) / 100;

export function purchase(campaign: Campaign, characterId: string, itemId: string, quantity: number, account = ""): Campaign {
  const item = campaign.items.find(i => i.id === itemId);
  if (!item || !Number.isInteger(quantity) || quantity < 1 || item.stock < quantity) throw new Error("That quantity is not available.");
  if (item.shopId) {
    const shop = campaign.shops.find(row => row.id === item.shopId);
    if (!shop) throw new Error("This shop is no longer available.");
    if (shopTradingStatus(shop, characterId) === "Closed") throw new Error(`${shop.name} is closed to this character.`);
  }
  let next = grantItem(campaign, characterId, itemId, quantity);
  const amount = cartLineTotal(item.price, quantity);
  if (amount > 0) next = recordGold(next, -amount, `Purchased ${quantity} × ${item.name}`, "Market", "", account);
  return { ...next, items: next.items.map(i => i.id === itemId ? { ...i, stock: i.stock - quantity } : i) };
}
export function purchaseCart(campaign: Campaign, characterId: string, shopId: string, cart: Record<string, number>, account = ""): Campaign {
  const lines = Object.entries(cart);
  if (!lines.length) throw new Error("Add an item to the cart.");
  return lines.reduce((next, [itemId, quantity]) => {
    if (!next.items.some(item => item.id === itemId && item.shopId === shopId)) throw new Error("An item is no longer available at this shop.");
    return purchase(next, characterId, itemId, quantity, account);
  }, campaign);
}

export function purchaseOrder(campaign: Campaign, characterId: string, lines: CartLine[], account = "", receiptId = makeId()): Campaign {
  if (!lines.length) throw new Error("Add an item to the cart.");
  const recipient = campaign.characters.find(row => row.id === characterId);
  const payer = campaign.characters.find(row => row.id === account);
  if (!recipient) throw new Error("Choose a character.");
  if (account && !payer) throw new Error("Choose an available account.");
  if (campaign.receipts.some(row => row.id === receiptId)) throw new Error("This checkout has already been recorded.");
  const carts = new Map<string, Map<string, number>>();
  const receiptLines = lines.map(({ shopId, itemId, quantity }): ReceiptLine => {
    const cart = carts.get(shopId) ?? new Map();
    if (cart.has(itemId) || !Number.isInteger(quantity) || quantity < 1) throw new Error("Check the quantities in your cart.");
    const item = campaign.items.find(row => row.id === itemId && row.shopId === shopId);
    const shop = campaign.shops.find(row => row.id === shopId);
    if (!item || shopId && !shop) throw new Error("An item is no longer available at this shop.");
    cart.set(itemId, quantity);
    carts.set(shopId, cart);
    return { shopId, itemId, quantity, itemName: item.name, shopName: shop?.name ?? "General stock", unitPrice: item.price, subtotal: cartLineTotal(item.price, quantity) };
  });
  const next = Array.from(carts).reduce((state, [shopId, cart]) => purchaseCart(state, characterId, shopId, Object.fromEntries(cart), account), campaign);
  const receipt: PurchaseReceipt = {
    id: receiptId, purchasedAt: new Date().toISOString(), characterId, recipientName: recipient.name,
    accountId: account, accountName: payer?.name ?? "Party treasury",
    total: receiptLines.reduce((sum, line) => sum + Math.round(line.subtotal * 100), 0) / 100, lines: receiptLines,
  };
  const newEntries = next.ledger.length - campaign.ledger.length;
  return {
    ...next, receipts: [receipt, ...campaign.receipts],
    ledger: [...next.ledger.slice(0, newEntries).map(row => ({ ...row, receiptId })), ...campaign.ledger],
  };
}
export function craft(campaign: Campaign, characterId: string, recipeId: string): Campaign {
  const recipe = campaign.recipes.find(r => r.id === recipeId);
  if (!recipe || !campaign.items.some(i => i.id === recipe.outputId)) throw new Error("Choose a recipe with a valid output item.");
  const needed = new Map<string, number>();
  for (const ingredient of recipe.ingredients) needed.set(ingredient.itemId, (needed.get(ingredient.itemId) ?? 0) + ingredient.quantity);
  for (const [itemId, quantity] of needed) {
    const available = campaign.holdings.filter(h => h.characterId === characterId && h.itemId === itemId).reduce((sum,h) => sum+h.quantity,0);
    if (available < quantity) throw new Error(`Not enough ${campaign.items.find(i => i.id === itemId)?.name ?? "materials"} in this character's inventory.`);
  }
  let next = { ...campaign, holdings: campaign.holdings.map(h => {
    const remaining = needed.get(h.itemId) ?? 0;
    if (h.characterId !== characterId || !remaining) return h;
    const used = Math.min(remaining,h.quantity); needed.set(h.itemId,remaining-used);
    return { ...h, quantity: h.quantity-used };
  }).filter(h => h.quantity > 0) };
  next = grantItem(next,characterId,recipe.outputId,recipe.quantity);
  if (recipe.gold > 0) next = recordGold(next,-recipe.gold,`Crafted ${recipe.name}`,"Workshop");
  return next;
}
export function talentPrerequisites(talent: Talent): string[] {
  return talent.prerequisiteIds ? [...new Set(talent.prerequisiteIds.filter(Boolean))] : talent.prerequisiteId ? [talent.prerequisiteId] : [];
}

export function talentCardIds(talent: Talent): string[] {
  return talent.cardIds ? [...new Set(talent.cardIds.filter(Boolean))] : talent.abilityId ? [talent.abilityId] : [];
}

export function talentLabel(talent: Talent, unlocked: Set<string>): string {
  return talent.shrouded && !unlocked.has(talent.id) ? "Unknown node" : talent.name;
}

export function treeIsAssigned(campaign: Pick<Campaign, "treeAccess">, tree: string, characterId: string) {
  const access = campaign.treeAccess.find(row => row.tree === tree);
  return !access || access.scope === "Everyone" || access.characterIds.includes(characterId);
}

export function characterTraining(campaign: Pick<Campaign, "training" | "unlocks">, characterId: string) {
  return {
    points: campaign.training.find(row => row.characterId === characterId)?.points ?? 0,
    unlocked: new Set(campaign.unlocks.filter(row => row.characterId === characterId).map(row => row.talentId)),
  };
}

export function talentStatus(talent: Talent, training: ReturnType<typeof characterTraining>) {
  if (training.unlocked.has(talent.id)) return "Unlocked";
  const required = talentPrerequisites(talent);
  const met = required.length === 0 || (talent.prerequisiteMode === "Any" ? required.some(id => training.unlocked.has(id)) : required.every(id => training.unlocked.has(id)));
  if (!met) return "Prerequisite needed";
  return training.points >= talent.cost ? "Available" : "More points needed";
}

export function unlockTalent(campaign: Campaign, characterId: string, talentId: string): Campaign {
  const talent = campaign.talents.find(t => t.id === talentId);
  if (!talent || !campaign.characters.some(c => c.id === characterId)) throw new Error("Choose a character and talent.");
  if (!treeIsAssigned(campaign, talent.tree, characterId)) throw new Error("This tree is not assigned to this character.");
  const status = talentStatus(talent, characterTraining(campaign, characterId));
  if (status === "Unlocked") throw new Error("This talent is already unlocked.");
  if (status === "Prerequisite needed") throw new Error("Unlock the required prerequisite first.");
  if (status === "More points needed") throw new Error("This character needs more training points.");
  const ownedCards = new Set(campaign.assignments.filter(row => row.characterId === characterId && row.kind === "ability").map(row => row.recordId));
  const cards = talentCardIds(talent).filter(cardId => !ownedCards.has(cardId) && campaign.abilities.some(card => card.id === cardId));
  const rewards = cards.map(recordId => ({ id: makeId(), characterId, recordId, kind: "ability" as const }));
  return { ...campaign, training: campaign.training.map(t => t.characterId === characterId ? {...t,points:t.points-talent.cost} : t),
    unlocks: [...campaign.unlocks, { id: makeId(), characterId, talentId }], assignments: [...campaign.assignments, ...rewards] };
}

export function endEffectTurn(campaign: Campaign, characterId: string): Campaign {
  const applies = (row: Assignment) => row.characterId === characterId && row.kind === "effect" && row.remainingTurns !== undefined;
  return {
    ...campaign,
    assignments: campaign.assignments.filter(row => !applies(row) || row.remainingTurns !== 1).map(row =>
      applies(row) ? { ...row, remainingTurns: row.remainingTurns! - 1 } : row),
  };
}

export function changeHealth(campaign: Campaign, targetId: string, delta: number, character = false): Campaign {
  const change = <T extends { hp: number; maxHp: number }>(row: T) => ({ ...row, hp: Math.max(0, Math.min(row.maxHp, row.hp + delta)) });
  if (character) return { ...campaign, characters: campaign.characters.map(row => row.id === targetId ? change(row) : row) };
  return { ...campaign, encounter: { ...campaign.encounter, combatants: campaign.encounter.combatants.map(row => row.id === targetId ? change(row) : row) } };
}

export function salvage(campaign: Campaign, characterId: string, ruleId: string): Campaign {
  const rule = campaign.salvageRules.find(row => row.id === ruleId);
  if (!rule || rule.itemId === rule.outputId) throw new Error("Choose a valid salvage rule.");
  const holding = campaign.holdings.find(row => row.characterId === characterId && row.itemId === rule.itemId && !row.equipped);
  if (!holding) throw new Error("You need one copy of the item in your inventory, unequipped.");
  const holdings = holding.quantity === 1 ? campaign.holdings.filter(row => row.id !== holding.id) :
    campaign.holdings.map(row => row.id === holding.id ? { ...row, quantity: row.quantity - 1 } : row);
  return grantItem({ ...campaign, holdings }, characterId, rule.outputId, rule.quantity);
}

export function putRecord<T extends { id: string }>(rows: T[], record: T): T[] {
  return rows.some(row => row.id === record.id) ? rows.map(row => row.id === record.id ? record : row) : [...rows, record];
}

export function concealedOnMap(campaign: Campaign, place: Place) {
  return campaign.mapLayers.some(layer => layer.id === place.layerId && layer.visibility === "Hidden") ||
    campaign.mapFog.some(region => region.mapId === (place.mapId || "") &&
      region.left <= place.x && place.x <= region.right && region.top <= place.y && place.y <= region.bottom);
}
