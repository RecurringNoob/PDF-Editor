// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { useAnnotations } from '../src/hooks/useAnnotations';

// Minimal renderHook (no extra test library): mounts a component that exposes the
// hook's latest return value through `result.current`.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mounted = [];
const renderHook = (hook, initialProps) => {
  const result = { current: null };
  const Probe = ({ props }) => {
    result.current = hook(props);
    return null;
  };
  const root = createRoot(document.createElement('div'));
  mounted.push(root);
  const render = (props) => act(() => root.render(createElement(Probe, { props })));
  render(initialProps);
  return { result, rerender: render };
};

afterEach(() => {
  while (mounted.length) act(() => mounted.pop().unmount());
});

const shape = { type: 'rectangle', x: 0, y: 0, width: 10, height: 10 };

describe('useAnnotations', () => {
  it('stamps new annotations with the current page and a unique id', () => {
    const { result, rerender } = renderHook(useAnnotations, 1);
    let first, second;
    act(() => { first = result.current.addAnnotation(shape); });
    rerender(3); // the user moved to page 3
    act(() => { second = result.current.addAnnotation(shape); });

    expect(second).not.toBe(first);
    expect(result.current.annotations.map((a) => [a.id, a.page])).toEqual([[first, 1], [second, 3]]);
  });

  it('records history without any manual save step', () => {
    const { result } = renderHook(useAnnotations, 1);
    expect(result.current.canUndo).toBe(false);

    act(() => { result.current.addAnnotation(shape); });
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);

    act(() => result.current.undo());
    expect(result.current.annotations).toEqual([]);
    expect(result.current.canRedo).toBe(true);

    act(() => result.current.redo());
    expect(result.current.annotations).toHaveLength(1);
  });

  it('records several changes made before React re-renders (no stale snapshot)', () => {
    const { result } = renderHook(useAnnotations, 1);
    // Two changes inside one batch, so the second cannot see a re-rendered list.
    // A save-state-then-change design that reads `annotations` from the render would
    // snapshot the same stale list twice here and lose a step.
    act(() => {
      result.current.addAnnotation(shape);
      result.current.addAnnotation(shape);
    });
    expect(result.current.annotations).toHaveLength(2);

    act(() => result.current.undo());
    expect(result.current.annotations).toHaveLength(1);
    act(() => result.current.undo());
    expect(result.current.annotations).toHaveLength(0);
  });

  it('selection: delete removes it, undo clears it', () => {
    const { result } = renderHook(useAnnotations, 1);
    let id;
    act(() => { id = result.current.addAnnotation(shape); });
    act(() => result.current.selectAnnotation(id));
    expect(result.current.selectedId).toBe(id);

    act(() => result.current.deleteSelected());
    expect(result.current.annotations).toEqual([]);
    expect(result.current.selectedId).toBeNull();

    act(() => result.current.undo());
    expect(result.current.annotations).toHaveLength(1);
    expect(result.current.selectedId).toBeNull(); // not re-selected by undo
  });

  it('editText: typing the original back removes the edit', () => {
    const { result } = renderHook(useAnnotations, 1);
    let id;
    act(() => { id = result.current.addAnnotation({ type: 'textedit', text: 'Howdy', oldText: 'Hello' }); });
    act(() => result.current.editText(id, 'Hey'));
    expect(result.current.annotations[0].text).toBe('Hey');
    act(() => result.current.editText(id, 'Hello'));
    expect(result.current.annotations).toEqual([]);
  });

  it('reset forgets everything (a new document)', () => {
    const { result } = renderHook(useAnnotations, 1);
    act(() => { result.current.addAnnotation(shape); });
    act(() => result.current.reset());
    expect(result.current.annotations).toEqual([]);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it('keeps every function except addAnnotation stable between renders', () => {
    const { result, rerender } = renderHook(useAnnotations, 1);
    const before = { ...result.current };
    act(() => { result.current.addAnnotation(shape); });
    rerender(2);
    for (const name of ['editText', 'deleteSelected', 'selectAnnotation', 'deselectAnnotation', 'undo', 'redo', 'reset', 'updateAnnotation', 'deleteAnnotation']) {
      expect(result.current[name], name).toBe(before[name]);
    }
    expect(result.current.addAnnotation).not.toBe(before.addAnnotation); // follows the page
  });

  it('updateAnnotation with a coalesce key turns a slider drag into one undo step', () => {
    const { result } = renderHook(useAnnotations, 1);
    let id;
    act(() => { id = result.current.addAnnotation({ ...shape, opacity: 100 }); });

    const now = vi.spyOn(Date, 'now');
    for (const [i, value] of [90, 80, 70, 60].entries()) {
      now.mockReturnValue(5_000 + i * 50);
      act(() => result.current.updateAnnotation(id, { opacity: value }, { coalesce: `style:${id}:opacity` }));
    }
    now.mockRestore();
    expect(result.current.annotations[0].opacity).toBe(60);

    act(() => result.current.undo()); // the whole drag
    expect(result.current.annotations[0].opacity).toBe(100);
    act(() => result.current.undo()); // the add
    expect(result.current.annotations).toEqual([]);
  });

  it('moveAnnotation: several moves before a re-render all take effect', () => {
    const { result } = renderHook(useAnnotations, 1);
    let id;
    act(() => { id = result.current.addAnnotation({ type: 'rectangle', x: 0, y: 0, width: 10, height: 10 }); });
    // e.g. a held arrow key: events can arrive faster than React re-renders
    act(() => {
      result.current.moveAnnotation(id, 1, 0);
      result.current.moveAnnotation(id, 1, 0);
      result.current.moveAnnotation(id, 1, 0);
    });
    expect(result.current.annotations[0].x).toBe(3);
  });

  it('exposes the selected annotation object', () => {
    const { result } = renderHook(useAnnotations, 1);
    expect(result.current.selectedAnnotation).toBeNull();
    let id;
    act(() => { id = result.current.addAnnotation(shape); });
    act(() => result.current.selectAnnotation(id));
    expect(result.current.selectedAnnotation).toBe(result.current.annotations[0]);
    act(() => result.current.deleteSelected());
    expect(result.current.selectedAnnotation).toBeNull();
  });
});
