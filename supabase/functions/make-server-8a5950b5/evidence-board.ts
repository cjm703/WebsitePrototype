import {
  applyEvidenceOperation,
  EvidenceBoardError,
  validateEvidenceCaseCreate,
  validateEvidenceCaseId,
  validateEvidenceOperation,
  type EvidenceBoardActor,
  type EvidenceBoardOperation,
  type EvidenceBoardState,
  type EvidenceCaseCreate,
  type EvidenceCaseSummary,
} from "../_shared/evidence-board-model.ts";

// Keeping the persistence dependencies injectable also lets the transaction
// behavior be exercised without an external database or player credentials.
interface EvidenceDatabase {
  from(table: string): any;
  rpc(name: string, parameters: Record<string, unknown>): PromiseLike<{ data: any; error: any }>;
}

interface EvidenceRouteDependencies {
  admin(): EvidenceDatabase;
  resolveSessionPlayerId(context: any): Promise<string>;
  requireApiKey(context: any): any;
}

export class EvidenceBoardPersistenceError extends Error {
  constructor(message: string, public readonly code: string, public readonly status: number) {
    super(message);
    this.name = "EvidenceBoardPersistenceError";
  }
}

function databaseFailure(error: { code?: string; message?: string }) {
  if (["42P01", "42883", "PGRST202", "PGRST205"].includes(error.code || "")) {
    return new EvidenceBoardPersistenceError("The shared Evidence Board is not available yet. Please contact the DM.", "EVIDENCE_BOARD_UNAVAILABLE", 503);
  }
  return new EvidenceBoardPersistenceError("The Evidence Board could not be saved. Your changes can be retried.", "EVIDENCE_BOARD_STORAGE_ERROR", 500);
}

export async function readEvidenceBoard(database: EvidenceDatabase, caseId = "default"): Promise<EvidenceBoardState> {
  const boardId = validateEvidenceCaseId(caseId);
  const { data: row, error } = await database.from("app_evidence_boards")
    .select("data, revision").eq("id", boardId).maybeSingle();
  if (error) throw databaseFailure(error);
  if (!row) throw new EvidenceBoardPersistenceError("That case could not be found.", "EVIDENCE_CASE_NOT_FOUND", 404);
  if (!row.data || row.data.id !== boardId || !Array.isArray(row.data.notes) || !Array.isArray(row.data.connections)) {
    throw new EvidenceBoardPersistenceError("The shared Evidence Board is not available yet. Please contact the DM.", "EVIDENCE_BOARD_UNAVAILABLE", 503);
  }
  return { ...row.data, revision: Number(row.revision), recentOperations: Array.isArray(row.data.recentOperations) ? row.data.recentOperations : [] };
}

async function operationHash(operation: EvidenceBoardOperation | { type: "create-case" } & EvidenceCaseCreate) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(operation)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function operationWasApplied(database: EvidenceDatabase, operationId: string, actorId: string, hash: string, boardId: string) {
  const { data: receipt, error } = await database.from("app_evidence_board_operations")
    .select("actor_id, operation_hash, board_id").eq("operation_id", operationId).maybeSingle();
  if (error) throw databaseFailure(error);
  if (!receipt) return false;
  if (receipt.actor_id !== actorId || receipt.operation_hash !== hash || receipt.board_id !== boardId) {
    throw new EvidenceBoardError("This request identifier has already been used for a different change.", "conflict");
  }
  return true;
}

function requireEvidenceDM(playerId: string) {
  if (playerId !== "dm") throw new EvidenceBoardPersistenceError("DM access only", "EVIDENCE_DM_ONLY", 403);
}

export async function listEvidenceCases(database: EvidenceDatabase): Promise<EvidenceCaseSummary[]> {
  const { data, error } = await database.rpc("evidence_cases_list", {});
  if (error) throw databaseFailure(error);
  if (!Array.isArray(data)) throw new EvidenceBoardPersistenceError("Cases could not be loaded. Please refresh.", "EVIDENCE_BOARD_STORAGE_ERROR", 500);
  return data as EvidenceCaseSummary[];
}

