import { useReducer, useCallback, useMemo } from 'react';
import { annotationsReducer, initialState } from '../utils/annotationsReducer';

let nextId = 1;

/**
 * Annotations (all pages), the current selection, and undo/redo.
 *
 * All state lives in one reducer (utils/annotationsReducer.js), so every change
 * is recorded in history automatically and every function returned here is stable
 * between renders apart from `addAnnotation`, which follows the current page.
 */
export const useAnnotations = (currentPage) => {
  const [state, dispatch] = useReducer(annotationsReducer, initialState);

  const addAnnotation = useCallback(
    (annotationData) => {
      // The id is made here, not in the reducer, which has to be pure
      const annotation = { id: nextId++, page: currentPage, ...annotationData };
      dispatch({ type: 'add', annotation });
      return annotation.id;
    },
    [currentPage]
  );

  const actions = useMemo(
    () => ({
      // `coalesce`: a key naming a continuous gesture (e.g. dragging one slider), so its
      // many updates become a single undo step
      updateAnnotation: (id, patch, { coalesce } = {}) =>
        dispatch({ type: 'update', id, patch, coalesce, at: Date.now() }),
      // Move by (dx, dy) page units. Not for text edits, which stay anchored to the line they replace.
      moveAnnotation: (id, dx, dy, { coalesce } = {}) =>
        dispatch({ type: 'move', id, dx, dy, coalesce, at: Date.now() }),
      editText: (id, text) => dispatch({ type: 'editText', id, text }),
      deleteAnnotation: (id) => dispatch({ type: 'delete', id }),
      deleteSelected: () => dispatch({ type: 'deleteSelected' }),
      selectAnnotation: (id) => dispatch({ type: 'select', id }),
      deselectAnnotation: () => dispatch({ type: 'deselect' }),
      undo: () => dispatch({ type: 'undo' }),
      redo: () => dispatch({ type: 'redo' }),
      reset: () => dispatch({ type: 'reset' }),
    }),
    []
  );

  const selectedAnnotation = useMemo(
    () => state.present.find((a) => a.id === state.selectedId) ?? null,
    [state.present, state.selectedId]
  );

  return {
    annotations: state.present,
    selectedId: state.selectedId,
    selectedAnnotation,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    addAnnotation,
    ...actions,
  };
};
