import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link2, Plus } from "lucide-react";
import { nodeShapes, putRecord, talentCardIds, talentPrerequisites, type NodePosition, type Talent, type TreeAccess } from "./campaign-model";
import { id, type Campaign } from "./model";
import { nodeEditorView, type EditorView } from "./node-editor-view";
import { useWP4Cloud } from "./cloud-context";
import { SETTING } from "./cloud-model";
import { NodeTreeCanvas } from "./node-tree-canvas";
import { layoutTree, treePosition } from "./node-tree-layout";
import { campaignTreeNames, copyTree, createTree, deleteNode, deleteTree, moveTreeNode, renameTree, saveTreeNode,
  sameTreePosition, toggleNodeLink, treeLabel, treeLinkBetween, treeOptions, undoTreeLayoutEdit, type TreeLayoutEdit } from "./node-tree-management";
import { Action, EditorDialog, EmptyState, ModalFrame, Notice, PageActions, Panel, type FormField, type PageProps } from "./ui";
import { FilterInput, FilterSelect, IndexButton, SubTabs, choicesFrom, matchesSearch, optionList } from "./workspace";

type TreeAction = "New tree" | "Rename tree" | "Duplicate tree" | "Delete tree" | "Edit assignment";
type NodeAction = "New node" | "Edit details" | "Edit prerequisites" | "Edit cards" | "Edit position" | "Add link" | "Delete node";
const tabs = ["Details", "Prerequisites", "Cards", "Links"];
const compactTreeWorkspace = "(max-width: 760px)";

export function TreeManagement({ campaign, update }: PageProps) {
  const names = campaignTreeNames(campaign);
  const { connection, settings } = useWP4Cloud();
  const view = nodeEditorView(settings[SETTING.nodeEditor]);
  const setView = (change: (previous: EditorView) => EditorView) => {
    if (connection) connection.setSetting(SETTING.nodeEditor, change(nodeEditorView(connection.read().cloud?.settings[SETTING.nodeEditor])));
  };
  const [dialog, setDialog] = useState<TreeAction>();
  const tree = view.tree !== null && names.includes(view.tree) ? view.tree : names[0];
  const selectedZoom = tree !== undefined && Object.hasOwn(view.zoom, tree) ? view.zoom[tree] : undefined;
  const assignment = campaign.treeAccess.find(row => row.tree === tree);
  const profiles = [...choicesFrom(campaign.characters), ...campaign.archivedCharacters
    .filter(row => assignment?.characterIds.includes(row.id)).map(row => ({ value: row.id, label: `${row.name} (archived)` }))];
  const assignedNames = profiles.filter(row => assignment?.characterIds.includes(row.value)).map(row => row.label);
  const close = () => setDialog(undefined);
  const seedName = dialog === "Duplicate tree" && tree !== undefined ? `${treeLabel(tree).slice(0, 115)} copy`
    : dialog === "Rename tree" ? tree : "";
  return <>
    <div className="wp-tree-library">
      <Panel title="Tree library" actions={<Action onClick={() => setDialog("New tree")}><Plus size={15}/>New tree</Action>}>
        {tree === undefined ? <p className="wp-help">Create a tree to add nodes and assign it to characters.</p> : <>
          <PageActions>
            <FilterSelect label="Tree" value={tree} options={treeOptions(names)} onChange={name => setView(old => ({ ...old, tree: name }))}/>
            <div className="wp-compact-actions">
              <Action secondary onClick={() => setDialog("Edit assignment")}>Edit assignment</Action>
              <Action secondary onClick={() => setDialog("Rename tree")}>Rename tree</Action>
              <Action secondary onClick={() => setDialog("Duplicate tree")}>Duplicate tree</Action>
              <Action secondary onClick={() => setDialog("Delete tree")}>Delete tree</Action>
            </div>
          </PageActions>
          <p className="wp-help">{assignment?.scope === "Selected characters"
            ? (assignedNames.length ? `Assigned to ${assignedNames.join(", ")}` : "No characters assigned")
            : "Available to every character"}</p>
        </>}
      </Panel>
    </div>
    {tree !== undefined && <TreeEditor key={tree} campaign={campaign} update={update} tree={tree} names={names}
      preferredZoom={selectedZoom} rememberZoom={zoom => setView(old => ({ tree, zoom: { ...old.zoom, [tree]: zoom } }))}/>}
    {(dialog === "New tree" || dialog === "Rename tree" || dialog === "Duplicate tree") &&
      <EditorDialog title={dialog} close={close} record={{ name: seedName }}
        fields={[{ key: "name", label: "Tree name", required: true, maxLength: 120 }]} save={value => {
          update(state => dialog === "New tree" ? createTree(state, value.name)
            : dialog === "Rename tree" ? renameTree(state, tree, value.name) : copyTree(state, tree, value.name));
          setView(old => {
            const zoom = { ...old.zoom };
            if (dialog === "Rename tree" && tree !== value.name && selectedZoom !== undefined) {
              delete zoom[tree];
              return { tree: value.name, zoom: { ...zoom, [value.name]: selectedZoom } };
            }
            return { tree: value.name, zoom };
          });
        }}/>}
    {dialog === "Delete tree" && <EditorDialog title={dialog} close={close} fields={[]} submitLabel="Delete tree"
      save={() => {
        update(state => deleteTree(state, tree));
        setView(old => {
          const zoom = { ...old.zoom };
          delete zoom[tree];
          return { tree: null, zoom };
        });
      }}>
      <p className="wp-preserve-text wide">Delete {treeLabel(tree)}, its nodes, and its links.</p>
    </EditorDialog>}
    {dialog === "Edit assignment" && <EditorDialog title={`Assign ${treeLabel(tree)}`} close={close} record={assignment ?? {}}
      fields={[
        { key: "scope", label: "Available to", type: "select", options: optionList("Everyone", "Selected characters"), default: "Everyone" },
        { key: "characterIds", label: "Characters", type: "choices", options: profiles, help: "This list applies to Selected characters." },
      ]} save={value => update(state => {
        const previous = state.treeAccess.find(row => row.tree === tree);
        const record: TreeAccess = { id: previous?.id ?? id(), tree, scope: value.scope, characterIds: value.characterIds };
        return { ...state, treeAccess: putRecord(state.treeAccess, record) };
      })}/>}
  </>;
}

