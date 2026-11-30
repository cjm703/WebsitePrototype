import type { NodeTree, NodeTreeNode } from "../../app/components/node-trees";
import { nodeShapes, talentCardIds, talentPrerequisites, type NodeLink, type Talent, type TreeAccess } from "../campaign-model";
import { id, type Campaign } from "../model";

function legacyTreeId(campaign: Campaign, name: string) {
  return `wp4-tree-${campaign.talents.find(node => node.tree === name)?.id ?? name}`;
}

export function editorTreeId(campaign: Campaign, name: string) {
  return campaign.treeAccess.find(row => row.tree === name)?.id ?? legacyTreeId(campaign, name);
}

export function editorTrees(campaign: Campaign): NodeTree[] {
  const order = [...new Set([...campaign.treeAccess.map(row => row.tree), ...campaign.talents.map(node => node.tree)])];
  const nodeById = new Map(campaign.talents.map(node => [node.id, node]));
  const treeIds = new Map(order.map(name => [name, editorTreeId(campaign, name)]));
  return order.map(name => {
    const access = campaign.treeAccess.find(row => row.tree === name);
    const records = campaign.talents.filter(node => node.tree === name);
    const nodes = records.map((node, index): NodeTreeNode => {
      const required = talentPrerequisites(node);
      const inTree = required.filter(nodeId => nodeById.get(nodeId)?.tree === name);
      const crossTreePrerequisites = required.flatMap(nodeId => {
        const source = nodeById.get(nodeId);
        return source && source.tree !== name ? [{ treeId: treeIds.get(source.tree)!, nodeId }] : [];
      });
      return { id: node.id, label: node.name, description: node.description, hint: node.hint, externalSource: node.externalSource,
        x: node.position?.x ?? 50, y: node.position?.y ?? 50, rank: node.rank ?? index, pointCost: node.cost,
        cardIds: talentCardIds(node), prerequisites: inTree, crossTreePrerequisites,
        prerequisiteMode: node.prerequisiteMode === "Any" ? "any" : "all", shrouded: node.shrouded,
        color: node.color, shape: node.shape?.toLowerCase() as NodeTreeNode["shape"] };
    });
    return { id: treeIds.get(name)!, name, assignedTo: !access || access.scope === "Everyone" ? ["all"] : access.characterIds,
      nodes, connections: campaign.nodeLinks.flatMap(link => nodeById.get(link.fromId)?.tree === name && nodeById.get(link.toId)?.tree === name ? [{ from: link.fromId, to: link.toId }] : []) };
  });
}

export function replaceEditorTrees(campaign: Campaign, trees: NodeTree[]): Campaign {
  const nodeOwners = new Map<string, string>();
  const availableCards = new Set(campaign.abilities.map(card => card.id));
  const treeNames = new Set<string>();
  for (const tree of trees) {
    const name = tree.name.trim().toLowerCase();
    if (treeNames.has(name)) throw new Error("Give each node tree a different name.");
    treeNames.add(name);
    for (const node of tree.nodes) {
      if (nodeOwners.has(node.id)) throw new Error("Each node must have a unique ID.");
      nodeOwners.set(node.id, tree.id);
    }
  }

  const oldNodes = new Map(campaign.talents.map(node => [node.id, node]));
  const maxRank = new Map(trees.map(tree => [tree.id, Math.max(1, ...tree.nodes.map(node => node.rank))]));
  const talents: Talent[] = trees.flatMap(tree => tree.nodes.map(node => {
    const previous = oldNodes.get(node.id);
    const prerequisiteIds = [...new Set([
      ...node.prerequisites.filter(required => nodeOwners.get(required) === tree.id),
      ...(node.crossTreePrerequisites ?? []).filter(required => nodeOwners.get(required.nodeId) === required.treeId).map(required => required.nodeId),
    ])];
    const cardIds = [...new Set(node.cardIds.filter(cardId => availableCards.has(cardId)))];
    const rank = Math.round(node.rank);
    if (rank < 0 || rank > 100) throw new Error("Rank must be between 0 and 100.");
    return { ...previous, id: node.id, name: node.label.trim() || "New Node", tree: tree.name.trim(),
      description: node.description ?? "", cost: node.pointCost ?? previous?.cost ?? 1, hint: node.hint, externalSource: node.externalSource,
      prerequisiteIds, prerequisiteId: prerequisiteIds[0] ?? "", prerequisiteMode: node.prerequisiteMode === "any" ? "Any" : "All",
      cardIds, abilityId: cardIds[0] ?? "", position: { x: node.x, y: previous?.position && previous.rank === rank ? node.y : 100 - 100 * rank / maxRank.get(tree.id)! }, rank,
      shrouded: node.shrouded, color: node.color, shape: nodeShapes.find(shape => shape.toLowerCase() === node.shape) };
  }));
  ensureAcyclic(talents);
  const oldLinks = new Map(campaign.nodeLinks.map(link => [`${link.fromId}:${link.toId}`, link]));
  const links = new Map<string, NodeLink>();
  for (const tree of trees) for (const link of tree.connections) {
    if (link.from === link.to || nodeOwners.get(link.from) !== tree.id || nodeOwners.get(link.to) !== tree.id) continue;
    const key = `${link.from}:${link.to}`;
    links.set(key, oldLinks.get(key) ?? { id: id(), fromId: link.from, toId: link.to });
  }
  const treeAccess: TreeAccess[] = trees.map(tree => ({ id: tree.id, tree: tree.name.trim(),
    scope: tree.assignedTo.includes("all") ? "Everyone" : "Selected characters",
    characterIds: tree.assignedTo.filter(playerId => playerId !== "all"),
  }));
  return { ...campaign, talents, treeAccess, nodeLinks: [...links.values()], unlocks: campaign.unlocks.filter(unlock => nodeOwners.has(unlock.talentId)) };
}

function ensureAcyclic(nodes: Talent[]) {
  const waiting = new Map(nodes.map(node => [node.id, talentPrerequisites(node).length]));
  const dependents = new Map<string, string[]>();
  for (const node of nodes) for (const required of talentPrerequisites(node)) {
    const children = dependents.get(required);
    if (children) children.push(node.id);
    else dependents.set(required, [node.id]);
  }
  const ready = nodes.filter(node => waiting.get(node.id) === 0).map(node => node.id);
  for (let index = 0; index < ready.length; index++) for (const child of dependents.get(ready[index]) ?? []) {
    const count = waiting.get(child)! - 1;
    waiting.set(child, count);
    if (count === 0) ready.push(child);
  }
  if (ready.length !== nodes.length) throw new Error("A node cannot depend on itself through another prerequisite.");
}
