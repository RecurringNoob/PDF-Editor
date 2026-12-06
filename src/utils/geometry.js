import {
  HIT_DETECTION_TOLERANCE,
  ARROW_HEAD_LENGTH,
  FONT_FAMILY,
  FONT_FAMILIES,
} from '../constants';

/**
 * All annotation geometry is stored in "page units": CSS pixels at 100% zoom,
 * origin top-left, y pointing down. Zoom and device pixel ratio are applied only
 * when drawing, which keeps annotations stable across zoom levels and lets the
 * PDF exporter place them exactly.
 */

/**
 * Convert a pointer event into page units.
 * @param {{clientX:number, clientY:number}} e
 * @param {HTMLElement} element  the element whose box is the page
 * @param {number} zoom          current zoom factor (1 = 100%)
 */
export const getPagePoint = (e, element, zoom) => {
  const rect = element.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / zoom,
    y: (e.clientY - rect.top) / zoom,
  };
};

export const calculateDistance = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

/** CSS font shorthand for a text-edit annotation / editable line. */
export const fontCss = ({ family = 'sans', bold, italic, fontSize }) =>
  `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${fontSize}px ${FONT_FAMILIES[family]}`;

let measureCtx = null;
/** Width of a text string in page units, measured with the real font. */
export const measureTextWidth = (text, fontSize) => {
  if (!measureCtx) {
    measureCtx = document.createElement('canvas').getContext('2d');
  }
  measureCtx.font = `${fontSize}px ${FONT_FAMILY}`;
  return measureCtx.measureText(text).width;
};

/**
 * Hit test a point (page units) against an annotation.
 * `tolerance` is in page units; callers should pass HIT_DETECTION_TOLERANCE / zoom
 * so that the clickable area is a constant size on screen.
 */
export const isPointInAnnotation = (
  x,
  y,
  annotation,
  tolerance = HIT_DETECTION_TOLERANCE
) => {
  switch (annotation.type) {
    case 'highlight':
      return (
        x >= annotation.x &&
        x <= annotation.x + annotation.width &&
        y >= annotation.y &&
        y <= annotation.y + annotation.height
      );

    case 'rectangle': {
      // Outline shape: hit the border, not the (empty) interior, so shapes
      // underneath a large rectangle stay selectable.
      const t = tolerance + annotation.strokeWidth / 2;
      const { x: rx, y: ry, width, height } = annotation;
      const inOuter =
        x >= rx - t && x <= rx + width + t && y >= ry - t && y <= ry + height + t;
      const inInner =
        x > rx + t && x < rx + width - t && y > ry + t && y < ry + height - t;
      return inOuter && !inInner;
    }

    case 'circle': {
      const dist = calculateDistance(x, y, annotation.x, annotation.y);
      return Math.abs(dist - annotation.radius) <= tolerance + annotation.strokeWidth / 2;
    }

    case 'text': {
      const width = measureTextWidth(annotation.text, annotation.fontSize);
      const pad = tolerance / 2;
      return (
        x >= annotation.x - pad &&
        x <= annotation.x + width + pad &&
        y >= annotation.y - annotation.fontSize - pad &&
        y <= annotation.y + annotation.fontSize * 0.25 + pad
      );
    }

    case 'textedit': {
      // Clickable over the whole replaced line, including any overflow to the right
      measureCtx ??= document.createElement('canvas').getContext('2d');
      measureCtx.font = fontCss(annotation);
      const width = Math.max(annotation.cover.width, measureCtx.measureText(annotation.text).width + 4);
      const pad = tolerance / 2;
      return (
        x >= annotation.cover.x - pad &&
        x <= annotation.cover.x + width + pad &&
        y >= annotation.cover.y - pad &&
        y <= annotation.cover.y + annotation.cover.height + pad
      );
    }

    case 'draw':
    case 'arrow':
      return isPointNearPath(x, y, annotation.path, tolerance + annotation.strokeWidth / 2);

    default:
      return false;
  }
};

const isPointNearPath = (x, y, path, tolerance) => {
  if (!path || path.length < 2) return false;

  // Cheap bounding-box rejection (loop instead of Math.min(...spread) so very
  // long paths can't overflow the call stack).
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of path) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (x < minX - tolerance || x > maxX + tolerance) return false;
  if (y < minY - tolerance || y > maxY + tolerance) return false;

  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (distanceToSegment(x, y, a.x, a.y, b.x, b.y) <= tolerance) return true;
  }
  return false;
};

export const distanceToSegment = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};

/**
 * Ramer-Douglas-Peucker polyline simplification (iterative, so long strokes
 * can't blow the stack). Typically removes 80-95% of freehand points, which
 * shrinks undo snapshots, speeds up redraws and hit tests, and keeps exported
 * PDFs small.
 */
export const simplifyPath = (points, epsilon) => {
  if (points.length <= 2) return points;

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];

  while (stack.length) {
    const [first, last] = stack.pop();
    const a = points[first];
    const b = points[last];
    let maxDist = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(points[i].x, points[i].y, a.x, a.y, b.x, b.y);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > epsilon) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }

  return points.filter((_, i) => keep[i] === 1);
};

/**
 * The two barbs of an arrow head, as points. Shared by the canvas renderer and
 * the PDF exporter so both draw identical arrows.
 */
export const getArrowHead = (from, to, strokeWidth = 1) => {
  const length = Math.max(ARROW_HEAD_LENGTH, strokeWidth * 4);
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const barb = (offset) => ({
    x: to.x - length * Math.cos(angle + offset),
    y: to.y - length * Math.sin(angle + offset),
  });
  return [barb(-Math.PI / 6), barb(Math.PI / 6)];
};

export const drawArrow = (ctx, from, to, strokeWidth) => {
  const [left, right] = getArrowHead(from, to, strokeWidth);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.lineTo(left.x, left.y);
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(right.x, right.y);
  ctx.stroke();
};