function TreeEditor({ campaign, update, tree, names, preferredZoom, rememberZoom }: PageProps & {
  tree: string; names: string[]; preferredZoom?: number; rememberZoom: (zoom: number) => void;
}) {
  const nodes = useMemo(() => campaign.talents.filter(row => row.tree === tree), [campaign.talents, tree]);
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("Details");
  const [dialog, setDialog] = useState<NodeAction>();
  const [linking, setLinking] = useState(false);
  const [linkFrom, setLinkFrom] = useState("");
  const [focus, setFocus] = useState<{ id: string }>();
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [phonePanel, setPhonePanel] = useState<"settings" | "nodes">();
  const [snap, setSnap] = useState(false);
  const [undoStack, setUndoStack] = useState<TreeLayoutEdit[]>([]);
  const [undoMessage, setUndoMessage] = useState("");
  const expandButton = useRef<HTMLButtonElement>(null);
  const node = nodes.find(row => row.id === selected) ?? nodes[0];
  const from = nodes.find(row => row.id === linkFrom);
  const nodeById = new Map(nodes.map(row => [row.id, row]));
  const links = campaign.nodeLinks.filter(row => row.fromId === node?.id || row.toId === node?.id);
  const linkedIds = new Set(links.map(row => row.fromId === node?.id ? row.toId : row.fromId));
  const candidates = nodes.filter(row => row.id !== node?.id && !linkedIds.has(row.id));
  const close = () => setDialog(undefined);
  const recordLayout = (change: (state: Campaign) => { next: Campaign; edit?: TreeLayoutEdit }) => {
    let entry: TreeLayoutEdit | undefined;
    update(state => {
      const { next, edit } = change(state);
      entry = edit;
      return next;
    });
    if (entry) {
      const undoEntry = entry;
      setUndoStack(rows => [...rows.slice(-29), undoEntry]);
      setUndoMessage("");
    }
  };
  const editLink = (fromId: string, toId: string, mode: "toggle" | "add" | "remove" = "toggle") => recordLayout(state => {
    const removedIndex = state.nodeLinks.findIndex(row => treeLinkBetween(row, fromId, toId));
    if (mode === "add" && removedIndex >= 0 || mode === "remove" && removedIndex < 0) return { next: state };
    const previous = state.nodeLinks[removedIndex];
    const next = previous ? { ...state, nodeLinks: state.nodeLinks.filter(row => row.id !== previous.id) }
      : toggleNodeLink(state, fromId, toId);
    return { next, edit: { kind: "link", tree, link: previous ?? next.nodeLinks.at(-1)!, removedIndex } };
  });
  const undo = () => {
    const edit = undoStack.at(-1);
    if (!edit) return;
    let restored = false;
    update(state => {
      const next = undoTreeLayoutEdit(state, edit);
      restored = next !== state;
      return next;
    });
    setUndoStack(rows => rows.slice(0, -1));
    setUndoMessage(restored ? (edit.kind === "position" ? "Node move undone." : "Link change undone.") : "That edit is unavailable to undo.");
  };
  const undoShortcut = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "z" || !undoStack.length) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) return;
    event.preventDefault();
    undo();
  };
  const select = (nodeId: string, center = false) => {
    setError("");
    if (center) setFocus({ id: nodeId });
    if (linking && from && from.id !== nodeId) {
      try { editLink(from.id, nodeId); }
      catch (reason) { setError((reason as Error).message); }
      setLinkFrom("");
      return;
    }
    setSelected(nodeId);
    if (linking) {
      setLinkFrom(from?.id === nodeId ? "" : nodeId);
      setTab("Links");
    } else if (window.matchMedia(compactTreeWorkspace).matches) setPhonePanel("settings");
  };
  const move = (nodeId: string, position?: NodePosition) => {
    recordLayout(state => {
      const node = state.talents.find(row => row.id === nodeId && row.tree === tree);
      if (!node || sameTreePosition(node.position, position)) return { next: state };
      return { next: moveTreeNode(state, nodeId, position), edit: { kind: "position", tree, nodeId, before: node.position, after: position } };
    });
    setSelected(nodeId);
  };
  const duplicate = () => {
    if (!node) return;
    const copy = { ...node, id: id(), name: `${node.name.slice(0, 155)} copy` };
    if (copy.position) copy.position = {
      x: copy.position.x + (copy.position.x > 88 ? -12 : 12),
      y: copy.position.y + (copy.position.y > 70 ? -28 : 28),
    };
    try {
      update(state => saveTreeNode(state, copy));
      setSelected(copy.id);
      setFocus({ id: copy.id });
      setTab("Details");
      setError("");
    } catch (reason) { setError((reason as Error).message); }
  };
  const collapse = () => {
    setPhonePanel(undefined);
    setExpanded(false);
    requestAnimationFrame(() => expandButton.current?.focus({ preventScroll: true }));
  };
  const inspector = node && <>
    <SubTabs label="Node settings" options={tabs} value={tab} onChange={setTab}/>
    {tab === "Details" && <>
      <p className="wp-help">{node.cost} {node.cost === 1 ? "training point" : "training points"}{node.shrouded && " · Shrouded"}</p>
      {node.description && <p className="wp-preserve-text">{node.description}</p>}
      {node.hint && <p className="wp-preserve-text"><strong>Hint</strong> {node.hint}</p>}
      {node.externalSource && <p className="wp-preserve-text"><strong>External path</strong> {node.externalSource}</p>}
      <div className="wp-compact-actions wp-tree-inspector-actions">
        <Action secondary onClick={() => setDialog("Edit details")}>Edit details</Action>
        <Action secondary onClick={() => setDialog("Edit position")}>Edit position</Action>
        {node.position && <Action secondary onClick={() => move(node.id)}>Use automatic layout</Action>}
        <Action secondary onClick={duplicate}>Duplicate node</Action>
        <Action secondary onClick={() => setDialog("Delete node")}>Delete node</Action>
      </div>
    </>}
    {tab === "Prerequisites" && <>
      <p className="wp-help">{talentPrerequisites(node).length
        ? (node.prerequisiteMode === "Any" ? "Requires any of these nodes." : "Requires all of these nodes.")
        : "This node has no prerequisites."}</p>
      <ul className="wp-workspace-card-list">{talentPrerequisites(node).map(key => {
        const prerequisite = campaign.talents.find(row => row.id === key);
        return <li key={key}>{prerequisite?.name ?? "Missing node"}
          {prerequisite && prerequisite.tree !== tree && <small>{treeLabel(prerequisite.tree)}</small>}</li>;
      })}</ul>
      <Action secondary onClick={() => setDialog("Edit prerequisites")}>Edit prerequisites</Action>
    </>}
    {tab === "Cards" && <>
      {talentCardIds(node).length ? <ul className="wp-workspace-card-list">{talentCardIds(node).map(key =>
        <li key={key}>{campaign.abilities.find(row => row.id === key)?.name ?? "Missing card"}</li>)}</ul>
        : <p className="wp-help">This node grants no cards.</p>}
      <Action secondary onClick={() => setDialog("Edit cards")}>Edit cards</Action>
    </>}
    {tab === "Links" && <>
      <p className="wp-help">Dashed lines show paths on the tree. Set unlock rules in Prerequisites.</p>
      <ul className="wp-workspace-card-list">{links.map(row => {
        const other = nodeById.get(row.fromId === node.id ? row.toId : row.fromId);
        return <li className="wp-tree-connection" key={row.id}>
          <span>{other?.name ?? "Missing node"}</span>
          <Action secondary aria-label={`Remove link to ${other?.name ?? "missing node"}`}
            onClick={() => editLink(row.fromId, row.toId, "remove")}>Remove</Action>
        </li>;
      })}</ul>
      <Action secondary disabled={!candidates.length} onClick={() => setDialog("Add link")}>Add link</Action>
    </>}
  </>;
  const matchingNodes = nodes.filter(row => matchesSearch(query, row.name));
  const nodeList = node && <>
    <FilterInput label="Search nodes" value={query} onChange={setQuery}/>
    <div className="wp-index-list wp-tree-node-index">{matchingNodes.map(row =>
      <IndexButton selected={row.id === node.id} key={row.id} onClick={() => {
        setPhonePanel(undefined);
        select(row.id, true);
      }}>{row.name}</IndexButton>)}</div>
    {!matchingNodes.length && <p className="wp-help">No matching nodes.</p>}
  </>;
  const workspace = <div className="wp-tree-workspace" onKeyDown={undoShortcut}>
    <div className="wp-tree-workspace-tools">
      <Action onClick={() => setDialog("New node")}><Plus size={15}/>New node</Action>
      {nodes.length > 1 && <Action secondary aria-pressed={linking} onClick={() => {
        setLinking(!linking);
        setLinkFrom("");
      }}><Link2 size={15}/>Link mode</Action>}
      {node && <>
        <Action secondary disabled={!undoStack.length} title="Undo last move or link change" onClick={undo}>Undo</Action>
        {!expanded && <button ref={expandButton} type="button" className="wp-button secondary" onClick={() => setExpanded(true)}>Expand canvas</button>}
        <Action secondary className="wp-tree-phone-action" onClick={() => setPhonePanel("nodes")}>Find node</Action>
        <Action secondary className="wp-tree-phone-action" onClick={() => setPhonePanel("settings")}>Node settings</Action>
      </>}
    </div>
    <span className="wp-sr-only" role="status">{undoMessage}</span>
    {linking && nodes.length > 1 && <p className="wp-help wp-tree-instruction" role="status">{from
      ? `Select another node to add or remove a link with ${from.name}.`
      : "Select the first node to link."}</p>}
    {error && <Notice>{error}</Notice>}
    {node ? <div className="wp-tree-workbench">
      <div className="wp-tree-canvas-pane">
        <NodeTreeCanvas name={treeLabel(tree)} nodes={nodes} links={campaign.nodeLinks} selected={node.id} select={select}
          moveNode={linking ? undefined : move} linkFrom={from?.id} focus={focus} expanded={expanded}
          preferredZoom={preferredZoom} onZoomChange={rememberZoom} snap={snap} onSnapChange={setSnap}/>
      </div>
      <aside className="wp-tree-rail" aria-label="Node inspector and list">
        <Panel title={node.name}>{inspector}</Panel>
        <Panel title="Nodes">{nodeList}</Panel>
      </aside>
    </div> : <EmptyState title="No nodes yet">Add the first node to {treeLabel(tree)}.</EmptyState>}
  </div>;
  return <>
    {expanded ? <ModalFrame title={treeLabel(tree)} close={collapse} closeLabel="Collapse canvas" className="wp-tree-expanded">
      {workspace}
    </ModalFrame> : workspace}
    {node && phonePanel && <ModalFrame key={phonePanel} title={phonePanel === "settings" ? node.name : "Find node"}
      close={() => setPhonePanel(undefined)} closeLabel={phonePanel === "settings" ? "Close node settings" : "Close node list"} className="wp-tree-sheet">
      <div className="wp-tree-sheet-body">{phonePanel === "settings" ? inspector : nodeList}</div>
    </ModalFrame>}
    {(dialog === "New node" || (dialog === "Edit details" && node)) &&
      <NodeDetails record={dialog === "Edit details" ? node : undefined} tree={tree} names={names} close={close} save={draft => {
        update(state => saveTreeNode(state, draft));
        setSelected(draft.id);
        setFocus({ id: draft.id });
        setTab("Details");
      }}/>}
    {dialog === "Edit prerequisites" && node && <EditorDialog title={dialog} close={close} fields={[
      { key: "prerequisiteMode", label: "Require", type: "select", options: optionList("All", "Any"), default: "All" },
      { key: "prerequisiteIds", label: "Nodes", type: "choices", options: campaign.talents.filter(row => row.id !== node.id)
        .map(row => ({ value: row.id, label: `${row.name} · ${treeLabel(row.tree)}` })) },
    ]} record={{ prerequisiteMode: node.prerequisiteMode, prerequisiteIds: talentPrerequisites(node) }}
      save={value => update(state => saveTreeNode(state, { ...node, prerequisiteMode: value.prerequisiteMode, prerequisiteIds: value.prerequisiteIds }))}/>}
    {dialog === "Edit cards" && node && <EditorDialog title={dialog} close={close}
      fields={[{ key: "cardIds", label: "Cards granted when unlocked", type: "choices", options: choicesFrom(campaign.abilities), help: "Choose up to three cards." }]}
      record={{ cardIds: talentCardIds(node) }} save={value => update(state => saveTreeNode(state, { ...node, cardIds: value.cardIds }))}/>}
    {dialog === "Edit position" && node && <PositionEditor node={node} nodes={nodes} close={close} save={position => {
      move(node.id, position);
      setFocus({ id: node.id });
    }}/>}
    {dialog === "Add link" && node && candidates.length > 0 && <EditorDialog title={dialog} close={close}
      fields={[{ key: "nodeId", label: "Connect to", type: "select", options: choicesFrom(candidates), required: true, default: candidates[0].id }]}
      save={value => editLink(node.id, value.nodeId, "add")}/>}
    {dialog === "Delete node" && node && <EditorDialog title={dialog} close={close} fields={[]} submitLabel="Delete node" save={() => {
      update(state => deleteNode(state, node));
      setLinkFrom("");
      setLinking(false);
      setPhonePanel(undefined);
    }}><p className="wp-preserve-text wide">Delete {node.name} and its links.</p></EditorDialog>}
  </>;
}

