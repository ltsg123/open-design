import type { CanvasClip } from './canvasClipboard';
import { canvasTextSize, stickyTextSize } from './canvasText';

/** The object representation used alongside HTML and SVG by Claude Design. */
export function claudeClipboardPayload(clip: CanvasClip): string | null {
  if (clip.kind !== 'objects' || !clip.items.length) return null;
  const x = Math.min(...clip.items.map(item => item.data.x));
  const y = Math.min(...clip.items.map(item => item.data.y));
  const artboards = [];
  const annotations = [];
  for (const item of clip.items) {
    const { id } = item.data;
    const offset = { dx: item.data.x - x, dy: item.data.y - y };
    const spec = { id, x: item.data.x, y: item.data.y };
    if (item.kind === 'artboard') {
      const board = item.data;
      const stem = board.fileName.split(/[\\/]/).pop()?.replace(/\.html?$/i, '') || 'artboard';
      artboards.push({ ...offset, src: board.html, stem, w: board.width, h: board.height,
        title: board.title, expand: board.kind === 'page' ? 'fill' : undefined, is_interactive: true });
    } else if (item.kind === 'heading') {
      const h = item.data;
      annotations.push({ ...offset, spec: { ...spec, kind: 'title1', text: h.text, w: 240, size: canvasTextSize(h),
        color: h.color, bold: h.bold ?? h.kind !== 'text', italic: h.italic, align: h.align } });
    } else if (item.kind === 'sticky') {
      const n = item.data;
      const lines = n.title ? [n.title, ...n.bullets] : n.bullets;
      annotations.push({ ...offset, spec: { ...spec, w: n.width, text: lines.join('\n'), fill: n.color,
        size: stickyTextSize(n), color: n.textColor, bold: n.bold, italic: n.italic, align: n.align } });
    } else if (item.data.kind === 'rectangle') {
      const r = item.data;
      annotations.push({ ...offset, spec: { ...spec, kind: 'rect', w: r.width, h: r.height, fill: r.fill, stroke: r.stroke } });
    } else return null;
  }
  const stamp = crypto.randomUUID();
  const data = artboards.length
    ? { stamp, v: 1, artboards, annotations, files: {}, assets: {} }
    : { stamp, annotations };
  const bytes = new TextEncoder().encode(JSON.stringify({ appifact: 1, kind: 'design-artboards', data }));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
}
