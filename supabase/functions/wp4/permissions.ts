import { armorClass, concealedOnMap, purchaseOrder, shopTradingStatus, talentCardIds, treeIsAssigned, unlockTalent } from "../../../src/wp4/campaign-model.ts";
import type { Campaign } from "../../../src/wp4/model.ts";
import type { CampaignCommand } from "../../../src/wp4/cloud-model.ts";
import { adjustReceipt } from "../../../src/wp4/receipt-adjustments.ts";

export class AccessDenied extends Error {}
const refuse = () => { throw new AccessDenied("Your profile cannot make this change."); };

export function campaignView(campaign: Campaign, profileId: string): Campaign {
  if (profileId === "dm") return campaign;
  const own = (row: { characterId?: string }) => row.characterId === profileId;
  const receipts = campaign.receipts.filter(row => row.accountId === profileId || own(row));
  const receiptIds = new Set(receipts.map(row => row.id));
  const unlocks = campaign.unlocks.filter(own);
  const unlocked = new Set(unlocks.map(row => row.talentId));
  const talents = campaign.talents.filter(row => treeIsAssigned(campaign, row.tree, profileId)).map(row =>
    row.shrouded && !unlocked.has(row.id) ? { ...row, name: "Unknown node", description: "", abilityId: "", cardIds: [], externalSource: "" } : row);
  const talentIds = new Set(talents.map(row => row.id));
  const assignments = campaign.assignments.filter(own);
  const cardIds = new Set([...assignments.filter(row => row.kind === "ability").map(row => row.recordId), ...talents.flatMap(talentCardIds)]);
  const abilities = campaign.abilities.filter(row => cardIds.has(row.id));
  const holdings = campaign.holdings.filter(own);
  const ownedItems = new Set(holdings.map(row => row.itemId));
  const shops = new Map(campaign.shops.map(row => [row.id, shopTradingStatus(row, profileId)]));
  const items = campaign.items.filter(row => !row.shopId || shops.get(row.shopId) === "Open" || ownedItems.has(row.id));
  const imageIds = new Set([campaign.map.imageId, ...items.map(row => row.imageId), ...abilities.map(row => row.imageId),
    ...campaign.lore.flatMap(row => [row.coverImageId, ...(row.blocks ?? []).flatMap(block => block.type === "image" ? [block.imageId] : [])])]);
  const places = campaign.places.filter(place => !concealedOnMap(campaign, place));
  const placeIds = new Set(places.map(row => row.id));
  return {
    ...campaign,
    characters: campaign.characters.map(row => row.id === profileId ? row : {
      ...row, armor: Math.min(999, armorClass(campaign, row)), inventory: "", abilities: "", notes: "",
    }),
    archivedCharacters: [], dmProfileSubtitle: undefined, wikiVersions: [], investigations: [],
    quests: [], loans: [], posts: [], strongholds: [], recipes: [], workOrders: [], salvageRules: [], loanOffers: [],
    ledger: campaign.ledger.filter(own), receipts, receiptAdjustments: campaign.receiptAdjustments.filter(row => receiptIds.has(row.receiptId)),
    holdings, assignments, abilities, items, images: campaign.images.filter(row => imageIds.has(row.id)),
    progress: campaign.progress.filter(row => row.id === profileId), sources: campaign.sources.filter(own),
    information: campaign.information.filter(row => !row.characterId || own(row)),
    shops: campaign.shops.map(row => ({ ...row, playerAccess: row.playerAccess?.filter(own) })),
    talents, unlocks, training: campaign.training.filter(own), treeAccess: [],
    nodeLinks: campaign.nodeLinks.filter(row => talentIds.has(row.fromId) && talentIds.has(row.toId)),
    places, mapSheets: [], mapLayers: campaign.mapLayers.filter(row => row.visibility !== "Hidden"),
    mapFog: campaign.mapFog.map(region => ({ ...region, name: "Hidden region" })),
    mapRoutes: campaign.mapRoutes.filter(row => placeIds.has(row.fromId) && placeIds.has(row.toId)),
  };
}

// JSONB can return object keys in a different order from the browser.
function equal(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((value, index) => equal(value, right[index]));
  }
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  const a = Object.entries(left).filter(([, value]) => value !== undefined);
  const b = Object.entries(right).filter(([, value]) => value !== undefined);
  return a.length === b.length && a.every(([key, value]) => Object.hasOwn(right, key) && equal(value, (right as Record<string, unknown>)[key]));
}

