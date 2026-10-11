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
      export { mutateEvidenceBoard, registerEvidenceBoardRoutes } from "./supabase/functions/make-server-8a5950b5/evidence-board.ts";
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

assert.equal(typeof board.applyEvidenceOperation, "function");
assert.equal(typeof board.mutateEvidenceBoard, "function");
assert.equal(typeof board.registerEvidenceBoardRoutes, "function");

const alice = { playerId: "alice", name: "Alice" };
const lotus = { playerId: "lotus", name: "Lotus" };
const time = "2026-10-10T12:00:00.000Z";
let requestCounter = 0;
const operation = (fields) => ({
  operationId: `00000000-0000-4000-8000-${(++requestCounter).toString(16).padStart(12, "0")}`,
  ...fields,
});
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
    this.state = structuredClone(initial);
    this.receipts = new Map();
    this.reads = 0;
    this.casCalls = [];
    this.lostResponse = false;
    this.readBarrier = null;
  }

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
          return { data: { id: playerId, data: { name: playerId === "alice" ? "Alice" : "Lotus" } }, error: null };
        }
        assert.equal(table, "app_evidence_boards");
        assert.equal(filters.get("id"), "default");
        const snapshot = { data: { data: structuredClone(database.state), revision: database.state.revision }, error: null };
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
    assert.equal(name, "evidence_board_compare_and_swap");
    this.casCalls.push(structuredClone(args));
    const receipt = this.receipts.get(args.p_operation_id);
    if (receipt) {
      const matching = receipt.actor_id === args.p_actor_id && receipt.operation_hash === args.p_operation_hash;
      return { data: { applied: false, duplicate: matching, conflict: !matching, state: structuredClone(this.state) }, error: null };
    }
    if (args.p_expected_revision !== this.state.revision) {
      return { data: { applied: false, state: structuredClone(this.state) }, error: null };
    }
    assert.match(args.p_operation_hash, /^[0-9a-f]{64}$/i, "A normalized operation hash accompanies its receipt");
    this.state = structuredClone(args.p_next_state);
    assert.equal(this.state.revision, args.p_expected_revision + 1);
    this.receipts.set(args.p_operation_id, { actor_id: args.p_actor_id, operation_hash: args.p_operation_hash });
    if (this.lostResponse) {
      this.lostResponse = false;
      throw new TypeError("Connection interrupted after commit");
    }
    return { data: { applied: true, state: structuredClone(this.state) }, error: null };
  }
}

const database = new BoardDatabase();
database.holdNextBoardReads();
await Promise.all([
  board.mutateEvidenceBoard(database, addNote("shared-a"), alice),
  board.mutateEvidenceBoard(database, addNote("shared-b"), lotus),
]);
assert.deepEqual(database.state.notes.map((note) => note.id).sort(), ["shared-a", "shared-b"], "Concurrent player additions preserve both pins");
assert.ok(database.casCalls.length >= 3, "The losing writer retries against fresh state after a CAS collision");

database.holdNextBoardReads();
await Promise.all([
  board.mutateEvidenceBoard(database, operation({ type: "move-note", noteId: "shared-a", x: 540, y: 610 }), alice),
  board.mutateEvidenceBoard(database, operation({ type: "move-note", noteId: "shared-b", x: 870, y: 430 }), lotus),
]);
assert.deepEqual(database.state.notes.map(({ id, x, y }) => ({ id, x, y })).sort((a, b) => a.id.localeCompare(b.id)), [
  { id: "shared-a", x: 540, y: 610 },
  { id: "shared-b", x: 870, y: 430 },
], "Concurrent moves of separate notes preserve both positions");

database.holdNextBoardReads();
await Promise.all([
  board.mutateEvidenceBoard(database, operation({ type: "move-note", noteId: "shared-a", x: 720, y: 600 }), alice),
  board.mutateEvidenceBoard(database, operation({ type: "update-note", noteId: "shared-a", expectedRevision: 1, title: "Revised shared clue", body: "Lotus's discovery", color: "green" }), lotus),
]);
assert.equal(database.state.notes[0].x, 720);
assert.equal(database.state.notes[0].body, "Lotus's discovery", "Moving and editing the same pin concurrently preserve position and text");
assert.equal(database.state.notes[0].revision, 2);