export async function createEvidenceCase(database: EvidenceDatabase, input: EvidenceCaseCreate, actor: EvidenceBoardActor): Promise<EvidenceBoardState> {
  requireEvidenceDM(actor.playerId);
  const creation = validateEvidenceCaseCreate(input);
  const hash = await operationHash({ type: "create-case", ...creation });
  if (await operationWasApplied(database, creation.operationId, actor.playerId, hash, creation.id)) return readEvidenceBoard(database, creation.id);
  const { data: result, error } = await database.rpc("evidence_case_create", {
    p_case_id: creation.id,
    p_title: creation.title,
    p_operation_id: creation.operationId,
    p_actor_id: actor.playerId,
    p_operation_hash: hash,
  });
  if (error) throw databaseFailure(error);
  if (result?.conflict === true) throw new EvidenceBoardPersistenceError("This case or request identifier is already in use. Refresh the case list before trying again.", "EVIDENCE_CASE_CONFLICT", 409);
  if (result?.capacity === true) throw new EvidenceBoardError("The case archive can hold up to 100 cases.", "capacity");
  if (result?.applied === true || result?.duplicate === true) return result.state as EvidenceBoardState;
  throw new EvidenceBoardPersistenceError("The case could not be created. Please retry.", "EVIDENCE_BOARD_STORAGE_ERROR", 500);
}

/** Compare-and-swap the board and retry by replaying only this operation. */
export async function mutateEvidenceBoard(
  database: EvidenceDatabase,
  input: EvidenceBoardOperation,
  actor: EvidenceBoardActor,
  caseId = "default",
): Promise<EvidenceBoardState> {
  requireEvidenceDM(actor.playerId);
  const boardId = validateEvidenceCaseId(caseId);
  const operation = validateEvidenceOperation(input);
  const hash = await operationHash(operation);
  const now = new Date().toISOString();
  for (let attempt = 0; attempt < 8; attempt++) {
    // Receipts persist beyond the optimistic history, including after a deleted
    // note is gone. Retrying a lost response cannot resurrect it or an old move.
    if (await operationWasApplied(database, operation.operationId, actor.playerId, hash, boardId)) return readEvidenceBoard(database, boardId);
    const current = await readEvidenceBoard(database, boardId);
    let next: EvidenceBoardState;
    try {
      next = applyEvidenceOperation(current, operation, actor, now);
    } catch (error) {
      // Another request with this same ID may have committed after our receipt
      // read. Verify the receipt before rejecting an otherwise successful retry.
      if (await operationWasApplied(database, operation.operationId, actor.playerId, hash, boardId)) return readEvidenceBoard(database, boardId);
      throw error;
    }
    if (next === current) {
      if (await operationWasApplied(database, operation.operationId, actor.playerId, hash, boardId)) return readEvidenceBoard(database, boardId);
      throw new EvidenceBoardPersistenceError("This change could not be verified. Please refresh the board.", "EVIDENCE_BOARD_STORAGE_ERROR", 500);
    }
    const { data: result, error } = await database.rpc("evidence_board_compare_and_swap", {
      p_board_id: boardId,
      p_expected_revision: current.revision,
      p_next_state: next,
      p_operation_id: operation.operationId,
      p_actor_id: actor.playerId,
      p_operation_hash: hash,
    });
    if (error) throw databaseFailure(error);
    if (result?.conflict === true) throw new EvidenceBoardError("This request identifier has already been used for a different change.", "conflict");
    if (result?.applied === true || result?.duplicate === true) return result.state as EvidenceBoardState;
    if (result?.applied !== false) throw new EvidenceBoardPersistenceError("The Evidence Board did not confirm this change. Please retry it.", "EVIDENCE_BOARD_STORAGE_ERROR", 500);
  }
  throw new EvidenceBoardPersistenceError("The board is busy with changes from another session. Please retry your change.", "EVIDENCE_BOARD_BUSY", 409);
}

function responseError(error: unknown) {
  if (error instanceof EvidenceBoardError) {
    return { status: error.status, message: error.message, code: error.code === "conflict" ? "EVIDENCE_NOTE_CONFLICT" : error.code === "not-found" ? "EVIDENCE_NOTE_NOT_FOUND" : `EVIDENCE_${error.code.toUpperCase().replace("-", "_")}` };
  }
  if (error instanceof EvidenceBoardPersistenceError) return { status: error.status, message: error.message, code: error.code };
  const message = error instanceof Error ? error.message : String(error);
  if (/session|profile locked|profile unavailable/i.test(message)) return { status: 401, message, code: "EVIDENCE_SESSION_REQUIRED" };
  if (error instanceof SyntaxError) return { status: 400, message: "The evidence request must contain valid JSON.", code: "EVIDENCE_INVALID" };
  console.error("Evidence Board request failed", error);
  return { status: 500, message: "The Evidence Board could not complete this request. Please retry.", code: "EVIDENCE_BOARD_ERROR" };
}

