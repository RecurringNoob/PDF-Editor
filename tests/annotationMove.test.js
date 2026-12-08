import { describe, it, expect } from 'vitest';
import { isMovable, translatePatch, translateAnnotation } from '../src/utils/annotationMove';
import { isPointInAnnotation } from '../src/utils/geometry';

const samples = {
  rectangle: { type: 'rectangle', x: 10, y: 20, width: 100, height: 50, strokeWidth: 2 },
  circle: { type: 'circle', x: 100, y: 100, radius: 30, strokeWidth: 2 },
  highlight: { type: 'highlight', x: 5, y: 6, width: 80, height: 12 },
  text: { type: 'text', x: 40, y: 60, text: 'Hi', fontSize: 14 },
  draw: { type: 'draw', strokeWidth: 2, path: [{ x: 0, y: 0 }, { x: 10, y: 5 }, { x: 20, y: 0 }] },
  arrow: {
    type: 'arrow', strokeWidth: 2, startX: 0, startY: 0, endX: 50, endY: 50,
    path: [{ x: 0, y: 0 }, { x: 50, y: 50 }],
  },
};

describe('isMovable', () => {
  it('allows every drawn annotation', () => {
    for (const a of Object.values(samples)) expect(isMovable(a), a.type).toBe(true);
  });

  it('does not allow text edits, which are anchored to the line they replace', () => {
    expect(isMovable({ type: 'textedit' })).toBe(false);
  });

  it('copes with nothing and with unknown types', () => {
    expect(isMovable(null)).toBe(false);
    expect(isMovable(undefined)).toBe(false);
    expect(isMovable({ type: 'mystery' })).toBe(false);
  });
});

describe('translatePatch', () => {
  it('shifts x/y for rectangles, circles, highlights and text', () => {
    for (const type of ['rectangle', 'circle', 'highlight', 'text']) {
      const a = samples[type];
      expect(translatePatch(a, 5, -3), type).toEqual({ x: a.x + 5, y: a.y - 3 });
    }
  });

  it('shifts every point of a freehand stroke', () => {
    expect(translatePatch(samples.draw, 2, 3)).toEqual({
      path: [{ x: 2, y: 3 }, { x: 12, y: 8 }, { x: 22, y: 3 }],
    });
  });

  it('shifts both ends of an arrow AND its hit-test path', () => {
    expect(translatePatch(samples.arrow, 10, 20)).toEqual({
      startX: 10, startY: 20, endX: 60, endY: 70,
      path: [{ x: 10, y: 20 }, { x: 60, y: 70 }],
    });
  });

  it('returns null when there is nothing to do', () => {
    expect(translatePatch(samples.rectangle, 0, 0)).toBeNull();
    expect(translatePatch({ type: 'textedit' }, 5, 5)).toBeNull();
    expect(translatePatch({ type: 'mystery' }, 5, 5)).toBeNull();
    expect(translatePatch(null, 5, 5)).toBeNull();
  });

  it('can move on one axis only', () => {
    expect(translatePatch(samples.rectangle, 4, 0)).toEqual({ x: 14, y: 20 });
    expect(translatePatch(samples.rectangle, 0, -4)).toEqual({ x: 10, y: 16 });
  });
});

describe('translateAnnotation', () => {
  it('returns a moved copy and leaves the original alone', () => {
    const original = samples.draw;
    const moved = translateAnnotation(original, 10, 10);
    expect(moved.path[0]).toEqual({ x: 10, y: 10 });
    expect(original.path[0]).toEqual({ x: 0, y: 0 });
    expect(moved.strokeWidth).toBe(original.strokeWidth);
  });

  it('returns the same object when it cannot move', () => {
    const edit = { type: 'textedit', x: 1 };
    expect(translateAnnotation(edit, 5, 5)).toBe(edit);
  });
});

describe('a moved annotation is hit where it now is, not where it was', () => {
  // The selection hit test reads the same fields the move changes
  it.each([
    ['rectangle', (a) => [a.x, a.y + 25]],      // on its left edge
    ['circle', (a) => [a.x + a.radius, a.y]],   // on its ring
    ['highlight', (a) => [a.x + 10, a.y + 5]],  // inside the band
    ['draw', (a) => [a.path[1].x, a.path[1].y]],
    ['arrow', (a) => [a.startX + 25, a.startY + 25]],
  ])('%s', (type, pointOn) => {
    const before = samples[type];
    const after = translateAnnotation(before, 200, 300);

    const [x, y] = pointOn(before);
    expect(isPointInAnnotation(x, y, before, 4)).toBe(true);
    expect(isPointInAnnotation(x, y, after, 4)).toBe(false); // old spot is empty now

    const [nx, ny] = pointOn(after);
    expect(isPointInAnnotation(nx, ny, after, 4)).toBe(true);
  });
});
