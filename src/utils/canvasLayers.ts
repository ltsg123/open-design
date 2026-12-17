import type { CanvasPage } from '../types/design';
import type { CopiedObject } from './canvasClipboard';
import { lineCaps } from './lineGeometry';

type LayerPage = Pick<CanvasPage, 'artboards' | 'headings' | 'shapes' | 'stickyNotes'>;

export function foldedLayers(page: Pick<CanvasPage, 'headings'>) {
  return new Set(page.headings.flatMap(h => h.collapsed ? h.sectionMembers ?? [] : []));
}

export function canvasLayers(page: LayerPage): CopiedObject[] {
  const layers: CopiedObject[] = [
    ...page.artboards.filter(item => !item.hidden).map(data => ({ kind: 'artboard' as const, data })),
    ...page.headings.map(data => ({ kind: 'heading' as const, data })),
    ...(page.shapes ?? []).map(data => ({ kind: 'shape' as const, data })),
    ...page.stickyNotes.map(data => ({ kind: 'sticky' as const, data })),
  ];
  const folded = foldedLayers(page);
  return layers.filter(item => !folded.has(item.data.id))
    .sort((a, b) => (a.data.stackOrder ?? Infinity) - (b.data.stackOrder ?? Infinity) || 0);
}

export function patchLayers<T extends LayerPage>(page: T, changes: Map<string, Record<string, unknown>>): T {
  const patch = <T extends { id: string }>(list: T[]) => list.map(item => {
    const change = changes.get(item.id);
    return change ? { ...item, ...change } : item;
  });
  return { ...page, artboards: patch(page.artboards), stickyNotes: patch(page.stickyNotes),
    headings: patch(page.headings), shapes: patch(page.shapes ?? []) };
}

export function groupMembers(layers: CopiedObject[], id: string): string[] {
  const group = layers.find(layer => layer.data.id === id)?.data.groupPath?.at(-1);
  return group ? layers.filter(layer => layer.data.groupPath?.at(-1) === group).map(layer => layer.data.id) : [id];
}

export function reorderLayers(layers: CopiedObject[], selected: Set<string>, front: boolean) {
  const rest = layers.filter(layer => !selected.has(layer.data.id));
  const picked = layers.filter(layer => selected.has(layer.data.id));
  return front ? [...rest, ...picked] : [...picked, ...rest];
}

const propertyKeys = {
  artboard: ['opacity', 'borderRadius', 'borderColor', 'borderWidth', 'borderStyle', 'shadow'],
  heading: ['size', 'customSize', 'color', 'bold', 'italic', 'align'],
  sticky: ['color', 'textColor', 'listStyle', 'fontSize', 'customSize', 'bold', 'italic', 'align'],
  shape: ['fill', 'stroke', 'strokeWidth', 'borderStyle', 'radius', 'opacity'],
} as const;
export function layerProperties(item: CopiedObject) {
  const styles = Object.fromEntries(propertyKeys[item.kind].map(key => [key, Reflect.get(item.data, key)]));
  if (item.kind === 'shape' && (item.data.kind === 'line' || item.data.kind === 'arrow')) Object.assign(styles, lineCaps(item.data));
  return styles;
}
