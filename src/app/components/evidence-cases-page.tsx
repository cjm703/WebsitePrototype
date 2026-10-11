import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { ArrowLeft, ArrowRight, FolderOpen, Link2, Loader2, Plus, RefreshCw, StickyNote, X } from "lucide-react";
import { createEvidenceCase, listEvidenceCases } from "@/lib/evidence-board-api";
import { ApiRequestError } from "@/lib/api-client";
import { validateEvidenceCaseCreate, type EvidenceCaseCreate, type EvidenceCaseSummary } from "@/lib/evidence-board";
import { safeGetJson, safeRemoveItem, safeSetJson } from "./safe-storage";
import { useInterfaceSession } from "./session-context";
import "./evidence-cases.css";

const CASE_REQUEST_TIMEOUT_MS = 20_000;

function readPendingCreation(key: string): EvidenceCaseCreate | null {
  const value = safeGetJson<unknown>(key, null);
  if (value === null) return null;
  try {
    return validateEvidenceCaseCreate(value);
  } catch {
    safeRemoveItem(key);
    return null;
  }
}

function isDefinitiveCreationError(error: unknown) {
  return error instanceof ApiRequestError && error.status >= 400 && error.status < 500
    && error.status !== 408 && error.status !== 429 && !error.code?.toUpperCase().includes("BUSY");
}

function CaseDialog({ busy, onClose, children }: { busy: boolean; onClose: () => void; children: React.ReactNode }) {
  const element = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  const titleId = useId();
  closeRef.current = onClose;
  busyRef.current = busy;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = element.current;
    dialog?.querySelector<HTMLInputElement>("input")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyRef.current) { event.preventDefault(); closeRef.current(); }
      if (event.key !== "Tab" || !dialog) return;
      const targets = Array.from(dialog.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), [tabindex='0']"));
      const first = targets[0], last = targets[targets.length - 1];
      if (!first) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <div className="cases-dialog-backdrop" onClick={(event) => { if (!busy && event.target === event.currentTarget) onClose(); }}>
    <div ref={element} className="cases-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
      <div className="cases-dialog-heading"><h2 id={titleId}>New case</h2><button type="button" className="cases-icon-button" aria-label="Close new case dialog" onClick={onClose} disabled={busy}><X size={18} /></button></div>
      {children}
    </div>
  </div>;
}

function updatedLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function EvidenceCasesPage() {
  const navigate = useNavigate();
  const session = useInterfaceSession();
  const pendingKey = `inet-evidence-case-create-${session.playerId}`;
  const [cases, setCases] = useState<EvidenceCaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [pendingCreation, setPendingCreation] = useState<EvidenceCaseCreate | null>(() => readPendingCreation(pendingKey));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [title, setTitle] = useState(() => readPendingCreation(pendingKey)?.title || "");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const mounted = useRef(true);
  const listController = useRef<AbortController | null>(null);
  const createController = useRef<AbortController | null>(null);
  const creatingRef = useRef(false);
  const listGeneration = useRef(0);
  const titleInputId = useId();
  const createErrorId = useId();

  const refreshCases = useCallback(async () => {
    listController.current?.abort();
    const controller = new AbortController();
    listController.current = controller;
    const generation = ++listGeneration.current;
    setLoading(true);
    setListError("");
    let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, CASE_REQUEST_TIMEOUT_MS);
    try {
      const result = await listEvidenceCases(controller.signal);
      if (mounted.current && generation === listGeneration.current && !controller.signal.aborted) setCases(result);
    } catch (error) {
      if (mounted.current && generation === listGeneration.current && (!controller.signal.aborted || timedOut)) {
        setListError(timedOut ? "Loading cases timed out. Please retry." : error instanceof Error ? error.message : "Cases could not be loaded.");
      }
    } finally {
      window.clearTimeout(timeout);
      if (mounted.current && generation === listGeneration.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refreshCases();
    return () => { mounted.current = false; listController.current?.abort(); createController.current?.abort(); };
  }, [refreshCases]);

  const openCreation = () => {
    if (pendingCreation) setTitle(pendingCreation.title);
    setCreateError("");
    setDialogOpen(true);
  };
  const closeCreation = () => { if (!creatingRef.current) setDialogOpen(false); };

  const saveCase = async (event: React.FormEvent) => {
    event.preventDefault();
    if (creatingRef.current) return;
    const trimmed = title.trim();
    if (!pendingCreation && !trimmed) { setCreateError("Enter a case title."); return; }
    const request = pendingCreation || { id: crypto.randomUUID(), operationId: crypto.randomUUID(), title: trimmed };
    if (!safeSetJson(pendingKey, request)) {
      setCreateError("The retry record could not be saved on this device. Enable local storage and try again.");
      return;
    }
    setPendingCreation(request);
    setTitle(request.title);
    setCreateError("");
    setCreating(true);
    creatingRef.current = true;
    const controller = new AbortController();
    createController.current = controller;
    let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, CASE_REQUEST_TIMEOUT_MS);
    try {
      const board = await createEvidenceCase(request, controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      safeRemoveItem(pendingKey);
      setPendingCreation(null);
      setDialogOpen(false);
      navigate(`/interface/cases/${encodeURIComponent(board.id)}`);
    } catch (error) {
      if (mounted.current && (!controller.signal.aborted || timedOut)) {
        if (!timedOut && isDefinitiveCreationError(error)) {
          safeRemoveItem(pendingKey);
          setPendingCreation(null);
        }
        setCreateError(timedOut ? "Creation timed out before it could be confirmed. Retry to confirm the same case." : error instanceof Error ? error.message : "The case could not be created. Try again.");
      }
    } finally {
      window.clearTimeout(timeout);
      creatingRef.current = false;
      if (mounted.current) setCreating(false);
    }
  };

  return <div className="cases-page">
    <div className="cases-app-toolbar"><button type="button" onClick={() => navigate("/interface/dm-area")}><ArrowLeft size={13} /> DM Area</button><span className="cases-toolbar-divider" /><span>Cases</span><span className="cases-access">DM only</span></div>
    <main className="cases-workspace">
      <div className="cases-heading"><div><h1>Cases</h1><p>Open a case to arrange its notes and connections.</p></div><div className="cases-heading-actions"><button type="button" className="cases-button" onClick={() => void refreshCases()} disabled={loading} aria-label="Refresh cases"><RefreshCw size={15} className={loading ? "cases-spin" : ""} /> Refresh</button><button type="button" className="cases-button cases-primary" onClick={openCreation}><Plus size={16} /> New case</button></div></div>
      {pendingCreation && <div className="cases-pending"><p>Creation of “{pendingCreation.title}” has not been confirmed.</p><button type="button" className="cases-button" onClick={openCreation}>Resume creation</button></div>}
      {listError && <div className="cases-error" role="alert"><span>{listError}</span><button type="button" className="cases-button" onClick={() => void refreshCases()} disabled={loading}>Retry</button></div>}
      {loading && <div className="cases-loading" role="status"><Loader2 size={17} className="cases-spin" /> Loading cases…</div>}
      {!loading && !listError && cases.length === 0 && <div className="cases-empty"><FolderOpen size={36} /><h2>No cases yet</h2><p>Create a case to start an evidence board.</p><button type="button" className="cases-button cases-primary" onClick={openCreation}><Plus size={16} /> New case</button></div>}
      {cases.length > 0 && <ul className="cases-grid" aria-label="Case files" aria-busy={loading}>{cases.map((entry) => <li key={entry.id}><button type="button" className="cases-card" onClick={() => navigate(`/interface/cases/${encodeURIComponent(entry.id)}`)}>
        <div className="cases-card-heading"><FolderOpen size={23} /><ArrowRight size={18} /></div><h2>{entry.title}</h2><div className="cases-card-counts"><span><StickyNote size={13} /> {entry.noteCount} {entry.noteCount === 1 ? "note" : "notes"}</span><span><Link2 size={13} /> {entry.connectionCount} {entry.connectionCount === 1 ? "connection" : "connections"}</span></div>{updatedLabel(entry.updatedAt) && <time dateTime={entry.updatedAt}>Updated {updatedLabel(entry.updatedAt)}</time>}
      </button></li>)}</ul>}
    </main>
    {dialogOpen && <CaseDialog busy={creating} onClose={closeCreation}><form onSubmit={saveCase}>
      <label className="cases-field" htmlFor={titleInputId}><span>Case title</span><input id={titleInputId} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required readOnly={creating || !!pendingCreation} aria-describedby={createError ? createErrorId : undefined} placeholder="Enter a case title" /></label>
      {pendingCreation && <p className="cases-retry-copy">Retry confirms the same case. Its title can be changed after it opens.</p>}
      {createError && <p id={createErrorId} className="cases-form-error" role="alert">{createError}</p>}
      <div className="cases-dialog-actions"><button type="button" className="cases-button" onClick={closeCreation} disabled={creating}>Cancel</button><button type="submit" className="cases-button cases-primary" disabled={creating || !title.trim()}>{creating ? <Loader2 size={15} className="cases-spin" /> : <Plus size={15} />}{creating ? "Creating…" : pendingCreation ? "Retry creation" : "Create case"}</button></div>
    </form></CaseDialog>}
  </div>;
}
