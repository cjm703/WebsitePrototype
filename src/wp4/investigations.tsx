import { useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowDown, ArrowUp, Pin } from "lucide-react";
import { putRecord, type Clue, type ClueConnection, type Investigation } from "./campaign-model";
import { id } from "./model";
import { Action, EditorDialog, EmptyState, PageActions, Panel, SetupLink, type FormField, type PageProps } from "./ui";
import { ConnectionGraph, FilterInput, FilterSelect, IndexButton, SubTabs, Workspace, matchesSearch, optionList } from "./workspace";

const casesPath = "/interface/cases";
const casePath = (caseId: string) => `${casesPath}/${encodeURIComponent(caseId)}`;
const caseFields: FormField[] = [
  { key: "title", label: "Case name", required: true },
  { key: "status", label: "Status", type: "select", options: optionList("Open", "Closed") },
  { key: "description", label: "Case notes", type: "textarea" },
];

export function Investigations({ campaign, update }: PageProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All cases");
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const records = campaign.investigations.filter(row => (filter === "All cases" || row.status === filter) && matchesSearch(query, row.title, row.description));
  return <>
    <PageActions>
      <FilterInput label="Find a case" value={query} onChange={setQuery}/>
      <FilterSelect label="Status" value={filter} onChange={setFilter} options={optionList("All cases", "Open", "Closed")}/>
      <Action onClick={() => setCreating(true)}>New case</Action>
    </PageActions>
    {records.length ? <div className="wp-cards">{records.map(row => <Link key={row.id} className="wp-record-button wp-feature-panel" to={casePath(row.id)}>
      <span className="wp-tag">{row.status}</span><h2>{row.title}</h2>
      <p className="wp-help">{row.clues.length} evidence · {row.connections?.length ?? 0} links</p>
      <p className="wp-excerpt">{row.description}</p>
    </Link>)}</div> : <EmptyState title={campaign.investigations.length ? "No matching cases" : "No investigations yet"}>{campaign.investigations.length ? "Try a different search or status." : "Create a case to start collecting evidence."}</EmptyState>}
    {creating && <EditorDialog title="New case" fields={caseFields} close={() => setCreating(false)} save={value => {
      const record = { ...value, id: id(), clues: [], connections: [] } as Investigation;
      update(state => ({ ...state, investigations: [...state.investigations, record] }));
      navigate(casePath(record.id));
    }}/>}
  </>;
}

export function InvestigationBoard(props: PageProps) {
  const { caseId } = useParams();
  const record = props.campaign.investigations.find(row => row.id === caseId);
  return record ? <CaseBoard key={record.id} {...props} record={record}/> :
    <EmptyState title="Case not found"><SetupLink to={casesPath}>View investigations</SetupLink></EmptyState>;
}

