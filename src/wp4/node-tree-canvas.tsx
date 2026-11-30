import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Check, EyeOff, Link2, Lock, Minus, Plus } from "lucide-react";
import { talentLabel, talentStatus, type NodeLink, type NodePosition, type Talent } from "./campaign-model";
import { clampTreeZoom, layoutTree, maxTreeZoom, minTreeZoom, nodeHeight, nodeWidth, pathNodes, treePoint, treePosition } from "./node-tree-layout";
import { Action, Panel } from "./ui";

type Training = Parameters<typeof talentStatus>[1];
type NodeDrag = { node: string; pointer: number; client: NodePosition; center: NodePosition; position?: NodePosition };
type Pan = { pointer: number; client: NodePosition; scroll: NodePosition };
const gridStep = 5;

function edgePath(start: NodePosition, end: NodePosition, visual: boolean) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const offset = visual ? 8 : 0;
  if (Math.abs(dx) / nodeWidth > Math.abs(dy) / nodeHeight) {
    const inset = Math.sign(dx) * Math.min(nodeWidth / 2 + 4, Math.abs(dx) / 3);
    const x1 = start.x + inset;
    const x2 = end.x - inset;
    return `M ${x1} ${start.y + offset} C ${(x1 + x2) / 2} ${start.y + offset}, ${(x1 + x2) / 2} ${end.y + offset}, ${x2} ${end.y + offset}`;
  }
  const inset = Math.sign(dy) * Math.min(nodeHeight / 2 + 4, Math.abs(dy) / 3);
  const y1 = start.y + inset;
  const y2 = end.y - inset;
  return `M ${start.x + offset} ${y1} C ${start.x + offset} ${(y1 + y2) / 2}, ${end.x + offset} ${(y1 + y2) / 2}, ${end.x + offset} ${y2}`;
}