function mergeOwned<T extends { id: string }>(original: T[], visible: T[], edited: T[], own: (row: T) => boolean) {
  if (!equal(edited.filter(row => !own(row)), visible.filter(row => !own(row)))) refuse();
  const changes = new Map(edited.filter(own).map(row => [row.id, row]));
  const result: T[] = [];
  for (const row of original) {
    if (!own(row)) {
      if (changes.has(row.id)) refuse();
      result.push(row);
    } else if (changes.has(row.id)) {
      result.push(changes.get(row.id)!);
      changes.delete(row.id);
    }
  }
  return [...result, ...changes.values()];
}

const playerFields = new Set<string>(["characters", "holdings", "assignments", "progress", "sources", "information", "scores",
  "battle", "sessions", "timeline", "calendar", "calendarEvents"]);

export function saveCampaignAs(stored: Campaign, edited: Campaign, profileId: string): Campaign {
  if (profileId === "dm") return edited;
  const view = campaignView(stored, profileId);
  for (const key of new Set([...Object.keys(view), ...Object.keys(edited)]) as Set<keyof Campaign>) {
    if (!playerFields.has(key) && !equal(view[key], edited[key])) refuse();
  }
  const own = (row: { characterId?: string }) => row.characterId === profileId;
  const self = (row: { id: string }) => row.id === profileId;
  if (!equal(view.characters.map(row => row.id), edited.characters.map(row => row.id))) refuse();
  const holdingsById = new Map(view.holdings.map(row => [row.id, row]));
  for (const row of edited.holdings) {
    const existing = holdingsById.get(row.id);
    if (!own(row) || !existing || existing.itemId !== row.itemId || row.quantity > existing.quantity) refuse();
  }
  for (const row of edited.assignments) {
    if (!own(row)) refuse();
    if (row.kind === "ability" && !view.assignments.some(previous => equal(previous, row))) refuse();
    if (row.kind === "effect" && !stored.effects.some(effect => effect.id === row.recordId) && !view.assignments.some(previous => equal(previous, row))) refuse();
  }

  if (edited.battle.notes !== view.battle.notes || edited.battle.title !== view.battle.title) refuse();
  const existingLogIds = new Set(view.battle.log.map(row => row.id));
  const addedLog = edited.battle.log.filter(row => !existingLogIds.has(row.id));
  const expectedLog = [...addedLog, ...view.battle.log].slice(0, 500);
  if (!equal(edited.battle.log, expectedLog) || addedLog.some(row => row.kind === "Turn")) refuse();
  const author = edited.characters.find(self)?.name ?? "Player";
  return {
    ...stored,
    characters: mergeOwned(stored.characters, view.characters, edited.characters, self),
    holdings: mergeOwned(stored.holdings, view.holdings, edited.holdings, own),
    assignments: mergeOwned(stored.assignments, view.assignments, edited.assignments, own),
    progress: mergeOwned(stored.progress, view.progress, edited.progress, self),
    sources: mergeOwned(stored.sources, view.sources, edited.sources, own),
    information: mergeOwned(stored.information, view.information, edited.information, own),
    scores: mergeOwned(stored.scores, view.scores, edited.scores, own),
    battle: { ...stored.battle, log: [...addedLog.map(row => ({ ...row, author, round: stored.encounter.round })), ...stored.battle.log].slice(0, 500) },
    sessions: edited.sessions, timeline: edited.timeline, calendar: edited.calendar, calendarEvents: edited.calendarEvents,
  };
}

export function runCampaignCommand(campaign: Campaign, profileId: string, command: CampaignCommand) {
  const isDM = profileId === "dm";
  if (command.kind === "adjust-receipt") {
    if (!isDM) refuse();
    const existing = campaign.receiptAdjustments.find(row => row.id === command.adjustment.adjustmentId);
    if (existing && existing.receiptId === command.adjustment.receiptId) return campaign;
    return adjustReceipt(campaign, command.adjustment);
  }
  if (!isDM && command.characterId !== profileId) refuse();
  if (command.kind === "unlock-node") {
    if (campaign.unlocks.some(row => row.characterId === command.characterId && row.talentId === command.talentId)) return campaign;
    return unlockTalent(campaign, command.characterId, command.talentId);
  }
  if (!isDM && command.account && command.account !== profileId) refuse();
  const existing = campaign.receipts.find(row => row.id === command.receiptId);
  if (existing && existing.characterId === command.characterId && existing.accountId === command.account) return campaign;
  return purchaseOrder(campaign, command.characterId, command.cart, command.account, command.receiptId);
}
