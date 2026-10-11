export const EVIDENCE_BOARD_WIDTH = 2200;
export const EVIDENCE_BOARD_HEIGHT = 1400;
export const EVIDENCE_NOTE_WIDTH = 232;
export const EVIDENCE_NOTE_HEIGHT = 200;
export const EVIDENCE_MAX_NOTES = 250;
export const EVIDENCE_MAX_CONNECTIONS = 600;
export const EVIDENCE_MAX_NOTE_TITLE = 140;
export const EVIDENCE_MAX_NOTE_BODY = 6000;
export const EVIDENCE_MAX_RECENT_OPERATIONS = 500;
export const EVIDENCE_MAX_CASES = 100;

export const EVIDENCE_NOTE_COLORS = [
  { id: "parchment", label: "Parchment", color: "#e9ddba" },
  { id: "yellow", label: "Yellow", color: "#f4df91" },
  { id: "blue", label: "Blue", color: "#b9d7e7" },
  { id: "pink", label: "Pink", color: "#e9bfc9" },
  { id: "green", label: "Green", color: "#c6ddbd" },
] as const;

export const EVIDENCE_STRING_COLORS = [
  { id: "red", label: "Red", color: "#ce4c55" },
  { id: "blue", label: "Blue", color: "#5d9bdd" },
  { id: "green", label: "Green", color: "#77ad73" },
  { id: "gold", label: "Gold", color: "#d9b265" },
  { id: "purple", label: "Purple", color: "#b188d8" },
  { id: "white", label: "White", color: "#eee8dc" },
] as const;

export type EvidenceNoteColor = typeof EVIDENCE_NOTE_COLORS[number]["id"];
export type EvidenceStringColor = typeof EVIDENCE_STRING_COLORS[number]["id"];

export interface EvidenceNote {
  id: string;
  title: string;
  body: string;
  color: EvidenceNoteColor;
  x: number;
  y: number;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  /** Text/color version. Moving a pin does not invalidate an open text editor. */
  revision: number;
}

export interface EvidenceConnection {
  id: string;
  fromNoteId: string;
  toNoteId: string;
  color: EvidenceStringColor;
  label: string;
  createdBy: string;
  createdAt: string;
}

export interface EvidenceBoardState {
  id: string;
  title: string;
  revision: number;
  notes: EvidenceNote[];
  connections: EvidenceConnection[];
  updatedAt: string;
  /** Bounded optimistic replay history; the server also keeps durable receipts. */
  recentOperations: string[];
}

export interface EvidenceCaseSummary {
  id: string;
  title: string;
  noteCount: number;
  connectionCount: number;
  updatedAt: string;
}

export interface EvidenceCaseCreate {
  id: string;
  title: string;
  operationId: string;
}

export interface EvidenceBoardActor {
  playerId: string;
  name: string;
}

export type EvidenceBoardOperation = { operationId: string } & (
  | { type: "add-note"; id: string; title: string; body: string; color: EvidenceNoteColor; x: number; y: number }
  | { type: "update-note"; noteId: string; expectedRevision: number; title: string; body: string; color: EvidenceNoteColor }
  | { type: "move-note"; noteId: string; x: number; y: number }
  | { type: "delete-note"; noteId: string }
  | { type: "add-connection"; id: string; fromNoteId: string; toNoteId: string; color: EvidenceStringColor; label: string }
  | { type: "update-connection"; connectionId: string; color: EvidenceStringColor; label: string }
  | { type: "delete-connection"; connectionId: string }
  | { type: "rename-board"; title: string }
);

export class EvidenceBoardError extends Error {
  constructor(
    message: string,
    public readonly code: "invalid" | "conflict" | "not-found" | "capacity",
    public readonly status: number = code === "conflict" ? 409 : code === "not-found" ? 404 : 400,
  ) {
    super(message);
    this.name = "EvidenceBoardError";
  }
}

export function createEmptyEvidenceBoard(now = new Date().toISOString(), caseId = "default", title = "The Case · Evidence Board"): EvidenceBoardState {
  return { id: caseId, title, revision: 0, notes: [], connections: [], updatedAt: now, recentOperations: [] };
}

export function validateEvidenceCaseId(value: unknown, allowDefault = true) {
  if (allowDefault && value === "default") return "default";
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new EvidenceBoardError("Choose a valid case.", "invalid");
  }
  return value.toLowerCase();
}

