import { useCallback, useEffect, useRef, useState } from "react";
import { ApiRequestError } from "@/lib/api-client";
import { loadEvidenceBoard, applyEvidenceBoardOperation } from "@/lib/evidence-board-api";
import { applyEvidenceOperation, validateEvidenceOperation, type EvidenceBoardActor, type EvidenceBoardOperation, type EvidenceBoardState } from "@/lib/evidence-board";
import { safeGetJson, safeRemoveItem, safeSetJson } from "./safe-storage";
import { useVisibilityInterval } from "./use-visibility";

type BoardStatus = "loading" | "ready" | "saving" | "error";

/** Keep a failed command, rather than a separate local copy of the shared board. */
export function useEvidenceBoard(actor: EvidenceBoardActor, caseId = "default") {
  // Preserve the original board's recovery key; new cases have isolated queues.
  const pendingKey = caseId === "default" ? `inet-evidence-pending-${actor.playerId}` : `inet-evidence-pending-${actor.playerId}:case:${caseId}`;
  const [board, setBoard] = useState<EvidenceBoardState | null>(null);
  const [status, setStatus] = useState<BoardStatus>("loading");
  const [error, setError] = useState("");
  const [pendingOperation, setPendingOperation] = useState<EvidenceBoardOperation | null>(null);
  const boardRef = useRef<EvidenceBoardState | null>(null);
  const confirmedBoardRef = useRef<EvidenceBoardState | null>(null);
  const pendingRef = useRef<EvidenceBoardOperation | null>(null);
  const savingRef = useRef(false);
  const readingRef = useRef(false);
  const retainedOnDevice = useRef(true);
  const mounted = useRef(false);
  const readGeneration = useRef(0);
  const readController = useRef<AbortController | null>(null);
  const saveController = useRef<AbortController | null>(null);
  const actorRef = useRef(actor);
  actorRef.current = actor;

  const acceptBoard = useCallback((next: EvidenceBoardState, confirmed = true) => {
    if (confirmed) confirmedBoardRef.current = next;
    boardRef.current = next;
    setBoard(next);
  }, []);

  const refresh = useCallback(async (initial = false) => {
    if (savingRef.current || (!initial && (pendingRef.current || readingRef.current || !boardRef.current))) return;
    const generation = ++readGeneration.current;
    readController.current?.abort();
    const controller = new AbortController();
    readController.current = controller;
    readingRef.current = true;
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    try {
      let next = await loadEvidenceBoard(caseId, controller.signal);
      if (!mounted.current || generation !== readGeneration.current || savingRef.current) return;
      confirmedBoardRef.current = next;
      if (initial) {
        const stored = safeGetJson<unknown>(pendingKey, null);
        let retained: EvidenceBoardOperation | null = null;
        if (stored) {
          try { retained = validateEvidenceOperation(stored); }
          catch { safeRemoveItem(pendingKey); }
        }
        if (retained) {
          pendingRef.current = retained;
          setPendingOperation(retained);
          try { next = applyEvidenceOperation(next, retained, actorRef.current); } catch { /* Server retry resolves stale commands. */ }
          setError("An unsaved change was recovered for this case. Retry saving it, or discard it.");
          setStatus("error");
        } else {
          setError("");
          setStatus("ready");
        }
      } else {
        setError("");
        setStatus("ready");
      }
      acceptBoard(next, !pendingRef.current);
    } catch (cause) {
      if (!mounted.current || generation !== readGeneration.current) return;
      setError(boardRef.current
        ? "This case board could not refresh. Your notes are still visible; try again."
        : "This case board could not be opened. Please try again.");
      setStatus("error");
    } finally {
      if (generation === readGeneration.current) readingRef.current = false;
      window.clearTimeout(timeout);
    }
  }, [acceptBoard, pendingKey, caseId]);

  useEffect(() => {
    mounted.current = true;
    void refresh(true);
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => {
      mounted.current = false;
      ++readGeneration.current;
      readController.current?.abort();
      saveController.current?.abort();
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  useVisibilityInterval(() => { void refresh(); }, 5_000);

  const send = useCallback(async (operation: EvidenceBoardOperation): Promise<boolean> => {
    if (savingRef.current || !boardRef.current) return false;
    savingRef.current = true;
    ++readGeneration.current;
    readController.current?.abort();
    readingRef.current = false;
    setStatus("saving");
    setError("");
    const controller = new AbortController();
    saveController.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const next = await applyEvidenceBoardOperation(operation, caseId, controller.signal);
      safeRemoveItem(pendingKey);
      if (!mounted.current) return true;
      pendingRef.current = null;
      setPendingOperation(null);
      acceptBoard(next);
      setStatus("ready");
      return true;
    } catch (cause) {
      if (!mounted.current) return false;
      if (cause instanceof ApiRequestError && cause.status >= 400 && cause.status < 500
        && cause.code !== "EVIDENCE_BOARD_BUSY" && cause.status !== 408 && cause.status !== 429) {
        // Rejected commands are safe to clear; uncertain network/busy results retain their receipt ID.
        const current = cause.body.state as EvidenceBoardState | undefined;
        if (current?.id === caseId) acceptBoard(current);
        else if (confirmedBoardRef.current) acceptBoard(confirmedBoardRef.current);
        pendingRef.current = null;
        setPendingOperation(null);
        safeRemoveItem(pendingKey);
        setError(cause.status === 409 && operation.type === "update-note"
          ? "Another session changed this note. Your draft is kept below; load the saved version or explicitly save yours over it."
          : cause.message);
      } else {
        const retention = retainedOnDevice.current ? "kept on this device" : "kept in this tab; keep the page open";
        setError(cause instanceof ApiRequestError && cause.code === "EVIDENCE_BOARD_BUSY"
          ? `Another session is updating this case board. Your change is ${retention}; retry saving in a moment.`
          : `Your change has not been confirmed. It is ${retention}; retry saving it to this case.`);
      }
      setStatus("error");
      return false;
    } finally {
      savingRef.current = false;
      window.clearTimeout(timeout);
    }
  }, [acceptBoard, pendingKey, caseId]);

  const runOperation = useCallback(async (operation: EvidenceBoardOperation): Promise<boolean> => {
    if (!boardRef.current || savingRef.current || pendingRef.current) return false;
    try {
      const optimistic = applyEvidenceOperation(boardRef.current, operation, actorRef.current);
      pendingRef.current = operation;
      setPendingOperation(operation);
      retainedOnDevice.current = safeSetJson(pendingKey, operation);
      acceptBoard(optimistic, false);
      return await send(operation);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "This change could not be applied.");
      setStatus("error");
      return false;
    }
  }, [acceptBoard, pendingKey, send]);

  const retrySave = useCallback(async () => {
    return pendingRef.current ? send(pendingRef.current) : false;
  }, [send]);

  const discardPending = useCallback(async () => {
    if (savingRef.current) return;
    pendingRef.current = null;
    setPendingOperation(null);
    safeRemoveItem(pendingKey);
    if (confirmedBoardRef.current) acceptBoard(confirmedBoardRef.current);
    await refresh();
  }, [acceptBoard, pendingKey, refresh]);

  return { board, status, error, pendingOperation, runOperation, retrySave, discardPending, refresh };
}
