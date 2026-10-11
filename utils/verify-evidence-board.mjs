import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundlePath = path.join(os.tmpdir(), `verify-evidence-board-${process.pid}.mjs`);

await build({
  stdin: {
    contents: `
      export * from "./src/lib/evidence-board.ts";
      export * from "./src/lib/evidence-board-api.ts";
      export { readEvidenceBoard, mutateEvidenceBoard, registerEvidenceBoardRoutes, createEvidenceCase as createEvidenceCaseStored, listEvidenceCases as listEvidenceCasesStored } from "./supabase/functions/make-server-8a5950b5/evidence-board.ts";
      export { setTestSessionToken } from "./src/app/components/safe-storage";
    `,
    resolveDir: root,
    sourcefile: "evidence-board-test-entry.ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: bundlePath,
  plugins: [{
    name: "evidence-board-platform",
    setup(buildApi) {
      // Explicit entry resolution also works in the Windows restricted filesystem.
      buildApi.onResolve({ filter: /^\.\/src\/lib\/evidence-board(?:-api)?\.ts$/ }, (args) => ({
        path: path.join(root, args.path),
      }));
      buildApi.onResolve({ filter: /^\.\/supabase\/functions\/.+\/evidence-board\.ts$/ }, (args) => ({
        path: path.join(root, args.path),
      }));
      buildApi.onResolve({ filter: /(?:^|\/)evidence-board(?:\.ts)?$/ }, () => ({
        path: path.join(root, "src", "lib", "evidence-board.ts"),
      }));
      buildApi.onResolve({ filter: /(?:^|\/)evidence-board-model(?:\.ts)?$/ }, () => ({
        path: path.join(root, "supabase", "functions", "_shared", "evidence-board-model.ts"),
      }));
      buildApi.onResolve({ filter: /(?:^|\/)api-client$/ }, () => ({
        path: path.join(root, "src", "lib", "api-client.ts"),
      }));
      buildApi.onResolve({ filter: /(?:^|\/)safe-storage$/ }, () => ({ path: "storage", namespace: "evidence-test" }));
      buildApi.onLoad({ filter: /^storage$/, namespace: "evidence-test" }, () => ({
        contents: `
          let token = "test-player-session";
          export function setTestSessionToken(value) { token = value; }
          export function safeGetItem(key) { return key === "inet-session-token" ? token : null; }
          export function safeRemoveItem(key) { if (key === "inet-session-token") token = null; }
        `,
        loader: "js",
      }));
      buildApi.onResolve({ filter: /(?:^|\/)supabase-env$/ }, () => ({ path: "environment", namespace: "evidence-test" }));
      buildApi.onLoad({ filter: /^environment$/, namespace: "evidence-test" }, () => ({
        contents: `
          export const supabaseFunctionBase = "https://evidence-board-test.invalid";
          export function buildSupabasePublicHeaders(includeJson) {
            return { Authorization: "Bearer test-public-key", apikey: "test-public-key", ...(includeJson ? { "Content-Type": "application/json" } : {}) };
          }
        `,
        loader: "js",
      }));
    },
  }],
});

let board;
try {
  board = await import(`${pathToFileURL(bundlePath).href}?run=${Date.now()}`);
} finally {
  await fs.unlink(bundlePath).catch(() => undefined);
}

const migration = await fs.readFile(path.join(root, "supabase/migrations/20261010000000_evidence_board.sql"), "utf8");
const casesMigration = await fs.readFile(path.join(root, "supabase/migrations/20261010010000_evidence_cases.sql"), "utf8");

assert.equal(typeof board.applyEvidenceOperation, "function");
assert.equal(typeof board.mutateEvidenceBoard, "function");
assert.equal(typeof board.registerEvidenceBoardRoutes, "function");

const alice = { playerId: "alice", name: "Alice" };
const lotus = { playerId: "lotus", name: "Lotus" };
const dm = { playerId: "dm", name: "DM" };
const time = "2026-10-10T12:00:00.000Z";
let requestCounter = 0;
const uuid = () => `00000000-0000-4000-8000-${(++requestCounter).toString(16).padStart(12, "0")}`;
const operation = (fields) => ({
  operationId: uuid(),
  ...fields,
});
const createCase = (title) => ({ id: uuid(), title, operationId: uuid() });
const addNote = (id, fields = {}) => operation({
  type: "add-note", id, title: `Clue ${id}`, body: "Original clue text", color: "parchment", x: 100, y: 100, ...fields,
});
const addString = (id, fromNoteId, toNoteId, fields = {}) => operation({
  type: "add-connection", id, fromNoteId, toNoteId, color: "red", label: "Possible link", ...fields,
});
const apply = (state, op, actor = alice) => board.applyEvidenceOperation(state, op, actor, time);
const assertBoardError = (action, code) => assert.throws(action, (error) => {
  assert.equal(error.name, "EvidenceBoardError");
  assert.equal(error.code, code);
  return true;
});

// Exercise the real operation reducer: pins, text, links, and conflict handling.
const empty = board.createEmptyEvidenceBoard(time);
assert.equal(empty.id, "default", "Existing board creation retains the preserved default case");
const namedEmpty = board.createEmptyEvidenceBoard(time, uuid(), "A separate investigation");
assert.equal(namedEmpty.title, "A separate investigation");
assert.notEqual(namedEmpty.id, "default");
assertBoardError(() => board.validateEvidenceCaseCreate({ ...createCase("Invalid"), id: "default" }), "invalid");
assertBoardError(() => board.validateEvidenceCaseCreate({ ...createCase("Invalid"), title: " " }), "invalid");
assertBoardError(() => board.validateEvidenceCaseId("../other-case"), "invalid");
const emptySnapshot = structuredClone(empty);
const firstPin = addNote("a", { authorId: "forged", authorName: "Forged", revision: 200 });
let state = apply(empty, firstPin);
assert.deepEqual(empty, emptySnapshot, "An operation cannot mutate its input snapshot");
assert.equal(state.notes[0].authorId, "alice", "Authorship comes from the session, not request fields");
assert.equal(state.notes[0].authorName, "Alice");
assert.equal(state.notes[0].revision, 1);
assert.equal(apply(state, firstPin), state, "An optimistic request replay cannot add a second pin");
state = apply(state, addNote("b"), lotus);
state = apply(state, addNote("c"), lotus);
const beforeMove = state.notes.find((note) => note.id === "a");
state = apply(state, operation({ type: "move-note", noteId: "a", x: 350, y: 420 }), lotus);
const afterMove = state.notes.find((note) => note.id === "a");
assert.equal(afterMove.body, beforeMove.body, "Moving another player's pin preserves clue text");
assert.equal(afterMove.revision, beforeMove.revision, "Movement must not invalidate a text editor");
assert.equal(afterMove.authorId, beforeMove.authorId);
const edit = operation({ type: "update-note", noteId: "a", expectedRevision: 1, title: "Corrected clue", body: "New information", color: "blue" });
state = apply(state, edit, lotus);
assert.equal(state.notes[0].body, "New information");
assert.equal(state.notes[0].revision, 2);
assertBoardError(() => apply(state, operation({ type: "update-note", noteId: "a", expectedRevision: 1, title: "Outdated", body: "Would overwrite", color: "pink" })), "conflict");
state = apply(state, operation({ type: "move-note", noteId: "a", x: 610, y: 700 }));
assert.equal(state.notes[0].body, "New information", "A position update after an edit preserves that edit");
assert.equal(state.notes[0].revision, 2);

state = apply(state, addString("ab", "a", "b"));
state = apply(state, addString("bc", "b", "c"), lotus);
assertBoardError(() => apply(state, addString("self", "a", "a")), "invalid");
assertBoardError(() => apply(state, addString("missing", "a", "absent")), "not-found");
assertBoardError(() => apply(state, addString("duplicate", "b", "a", { color: "purple" })), "conflict");
assertBoardError(() => apply(state, addString("invalid-color", "a", "c", { color: "orange" })), "invalid");
assertBoardError(() => apply(state, addNote("invalid-note-color", { color: "orange" })), "invalid");
assertBoardError(() => apply(state, operation({ type: "move-note", noteId: "a", x: NaN, y: 0 })), "invalid");
assertBoardError(() => apply(state, operation({ type: "delete-note", noteId: "absent" })), "not-found");
assertBoardError(() => apply(state, addNote("b"), alice), "conflict");
assertBoardError(() => apply(state, addNote("b", { body: "New content using an existing ID" }), lotus), "conflict");
assertBoardError(() => apply(state, addString("ab", "b", "c")), "conflict");
const deleted = apply(state, operation({ type: "delete-note", noteId: "a" }), lotus);
assert.deepEqual(deleted.notes.map((note) => note.id), ["b", "c"]);
assert.deepEqual(deleted.connections.map((connection) => connection.id), ["bc"], "Deleting a pin removes only its attached strings");
const edgePin = apply(deleted, addNote("edge", { x: -20, y: 100000 })).notes.at(-1);
assert.equal(edgePin.x, 0);
assert.equal(edgePin.y, board.EVIDENCE_BOARD_HEIGHT - board.EVIDENCE_NOTE_HEIGHT, "Pins remain on the wall");

// A mock database supplies atomic CAS, rather than replacing the production mutation logic.
class BoardDatabase {
  constructor(initial = board.createEmptyEvidenceBoard(time)) {
    this.boards = new Map([[initial.id, structuredClone(initial)]]);
    this.receipts = new Map();
    this.reads = 0;
    this.casCalls = [];
    this.lostResponse = false;
    this.readBarrier = null;
    this.createCalls = [];
  }

  get state() { return this.boards.get("default"); }
  set state(value) { this.boards.set("default", value); }

  holdNextBoardReads(count = 2) {
    this.readBarrier = { count, pending: [] };
  }

  from(table) {
    const database = this;
    const filters = new Map();
    const query = {
      select() { return this; },
      eq(field, value) { filters.set(field, value); return this; },
      async maybeSingle() { return this.single(); },
      async single() {
        database.reads += 1;
        if (table === "app_evidence_board_operations") {
          return { data: structuredClone(database.receipts.get(filters.get("operation_id")) || null), error: null };
        }
        if (table === "app_players") {
          const playerId = filters.get("id");
          return { data: { id: playerId, data: { name: playerId === "dm" ? "DM" : playerId === "alice" ? "Alice" : "Lotus" } }, error: null };
        }
        assert.equal(table, "app_evidence_boards");
        const state = database.boards.get(filters.get("id"));
        const snapshot = { data: state ? { data: structuredClone(state), revision: state.revision } : null, error: null };
        if (database.readBarrier) {
          return new Promise((resolve) => {
            const barrier = database.readBarrier;
            barrier.pending.push(() => resolve(snapshot));
            if (barrier.pending.length === barrier.count) {
              database.readBarrier = null;
              for (const release of barrier.pending) release();
            }
          });
        }
        return snapshot;
      },
    };
    return query;
  }

  async rpc(name, args) {
    if (name === "evidence_cases_list") {
      return { data: [...this.boards.values()].map((state) => ({
        id: state.id, title: state.title, noteCount: state.notes.length,
        connectionCount: state.connections.length, updatedAt: state.updatedAt,
      })), error: null };
    }
    if (name === "evidence_case_create") {
      this.createCalls.push(structuredClone(args));
      const receipt = this.receipts.get(args.p_operation_id);
      if (receipt) {
        const matching = receipt.actor_id === args.p_actor_id && receipt.operation_hash === args.p_operation_hash && receipt.board_id === args.p_case_id;
        return { data: { applied: false, duplicate: matching, conflict: !matching, state: structuredClone(this.boards.get(receipt.board_id)) }, error: null };
      }
      if (this.boards.has(args.p_case_id)) return { data: { applied: false, conflict: true }, error: null };
      if (this.boards.size >= board.EVIDENCE_MAX_CASES) return { data: { applied: false, capacity: true }, error: null };
      assert.match(args.p_operation_hash, /^[0-9a-f]{64}$/i);
      const state = board.createEmptyEvidenceBoard(time, args.p_case_id, args.p_title);
      state.recentOperations = [args.p_operation_id];
      this.boards.set(args.p_case_id, state);
      this.receipts.set(args.p_operation_id, { actor_id: args.p_actor_id, operation_hash: args.p_operation_hash, board_id: args.p_case_id });
      if (this.lostResponse) {
        this.lostResponse = false;
        throw new TypeError("Connection interrupted after commit");
      }
      return { data: { applied: true, state: structuredClone(state) }, error: null };
    }
    assert.equal(name, "evidence_board_compare_and_swap");
    this.casCalls.push(structuredClone(args));
    const state = this.boards.get(args.p_board_id);
    assert.ok(state, "CAS targets an existing case rather than silently creating one");
    const receipt = this.receipts.get(args.p_operation_id);
    if (receipt) {
      const matching = receipt.actor_id === args.p_actor_id && receipt.operation_hash === args.p_operation_hash && receipt.board_id === args.p_board_id;
      return { data: { applied: false, duplicate: matching, conflict: !matching, state: structuredClone(state) }, error: null };
    }
    if (args.p_expected_revision !== state.revision) {
      return { data: { applied: false, state: structuredClone(state) }, error: null };
    }
    assert.match(args.p_operation_hash, /^[0-9a-f]{64}$/i, "A normalized operation hash accompanies its receipt");
    assert.equal(args.p_next_state.id, args.p_board_id, "A commit cannot replace a different case's board");
    this.boards.set(args.p_board_id, structuredClone(args.p_next_state));
    assert.equal(this.boards.get(args.p_board_id).revision, args.p_expected_revision + 1);
    this.receipts.set(args.p_operation_id, { actor_id: args.p_actor_id, operation_hash: args.p_operation_hash, board_id: args.p_board_id });
    if (this.lostResponse) {
      this.lostResponse = false;
      throw new TypeError("Connection interrupted after commit");
    }
    return { data: { applied: true, state: structuredClone(this.boards.get(args.p_board_id)) }, error: null };
  }
}

const database = new BoardDatabase();
database.holdNextBoardReads();
await Promise.all([
  board.mutateEvidenceBoard(database, addNote("shared-a"), dm),
  board.mutateEvidenceBoard(database, addNote("shared-b"), dm),
]);
assert.deepEqual(database.state.notes.map((note) => note.id).sort(), ["shared-a", "shared-b"], "Concurrent DM sessions preserve both pins");
assert.ok(database.casCalls.length >= 3, "The losing writer retries against fresh state after a CAS collision");

database.holdNextBoardReads();
await Promise.all([
  board.mutateEvidenceBoard(database, operation({ type: "move-note", noteId: "shared-a", x: 540, y: 610 }), dm),
  board.mutateEvidenceBoard(database, operation({ type: "move-note", noteId: "shared-b", x: 870, y: 430 }), dm),
]);
assert.deepEqual(database.state.notes.map(({ id, x, y }) => ({ id, x, y })).sort((a, b) => a.id.localeCompare(b.id)), [
  { id: "shared-a", x: 540, y: 610 },
  { id: "shared-b", x: 870, y: 430 },
], "Concurrent moves of separate notes preserve both positions");

database.holdNextBoardReads();
await Promise.all([
  board.mutateEvidenceBoard(database, operation({ type: "move-note", noteId: "shared-a", x: 720, y: 600 }), dm),
  board.mutateEvidenceBoard(database, operation({ type: "update-note", noteId: "shared-a", expectedRevision: 1, title: "Revised shared clue", body: "New discovery", color: "green" }), dm),
]);
const concurrentlyEdited = database.state.notes.find((note) => note.id === "shared-a");
assert.equal(concurrentlyEdited.x, 720);
assert.equal(concurrentlyEdited.body, "New discovery", "Moving and editing the same pin concurrently preserve position and text");
assert.equal(concurrentlyEdited.revision, 2);

database.holdNextBoardReads();
const edits = await Promise.allSettled([
  board.mutateEvidenceBoard(database, operation({ type: "update-note", noteId: "shared-b", expectedRevision: 1, title: "First session", body: "First discovery", color: "yellow" }), dm),
  board.mutateEvidenceBoard(database, operation({ type: "update-note", noteId: "shared-b", expectedRevision: 1, title: "Second session", body: "Second discovery", color: "pink" }), dm),
]);
assert.equal(edits.filter((result) => result.status === "fulfilled").length, 1, "Only one stale concurrent text editor can commit");
assert.equal(edits.find((result) => result.status === "rejected").reason.code, "conflict");

const retryOperation = addNote("retry-pin");
const revisionBeforeRetry = database.state.revision;
database.lostResponse = true;
await assert.rejects(board.mutateEvidenceBoard(database, retryOperation, dm), /interrupted/);
const retryState = await board.mutateEvidenceBoard(database, retryOperation, dm);
assert.equal(retryState.revision, revisionBeforeRetry + 1, "A retry after a lost response must not commit twice");
assert.equal(retryState.notes.filter((note) => note.id === "retry-pin").length, 1);
database.state.recentOperations = [];
const durableRetry = await board.mutateEvidenceBoard(database, retryOperation, dm);
assert.equal(durableRetry.revision, retryState.revision, "Durable receipts keep old retries safe after replay history expires");
await assert.rejects(board.mutateEvidenceBoard(database, { ...retryOperation, body: "Different payload" }, dm), (error) => error.code === "conflict");
const readsBeforeDeniedMutation = database.reads;
await assert.rejects(board.mutateEvidenceBoard(database, retryOperation, lotus), (error) => error.status === 403 && error.code === "EVIDENCE_DM_ONLY");
await assert.rejects(board.createEvidenceCaseStored(database, createCase("Denied"), alice), (error) => error.status === 403);
assert.equal(database.reads, readsBeforeDeniedMutation, "Persistence writers reject non-DM actors before reading storage");

const duplicateRequest = addNote("simultaneous-retry");
const beforeDuplicate = database.state.revision;
database.holdNextBoardReads();
await Promise.all([
  board.mutateEvidenceBoard(database, duplicateRequest, dm),
  board.mutateEvidenceBoard(database, structuredClone(duplicateRequest), dm),
]);
assert.equal(database.state.revision, beforeDuplicate + 1);
assert.equal(database.state.notes.filter((note) => note.id === "simultaneous-retry").length, 1, "Identical in-flight requests share one committed receipt");
const olderMove = operation({ type: "move-note", noteId: "shared-a", x: 100, y: 100 });
await board.mutateEvidenceBoard(database, olderMove, dm);
await board.mutateEvidenceBoard(database, operation({ type: "move-note", noteId: "shared-a", x: 900, y: 650 }), dm);
assert.equal((await board.mutateEvidenceBoard(database, olderMove, dm)).notes.find((note) => note.id === "shared-a").x, 900, "A delayed move retry cannot rewind a newer move");
await board.mutateEvidenceBoard(database, operation({ type: "delete-note", noteId: "retry-pin" }), dm);
assert.equal((await board.mutateEvidenceBoard(database, retryOperation, dm)).notes.some((note) => note.id === "retry-pin"), false, "Retrying an old addition cannot resurrect a deleted note");

// Separate case rows keep equal entity IDs independent, including deletes and receipts.
const defaultBeforeCases = structuredClone(database.state);
const caseA = createCase("The Missing Envoy");
const caseB = createCase("The Glasshouse Fire");
await Promise.all([
  board.createEvidenceCaseStored(database, caseA, dm),
  board.createEvidenceCaseStored(database, caseB, dm),
]);
assert.deepEqual(database.state, defaultBeforeCases, "Creating cases does not reset the existing default board");
await Promise.all([
  board.mutateEvidenceBoard(database, addNote("suspect", { body: "Envoy case only" }), dm, caseA.id),
  board.mutateEvidenceBoard(database, addNote("suspect", { body: "Fire case only" }), dm, caseB.id),
]);
await board.mutateEvidenceBoard(database, addNote("location"), dm, caseA.id);
await board.mutateEvidenceBoard(database, addString("thread", "suspect", "location"), dm, caseA.id);
await board.mutateEvidenceBoard(database, addNote("location", { body: "Fire case location" }), dm, caseB.id);
await board.mutateEvidenceBoard(database, addString("thread", "suspect", "location", { color: "blue" }), dm, caseB.id);
const caseBOriginal = structuredClone(database.boards.get(caseB.id));
await board.mutateEvidenceBoard(database, operation({ type: "move-note", noteId: "suspect", x: 1000, y: 200 }), dm, caseA.id);
assert.deepEqual(database.boards.get(caseB.id), caseBOriginal, "A case move cannot move a same-ID note in another case");
await board.mutateEvidenceBoard(database, operation({ type: "delete-note", noteId: "suspect" }), dm, caseA.id);
assert.equal(database.boards.get(caseA.id).connections.length, 0);
assert.deepEqual(database.boards.get(caseB.id), caseBOriginal, "A case delete and string cleanup do not affect another case");
assert.deepEqual(database.state, defaultBeforeCases);
const caseBoundRequest = addNote("case-bound");
await board.mutateEvidenceBoard(database, caseBoundRequest, dm, caseA.id);
await assert.rejects(board.mutateEvidenceBoard(database, caseBoundRequest, dm, caseB.id), (error) => error.code === "conflict");
assert.equal(database.boards.get(caseB.id).notes.some((note) => note.id === "case-bound"), false, "A receipt cannot authenticate a replay in another case");
const competingCaseRequest = addNote("competing-case-receipt");
const crossCaseReplies = await Promise.allSettled([
  board.mutateEvidenceBoard(database, competingCaseRequest, dm, caseA.id),
  board.mutateEvidenceBoard(database, competingCaseRequest, dm, caseB.id),
]);
assert.equal(crossCaseReplies.filter((result) => result.status === "fulfilled").length, 1);
assert.equal(crossCaseReplies.find((result) => result.status === "rejected").reason.code, "conflict");
assert.equal([caseA.id, caseB.id].filter((caseId) => database.boards.get(caseId).notes.some((note) => note.id === competingCaseRequest.id)).length, 1, "Competing cross-case requests commit in only one case");
await board.mutateEvidenceBoard(database, operation({ type: "rename-board", title: "Renamed Envoy Case" }), dm, caseA.id);
const populatedCase = structuredClone(database.boards.get(caseA.id));
assert.deepEqual(await board.createEvidenceCaseStored(database, caseA, dm), populatedCase, "Retrying case creation returns the current board without resetting its title or notes");
await assert.rejects(board.createEvidenceCaseStored(database, { ...caseA, operationId: uuid(), title: "Overwrite existing case" }, dm), (error) => error.status === 409);
await assert.rejects(board.createEvidenceCaseStored(database, { ...caseA, id: uuid() }, dm), (error) => error.code === "conflict");
assert.deepEqual(database.boards.get(caseA.id), populatedCase);
await assert.rejects(board.mutateEvidenceBoard(database, { ...addNote("reused-creation-request"), operationId: caseA.operationId }, dm, caseA.id), (error) => error.code === "conflict", "A creation receipt cannot be reused for a board operation");
const lostCase = createCase("Creation response was interrupted");
database.lostResponse = true;
await assert.rejects(board.createEvidenceCaseStored(database, lostCase, dm), /interrupted/);
const sizeAfterLostCase = database.boards.size;
const restoredCase = await board.createEvidenceCaseStored(database, lostCase, dm);
assert.equal(restoredCase.id, lostCase.id);
assert.equal(database.boards.size, sizeAfterLostCase, "A lost creation response retry adds one case");
const simultaneousCase = createCase("Simultaneous retry");
const sizeBeforeSimultaneousCase = database.boards.size;
await Promise.all([board.createEvidenceCaseStored(database, simultaneousCase, dm), board.createEvidenceCaseStored(database, simultaneousCase, dm)]);
assert.equal(database.boards.size, sizeBeforeSimultaneousCase + 1, "Concurrent creation retries share the same receipt");
const summaries = await board.listEvidenceCasesStored(database);
assert.ok(summaries.some((summary) => summary.id === "default" && summary.noteCount === defaultBeforeCases.notes.length));
assert.deepEqual(summaries.find((summary) => summary.id === caseA.id), {
  id: caseA.id, title: populatedCase.title, noteCount: populatedCase.notes.length,
  connectionCount: populatedCase.connections.length, updatedAt: populatedCase.updatedAt,
});
await assert.rejects(board.readEvidenceBoard(database, uuid()), (error) => error.status === 404 && error.code === "EVIDENCE_CASE_NOT_FOUND");
const fullArchive = new BoardDatabase();
for (let index = 1; index < board.EVIDENCE_MAX_CASES; index++) {
  const caseId = uuid();
  fullArchive.boards.set(caseId, board.createEmptyEvidenceBoard(time, caseId, `Case ${index}`));
}
await assert.rejects(board.createEvidenceCaseStored(fullArchive, createCase("Over capacity"), dm), (error) => error.code === "capacity");
assert.equal(fullArchive.boards.size, board.EVIDENCE_MAX_CASES);

// Every new and legacy route checks the real DM session before case parameters,
// request payloads, or database access. A client-supplied role is not authority.
const routes = new Map();
const app = {
  get(url, handler) { routes.set(`GET ${url}`, handler); },
  post(url, handler) { routes.set(`POST ${url}`, handler); },
};
let sessionPlayerId = "dm";
let apiKeyAccepted = true;
let adminCalls = 0;
board.registerEvidenceBoardRoutes(app, "", {
  admin() { adminCalls += 1; return database; },
  async resolveSessionPlayerId() {
    if (!sessionPlayerId) throw new Error("Missing session token");
    return sessionPlayerId;
  },
  requireApiKey(context) {
    return apiKeyAccepted ? null : context.json({ error: "Invalid API key" }, 401);
  },
});
const getBoard = routes.get("GET /evidence-board");
const postOperation = routes.get("POST /evidence-board/operation");
const getCaseBoard = routes.get("GET /evidence-cases/:caseId/board");
const postCaseOperation = routes.get("POST /evidence-cases/:caseId/board/operation");
const getCases = routes.get("GET /evidence-cases");
const postCase = routes.get("POST /evidence-cases");
assert.equal(routes.size, 6);
for (const handler of routes.values()) assert.equal(typeof handler, "function");
const context = (payload = {}, headers = {}, caseId = "default", forbidSensitiveReads = false) => ({
  responseHeaders: {},
  req: {
    header(name) { return headers[name] || ""; },
    param(name) {
      assert.equal(forbidSensitiveReads, false, "Session and DM checks must precede case parameter access");
      assert.equal(name, "caseId");
      return caseId;
    },
    async text() {
      assert.equal(forbidSensitiveReads, false, "Session and DM checks must precede body access");
      return typeof payload === "string" ? payload : JSON.stringify(payload);
    },
  },
  header(name, value) { this.responseHeaders[name] = value; },
  json(body, status = 200) { return { body, status }; },
});
sessionPlayerId = "";
for (const [route, handler] of routes) {
  const response = await handler(context({ isDM: true, actor: dm }, {}, "invalid-and-private", true));
  assert.equal(response.status, 401, `${route} requires authentication before disclosing case information`);
  assert.equal(response.body.state, undefined);
  assert.equal(response.body.cases, undefined);
}
assert.equal(adminCalls, 0, "Unauthenticated requests cannot read, list, create, or mutate case storage");
sessionPlayerId = "alice";
for (const [route, handler] of routes) {
  const response = await handler(context({ isDM: true, actor: dm }, {}, "invalid-and-private", true));
  assert.equal(response.status, 403, `${route} rejects authenticated non-DMs, including legacy aliases`);
  assert.equal(response.body.code, "EVIDENCE_DM_ONLY");
  assert.equal(response.body.state, undefined);
  assert.equal(response.body.cases, undefined);
}
assert.equal(adminCalls, 0, "A forged DM field or actor cannot gain access to case storage");
sessionPlayerId = "dm";
apiKeyAccepted = false;
for (const handler of routes.values()) assert.equal((await handler(context({}, {}, caseA.id, true))).status, 401);
assert.equal(adminCalls, 0, "The public key boundary is checked before board access");
apiKeyAccepted = true;
const readContext = context();
assert.equal((await getBoard(readContext)).status, 200);
assert.equal(readContext.responseHeaders["Cache-Control"], "no-store");
const authored = await postOperation(context({ operation: addNote("http-authored", { authorId: "dm", authorName: "Forged DM" }), actor: { playerId: "dm", name: "DM" } }));
assert.equal(authored.status, 200);
assert.equal(authored.body.state.notes.at(-1).authorId, "dm");
assert.equal(authored.body.state.notes.at(-1).authorName, "DM");
const conflict = await postOperation(context({ operation: operation({ type: "update-note", noteId: "shared-a", expectedRevision: 1, title: "Old title", body: "Old text", color: "pink" }) }));
assert.equal(conflict.status, 409);
assert.equal(conflict.body.code, "EVIDENCE_NOTE_CONFLICT");
assert.deepEqual(conflict.body.state, database.state, "An edit conflict returns the current board for review");
assert.equal((await postOperation(context("{"))).status, 400);
assert.equal((await postOperation(context("null"))).status, 400);
assert.equal((await postOperation(context({ operation: addNote("too-large"), extra: "x".repeat(32000) }))).status, 400);
assert.equal((await postOperation(context({ operation: addNote("declared-too-large") }, { "Content-Length": "40000" }))).status, 400);
const caseContext = context({}, {}, caseA.id);
assert.deepEqual((await getCaseBoard(caseContext)).body.state, populatedCase);
assert.equal(caseContext.responseHeaders["Cache-Control"], "no-store");
assert.equal((await getCaseBoard(context({}, {}, uuid()))).status, 404);
assert.equal((await getCaseBoard(context({}, {}, "../private"))).status, 400);
const caseWrite = await postCaseOperation(context({ operation: addNote("http-case-note") }, {}, caseB.id));
assert.equal(caseWrite.status, 200);
assert.equal(caseWrite.body.state.id, caseB.id);
assert.equal(database.state.notes.some((note) => note.id === "http-case-note"), false);
const missingCaseNote = await postCaseOperation(context({ operation: operation({ type: "delete-note", noteId: "absent" }) }, {}, caseB.id));
assert.equal(missingCaseNote.status, 404);
assert.equal(missingCaseNote.body.state.id, caseB.id, "Error recovery returns only the requested case's board");
const reusedCaseReceipt = await postCaseOperation(context({ operation: caseBoundRequest }, {}, caseB.id));
assert.equal(reusedCaseReceipt.status, 409);
assert.equal(reusedCaseReceipt.body.state.id, caseB.id);
const listContext = context();
const listResponse = await getCases(listContext);
assert.equal(listResponse.status, 200);
assert.equal(listContext.responseHeaders["Cache-Control"], "no-store");
assert.equal(listResponse.body.cases.length, database.boards.size);
const httpCreation = createCase("HTTP case creation");
const creationContext = context({ ...httpCreation, isDM: false, actor: alice });
assert.equal((await postCase(creationContext)).body.state.id, httpCreation.id);
assert.equal(creationContext.responseHeaders["Cache-Control"], "no-store");
assert.equal((await postCase(context("null"))).status, 400);
assert.equal((await postCase(context({ ...createCase("Oversized"), extra: "x".repeat(2048) }))).status, 400);
assert.equal((await postCase(context({ ...httpCreation, operationId: uuid(), title: "Do not overwrite" }))).status, 409);

// Exercise the actual browser API and session helper against the registered handlers.
const originalFetch = globalThis.fetch;
let requests = 0;
let loseHttpResponse = false;
let wrongCaseResponse = false;
let wrongListResponse = false;
try {
  globalThis.fetch = async (url, init = {}) => {
    requests += 1;
    assert.equal(init.headers["X-Session-Token"], "test-player-session");
    assert.equal(init.headers.apikey, "test-public-key");
    const route = String(url).replace("https://evidence-board-test.invalid", "");
    const match = route.match(/^\/evidence-cases\/([^/]+)\/board(\/operation)?$/);
    const handler = routes.get(`${init.method || "GET"} ${match ? `/evidence-cases/:caseId/board${match[2] || ""}` : route}`);
    assert.ok(handler, `Unexpected API route: ${route}`);
    const result = await handler(context(init.body || "{}", {}, match ? decodeURIComponent(match[1]) : "default"));
    if (loseHttpResponse && result.status === 200) {
      loseHttpResponse = false;
      throw new TypeError("Response interrupted after HTTP commit");
    }
    if (wrongCaseResponse && result.status === 200 && result.body.state) {
      wrongCaseResponse = false;
      result.body.state.id = "wrong-case";
    }
    if (wrongListResponse && result.status === 200 && result.body.cases) {
      wrongListResponse = false;
      result.body.cases = null;
    }
    return new Response(JSON.stringify(result.body), { status: result.status, headers: { "Content-Type": "application/json" } });
  };
  assert.deepEqual(await board.loadEvidenceBoard(), database.state);
  assert.deepEqual(await board.loadEvidenceBoard(caseB.id), database.boards.get(caseB.id));
  assert.equal((await board.listEvidenceCases()).length, database.boards.size);
  const browserCase = createCase("Browser-created case");
  loseHttpResponse = true;
  await assert.rejects(board.createEvidenceCase(browserCase), /interrupted/);
  assert.equal((await board.createEvidenceCase(browserCase)).id, browserCase.id, "Browser creation retries recover the original case");
  const httpRetryOperation = addNote("http-retry");
  const beforeHttpRetry = database.state.revision;
  loseHttpResponse = true;
  await assert.rejects(board.applyEvidenceBoardOperation(httpRetryOperation), /interrupted/);
  const httpRetryState = await board.applyEvidenceBoardOperation(httpRetryOperation);
  assert.equal(httpRetryState.revision, beforeHttpRetry + 1);
  assert.equal(httpRetryState.notes.filter((note) => note.id === "http-retry").length, 1, "Repeating the same API request after a lost response adds one pin");
  const browserNote = addNote("browser-isolated-note");
  assert.equal((await board.applyEvidenceBoardOperation(browserNote, browserCase.id)).id, browserCase.id);
  assert.equal(database.state.notes.some((note) => note.id === browserNote.id), false);
  const mismatched = (error) => error.status === 502 && error.code === "EVIDENCE_CASE_RESPONSE_MISMATCH";
  wrongCaseResponse = true;
  await assert.rejects(board.loadEvidenceBoard(caseB.id), mismatched);
  const wrongCreation = createCase("Wrong-case creation response");
  wrongCaseResponse = true;
  await assert.rejects(board.createEvidenceCase(wrongCreation), mismatched);
  assert.equal((await board.createEvidenceCase(wrongCreation)).id, wrongCreation.id);
  const wrongWrite = addNote("wrong-case-response-pin");
  wrongCaseResponse = true;
  await assert.rejects(board.applyEvidenceBoardOperation(wrongWrite, browserCase.id), mismatched);
  assert.equal((await board.applyEvidenceBoardOperation(wrongWrite, browserCase.id)).notes.filter((note) => note.id === wrongWrite.id).length, 1);
  wrongListResponse = true;
  await assert.rejects(board.listEvidenceCases(), (error) => error.status === 502);
  sessionPlayerId = "alice";
  await assert.rejects(board.listEvidenceCases(), (error) => error.status === 403 && error.code === "EVIDENCE_DM_ONLY");
  await assert.rejects(board.loadEvidenceBoard(caseA.id), (error) => error.status === 403);
  sessionPlayerId = "dm";
  assert.equal((await board.loadEvidenceBoard(caseA.id)).id, caseA.id, "A permission rejection must not erase a still-valid session token");
  const beforeMissingToken = requests;
  board.setTestSessionToken(null);
  await assert.rejects(board.loadEvidenceBoard(), (error) => error.status === 401);
  await assert.rejects(board.applyEvidenceBoardOperation(addNote("missing-token")), (error) => error.status === 401);
  await assert.rejects(board.listEvidenceCases(), (error) => error.status === 401);
  await assert.rejects(board.createEvidenceCase(createCase("Missing session")), (error) => error.status === 401);
  assert.equal(requests, beforeMissingToken, "The browser rejects missing sessions before making a request");
  board.setTestSessionToken("test-player-session");
  sessionPlayerId = "";
  await assert.rejects(board.loadEvidenceBoard(), (error) => error.status === 401);
  const afterExpiredToken = requests;
  await assert.rejects(board.loadEvidenceBoard(), (error) => error.status === 401);
  assert.equal(requests, afterExpiredToken, "An expired session is cleared rather than retried anonymously");
} finally {
  globalThis.fetch = originalFetch;
  board.setTestSessionToken("test-player-session");
}

// SQL checks cover the database boundary; executable tests above cover real TS behavior.
assert.match(migration, /app_evidence_boards enable row level security/i);
assert.match(migration, /app_evidence_board_operations enable row level security/i);
assert.match(migration, /revoke all on public\.app_evidence_boards from public, anon, authenticated/i);
assert.match(migration, /revoke all on public\.app_evidence_board_operations from public, anon, authenticated/i);
assert.match(migration, /where id = 'default' for update/i, "The atomic commit locks the shared board row");
assert.match(migration, /board\.revision <> p_expected_revision/);
assert.match(migration, /receipt\.actor_id <> p_actor_id or receipt\.operation_hash <> p_operation_hash/);
assert.match(migration, /insert into public\.app_evidence_board_operations/);
assert.match(migration, /revoke all on function public\.evidence_board_compare_and_swap\([^\n]+from public, anon, authenticated/i);
assert.match(migration, /grant execute on function public\.evidence_board_compare_and_swap\([^\n]+to service_role/i);

// The additive migration must retain all old data/receipts, while scoping every
// new transaction to its case and protecting the new RPCs from browser roles.
assert.match(casesMigration, /drop constraint if exists app_evidence_boards_id_check/i);
assert.match(casesMigration, /check \(id = 'default' or id ~/i);
const topLevelCasesSql = casesMigration.replace(/--[^\n]*/g, "").replace(/\$\$[\s\S]*?\$\$/g, "");
assert.doesNotMatch(topLevelCasesSql, /\b(?:insert\s+into|update|delete\s+from|truncate|drop\s+table)\s+(?:public\.)?app_evidence_(?:boards|board_operations)\b/i, "Upgrading the schema must not reseed or destroy existing evidence or receipts");
assert.doesNotMatch(casesMigration, /(?:delete from|truncate|drop table)\s+(?:public\.)?app_evidence_(?:boards|board_operations)/i);
assert.match(casesMigration, /where id = p_board_id for update/i);
assert.match(casesMigration, /receipt\.board_id is distinct from p_board_id/i);
assert.match(casesMigration, /p_next_state->>'id' is distinct from p_board_id/i);
assert.match(casesMigration, /receipt\.board_id is distinct from p_case_id/i);
assert.match(casesMigration, /if exists \(select 1 from public\.app_evidence_boards where id = p_case_id\)/i, "A new creation request cannot replace an existing UUID case");
assert.match(casesMigration, /count\(\*\) from public\.app_evidence_boards\) >= 100/i);
assert.match(casesMigration, /pg_advisory_xact_lock\(hashtext\('evidence-operation'\)/i, "Concurrent retries across different cases serialize their shared operation receipt");
assert.equal((casesMigration.match(/p_actor_id is distinct from 'dm'/g) || []).length, 2, "Both write RPCs enforce the DM actor");
assert.match(casesMigration, /'default', p_expected_revision, p_next_state, p_operation_id, p_actor_id, p_operation_hash/i, "The old CAS signature remains a data-preserving default-case alias");
for (const rpc of ["evidence_cases_list", "evidence_case_create", "evidence_board_compare_and_swap"]) {
  assert.match(casesMigration, new RegExp(`revoke all on function public\\.${rpc}\\([^\\n]*from public, anon, authenticated`, "i"));
  assert.match(casesMigration, new RegExp(`grant execute on function public\\.${rpc}\\([^\\n]*to service_role`, "i"));
}

process.stdout.write("Evidence Cases verification passed: case isolation, data-preserving migration guards, concurrent pins/moves/text edits, string cleanup, durable case-bound retries, and DM-only new/legacy API boundaries.\n");
