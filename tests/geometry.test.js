import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  calculateDistance,
  distanceToSegment,
  simplifyPath,
  getPagePoint,
  getArrowHead,
  isPointInAnnotation,
} from '../src/utils/geometry';

describe('calculateDistance / distanceToSegment', () => {
  it('measures straight-line distance', () => {
    expect(calculateDistance(0, 0, 3, 4)).toBe(5);
  });

  it('is zero for a point on the segment', () => {
    expect(distanceToSegment(5, 0, 0, 0, 10, 0)).toBe(0);
  });

  it('measures to the perpendicular foot inside the segment', () => {
    expect(distanceToSegment(5, 5, 0, 0, 10, 0)).toBe(5);
  });

  it('clamps to the nearest endpoint beyond the segment', () => {
    expect(distanceToSegment(15, 0, 0, 0, 10, 0)).toBe(5);
    expect(distanceToSegment(-3, 4, 0, 0, 10, 0)).toBe(5);
  });

  it('copes with a zero-length segment', () => {
    expect(distanceToSegment(3, 4, 0, 0, 0, 0)).toBe(5);
  });
});

describe('simplifyPath', () => {
  const pts = (...xy) => xy.map(([x, y]) => ({ x, y }));

  it('returns paths of two or fewer points unchanged', () => {
    const path = pts([0, 0], [5, 5]);
    expect(simplifyPath(path, 1)).toBe(path);
  });

  it('collapses collinear points to the two endpoints', () => {
    const out = simplifyPath(pts([0, 0], [1, 0], [2, 0], [3, 0], [4, 0]), 0.5);
    expect(out).toEqual(pts([0, 0], [4, 0]));
  });

  it('keeps corners', () => {
    const out = simplifyPath(pts([0, 0], [5, 0], [10, 0], [10, 5], [10, 10]), 0.5);
    expect(out).toEqual(pts([0, 0], [10, 0], [10, 10]));
  });

  it('drops wobble smaller than epsilon', () => {
    expect(simplifyPath(pts([0, 0], [5, 0.2], [10, 0]), 0.5)).toHaveLength(2);
  });

  it('survives very long strokes without overflowing the stack', () => {
    const path = Array.from({ length: 50_000 }, (_, i) => ({ x: i, y: Math.sin(i / 50) * 20 }));
    const out = simplifyPath(path, 0.6);
    expect(out.length).toBeLessThan(path.length);
    expect(out[0]).toBe(path[0]);
    expect(out[out.length - 1]).toBe(path[path.length - 1]);
  });
});

describe('getPagePoint', () => {
  const element = { getBoundingClientRect: () => ({ left: 100, top: 50 }) };

  it('converts client coordinates to page units at 100% zoom', () => {
    expect(getPagePoint({ clientX: 300, clientY: 250 }, element, 1)).toEqual({ x: 200, y: 200 });
  });

  it('divides by the zoom factor so annotations are zoom-independent', () => {
    expect(getPagePoint({ clientX: 300, clientY: 250 }, element, 2)).toEqual({ x: 100, y: 100 });
  });
});

describe('getArrowHead', () => {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  it('places two barbs symmetrically behind the tip', () => {
    const tip = { x: 100, y: 0 };
    const [left, right] = getArrowHead({ x: 0, y: 0 }, tip, 1);
    expect(dist(left, tip)).toBeCloseTo(15);
    expect(dist(right, tip)).toBeCloseTo(15);
    expect(left.x).toBeCloseTo(right.x);
    expect(left.y).toBeCloseTo(-right.y);
    expect(left.x).toBeLessThan(tip.x);
  });

  it('grows the head for thick strokes', () => {
    const tip = { x: 100, y: 0 };
    const [left] = getArrowHead({ x: 0, y: 0 }, tip, 10);
    expect(dist(left, tip)).toBeCloseTo(40);
  });
});

describe('isPointInAnnotation', () => {
  const hit = (x, y, ann, tol = 4) => isPointInAnnotation(x, y, ann, tol);

  it('rectangle: hits the border, not the empty interior', () => {
    const rect = { type: 'rectangle', x: 10, y: 10, width: 100, height: 50, strokeWidth: 2 };
    expect(hit(10, 30, rect)).toBe(true);   // on the left edge
    expect(hit(6, 30, rect)).toBe(true);    // just outside, within tolerance
    expect(hit(60, 35, rect)).toBe(false);  // interior
    expect(hit(3, 30, rect)).toBe(false);   // too far outside
  });

  it('circle: hits the ring, not the centre', () => {
    const circle = { type: 'circle', x: 100, y: 100, radius: 50, strokeWidth: 2 };
    expect(hit(150, 100, circle)).toBe(true);
    expect(hit(154, 100, circle)).toBe(true);
    expect(hit(100, 100, circle)).toBe(false);
    expect(hit(157, 100, circle)).toBe(false);
  });

  it('highlight: hits anywhere inside the filled box', () => {
    const box = { type: 'highlight', x: 0, y: 0, width: 50, height: 10 };
    expect(hit(25, 5, box)).toBe(true);
    expect(hit(25, 20, box)).toBe(false);
  });

  it('draw and arrow: hit near the path only', () => {
    const path = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    for (const type of ['draw', 'arrow']) {
      const ann = { type, path, strokeWidth: 2 };
      expect(hit(50, 3, ann)).toBe(true);
      expect(hit(50, 10, ann)).toBe(false);
      expect(hit(200, 0, ann)).toBe(false);
    }
  });

  it('ignores degenerate paths and unknown types', () => {
    expect(hit(0, 0, { type: 'draw', path: [{ x: 0, y: 0 }], strokeWidth: 1 })).toBe(false);
    expect(hit(0, 0, { type: 'mystery' })).toBe(false);
  });

  it('scales the tolerance the caller passes in', () => {
    const line = { type: 'draw', path: [{ x: 0, y: 0 }, { x: 100, y: 0 }], strokeWidth: 0 };
    expect(isPointInAnnotation(50, 8, line, 4)).toBe(false);
    expect(isPointInAnnotation(50, 8, line, 10)).toBe(true);
  });

  describe('text annotations (measured with a stubbed canvas)', () => {
    afterEach(() => vi.unstubAllGlobals());

    const stubCanvas = () =>
      vi.stubGlobal('document', {
        createElement: () => ({
          getContext: () => ({ font: '', measureText: (text) => ({ width: text.length * 6 }) }),
        }),
      });

    it('text: uses the measured width, with the baseline at y', () => {
      stubCanvas();
      const ann = { type: 'text', x: 10, y: 100, text: 'Hello', fontSize: 16 }; // width 30
      expect(hit(25, 95, ann)).toBe(true);
      expect(hit(60, 95, ann)).toBe(false);   // right of the text
      expect(hit(25, 60, ann)).toBe(false);   // well above the line
    });

    it('textedit: stays clickable over its whole cover, and over overflow', () => {
      stubCanvas();
      const ann = {
        type: 'textedit', text: 'much longer replacement text', fontSize: 12,
        cover: { x: 10, y: 80, width: 40, height: 14 },
      };
      expect(hit(30, 87, ann)).toBe(true);
      expect(hit(120, 87, ann)).toBe(true);   // inside the overflowing replacement
      expect(hit(300, 87, ann)).toBe(false);
    });
  });
});
