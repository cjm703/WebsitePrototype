import type { ManagedCard, ManagedItem, PlayerData } from "../../app/components/types";
import { getItemWeightValue } from "../../lib/weight-rules";
import { getLevelCategoryEntries, MAGIC_TIER_ORDER } from "../../lib/card-placement";
import { sanitizeRichHtml } from "../../lib/sanitize-rich-html";
import { talentCardIds } from "../campaign-model";
import { htmlSummary, type CardPlacements } from "../editor-model";
import { id, type Campaign, type Character } from "../model";
import { editorTreeId } from "./trees";

export function legacyTextHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>");
}

export function editorPlayers(characters: Character[]): PlayerData[] {
  return characters.map(player => ({
    id: player.id, name: player.name, race: player.ancestry, class: player.calling, level: player.level,
    stats: player.stats, currentHP: player.hp, maxHP: player.maxHp, armorClass: player.armor, speed: player.movement ?? "",
    woundDice: "", currentWounds: player.wounds ?? 0, totalWounds: player.maxWounds ?? 0, damageReduction: player.reduction ?? 0,
    tempHP: player.tempHp ?? 0, currentWeight: 0, maxWeight: 0, exhaustion: player.fatigue ?? 0, maxExhaustion: player.maxFatigue ?? 0,
    authCode: "",
  }));
}

function grouped<T>(records: T[], key: (record: T) => string) {
  const groups = new Map<string, T[]>();
  for (const record of records) {
    const name = key(record);
    const previous = groups.get(name);
    if (previous) previous.push(record);
    else groups.set(name, [record]);
  }
  return groups;
}

const assignees = (state: Campaign, assigned: string[]) => new Set(state.characters.filter(player => assigned.includes("all") || assigned.includes(player.id)).map(player => player.id));
const option = (value: string | undefined) => value === "-" ? undefined : value || undefined;

function sameAssignees(previous: { assignedTo: string[] } | undefined, next: { assignedTo: string[] }) {
  const expected = new Set(previous?.assignedTo);
  return previous && expected.size === next.assignedTo.length && next.assignedTo.every(id => expected.has(id));
}

function readNumber(raw: string | undefined, label: string, max: number, integer = false) {
  const value = Number(raw || 0);
  if (!Number.isFinite(value) || value < 0 || value > max || integer && !Number.isInteger(value)) throw new Error(`Enter a valid ${label}.`);
  return value;
}

export function managedItems(state: Campaign): ManagedItem[] {
  const holders = grouped(state.holdings, holding => holding.itemId);
  return state.items.map(item => ({
    id: item.id, name: item.name, type: item.category, rarity: item.rarity,
    description: item.editor?.html ?? legacyTextHtml(item.description), tags: item.editor?.tags ?? [],
    customFields: item.editor?.fields ?? {}, campaignFields: { price: String(item.price), stock: String(item.stock), armor: String(item.armor),
      damage: item.damage, shop: item.shopId || "-", image: item.imageId || "-", effect: item.effectId || "-" },
    assignedTo: item.editor?.everyone ? ["all"] : [...new Set((holders.get(item.id) ?? []).map(holding => holding.characterId))],
    weightTier: item.editor?.weightTier, weightValue: item.weight, locked: item.editor?.locked, duplicatedFrom: item.editor?.duplicatedFrom,
  }));
}

export function replaceManagedItems(state: Campaign, next: ManagedItem[], previous: ManagedItem[], shopId = ""): Campaign {
  const known = new Map(state.items.map(item => [item.id, item]));
  const before = new Map(previous.map(item => [item.id, item]));
  const nextIds = new Set(next.map(item => item.id));
  const removed = new Set(state.items.filter(item => !nextIds.has(item.id)).map(item => item.id));
  if (state.recipes.some(recipe => removed.has(recipe.outputId) || recipe.ingredients.some(part => removed.has(part.itemId))) ||
      state.salvageRules.some(rule => removed.has(rule.itemId) || removed.has(rule.outputId)) ||
      state.receipts.some(receipt => receipt.lines.some(line => removed.has(line.itemId)))) {
    throw new Error("This item is referenced by a receipt, recipe, or salvage rule. Keep the record to preserve that history.");
  }
  const active = new Set(state.characters.map(player => player.id));
  const changed = next.filter(item => before.get(item.id) !== item);
  const desired = new Map(changed.filter(item => !sameAssignees(before.get(item.id), item)).map(item => [item.id, assignees(state, item.assignedTo)]));
  const holdings = state.holdings.filter(holding => nextIds.has(holding.itemId) && (!active.has(holding.characterId) || !desired.has(holding.itemId) || desired.get(holding.itemId)?.has(holding.characterId)));
  for (const holding of holdings) desired.get(holding.itemId)?.delete(holding.characterId);
  for (const [itemId, players] of desired) for (const characterId of players) {
    holdings.push({ id: id(), itemId, characterId, quantity: 1, equipped: false });
  }
  const items = next.map(item => {
    const previous = known.get(item.id);
    if (previous && before.get(item.id) === item) return previous;
    const html = item.description === previous?.editor?.html ? item.description : sanitizeRichHtml(item.description);
    const source = item.duplicatedFrom ? state.items.find(row => row.name === item.duplicatedFrom) : undefined;
    const values = item.campaignFields ?? {};
    const personalCopy = !previous && !!item.duplicatedFrom;
    const targetShop = values.shop === undefined && !previous ? shopId : option(values.shop) ?? "";
    if (targetShop && !state.shops.some(shop => shop.id === targetShop)) throw new Error("Choose an available shop.");
    return {
      ...previous, id: item.id, name: item.name.trim(), category: item.type, rarity: item.rarity,
      price: personalCopy ? 0 : readNumber(values.price, "price", 1000000000),
      stock: personalCopy ? 0 : readNumber(values.stock, "stock quantity", 1000000, true),
      armor: readNumber(values.armor ?? String(source?.armor ?? 0), "defense bonus", 999, true),
      damage: values.damage ?? "", shopId: personalCopy ? "" : targetShop,
      imageId: option(values.image), effectId: option(values.effect),
      description: htmlSummary(html), weight: getItemWeightValue(item) ?? previous?.weight ?? 0,
      editor: { html, tags: item.tags, fields: item.customFields, everyone: item.assignedTo.includes("all"),
        weightTier: item.weightTier, locked: item.locked, duplicatedFrom: item.duplicatedFrom },
    };
  });
  return { ...state, items, holdings };
}

