import type { EditorShapeDocument } from "../../types/editorShape";

export interface HistoryEntry {
  document: EditorShapeDocument;
  label: string;
  timestamp: number;
}

export interface HistoryState {
  past: HistoryEntry[];
  present: EditorShapeDocument;
  future: HistoryEntry[];
  limit: number;
}

export function createHistory(document: EditorShapeDocument, limit = 60): HistoryState {
  return {
    past: [],
    present: document,
    future: [],
    limit: Math.max(1, limit),
  };
}

export function commitHistory(
  state: HistoryState,
  nextDocument: EditorShapeDocument,
  label: string,
): HistoryState {
  if (nextDocument === state.present) return state;
  const past = [
    ...state.past,
    { document: state.present, label, timestamp: Date.now() },
  ].slice(-state.limit);
  return {
    ...state,
    past,
    present: nextDocument,
    future: [],
  };
}

export function undoHistory(state: HistoryState): HistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  const past = state.past.slice(0, -1);
  const future: HistoryEntry[] = [
    { document: state.present, label: previous.label, timestamp: Date.now() },
    ...state.future,
  ].slice(0, state.limit);
  return {
    ...state,
    past,
    present: previous.document,
    future,
  };
}

export function redoHistory(state: HistoryState): HistoryState {
  if (state.future.length === 0) return state;
  const [next, ...rest] = state.future;
  const past = [
    ...state.past,
    { document: state.present, label: next.label, timestamp: Date.now() },
  ].slice(-state.limit);
  return {
    ...state,
    past,
    present: next.document,
    future: rest,
  };
}

export function canUndo(state: HistoryState): boolean {
  return state.past.length > 0;
}

export function canRedo(state: HistoryState): boolean {
  return state.future.length > 0;
}
