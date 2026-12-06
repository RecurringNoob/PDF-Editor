import { describe, it, expect } from 'vitest';
import { buildAnnotation, buildTextAnnotation, buildTextEdit } from '../src/utils/annotations';

const style = { color: '#ff0000', strokeWidth: 3, opacity: 80 };
const p = (x, y) => ({ x, y });

describe('buildAnnotation', () => {
  it('rectangle: normalises a drag in any direction', () => {
    const a = buildAnnotation('rectangle', p(50, 60), p(10, 20), [], style);
    expect(a).toMatchObject({ type: 'rectangle', x: 10, y: 20, width: 40, height: 40 });
  });

  it('carries the style onto the annotation', () => {
    const a = buildAnnotation('rectangle', p(0, 0), p(20, 20), [], style);
    expect(a).toMatchObject({ color: '#ff0000', strokeWidth: 3, opacity: 80 });
  });

  it('treats tiny drags as accidental clicks, but not in previews', () => {
    expect(buildAnnotation('rectangle', p(0, 0), p(1, 1), [], style)).toBeNull();
    expect(buildAnnotation('rectangle', p(0, 0), p(1, 1), [], style, { preview: true })).not.toBeNull();
  });

  it('circle: radius is the drag distance, centred on the start', () => {
    const a = buildAnnotation('circle', p(10, 10), p(13, 14), [], style);
    expect(a).toMatchObject({ type: 'circle', x: 10, y: 10, radius: 5 });
  });

  it('arrow: keeps both ends and a path for hit testing', () => {
    const a = buildAnnotation('arrow', p(0, 0), p(30, 40), [], style);
    expect(a).toMatchObject({ startX: 0, startY: 0, endX: 30, endY: 40 });
    expect(a.path).toEqual([p(0, 0), p(30, 40)]);
  });

  it('highlight: height follows stroke width and is centred on the cursor', () => {
    const a = buildAnnotation('highlight', p(10, 100), p(60, 100), [], style);
    expect(a).toMatchObject({ x: 10, width: 50, height: 12, y: 94 });
  });

  it('highlight: needs some horizontal drag', () => {
    expect(buildAnnotation('highlight', p(10, 10), p(11, 10), [], style)).toBeNull();
  });

  describe('freehand', () => {
    const line = Array.from({ length: 21 }, (_, i) => p(i, 0));

    it('simplifies the stroke when committed', () => {
      const a = buildAnnotation('draw', line[0], p(20, 0), line, style);
      expect(a.path).toEqual([p(0, 0), p(20, 0)]);
    });

    it('keeps every point in the live preview', () => {
      const a = buildAnnotation('draw', line[0], p(20, 0), line, style, { preview: true });
      expect(a.path.length).toBe(line.length + 1);
    });

    it('rejects a stroke that never leaves its starting point', () => {
      expect(buildAnnotation('draw', p(5, 5), p(6, 5), [p(5, 5), p(5.5, 5)], style)).toBeNull();
    });
  });

  it('returns null for tools that do not draw by dragging', () => {
    expect(buildAnnotation('select', p(0, 0), p(50, 50), [], style)).toBeNull();
    expect(buildAnnotation('text', p(0, 0), p(50, 50), [], style)).toBeNull();
  });
});

describe('buildTextAnnotation', () => {
  it('ignores empty and whitespace-only text', () => {
    expect(buildTextAnnotation(1, 2, '', style)).toBeNull();
    expect(buildTextAnnotation(1, 2, '   ', style)).toBeNull();
    expect(buildTextAnnotation(1, 2, undefined, style)).toBeNull();
  });

  it('stores the baseline origin and keeps the text as typed', () => {
    const a = buildTextAnnotation(10, 20, ' hi ', { ...style, fontSize: 18 });
    expect(a).toEqual({
      type: 'text', x: 10, y: 20, text: ' hi ', color: '#ff0000', fontSize: 18, opacity: 80,
    });
  });
});

describe('buildTextEdit', () => {
  const line = {
    id: 'n1-0', source: 'native', text: 'Hello', x0: 10, x1: 60, baseline: 100,
    fontSize: 12, family: 'serif', bold: true, coverTop: 90, coverBottom: 103,
  };
  const sample = { bg: '#ffffff', color: '#111111', flat: true };

  it('remembers the original text and which line it replaces', () => {
    const e = buildTextEdit(line, 'Howdy', sample);
    expect(e).toMatchObject({
      type: 'textedit', source: 'native', lineId: 'n1-0', text: 'Howdy', oldText: 'Hello',
    });
  });

  it('pads the cover rectangle around the line', () => {
    expect(buildTextEdit(line, 'x', sample).cover).toEqual({ x: 8, y: 90, width: 54, height: 13 });
  });

  it('copies font details and sampled colours, defaulting italic to false', () => {
    const e = buildTextEdit(line, 'x', sample);
    expect(e).toMatchObject({
      family: 'serif', bold: true, italic: false, color: '#111111', bg: '#ffffff', flatBackground: true,
      x: 10, baseline: 100, opacity: 100,
    });
  });
});