export function validateEvidenceCaseCreate(value: unknown): EvidenceCaseCreate {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new EvidenceBoardError("A case title is required.", "invalid");
  const input = value as Record<string, unknown>;
  return {
    id: validateEvidenceCaseId(input.id, false),
    title: text(input.title, "Case title", 120, true),
    operationId: validateEvidenceCaseId(input.operationId, false),
  };
}

function id(value: unknown, label: string) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(value)) {
    throw new EvidenceBoardError(`${label} must be a valid identifier.`, "invalid");
  }
  return value;
}

function text(value: unknown, label: string, max: number, required = false) {
  if (typeof value !== "string" || value.includes("\u0000") || value.length > max || (required && !value.trim())) {
    throw new EvidenceBoardError(`${label} ${required ? "is required and " : ""}must be at most ${max} characters.`, "invalid");
  }
  return required ? value.trim() : value;
}

function coordinate(value: unknown, axis: "x" | "y") {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new EvidenceBoardError("A pin position must contain finite numbers.", "invalid");
  }
  const max = axis === "x" ? EVIDENCE_BOARD_WIDTH - EVIDENCE_NOTE_WIDTH : EVIDENCE_BOARD_HEIGHT - EVIDENCE_NOTE_HEIGHT;
  return Math.round(Math.max(0, Math.min(max, value)));
}

function noteColor(value: unknown): EvidenceNoteColor {
  if (!EVIDENCE_NOTE_COLORS.some((entry) => entry.id === value)) throw new EvidenceBoardError("Choose a supported note color.", "invalid");
  return value as EvidenceNoteColor;
}

function stringColor(value: unknown): EvidenceStringColor {
  if (!EVIDENCE_STRING_COLORS.some((entry) => entry.id === value)) throw new EvidenceBoardError("Choose a supported string color.", "invalid");
  return value as EvidenceStringColor;
}

/** Rebuild the allowed fields so client-supplied authors or revisions cannot be stored. */
export function validateEvidenceOperation(value: unknown): EvidenceBoardOperation {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new EvidenceBoardError("An evidence operation is required.", "invalid");
  const input = value as Record<string, unknown>;
  if (typeof input.operationId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId)) {
    throw new EvidenceBoardError("An operation must have a unique request identifier.", "invalid");
  }
  const operationId = input.operationId.toLowerCase();
  switch (input.type) {
    case "add-note":
      return { type: input.type, operationId, id: id(input.id, "Note ID"), title: text(input.title, "Note title", EVIDENCE_MAX_NOTE_TITLE, true), body: text(input.body, "Note", EVIDENCE_MAX_NOTE_BODY), color: noteColor(input.color), x: coordinate(input.x, "x"), y: coordinate(input.y, "y") };
    case "update-note": {
      if (!Number.isSafeInteger(input.expectedRevision) || Number(input.expectedRevision) < 1) throw new EvidenceBoardError("A note edit must include its current version.", "invalid");
      return { type: input.type, operationId, noteId: id(input.noteId, "Note ID"), expectedRevision: input.expectedRevision as number, title: text(input.title, "Note title", EVIDENCE_MAX_NOTE_TITLE, true), body: text(input.body, "Note", EVIDENCE_MAX_NOTE_BODY), color: noteColor(input.color) };
    }
    case "move-note":
      return { type: input.type, operationId, noteId: id(input.noteId, "Note ID"), x: coordinate(input.x, "x"), y: coordinate(input.y, "y") };
    case "delete-note":
      return { type: input.type, operationId, noteId: id(input.noteId, "Note ID") };
    case "add-connection":
      return { type: input.type, operationId, id: id(input.id, "String ID"), fromNoteId: id(input.fromNoteId, "Starting note ID"), toNoteId: id(input.toNoteId, "Ending note ID"), color: stringColor(input.color), label: text(input.label, "String label", 100) };
    case "update-connection":
      return { type: input.type, operationId, connectionId: id(input.connectionId, "String ID"), color: stringColor(input.color), label: text(input.label, "String label", 100) };
    case "delete-connection":
      return { type: input.type, operationId, connectionId: id(input.connectionId, "String ID") };
    case "rename-board":
      return { type: input.type, operationId, title: text(input.title, "Board title", 120, true) };
    default:
      throw new EvidenceBoardError("This evidence operation is not supported.", "invalid");
  }
}

