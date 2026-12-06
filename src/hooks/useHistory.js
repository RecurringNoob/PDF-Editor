import { useState, useCallback } from 'react';
import { HISTORY_LIMIT } from '../constants';

/**
 * Undo/redo over immutable state snapshots.
 *
 * Usage:
 *   saveState(current)      before making a change
 *   undo(current) -> prev   returns the state to restore (or null)
 *   redo(current) -> next   returns the state to restore (or null)
 *
 * `undo` and `redo` both take the *current* state so it can be pushed onto the
 * opposite stack. Callers must not call saveState() when applying a redo: that
 * would clear the redo stack.
 */
export const useHistory = (maxHistorySize = HISTORY_LIMIT) => {
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);

  const saveState = useCallback(
    (state) => {
      setUndoStack((prev) => [...prev, state].slice(-maxHistorySize));
      setRedoStack([]);
    },
    [maxHistorySize]
  );

  const undo = useCallback(
    (currentState) => {
      if (undoStack.length === 0) return null;
      const previous = undoStack[undoStack.length - 1];
      setUndoStack((prev) => prev.slice(0, -1));
      setRedoStack((prev) => [currentState, ...prev]);
      return previous;
    },
    [undoStack]
  );

  const redo = useCallback(
    (currentState) => {
      if (redoStack.length === 0) return null;
      const next = redoStack[0];
      setRedoStack((prev) => prev.slice(1));
      setUndoStack((prev) => [...prev, currentState].slice(-maxHistorySize));
      return next;
    },
    [redoStack, maxHistorySize]
  );

  const clearHistory = useCallback(() => {
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    saveState,
    undo,
    redo,
    clearHistory,
  };
};
