import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ArrowLeft, Check, CheckCheck, ChevronDown, ChevronUp, GripHorizontal, Hand, Link2, Loader2, Lock, Maximize2, Pencil, Pin, Plus, RotateCcw, Search, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  EVIDENCE_BOARD_WIDTH, EVIDENCE_BOARD_HEIGHT, EVIDENCE_NOTE_WIDTH, EVIDENCE_NOTE_HEIGHT,
  EVIDENCE_NOTE_COLORS, EVIDENCE_STRING_COLORS,
  type EvidenceNote, type EvidenceConnection, type EvidenceNoteColor, type EvidenceStringColor,
} from "@/lib/evidence-board";
import { safeGetItem } from "./safe-storage";
import { useInterfaceSession } from "./session-context";
import { useEvidenceBoard } from "./use-evidence-board";
import "./evidence-board.css";

type Camera = { x: number; y: number; scale: number };
type NoteDraft = { id: string; isNew: boolean; expectedRevision: number; title: string; body: string; color: EvidenceNoteColor; x: number; y: number };
type StringDraft = { id: string; label: string; color: EvidenceStringColor; fromNoteId: string; toNoteId: string };
type Gesture = { kind: "pan"; pointerId: number; clientX: number; clientY: number; view: Camera } | {
  kind: "note"; pointerId: number; clientX: number; clientY: number; noteId: string;
  x: number; y: number; lastX: number; lastY: number; moved: boolean;
};

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const newId = () => crypto.randomUUID();
const stringColor = (id: EvidenceStringColor) => EVIDENCE_STRING_COLORS.find((color) => color.id === id)?.color || "#d25651";

function BoardModal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const element = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = element.current;
    (dialog?.querySelector<HTMLElement>("input, textarea") || dialog?.querySelector<HTMLElement>("button"))?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); }
      if (event.key !== "Tab" || !dialog) return;
      const targets = Array.from(dialog.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex='0']"));
      const first = targets[0], last = targets[targets.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); if (previous?.isConnected) previous.focus(); };
  }, []);
  return (
    <div className="ev-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={element} className="ev-modal" role="dialog" aria-modal="true" aria-labelledby="ev-dialog-title">
        <div className="ev-modal-heading"><h2 id="ev-dialog-title">{title}</h2><button className="ev-icon-button" type="button" onClick={onClose} aria-label="Close dialog"><X size={18} /></button></div>
        {children}
      </div>
    </div>
  );
}

function ColorChoices<T extends string>({ colors, selected, onChange, label, disabled = false }: {
  colors: readonly { id: T; label: string; color: string }[]; selected: T; onChange: (color: T) => void; label: string; disabled?: boolean;
}) {
  return <div className="ev-color-choices" role="group" aria-label={label}>
    {colors.map((color) => <button key={color.id} type="button" className={`ev-swatch ${selected === color.id ? "is-selected" : ""}`}
      style={{ "--swatch": color.color } as React.CSSProperties} aria-label={color.label} aria-pressed={selected === color.id} title={color.label}
      disabled={disabled} onClick={() => onChange(color.id)}>{selected === color.id && <Check size={12} />}</button>)}
  </div>;
}

export function EvidenceBoardPage() {
  const { caseId = "default" } = useParams();
  // Remount on case changes so an old response, draft, or camera cannot leak
  // into a different case. Pending commands remain in their own recovery keys.
  return <EvidenceBoardContent key={caseId} caseId={caseId} />;
}

