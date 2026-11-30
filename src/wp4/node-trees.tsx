import { lazy, Suspense, useState } from "react";
import {
  characterTraining, putRecord, talentCardIds, talentLabel, talentPrerequisites, talentStatus, treeIsAssigned,
  type Talent,
} from "./campaign-model";
import { id, type Campaign } from "./model";
import { NodeTreeCanvas } from "./node-tree-canvas";
import { TreeManagement } from "./node-tree-editor";
import { treeLabel, treeOptions } from "./node-tree-management";
import { Action, CharacterSelect, EditorDialog, EmptyState, Metric, Notice, PageActions, Panel, type PageProps } from "./ui";
import { FilterSelect, SubTabs } from "./workspace";
import { useWP4Cloud } from "./cloud-context";

const NodeEditorWorkspace = lazy(() => import("./node-editor-workspace").then(module => ({ default: module.NodeEditorWorkspace })));

const pointLabel = (count: number) => `${count} ${count === 1 ? "point" : "points"}`;
const assignedNodes = (campaign: Campaign, characterId: string) =>
  campaign.talents.filter(node => treeIsAssigned(campaign, node.tree, characterId));

export function NodeProgress({ campaign, characterId, open }: { campaign: Campaign; characterId: string; open: () => void }) {
  const training = characterTraining(campaign, characterId);
  const nodes = assignedNodes(campaign, characterId);
  const available = nodes.filter(node => talentStatus(node, training) === "Available");
  return <Panel title="Node progression" actions={<Action secondary onClick={open}>View node trees</Action>}>
    <div className="wp-feature-metrics"><Metric label="Training points" value={training.points}/><Metric label="Available to unlock" value={available.length}/></div>
    {available.length > 0 ? <>
      <ul className="wp-workspace-card-list">{available.slice(0, 4).map(node =>
        <li key={node.id}><span>{talentLabel(node, training.unlocked)}</span><small>{treeLabel(node.tree)} · {pointLabel(node.cost)}</small></li>)}</ul>
      {available.length > 4 && <p className="wp-help">{available.length - 4} more in Node Trees.</p>}
    </> : <p className="wp-help">{nodes.length ? "No nodes are ready to unlock." : "No node trees are assigned to this character."}</p>}
  </Panel>;
}

export function Talents(props: PageProps & { fixedCharacterId?: string; startManaging?: boolean }) {
  const [tab, setTab] = useState("Node editor");
  if (!props.startManaging) return <CharacterTrees {...props}/>;
  return <>
    <SubTabs label="Node Tree tools" options={["Node editor", "Layout tools", "Character trees"]} value={tab} onChange={setTab}/>
    {tab === "Node editor" && <Suspense fallback={<p className="wp-help">Loading editor…</p>}><NodeEditorWorkspace campaign={props.campaign}/></Suspense>}
    {tab === "Layout tools" && <TreeManagement {...props}/>}
    {tab === "Character trees" && <CharacterTrees {...props} manage/>}
  </>;
}