async function readRequestPayload(context: any, maxBytes = 32_000) {
  const contentLength = Number(context.req.header("Content-Length") || 0);
  if (contentLength > maxBytes) throw new EvidenceBoardError("This evidence request is too large.", "invalid");
  const requestText = await context.req.text();
  if (new TextEncoder().encode(requestText).byteLength > maxBytes) throw new EvidenceBoardError("This evidence request is too large.", "invalid");
  return JSON.parse(requestText);
}

async function resolveEvidenceActor(database: EvidenceDatabase, playerId: string): Promise<EvidenceBoardActor> {
  const { data: player, error } = await database.from("app_players").select("data").eq("id", playerId).maybeSingle();
  if (error) throw databaseFailure(error);
  if (!player) throw new Error("Session revoked: profile unavailable");
  const profileName = typeof player.data?.name === "string" ? player.data.name.trim() : "";
  return { playerId, name: (profileName || "DM").slice(0, 140) };
}

export function registerEvidenceBoardRoutes(app: any, prefix: string, dependencies: EvidenceRouteDependencies) {
  // Check the real session before looking up a case, including the default aliases.
  // Removing navigation alone must never expose case data to a player.
  const boardRead = (namedCase: boolean) => async (context: any) => {
    try {
      const unauthorized = dependencies.requireApiKey(context);
      if (unauthorized) return unauthorized;
      requireEvidenceDM(await dependencies.resolveSessionPlayerId(context));
      const caseId = namedCase ? validateEvidenceCaseId(context.req.param("caseId")) : "default";
      context.header("Cache-Control", "no-store");
      return context.json({ state: await readEvidenceBoard(dependencies.admin(), caseId) });
    } catch (error) {
      const failure = responseError(error);
      return context.json({ error: failure.message, code: failure.code }, failure.status);
    }
  };

  const boardWrite = (namedCase: boolean) => async (context: any) => {
    let database: EvidenceDatabase | null = null;
    let caseId = "default";
    try {
      const unauthorized = dependencies.requireApiKey(context);
      if (unauthorized) return unauthorized;
      const playerId = await dependencies.resolveSessionPlayerId(context);
      requireEvidenceDM(playerId);
      caseId = namedCase ? validateEvidenceCaseId(context.req.param("caseId")) : "default";
      const payload = await readRequestPayload(context);
      const operation = validateEvidenceOperation(payload?.operation);
      database = dependencies.admin();
      const actor = await resolveEvidenceActor(database, playerId);
      const state = await mutateEvidenceBoard(database, operation, actor, caseId);
      context.header("Cache-Control", "no-store");
      return context.json({ state });
    } catch (error) {
      const failure = responseError(error);
      let state: EvidenceBoardState | undefined;
      if ((failure.status === 409 || failure.status === 404) && database) {
        try { state = await readEvidenceBoard(database, caseId); } catch { /* Preserve the original error. */ }
      }
      return context.json({ error: failure.message, code: failure.code, ...(state ? { state } : {}) }, failure.status);
    }
  };

  app.get(`${prefix}/evidence-board`, boardRead(false));
  app.post(`${prefix}/evidence-board/operation`, boardWrite(false));
  app.get(`${prefix}/evidence-cases/:caseId/board`, boardRead(true));
  app.post(`${prefix}/evidence-cases/:caseId/board/operation`, boardWrite(true));

  app.get(`${prefix}/evidence-cases`, async (context: any) => {
    try {
      const unauthorized = dependencies.requireApiKey(context);
      if (unauthorized) return unauthorized;
      requireEvidenceDM(await dependencies.resolveSessionPlayerId(context));
      const cases = await listEvidenceCases(dependencies.admin());
      context.header("Cache-Control", "no-store");
      return context.json({ cases });
    } catch (error) {
      const failure = responseError(error);
      return context.json({ error: failure.message, code: failure.code }, failure.status);
    }
  });

  app.post(`${prefix}/evidence-cases`, async (context: any) => {
    try {
      const unauthorized = dependencies.requireApiKey(context);
      if (unauthorized) return unauthorized;
      const playerId = await dependencies.resolveSessionPlayerId(context);
      requireEvidenceDM(playerId);
      const input = validateEvidenceCaseCreate(await readRequestPayload(context, 2048));
      const database = dependencies.admin();
      const actor = await resolveEvidenceActor(database, playerId);
      const state = await createEvidenceCase(database, input, actor);
      context.header("Cache-Control", "no-store");
      return context.json({ state });
    } catch (error) {
      const failure = responseError(error);
      return context.json({ error: failure.message, code: failure.code }, failure.status);
    }
  });
}