export function NodeTreeCanvas({ name, nodes, links, selected, select, training, moveNode, linkFrom, focus,
  expanded = false, preferredZoom, onZoomChange, snap = false, onSnapChange }: {
  name: string; nodes: Talent[]; links: NodeLink[]; selected?: string; select: (id: string) => void;
  training?: Training; moveNode?: (id: string, position: NodePosition) => void; linkFrom?: string; focus?: { id: string };
  expanded?: boolean; preferredZoom?: number; onZoomChange?: (zoom: number) => void; snap?: boolean; onSnapChange?: (snap: boolean) => void;
}) {
  const [zoom, setZoom] = useState(preferredZoom ?? 1);
  const [draft, setDraft] = useState<{ id: string; position: NodePosition } | null>(null);
  const [overview, setOverview] = useState(false);
  const [path, setPath] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<NodeDrag | null>(null);
  const pan = useRef<Pan | null>(null);
  const suppressClick = useRef("");
  const initialFit = useRef(false);
  const lastFocus = useRef<typeof focus>(undefined);
  const markerId = useId();
  const { width, height, positions, edges } = useMemo(() => layoutTree(nodes, links), [nodes, links]);
  const coordinates = new Map(positions.map(row => [row.node.id,
    draft?.id === row.node.id ? treePoint(draft.position, width, height) : row]));
  const focused = useMemo(() => path && nodes.some(node => node.id === path) ? pathNodes(path, edges) : undefined, [path, nodes, edges]);
  const firstGridPoint = treePoint({ x: 0, y: 0 }, width, height);
  const lastGridPoint = treePoint({ x: 100, y: 100 }, width, height);
  const gridWidth = lastGridPoint.x - firstGridPoint.x;
  const gridHeight = lastGridPoint.y - firstGridPoint.y;
  const fittingZoom = (view: HTMLDivElement) => clampTreeZoom(Math.min((view.clientWidth - 2) / width,
    (expanded ? view.clientHeight - 2 : 468) / height, expanded ? maxTreeZoom : 1));
  const changeZoom = (value: number) => {
    const next = clampTreeZoom(value);
    setZoom(next);
    onZoomChange?.(next);
  };
  const fit = () => {
    const view = viewport.current;
    if (!view) return;
    changeZoom(fittingZoom(view));
    view.scrollTo(0, 0);
  };
  useEffect(() => {
    const view = viewport.current;
    if (!view || initialFit.current || preferredZoom !== undefined) return;
    const frame = requestAnimationFrame(() => {
      if (!view.clientWidth) return;
      initialFit.current = true;
      setZoom(fittingZoom(view));
    });
    return () => cancelAnimationFrame(frame);
  }, [width, height, preferredZoom, expanded]);
  useEffect(() => {
    if (!focus || lastFocus.current === focus) return;
    const point = positions.find(row => row.node.id === focus.id);
    const view = viewport.current;
    if (!view || !point) return;
    const frame = requestAnimationFrame(() => {
      lastFocus.current = focus;
      const shift = Math.max(0, (view.clientWidth - width * zoom) / 2);
      view.scrollTo(point.x * zoom + shift - view.clientWidth / 2, point.y * zoom - view.clientHeight / 2);
    });
    return () => cancelAnimationFrame(frame);
  }, [focus, positions, zoom, width]);

  const beginDrag = (event: PointerEvent<HTMLButtonElement>, node: string, center: NodePosition) => {
    suppressClick.current = "";
    if (!moveNode || event.button !== 0 || !event.isPrimary) return;
    drag.current = { node, center, pointer: event.pointerId, client: { x: event.clientX, y: event.clientY } };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const dragNode = (event: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const dx = event.clientX - active.client.x;
    const dy = event.clientY - active.client.y;
    if (!active.position && Math.hypot(dx, dy) < 4) return;
    const point = treePosition(active.center.x + dx / zoom, active.center.y + dy / zoom, width, height);
    active.position = snap ? {
      x: Math.round(point.x / gridStep) * gridStep, y: Math.round(point.y / gridStep) * gridStep,
    } : point;
    setDraft({ id: active.node, position: active.position });
  };
  const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    drag.current = null;
    setDraft(null);
    if (event.type === "pointerup" && active.position && moveNode) {
      suppressClick.current = active.node;
      moveNode(active.node, active.position);
    }
  };
  const beginPan = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0 || event.pointerType === "touch" || !(event.target instanceof Element) ||
      event.target.closest(".wp-tree-node")) return;
    const view = event.currentTarget;
    if (event.clientX > view.getBoundingClientRect().left + view.clientWidth ||
        event.clientY > view.getBoundingClientRect().top + view.clientHeight) return;
    pan.current = { pointer: event.pointerId, client: { x: event.clientX, y: event.clientY }, scroll: { x: view.scrollLeft, y: view.scrollTop } };
    view.setPointerCapture(event.pointerId);
  };
  const panCanvas = (event: PointerEvent<HTMLDivElement>) => {
    const active = pan.current;
    if (!active || active.pointer !== event.pointerId) return;
    event.currentTarget.scrollTo(active.scroll.x - (event.clientX - active.client.x), active.scroll.y - (event.clientY - active.client.y));
  };
  const endPan = (event: PointerEvent<HTMLDivElement>) => {
    if (pan.current?.pointer === event.pointerId) pan.current = null;
  };
  const controls = <div className="wp-compact-actions wp-node-canvas-actions">
    <Action secondary aria-label="Zoom out of tree" disabled={zoom <= minTreeZoom} onClick={() => changeZoom(zoom - .2)}><Minus size={15}/></Action>
    <Action secondary onClick={fit}>Fit tree</Action>
    <Action secondary aria-label="Zoom in on tree" disabled={zoom >= maxTreeZoom} onClick={() => changeZoom(zoom + .2)}><Plus size={15}/></Action>
    <output className="wp-tree-zoom-value" aria-label="Tree zoom">{Math.round(zoom * 100)}%</output>
    {!training && <Action secondary aria-pressed={overview} onClick={() => setOverview(!overview)}>Overview</Action>}
  </div>;
  const canvas = <>
    {!training && <div className="wp-compact-actions wp-tree-layout-options">
      {onSnapChange && <label className="wp-workspace-toggle"><input type="checkbox" checked={snap} onChange={event => onSnapChange(event.target.checked)}/>Snap to grid</label>}
      {edges.length > 0 && <Action secondary onClick={() => setPath(focused ? "" : selected ?? "")}>{focused ? "Show all paths" : "Focus path"}</Action>}
    </div>}
    <div ref={viewport} className="wp-tree-viewport" data-editable={!!moveNode} role="region" aria-label={`${name} node diagram`} tabIndex={0}
      onPointerDown={beginPan} onPointerMove={panCanvas} onPointerUp={endPan} onPointerCancel={endPan} onLostPointerCapture={endPan}>
      <div className="wp-tree-size" style={{ width: width * zoom, height: height * zoom }}>
        <div className="wp-tree-plot" style={{ width, height, transform: `scale(${zoom})` }}>
          {snap && moveNode && <div className="wp-tree-grid" aria-hidden="true" style={{
            left: firstGridPoint.x - 1, top: firstGridPoint.y - 1, width: gridWidth + 2, height: gridHeight + 2,
            backgroundSize: `${gridWidth * gridStep / 100}px ${gridHeight * gridStep / 100}px`,
          }}/>}
          <svg width={width} height={height} aria-hidden="true">
            <defs><marker id={markerId} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <polygon points="0,0 6,3 0,6" className="wp-tree-arrow"/>
            </marker></defs>
            {edges.map(edge => <path key={edge.id} data-visual={!!edge.visual} data-met={training?.unlocked.has(edge.from)}
              data-dimmed={focused && (!focused.has(edge.from) || !focused.has(edge.to))}
              markerEnd={edge.visual ? undefined : `url(#${markerId})`}
              d={edgePath(coordinates.get(edge.from)!, coordinates.get(edge.to)!, !!edge.visual)}/>)}
          </svg>
          {positions.map(({ node }) => {
            const hidden = training && node.shrouded && !training.unlocked.has(node.id);
            const label = training ? talentLabel(node, training.unlocked) : node.name;
            const state = training && talentStatus(node, training);
            const { x, y } = coordinates.get(node.id)!;
            return <button type="button" key={node.id} className="wp-tree-node"
              style={{ left: x, top: y, width: nodeWidth, height: nodeHeight, "--wp-node-color": hidden ? undefined : node.color } as CSSProperties}
              aria-pressed={selected === node.id} data-status={state} data-link-from={linkFrom === node.id} data-dragging={draft?.id === node.id}
              data-dimmed={focused && !focused.has(node.id) && selected !== node.id}
              aria-label={state ? `${label}, ${state}` : label}
              onPointerDown={event => beginDrag(event, node.id, { x, y })} onPointerMove={dragNode}
              onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
              onClick={event => {
                if (event.detail && suppressClick.current === node.id) { suppressClick.current = ""; return; }
                select(node.id);
              }}>
              <strong>{label}</strong>
              <span>{hidden ? <EyeOff size={13}/> : <i className="wp-tree-mark" data-shape={node.shape ?? "Circle"}/>}
                {state === "Unlocked" ? <><Check size={13}/>Unlocked</> : <>
                  {state && state !== "Available" && <Lock size={12}/>}
                  {node.cost} {node.cost === 1 ? "point" : "points"}
                </>}
                {!hidden && node.externalSource && <Link2 size={13}/>}
              </span>
            </button>;
          })}
        </div>
      </div>
    </div>
    {overview && <button className="wp-tree-overview" type="button" aria-label="Center the tree on the selected node" onClick={() => {
      const view = viewport.current;
      const center = selected ? coordinates.get(selected) : undefined;
      if (view) view.scrollTo((center?.x ?? width / 2) * zoom - view.clientWidth / 2, (center?.y ?? height / 2) * zoom - view.clientHeight / 2);
    }}>
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {edges.map(edge => <path key={edge.id} data-visual={!!edge.visual} d={edgePath(coordinates.get(edge.from)!, coordinates.get(edge.to)!, !!edge.visual)}/>)}
        {positions.map(({ node }) => {
          const point = coordinates.get(node.id)!;
          return <circle key={node.id} cx={point.x} cy={point.y} r={16} fill={node.color ?? "currentColor"} data-active={selected === node.id}/>;
        })}
      </svg>
    </button>}
  </>;
  return expanded ? <section className="wp-tree-canvas-expanded" aria-label="Tree canvas">
    {controls}{canvas}
  </section> : <Panel title={name} actions={controls}>{canvas}</Panel>;
}
