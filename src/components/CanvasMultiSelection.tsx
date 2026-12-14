import React, { useLayoutEffect, useRef, useState } from 'react';
import type { ElementRect } from '../types/design';
import type { CopiedObject } from '../utils/canvasClipboard';
import { lineCaps, lineEndpoints } from '../utils/lineGeometry';

export interface SelectionLayout {
  bounds: ElementRect;
  members: Array<{ layer: CopiedObject; rect: ElementRect }>;
}

export function resizeSelection(selection: SelectionLayout, dir: string, dx: number, dy: number) {
  const { left, top, width, height } = selection.bounds;
  const west = dir.includes('w'), north = dir.includes('n');
  const anchorX = west ? left + width : left;
  const anchorY = north ? top + height : top;
  const sx = west || dir.includes('e') ? Math.max(1, width + (west ? -dx : dx)) / Math.max(1, width) : 1;
  const sy = north || dir.includes('s') ? Math.max(1, height + (north ? -dy : dy)) / Math.max(1, height) : 1;
  const point = (p: { x: number; y: number }) => ({
    x: anchorX + (p.x - anchorX) * sx, y: anchorY + (p.y - anchorY) * sy,
  });
  const updates = new Map<string, Record<string, unknown>>();
  for (const { layer, rect } of selection.members) {
    if (layer.data.locked) continue;
    const position = point(layer.data);
    if (layer.kind === 'heading') {
      updates.set(layer.data.id, position);
    } else {
      const change: Record<string, unknown> = { ...position, width: Math.max(1, layer.data.width * sx),
        height: sy === 1 ? layer.data.height : Math.max(1, (layer.data.height ?? rect.height) * sy) };
      if (layer.kind === 'shape' && (layer.data.kind === 'line' || layer.data.kind === 'arrow') && !layer.data.points?.length) {
        // Keep the old layer's box and cap style while scaling its inset endpoints.
        const shape = layer.data;
        const ends = lineEndpoints({ ...shape, flipX: false, flipY: false });
        Object.assign(change, lineCaps(shape), { points: [ends.start, ends.end].map(p => ({
          x: (p.x - shape.x) / Math.max(1, shape.width), y: (p.y - shape.y) / Math.max(1, shape.height),
        })) });
      }
      updates.set(layer.data.id, change);
    }
  }
  return updates;
}

export function CanvasMultiSelection({ layers, zoom, zIndex, onContextMenu, children }: {
  layers: CopiedObject[];
  zoom: number;
  zIndex: number;
  onContextMenu: React.MouseEventHandler<HTMLDivElement>;
  children: (selection: SelectionLayout) => React.ReactNode;
}) {
  const origin = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<SelectionLayout | null>(null);
  useLayoutEffect(() => {
    const anchor = origin.current;
    const world = anchor?.parentElement;
    if (!anchor || !world) return;
    const nodes = layers.flatMap(layer => {
      const node = world.querySelector<HTMLElement>(`[data-canvas-object="${CSS.escape(layer.data.id)}"]`);
      return node ? [{ layer, node }] : [];
    });
    const measure = () => {
      if (nodes.length < 2) { setSelection(null); return; }
      const zero = anchor.getBoundingClientRect();
      const members = nodes.map(({ layer, node }) => {
        const r = node.getBoundingClientRect();
        const rect = { left: (r.left - zero.left) / zoom, top: (r.top - zero.top) / zoom,
          width: r.width / zoom, height: r.height / zoom };
        return { layer, rect };
      });
      const left = Math.min(...members.map(m => m.rect.left));
      const top = Math.min(...members.map(m => m.rect.top));
      const right = Math.max(...members.map(m => m.rect.left + m.rect.width));
      const bottom = Math.max(...members.map(m => m.rect.top + m.rect.height));
      setSelection({ members, bounds: { left, top, width: right - left, height: bottom - top } });
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const { node } of nodes) observer.observe(node);
    return () => observer.disconnect();
  }, [layers, zoom]);
  return <div ref={origin} className="absolute left-0 top-0 pointer-events-none" style={{ zIndex }} onContextMenu={onContextMenu}>
    {selection && <>
      {selection.members.map(({ layer, rect }) => <div key={layer.data.id}
        data-selection-member={layer.data.id} className="absolute" style={{
          ...rect, outline: `${1 / zoom}px solid #90b7ed`,
        }} />)}
      <div data-canvas-multi-selection="" className="absolute" style={{
        ...selection.bounds, outline: `${2 / zoom}px solid #347ed4`,
      }}>
        {children(selection)}
      </div>
    </>}
  </div>;
}
