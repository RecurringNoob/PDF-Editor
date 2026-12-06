import { HISTORY_LIMIT } from '../constants';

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
 * Ids are made by the caller (see useAnnotations), because a reducer must be pure.
 */
export const initialState = { past: [], present: [], future: [], selectedId: null };

/** Make `present` the new list, remembering the old one and discarding any redo. */
const commit = (state, present, selectedId = state.selectedId) => ({
  past: [...state.past, state.present].slice(-HISTORY_LIMIT),
  present,
  future: [],
  selectedId,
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
      return commit(
        state,
        state.present.map((a) => (a.id === action.id ? { ...a, ...action.patch } : a))
      );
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
      };
    }

    case 'redo': {
      if (!state.future.length) return state;
      return {
        past: [...state.past, state.present].slice(-HISTORY_LIMIT),
        present: state.future[0],
        future: state.future.slice(1),
        selectedId: null,
      };
    }

    case 'select':
      return state.selectedId === action.id ? state : { ...state, selectedId: action.id };

    case 'deselect':
      return state.selectedId == null ? state : { ...state, selectedId: null };

    // A new document: forget everything
    case 'reset':
      return initialState;

    default:
      return state;
  }
};
