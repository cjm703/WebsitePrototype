import { ApiRequestError, sessionApiFetch } from "./api-client";
import type { EvidenceBoardOperation, EvidenceBoardState, EvidenceCaseCreate, EvidenceCaseSummary } from "./evidence-board";

function caseBoardPath(caseId: string) {
  return `/evidence-cases/${encodeURIComponent(caseId)}/board`;
}

function requireCaseBoard(result: Record<string, unknown>, caseId: string): EvidenceBoardState {
  const state = result.state as EvidenceBoardState | undefined;
  if (!state || state.id !== caseId || !Array.isArray(state.notes) || !Array.isArray(state.connections)) {
    throw new ApiRequestError("The server did not return the requested case board. Please retry.", 502, { code: "EVIDENCE_CASE_RESPONSE_MISMATCH" });
  }
  return state;
}

export async function listEvidenceCases(signal?: AbortSignal): Promise<EvidenceCaseSummary[]> {
  const result = await sessionApiFetch("/evidence-cases", { signal, cache: "no-store" });
  if (!Array.isArray(result.cases)) throw new ApiRequestError("The cases list could not be loaded. Please retry.", 502);
  return result.cases as EvidenceCaseSummary[];
}

export async function createEvidenceCase(input: EvidenceCaseCreate, signal?: AbortSignal): Promise<EvidenceBoardState> {
  const result = await sessionApiFetch("/evidence-cases", { method: "POST", signal, body: JSON.stringify(input) });
  return requireCaseBoard(result, input.id);
}

export async function loadEvidenceBoard(caseId = "default", signal?: AbortSignal): Promise<EvidenceBoardState> {
  const result = await sessionApiFetch(caseBoardPath(caseId), { signal, cache: "no-store" });
  return requireCaseBoard(result, caseId);
}

export async function applyEvidenceBoardOperation(operation: EvidenceBoardOperation, caseId = "default", signal?: AbortSignal): Promise<EvidenceBoardState> {
  const result = await sessionApiFetch(`${caseBoardPath(caseId)}/operation`, {
    method: "POST",
    signal,
    body: JSON.stringify({ operation }),
  });
  return requireCaseBoard(result, caseId);
}
