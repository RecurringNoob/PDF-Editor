/** Resizing annotations. Pure: handle positions, and what changes when one is dragged. */
const MIN = 2;

export const getHandles = (a) => {
  switch (a?.type) {
    case 'rectangle':
    case 'highlight':
      return [
        { id: 'nw', x: a.x, y: a.y },
        { id: 'ne', x: a.x + a.width, y: a.y },
        { id: 'sw', x: a.x, y: a.y + a.height },
        { id: 'se', x: a.x + a.width, y: a.y + a.height },
      ];
    case 'circle':
      return [{ id: 'radius', x: a.x + a.radius, y: a.y }];
    case 'arrow':
      return [{ id: 'start', x: a.startX, y: a.startY }, { id: 'end', x: a.endX, y: a.endY }];
    default:
      return [];
  }
};

export const findHandle = (a, x, y, tolerance) =>
  getHandles(a).find((h) => Math.hypot(h.x - x, h.y - y) <= tolerance) ?? null;

/** Patch for dragging handle `id` by (dx, dy), or null if nothing should change. */
export const resizePatch = (a, id, dx, dy) => {
  const handle = getHandles(a).find((h) => h.id === id);
  if (!handle || (!dx && !dy)) return null;
  const x = handle.x + dx;
  const y = handle.y + dy;

  if (a.type === 'circle') return { radius: Math.max(MIN, Math.hypot(x - a.x, y - a.y)) };

  if (a.type === 'arrow') {
    const start = id === 'start' ? { x, y } : { x: a.startX, y: a.startY };
    const end = id === 'end' ? { x, y } : { x: a.endX, y: a.endY };
    if (Math.hypot(end.x - start.x, end.y - start.y) < MIN) return null;
    return { startX: start.x, startY: start.y, endX: end.x, endY: end.y, path: [start, end] };
  }

  // The opposite corner stays put; dragging past it flips the box
  const fixedX = id.includes('w') ? a.x + a.width : a.x;
  const fixedY = id.includes('n') ? a.y + a.height : a.y;
  return {
    x: Math.min(x, fixedX),
    y: Math.min(y, fixedY),
    width: Math.max(MIN, Math.abs(x - fixedX)),
    height: Math.max(MIN, Math.abs(y - fixedY)),
  };
};
