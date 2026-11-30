import { putRecord, talentCardIds, talentPrerequisites, type NodeLink, type NodePosition, type Talent } from "./campaign-model";
import { id, type Campaign } from "./model";

export const treeLabel = (name: string) => name || "Untitled tree";
export const treeOptions = (names: string[]) => names.map(name => ({ value: name, label: treeLabel(name) }));

export function campaignTreeNames(campaign: Campaign) {
  return [...new Set([...campaign.treeAccess.map(row => row.tree), ...campaign.talents.map(row => row.tree)])]
    .sort((a, b) => a.localeCompare(b));
}

function hasTree(campaign: Campaign, name: string) {
  return campaign.treeAccess.some(row => row.tree === name) || campaign.talents.some(row => row.tree === name);
}

function availableTreeName(campaign: Campaign, name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 120) throw new Error("Enter a tree name up to 120 characters.");
  if (campaignTreeNames(campaign).some(tree => tree.toLowerCase() === trimmed.toLowerCase())) throw new Error("A tree with that name already exists.");
  return trimmed;
}

export function createTree(campaign: Campaign, name: string): Campaign {
  const tree = availableTreeName(campaign, name);
  return { ...campaign, treeAccess: [...campaign.treeAccess, { id: id(), tree, scope: "Selected characters", characterIds: [] }] };
}

export function renameTree(campaign: Campaign, source: string, replacement: string): Campaign {
  if (!hasTree(campaign, source)) throw new Error("This tree is unavailable.");
  const tree = replacement.trim();
  if (tree === source) return campaign;
  if (source.toLowerCase() === tree.toLowerCase()) {
    if (campaignTreeNames(campaign).includes(tree)) throw new Error("A tree with that name already exists.");
  } else availableTreeName(campaign, tree);
  return {
    ...campaign,
    talents: campaign.talents.map(node => node.tree === source ? { ...node, tree } : node),
    treeAccess: campaign.treeAccess.map(row => row.tree === source ? { ...row, tree } : row),
  };
}

export function copyTree(campaign: Campaign, source: string, name: string): Campaign {
  if (!hasTree(campaign, source)) throw new Error("This tree is unavailable.");
  const tree = name.trim();
  const next = createTree(campaign, tree);
  const nodes = campaign.talents.filter(node => node.tree === source);
  const replacementIds = new Map(nodes.map(node => [node.id, id()]));
  const copies = nodes.map(node => {
    const prerequisiteIds = talentPrerequisites(node).map(key => replacementIds.get(key) ?? key);
    return { ...node, tree, id: replacementIds.get(node.id)!, prerequisiteIds, prerequisiteId: prerequisiteIds[0] ?? "" };
  });
  const links = campaign.nodeLinks.flatMap(link =>
    replacementIds.has(link.fromId) && replacementIds.has(link.toId) ?
      [{ id: id(), fromId: replacementIds.get(link.fromId)!, toId: replacementIds.get(link.toId)! }] : []);
  return { ...next, talents: [...next.talents, ...copies], nodeLinks: [...next.nodeLinks, ...links] };
}

function keepEmptyTree(campaign: Campaign, tree: string) {
  return hasTree(campaign, tree) ? campaign
    : { ...campaign, treeAccess: [...campaign.treeAccess, { id: id(), tree, scope: "Everyone" as const, characterIds: [] }] };
}

function removeNodes(campaign: Campaign, nodeIds: Set<string>): Campaign {
  if (campaign.unlocks.some(row => nodeIds.has(row.talentId))) throw new Error("Characters have unlocked nodes in this selection.");
  if (campaign.talents.some(row => !nodeIds.has(row.id) && talentPrerequisites(row).some(key => nodeIds.has(key)))) {
    throw new Error("Remove the prerequisite references to these nodes first.");
  }
  return {
    ...campaign,
    talents: campaign.talents.filter(row => !nodeIds.has(row.id)),
    nodeLinks: campaign.nodeLinks.filter(row => !nodeIds.has(row.fromId) && !nodeIds.has(row.toId)),
  };
}

export function deleteTree(campaign: Campaign, tree: string): Campaign {
  const next = removeNodes(campaign, new Set(campaign.talents.filter(node => node.tree === tree).map(node => node.id)));
  return { ...next, treeAccess: next.treeAccess.filter(row => row.tree !== tree) };
}

export function deleteNode(campaign: Campaign, node: Talent): Campaign {
  return keepEmptyTree(removeNodes(campaign, new Set([node.id])), node.tree);
}

