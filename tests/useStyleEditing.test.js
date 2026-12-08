// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { useAnnotations } from '../src/hooks/useAnnotations';
import { useStyleEditing } from '../src/hooks/useStyleEditing';
import { DEFAULT_COLORS, STROKE_WIDTH_LIMITS, FONT_SIZE_LIMITS, OPACITY_LIMITS } from '../src/constants';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The two hooks together, wired the way App.jsx wires them
const useBoth = () => {
  const store = useAnnotations(1);
  const style = useStyleEditing(store);
  return { store, style };
};

const mounted = [];
const setup = () => {
  const result = { current: null };
  const Probe = () => {
    result.current = useBoth();
    return null;
  };
  const root = createRoot(document.createElement('div'));
  mounted.push(root);
  act(() => root.render(createElement(Probe)));
  return result;
};
afterEach(() => {
  vi.restoreAllMocks();
  while (mounted.length) act(() => mounted.pop().unmount());
});

const rect = { type: 'rectangle', x: 0, y: 0, width: 10, height: 10, color: '#ff0000', strokeWidth: 8, opacity: 60 };
const text = { type: 'text', x: 0, y: 0, text: 'Hi', color: '#0000ff', fontSize: 30, opacity: 90 };
const addAndSelect = (result, data) => {
  let id;
  act(() => { id = result.current.store.addAnnotation(data); });
  act(() => result.current.store.selectAnnotation(id));
  return id;
};

describe('useStyleEditing with nothing selected', () => {
  it('starts from the default style and shows every control', () => {
    const { current } = setup();
    expect(current.style.currentStyle).toEqual({
      color: DEFAULT_COLORS[1],
      strokeWidth: STROKE_WIDTH_LIMITS.DEFAULT,
      fontSize: FONT_SIZE_LIMITS.DEFAULT,
      opacity: OPACITY_LIMITS.DEFAULT,
    });
    expect(current.style.panel.styleControls).toEqual({ color: true, strokeWidth: true, fontSize: true, opacity: true });
  });

  it('changes the style for NEW annotations, and records no history', () => {
    const result = setup();
    act(() => result.current.style.panel.onColorChange('#123456'));
    act(() => result.current.style.panel.onOpacityChange(40));
    expect(result.current.style.currentStyle).toMatchObject({ color: '#123456', opacity: 40 });
    expect(result.current.style.panel.selectedColor).toBe('#123456');
    expect(result.current.store.canUndo).toBe(false);
  });
});

describe('useStyleEditing with an annotation selected', () => {
  it("shows the annotation's own values and hides controls that don't apply", () => {
    const result = setup();
    addAndSelect(result, rect);
    const { panel } = result.current.style;
    expect(panel).toMatchObject({ selectedColor: '#ff0000', strokeWidth: 8, opacity: 60 });
    expect(panel.styleControls).toEqual({ color: true, strokeWidth: true, fontSize: false, opacity: true });

    act(() => result.current.store.deselectAnnotation());
    expect(result.current.style.panel.styleControls.fontSize).toBe(true);
    expect(result.current.style.panel.strokeWidth).toBe(STROKE_WIDTH_LIMITS.DEFAULT); // back to defaults
  });

  it('shows font size, not stroke width, for text', () => {
    const result = setup();
    addAndSelect(result, text);
    expect(result.current.style.panel.styleControls).toEqual({ color: true, strokeWidth: false, fontSize: true, opacity: true });
    expect(result.current.style.panel.fontSize).toBe(30);
  });

  it('applies a change to the selected annotation, not to the defaults', () => {
    const result = setup();
    const defaultsBefore = { ...result.current.style.currentStyle };
    addAndSelect(result, rect);

    act(() => result.current.style.panel.onColorChange('#00ff00'));
    expect(result.current.store.annotations[0].color).toBe('#00ff00');
    expect(result.current.style.panel.selectedColor).toBe('#00ff00');
    expect(result.current.style.currentStyle).toEqual(defaultsBefore);
  });

  it('is undoable', () => {
    const result = setup();
    addAndSelect(result, rect);
    act(() => result.current.style.panel.onColorChange('#00ff00'));
    act(() => result.current.store.undo());
    expect(result.current.store.annotations[0].color).toBe('#ff0000');
  });

  it('makes a whole slider drag one undo step', () => {
    const result = setup();
    addAndSelect(result, rect);
    const now = vi.spyOn(Date, 'now');
    [50, 40, 30, 20].forEach((value, i) => {
      now.mockReturnValue(1_000 + i * 40);
      act(() => result.current.style.panel.onOpacityChange(value));
    });
    expect(result.current.store.annotations[0].opacity).toBe(20);

    act(() => result.current.store.undo());
    expect(result.current.store.annotations[0].opacity).toBe(60); // straight back to before the drag
  });

  it('does not create a history entry when the value is unchanged', () => {
    const result = setup();
    addAndSelect(result, rect);
    act(() => result.current.style.panel.onOpacityChange(60)); // already 60
    act(() => result.current.store.undo());
    // A single undo went all the way back past the add: no extra step was recorded
    expect(result.current.store.annotations).toEqual([]);
  });

  it('resizes a highlight around its centre when stroke width changes', () => {
    const result = setup();
    addAndSelect(result, { type: 'highlight', x: 0, y: 94, width: 50, height: 12, color: '#ff0', strokeWidth: 3, opacity: 100 });
    act(() => result.current.style.panel.onStrokeWidthChange(5));
    const [band] = result.current.store.annotations;
    expect(band.height).toBe(20);
    expect(band.y + band.height / 2).toBeCloseTo(100);
  });

  it("changing a text edit's size leaves its cover and original text alone", () => {
    const result = setup();
    addAndSelect(result, { type: 'textedit', text: 'Howdy', oldText: 'Hello', fontSize: 12, color: '#000', cover: { x: 1, y: 2, width: 3, height: 4 } });
    act(() => result.current.style.panel.onFontSizeChange(20));
    expect(result.current.store.annotations[0]).toMatchObject({ fontSize: 20, text: 'Howdy', oldText: 'Hello', cover: { x: 1, y: 2, width: 3, height: 4 } });
  });
});
