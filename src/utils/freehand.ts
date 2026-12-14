import type { CanvasPage, CanvasShapeItem, DesignProject, DrawStroke } from '../types/design';
import { canvasLayers, patchLayers } from './canvasLayers';
import { getProjectPages } from './pageHelpers';

export type LineStyle = NonNullable<CanvasShapeItem['borderStyle']>;

export function drawingFromStroke(stroke: DrawStroke, borderStyle: LineStyle = 'solid'): CanvasShapeItem {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { x, y } of stroke.points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const width = Math.max(1, maxX - minX), height = Math.max(1, maxY - minY);
  return {
    id: stroke.id, kind: 'drawing', x: minX, y: minY, width, height,
    points: stroke.points.map(({ x, y }) => ({ x: (x - minX) / width, y: (y - minY) / height })),
    fill: 'transparent', stroke: stroke.color, strokeWidth: stroke.strokeWidth ?? 3, borderStyle,
  };
}

export function appendDrawings<T extends Pick<CanvasPage, 'artboards' | 'headings' | 'shapes' | 'stickyNotes'>>(page: T, drawings: CanvasShapeItem[]): T {
  const layers = canvasLayers(page);
  const ordered = patchLayers(page, new Map(layers.map((item, i) => [item.data.id, { stackOrder: i }])));
  return { ...ordered, shapes: [...(ordered.shapes ?? []), ...drawings.map((shape, i) => ({ ...shape, stackOrder: layers.length + i }))] };
}

/** Old boards stored freehand paths as absolute points above all object layers. */
export function migrateFreehand(project: DesignProject): DesignProject {
  if (!project.strokes?.length && !project.pages?.some(page => page.strokes?.length)) return project;
  const pages = getProjectPages(project).map(page => {
    if (!page.strokes?.length) return page;
    const ids = new Set(page.shapes?.map(shape => shape.id));
    const drawings = page.strokes.filter(stroke => stroke.points.length && !ids.has(stroke.id)).map(stroke => drawingFromStroke(stroke));
    return { ...appendDrawings(page, drawings), strokes: [] };
  });
  const active = pages.find(page => page.id === project.activePageId) ?? pages[0];
  return { ...project, pages, activePageId: active.id, artboards: active.artboards, headings: active.headings, stickyNotes: active.stickyNotes, shapes: active.shapes, strokes: [] };
}

export function lineDashes(style: LineStyle | undefined, width: number) {
  if (style === 'dashed') return `${width * 3} ${width * 2}`;
  if (style === 'dotted') return `${width} ${width * 2}`;
}
