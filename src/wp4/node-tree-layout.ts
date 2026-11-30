import { talentPrerequisites, type NodeLink, type NodePosition, type Talent } from "./campaign-model.ts";

export const nodeWidth = 154;
export const nodeHeight = 80;
export const minTreeZoom = .2;
export const maxTreeZoom = 1.6;
export const clampTreeZoom = (value: number) => Math.min(maxTreeZoom, Math.max(minTreeZoom, value));
const sideInset = nodeWidth / 2 + 16;
const topInset = nodeHeight / 2 + 16;

export function treePoint(position: NodePosition, width: number, height: number): NodePosition {
  return {
    x: sideInset + position.x / 100 * (width - sideInset * 2),
    y: topInset + position.y / 100 * (height - topInset * 2),
  };
}

function percent(value: number, length: number, inset: number) {
  return Math.round(Math.min(100, Math.max(0, (value - inset) * 100 / (length - inset * 2))) * 10) / 10;
}

export function treePosition(x: number, y: number, width: number, height: number): NodePosition {
  return { x: percent(x, width, sideInset), y: percent(y, height, topInset) };
}

export function pathNodes(start: string, edges: { from: string; to: string }[]) {
  const next = new Map<string, string[]>();
  for (const edge of edges) {
    const destinations = next.get(edge.from) ?? [];
    destinations.push(edge.to);
    next.set(edge.from, destinations);
  }
  const visited = new Set<string>();
  const pending = [start];
  while (pending.length > 0) {
    const node = pending.pop()!;
    if (visited.has(node)) continue;
    visited.add(node);
    pending.push(...(next.get(node) ?? []));
  }
  return visited;
}

export function layoutTree(nodes: Talent[], links: NodeLink[] = []) {
  const inTree = new Map(nodes.map(node => [node.id, node]));
  const children = new Map<string, string[]>();
  const parents = new Map<string, number>();
  const edges: { id: string; from: string; to: string; visual?: boolean }[] = [];
  for (const node of nodes) {
    const dependencies = talentPrerequisites(node).filter(id => id !== node.id && inTree.has(id));
    parents.set(node.id, dependencies.length);
    for (const from of dependencies) {
      const targets = children.get(from) ?? [];
      targets.push(node.id);
      children.set(from, targets);
      edges.push({ id: `prerequisite-${from}:${node.id}`, from, to: node.id });
    }
  }
  const ranks = new Map<string, number>();
  const queue = nodes.filter(node => parents.get(node.id) === 0).map(node => node.id);
  for (let index = 0; index < queue.length; index++) {
    const id = queue[index];
    const rank = inTree.get(id)?.rank ?? ranks.get(id) ?? 0;
    for (const target of children.get(id) ?? []) {
      ranks.set(target, Math.max(ranks.get(target) ?? 0, rank + 1));
      const pending = parents.get(target)! - 1;
      parents.set(target, pending);
      if (pending === 0) queue.push(target);
    }
  }
  const lanes = new Map<number, Talent[]>();
  for (const node of nodes) {
    const rank = node.rank ?? ranks.get(node.id) ?? 0;
    const lane = lanes.get(rank) ?? [];
    lane.push(node);
    lanes.set(rank, lane);
  }
  const step = nodeHeight + 50;
  const maxRank = Math.max(0, ...lanes.keys());
  const width = Math.max(520, ...[...lanes.values()].map(lane => lane.length * (nodeWidth + 28) + 24));
  const height = Math.max(330, maxRank * step + topInset * 2 + 24);
  const positions = [...lanes].flatMap(([rank, lane]) => lane.map((node, column) => ({
    node, ...(node.position ? treePoint(node.position, width, height) : {
      x: width / 2 + (column - (lane.length - 1) / 2) * (nodeWidth + 28),
      y: (height + maxRank * step) / 2 - rank * step,
    }),
  })));
  for (const link of links) {
    if (inTree.has(link.fromId) && inTree.has(link.toId)) {
      edges.push({ id: link.id, from: link.fromId, to: link.toId, visual: true });
    }
  }
  return { width, height, positions, edges };
}