database.holdNextBoardReads();
const edits = await Promise.allSettled([
  board.mutateEvidenceBoard(database, operation({ type: "update-note", noteId: "shared-b", expectedRevision: 1, title: "Alice's edit", body: "Alice's discovery", color: "yellow" }), alice),
  board.mutateEvidenceBoard(database, operation({ type: "update-note", noteId: "shared-b", expectedRevision: 1, title: "Lotus's edit", body: "Lotus's discovery", color: "pink" }), lotus),
]);
assert.equal(edits.filter((result) => result.status === "fulfilled").length, 1, "Only one stale concurrent text editor can commit");
assert.equal(edits.find((result) => result.status === "rejected").reason.code, "conflict");

const retryOperation = addNote("retry-pin");
const revisionBeforeRetry = database.state.revision;
database.lostResponse = true;
await assert.rejects(board.mutateEvidenceBoard(database, retryOperation, alice), /interrupted/);
const retryState = await board.mutateEvidenceBoard(database, retryOperation, alice);
assert.equal(retryState.revision, revisionBeforeRetry + 1, "A retry after a lost response must not commit twice");
assert.equal(retryState.notes.filter((note) => note.id === "retry-pin").length, 1);
database.state.recentOperations = [];
const durableRetry = await board.mutateEvidenceBoard(database, retryOperation, alice);
assert.equal(durableRetry.revision, retryState.revision, "Durable receipts keep old retries safe after replay history expires");
await assert.rejects(board.mutateEvidenceBoard(database, { ...retryOperation, body: "Different payload" }, alice), (error) => error.code === "conflict");
await assert.rejects(board.mutateEvidenceBoard(database, retryOperation, lotus), (error) => error.code === "conflict");

const duplicateRequest = addNote("simultaneous-retry");
const beforeDuplicate = database.state.revision;
database.holdNextBoardReads();
await Promise.all([
  board.mutateEvidenceBoard(database, duplicateRequest, alice),
  board.mutateEvidenceBoard(database, structuredClone(duplicateRequest), alice),
]);
assert.equal(database.state.revision, beforeDuplicate + 1);
assert.equal(database.state.notes.filter((note) => note.id === "simultaneous-retry").length, 1, "Identical in-flight requests share one committed receipt");
const olderMove = operation({ type: "move-note", noteId: "shared-a", x: 100, y: 100 });
await board.mutateEvidenceBoard(database, olderMove, alice);
await board.mutateEvidenceBoard(database, operation({ type: "move-note", noteId: "shared-a", x: 900, y: 650 }), lotus);
assert.equal((await board.mutateEvidenceBoard(database, olderMove, alice)).notes[0].x, 900, "A delayed move retry cannot rewind a newer move");
await board.mutateEvidenceBoard(database, operation({ type: "delete-note", noteId: "retry-pin" }), lotus);
assert.equal((await board.mutateEvidenceBoard(database, retryOperation, alice)).notes.some((note) => note.id === "retry-pin"), false, "Retrying an old addition cannot resurrect a deleted note");

