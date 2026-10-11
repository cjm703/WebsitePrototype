import { sessionApiFetch } from "./api-client";
import type { EvidenceBoardOperation, EvidenceBoardState } from "./evidence-board";

export async function loadEvidenceBoard(signal?: AbortSignal): Promise<EvidenceBoardState> {
  const result = await sessionApiFetch("/evidence-board", { signal, cache: "no-store" });
  return result.state as EvidenceBoardState;
}

export async function applyEvidenceBoardOperation(operation: EvidenceBoardOperation, signal?: AbortSignal): Promise<EvidenceBoardState> {
  const result = await sessionApiFetch("/evidence-board/operation", {
    method: "POST",
    signal,
    body: JSON.stringify({ operation }),
  });
  return result.state as EvidenceBoardState;
}
