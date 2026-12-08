// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { useKeyboardShortcuts } from '../src/hooks/useKeyboardShortcuts';
import { NUDGE_STEP, NUDGE_STEP_LARGE } from '../src/constants';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mounted = [];
const setup = (overrides = {}) => {
  const handlers = {
    selectedId: 7,
    selectedAnnotation: { id: 7, type: 'rectangle' },
    moveAnnotation: vi.fn(),
    deleteSelected: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    ...overrides,
  };
  const Probe = ({ props }) => {
    useKeyboardShortcuts(props);
    return null;
  };
  const root = createRoot(document.createElement('div'));
  mounted.push(root);
  const render = (props) => act(() => root.render(createElement(Probe, { props })));
  render(handlers);
  return { handlers, rerender: (next) => render({ ...handlers, ...next }) };
};
afterEach(() => {
  while (mounted.length) act(() => mounted.pop().unmount());
});

/** Press a key on `target` (default: the page body); returns the event so tests can check preventDefault */
const press = (key, init = {}, target = document.body) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  act(() => { target.dispatchEvent(event); });
  return event;
};

describe('arrow-key nudging', () => {
  it.each([
    ['ArrowLeft', [-NUDGE_STEP, 0]],
    ['ArrowRight', [NUDGE_STEP, 0]],
    ['ArrowUp', [0, -NUDGE_STEP]],
    ['ArrowDown', [0, NUDGE_STEP]],
  ])('%s nudges the selection by one unit', (key, [dx, dy]) => {
    const { handlers } = setup();
    const event = press(key);
    expect(handlers.moveAnnotation).toHaveBeenCalledWith(7, dx, dy, { coalesce: 'nudge:7' });
    expect(event.defaultPrevented).toBe(true); // the page must not scroll
  });

  it('Shift makes the nudge larger', () => {
    const { handlers } = setup();
    press('ArrowRight', { shiftKey: true });
    expect(handlers.moveAnnotation).toHaveBeenCalledWith(7, NUDGE_STEP_LARGE, 0, { coalesce: 'nudge:7' });
  });

  it('does nothing, and does not block scrolling, with no selection', () => {
    const { handlers } = setup({ selectedId: null, selectedAnnotation: null });
    const event = press('ArrowDown');
    expect(handlers.moveAnnotation).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('does nothing for a selection that cannot move (a text edit)', () => {
    const { handlers } = setup({ selectedAnnotation: { id: 7, type: 'textedit' } });
    const event = press('ArrowDown');
    expect(handlers.moveAnnotation).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('leaves Ctrl/Cmd+arrow alone', () => {
    const { handlers } = setup();
    press('ArrowLeft', { ctrlKey: true });
    press('ArrowLeft', { metaKey: true });
    expect(handlers.moveAnnotation).not.toHaveBeenCalled();
  });

  it('acts on the latest selection without re-registering the listener', () => {
    const { handlers, rerender } = setup();
    rerender({ selectedId: 9, selectedAnnotation: { id: 9, type: 'circle' } });
    press('ArrowUp');
    expect(handlers.moveAnnotation).toHaveBeenCalledWith(9, 0, -NUDGE_STEP, { coalesce: 'nudge:9' });
  });
});

describe('typing in a field', () => {
  it.each(['input', 'textarea'])('ignores shortcuts typed into a <%s>', (tag) => {
    const { handlers } = setup();
    const field = document.body.appendChild(document.createElement(tag));
    press('ArrowLeft', {}, field);
    press('Delete', {}, field);
    press('z', { ctrlKey: true }, field);
    expect(handlers.moveAnnotation).not.toHaveBeenCalled();
    expect(handlers.deleteSelected).not.toHaveBeenCalled();
    expect(handlers.undo).not.toHaveBeenCalled();
    field.remove();
  });
});

describe('delete, undo and redo', () => {
  it('Delete and Backspace remove the selection', () => {
    const { handlers } = setup();
    press('Delete');
    press('Backspace');
    expect(handlers.deleteSelected).toHaveBeenCalledTimes(2);
  });

  it('Delete does nothing with no selection', () => {
    const { handlers } = setup({ selectedId: null, selectedAnnotation: null });
    const event = press('Delete');
    expect(handlers.deleteSelected).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('Ctrl+Z / Cmd+Z undo', () => {
    const { handlers } = setup();
    press('z', { ctrlKey: true });
    press('Z', { metaKey: true });
    expect(handlers.undo).toHaveBeenCalledTimes(2);
    expect(handlers.redo).not.toHaveBeenCalled();
  });

  it('Ctrl+Y and Ctrl+Shift+Z redo', () => {
    const { handlers } = setup();
    press('y', { ctrlKey: true });
    press('z', { ctrlKey: true, shiftKey: true });
    expect(handlers.redo).toHaveBeenCalledTimes(2);
    expect(handlers.undo).not.toHaveBeenCalled();
  });

  it('removes its listener when unmounted', () => {
    const { handlers } = setup();
    act(() => mounted.pop().unmount());
    press('z', { ctrlKey: true });
    expect(handlers.undo).not.toHaveBeenCalled();
  });
});
