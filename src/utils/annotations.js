import {
  HIGHLIGHT_HEIGHT_MULTIPLIER,
  MIN_SHAPE_SIZE,
  FREEHAND,
} from '../constants';
import { calculateDistance, simplifyPath } from './geometry';

/**
 * Build an annotation object (without id/page) from a finished or in-progress
 * drag. One function drives both the live preview and the committed shape, so
 * what you see while dragging is exactly what you get.
 *
 * Returns null when the gesture is too small to be intentional.
 *
 * @param {string} tool
 * @param {{x:number,y:number}} start  point where the drag began (page units)
 * @param {{x:number,y:number}} end    current / final point
 * @param {Array<{x:number,y:number}>} path  recorded freehand points
 * @param {{color:string,strokeWidth:number,opacity:number}} style
 * @param {{preview?:boolean}} [options]
 */
export const buildAnnotation = (tool, start, end, path, style, { preview = false } = {}) => {
  const base = {
    type: tool,
    color: style.color,
    strokeWidth: style.strokeWidth,
    opacity: style.opacity,
  };

  const dragLength = calculateDistance(start.x, start.y, end.x, end.y);
  const tooSmall = !preview && dragLength < MIN_SHAPE_SIZE;

  switch (tool) {
    case 'draw': {
      const raw = [...path, end];
      if (!preview) {
        let extent = 0;
        for (const p of raw) {
          extent = Math.max(extent, calculateDistance(start.x, start.y, p.x, p.y));
        }
        if (extent < MIN_SHAPE_SIZE) return null;
      }
      return {
        ...base,
        path: preview ? raw : simplifyPath(raw, FREEHAND.SIMPLIFY_EPSILON),
      };
    }

    case 'rectangle':
      if (tooSmall) return null;
      return {
        ...base,
        x: Math.min(start.x, end.x),
        y: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x),
        height: Math.abs(end.y - start.y),
      };

    case 'circle':
      if (tooSmall) return null;
      return { ...base, x: start.x, y: start.y, radius: dragLength };

    case 'arrow':
      if (tooSmall) return null;
      return {
        ...base,
        startX: start.x,
        startY: start.y,
        endX: end.x,
        endY: end.y,
        path: [start, end], // used for hit testing
      };

    case 'highlight': {
      if (!preview && Math.abs(end.x - start.x) < MIN_SHAPE_SIZE) return null;
      const height = style.strokeWidth * HIGHLIGHT_HEIGHT_MULTIPLIER;
      return {
        ...base,
        x: Math.min(start.x, end.x),
        y: start.y - height / 2, // centred on the cursor, like a real highlighter
        width: Math.abs(end.x - start.x),
        height,
      };
    }

    default:
      return null;
  }
};

/**
 * Text annotations store the *baseline* origin so the canvas renderer and the
 * PDF exporter place the text identically.
 */
export const buildTextAnnotation = (x, y, text, style) => {
  if (!text || !text.trim()) return null;
  return {
    type: 'text',
    x,
    y,
    text,
    color: style.color,
    fontSize: style.fontSize,
    opacity: style.opacity,
  };
};

/**
 * A text edit replaces one line of existing text. It is stored like any other
 * annotation (so undo/redo, selection and delete all work, and deleting an edit
 * simply restores the original), but is applied to the PDF content on export.
 *
 * @param {object} line      an editable line (see textLines.js)
 * @param {string} newText
 * @param {{bg:string,color:string,flat:boolean}} sample  from sampleRegion()
 */
export const buildTextEdit = (line, newText, sample) => ({
  type: 'textedit',
  source: line.source, // 'native' | 'ocr'
  lineId: line.id,
  text: newText,
  oldText: line.text,
  x: line.x0,
  baseline: line.baseline,
  x0: line.x0,
  x1: line.x1,
  fontSize: line.fontSize,
  family: line.family,
  bold: !!line.bold,
  italic: !!line.italic,
  cover: {
    x: line.x0 - 2,
    y: line.coverTop,
    width: line.x1 - line.x0 + 4,
    height: line.coverBottom - line.coverTop,
  },
  color: sample.color,
  bg: sample.bg,
  flatBackground: sample.flat,
  opacity: 100,
  strokeWidth: 1,
});