/** Apply only the affected entity. Safe to replay over fresh remote state after a CAS retry. */
export function applyEvidenceOperation(
  state: EvidenceBoardState,
  rawOperation: EvidenceBoardOperation,
  actor: EvidenceBoardActor,
  now = new Date().toISOString(),
): EvidenceBoardState {
  const operation = validateEvidenceOperation(rawOperation);
  if (state.recentOperations.includes(operation.operationId)) return state;
  if (!actor.playerId || !actor.name) throw new EvidenceBoardError("A player is required to update the board.", "invalid");
  const next = { ...state, notes: [...state.notes], connections: [...state.connections] };
  const noteIndex = (noteId: string) => {
    const index = next.notes.findIndex((note) => note.id === noteId);
    if (index < 0) throw new EvidenceBoardError("That note was removed from the board. Refresh to see the latest pins.", "not-found");
    return index;
  };
  const connectionIndex = (connectionId: string) => {
    const index = next.connections.findIndex((connection) => connection.id === connectionId);
    if (index < 0) throw new EvidenceBoardError("That string was removed from the board.", "not-found");
    return index;
  };

  switch (operation.type) {
    case "add-note": {
      const existing = next.notes.find((note) => note.id === operation.id);
      if (existing) throw new EvidenceBoardError("That note identifier is already in use.", "conflict");
      if (next.notes.length >= EVIDENCE_MAX_NOTES) throw new EvidenceBoardError(`This board can hold up to ${EVIDENCE_MAX_NOTES} notes.`, "capacity");
      next.notes.push({ id: operation.id, title: operation.title, body: operation.body, color: operation.color, x: operation.x, y: operation.y, authorId: actor.playerId, authorName: actor.name.slice(0, 140), createdAt: now, updatedAt: now, revision: 1 });
      break;
    }
    case "update-note": {
      const index = noteIndex(operation.noteId);
      const note = next.notes[index];
      if (note.revision !== operation.expectedRevision) throw new EvidenceBoardError("Another session edited this note. Review the latest version before saving your changes.", "conflict");
      next.notes[index] = { ...note, title: operation.title, body: operation.body, color: operation.color, revision: note.revision + 1, updatedAt: now };
      break;
    }
    case "move-note": {
      const index = noteIndex(operation.noteId);
      next.notes[index] = { ...next.notes[index], x: operation.x, y: operation.y, updatedAt: now };
      break;
    }
    case "delete-note":
      noteIndex(operation.noteId);
      next.notes = next.notes.filter((note) => note.id !== operation.noteId);
      next.connections = next.connections.filter((connection) => connection.fromNoteId !== operation.noteId && connection.toNoteId !== operation.noteId);
      break;
    case "add-connection": {
      const existing = next.connections.find((connection) => connection.id === operation.id);
      if (existing) throw new EvidenceBoardError("That string identifier is already in use.", "conflict");
      noteIndex(operation.fromNoteId);
      noteIndex(operation.toNoteId);
      if (operation.fromNoteId === operation.toNoteId) throw new EvidenceBoardError("Tie a string between two different notes.", "invalid");
      if (next.connections.some((connection) =>
        (connection.fromNoteId === operation.fromNoteId && connection.toNoteId === operation.toNoteId) ||
        (connection.fromNoteId === operation.toNoteId && connection.toNoteId === operation.fromNoteId))) {
        throw new EvidenceBoardError("Those notes are already connected. Edit the existing string to change its color or label.", "conflict");
      }
      if (next.connections.length >= EVIDENCE_MAX_CONNECTIONS) throw new EvidenceBoardError(`This board can hold up to ${EVIDENCE_MAX_CONNECTIONS} strings.`, "capacity");
      next.connections.push({ id: operation.id, fromNoteId: operation.fromNoteId, toNoteId: operation.toNoteId, color: operation.color, label: operation.label, createdBy: actor.playerId, createdAt: now });
      break;
    }
    case "update-connection": {
      const index = connectionIndex(operation.connectionId);
      next.connections[index] = { ...next.connections[index], color: operation.color, label: operation.label };
      break;
    }
    case "delete-connection":
      connectionIndex(operation.connectionId);
      next.connections = next.connections.filter((connection) => connection.id !== operation.connectionId);
      break;
    case "rename-board":
      next.title = operation.title;
      break;
  }
  return { ...next, revision: state.revision + 1, updatedAt: now, recentOperations: [...state.recentOperations, operation.operationId].slice(-EVIDENCE_MAX_RECENT_OPERATIONS) };
}
