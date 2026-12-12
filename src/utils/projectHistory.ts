export const MAX_HISTORY_ENTRIES = 100;

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createHistory<T>(initial: T): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushHistory<T>(
  state: HistoryState<T>,
  next: T,
  maxEntries: number = MAX_HISTORY_ENTRIES,
): HistoryState<T> {
  const nextPast = [...state.past, state.present];
  const trimmedPast =
    nextPast.length > maxEntries ? nextPast.slice(nextPast.length - maxEntries) : nextPast;
  return {
    past: trimmedPast,
    present: next,
    future: [],
  };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) {
    return state;
  }
  const previous = state.past[state.past.length - 1];
  if (previous === undefined) {
    return state;
  }
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) {
    return state;
  }
  const next = state.future[0];
  if (next === undefined) {
    return state;
  }
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  };
}

export function canUndo<T>(state: HistoryState<T> | null): boolean {
  return state !== null && state.past.length > 0;
}

export function canRedo<T>(state: HistoryState<T> | null): boolean {
  return state !== null && state.future.length > 0;
}
