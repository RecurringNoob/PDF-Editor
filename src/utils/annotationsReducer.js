import { HISTORY_LIMIT } from '../constants';
import { translatePatch } from './annotationMove';

/** Updates to the same thing closer together than this merge into one undo step. */
export const COALESCE_MS = 1000;

/**
 * Annotations, selection and undo/redo in ONE state, changed by ONE pure reducer.
 *
 *   past      earlier versions of the annotation list (oldest first, capped)
 *   present   the annotation list on screen
 *   future    versions undone and available to redo (next one first)
 *   selectedId
 *
 * Every action that changes the annotation list records history itself, so callers
 * cannot forget to (or do it with a stale copy of the list): there is no separate
 * "save state" step. Annotation objects are never mutated, and unchanged ones are
 * reused between versions, so a snapshot costs one small array.
 *
 * Actions that change nothing return the SAME state object, so React skips the
 * re-render and no empty history entry is created.
 *
 * Coalescing: dragging a slider fires dozens of updates, which should be ONE undo step.
 * An 'update' action may carry a `coalesce` key and a timestamp `at`; if the previous
 * action was an update with the same key less than COALESCE_MS earlier, the new value
 * replaces the present version instead of adding another history entry. Any other action
 * ends the run. (The caller supplies `at`, and ids, because a reducer must be pure.)
 */
export const initialState = {
  past: [],
  present: [],
  future: [],
  selectedId: null,
  coalesceKey: null, // key of the update run in progress, if any
  coalesceAt: 0, //     when it last changed
};

/** Make `present` the new list, remembering the old one and discarding any redo. */
const commit = (state, present, selectedId = state.selectedId, run = {}) => ({
  past: [...state.past, state.present].slice(-HISTORY_LIMIT),
  present,
  future: [],
  selectedId,
  coalesceKey: run.key ?? null,
  coalesceAt: run.at ?? 0,
});

const remove = (state, id) => {
  if (!state.present.some((a) => a.id === id)) return state;
  return commit(
    state,
    state.present.filter((a) => a.id !== id),
    state.selectedId === id ? null : state.selectedId
  );
};

export const annotationsReducer = (state, action) => {
  switch (action.type) {
    case 'add':
      return commit(state, [...state.present, action.annotation]);

    case 'update': {
      if (!state.present.some((a) => a.id === action.id)) return state;
      const present = state.present.map((a) => (a.id === action.id ? { ...a, ...action.patch } : a));
      const run = action.coalesce ? { key: action.coalesce, at: action.at ?? 0 } : {};

      const continuesRun =
        action.coalesce &&
        state.coalesceKey === action.coalesce &&
        (action.at ?? 0) - state.coalesceAt < COALESCE_MS;
      // Same run: replace the present version in place (the history entry for the
      // run's first update already holds the "before")
      if (continuesRun) return { ...state, present, coalesceAt: run.at };

      return commit(state, present, state.selectedId, run);
    }

    // Move by a RELATIVE amount, applied to the annotation as it is now. (Absolute
    // positions computed by the caller could be stale if two moves arrive before a
    // re-render, e.g. held-down arrow keys, and the second would overwrite the first.)
    case 'move': {
      const target = state.present.find((a) => a.id === action.id);
      const patch = target && translatePatch(target, action.dx, action.dy);
      if (!patch) return state;
      return annotationsReducer(state, {
        type: 'update', id: action.id, patch, coalesce: action.coalesce, at: action.at,
      });
    }

    // Re-typing an edited line. Typing the original text back removes the edit
    // (which restores the original), and an unchanged text is not an edit at all.
    case 'editText': {
      const target = state.present.find((a) => a.id === action.id);
      if (!target || action.text === target.text) return state;
      if (action.text === target.oldText) return remove(state, action.id);
      return annotationsReducer(state, { type: 'update', id: action.id, patch: { text: action.text } });
    }

    case 'delete':
      return remove(state, action.id);

    case 'deleteSelected':
      return state.selectedId == null ? state : remove(state, state.selectedId);

    case 'undo': {
      if (!state.past.length) return state;
      return {
        past: state.past.slice(0, -1),
        present: state.past[state.past.length - 1],
        future: [state.present, ...state.future],
        selectedId: null,
        coalesceKey: null,
        coalesceAt: 0,
      };
    }

    case 'redo': {
      if (!state.future.length) return state;
      return {
        past: [...state.past, state.present].slice(-HISTORY_LIMIT),
        present: state.future[0],
        future: state.future.slice(1),
        selectedId: null,
        coalesceKey: null,
        coalesceAt: 0,
      };
    }

    case 'select':
      return state.selectedId === action.id ? state : { ...state, selectedId: action.id, coalesceKey: null };

    case 'deselect':
      return state.selectedId == null ? state : { ...state, selectedId: null, coalesceKey: null };

    // A new document: forget everything
    case 'reset':
      return initialState;

    default:
      return state;
  }
};
