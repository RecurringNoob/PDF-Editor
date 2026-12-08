import { useEffect, useRef } from 'react';
import { isMovable } from '../utils/annotationMove';
import { NUDGE_STEP, NUDGE_STEP_LARGE } from '../constants';

const ARROW_KEYS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const isTypingTarget = (el) =>
  el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

/**
 * Global keyboard shortcuts:
 *   Delete / Backspace   delete the selected annotation
 *   Ctrl/Cmd+Z           undo
 *   Ctrl/Cmd+Y, Ctrl/Cmd+Shift+Z   redo
 *   Arrow keys           nudge the selected annotation 1 unit (Shift: 10)
 *
 * Keys typed into a text field are left alone. The listener is registered once and reads
 * the latest values through a ref, so it can never act on stale state.
 */
export const useKeyboardShortcuts = ({
  selectedId, selectedAnnotation, moveAnnotation, deleteSelected, undo, redo,
}) => {
  const latest = useRef({});
  useEffect(() => {
    latest.current = { selectedId, selectedAnnotation, moveAnnotation, deleteSelected, undo, redo };
  });

  useEffect(() => {
    const onKeyDown = (e) => {
      if (isTypingTarget(e.target)) return;
      const { selectedId: sel, selectedAnnotation: selected, moveAnnotation: move, deleteSelected: del, undo: undoFn, redo: redoFn } =
        latest.current;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if ((e.key === 'Delete' || e.key === 'Backspace') && sel != null) {
        e.preventDefault();
        del();
      } else if (ARROW_KEYS[e.key] && !mod && sel != null && isMovable(selected)) {
        // Holding the key is one undo step: every nudge shares a coalesce key
        e.preventDefault();
        const step = e.shiftKey ? NUDGE_STEP_LARGE : NUDGE_STEP;
        const [ux, uy] = ARROW_KEYS[e.key];
        move(sel, ux * step, uy * step, { coalesce: `nudge:${sel}` });
      } else if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoFn();
      } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        redoFn();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
};