function CaseBoard({ campaign, update, record }: PageProps & { record: Investigation }) {
  const [tab, setTab] = useState("Evidence");
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [showPinned, setShowPinned] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [clueEditor, setClueEditor] = useState<Clue | "new" | null>(null);
  const [linkEditor, setLinkEditor] = useState<ClueConnection | "new" | null>(null);
  const navigate = useNavigate();
  const links = record.connections ?? [];
  const sorted = record.clues.slice().sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
    (a.position ?? record.clues.indexOf(a)) - (b.position ?? record.clues.indexOf(b)));
  const clues = sorted.filter(row => (!showPinned || row.pinned) && matchesSearch(query, row.title, row.type, row.source, row.notes));
  const current = clues.find(row => row.id === selected) ?? clues[0];
  const related = current ? links.filter(link => link.fromId === current.id || link.toId === current.id) : [];
  const linkedPage = campaign.lore.find(row => row.id === current?.linkedId);
  const change = (fn: (row: Investigation) => Investigation) => update(state => ({
    ...state, investigations: state.investigations.map(row => row.id === record.id ? fn(row) : row),
  }));
  const move = (clue: Clue, delta: number) => {
    const ordered = sorted.filter(row => Boolean(row.pinned) === Boolean(clue.pinned));
    const from = ordered.findIndex(row => row.id === clue.id);
    const to = from + delta;
    if (!ordered[to]) return;
    [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
    const positions = new Map(ordered.map((row, index) => [row.id, index]));
    change(row => ({ ...row, clues: row.clues.map(item => positions.has(item.id) ? { ...item, position: positions.get(item.id)! } : item) }));
  };
  const select = (clueId: string) => {
    setSelected(clueId);
    setQuery("");
    setShowPinned(false);
  };
  const evidence = current && <>
    <Panel className="wp-evidence-slip" title={current.title} actions={<Action secondary onClick={() => setClueEditor(current)}>Edit evidence</Action>}>
      <p className="wp-help">{[current.type, current.source, current.pinned && "Pinned"].filter(Boolean).join(" · ")}</p>
      <p className="wp-preserve-text">{current.notes || "No notes entered."}</p>
      {linkedPage && <SetupLink to={`/interface/inet-page/${encodeURIComponent(linkedPage.id)}`}>{linkedPage.title}</SetupLink>}
      <div className="wp-compact-actions wp-case-actions">
        <Action secondary onClick={() => change(row => ({ ...row, clues: putRecord(row.clues, { ...current, pinned: !current.pinned }) }))}><Pin size={14}/>{current.pinned ? "Unpin" : "Pin"}</Action>
        <Action secondary aria-label="Move evidence up" onClick={() => move(current, -1)}><ArrowUp size={14}/></Action>
        <Action secondary aria-label="Move evidence down" onClick={() => move(current, 1)}><ArrowDown size={14}/></Action>
      </div>
    </Panel>
    <Panel title="Evidence links" actions={<Action secondary disabled={record.clues.length < 2} onClick={() => setLinkEditor("new")}>Link evidence</Action>}>
      <ConnectionGraph title={current.title} nodes={related.flatMap(link => {
        const other = record.clues.find(row => row.id === (link.fromId === current.id ? link.toId : link.fromId));
        return other ? [{ id: other.id, title: other.title, label: link.label || "Related evidence" }] : [];
      })} select={select} thread/>
      {!!related.length && <ul className="wp-workspace-card-list">{related.map(link => <li key={link.id}>
        <button type="button" className="wp-text-button" onClick={() => setLinkEditor(link)}>Edit link · {link.label || "Related evidence"}</button>
      </li>)}</ul>}
    </Panel>
  </>;
  return <>
    <PageActions><SetupLink to={casesPath}>All investigations</SetupLink><Action secondary onClick={() => setEditing(true)}>Edit case</Action></PageActions>
    <Panel title={record.title}><span className="wp-tag">{record.status}</span><p className="wp-preserve-text">{record.description}</p></Panel>
    <SubTabs label="Case tools" options={["Evidence", "Board"]} value={tab} onChange={setTab}/>
    <Workspace sidebar={<Panel title="Evidence file">
      <FilterInput label="Search evidence" value={query} onChange={setQuery}/>
      <label className="wp-workspace-toggle"><input type="checkbox" checked={showPinned} onChange={event => setShowPinned(event.target.checked)}/>Pinned only</label>
      <div className="wp-index-list">{clues.map(row => <IndexButton key={row.id} selected={current?.id === row.id} onClick={() => setSelected(row.id)} note={[row.type, row.pinned && "Pinned"].filter(Boolean).join(" · ")}>{row.title}</IndexButton>)}</div>
      <Action onClick={() => setClueEditor("new")}>Add evidence</Action>
    </Panel>}>
      {tab === "Board" && <Panel title="Case board" actions={<div className="wp-compact-actions">
        <Action secondary aria-label="Zoom board out" disabled={zoom <= .75} onClick={() => setZoom(value => value - .25)}>−</Action>
        <Action secondary aria-label="Zoom board in" disabled={zoom >= 1.5} onClick={() => setZoom(value => value + .25)}>+</Action>
        <Action secondary onClick={() => setZoom(1)}>Reset</Action>
      </div>}>
        {clues.length ? <EvidenceNotes clues={clues} links={links} selected={current?.id} zoom={zoom} onSelect={setSelected}/> : <p className="wp-help">No evidence to show.</p>}
      </Panel>}
      {evidence || <EmptyState title={record.clues.length ? "No matching evidence" : "No evidence yet"}>{record.clues.length ? "Try a different search or pin filter." : "Add evidence to start building the case."}</EmptyState>}
    </Workspace>
    {editing && <EditorDialog title="Edit case" record={record} fields={caseFields} close={() => setEditing(false)}
      save={value => change(row => ({ ...row, title: value.title, description: value.description, status: value.status }))} remove={() => {
        update(state => ({ ...state, investigations: state.investigations.filter(row => row.id !== record.id) }));
        navigate(casesPath);
      }}/>}
    {clueEditor && <EditorDialog title={clueEditor === "new" ? "Add evidence" : "Edit evidence"} record={clueEditor === "new" ? {} : clueEditor} fields={[
      { key: "title", label: "Title", required: true },
      { key: "type", label: "Evidence type", maxLength: 120 },
      { key: "source", label: "Source", maxLength: 500 },
      { key: "pinned", label: "Pin to board", type: "checkbox" },
      { key: "notes", label: "Notes", type: "textarea" },
      { key: "linkedId", label: "Campaign reference", type: "select", options: [
        { value: "", label: "No reference" },
        ...campaign.lore.map(row => ({ value: row.id, label: `Wiki · ${row.title}` })),
        ...(clueEditor !== "new" && clueEditor.linkedId && !campaign.lore.some(row => row.id === clueEditor.linkedId) ?
          [{ value: clueEditor.linkedId, label: "Previous reference" }] : []),
      ] },
    ]} close={() => setClueEditor(null)} save={value => {
      const clue = { ...value, id: clueEditor === "new" ? id() : clueEditor.id } as Clue;
      change(row => ({ ...row, clues: putRecord(row.clues, clue) }));
      select(clue.id);
    }} remove={clueEditor === "new" ? undefined : () => change(row => ({
      ...row, clues: row.clues.filter(clue => clue.id !== clueEditor.id),
      connections: row.connections?.filter(link => link.fromId !== clueEditor.id && link.toId !== clueEditor.id),
    }))}/>}
    {linkEditor && <EditorDialog title={linkEditor === "new" ? "Link evidence" : "Edit evidence link"}
      record={linkEditor === "new" ? { fromId: current?.id } : linkEditor} fields={[
        { key: "fromId", label: "From", type: "select", options: record.clues.map(row => ({ value: row.id, label: row.title })), required: true },
        { key: "toId", label: "To", type: "select", options: record.clues.map(row => ({ value: row.id, label: row.title })), required: true },
        { key: "label", label: "Relationship", maxLength: 120 },
      ]} close={() => setLinkEditor(null)} save={value => change(row => {
        if (value.fromId === value.toId || ![value.fromId, value.toId].every(key => row.clues.some(clue => clue.id === key))) throw new Error("Choose two different evidence records.");
        const link = { ...value, id: linkEditor === "new" ? id() : linkEditor.id } as ClueConnection;
        return { ...row, connections: putRecord(row.connections ?? [], link) };
      })} remove={linkEditor === "new" ? undefined : () => change(row => ({ ...row, connections: (row.connections ?? []).filter(link => link.id !== linkEditor.id) }))}/>}
  </>;
}