function EvidenceBoardContent({ caseId }: { caseId: string }) {
  const navigate = useNavigate();
  const session = useInterfaceSession();
  const name = safeGetItem("inet-user") || "Investigator";
  const actor = useMemo(() => ({ playerId: session.playerId, name }), [session.playerId, name]);
  const { board, status, error, pendingOperation, runOperation, retrySave, discardPending, refresh } = useEvidenceBoard(actor, caseId);
  const viewport = useRef<HTMLDivElement>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<Camera>({ x: 0, y: 0, scale: 0.85 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const didFit = useRef(false);
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const [dragPreview, setDragPreview] = useState<{ id: string; x: number; y: number } | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [connectMode, setConnectMode] = useState(false);
  const [sourceNoteId, setSourceNoteId] = useState<string | null>(null);
  const [threadColor, setThreadColor] = useState<EvidenceStringColor>("red");
  const [noteDraft, setNoteDraft] = useState<NoteDraft | null>(null);
  const [stringDraft, setStringDraft] = useState<StringDraft | null>(null);
  const [boardTitle, setBoardTitle] = useState<string | null>(null);
  const restoredDraftOperation = useRef<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ kind: "note" | "string" | "discard"; id: string; title: string } | null>(null);
  const [query, setQuery] = useState("");
  const [indexOpen, setIndexOpen] = useState(true);
  const [notice, setNotice] = useState("");
  const saving = status === "saving";
  const canChange = !!board && !saving && !pendingOperation;

  useEffect(() => {
    // A recovered command may be rejected on retry. Reopen its editor first so
    // clearing that command cannot discard the player's saved text or color.
    if (status !== "error" || !pendingOperation || restoredDraftOperation.current === pendingOperation.operationId) return;
    restoredDraftOperation.current = pendingOperation.operationId;
    const operation = pendingOperation;
    if (operation.type === "add-note" || operation.type === "update-note") {
      const note = operation.type === "update-note" ? board?.notes.find((item) => item.id === operation.noteId) : null;
      setNoteDraft({
        id: operation.type === "add-note" ? operation.id : operation.noteId,
        isNew: operation.type === "add-note",
        expectedRevision: operation.type === "update-note" ? operation.expectedRevision : 0,
        title: operation.title, body: operation.body, color: operation.color,
        x: operation.type === "add-note" ? operation.x : note?.x ?? EVIDENCE_BOARD_WIDTH / 2,
        y: operation.type === "add-note" ? operation.y : note?.y ?? EVIDENCE_BOARD_HEIGHT / 2,
      });
      setStringDraft(null);
      setBoardTitle(null);
    } else if (operation.type === "update-connection") {
      const connection = board?.connections.find((item) => item.id === operation.connectionId);
      setStringDraft({ id: operation.connectionId, label: operation.label, color: operation.color, fromNoteId: connection?.fromNoteId || "", toNoteId: connection?.toNoteId || "" });
      setNoteDraft(null);
      setBoardTitle(null);
    } else if (operation.type === "rename-board") {
      setBoardTitle(operation.title);
      setNoteDraft(null);
      setStringDraft(null);
    }
  }, [status, pendingOperation, board?.notes, board?.connections]);

  const setCamera = useCallback((next: Camera) => {
    const rect = viewport.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = clamp(next.scale, 0.1, 1.5);
    const camera = {
      scale,
      x: clamp(next.x, rect.width * 0.25 - EVIDENCE_BOARD_WIDTH * scale, rect.width * 0.75),
      y: clamp(next.y, rect.height * 0.25 - EVIDENCE_BOARD_HEIGHT * scale, rect.height * 0.75),
    };
    viewRef.current = camera;
    setView(camera);
  }, []);

  const zoomAt = useCallback((scale: number, x?: number, y?: number) => {
    const rect = viewport.current?.getBoundingClientRect();
    if (!rect) return;
    const nextScale = clamp(scale, 0.1, 1.5);
    const px = x ?? rect.width / 2, py = y ?? rect.height / 2;
    const previous = viewRef.current;
    setCamera({ scale: nextScale, x: px - (px - previous.x) * nextScale / previous.scale, y: py - (py - previous.y) * nextScale / previous.scale });
  }, [setCamera]);

  const fitNotes = useCallback(() => {
    const rect = viewport.current?.getBoundingClientRect();
    if (!rect) return;
    if (!board?.notes.length) {
      const scale = Math.min(0.85, rect.width / 520, rect.height / 430);
      setCamera({ scale, x: (rect.width - EVIDENCE_BOARD_WIDTH * scale) / 2, y: (rect.height - EVIDENCE_BOARD_HEIGHT * scale) / 2 });
      return;
    }
    const left = Math.min(...board.notes.map((note) => note.x)) - 65;
    const top = Math.min(...board.notes.map((note) => note.y)) - 65;
    const right = Math.max(...board.notes.map((note) => note.x + EVIDENCE_NOTE_WIDTH)) + 65;
    const bottom = Math.max(...board.notes.map((note) => note.y + EVIDENCE_NOTE_HEIGHT)) + 65;
    const scale = clamp(Math.min(rect.width / (right - left), rect.height / (bottom - top)), 0.1, 1);
    setCamera({ scale, x: rect.width / 2 - (left + right) / 2 * scale, y: rect.height / 2 - (top + bottom) / 2 * scale });
  }, [board?.notes, setCamera]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setViewportSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (gesture.current) return;
      if (event.ctrlKey || event.metaKey) {
        const rect = element.getBoundingClientRect();
        zoomAt(viewRef.current.scale * Math.exp(-event.deltaY * 0.005), event.clientX - rect.left, event.clientY - rect.top);
      } else {
        const previous = viewRef.current;
        setCamera({ ...previous, x: previous.x - (event.shiftKey ? event.deltaY : event.deltaX), y: previous.y - (event.shiftKey ? 0 : event.deltaY) });
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => { observer.disconnect(); element.removeEventListener("wheel", onWheel); };
  }, [setCamera, zoomAt]);

  useEffect(() => {
    if (board && viewportSize.width && !didFit.current) { didFit.current = true; fitNotes(); }
  }, [board, viewportSize.width, fitNotes]);

  useEffect(() => {
    if (sourceNoteId && !board?.notes.some((note) => note.id === sourceNoteId)) setSourceNoteId(null);
  }, [board?.notes, sourceNoteId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setSourceNoteId(null); setConnectMode(false); setNotice(""); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const focusNote = (note: EvidenceNote) => {
    const rect = viewport.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = Math.max(viewRef.current.scale, 0.8);
    setCamera({ scale, x: rect.width / 2 - (note.x + EVIDENCE_NOTE_WIDTH / 2) * scale, y: rect.height / 2 - (note.y + EVIDENCE_NOTE_HEIGHT / 2) * scale });
  };

  const addNote = () => {
    if (!canChange) return;
    const rect = viewport.current?.getBoundingClientRect();
    const camera = viewRef.current;
    const offset = ((board?.notes.length || 0) % 5) * 14;
    setNoteDraft({
      id: newId(), isNew: true, expectedRevision: 0, title: "", body: "", color: "parchment",
      x: clamp(((rect?.width || 800) / 2 - camera.x) / camera.scale - EVIDENCE_NOTE_WIDTH / 2 + offset, 0, EVIDENCE_BOARD_WIDTH - EVIDENCE_NOTE_WIDTH),
      y: clamp(((rect?.height || 500) / 2 - camera.y) / camera.scale - EVIDENCE_NOTE_HEIGHT / 2 + offset, 0, EVIDENCE_BOARD_HEIGHT - EVIDENCE_NOTE_HEIGHT),
    });
  };

  const openNote = (note: EvidenceNote) => {
    setNoteDraft({ ...note, isNew: false, expectedRevision: note.revision });
  };

  const chooseNote = async (note: EvidenceNote) => {
    if (suppressClick.current) return;
    if (!connectMode) { openNote(note); return; }
    if (!canChange) return;
    setNotice("");
    if (!sourceNoteId) { setSourceNoteId(note.id); return; }
    if (sourceNoteId === note.id) { setSourceNoteId(null); return; }
    const existing = board?.connections.find((connection) =>
      (connection.fromNoteId === sourceNoteId && connection.toNoteId === note.id) || (connection.toNoteId === sourceNoteId && connection.fromNoteId === note.id));
    const fromNoteId = sourceNoteId;
    setSourceNoteId(null);
    if (existing) { setNotice("These notes already share a string. You can change its color or label here."); setStringDraft({ ...existing }); return; }
    await runOperation({ type: "add-connection", operationId: newId(), id: newId(), fromNoteId, toNoteId: note.id, color: threadColor, label: "" });
  };

  const beginMove = (event: React.PointerEvent, note: EvidenceNote) => {
    event.stopPropagation();
    if (!canChange || connectMode || event.button !== 0) return;
    event.preventDefault();
    gesture.current = { kind: "note", pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, noteId: note.id, x: note.x, y: note.y, lastX: note.x, lastY: note.y, moved: false };
    viewport.current?.setPointerCapture(event.pointerId);
  };

  const beginPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest("[data-evidence-note], [data-evidence-string], [data-evidence-ui]")) return;
    gesture.current = { kind: "pan", pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, view: viewRef.current };
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsPanning(true);
  };

  const movePointer = (event: React.PointerEvent) => {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const dx = event.clientX - active.clientX, dy = event.clientY - active.clientY;
    if (active.kind === "pan") { setCamera({ ...active.view, x: active.view.x + dx, y: active.view.y + dy }); return; }
    active.moved ||= Math.abs(dx) + Math.abs(dy) > 4;
    active.lastX = Math.round(clamp(active.x + dx / viewRef.current.scale, 0, EVIDENCE_BOARD_WIDTH - EVIDENCE_NOTE_WIDTH));
    active.lastY = Math.round(clamp(active.y + dy / viewRef.current.scale, 0, EVIDENCE_BOARD_HEIGHT - EVIDENCE_NOTE_HEIGHT));
    setDragPreview({ id: active.noteId, x: active.lastX, y: active.lastY });
  };

  const endPointer = (event: React.PointerEvent, cancelled = false) => {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    gesture.current = null;
    setDragPreview(null);
    setIsPanning(false);
    if (viewport.current?.hasPointerCapture(event.pointerId)) viewport.current.releasePointerCapture(event.pointerId);
    if (active.kind === "note" && active.moved && !cancelled) {
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 0);
      void runOperation({ type: "move-note", operationId: newId(), noteId: active.noteId, x: active.lastX, y: active.lastY });
    }
  };

  const notePosition = (note: EvidenceNote) => dragPreview?.id === note.id ? dragPreview : note;
  const sourceNote = board?.notes.find((note) => note.id === sourceNoteId);
  const currentDraftNote = noteDraft && !noteDraft.isNew ? board?.notes.find((note) => note.id === noteDraft.id) : null;
  const draftConflict = !!noteDraft && !noteDraft.isNew && !pendingOperation && currentDraftNote?.revision !== noteDraft.expectedRevision;
  const filteredNotes = board?.notes.filter((note) => `${note.title} ${note.body} ${note.authorName}`.toLowerCase().includes(query.trim().toLowerCase())) || [];
  const retryPending = async () => { if (await retrySave()) { setNoteDraft(null); setStringDraft(null); setBoardTitle(null); } };

  const saveNote = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!noteDraft) return;
    if (pendingOperation) { await retryPending(); return; }
    const draft = noteDraft;
    const pinAsNew = draft.isNew || !currentDraftNote;
    const saved = await runOperation(pinAsNew
      ? { type: "add-note", operationId: newId(), id: draft.isNew ? draft.id : newId(), title: draft.title, body: draft.body, color: draft.color, x: draft.x, y: draft.y }
      : { type: "update-note", operationId: newId(), noteId: draft.id, expectedRevision: draftConflict ? currentDraftNote!.revision : draft.expectedRevision, title: draft.title, body: draft.body, color: draft.color });
    if (saved) setNoteDraft(null);
  };

  const confirmDelete = async () => {
    if (!confirmation) return;
    if (confirmation.kind === "discard") { await discardPending(); setConfirmation(null); setNoteDraft(null); setStringDraft(null); setBoardTitle(null); return; }
    const saved = await runOperation(confirmation.kind === "note"
      ? { type: "delete-note", operationId: newId(), noteId: confirmation.id }
      : { type: "delete-connection", operationId: newId(), connectionId: confirmation.id });
    if (saved) { setConfirmation(null); setNoteDraft(null); setStringDraft(null); }
    else setConfirmation(null);
  };

  const openString = (connection: EvidenceConnection) => { setStringDraft({ ...connection }); };
  return <main className="evidence-page">
    <div className="ev-app-toolbar"><button type="button" onClick={() => navigate("/interface/cases")}><ArrowLeft size={14} /> Cases</button><span className="ev-toolbar-divider" /><span>Evidence Board</span><span className="ev-toolbar-party"><Lock size={13} /> DM only · Hidden from players</span></div>
    <div className="ev-workspace">
      {error && <div className="ev-error-banner" role="alert"><span>{error}</span><div>{pendingOperation ? <><button type="button" onClick={() => void retryPending()} disabled={saving}><RotateCcw size={13} /> Retry save</button><button type="button" onClick={() => setConfirmation({ kind: "discard", id: "", title: "Discard unsaved change?" })} disabled={saving}>Discard</button></> : <button type="button" onClick={() => void refresh(!board)}><RotateCcw size={13} /> Refresh board</button>}</div></div>}
      <section className="ev-case-file" aria-label="Shared case evidence">
        <header className="ev-case-heading"><h1 className="ev-case-title-heading"><button className="ev-case-title" type="button" onClick={() => setBoardTitle(board?.title || "Evidence Board")} disabled={!canChange} title="Rename the case"><span>{board?.title || "Evidence Board"}</span><Pencil size={14} /></button></h1><div className="ev-case-meta"><div className="ev-case-count"><span>{board?.notes.length || 0} pins</span><span className="ev-count-dot">/</span><span>{board?.connections.length || 0} threads</span></div><div className={`ev-sync-status ${status}`} role="status">{saving ? <Loader2 size={14} className="ev-spin" /> : status === "ready" ? <CheckCheck size={14} /> : <span className="ev-status-dot" />}{saving ? "Saving…" : pendingOperation ? "Unsaved change" : status === "error" ? "Board needs attention" : status === "loading" ? "Loading board…" : "Case board · saved"}</div></div></header>
        <div className="ev-board-tools">
          <div className="ev-main-tools"><button type="button" className="ev-button ev-primary" onClick={addNote} disabled={!canChange}><Plus size={16} /> Pin a note</button>
            <div className="ev-mode-switch" role="group" aria-label="Board tool"><button type="button" aria-pressed={!connectMode} className={!connectMode ? "active" : ""} onClick={() => { setConnectMode(false); setSourceNoteId(null); }}><Hand size={15} /> Move</button><button type="button" aria-pressed={connectMode} className={connectMode ? "active" : ""} onClick={() => { setConnectMode(true); setNotice(""); }} disabled={!canChange}><Link2 size={15} /> String</button></div>
            <div className="ev-thread-palette"><span>THREAD</span><ColorChoices colors={EVIDENCE_STRING_COLORS} selected={threadColor} onChange={(color) => { setThreadColor(color); setConnectMode(true); }} label="String color" disabled={!canChange} /></div>
          </div>
          <div className="ev-zoom-tools"><button className="ev-icon-button" type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoomAt(viewRef.current.scale / 1.2)}><ZoomOut size={17} /></button><span>{Math.round(view.scale * 100)}%</span><button className="ev-icon-button" type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoomAt(viewRef.current.scale * 1.2)}><ZoomIn size={17} /></button><button className="ev-button ev-fit" type="button" onClick={fitNotes} title="Bring all notes into view"><Maximize2 size={14} /> Fit all</button></div>
        </div>
        <div className={`ev-tool-hint ${connectMode ? "connecting" : ""}`} aria-live="polite">{connectMode ? <><Link2 size={13} /><span>{sourceNote ? `Now choose a note to connect to “${sourceNote.title}”.` : "Choose a first note, then a second note to tie them together."}</span><button type="button" onClick={() => { setSourceNoteId(null); setConnectMode(false); }}>Cancel</button></> : <><GripHorizontal size={13} /><span>Drag a note by its pin. Drag the wall to pan. Ctrl + scroll to zoom.</span></>}</div>
        {notice && <div className="ev-notice" role="status">{notice}<button type="button" className="ev-icon-button" aria-label="Dismiss notice" onClick={() => setNotice("")}><X size={12} /></button></div>}
        <div className="ev-board-layout">
          <div className={`ev-board-frame ${connectMode ? "is-connecting" : ""}`}>
            <div ref={viewport} className={`ev-board-viewport ${isPanning ? "is-panning" : ""}`} aria-label="Evidence wall; drag empty space to pan" onPointerDown={beginPan} onPointerMove={movePointer} onPointerUp={(event) => endPointer(event)} onPointerCancel={(event) => endPointer(event, true)}>
              <div className="ev-wall" style={{ width: EVIDENCE_BOARD_WIDTH, height: EVIDENCE_BOARD_HEIGHT, transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
                <svg className="ev-strings" width={EVIDENCE_BOARD_WIDTH} height={EVIDENCE_BOARD_HEIGHT} aria-label="Connections between evidence notes">
                  {board?.connections.map((connection) => {
                    const from = board.notes.find((note) => note.id === connection.fromNoteId), to = board.notes.find((note) => note.id === connection.toNoteId);
                    if (!from || !to) return null;
                    const a = notePosition(from), b = notePosition(to);
                    const sx = a.x + EVIDENCE_NOTE_WIDTH / 2, sy = a.y + 17, tx = b.x + EVIDENCE_NOTE_WIDTH / 2, ty = b.y + 17;
                    const mx = (sx + tx) / 2, my = (sy + ty) / 2 + Math.min(75, Math.abs(sx - tx) * 0.08 + 15);
                    const labelY = (sy + 2 * my + ty) / 4;
                    const path = `M ${sx} ${sy} Q ${mx} ${my} ${tx} ${ty}`;
                    return <g key={connection.id} data-evidence-string="true" role="button" tabIndex={0} aria-label={`String from ${from.title} to ${to.title}${connection.label ? `: ${connection.label}` : ""}`} onClick={() => openString(connection)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openString(connection); } }} className="ev-thread">
                      <title>{`${from.title} — ${to.title}${connection.label ? `: ${connection.label}` : ""}`}</title>
                      <path d={path} stroke="#00050b" strokeWidth={7} strokeOpacity={0.5} fill="none" transform="translate(1 3)" className="ev-thread-decoration" />
                      <path d={path} stroke={stringColor(connection.color)} strokeWidth={3.5} fill="none" className="ev-thread-decoration" />
                      <path d={path} stroke="#eaf4ff" strokeWidth={0.7} strokeOpacity={0.35} fill="none" className="ev-thread-decoration" />
                      <path d={path} stroke="transparent" strokeWidth={20} fill="none" className="ev-thread-hit" />
                      {connection.label && <g className="ev-thread-decoration"><rect x={mx - Math.min(125, connection.label.length * 3.4 + 12)} y={labelY - 15} width={Math.min(250, connection.label.length * 6.8 + 24)} height={25} rx={4} fill="#081422" stroke={stringColor(connection.color)} strokeWidth={1} /><text x={mx} y={labelY + 2} textAnchor="middle" fill="#e1efff" fontSize={12}>{connection.label.length > 32 ? `${connection.label.slice(0, 31)}…` : connection.label}</text></g>}
                    </g>;
                  })}
                </svg>
                {board?.notes.map((note) => {
                  const position = notePosition(note), paper = EVIDENCE_NOTE_COLORS.find((color) => color.id === note.color)?.color;
                  const selected = sourceNoteId === note.id;
                  return <article key={note.id} data-evidence-note="true" className={`ev-note ${selected ? "is-source" : ""} ${dragPreview?.id === note.id ? "is-dragging" : ""}`} style={{ left: position.x, top: position.y, width: EVIDENCE_NOTE_WIDTH, height: EVIDENCE_NOTE_HEIGHT, "--paper": paper } as React.CSSProperties}>
                    <button type="button" className="ev-note-grip" onPointerDown={(event) => beginMove(event, note)} onClick={() => { if (connectMode) void chooseNote(note); }} aria-label={connectMode ? `Connect ${note.title}` : `Move ${note.title}; use arrow keys to reposition`} title={connectMode ? "Choose this note" : "Drag to move · arrow keys move 20px"} onKeyDown={(event) => {
                      if (connectMode || !canChange || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
                      event.preventDefault();
                      const step = event.shiftKey ? 50 : 20;
                      void runOperation({ type: "move-note", operationId: newId(), noteId: note.id, x: clamp(note.x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0), 0, EVIDENCE_BOARD_WIDTH - EVIDENCE_NOTE_WIDTH), y: clamp(note.y + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0), 0, EVIDENCE_BOARD_HEIGHT - EVIDENCE_NOTE_HEIGHT) });
                    }}><span className="ev-pushpin" aria-hidden="true" /><GripHorizontal size={14} className="ev-grip-mark" /></button>
                    <button type="button" className="ev-note-content" onClick={() => void chooseNote(note)} aria-label={connectMode ? `Connect ${note.title}` : `Read and edit ${note.title}`}><h3>{note.title}</h3><p>{note.body || "No details yet."}</p></button>
                    <div className="ev-note-footer"><span title={`Pinned by ${note.authorName}`}>{note.authorName}</span><button type="button" onClick={() => openNote(note)} aria-label={`Edit ${note.title}`} title="Open note"><Pencil size={13} /></button><button type="button" disabled={!canChange} onClick={() => setConfirmation({ kind: "note", id: note.id, title: note.title })} aria-label={`Delete ${note.title}`} title="Remove note"><Trash2 size={13} /></button></div>
                  </article>;
                })}
                {board && !board.notes.length && <div className="ev-empty-wall" data-evidence-ui="true"><div className="ev-empty-pin"><Pin size={25} /></div><h2>No evidence yet</h2><button type="button" className="ev-button ev-primary" onClick={addNote} disabled={!canChange}><Plus size={15} /> Pin the first note</button></div>}
              </div>
              {!board && <div className="ev-board-loading">{status === "loading" ? <Loader2 className="ev-spin" size={26} /> : <Pin size={26} />}<p>{status === "loading" ? "Loading case board…" : "This case board is unavailable."}</p>{status === "error" && <button type="button" className="ev-button" onClick={() => void refresh(true)}>Try again</button>}</div>}
            </div>
          </div>
          <aside className="ev-evidence-index" aria-label="Evidence index"><button type="button" className="ev-index-heading" aria-expanded={indexOpen} onClick={() => setIndexOpen(!indexOpen)}><span><Search size={14} /> Evidence index</span>{indexOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
            {indexOpen && <><div className="ev-index-search"><Search size={13} /><input aria-label="Search evidence notes" placeholder="Find a note…" value={query} onChange={(event) => setQuery(event.target.value)} /></div><div className="ev-index-list">{!filteredNotes.length ? <p className="ev-index-empty">{query ? "No notes match your search." : "Your pinned notes will be listed here."}</p> : filteredNotes.map((note, index) => <button type="button" key={note.id} className={`ev-index-note ${sourceNoteId === note.id ? "active" : ""}`} onClick={() => { focusNote(note); void chooseNote(note); }}><span className="ev-index-number">{String(index + 1).padStart(2, "0")}</span><span><strong>{note.title}</strong><small>{note.authorName}</small></span><Pin size={11} /></button>)}</div>
              <div className="ev-index-subheading"><Link2 size={13} /> Threads <span>{board?.connections.length || 0}</span></div><div className="ev-index-threads">{board?.connections.length ? board.connections.map((connection) => {
                const from = board.notes.find((note) => note.id === connection.fromNoteId), to = board.notes.find((note) => note.id === connection.toNoteId);
                return <button type="button" key={connection.id} onClick={() => openString(connection)}><span className="ev-thread-dot" style={{ background: stringColor(connection.color) }} /><span><strong>{connection.label || "Unlabelled connection"}</strong><small>{from?.title} ↔ {to?.title}</small></span></button>;
              }) : <p className="ev-index-empty">Use String to link two notes.<br />Click a thread to give it a label.</p>}</div></>}
          </aside>
        </div>
      </section>
    </div>

    {noteDraft && <BoardModal title={noteDraft.isNew ? "Pin a note" : "Evidence note"} onClose={() => { if (!saving) setNoteDraft(null); }}><form onSubmit={saveNote}>
      <label className="ev-field">Title<input maxLength={140} required value={noteDraft.title} disabled={saving || !!pendingOperation} placeholder="Note title" onChange={(event) => setNoteDraft({ ...noteDraft, title: event.target.value })} /></label>
      <label className="ev-field">Notes<textarea rows={8} maxLength={6000} value={noteDraft.body} disabled={saving || !!pendingOperation} placeholder="Write what the party knows, or what you think it means." onChange={(event) => setNoteDraft({ ...noteDraft, body: event.target.value })} /><span className="ev-field-help">{noteDraft.body.length.toLocaleString()} / 6,000 characters</span></label>
      <div className="ev-field"><span>Paper color</span><ColorChoices colors={EVIDENCE_NOTE_COLORS} selected={noteDraft.color} label="Note paper color" disabled={saving || !!pendingOperation} onChange={(color) => setNoteDraft({ ...noteDraft, color })} /></div>
      {draftConflict && <div className="ev-draft-conflict" role="alert">{currentDraftNote ? <><p>This note was edited in another session. Your draft is still here.</p><button type="button" className="ev-button" onClick={() => setNoteDraft({ ...currentDraftNote, isNew: false, expectedRevision: currentDraftNote.revision })}>Load saved version</button></> : <p>This note was removed from the board. You can pin your draft as a new note.</p>}</div>}
      {error && <p className="ev-form-error" role="alert">{error}</p>}
      <div className="ev-modal-actions"><button type="button" className="ev-button" onClick={() => setNoteDraft(null)} disabled={saving}>Close</button><button type="submit" className="ev-button ev-primary" disabled={saving || !noteDraft.title.trim()}>{saving ? <Loader2 size={14} className="ev-spin" /> : <Pin size={14} />}{pendingOperation ? "Retry save" : draftConflict ? currentDraftNote ? "Replace with my draft" : "Pin as a new note" : noteDraft.isNew ? "Pin to the wall" : "Save note"}</button></div>
    </form></BoardModal>}

    {stringDraft && <BoardModal title="A thread in the case" onClose={() => { if (!saving) setStringDraft(null); }}><form onSubmit={async (event) => { event.preventDefault(); if (pendingOperation) { await retryPending(); return; } if (await runOperation({ type: "update-connection", operationId: newId(), connectionId: stringDraft.id, label: stringDraft.label, color: stringDraft.color })) setStringDraft(null); }}>
      <p className="ev-string-endpoints">{board?.notes.find((note) => note.id === stringDraft.fromNoteId)?.title}<Link2 size={17} />{board?.notes.find((note) => note.id === stringDraft.toNoteId)?.title}</p>
      <label className="ev-field">Connection label<input maxLength={100} value={stringDraft.label} disabled={saving || !!pendingOperation} placeholder="What ties these clues together?" onChange={(event) => setStringDraft({ ...stringDraft, label: event.target.value })} /><span className="ev-field-help">Optional. Appears on the string and in the evidence index.</span></label>
      <div className="ev-field"><span>String color</span><ColorChoices colors={EVIDENCE_STRING_COLORS} selected={stringDraft.color} label="Connection color" disabled={saving || !!pendingOperation} onChange={(color) => setStringDraft({ ...stringDraft, color })} /></div>
      {error && <p className="ev-form-error" role="alert">{error}</p>}
      <div className="ev-modal-actions"><button type="button" className="ev-button ev-danger" disabled={!canChange} onClick={() => { setConfirmation({ kind: "string", id: stringDraft.id, title: "Remove this string?" }); setStringDraft(null); }}><Trash2 size={14} /> Remove string</button><button type="submit" className="ev-button ev-primary" disabled={saving}>{saving ? <Loader2 size={14} className="ev-spin" /> : <Check size={14} />}{pendingOperation ? "Retry save" : "Save thread"}</button></div>
    </form></BoardModal>}

    {boardTitle !== null && <BoardModal title="Name the case" onClose={() => { if (!saving) setBoardTitle(null); }}><form onSubmit={async (event) => { event.preventDefault(); if (pendingOperation) { await retryPending(); return; } if (await runOperation({ type: "rename-board", operationId: newId(), title: boardTitle })) setBoardTitle(null); }}><label className="ev-field">Case name<input required maxLength={120} value={boardTitle} disabled={saving || !!pendingOperation} onChange={(event) => setBoardTitle(event.target.value)} /></label>{error && <p className="ev-form-error" role="alert">{error}</p>}<div className="ev-modal-actions"><button type="button" className="ev-button" onClick={() => setBoardTitle(null)} disabled={saving}>Close</button><button className="ev-button ev-primary" type="submit" disabled={saving || !boardTitle.trim()}>{pendingOperation ? "Retry save" : "Save case name"}</button></div></form></BoardModal>}

    {confirmation && <BoardModal title={confirmation.kind === "note" ? "Remove this evidence?" : confirmation.title} onClose={() => { if (!saving) setConfirmation(null); }}><p className="ev-confirm-copy">{confirmation.kind === "note" ? <>Remove “{confirmation.title}” from the shared board? All strings attached to this note will also be removed.</> : confirmation.kind === "discard" ? "Discard the change kept on this device and reload the shared board? A change already accepted by the server will remain on the board." : "Remove this connection from the shared board? Both notes will stay pinned."}</p><div className="ev-modal-actions"><button className="ev-button" type="button" onClick={() => setConfirmation(null)} disabled={saving}>Cancel</button><button className="ev-button ev-danger" type="button" onClick={() => void confirmDelete()} disabled={saving}><Trash2 size={14} />{confirmation.kind === "discard" ? "Discard change" : "Remove"}</button></div></BoardModal>}
  </main>;
}