function validatePrerequisites(campaign: Campaign, id: string, required: string[]) {
  const byId = new Map(campaign.talents.map(row => [row.id, row]));
  if (required.some(key => !byId.has(key) && key !== id)) throw new Error("Choose prerequisites from existing nodes.");
  const visited = new Set<string>();
  const pending = [...required];
  while (pending.length) {
    const key = pending.pop()!;
    if (key === id) throw new Error("Prerequisites cannot form a loop.");
    if (visited.has(key)) continue;
    visited.add(key);
    const prerequisite = byId.get(key);
    if (prerequisite) pending.push(...talentPrerequisites(prerequisite));
  }
}

export function saveTreeNode(campaign: Campaign, node: Talent): Campaign {
  const previous = campaign.talents.find(row => row.id === node.id);
  if (!hasTree(campaign, node.tree)) throw new Error("Choose an existing tree.");
  if (node.hint && node.hint.length > 500) throw new Error("Use 500 characters or fewer for the hint.");
  if (node.color && !/^#[0-9a-f]{6}$/i.test(node.color)) throw new Error("Enter a color like #51634a or leave it blank.");
  const prerequisiteIds = talentPrerequisites(node);
  const cardIds = talentCardIds(node);
  if (!previous || JSON.stringify(prerequisiteIds) !== JSON.stringify(talentPrerequisites(previous))) {
    validatePrerequisites(campaign, node.id, prerequisiteIds);
  }
  if ((!previous || JSON.stringify(cardIds) !== JSON.stringify(talentCardIds(previous))) &&
    (cardIds.length > 3 || cardIds.some(key => !campaign.abilities.some(card => card.id === key)))) {
    throw new Error("Choose up to three cards from the library.");
  }
  const next = { ...campaign, talents: putRecord(campaign.talents,
    { ...node, prerequisiteIds, prerequisiteId: prerequisiteIds[0] ?? "", cardIds, abilityId: cardIds[0] ?? "" }) };
  if (!previous || previous.tree === node.tree) return next;
  return keepEmptyTree({
    ...next, nodeLinks: next.nodeLinks.filter(link => link.fromId !== node.id && link.toId !== node.id),
  }, previous.tree);
}

export function moveTreeNode(campaign: Campaign, nodeId: string, position?: NodePosition): Campaign {
  return { ...campaign, talents: campaign.talents.map(node => node.id === nodeId ? { ...node, position } : node) };
}

export type TreeLayoutEdit =
  | { kind: "position"; tree: string; nodeId: string; before?: NodePosition; after?: NodePosition }
  | { kind: "link"; tree: string; link: NodeLink; removedIndex: number };

export const sameTreePosition = (left?: NodePosition, right?: NodePosition) => left?.x === right?.x && left?.y === right?.y;

export function treeLinkBetween(link: NodeLink, from: string, to: string) {
  return (link.fromId === from && link.toId === to) || (link.fromId === to && link.toId === from);
}

export function toggleNodeLink(campaign: Campaign, fromId: string, toId: string): Campaign {
  const from = campaign.talents.find(node => node.id === fromId);
  const to = campaign.talents.find(node => node.id === toId);
  if (!from || !to || fromId === toId || from.tree !== to.tree) throw new Error("Choose two different nodes in the same tree.");
  const existing = campaign.nodeLinks.find(link => treeLinkBetween(link, fromId, toId));
  return { ...campaign, nodeLinks: existing ? campaign.nodeLinks.filter(link => link.id !== existing.id)
    : [...campaign.nodeLinks, { id: id(), fromId, toId }] };
}

export function undoTreeLayoutEdit(campaign: Campaign, edit: TreeLayoutEdit): Campaign {
  if (edit.kind === "position") {
    const current = campaign.talents.find(node => node.id === edit.nodeId && node.tree === edit.tree);
    if (!current || !sameTreePosition(current.position, edit.after)) return campaign;
    return moveTreeNode(campaign, edit.nodeId, edit.before);
  }
  const { link, removedIndex } = edit;
  if (removedIndex < 0) {
    if (!campaign.nodeLinks.some(row => row.id === link.id)) return campaign;
    return { ...campaign, nodeLinks: campaign.nodeLinks.filter(row => row.id !== link.id) };
  }
  const inTree = (id: string) => campaign.talents.some(node => node.id === id && node.tree === edit.tree);
  if (!inTree(link.fromId) || !inTree(link.toId) || campaign.nodeLinks.some(row => treeLinkBetween(row, link.fromId, link.toId))) {
    return campaign;
  }
  return { ...campaign, nodeLinks: [...campaign.nodeLinks.slice(0, removedIndex), link, ...campaign.nodeLinks.slice(removedIndex)] };
}
