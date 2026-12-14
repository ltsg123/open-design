import type { CanvasShapeItem } from '../types/design';

export interface LinePoint { x: number; y: number }

export function linePlacement(start: LinePoint, end: LinePoint) {
  const width = Math.max(1, Math.abs(end.x - start.x));
  const height = Math.max(1, Math.abs(end.y - start.y));
  const x = (start.x + end.x - width) / 2;
  const y = (start.y + end.y - height) / 2;
  const points = [start, end].map(p => ({ x: (p.x - x) / width, y: (p.y - y) / height }));
  return { x, y, width, height, points, flipX: false, flipY: false };
}

/** Older shapes were rendered as a diagonal inset four units from the bounding box. */
function localLineEndpoints(shape: CanvasShapeItem) {
  const [first, last] = shape.points ?? [];
  if (first && last) return {
    start: { x: first.x * shape.width, y: first.y * shape.height },
    end: { x: last.x * shape.width, y: last.y * shape.height },
  };
  return { start: { x: 4, y: 4 }, end: { x: shape.width - 4, y: shape.height - 4 } };
}

export function lineEndpoints(shape: CanvasShapeItem) {
  const { start, end } = localLineEndpoints(shape);
  const toWorld = (p: LinePoint) => ({
    x: shape.x + (shape.flipX ? shape.width - p.x : p.x),
    y: shape.y + (shape.flipY ? shape.height - p.y : p.y),
  });
  return { start: toWorld(start), end: toWorld(end) };
}

export function lineCaps(shape: CanvasShapeItem) {
  const defaultEnd = shape.kind !== 'arrow' ? 'none' : shape.points?.length === 2 ? 'filled' : 'open';
  return { startCap: shape.startCap ?? 'none', endCap: shape.endCap ?? defaultEnd };
}

export function lineInkGeometry(shape: CanvasShapeItem) {
  const { start, end } = localLineEndpoints(shape);
  const { startCap, endCap } = lineCaps(shape);
  const dx = end.x - start.x, dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const capCount = Number(startCap !== 'none') + Number(endCap !== 'none');
  const headLength = Math.min(Math.max(6, shape.strokeWidth * 3), length / Math.max(1, capCount));
  const ux = length ? dx / length : 1, uy = length ? dy / length : 0;
  const corners = (tip: LinePoint, direction: number) => {
    const backX = tip.x - ux * direction * headLength;
    const backY = tip.y - uy * direction * headLength;
    const half = headLength * .46;
    return [{ x: backX - uy * half, y: backY + ux * half }, tip, { x: backX + uy * half, y: backY - ux * half }];
  };
  const heads = [
    { style: startCap, points: corners(start, -1) },
    { style: endCap, points: corners(end, 1) },
  ].filter(head => head.style !== 'none' && length > 0 && shape.strokeWidth > 0);
  const vertices = [start, end, ...heads.flatMap(head => head.points)];
  const strokeRadius = Math.max(0, shape.strokeWidth) / 2;
  // Keep the viewport symmetric about the layer for existing flip commands. Include
  // the entire painted stroke and arrowheads when copying a horizontal/vertical line.
  const padX = Math.max(0, ...vertices.map(p => Math.max(-p.x, p.x - shape.width) + strokeRadius));
  const padY = Math.max(0, ...vertices.map(p => Math.max(-p.y, p.y - shape.height) + strokeRadius));
  return { start, end, heads, padX, padY };
}
