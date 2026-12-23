import { getHandles } from './annotationResize';
import { FONT_FAMILY, HIGHLIGHT_ALPHA } from '../constants';
import { drawArrow, fontCss } from './geometry';

/**
 * Draw annotations onto a canvas that is already sized for the page.
 * `pixelScale` is canvas pixels per page unit (zoom x device pixel ratio).
 * The canvas is cleared first.
 */
export const renderAnnotations = (canvas, annotations, { pixelScale, selectedId = null }) => {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
  drawAnnotations(ctx, annotations, selectedId);
};

/** Clear a canvas and draw a single in-progress annotation (or nothing). */
export const renderDraft = (canvas, annotation, pixelScale) => {
  renderAnnotations(canvas, annotation ? [annotation] : [], { pixelScale });
};

/**
 * Draw annotations with whatever transform the context currently has.
 * Used directly by the PNG exporter, which sets its own transform.
 */
const drawHandles = (ctx, annotation) => {
  ctx.save();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 1.5;
  for (const { x, y } of getHandles(annotation)) {
    ctx.fillRect(x - 4, y - 4, 8, 8);
    ctx.strokeRect(x - 4, y - 4, 8, 8);
  }
  ctx.restore();
};

export const drawAnnotations = (ctx, annotations, selectedId = null) => {
  for (const annotation of annotations) {
    drawAnnotation(ctx, annotation, annotation.id === selectedId);
    if (annotation.id === selectedId) drawHandles(ctx, annotation);
  }
};

const drawAnnotation = (ctx, annotation, isSelected) => {
  ctx.save();

  ctx.strokeStyle = annotation.color;
  ctx.fillStyle = annotation.color;
  ctx.lineWidth = annotation.strokeWidth;
  ctx.globalAlpha = annotation.opacity / 100;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (isSelected) {
    ctx.shadowColor = '#00bfff';
    ctx.shadowBlur = 10;
  }

  switch (annotation.type) {
    case 'draw':
      drawPath(ctx, annotation.path);
      break;
    case 'rectangle':
      ctx.strokeRect(annotation.x, annotation.y, annotation.width, annotation.height);
      break;
    case 'circle':
      ctx.beginPath();
      ctx.arc(annotation.x, annotation.y, annotation.radius, 0, 2 * Math.PI);
      ctx.stroke();
      break;
    case 'arrow':
      drawArrow(
        ctx,
        { x: annotation.startX, y: annotation.startY },
        { x: annotation.endX, y: annotation.endY },
        annotation.strokeWidth
      );
      break;
    case 'highlight':
      ctx.globalAlpha = HIGHLIGHT_ALPHA * (annotation.opacity / 100);
      ctx.fillRect(annotation.x, annotation.y, annotation.width, annotation.height);
      break;
    case 'textedit': {
      // Preview only: the real export removes the old text from the PDF itself
      ctx.globalAlpha = 1;
      ctx.fillStyle = annotation.bg;
      const { cover } = annotation;
      ctx.fillRect(cover.x, cover.y, cover.width, cover.height);
      ctx.fillStyle = annotation.color;
      ctx.font = fontCss(annotation);
      ctx.fillText(annotation.text, annotation.x, annotation.baseline);
      break;
    }
    case 'text':
      ctx.font = `${annotation.fontSize}px ${FONT_FAMILY}`;
      ctx.fillText(annotation.text, annotation.x, annotation.y);
      if (isSelected) {
        const width = ctx.measureText(annotation.text).width;
        ctx.fillRect(annotation.x, annotation.y + 3, width, 1.5);
      }
      break;
    default:
      break;
  }

  ctx.restore();
};

const drawPath = (ctx, path) => {
  if (!path || path.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length; i++) {
    ctx.lineTo(path[i].x, path[i].y);
  }
  ctx.stroke();
};

/** Outline of the line under the cursor while the Edit Text tool is active. */
export const renderHover = (canvas, line, pixelScale) => {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!line) return;
  ctx.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
  ctx.strokeStyle = '#3b82f6';
  ctx.fillStyle = 'rgba(59,130,246,0.12)';
  ctx.lineWidth = 1;
  const [x, y, w, h] = [line.x0 - 2, line.coverTop, line.x1 - line.x0 + 4, line.coverBottom - line.coverTop];
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
};