function CharacterTrees({ campaign, update, fixedCharacterId, manage = false }: PageProps & {
  fixedCharacterId?: string; manage?: boolean;
}) {
  const [chosen, setChosen] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [pointsOpen, setPointsOpen] = useState(false);
  const characterId = fixedCharacterId || (campaign.characters.some(row => row.id === chosen) ? chosen : campaign.characters[0]?.id) || "";
  const training = characterTraining(campaign, characterId);
  const nodes = assignedNodes(campaign, characterId);
  const names = [...new Set(nodes.map(node => node.tree))].sort((a, b) => a.localeCompare(b));
  const tree = selected !== null && names.includes(selected) ? selected : names[0];
  return <>
    <PageActions>
      {manage && <CharacterSelect campaign={campaign} value={characterId} onChange={setChosen}/>}
      <span className="wp-tag">{training.points} {training.points === 1 ? "training point" : "training points"}</span>
      {manage && <Action secondary disabled={!characterId} onClick={() => setPointsOpen(true)}>Set points</Action>}
      {names.length > 1 && <FilterSelect label="Tree" value={tree} options={treeOptions(names)} onChange={setSelected}/>}
    </PageActions>
    {tree !== undefined && characterId ?
      <TreeDiagram key={`${characterId}:${tree}`} campaign={campaign}
        nodes={nodes.filter(node => node.tree === tree)} name={treeLabel(tree)} characterId={characterId}/> :
      <EmptyState title={characterId ? "No assigned trees" : "No character selected"}>{characterId ? "The DM can assign trees in DM Area." : "Choose a character to see their training."}</EmptyState>}
    {pointsOpen && <EditorDialog title="Training points" fields={[
      { key: "points", label: "Available training points", type: "number", max: 1000000, required: true },
    ]} record={{ points: training.points }} close={() => setPointsOpen(false)} save={value => update(state => {
      if (!state.characters.some(row => row.id === characterId)) throw new Error("Choose an available character.");
      const current = state.training.find(row => row.characterId === characterId);
      return { ...state, training: putRecord(state.training, { id: current?.id ?? id(), characterId, points: value.points }) };
    })}/>}
  </>;
}

function TreeDiagram({ campaign, nodes, name, characterId }: Pick<PageProps, "campaign"> & {
  nodes: Talent[]; name: string; characterId: string;
}) {
  const training = characterTraining(campaign, characterId);
  const [selected, setSelected] = useState(nodes.find(node => talentStatus(node, training) === "Available")?.id ?? nodes[0].id);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { connection } = useWP4Cloud();
  const active = nodes.find(row => row.id === selected) ?? nodes[0];
  const status = talentStatus(active, training);
  const prerequisites = talentPrerequisites(active);
  const hidden = active.shrouded && status !== "Unlocked";
  const cardIds = talentCardIds(active);
  const names = campaign.abilities.filter(row => cardIds.includes(row.id)).map(row => row.name);
  return <>
    <NodeTreeCanvas name={name} nodes={nodes} links={campaign.nodeLinks} selected={active.id} training={training}
      select={node => { setSelected(node); setError(""); }}/>
    <Panel title={talentLabel(active, training.unlocked)} actions={<Action disabled={busy || status !== "Available"} onClick={async () => {
      if (!connection) return;
      setBusy(true);
      setError("");
      try { await connection.command({ kind: "unlock-node", characterId, talentId: active.id }); }
      catch (reason) { setError((reason as Error).message); }
      finally { setBusy(false); }
    }}>{busy ? "Unlocking…" : status === "Available" ? "Unlock node" : status}</Action>}>
      {error && <Notice>{error}</Notice>}
      <p className="wp-help">{active.cost} {active.cost === 1 ? "training point" : "training points"}
        {!hidden && names.length > 0 && ` · Grants ${names.join(", ")}`}</p>
      {active.hint && <p className="wp-preserve-text"><strong>Hint</strong> {active.hint}</p>}
      {!hidden && active.description && <p className="wp-preserve-text">{active.description}</p>}
      {!hidden && active.externalSource && <p className="wp-help"><strong>External path</strong> {active.externalSource}</p>}
      {prerequisites.length > 0 && <>
        <h3>{active.prerequisiteMode === "Any" ? "Requires any of these nodes" : "Prerequisites"}</h3>
        <ul className="wp-workspace-card-list">{prerequisites.map(key => {
          const prerequisite = campaign.talents.find(node => node.id === key);
          const label = prerequisite && treeIsAssigned(campaign, prerequisite.tree, characterId)
            ? talentLabel(prerequisite, training.unlocked) : "Unavailable prerequisite";
          return <li key={key}>{label} <small>{training.unlocked.has(key) ? "Unlocked" : "Locked"}</small></li>;
        })}</ul>
      </>}
    </Panel>
  </>;
}