function EvidenceNotes({ clues, links, selected, zoom, onSelect }: {
  clues: Clue[]; links: ClueConnection[]; selected?: string; zoom: number; onSelect: (id: string) => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const [threads, setThreads] = useState<{ id: string; left: number; top: number; length: number; angle: number }[]>([]);

  useLayoutEffect(() => {
    const surface = board.current;
    if (!surface) return;
    const cards = Array.from(surface.querySelectorAll<HTMLButtonElement>("[data-clue-id]"));
    const measure = () => {
      const points = new Map(cards.map(card => [card.dataset.clueId, {
        x: card.offsetLeft + card.offsetWidth / 2, y: card.offsetTop,
      }]));
      setThreads(links.flatMap(link => {
        const from = points.get(link.fromId);
        const to = points.get(link.toId);
        if (!from || !to) return [];
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        return [{ id: link.id, left: from.x, top: from.y, length: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) }];
      }));
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(surface);
    cards.forEach(card => resize.observe(card));
    return () => resize.disconnect();
  }, [clues, links, zoom]);

  return <div className="wp-evidence-board"><div className="wp-evidence-grid" style={{ zoom }} ref={board}>
    <div className="wp-evidence-threads" aria-hidden="true">{threads.map(({ id, left, top, length, angle }) =>
      <span key={id} style={{ left, top, width: length, transform: `rotate(${angle}rad)` }}/>)}</div>
    {clues.map(row => <button className="wp-case-clue wp-evidence-slip wp-panel wp-record-button" type="button" key={row.id}
      data-clue-id={row.id} aria-pressed={selected === row.id} onClick={() => onSelect(row.id)}>
      <span className="wp-help">{row.type || "Evidence"}{row.pinned && " · Pinned"}</span>
      <h3>{row.title}</h3><p className="wp-excerpt">{row.notes}</p>
    </button>)}
  </div></div>;
}