function NodeDetails({ record, tree, names, close, save }: {
  record?: Talent; tree: string; names: string[]; close: () => void; save: (node: Talent) => void;
}) {
  const fields: FormField[] = [
    { key: "name", label: "Name", required: true },
    ...(record && names.length > 1 ? [{ key: "tree", label: "Tree", type: "select" as const, options: treeOptions(names) }] : []),
    { key: "cost", label: "Training point cost", type: "number", default: 1, max: 1000000, required: true },
    { key: "shape", label: "Shape", type: "select", options: optionList(...nodeShapes), default: "Circle" },
    { key: "color", label: "Color", maxLength: 7, help: "Use a hex color such as #51634a." },
    { key: "rank", label: "Rank for automatic layout", type: "number", min: -1, max: 100, default: -1, required: true,
      help: "Use −1 for prerequisite order. Higher ranks sit above lower ranks." },
    { key: "shrouded", label: "Shrouded until unlocked", type: "checkbox" },
    { key: "hint", label: "Player hint", maxLength: 500 },
    { key: "externalSource", label: "External path label", maxLength: 120 },
    { key: "description", label: "Description and rules", type: "textarea" },
  ];
  return <EditorDialog title={record ? "Edit node details" : "New node"} record={record ?? { tree }} fields={fields} close={close}
    save={value => save({
      ...record, ...value,
      id: record?.id ?? id(), tree: value.tree, name: value.name, cost: value.cost, description: value.description,
      abilityId: record?.abilityId ?? "", prerequisiteId: record?.prerequisiteId ?? "",
      color: value.color || undefined, rank: value.rank < 0 ? undefined : value.rank,
    })}/>;
}

function PositionEditor({ node, nodes, close, save }: { node: Talent; nodes: Talent[]; close: () => void; save: (position: NodePosition) => void }) {
  const { width, height, positions } = layoutTree(nodes);
  const point = positions.find(row => row.node.id === node.id)!;
  return <EditorDialog title="Edit position" close={close} fields={[
    { key: "x", label: "Horizontal position (%)", type: "number", step: "0.1", max: 100, required: true },
    { key: "y", label: "Vertical position (%)", type: "number", step: "0.1", max: 100, required: true },
  ]} record={node.position ?? treePosition(point.x, point.y, width, height)}
    save={value => save({ x: value.x, y: value.y })}/>;
}
