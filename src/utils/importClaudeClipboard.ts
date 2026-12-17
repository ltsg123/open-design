import { getLanguage, t } from '../i18n';
import type { CanvasClip, CopiedObject } from './canvasClipboard';
import type { StickyColor } from '../types/design';

type Fields = Record<string, unknown>;

function record(value: unknown): value is Fields {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function number(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1_000_000 ? value : fallback;
}

function size(value: unknown, fallback: number) {
  return Math.max(1, Math.min(16384, number(value, fallback)));
}

const noteColors = new Set<StickyColor>(['yellow', 'gray', 'red', 'orange', 'green', 'teal', 'blue', 'purple', 'pink', 'sand']);

function color(value: unknown, fallback?: string): string | undefined {
  return typeof value === 'string' && /^[-\w#.% ,()/]+$/.test(value) && !/var\s*\(/i.test(value) &&
    CSS.supports('color', value) ? value : fallback;
}

function annotation(entry: Fields): CopiedObject | null {
  const spec = entry.spec;
  if (!record(spec)) return null;
  const id = crypto.randomUUID();
  const x = number(entry.dx, number(spec.x, 0));
  const y = number(entry.dy, number(spec.y, 0));
  if (spec.kind === 'rect') {
    return { kind: 'shape', data: { id, kind: 'rectangle', x, y, width: size(spec.w, 200), height: size(spec.h, 100),
      fill: color(spec.fill, '#B5B1A8')!, stroke: color(spec.stroke, 'transparent')!, strokeWidth: Math.max(0, number(spec.strokeWidth, 1)) } };
  }
  if (typeof spec.text !== 'string') return null;
  const align = spec.align === 'left' || spec.align === 'right' || spec.align === 'center' ? spec.align : undefined;
  const common = { id, x, y, bold: spec.bold === true, italic: spec.italic === true, align } as const;
  const textSize = typeof spec.size === 'number' ? size(spec.size, 16) : undefined;
  if (typeof spec.kind === 'string' && /^title\d*$/.test(spec.kind)) {
    return { kind: 'heading', data: { ...common, kind: 'text', text: spec.text, customSize: textSize, color: color(spec.color) } };
  }
  if (spec.kind && spec.kind !== 'note') return null;
  const noteColor = noteColors.has(spec.fill as StickyColor) ? spec.fill as StickyColor : 'yellow';
  return { kind: 'sticky', data: { ...common, color: noteColor, width: size(spec.w, 240), title: '', textColor: color(spec.color),
    bullets: spec.text.split(/\r?\n/), listStyle: 'none', customSize: textSize } };
}

/** Decode only the observed static fields. An artboard's src is untrusted authored HTML. */
export function importClaudeClipboard(html: string, cleanArtboard: (source: string, notices: Set<string>) => string): CanvasClip | null {
  if (html.length > 8 * 1024 * 1024) return null;
  const encoded = html.match(/\bdata-appifact-object\s*=\s*["']([a-z0-9+/=]+)["']/i)?.[1];
  if (!encoded) return null;
  let payload: unknown;
  try {
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (!record(payload) || payload.appifact !== 1 || payload.kind !== 'design-artboards' || !record(payload.data)) return null;
  const { artboards = [], annotations = [] } = payload.data;
  if (!Array.isArray(artboards) || !Array.isArray(annotations) || artboards.length + annotations.length > 1000) return null;
  const items: CopiedObject[] = [];
  const groups = new Map<string, string[]>();
  const separator = getLanguage() === 'en' ? ', ' : '，';
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const push = (item: CopiedObject, w: number, h: number) => {
    const { x, y } = item.data;
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h);
    items.push(item);
  };
  for (const [index, entry] of artboards.entries()) {
    const board = record(entry) ? entry : {};
    const title = typeof board.title === 'string' && board.title.trim() ? board.title : 'Artboard';
    const notices = new Set<string>();
    const page = typeof board.src === 'string' ? cleanArtboard(board.src, notices) : '';
    if (!page) notices.add(t("No static content"));
    if (notices.size) {
      const issues = [...notices].sort().join(separator);
      const names = groups.get(issues) ?? [];
      names.push('#' + (index + 1) + ' ' + title.trim().replace(/\s+/g, ' ').slice(0, 40));
      groups.set(issues, names);
    }
    if (!page) continue;
    const width = size(board.w, 800), height = size(board.h, 600);
    const stem = typeof board.stem === 'string' ? board.stem.replace(/[^\w-]/g, '').slice(0, 80) : '';
    push({ kind: 'artboard', data: { id: crypto.randomUUID(), sectionId: '', fileName: (stem || 'artboard') + '.html',
      title, x: number(board.dx, 0), y: number(board.dy, 0), width, height, kind: 'fixed',
      html: page, originalHtml: page, tweaks: {}, lineCount: page.split('\n').length } }, width, height);
  }
  const imported = items.length;
  const skipped = artboards.length - imported;
  for (const entry of annotations) {
    if (!record(entry) || !record(entry.spec)) continue;
    const item = annotation(entry);
    if (item) push(item, size(entry.spec.w, 240), size(entry.spec.h, item.kind === 'sticky' ? 100 : 24));
  }
  if (!items.length && !groups.size) return null;
  const details = Array.from(groups, ([issues, names]) => names.join(separator) + ' — ' + issues);
  if (skipped) details.unshift(t("Skipped {0} artboards without static content", skipped));
  const importNotice = details.length ? t("Imported {0} of {1} artboards. {2}.", imported, artboards.length, details.join('\n')) : undefined;
  const center = items.length ? { x: (minX + maxX) / 2, y: (minY + maxY) / 2 } : { x: 0, y: 0 };
  return { kind: 'objects', items, center, importNotice };
}
