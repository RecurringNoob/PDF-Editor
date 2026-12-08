/**
 * Moving annotations. Pure: given an annotation and a shift in page units, say what
 * changes. The reducer applies it ('move' action) and the canvas uses it to preview a drag.
 */

const MOVABLE = new Set(['rectangle', 'circle', 'highlight', 'text', 'draw', 'arrow']);

/**
 * Text edits are NOT movable: each is anchored to the line of the original text it
 * replaces (the exporter removes or covers exactly that spot), so moving one would
 * leave the original text behind. They can still be edited, restyled and deleted.
 */
export const isMovable = (annotation) => !!annotation && MOVABLE.has(annotation.type);

const shiftPoints = (points, dx, dy) => points.map((p) => ({ x: p.x + dx, y: p.y + dy }));

/** The fields that change when `annotation` moves by (dx, dy), or null if nothing should. */
export const translatePatch = (annotation, dx, dy) => {
  if (!isMovable(annotation) || (!dx && !dy)) return null;

  switch (annotation.type) {
    case 'rectangle':
    case 'circle':
    case 'highlight':
    case 'text':
      return { x: annotation.x + dx, y: annotation.y + dy };

    case 'draw':
      return { path: shiftPoints(annotation.path, dx, dy) };

    case 'arrow':
      return {
        startX: annotation.startX + dx,
        startY: annotation.startY + dy,
        endX: annotation.endX + dx,
        endY: annotation.endY + dy,
        path: shiftPoints(annotation.path, dx, dy), // used for hit testing
      };

    default:
      return null;
  }
};

/** The annotation as it would look after moving (a new object; the original is untouched). */
export const translateAnnotation = (annotation, dx, dy) => {
  const patch = translatePatch(annotation, dx, dy);
  return patch ? { ...annotation, ...patch } : annotation;
};