export function managedCards(state: Campaign): ManagedCard[] {
  const owners = grouped(state.assignments.filter(assignment => assignment.kind === "ability"), assignment => assignment.recordId);
  const nodes = new Map(state.talents.flatMap(node => talentCardIds(node).map(cardId => [cardId, node] as const)));
  return state.abilities.map(card => {
    const node = nodes.get(card.id);
    return { id: card.id, name: card.name, type: card.kind, actionCost: card.cost, effect: card.editor?.html ?? legacyTextHtml(card.description),
      tags: card.editor?.tags ?? [], customFields: card.editor?.fields ?? {}, campaignFields: { range: card.range || "", roll: card.roll ?? "", image: card.imageId || "-" },
      assignedTo: card.editor?.everyone ? ["all"] : [...new Set((owners.get(card.id) ?? []).map(assignment => assignment.characterId))],
      nodeId: node?.id, nodeTreeId: node && editorTreeId(state, node.tree) };
  });
}

export function replaceManagedCards(state: Campaign, next: ManagedCard[], previous: ManagedCard[]): Campaign {
  const actual = new Map(state.abilities.map(card => [card.id, card]));
  const before = new Map(previous.map(card => [card.id, card]));
  const nextIds = new Set(next.map(card => card.id));
  const active = new Set(state.characters.map(player => player.id));
  const changed = next.filter(card => before.get(card.id) !== card);
  const desired = new Map(changed.filter(card => !sameAssignees(before.get(card.id), card)).map(card => [card.id, assignees(state, card.assignedTo)]));
  const assignments = state.assignments.filter(row => row.kind !== "ability" || nextIds.has(row.recordId) && (!active.has(row.characterId) || !desired.has(row.recordId) || desired.get(row.recordId)?.has(row.characterId)));
  for (const row of assignments) if (row.kind === "ability") desired.get(row.recordId)?.delete(row.characterId);
  for (const [recordId, players] of desired) for (const characterId of players) assignments.push({ id: id(), recordId, characterId, kind: "ability" });

  const moved = changed.filter(card => card.nodeId !== before.get(card.id)?.nodeId);
  const movedIds = new Set(moved.map(card => card.id));
  const placements = grouped(moved.filter(card => card.nodeId), card => card.nodeId!);
  const nodeIds = new Set(state.talents.map(node => node.id));
  if (moved.some(card => card.nodeId && !nodeIds.has(card.nodeId))) throw new Error("The selected node is no longer available.");
  const talents = state.talents.map(node => {
    const oldCardIds = talentCardIds(node);
    const cardIds = [...oldCardIds.filter(cardId => nextIds.has(cardId) && !movedIds.has(cardId)), ...(placements.get(node.id) ?? []).map(card => card.id)];
    if (oldCardIds.join("\n") === cardIds.join("\n")) return node;
    if (cardIds.length > 3 && cardIds.length > oldCardIds.length) throw new Error("A node can hold up to three cards.");
    return { ...node, cardIds, abilityId: cardIds[0] ?? "" };
  });
  const abilities = next.map(card => {
    const old = actual.get(card.id);
    if (old && before.get(card.id) === card) return old;
    const html = card.effect === old?.editor?.html ? card.effect : sanitizeRichHtml(card.effect);
    return { ...old, id: card.id, name: card.name.trim(), kind: card.type, cost: card.actionCost,
      range: card.campaignFields?.range ?? "", roll: card.campaignFields?.roll || undefined,
      imageId: option(card.campaignFields?.image),
      description: htmlSummary(html), editor: { html, tags: card.tags, fields: card.customFields, everyone: card.assignedTo.includes("all") } };
  });
  const library = state.editorLibrary;
  const clean = (ids: string[]) => ids.filter(cardId => nextIds.has(cardId));
  const playerPlacements = library?.placements && actual.size > 0 && [...actual.keys()].some(cardId => !nextIds.has(cardId)) ? Object.fromEntries(Object.entries(library.placements)
    .map(([playerId, data]): [string, CardPlacements] => [playerId, {
      magic: data.magic.map(list => ({ ...list, tiers: Object.fromEntries(MAGIC_TIER_ORDER.map(tier => [tier, clean(list.tiers[tier])])) as typeof list.tiers,
        learnedCardIds: list.learnedCardIds && clean(list.learnedCardIds) })),
      levels: data.levels.map(level => ({ ...level, cardIds: undefined, cardEntries: getLevelCategoryEntries(level).filter(entry => nextIds.has(entry.cardId)) })),
    }])) : library?.placements;
  return { ...state, abilities, assignments, talents, editorLibrary: library && { ...library, placements: playerPlacements } };
}