// Route tests enforce the session boundary and return fresh state for a stale editor.
const routes = new Map();
const app = {
  get(url, handler) { routes.set(`GET ${url}`, handler); },
  post(url, handler) { routes.set(`POST ${url}`, handler); },
};
let sessionPlayerId = "alice";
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
assert.equal(typeof getBoard, "function");
assert.equal(typeof postOperation, "function");
const context = (payload = {}, headers = {}) => ({
  responseHeaders: {},
  req: {
    header(name) { return headers[name] || ""; },
    async text() { return typeof payload === "string" ? payload : JSON.stringify(payload); },
  },
  header(name, value) { this.responseHeaders[name] = value; },
  json(body, status = 200) { return { body, status }; },
});
sessionPlayerId = "";
const noSessionRead = await getBoard(context());
const noSessionWrite = await postOperation(context({ operation: addNote("unauthorized") }));
assert.equal(noSessionRead.status, 401);
assert.equal(noSessionWrite.status, 401);
assert.equal(adminCalls, 0, "Unauthenticated requests cannot read or mutate board storage");
sessionPlayerId = "alice";
apiKeyAccepted = false;
assert.equal((await postOperation(context({ operation: addNote("no-key") }))).status, 401);
assert.equal(adminCalls, 0, "The public key boundary is checked before board access");
apiKeyAccepted = true;
const readContext = context();
assert.equal((await getBoard(readContext)).status, 200);
assert.equal(readContext.responseHeaders["Cache-Control"], "no-store");
const authored = await postOperation(context({ operation: addNote("http-authored", { authorId: "dm", authorName: "Forged DM" }), actor: { playerId: "dm", name: "DM" } }));
assert.equal(authored.status, 200);
assert.equal(authored.body.state.notes.at(-1).authorId, "alice");
assert.equal(authored.body.state.notes.at(-1).authorName, "Alice");
const conflict = await postOperation(context({ operation: operation({ type: "update-note", noteId: "shared-a", expectedRevision: 1, title: "Old title", body: "Old text", color: "pink" }) }));
assert.equal(conflict.status, 409);
assert.equal(conflict.body.code, "EVIDENCE_NOTE_CONFLICT");
assert.deepEqual(conflict.body.state, database.state, "An edit conflict returns the current board for review");
assert.equal((await postOperation(context("{"))).status, 400);
assert.equal((await postOperation(context("null"))).status, 400);
assert.equal((await postOperation(context({ operation: addNote("too-large"), extra: "x".repeat(32000) }))).status, 400);
assert.equal((await postOperation(context({ operation: addNote("declared-too-large") }, { "Content-Length": "40000" }))).status, 400);

// Exercise the actual browser API and session helper against the registered handlers.
const originalFetch = globalThis.fetch;
let requests = 0;
let loseHttpResponse = false;
try {
  globalThis.fetch = async (url, init = {}) => {
    requests += 1;
    assert.equal(init.headers["X-Session-Token"], "test-player-session");
    assert.equal(init.headers.apikey, "test-public-key");
    const route = String(url).replace("https://evidence-board-test.invalid", "");
    const handler = routes.get(`${init.method || "GET"} ${route}`);
    assert.ok(handler, `Unexpected API route: ${route}`);
    const result = await handler(context(init.body || "{}"));
    if (loseHttpResponse && result.status === 200) {
      loseHttpResponse = false;
      throw new TypeError("Response interrupted after HTTP commit");
    }
    return new Response(JSON.stringify(result.body), { status: result.status, headers: { "Content-Type": "application/json" } });
  };
  assert.deepEqual(await board.loadEvidenceBoard(), database.state);
  const httpRetryOperation = addNote("http-retry");
  const beforeHttpRetry = database.state.revision;
  loseHttpResponse = true;
  await assert.rejects(board.applyEvidenceBoardOperation(httpRetryOperation), /interrupted/);
  const httpRetryState = await board.applyEvidenceBoardOperation(httpRetryOperation);
  assert.equal(httpRetryState.revision, beforeHttpRetry + 1);
  assert.equal(httpRetryState.notes.filter((note) => note.id === "http-retry").length, 1, "Repeating the same API request after a lost response adds one pin");
  const beforeMissingToken = requests;
  board.setTestSessionToken(null);
  await assert.rejects(board.loadEvidenceBoard(), (error) => error.status === 401);
  await assert.rejects(board.applyEvidenceBoardOperation(addNote("missing-token")), (error) => error.status === 401);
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

process.stdout.write("Evidence Board verification passed: concurrent pins, moves and text edits, string validation and cleanup, durable request retries, and authenticated API boundaries.\n");
