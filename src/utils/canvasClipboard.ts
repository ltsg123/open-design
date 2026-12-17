import { canvasClipSvg } from './clipboardSvg';
import { claudeClipboardPayload } from './claudeClipboard';
import { importExternalClipboard, type ExternalClipboardData } from './importClipboard';
import { renewFragmentIds } from './artboardFrame';
import type { ArtboardItem, CanvasHeadingItem, CanvasShapeItem, StickyNoteItem } from '../types/design';
import type { CopiedElement } from './artboardFrame';

export type CopiedObject =
  | { kind: 'artboard'; data: ArtboardItem }
  | { kind: 'sticky'; data: StickyNoteItem }
  | { kind: 'heading'; data: CanvasHeadingItem }
  | { kind: 'shape'; data: CanvasShapeItem };

export type CanvasClip =
  | { kind: 'objects'; items: CopiedObject[]; center: { x: number; y: number }; importNotice?: string }
  | { kind: 'elements'; source: string; items: CopiedElement[]; importNotice?: string };

const storageKey = 'design-canvas.clipboard.v1';
interface RecordEntry { id: string; clip: CanvasClip }
let recent: RecordEntry | null = null;

function cache(entry: RecordEntry) {
  recent = entry;
  try { localStorage.setItem(storageKey, JSON.stringify(entry)); } catch { /* Opaque origins and large artboards use the in-memory copy. */ }
}

function lookup(): RecordEntry | null {
  try {
    const stored = localStorage.getItem(storageKey);
    return stored ? JSON.parse(stored) as RecordEntry : recent;
  } catch { return recent; }
}

export function systemClip(data: ExternalClipboardData): CanvasClip | null {
  const id = data.html?.match(/data-design-canvas-copy=["']([a-f0-9-]+)["']/i)?.[1];
  if (id) {
    for (const entry of [recent, lookup()]) if (entry?.id === id) return entry.clip;
  }
  return importExternalClipboard(data);
}

export type ClipboardFormats = { html?: string; svg?: string };
export type CopyToSystem = (text: string, formats?: ClipboardFormats) => Promise<boolean>;

export async function writeBrowserClipboard(text: string, formats?: ClipboardFormats): Promise<boolean> {
  try {
    if (!formats?.html && !formats?.svg) {
      await navigator.clipboard.writeText(text);
    } else {
      const values: Record<string, Blob> = { 'text/plain': new Blob([text], { type: 'text/plain' }) };
      if (formats.html) values['text/html'] = new Blob([formats.html], { type: 'text/html' });
      if (formats.svg && ClipboardItem.supports?.('image/svg+xml')) {
        values['image/svg+xml'] = new Blob([formats.svg], { type: 'image/svg+xml' });
      }
      await navigator.clipboard.write([new ClipboardItem(values)]);
    }
    return true;
  } catch {
    // Some webviews advertise SVG support but reject a multi-format write.
    // For explicit Copy as SVG the plain text is the complete vector source.
    if (formats?.svg === text && !formats.html) {
      try { await navigator.clipboard.writeText(text); return true; } catch { /* Let the host try. */ }
    }
    return false;
  }
}

/** Start the write inside the menu gesture, before the sandbox renders its layers. */
export async function copySvgSource(source: Promise<string>, fallback: CopyToSystem = writeBrowserClipboard) {
  let write: Promise<boolean> | undefined;
  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      const values: Record<string, Promise<Blob>> = {};
      for (const type of ['text/plain','image/svg+xml']) {
        if (type !== 'text/plain' && !ClipboardItem.supports?.(type)) continue;
        const payload = source.then(svg => new Blob([svg], {type}));
        void payload.catch(() => {}); // A denied write may never consume this promise.
        values[type] = payload;
      }
      write = navigator.clipboard.write([new ClipboardItem(values)]).then(() => true, () => false);
    } catch { /* Older hosts only accept completed clipboard data. */ }
  }
  const svg = await source;
  return await write || await fallback(svg, {svg}) ? svg : null;
}

export async function writeCanvasClip(clip: CanvasClip, text: string, copyToSystem: CopyToSystem = writeBrowserClipboard) {
  const id = crypto.randomUUID();
  cache({ id, clip });
  const doc = document.implementation.createHTMLDocument('');
  const wrapper = doc.createElement('span');
  wrapper.setAttribute('data-design-canvas-copy', id);
  const foreign = claudeClipboardPayload(clip);
  if (foreign) wrapper.setAttribute('data-appifact-object', foreign);
  const svg = canvasClipSvg(clip);
  if (clip.kind === 'elements') wrapper.innerHTML = clip.items.map(item => item.styledHtml).join('\n');
  else if (svg) wrapper.innerHTML = svg;
  else wrapper.textContent = text;
  // A vector's SVG source remains pasteable in tools that ignore the image MIME type.
  const drawing = clip.kind === 'objects' && clip.items.some(item => item.kind === 'shape');
  return copyToSystem(drawing && svg ? svg : text, { html: wrapper.outerHTML, svg: svg ?? undefined });
}

export async function readCanvasClip(fallback: CanvasClip | string | null): Promise<CanvasClip | null> {
  const local = () => typeof fallback === 'string' ? importExternalClipboard({ svg: fallback }, true) : fallback;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const items = await Promise.race([
      navigator.clipboard.read(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Clipboard permission')), 1200); }),
    ]);
    if (!items.length || items.every(item => !item.types.length)) return local();
    const data: ExternalClipboardData = {};
    for (const item of items) {
      for (const [type, key] of [['text/html', 'html'], ['text/plain', 'text'], ['image/svg+xml', 'svg']] as const) {
        if (item.types.includes(type)) data[key] = await (await item.getType(type)).text();
      }
      if (item.types.includes('image/png')) {
        const image = await item.getType('image/png');
        if (image.size <= 16 * 1024 * 1024) data.png = await new Promise<string>(resolve => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => resolve('');
          reader.readAsDataURL(image);
        });
      }
    }
    if (typeof fallback === 'string' && (data.text === fallback || data.svg === fallback)) return local();
    return systemClip(data);
  } catch { return local(); } finally { clearTimeout(timer); }
}

export function pasteMarkup(clip: Extract<CanvasClip, { kind: 'elements' }>, destination: string | null, atRoot: boolean) {
  const doc = document.implementation.createHTMLDocument('');
  const minX = destination ? 0 : Math.min(...clip.items.map(item => item.rect.left));
  const minY = destination ? 0 : Math.min(...clip.items.map(item => item.rect.top));
  for (const item of clip.items) {
    const template = doc.createElement('template');
    template.innerHTML = destination === clip.source && !atRoot && !/\bid\s*=/.test(item.html) ? item.html : item.styledHtml;
    const el = template.content.firstElementChild;
    if (!(el instanceof HTMLElement || el instanceof SVGSVGElement)) continue;
    if (atRoot) {
      Object.assign(el.style, { position: 'absolute', inset: 'auto', margin: '0', transform: 'none',
        boxSizing: 'border-box', width: item.rect.width + 'px', height: item.rect.height + 'px',
        left: (item.rect.left - minX) + 'px', top: (item.rect.top - minY) + 'px' });
    }
    doc.body.append(el);
  }

  renewFragmentIds(Array.from(doc.body.children));
  return doc.body.innerHTML;
}
