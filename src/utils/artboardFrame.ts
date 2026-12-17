import { setArtboardLineGeometry, type artboardLineGeometry } from './artboardLine';
import { renderClipboardSvg } from './renderClipboardSvg';
import { serializeDomToSvg } from './clipboardSvg';
import type { ExternalClipboardData } from './importClipboard';
import { EDITMODE_REGEX } from '../data/templates';
import type { ArtboardLineSelection, ArtboardTheme, ElementRect, TextContrast, ThemeTextStyle } from '../types/design';

/**
 * Each artboard is its own document in `<iframe sandbox="allow-scripts" srcdoc>`: an opaque origin, so
 * artboard scripts cannot reach the canvas page (its MCP App connection, the browser bridge token) and
 * `@media`, `vh` and `position: fixed` resolve against the artboard's own viewport.
 *
 * The canvas talks to the frame through a small runtime injected at the top of the srcdoc
 * (`artboardRuntime`). Messages carry the load id so a reloaded frame never answers for an old one.
 *
 * THUMBNAIL / EDIT ('inspect') loads are static: author scripts are made inert and inline `on*`
 * handlers are parked as `data-dc-orig-on*`, so only the runtime runs and the DOM the person edits is
 * exactly the authored DOM. PLAY loads keep the author's scripts.
 */

export type ArtboardMode = 'thumbnail' | 'inspect' | 'text' | 'play';

export const FRAME_SANDBOX = 'allow-scripts';
const INERT_SCRIPT_TYPE = 'text/dc-inert';
const JS_SCRIPT_TYPES = new Set([
  '',
  'module',
  'application/ecmascript',
  'application/javascript',
  'application/x-ecmascript',
  'application/x-javascript',
  'text/ecmascript',
  'text/javascript',
  'text/javascript1.0',
  'text/javascript1.1',
  'text/javascript1.2',
  'text/javascript1.3',
  'text/javascript1.4',
  'text/javascript1.5',
  'text/jscript',
  'text/livescript',
  'text/x-ecmascript',
  'text/x-javascript',
]);

const RUNTIME_CSS = `[data-dc-hover="true"]:not([data-dc-sel]) { outline: 1.5px solid rgba(37, 99, 235, 0.52) !important; outline-offset: 1px; cursor: pointer !important; }
html[data-dc-mode="text"] * { cursor: text !important; }
html[data-dc-mode="inspect"] { touch-action: none; }
[data-dc-editing] { outline: none !important; cursor: text !important; }
[data-dc-scaling] { transition: none !important; }
html[data-dc-mode="thumbnail"] { overflow: hidden !important; }`;

function isJsScript(el: Element): boolean {
  return JS_SCRIPT_TYPES.has((el.getAttribute('type') || '').trim().toLowerCase());
}

/** Inspect inert markup only. Data scripts and links to external sites are not interactions. */
export function previewModeFor(html: string, override?: 'prototype' | 'static'): 'prototype' | 'static' {
  if (override === 'prototype' || override === 'static') return override;
  const doc = document.implementation.createHTMLDocument('');
  doc.documentElement.innerHTML = html;
  if (doc.querySelector('[data-dc-link]:not([data-dc-link=""]),a[href^="#"]:not([href="#"]),details,' +
      'input:not(:disabled):not([type="hidden"]),textarea:not(:disabled),select:not(:disabled),' +
      '.pill-btn,.tab-btn,.billing-btn,.step,[role="tab"]')) return 'prototype';
  for (const script of doc.querySelectorAll('script')) {
    if (isJsScript(script) && (script.getAttribute('src') || script.textContent?.trim())) return 'prototype';
  }
  if (/\son[a-z]+\s*=/i.test(html)) {
    for (const node of doc.querySelectorAll('*')) {
      if (Array.from(node.attributes).some(attr => /^on[a-z]+$/i.test(attr.name) && attr.value.trim())) return 'prototype';
    }
  }
  return 'static';
}

/** Make author scripts and inline handlers inert; the runtime restores them when serializing. */
function neutralize(root: Element): void {
  root.querySelectorAll('script').forEach((sc) => {
    if (!isJsScript(sc)) return;
    const type = sc.getAttribute('type');
    if (type !== null) sc.setAttribute('data-dc-type', type);
    sc.setAttribute('type', INERT_SCRIPT_TYPE);
  });
  for (const node of [root, ...Array.from(root.querySelectorAll('*'))]) {
    for (const attr of Array.from(node.attributes)) {
      if (!/^on[a-z]+$/i.test(attr.name)) continue;
      node.setAttribute(`data-dc-orig-${attr.name.toLowerCase()}`, attr.value);
      node.removeAttribute(attr.name);
    }
  }
}

/** An element snippet from the code editor, made inert before it goes into a static frame. */
export function neutralizeFragment(snippet: string): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${snippet}</body>`, 'text/html');
  neutralize(doc.body);
  return doc.body.innerHTML;
}

function scriptText(code: string): string {
  return code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

export function buildArtboardSrcdoc(html: string, loadId: string, mode: ArtboardMode, measureContent = false): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const hasScripts = Array.from(doc.querySelectorAll('script')).some(
    (sc) => isJsScript(sc) && !sc.getAttribute('src') && Boolean(sc.textContent?.trim()),
  );
  if (mode !== 'play') neutralize(doc.documentElement);

  const config: RuntimeConfig = { loadId, mode, hasScripts, measureContent };
  const runtime = doc.createElement('script');
  runtime.textContent = scriptText(`(${artboardRuntime.toString()})(${JSON.stringify(config)}, ${renewFragmentIds.toString()}, ${serializeDomToSvg.toString()}, ${clipboardEventData.toString()}, ${setArtboardLineGeometry.toString()}, ${renderClipboardSvg.toString()});`);
  doc.head.prepend(runtime);
  const style = doc.createElement('style');
  style.textContent = RUNTIME_CSS;
  doc.head.append(style);
  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}

/** Renew IDs as a single set so copied labels, SVG paint servers and fragment links stay connected. */
export function renewFragmentIds(roots: Element[]): void {
  const elements = roots.flatMap(root => [root, ...root.querySelectorAll('*')]);
  const ids = new Map<string, string>();
  for (const el of elements.filter(el => el.id)) {
    const id = el.id + '-copy-' + crypto.randomUUID().slice(0, 8);
    ids.set(el.id, id);
    el.id = id;
  }
  if (ids.size) {
    for (const el of elements) {
      for (const { name, value } of Array.from(el.attributes)) {
        let next = value.replace(/url\(["']?(?:[^()"']*?)#([^()"'\s]+)["']?\)/g, (match, id: string) =>
          ids.has(id) ? 'url(#' + ids.get(id) + ')' : match);
        if (/^(for|form|headers|list|aria-labelledby|aria-describedby|aria-controls|aria-owns)$/.test(name)) {
          next = next.split(/\s+/).map(id => ids.get(id) ?? id).join(' ');
        }
        if ((name === 'href' || name === 'xlink:href') && next.startsWith('#') && ids.has(next.slice(1))) next = '#' + ids.get(next.slice(1));
        if (next !== value) el.setAttribute(name, next);
      }
    }
  }
}

/** Put the frame's edited body back into the stored document (head, body attributes and doctype kept). */
export function mergeEditedBody(baseHtml: string, bodyHtml: string): string {
  const doc = new DOMParser().parseFromString(baseHtml, 'text/html');
  doc.body.innerHTML = bodyHtml;
  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}

/** Undo/redo of a DOM edit only changes the body contents. Compare parsed
 * shells because the first edit also normalizes the author's HTML. */
export function staticBodyChange(previous: string, next: string): string | null {
  const parser = new DOMParser();
  const a = parser.parseFromString(previous, 'text/html');
  const b = parser.parseFromString(next, 'text/html');
  if (a.body.tagName !== 'BODY' || b.body.tagName !== 'BODY') return null;
  neutralize(b.body);
  const html = b.body.innerHTML;
  a.body.replaceChildren();
  b.body.replaceChildren();
  return a.documentElement.isEqualNode(b.documentElement) ? html : null;
}

export interface TweakDelta {
  block: string | null;
  attrs: Record<string, string>;
  removed: string[];
}

const BODY_TAG = /<body\b[^>]*>/i;

function splitTweakParts(html: string): { rest: string; block: string | null; attrs: Record<string, string> } {
  const block = html.match(EDITMODE_REGEX)?.[0] ?? null;
  const bodyTag = html.match(BODY_TAG)?.[0] ?? '';
  const attrs: Record<string, string> = {};
  if (bodyTag) {
    const body = new DOMParser().parseFromString(`<!doctype html>${bodyTag}</body>`, 'text/html').body;
    for (const a of Array.from(body.attributes)) if (a.name.startsWith('data-')) attrs[a.name] = a.value;
  }
  const rest = html
    .replace(EDITMODE_REGEX, '')
    .replace(BODY_TAG, (tag) => tag.replace(/\sdata-[\w-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?/gi, ''));
  return { rest, block, attrs };
}

/** When two versions differ only in the Tweaks block and body data-* switches, what to swap live. */
export function tweakDelta(prevHtml: string, nextHtml: string): TweakDelta | null {
  const a = splitTweakParts(prevHtml);
  const b = splitTweakParts(nextHtml);
  if (a.rest !== b.rest || (a.block === null) !== (b.block === null)) return null;
  return { block: b.block, attrs: b.attrs, removed: Object.keys(a.attrs).filter((k) => !(k in b.attrs)) };
}

/* ───────────────────────── protocol ───────────────────────── */

export interface RuntimeConfig {
  measureContent?: boolean;
  loadId: string;
  mode: ArtboardMode;
  hasScripts: boolean;
}

/** Element info as the frame measures it; rect is in the artboard's own CSS pixels. */
export interface FrameElementInfo {
  parentLayout?: string;
  details?: Record<string, string>;
  overrides?: string[];
  variables?: Record<string, string>;
  textContrast?: TextContrast | null;
  artboardLine?: ArtboardLineSelection;
  canResizeBox: boolean;
  selectors: string[];
  memberRects?: ElementRect[];
  mixedStyles: string[];
  isGroup: boolean;
  canMoveFirst: boolean;
  canMoveLast: boolean;
  canGroup: boolean;
  canUngroup: boolean;
  selector: string;
  breadcrumb: string[];
  tagName: string;
  id: string;
  className: string;
  text: string;
  outerHtml: string;
  isTextEditable: boolean;
  editingText: boolean;
  isContainer: boolean;
  hasRichChildren: boolean;
  linkTarget: string;
  href: string;
  locked: boolean;
  rect: { top: number; left: number; width: number; height: number };
  styles: Record<string, string>;
}

export interface FrameTreeNode {
  limited?: boolean;
  selector: string;
  tagName: string;
  label: string;
  className: string;
  children: FrameTreeNode[];
}

/** Extract files while the paste event still owns the DataTransfer. Self-contained for the sandboxed frame. */
export async function clipboardEventData(transfer: DataTransfer): Promise<ExternalClipboardData> {
  const data: ExternalClipboardData = { html: transfer.getData('text/html'), text: transfer.getData('text/plain'), svg: transfer.getData('image/svg+xml') };
  const file = Array.from(transfer.files).find(file => file.type === 'image/svg+xml' || file.type === 'image/png');
  if (!file || file.size > 16 * 1024 * 1024) return data;
  if (file.type === 'image/svg+xml') data.svg ||= await file.text();
  else data.png = await new Promise<string>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
  return data;
}

export interface CopiedElement {
  svg?: string;
  html: string;
  styledHtml: string;
  rect: ElementRect;
}

export interface ScaleOffset { x: number; y: number }

export interface BoxResize {
  xFactor: number;
  yFactor: number;
  fromLeft: boolean;
  fromTop: boolean;
}
export type ResizePhase = 'preview' | 'commit' | 'cancel';

export type FrameCommand =
  | { name: 'resizeBox'; args: [BoxResize, ResizePhase] }
  | { name: 'updateStyle'; args: [Record<string, string>, (number | null)?] }
  | { name: 'reshapeLine'; args: [string, ReturnType<typeof artboardLineGeometry>, boolean] }
  | { name: 'updateText'; args: [string] }
  | { name: 'updateAttribute'; args: [string, string | null] }
  | { name: 'replaceOuterHtml'; args: [string] }
  | { name: 'select'; args: [string | string[], boolean, boolean?] }
  | { name: 'selectParent' | 'selectSiblings'; args: [] }
  | { name: 'duplicate'; args: [] }
  | { name: 'delete'; args: [] }
  | { name: 'copyElements'; args: [number, boolean] }
  | { name: 'paste'; args: [string, string[]] }
  | { name: 'move'; args: ['first' | 'last'] }
  | { name: 'nudge'; args: [number, number, number?] }
  | { name: 'wrap'; args: ['flex' | 'grid' | 'group'] }
  | { name: 'ungroup'; args: [] }
  | { name: 'flip'; args: ['horizontal' | 'vertical'] }
  | { name: 'swapFillStroke'; args: [] }
  | { name: 'scale'; args: [number, 'preview' | 'commit' | 'cancel', ScaleOffset?] };

export type CommentTarget = { id: string; selector: string; tagName?: string };
export type CommentPosition = { id: string; point: { x: number; y: number } | null; selector?: string };

/** Canvas → frame */
export type VisibleText = { selector: string; child: number; text: string; selected: boolean };
export type ToFrameMessage =
  | { type: 'readText' }
  | { type: 'watchComments'; targets: CommentTarget[] }
  | { type: 'settleEdits'; request: number }
  | { type: 'restoreBody'; html: string; selectors: string[] }
  | { type: 'renderSvg'; request: number; wholeBoard: boolean }
  | { type: 'mode'; mode: ArtboardMode }
  | { type: 'boardDrag'; enabled: boolean }
  | { type: 'inspectPoint'; menu?: boolean; x: number; y: number }
  | { type: 'inspectDrag'; phase: 'start' | 'move' | 'commit' | 'cancel'; pointer: number; x: number; y: number }
  | ({ type: 'tweaks' } & TweakDelta)
  | ({ type: 'cmd' } & FrameCommand)
  | { type: 'measureSelection' }
  | { type: 'scrollBy'; deltaX: number; deltaY: number; deltaMode: number };

export interface ForwardedEvent {
  kind: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'contextmenu' | 'wheel' | 'keydown' | 'keyup';
  clientX: number;
  clientY: number;
  screenX: number;
  screenY: number;
  button: number;
  buttons: number;
  pointerId: number;
  pointerType: string;
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  key: string;
  code: string;
  repeat: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/** Frame → canvas */
export type FromFrameMessage =
  | { type: 'visibleText'; runs: VisibleText[] }
  | { type: 'editsSettled'; request: number }
  | { type: 'restored'; tree: FrameTreeNode[]; theme: ArtboardTheme }
  | { type: 'renderedSvg'; request: number; svg: string | null }
  | { type: 'elementDrag'; phase: 'start' | 'end'; pointer: number }
  | { type: 'copiedElements'; request: number; items: CopiedElement[] }
  | { type: 'pasteClipboard'; data: ExternalClipboardData }
  | { type: 'backgroundSelected' }
  | { type: 'lineOrigin'; x: number; y: number }
  | { type: 'ready'; tree: FrameTreeNode[]; theme: ArtboardTheme }
  | { type: 'theme'; theme: ArtboardTheme }
  | { type: 'select'; info: FrameElementInfo | null }
  | { type: 'commentPositions'; positions: CommentPosition[] }
  | { type: 'edited'; editGroup?: number; bodyHtml: string; tree: FrameTreeNode[]; info: FrameElementInfo | null; positions: CommentPosition[] }
  | { type: 'navigate'; id: string }
  | { type: 'contextmenu'; info: FrameElementInfo | null; clientX: number; clientY: number }
  | ({ type: 'event' } & ForwardedEvent);

/* ───────────────────────── runtime (runs inside the frame) ───────────────────────── */

/**
 * Injected into the srcdoc as source text via `toString()`: it must not reference anything outside
 * its own body (no imports, no module constants).
 */
export function artboardRuntime(cfg: RuntimeConfig, renewIds = renewFragmentIds, svgFor = serializeDomToSvg, readPaste = clipboardEventData, setLineGeometry = setArtboardLineGeometry, renderCopy = renderClipboardSvg): void {
  const host = window.parent;
  const root = document.documentElement;
  const EDITMODE = /\/\*EDITMODE-BEGIN\*\/[\s\S]*?\/\*EDITMODE-END\*\//;
  let mode = cfg.mode;
  type CanvasNode = HTMLElement | SVGSVGElement;
  const isCanvasNode = (node: Element | null): node is CanvasNode => node instanceof HTMLElement || node instanceof SVGSVGElement;
  let selection: CanvasNode[] = [];
  let hovered: CanvasNode | null = null;
  let editing: HTMLElement | null = null;
  let restoring = false;
  let boardDragEnabled = false;
  let hostBoardPointer: number | null = null;
  let boardPress: { pointer: number; x: number; y: number; moved: boolean } | null = null;
  let pressedSelection: CanvasNode | null = null;
  root.setAttribute('data-dc-mode', mode);

  const post = (type: string, data: Record<string, unknown> = {}) => {
    host.postMessage({ ...data, dc: cfg.loadId, type }, '*');
  };

  const body = () => document.body;

  const pick = (target: EventTarget | null): CanvasNode | null => {
    if (!(target instanceof Element)) return null;
    const element = target instanceof SVGElement ? target.closest('svg') : target;
    if (!element) {
      return null;
    }
    const selectable = element.closest('[data-dc-locked="true"]') ?? element;
    return isCanvasNode(selectable) && selectable !== body() && selectable !== root ? selectable : null;
  };

  const selectorOf = (el: Element): string => {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const parts: string[] = [];
    let cur: Element | null = el;
    while (cur && cur !== document.body && cur !== root) {
      let tag = cur.tagName.toLowerCase();
      const p: Element | null = cur.parentElement;
      if (p) {
        const same = Array.from(p.children).filter((c) => c.tagName === cur!.tagName);
        if (same.length > 1) tag += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
      parts.unshift(tag);
      cur = p;
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  };

  const breadcrumbOf = (el: Element): string[] => {
    const out: string[] = [];
    let cur: Element | null = el;
    while (cur && cur !== document.body && cur !== root) {
      let lbl = cur.tagName.toLowerCase();
      if (cur.classList.length > 0) lbl += `.${cur.classList[0]}`;
      out.unshift(lbl);
      cur = cur.parentElement;
    }
    return out;
  };

  const buildTree = (): FrameTreeNode[] => {
    const walk = (el: Element, depth: number): FrameTreeNode[] => {
      if (depth > 20 || el instanceof SVGSVGElement) return [];
      const nodes: FrameTreeNode[] = [];
      for (const child of Array.from(el.children)) {
        if (!isCanvasNode(child)) continue;
        if (child.hasAttribute('data-dc-slot')) continue;
        if (child.tagName === 'TEMPLATE' || child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue;
        const cls = typeof child.className === 'string' ? child.className.trim().split(/\s+/)[0] || '' : '';
        const cs = getComputedStyle(child);
        const tag = child.tagName.toLowerCase();
        let roleLabel = tag;
        if (child instanceof SVGSVGElement && (child.dataset.dcLine === 'line' || child.dataset.dcLine === 'arrow')) {
          roleLabel = child.dataset.dcLine === 'line' ? 'Line' : 'Arrow';
        } else if (cs.display.includes('grid')) roleLabel = 'Grid';
        else if (cs.display.includes('flex')) roleLabel = cs.flexDirection === 'column' ? 'Column' : 'Row';
        else if (!child.childElementCount || ['h1', 'h2', 'h3', 'h4', 'p', 'span', 'button', 'a'].includes(tag)) {
          const snippet = (child.textContent || '').trim().slice(0, 18);
          roleLabel = snippet ? `${tag} “${snippet}”` : tag;
        }
        nodes.push({
          selector: selectorOf(child),
          tagName: tag,
          label: cls ? `${roleLabel} .${cls}` : roleLabel,
          limited: child.childElementCount > 0 && (depth >= 20 || child instanceof SVGSVGElement),
          className: cls,
          children: walk(child, depth + 1),
        });
      }
      return nodes;
    };
    return body() ? walk(body(), 0) : [];
  };

  const restoreTextEdit = (node: Element) => {
    if (!node.hasAttribute('data-dc-editing')) return;
    for (const name of ['contenteditable', 'role', 'aria-label']) {
      const marker = 'data-dc-orig-' + name;
      const previous = node.getAttribute(marker);
      if (previous === null) node.removeAttribute(name);
      else node.setAttribute(name, previous);
      node.removeAttribute(marker);
    }
    node.removeAttribute('data-dc-editing');
  };

  /** Undo everything the canvas added: markers, edit state, parked handlers, inert scripts. */
  const restore = (top: Element) => {
    for (const node of [top, ...Array.from(top.querySelectorAll('*'))]) {
      node.removeAttribute('data-dc-sel');
      node.removeAttribute('data-dc-hover');
      node.removeAttribute('data-dc-scaling');
      restoreTextEdit(node);
      for (const attr of Array.from(node.attributes)) {
        if (attr.name.startsWith('data-dc-orig-on')) {
          node.setAttribute(attr.name.slice('data-dc-orig-'.length), attr.value);
          node.removeAttribute(attr.name);
        }
      }
      if (node.tagName.toLowerCase() === 'script' && node.getAttribute('type') === 'text/dc-inert') {
        const orig = node.getAttribute('data-dc-type');
        if (orig === null) node.removeAttribute('type');
        else node.setAttribute('type', orig);
        node.removeAttribute('data-dc-type');
      }
    }
  };

  const serializeBody = (): string => {
    const clone = body().cloneNode(true) as CanvasNode;
    restore(clone);
    return clone.innerHTML;
  };

  const hex = (rgb: string): string => {
    if (!rgb || rgb === 'transparent') return '';
    const m = rgb.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
    if (!m) return rgb;
    const byte = (n: number) => Math.round(n).toString(16).padStart(2, '0');
    return '#' + m.slice(1, 4).map(n => byte(Number(n))).join('') + (m[4] && Number(m[4]) < 1 ? byte(Number(m[4]) * 255) : '');
  };

  const readTheme = (): ArtboardTheme => {
    const presets = new Map<string, ThemeTextStyle>();
    const counts = { text: new Map<string, number>(), fill: new Map<string, number>(), border: new Map<string, number>() };
    const add = (map: Map<string, number>, css: string) => {
      const color = hex(css);
      if (color && !(color.length === 9 && color.endsWith('00'))) map.set(color, (map.get(color) || 0) + 1);
    };
    for (const el of [body(), ...Array.from(body().querySelectorAll('*'))]) {
      if (!el.getClientRects().length) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden') continue;
      if (Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent?.trim())) {
        add(counts.text, cs.color);
        if (presets.size < 100) {
          const styles = { fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, lineHeight: cs.lineHeight, letterSpacing: cs.letterSpacing };
          const key = JSON.stringify(styles);
          const name = /^H[1-6]$/.test(el.tagName) ? 'Heading' : el.tagName === 'BUTTON' ? 'Button' : el.tagName === 'P' ? 'Body' : cs.fontFamily.split(',')[0].replace(/["']/g, '');
          if (!presets.has(key) || name === 'Heading') presets.set(key, { name, styles });
        }
      }
      add(counts.fill, cs.backgroundColor);
      for (const side of ['top', 'right', 'bottom', 'left']) {
        if (parseFloat(cs.getPropertyValue('border-' + side + '-width')) > 0) add(counts.border, cs.getPropertyValue('border-' + side + '-color'));
      }
    }
    const top = (map: Map<string, number>) => Array.from(map).sort((a, b) => b[1] - a[1]).slice(0, 16).map(entry => entry[0]);
    return { colors: { text: top(counts.text), fill: top(counts.fill), border: top(counts.border) }, textStyles: Array.from(presets.values()) };
  };

  const PURE_TEXT = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'SPAN', 'A', 'LABEL', 'STRONG', 'EM', 'SMALL', 'LI', 'TD', 'TH'];
  const TEXT_EDITABLE = [...PURE_TEXT, 'BUTTON', 'DIV'];
  const INLINE_CHILDREN = ['SPAN', 'STRONG', 'EM', 'B', 'I', 'U', 'A', 'BR', 'CODE', 'SMALL'];

  const canEditText = (el: CanvasNode) => Boolean(el.textContent?.trim()) &&
    (TEXT_EDITABLE.includes(el.tagName) || INLINE_CHILDREN.includes(el.tagName)) &&
    Array.from(el.children).every(child => INLINE_CHILDREN.includes(child.tagName));

  // A caption belongs to its positioned SVG figure. Standalone positioned HTML
  // text boxes (including a single arrow character) are editable objects too.
  const graphicOwner = (hit: CanvasNode) => {
    if (hit.closest('[data-dc-locked="true"], [data-dc-groups]')) {
      return null;
    }
    let textBox: HTMLElement | null = null;
    for (let el = hit instanceof SVGSVGElement ? hit.parentElement : hit; el && el !== body(); el = el.parentElement) {
      if (getComputedStyle(el).position !== 'absolute') {
        continue;
      }
      const children = Array.from(el.children);
      const svg = children.find(child => child instanceof SVGSVGElement);
      if (svg && children.length > 1 && children.every(child => child === svg || (isCanvasNode(child) && canEditText(child)))) {
        return el;
      }
      if (!textBox && el.matches('div, span') && canEditText(el)) {
        textBox = el;
      }
    }
    return textBox ?? (hit instanceof SVGSVGElement && getComputedStyle(hit).position === 'absolute' ? hit : null);
  };

  const targetForSelection = (hit: CanvasNode) => {
    if (hit.closest('[data-dc-locked="true"]')) {
      return hit;
    }
    const control = hit.closest<HTMLElement>('button, [role="button"], select');
    return control ?? graphicOwner(hit) ?? hit;
  };

  const canResizeBox = (node: CanvasNode, style = getComputedStyle(node)) => {
    if (node.closest('[data-dc-locked="true"]') || style.display === 'contents') {
      return false;
    }
    if (node instanceof SVGSVGElement) {
      return !node.hasAttribute('data-dc-line');
    }
    // Width and height have no effect on inline text or internal table boxes.
    return (style.display !== 'inline' || node.matches('img,input,textarea,select,video,canvas,iframe')) &&
      !/^table-(row|column|cell|header|footer)/.test(style.display);
  };

  const visibleChildren = (parent: Element) => Array.from(parent.children).filter(isCanvasNode).filter(node =>
    !node.matches('style,script,template,[hidden],[data-dc-slot]') && node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility === 'visible');

  const isContainer = (el: CanvasNode): boolean => {
    if (['IMG', 'SVG', 'INPUT', 'TEXTAREA'].includes(el.tagName)) return true;
    if (el.children.length > 0) {
      const inlineOnly = Array.from(el.children).every((c) => INLINE_CHILDREN.includes(c.tagName));
      return !(PURE_TEXT.includes(el.tagName) && inlineOnly);
    }
    return !PURE_TEXT.includes(el.tagName) && el.tagName !== 'BUTTON';
  };

  const edges = ['top', 'right', 'bottom', 'left'];
  const details = [
    'gap', 'background-color', 'overflow-x', 'overflow-y', 'aspect-ratio',
    ...['top-left', 'top-right', 'bottom-right', 'bottom-left'].map(c => 'border-' + c + '-radius'),
    ...edges.flatMap(side => ['padding-' + side, 'margin-' + side, ...['width', 'style', 'color'].map(k => 'border-' + side + '-' + k)]),
  ];
  const info = (el: CanvasNode): Omit<FrameElementInfo, 'selectors' | 'mixedStyles' | 'isGroup' | 'canGroup' | 'canUngroup' | 'canMoveFirst' | 'canMoveLast'> => {
    const r = el.getBoundingClientRect();
    const shaft = el instanceof SVGSVGElement && (el.dataset.dcLine === 'line' || el.dataset.dcLine === 'arrow')
      ? el.querySelector<SVGPathElement>('path[data-line-shaft]') : null;
    const matrix = shaft?.getScreenCTM();
    const linePoint = (fraction: number) => {
      const point = shaft!.getPointAtLength(shaft!.getTotalLength() * fraction).matrixTransform(matrix!);
      return { x: point.x, y: point.y };
    };
    const cs = getComputedStyle(el);
    const s = el.style;
    const clone = el.cloneNode(true) as CanvasNode;
    restore(clone);
    return {
      selector: selectorOf(el),
      canResizeBox: canResizeBox(el, cs),
      parentLayout: el.parentElement && el.parentElement !== body() ? getComputedStyle(el.parentElement).display : undefined,
      details: Object.fromEntries(details.map(key => [key, cs.getPropertyValue(key)])),
      overrides: details.filter(key => s.getPropertyValue(key)),
      variables: selection.length === 1 ? Object.fromEntries(Array.from(cs).filter(k => k.startsWith('--')).map(k => [k, cs.getPropertyValue(k).trim()])) : undefined,
      breadcrumb: breadcrumbOf(el),
      artboardLine: el instanceof SVGSVGElement && matrix && shaft && matrix.a * matrix.d !== matrix.b * matrix.c ? {
        kind: el.dataset.dcLine === 'arrow' ? 'arrow' : 'line',
        start: linePoint(0), end: linePoint(1), matrix: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f],
        left: parseFloat(cs.left) || 0, top: parseFloat(cs.top) || 0,
        scaleX: parseFloat(cs.width) / el.viewBox.baseVal.width || 1, scaleY: parseFloat(cs.height) / el.viewBox.baseVal.height || 1,
        strokeWidth: parseFloat(cs.strokeWidth) || 0,
        startCap: el.dataset.dcStartCap === 'filled' || el.dataset.dcStartCap === 'open' ? el.dataset.dcStartCap : 'none',
        endCap: el.dataset.dcEndCap === 'none' || el.dataset.dcEndCap === 'open' ? el.dataset.dcEndCap :
          (el.dataset.dcEndCap === 'filled' || el.dataset.dcLine === 'arrow' ? 'filled' : 'none'),
      } : undefined,
      tagName: el.tagName.toLowerCase(),
      id: el.id || '',
      className: typeof el.className === 'string' ? el.className : '',
      text: el.textContent ?? '',
      outerHtml: clone.outerHTML,
      isTextEditable: TEXT_EDITABLE.includes(el.tagName) && el.children.length === 0,
      editingText: editing === el,
      isContainer: isContainer(el),
      hasRichChildren: el.children.length > 0,
      linkTarget: el.getAttribute('data-dc-link') || '',
      href: el.getAttribute('href') || '',
      locked: el.getAttribute('data-dc-locked') === 'true',
      rect: { top: r.top, left: r.left, width: r.width, height: r.height },
      styles: {
        width: s.width || `${Math.round(r.width)}px`,
        height: s.height || `${Math.round(r.height)}px`,
        minHeight: s.minHeight || (cs.minHeight === '0px' ? '' : cs.minHeight),
        position: s.position || cs.position,
        flexGrow: s.flexGrow || cs.flexGrow,
        display: s.display || cs.display,
        listStyleType: cs.listStyleType,
        flexDirection: s.flexDirection || cs.flexDirection,
        gridTemplateColumns: s.gridTemplateColumns || (cs.gridTemplateColumns === 'none' ? '' : cs.gridTemplateColumns),
        gridTemplateRows: s.gridTemplateRows || (cs.gridTemplateRows === 'none' ? '' : cs.gridTemplateRows),
        gap: s.gap || (cs.gap === 'normal' ? '0px' : cs.gap),
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        fontStyle: cs.fontStyle,
        textDecoration: s.textDecoration || cs.textDecorationLine || 'none',
        lineHeight: cs.lineHeight,
        color: hex(cs.color) || '#141413',
        backgroundColor: cs.backgroundColor === 'rgba(0, 0, 0, 0)' && !s.backgroundColor ? '' : hex(cs.backgroundColor),
        paddingTop: s.paddingTop || cs.paddingTop,
        paddingRight: s.paddingRight || cs.paddingRight,
        paddingBottom: s.paddingBottom || cs.paddingBottom,
        paddingLeft: s.paddingLeft || cs.paddingLeft,
        borderRadius: s.borderRadius || cs.borderRadius,
        borderWidth: s.borderWidth || cs.borderTopWidth,
        borderStyle: s.borderStyle || cs.borderTopStyle,
        borderColor: hex(cs.borderTopColor) || '',
        boxShadow: s.boxShadow || (cs.boxShadow === 'none' ? '' : cs.boxShadow),
        backdropFilter: s.backdropFilter || (cs.backdropFilter === 'none' ? '' : cs.backdropFilter),
        textAlign: s.textAlign || cs.textAlign,
        opacity: s.opacity !== '' ? s.opacity : cs.opacity,
        letterSpacing: cs.letterSpacing,
      },
    };
  };

  // Measure each member in document space. The two translation probes map local CSS
  // pixels to that space even when an ancestor is scaled, rotated, or mirrored.
  const documentRect = (node: CanvasNode) => {
    const r = node.getBoundingClientRect();
    return new DOMRect(r.left + scrollX, r.top + scrollY, r.width, r.height);
  };
  const moveInset = (node: CanvasNode, delta: number, start: 'left' | 'top', end: 'right' | 'bottom') => {
    if (!delta) return;
    const computed = getComputedStyle(node);
    const typed = node.computedStyleMap?.();
    const near = typed?.get(start)?.toString() ?? (node.style[start] || computed[start]);
    const far = typed?.get(end)?.toString() ?? (node.style[end] || computed[end]);
    const offset = (value: string, used: string, step: number) => {
      if (value === 'auto' || value.endsWith('px')) return ((parseFloat(used) || 0) + step) + 'px';
      return `calc(${value} + ${step}px)`;
    };
    const nextStart = offset(near, computed[start], delta);
    const nextEnd = offset(far, computed[end], -delta);
    if (near !== 'auto' || far === 'auto') node.style[start] = nextStart;
    if (far !== 'auto') node.style[end] = nextEnd;
  };
  const captureScale = (nodes: CanvasNode[]) => {
    const members = nodes.filter(n => !nodes.some(p => p !== n && p.contains(n))).map(node => ({
      node, rect: documentRect(node), style: node.getAttribute('style'),
    }));
    const left = Math.min(...members.map(m => m.rect.left));
    const top = Math.min(...members.map(m => m.rect.top));
    const width = Math.max(...members.map(m => m.rect.right)) - left;
    const height = Math.max(...members.map(m => m.rect.bottom)) - top;
    const captured = members.map(m => {
      const { node } = m;
      node.setAttribute('data-dc-scaling', '');
      const computed = getComputedStyle(node);
      if (computed.display === 'inline') node.style.display = 'inline-block';
      const original = node.style.transform || computed.transform;
      const prefix = original === 'none' ? '' : original;
      const offset = (x: number, y: number) => {
        node.style.transform = x || y ? `${prefix} translate(${x}px, ${y}px)` : prefix;
      };
      offset(0, 0);
      const origin = documentRect(node);
      offset(1, 0);
      const unitX = documentRect(node);
      offset(0, 1);
      const unitY = documentRect(node);
      offset(0, 0);
      return { ...m, prefix, xx: unitX.left - origin.left, xy: unitX.top - origin.top,
        yx: unitY.left - origin.left, yy: unitY.top - origin.top };
    });
    return { members: captured, left, top, width, height };
  };
  let scalePreview: ReturnType<typeof captureScale> | null = null;
  type TransformMember = ReturnType<typeof captureScale>['members'][number];
  const placeMember = (m: TransformMember, dx: number, dy: number, scale: string) => {
    const det = m.xx * m.yy - m.xy * m.yx;
    if (Math.abs(det) < 1e-8) return;
    const x = (m.yy * dx - m.yx * dy) / det;
    const y = (m.xx * dy - m.xy * dx) / det;
    m.node.style.transform = `${m.prefix} translate(${x}px, ${y}px) ${scale}`;
  };
  let spaceHeld = false;
  const scaleFactors = (el: CanvasNode) => {
    const values = getComputedStyle(el).scale.split(/\s+/);
    const factor = (v?: string) => !v || v === 'none' ? 1 : parseFloat(v) / (v.endsWith('%') ? 100 : 1);
    return [factor(values[0]), factor(values[1] || values[0])];
  };
  const restoreTransform = (members: TransformMember[]) => {
    for (const { node, style } of members) {
      if (style == null) node.removeAttribute('style');
      else node.setAttribute('style', style);
      node.removeAttribute('data-dc-scaling');
    }
  };
  const cancelScale = () => {
    if (scalePreview) restoreTransform(scalePreview.members);
    scalePreview = null;
  };
  const inDocumentOrder = (elements: CanvasNode[]) => [...elements].sort((a, b) =>
    a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
  );

  // Group membership is independent of DOM ancestry. This preserves every parent's flex,
  // grid, inherited styles and reading order, including groups spanning separate sections.
  const groupIds = (el: Element) => el.getAttribute('data-dc-groups')?.split(' ').filter(Boolean) ?? [];
  const groupMembers = (id: string) => Array.from(body().querySelectorAll<CanvasNode>(`[data-dc-groups~="${CSS.escape(id)}"]`));
  const groupOfTarget = (el: CanvasNode) => {
    let ids: string[] = [];
    for (let node: CanvasNode | null = el; node && node !== body(); node = node.parentElement) {
      if (node.hasAttribute('data-dc-groups')) ids = groupIds(node);
    }
    return ids.length ? groupMembers(ids[ids.length - 1]) : [el];
  };

  const slotFor = (node: CanvasNode) => {
    const id = node.getAttribute('data-dc-origin');
    return id ? body().querySelector<HTMLElement>(`[data-dc-slot="${CSS.escape(id)}"]`) : null;
  };
  const removeWithSlots = (node: CanvasNode) => {
    const members = [node, ...node.querySelectorAll<CanvasNode>('[data-dc-origin]')];
    node.remove();
    for (const member of members) {
      const slot = slotFor(member);
      const id = member.dataset.dcOrigin;
      if (slot && id && !body().querySelector(`[data-dc-origin="${CSS.escape(id)}"]`)) removeWithSlots(slot);
    }
  };
  const prepareCopies = (copies: CanvasNode[]) => {
    // Pasted elements belong at their new position. Only originals can return to their slots.
    for (const copy of copies) {
      copy.removeAttribute('data-dc-origin');
      copy.querySelectorAll('[data-dc-origin]').forEach((child) => child.removeAttribute('data-dc-origin'));
      copy.querySelectorAll('[data-dc-slot]').forEach((slot) => slot.remove());
    }
    renewGroupIds(copies);
  };

  // The regular fragment remains responsive in its own artboard. The portable
  // fragment also carries the resolved appearance of descendants into a different stylesheet.
  const copyAppearance = (original: CanvasNode, copy: CanvasNode) => {
    const originals = [original, ...Array.from(original.querySelectorAll('*'))];
    const copies = [copy, ...Array.from(copy.querySelectorAll('*'))];
    const localFragment = document.baseURI.split('#')[0] + '#';
    originals.forEach((node, index) => {
      const destination = copies[index];
      if (!(destination instanceof HTMLElement || destination instanceof SVGElement)) return;
      const style = getComputedStyle(node);
      for (const prop of style) {
        if (!prop.startsWith('-') && !prop.startsWith('animation') && !prop.startsWith('transition') && prop !== 'cursor') {
          destination.style.setProperty(prop, style.getPropertyValue(prop).replaceAll(localFragment, '#'));
        }
      }
      // Preserve auto/percentage dimensions for a normal-flow paste. CSSOM's
      // getComputedStyle resolves them to pixels, which would freeze line wrapping.
      const typed = node.computedStyleMap?.();
      for (const prop of ['width', 'height', 'inline-size', 'block-size']) {
        const value = typed?.get(prop);
        if (value) destination.style.setProperty(prop, value.toString());
      }
    });
  };
  const copyElement = (original: CanvasNode): CopiedElement => {
    const copy = original.cloneNode(true) as CanvasNode;
    restore(copy);
    const html = copy.outerHTML;
    copyAppearance(original, copy);
    const { left, top, width, height } = documentRect(original);
    return { html, styledHtml: copy.outerHTML, svg: svgFor([original]) ?? undefined, rect: { left, top, width, height } };
  };

  const wrapAcrossParents = (nodes: CanvasNode[], layout: string) => {
    const measured = nodes.map((node) => {
      const cs = getComputedStyle(node);
      const rect = documentRect(node);
      const slot = document.createElement(node.tagName);
      const id = crypto.randomUUID();
      slot.setAttribute('data-dc-slot', id);
      slot.setAttribute('aria-hidden', 'true');
      slot.inert = true;
      slot.setAttribute('class', node.getAttribute('class') || '');
      // Keep each surrounding layout's box while the real member participates in its new layout.
      for (const prop of ['display', 'position', 'inset', 'margin', 'order', 'align-self', 'justify-self', 'vertical-align', 'float', 'flex', 'grid-area', 'transform']) {
        slot.style.setProperty(prop, cs.getPropertyValue(prop));
      }
      if (cs.display === 'inline') slot.style.display = 'inline-block';
      // Resolved CSS sizes retain subpixels and exclude ancestor transforms.
      slot.style.boxSizing = cs.boxSizing;
      slot.style.padding = cs.padding;
      slot.style.borderStyle = cs.borderStyle;
      slot.style.borderWidth = cs.borderWidth;
      slot.style.width = cs.width.endsWith('px') ? cs.width : rect.width + 'px';
      slot.style.height = cs.height.endsWith('px') ? cs.height : rect.height + 'px';
      slot.style.setProperty('visibility', 'hidden', 'important');
      slot.style.setProperty('pointer-events', 'none', 'important');
      const appearance = new Map(['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'color', 'text-align', 'direction']
        .map((key) => [key, cs.getPropertyValue(key)]));
      if (cs.position === 'absolute' || cs.position === 'fixed') appearance.set('position', 'static');
      return { node, id, rect, slot, appearance };
    });
    const wrapper = document.createElement('div');
    wrapper.style.display = layout;
    wrapper.style.position = 'absolute';
    wrapper.style.alignItems = 'start';
    const left = Math.min(...measured.map(({ rect }) => rect.left));
    const top = Math.min(...measured.map(({ rect }) => rect.top));
    const width = Math.max(...measured.map(({ rect }) => rect.right)) - left;
    wrapper.style.width = width + 'px';
    const sameRow = measured.every(({ rect }) => rect.top < measured[0].rect.bottom && rect.bottom > measured[0].rect.top);
    if (layout === 'flex' && !sameRow) wrapper.style.flexDirection = 'column';
    if (layout === 'grid' && sameRow) wrapper.style.gridTemplateColumns = `repeat(${nodes.length}, minmax(0, 1fr))`;
    wrapper.style.left = '0';
    wrapper.style.top = '0';
    body().append(wrapper);
    const origin = documentRect(wrapper);
    wrapper.style.left = left - origin.left + 'px';
    wrapper.style.top = top - origin.top + 'px';
    for (const { node, id, slot, appearance } of measured) {
      node.before(slot);
      if (node.dataset.dcOrigin) slot.dataset.dcOrigin = node.dataset.dcOrigin;
      node.dataset.dcOrigin = id;
      wrapper.append(node);
      const changed: Record<string, [string, string, string]> = {};
      const cs = getComputedStyle(node);
      slot.toggleAttribute('data-dc-no-style', !node.hasAttribute('style'));
      for (const [key, value] of appearance) {
        if (value === cs.getPropertyValue(key)) continue;
        changed[key] = [node.style.getPropertyValue(key), node.style.getPropertyPriority(key), value];
        node.style.setProperty(key, value);
      }
      if (Object.keys(changed).length) slot.dataset.dcStyles = JSON.stringify(changed);
    }
    return wrapper;
  };
  const renewGroupIds = (copies: CanvasNode[]) => {
    const ids = new Map<string, string>();
    for (const copy of copies) {
      for (const node of [copy, ...copy.querySelectorAll('[data-dc-groups]')]) {
        const groups = groupIds(node);
        if (!groups.length) continue;
        const replacements = groups.map((id) => {
          if (!ids.has(id)) ids.set(id, crypto.randomUUID());
          return ids.get(id)!;
        });
        node.setAttribute('data-dc-groups', replacements.join(' '));
      }
    }
  };

  const canUnwrap = (node: CanvasNode) => node instanceof HTMLElement &&
    (node.children.length > 0 || Boolean(node.textContent?.trim()));
  // Source order is local to each parent. Ignore indentation and editor slots,
  // but count text nodes: moving an inline span past bare text changes the line.
  const canMove = (nodes: CanvasNode[], edge: 'first' | 'last') => {
    const selected = new Set<Node>(nodes);
    const direction = edge === 'first' ? 'previousSibling' : 'nextSibling';
    return nodes.some(node => {
      for (let sibling = node[direction]; sibling; sibling = sibling[direction]) {
        if (sibling.nodeType === Node.TEXT_NODE && sibling.textContent?.trim()) return true;
        if (sibling instanceof Element && !sibling.matches('style,script,template,[data-dc-slot]')) {
          return !selected.has(sibling);
        }
      }
      return false;
    });
  };

  // CSS colors can only describe unobstructed text. A null result asks the
  // picker to defer to the reviewer instead of guessing from a single pixel.
  const textContrast = (el: CanvasNode): TextContrast | null => {
    // A hard line break adds no differently styled glyphs.
    if (!(el instanceof HTMLElement) || Array.from(el.children).some(child => child.tagName !== 'BR')) return null;
    const style = getComputedStyle(el);
    if (style.textShadow !== 'none' || style.webkitTextFillColor !== style.color || parseFloat(style.webkitTextStrokeWidth)) return null;
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    if (!text.width || !text.height) return null;
    const backgrounds: string[] = [];
    let opaque = false;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const cs = getComputedStyle(node);
      if (cs.opacity !== '1' || cs.mixBlendMode !== 'normal' || cs.filter !== 'none' ||
          cs.backdropFilter !== 'none' || cs.maskImage !== 'none' || cs.boxShadow.includes('inset') ||
          ['::before', '::after'].some(pseudo => getComputedStyle(node!, pseudo).content !== 'none')) return null;
      // Hit testing alone misses decorative siblings with pointer-events:none.
      for (const other of node.parentElement?.children ?? []) {
        if (other === node) continue;
        const box = other.getBoundingClientRect();
        if (box.width && box.height && box.left < text.right && box.right > text.left &&
            box.top < text.bottom && box.bottom > text.top) return null;
      }
      if (opaque) continue;
      if (cs.backgroundImage !== 'none' || cs.backgroundClip === 'text') return null;
      const color = hex(cs.backgroundColor);
      if (!/^#[\da-f]{6}([\da-f]{2})?$/i.test(color)) return null;
      if (color.length === 9 && color.endsWith('00')) continue;
      backgrounds.push(color);
      opaque = color.length === 7;
    }
    const size = parseFloat(style.fontSize);
    return { backgrounds, large: size >= 24 || (size >= 14 * 96 / 72 && Number(style.fontWeight) >= 700) };
  };

  const currentInfo = (): FrameElementInfo | null => {
    const nodes = selection.filter((node) => node.isConnected);
    if (!nodes.length) return null;
    const items = nodes.map(info);
    const primary = items[items.length - 1];
    const topGroup = groupIds(nodes[0]).at(-1);
    const result: FrameElementInfo = {
      ...primary,
      styles: items[0].styles,
      selectors: items.map((item) => item.selector),
      memberRects: items.length > 1 ? items.map(item => item.rect) : undefined,
      mixedStyles: [],
      isGroup: Boolean(topGroup && nodes.every((node) => groupIds(node).at(-1) === topGroup) && groupMembers(topGroup).length === nodes.length),
      canMoveFirst: canMove(nodes, 'first'),
      canMoveLast: canMove(nodes, 'last'),
      canGroup: true,
      canUngroup: Boolean(topGroup) || nodes.some(canUnwrap),
    };
    if (items.length === 1) {
      if (!result.isContainer && result.text.trim()) result.textContrast = textContrast(nodes[0]);
      return result;
    }
    result.canResizeBox = false;
    result.mixedStyles = Object.keys(primary.styles).filter((key) => items.some((item) => item.styles[key] !== primary.styles[key]));
    result.mixedStyles.push(...details.filter(key => items.some(item => item.details?.[key] !== primary.details?.[key])));
    result.overrides = Array.from(new Set(items.flatMap(item => item.overrides || [])));
    const left = Math.min(...items.map(({ rect }) => rect.left));
    const top = Math.min(...items.map(({ rect }) => rect.top));
    result.rect = {
      left, top,
      width: Math.max(...items.map(({ rect }) => rect.left + rect.width)) - left,
      height: Math.max(...items.map(({ rect }) => rect.top + rect.height)) - top,
    };
    const byNode = new Map(nodes.map((node, i) => [node, items[i]]));
    const ordered = inDocumentOrder(nodes).map((node) => byNode.get(node)!);
    result.outerHtml = ordered.map((item) => item.outerHtml).join('\n');
    result.artboardLine = undefined;
    result.text = ordered.map((item) => item.text).join('\n');
    result.isTextEditable = false;
    result.isContainer = items.some((item) => item.isContainer);
    result.locked = items.some((item) => item.locked);
    return result;
  };

  const markSelected = (nodes: CanvasNode[]) => {
    for (const node of selection) node.removeAttribute('data-dc-sel');
    selection = nodes;
    for (const node of nodes) node.setAttribute('data-dc-sel', 'true');
  };

  const select = (nodes: CanvasNode[]) => {
    cancelBoxResize();
    cancelScale();
    markSelected(nodes);
    post('select', { info: currentInfo() });
  };

  const selectTarget = (el: CanvasNode, toggle: boolean) => {
    const targets = groupOfTarget(el);
    if (!toggle) { select(targets); return; }
    // A parent and its descendants form one editable unit. Keep the most recent target.
    if (targets.every((target) => selection.includes(target))) select(selection.filter((node) => !targets.includes(node)));
    else select([...selection.filter((node) => !targets.some((target) => node.contains(target) || target.contains(node))), ...targets]);
  };

  // Keep the actual node while editing. Re-querying an nth-of-type selector
  // after deleting the node can incorrectly attach the pin to its next sibling.
  let watched: { id: string; node: Element | null }[] = [];
  const watchComments = (targets: CommentTarget[]) => {
    watched = targets.map(({ id, selector, tagName }) => {
      let node: Element | null = null;
      try {
        const hits = body().querySelectorAll(selector);
        if (hits.length === 1 && (!tagName || hits[0].localName === tagName.toLowerCase())) node = hits[0];
      } catch { /* A selector saved by an earlier version can be invalid. */ }
      return { id, node };
    });
  };
  const commentPositions = (): CommentPosition[] => watched.map(({ id, node }) => {
    if (!node?.isConnected) return { id, point: null };
    const r = node.getBoundingClientRect();
    return { id, selector: selectorOf(node), point: { x: r.left + r.width / 2, y: r.top + r.height / 2 } };
  });
  const edited = (editGroup?: number) => {
    post('edited', { editGroup, bodyHtml: serializeBody(), tree: buildTree(), info: currentInfo(), positions: commentPositions() });
  };

  // Inset probes account for rotated or scaled containing blocks. Always apply the
  // total drag to the original style so percentages and opposite anchors survive.
  const prepareInsetMove = (node: CanvasNode) => {
    const style = node.getAttribute('style');
    const makeRelative = getComputedStyle(node).position === 'static';
    const reset = () => {
      if (style === null) {
        node.removeAttribute('style');
      } else {
        node.setAttribute('style', style);
      }
    };
    const enablePosition = () => {
      if (makeRelative) {
        node.style.position = 'relative';
        node.style.inset = 'auto';
      }
    };
    const start = () => {
      reset();
      enablePosition();
    };
    node.setAttribute('data-dc-scaling', '');
    start();
    const origin = documentRect(node);
    moveInset(node, 100, 'left', 'right');
    const horizontal = documentRect(node);
    start();
    moveInset(node, 100, 'top', 'bottom');
    const vertical = documentRect(node);
    reset();
    const inverse = new DOMMatrix([
      (horizontal.left - origin.left) / 100, (horizontal.top - origin.top) / 100,
      (vertical.left - origin.left) / 100, (vertical.top - origin.top) / 100, 0, 0,
    ]).inverse();
    const translate = (dx: number, dy: number) => {
      const point = new DOMPoint(dx, dy).matrixTransform(inverse);
      if (Number.isFinite(point.x) && Number.isFinite(point.y)) {
        moveInset(node, point.x, 'left', 'right');
        moveInset(node, point.y, 'top', 'bottom');
      }
    };
    return {
      reset,
      translate(dx: number, dy: number) {
        enablePosition();
        translate(dx, dy);
      },
      move(dx: number, dy: number) {
        start();
        translate(dx, dy);
      },
    };
  };

  const beginBoxResize = (node: CanvasNode) => {
    const origin = documentRect(node);
    const move = prepareInsetMove(node);
    const cs = getComputedStyle(node);
    const width = parseFloat(cs.width);
    const height = parseFloat(cs.height);
    const borderWidth = node instanceof HTMLElement ? node.offsetWidth : width;
    const borderHeight = node instanceof HTMLElement ? node.offsetHeight : height;
    const parentStyle = node.parentElement ? getComputedStyle(node.parentElement) : null;
    const flexItem = (parentStyle?.display === 'flex' || parentStyle?.display === 'inline-flex') && cs.position !== 'absolute' && cs.position !== 'fixed';
    const flexMainAxis = flexItem ? (parentStyle.flexDirection.startsWith('column') ? 'height' : 'width') : null;
    const symbol = canEditText(node) && graphicOwner(node) === node && /^\p{Symbol}\uFE0F?$/u.test(node.textContent?.trim() || '');
    const [scaleX, scaleY] = scaleFactors(node);
    const apply = ({ xFactor, yFactor, fromLeft, fromTop }: BoxResize) => {
      move.reset();
      if (symbol) {
        node.style.scale = `${scaleX * xFactor} ${scaleY * yFactor}`;
      } else {
        // A resized flex item has an explicit size on the dragged main axis.
        if ((flexMainAxis === 'width' && xFactor !== 1) || (flexMainAxis === 'height' && yFactor !== 1)) {
          node.style.flex = 'none';
        }
        // Keep the font size. Change only the dragged dimension so text can reflow.
        const setSize = (axis: 'width' | 'height', requested: number) => {
          const size = Math.max(1, requested);
          node.style.setProperty(axis, size + 'px');
          // A template's min/max size can otherwise pin a handle in place.
          const used = parseFloat(cs[axis]);
          if (used > size + 0.5) {
            node.style.setProperty('min-' + axis, size + 'px');
          } else if (used < size - 0.5) {
            node.style.setProperty('max-' + axis, size + 'px');
          }
        };
        if (xFactor !== 1 && Number.isFinite(width) && borderWidth > 0) {
          setSize('width', width + (xFactor - 1) * borderWidth);
        }
        if (yFactor !== 1 && Number.isFinite(height) && borderHeight > 0) {
          setSize('height', height + (yFactor - 1) * borderHeight);
        }
        // Writing this axis is only necessary if the resize also changed it through reflow.
        if (xFactor === 1 && Math.abs(parseFloat(cs.width) - width) > 0.5) {
          setSize('width', width);
        }
        if (yFactor === 1 && Math.abs(parseFloat(cs.height) - height) > 0.5) {
          setSize('height', height);
        }
      }
      const next = documentRect(node);
      const dx = fromLeft ? origin.right - next.right : origin.left - next.left;
      const dy = fromTop ? origin.bottom - next.bottom : origin.top - next.top;
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        move.translate(dx, dy);
      }
    };
    return { node, apply, reset: move.reset };
  };
  let boxResize: ReturnType<typeof beginBoxResize> | null = null;
  const cancelBoxResize = () => {
    if (boxResize) {
      boxResize.reset();
      boxResize.node.removeAttribute('data-dc-scaling');
      boxResize = null;
    }
  };
  const prepareElementMove = (node: CanvasNode) => {
    const { display, position } = getComputedStyle(node);
    // Relative insets keep inline text fragments in their original line boxes.
    if (position === 'absolute' || position === 'fixed' || (node instanceof HTMLElement && display === 'inline')) {
      return prepareInsetMove(node);
    }
    // Keep grid and flex slots in place, including when their ancestors are transformed.
    const { members } = captureScale([node]);
    return {
      reset: () => restoreTransform(members),
      move: (dx: number, dy: number) => placeMember(members[0], dx, dy, ''),
    };
  };
  let elementDrag: { pointer: number; x: number; y: number; nodes: CanvasNode[]; native: boolean;
    preview?: ReturnType<typeof prepareElementMove>[] } | null = null;
  let suppressDragClick = false;
  const finishElementDrag = (commit: boolean) => {
    const drag = elementDrag;
    elementDrag = null;
    if (drag?.native) {
      post('elementDrag', { phase: 'end', pointer: drag.pointer });
    }
    if (!drag?.preview) {
      return;
    }
    suppressDragClick = true;
    if (!commit) {
      for (const preview of drag.preview) {
        preview.reset();
      }
    }
    for (const node of drag.nodes) {
      node.removeAttribute('data-dc-scaling');
    }
    if (commit) {
      edited();
    } else {
      post('select', { info: currentInfo() });
    }
  };

  const startElementDrag = (hit: CanvasNode, pointer: number, x: number, y: number, native = false) => {
    if (hit.closest('[data-dc-locked="true"]') || editing?.contains(hit)) {
      return false;
    }
    const target = targetForSelection(hit);
    const nodes = selection.includes(target) ? selection : groupOfTarget(target);
    if (nodes.some(node => node.closest('[data-dc-locked="true"]'))) {
      return false;
    }
    elementDrag = { pointer, x, y, native, nodes: nodes.filter(node => !nodes.some(parent => parent !== node && parent.contains(node))) };
    if (native) {
      post('elementDrag', { phase: 'start', pointer });
    }
    return true;
  };

  const moveElementDrag = (pointer: number, x: number, y: number) => {
    const drag = elementDrag;
    if (!drag || drag.pointer !== pointer) {
      return false;
    }
    const dx = x - drag.x, dy = y - drag.y;
    if (!drag.preview && Math.hypot(dx, dy) >= 3) {
      cancelBoxResize();
      cancelScale();
      markSelected(drag.nodes);
      drag.preview = drag.nodes.map(prepareElementMove);
    }
    for (const preview of drag.preview ?? []) {
      preview.move(dx, dy);
    }
    measureSelection();
    return true;
  };

  const clearMarkers = () => {
    cancelBoxResize();
    finishElementDrag(false);
    cancelScale();
    if (editing) editing.blur();
    markSelected([]);
    if (hovered) hovered.removeAttribute('data-dc-hover');
    hovered = null;
  };

  const startEdit = (el: CanvasNode) => {
    if (!(el instanceof HTMLElement)) return;
    if (el.getAttribute('data-dc-locked') === 'true') return;
    if (editing && editing !== el) editing.blur();
    if (editing === el) return;
    el.setAttribute('data-dc-editing', '');
    for (const [name, value] of Object.entries({ contenteditable: 'true', role: 'textbox', 'aria-label': 'Edit text' })) {
      const original = el.getAttribute(name);
      if (original !== null) el.setAttribute('data-dc-orig-' + name, original);
      el.setAttribute(name, value);
    }
    editing = el;
    const before = el.innerHTML;
    const onKey = (ke: KeyboardEvent) => {
      if (ke.key !== 'Escape' || ke.isComposing || ke.keyCode === 229) return;
      ke.preventDefault();
      ke.stopPropagation();
      el.blur();
    };
    const onBlur = () => {
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('keydown', onKey);
      el.removeEventListener('input', measureSelection);
      if (editing === el) editing = null;
      restoreTextEdit(el);
      window.getSelection()?.removeAllRanges();
      if (restoring) return;
      if (el.innerHTML !== before) edited();
      else post('select', { info: currentInfo() });
    };
    el.addEventListener('blur', onBlur);
    el.addEventListener('keydown', onKey);
    el.addEventListener('input', measureSelection);
    el.focus({ preventScroll: true });
    window.getSelection()?.selectAllChildren(el);
    post('select', { info: currentInfo() });
  };

  const setMode = (next: ArtboardMode) => {
    if (next !== 'inspect') clearMarkers();
    mode = next;
    root.setAttribute('data-dc-mode', mode);
  };

  const insertText = (target: Element, x: number, y: number) => {
    let parent = pick(target) || body();
    // Replaced elements and form controls cannot display an editable child.
    while (parent.matches('img,input,textarea,select,option,canvas,video,audio,iframe,br,hr,picture,svg')) {
      parent = parent.parentElement || body();
    }
    if (parent.closest('[data-dc-locked="true"]')) return;
    const parentStyle = getComputedStyle(parent);
    if (parentStyle.position === 'static') parent.style.position = 'relative';
    // A div inside a paragraph closes the paragraph when the saved HTML is reopened.
    const el = document.createElement(parent.closest('p') ? 'span' : 'div');
    el.textContent = 'Your text here';
    el.style.cssText = 'font-size:16px;line-height:1;position:absolute;left:0;top:0;';
    el.style.fontFamily = parentStyle.fontFamily;
    parent.append(el);
    // Measure in the frame's viewport. The containing block can be scrolled,
    // transformed, or several ancestors above the element receiving the text.
    const origin = el.getBoundingClientRect();
    el.style.left = '100px';
    const horizontal = el.getBoundingClientRect();
    el.style.left = '0';
    el.style.top = '100px';
    const vertical = el.getBoundingClientRect();
    const basis = new DOMMatrix([
      (horizontal.left - origin.left) / 100, (horizontal.top - origin.top) / 100,
      (vertical.left - origin.left) / 100, (vertical.top - origin.top) / 100,
      origin.left, origin.top,
    ]);
    const point = new DOMPoint(x, y).matrixTransform(basis.inverse());
    el.style.left = `${point.x}px`;
    el.style.top = `${point.y}px`;
    setMode('inspect');
    markSelected([el]);
    startEdit(el);
    edited();
  };

  const applyTweaks = (block: string | null, attrs: Record<string, string>, removed: string[]) => {
    if (block !== null) {
      const style = Array.from(document.querySelectorAll('style')).find((st) => EDITMODE.test(st.textContent || ''));
      if (style) style.textContent = (style.textContent || '').replace(EDITMODE, () => block);
    }
    const b = body();
    if (b) {
      for (const k of removed) b.removeAttribute(k);
      for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
    }
    post('theme', { theme: readTheme() });
    if (selection.length) post('select', { info: currentInfo() });
  };

  const run = (name: FrameCommand['name'], args: unknown[]) => {
    finishElementDrag(false);
    if (name !== 'resizeBox') {
      cancelBoxResize();
    }
    const el = selection[selection.length - 1];
    const parentEl = el?.parentElement;
    if (selection.some((node) => node.getAttribute('data-dc-locked') === 'true') && !['select', 'selectParent', 'selectSiblings', 'paste', 'copyElements'].includes(name) && !(name === 'updateAttribute' && args[0] === 'data-dc-locked')) return;
    if (name !== 'scale') cancelScale();
    switch (name) {
      case 'resizeBox': {
        const [resize, phase] = args as [BoxResize, ResizePhase];
        if (phase === 'cancel' || (resize.xFactor === 1 && resize.yFactor === 1)) {
          cancelBoxResize();
          measureSelection();
          return;
        }
        if (selection.length !== 1 || !el || editing || !canResizeBox(el) ||
            !Number.isFinite(resize.xFactor) || resize.xFactor <= 0 || !Number.isFinite(resize.yFactor) || resize.yFactor <= 0) {
          return;
        }
        boxResize ??= beginBoxResize(el);
        boxResize.apply(resize);
        if (phase === 'commit') {
          el.removeAttribute('data-dc-scaling');
          boxResize = null;
          edited();
        } else {
          measureSelection();
        }
        return;
      }
      case 'reshapeLine': {
        const [selector, geometry, commit] = args as [string, ReturnType<typeof artboardLineGeometry>, boolean];
        if (selection.length !== 1 || !(el instanceof SVGSVGElement) || selectorOf(el) !== selector ||
            !el.querySelector('path[data-line-shaft]')) return;
        setLineGeometry(el, geometry);
        if (commit) edited();
        else post('select', { info: currentInfo() });
        return;
      }
      case 'updateStyle': {
        if (!el) return;
        for (const node of selection) {
          for (const [property, value] of Object.entries(args[0] as Record<string, string>)) {
            if (property.includes('-')) node.style.setProperty(property, value);
            else Object.assign(node.style, { [property]: value });
          }
        }
        edited(typeof args[1] === 'number' ? args[1] : undefined);
        return;
      }
      case 'updateText': {
        if (selection.length !== 1 || el.children.length > 0) return;
        el.textContent = String(args[0]);
        edited();
        return;
      }
      case 'updateAttribute': {
        if (!el) return;
        const [attr, value] = args as [string, string | null];
        if (selection.length > 1 && attr !== 'data-dc-locked') return;
        for (const node of selection) {
          if (value === null || value === '') node.removeAttribute(attr);
          else node.setAttribute(attr, value);
        }
        edited();
        return;
      }
      case 'replaceOuterHtml': {
        if (selection.length !== 1 || !parentEl) return;
        const tpl = document.createElement('template');
        tpl.innerHTML = String(args[0]).trim();
        const replacement = tpl.content.firstElementChild;
        if (!isCanvasNode(replacement)) return;
        if (el.dataset.dcOrigin) {
          replacement.dataset.dcOrigin = el.dataset.dcOrigin;
          el.removeAttribute('data-dc-origin');
        }
        el.before(replacement);
        removeWithSlots(el);
        markSelected([replacement]);
        edited();
        return;
      }
      case 'select': {
        const [value, clearIfMissing, toggle] = args as [string | string[], boolean, boolean?];
        const nodes: CanvasNode[] = [];
        for (const selector of Array.isArray(value) ? value : [value]) {
          if (!selector) continue;
          try {
            const node = pick(body().querySelector(selector));
            if (isCanvasNode(node) && !nodes.some((n) => n.contains(node) || node.contains(n))) nodes.push(node);
          } catch { /* A selector can become invalid after an external edit. */ }
        }
        if (typeof value === 'string' && nodes.length === 1) selectTarget(nodes[0], Boolean(toggle));
        else if (nodes.length || clearIfMissing) select(nodes);
        return;
      }
      case 'selectParent': {
        if (!el || !parentEl || parentEl === body()) return;
        select([parentEl]);
        return;
      }
      case 'selectSiblings': {
        if (!parentEl) return;
        select(visibleChildren(parentEl));
        return;
      }
      case 'duplicate': {
        if (!el || !parentEl) return;
        const copies = selection.map((original) => {
          const copy = original.cloneNode(true) as CanvasNode;
          for (const node of [copy, ...copy.querySelectorAll('*')]) {
            node.removeAttribute('data-dc-sel');
            node.removeAttribute('data-dc-hover');
            restoreTextEdit(node);
          }
          // ID selectors will stop matching after the copy receives its own IDs.
          if (copy.id || copy.querySelector('[id]')) copyAppearance(original, copy);
          return copy;
        });
        renewIds(copies);
        copies.forEach((copy, i) => selection[i].after(copy));
        prepareCopies(copies);
        markSelected(copies);
        edited();
        return;
      }
      case 'copyElements': {
        const nodes = inDocumentOrder(selection);
        post('copiedElements', { request: args[0], items: nodes.map(copyElement) });
        if (args[1] && nodes.length && !nodes.some(node => node.closest('[data-dc-locked="true"]'))) {
          for (const node of nodes) removeWithSlots(node);
          markSelected([]);
          edited();
        }
        return;
      }
      case 'paste': {
        const [html, selectors] = args as [string, string[]];
        const anchor = selectors.length ? body().querySelector(selectors.at(-1)!) : null;
        if ((selectors.length && !anchor) || anchor?.closest('[data-dc-locked="true"]')) return;
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        const pasted = Array.from(tpl.content.children).filter(isCanvasNode);
        if (!pasted.length) return;
        prepareCopies(pasted);
        if (anchor) anchor.after(tpl.content);
        else body().append(tpl.content);
        markSelected(pasted);
        edited();
        return;
      }
      case 'move': {
        const edge = args[0] === 'first' ? 'first' : 'last';
        if (!el || !parentEl || !canMove(selection, edge)) return;
        const ordered = inDocumentOrder(selection);
        if (args[0] === 'first') for (const node of ordered.reverse()) node.parentElement!.prepend(node);
        else for (const node of ordered) node.parentElement!.append(node);
        edited();
        return;
      }
      case 'nudge': {
        const [dx, dy, editGroup] = args as [number, number, number?];
        if ((!dx && !dy) || !selection.length || selection.some(node => node.closest('[data-dc-locked="true"]'))) return;
        const forwards = (dx || dy) > 0;
        const ordered = inDocumentOrder(selection);
        if (forwards) ordered.reverse();
        let changed = false;
        for (const node of ordered) {
          const position = getComputedStyle(node).position;
          if (position === 'absolute' || position === 'fixed') {
            moveInset(node, dx, 'left', 'right');
            moveInset(node, dy, 'top', 'bottom');
            changed = true;
            continue;
          }
          const direction = forwards ? 'nextElementSibling' : 'previousElementSibling';
          let sibling = node[direction];
          while (sibling?.matches('style,script,template,[hidden],[data-dc-slot]')) sibling = sibling[direction];
          if (!isCanvasNode(sibling) || selection.includes(sibling)) continue;
          if (forwards) sibling.after(node);
          else sibling.before(node);
          changed = true;
        }
        if (changed) edited(editGroup);
        return;
      }
      case 'wrap': {
        if (args[0] === 'group' && el) {
          const id = crypto.randomUUID();
          for (const node of selection) node.setAttribute('data-dc-groups', [...groupIds(node), id].join(' '));
          edited();
          return;
        }
        if (!el || !parentEl) return;
        const ordered = inDocumentOrder(selection);
        if (ordered.some((node) => node.parentElement !== parentEl)) {
          markSelected([wrapAcrossParents(ordered, String(args[0]))]);
          edited();
          return;
        }
        const wrapper = document.createElement(parentEl.closest('p, h1, h2, h3, h4, h5, h6, button, span, a, label') ? 'span' : 'div');
        wrapper.style.display = String(args[0]);
        // Move whitespace between adjacent selected siblings with them, preserving inline word spacing.
        const contents: Node[] = [];
        ordered.forEach((node, index) => {
          contents.push(node);
          if (node.nextElementSibling !== ordered[index + 1]) return;
          for (let text = node.nextSibling; text && text !== ordered[index + 1]; text = text.nextSibling) contents.push(text);
        });
        parentEl.insertBefore(wrapper, ordered[0]);
        wrapper.append(...contents);
        markSelected([wrapper]);
        edited();
        return;
      }
      case 'ungroup': {
        const groups = new Set(selection.map((node) => groupIds(node).pop()).filter((id): id is string => Boolean(id)));
        if (groups.size) {
          for (const id of groups) for (const node of groupMembers(id)) {
            const ids = groupIds(node).filter((value) => value !== id);
            if (ids.length) node.setAttribute('data-dc-groups', ids.join(' '));
            else node.removeAttribute('data-dc-groups');
          }
          edited();
          return;
        }
        if (!el) return;
        if (!selection.some(canUnwrap)) return;
        const children: CanvasNode[] = [];
        for (const node of inDocumentOrder(selection)) {
          if (!canUnwrap(node)) { children.push(node); continue; }
          // Bare text survives ungrouping. Keep a neutral inline element so the
          // released text can still be selected, repositioned and edited.
          for (const text of Array.from(node.childNodes)) {
            if (text.nodeType !== Node.TEXT_NODE || !text.textContent?.trim()) continue;
            const inline = document.createElement('span');
            text.replaceWith(inline);
            inline.append(text);
          }
          children.push(...Array.from(node.children).filter(isCanvasNode));
          for (const child of Array.from(node.children)) {
            if (!isCanvasNode(child)) continue;
            const slot = slotFor(child);
            if (!slot) continue;
            if (slot.dataset.dcStyles) {
              try {
                const changed: Record<string, [string, string, string]> = JSON.parse(slot.dataset.dcStyles);
                for (const [key, [before, priority, temporary]] of Object.entries(changed)) {
                  if (child.style.getPropertyValue(key) === temporary) child.style.setProperty(key, before, priority);
                }
                if (slot.hasAttribute('data-dc-no-style') && !child.style.cssText) child.removeAttribute('style');
              } catch { /* Source editing can remove or change the saved style metadata. */ }
            }
            if (slot.dataset.dcOrigin) child.dataset.dcOrigin = slot.dataset.dcOrigin;
            else child.removeAttribute('data-dc-origin');
            slot.replaceWith(child);
          }
          node.replaceWith(...Array.from(node.childNodes));
        }
        markSelected(children);
        edited();
        return;
      }
      case 'flip': {
        if (!el) return;
        for (const node of selection) {
          if (getComputedStyle(node).display === 'inline') node.style.display = 'inline-block';
          const [x, y] = scaleFactors(node);
          node.style.scale = args[0] === 'horizontal' ? `${-x} ${y}` : `${x} ${-y}`;
        }
        edited();
        return;
      }
      case 'swapFillStroke': {
        if (!el) return;
        let changed = false;
        for (const node of selection) {
          if (node instanceof SVGSVGElement) {
            for (const shape of node.querySelectorAll<SVGElement>('path,rect,polygon,polyline,circle,ellipse,line,text,use')) {
              const paint = getComputedStyle(shape);
              const fill = paint.fill;
              const stroke = paint.stroke;
              if (fill === stroke) continue;
              shape.style.fill = stroke;
              shape.style.stroke = fill;
              changed = true;
            }
            continue;
          }
          const cs = getComputedStyle(node);
          const fill = cs.backgroundColor;
          const hasStroke = cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0;
          const empty = fill === 'rgba(0, 0, 0, 0)' || fill === 'transparent';
          if (!hasStroke && empty) continue;
          node.style.backgroundColor = hasStroke ? cs.borderTopColor : 'transparent';
          if (hasStroke) node.style.borderColor = fill;
          else node.style.border = `1px solid ${fill}`;
          changed = true;
        }
        if (changed) edited();
        return;
      }
      case 'scale': {
        if (!el) return;
        const [percent, phase, offset = { x: 0, y: 0 }] = args as [number, 'preview' | 'commit' | 'cancel', ScaleOffset?];
        if (phase === 'cancel') { cancelScale(); post('select', { info: currentInfo() }); return; }
        if (!Number.isFinite(percent) || percent < 1 || percent > 1000 || !Number.isFinite(offset.x) || !Number.isFinite(offset.y)) return;
        if (percent === 100 && !offset.x && !offset.y) {
          cancelScale();
          post('select', { info: currentInfo() });
          return;
        }
        const session = scalePreview ??= captureScale(selection);
        const factor = percent / 100;
        for (const m of session.members) {
          const scaled = `scale(${factor})`;
          m.node.style.transform = `${m.prefix} ${scaled}`;
          const r = documentRect(m.node);
          const dx = session.left + session.width * offset.x + factor * (m.rect.left - session.left) - r.left;
          const dy = session.top + session.height * offset.y + factor * (m.rect.top - session.top) - r.top;
          placeMember(m, dx, dy, scaled);
        }
        if (phase === 'commit') {
          for (const m of session.members) m.node.removeAttribute('data-dc-scaling');
          scalePreview = null;
          edited();
        } else post('select', { info: currentInfo() });
        return;
      }
      case 'delete': {
        if (!el || !parentEl) return;
        for (const node of selection) removeWithSlots(node);
        markSelected([]);
        edited();
        return;
      }
    }
  };

  const forward = (kind: ForwardedEvent['kind'], e: Event) => {
    const m = e as Partial<PointerEvent & WheelEvent & KeyboardEvent>;
    post('event', {
      kind,
      clientX: m.clientX ?? 0,
      clientY: m.clientY ?? 0,
      screenX: m.screenX ?? 0,
      screenY: m.screenY ?? 0,
      button: m.button ?? 0,
      buttons: m.buttons ?? 0,
      pointerId: m.pointerId ?? 1,
      pointerType: m.pointerType ?? 'mouse',
      deltaX: m.deltaX ?? 0,
      deltaY: m.deltaY ?? 0,
      deltaMode: m.deltaMode ?? 0,
      key: m.key ?? '',
      code: m.code ?? '',
      repeat: m.repeat ?? false,
      shiftKey: Boolean(m.shiftKey),
      metaKey: Boolean(m.metaKey),
      ctrlKey: Boolean(m.ctrlKey),
      altKey: Boolean(m.altKey),
    });
  };

  const isEditable = (t: EventTarget | null) =>
    t instanceof HTMLElement &&
    (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

  window.addEventListener('paste', (event) => {
    if (mode !== 'inspect' || event.defaultPrevented || isEditable(event.target) || !event.clipboardData) return;
    event.preventDefault();
    void readPaste(event.clipboardData).then(data => post('pasteClipboard', { data }));
  });

  // Zero-JS artboards still get tab/pill/step feedback in PLAY
  const zeroJsFeedback = (t: Element) => {
    const btn = t.closest('button, .pill-btn, .tab-btn, .billing-btn, .rail-item, .step, .chip, [role="tab"]');
    if (!btn) return;
    const p = btn.parentElement;
    const groupLike =
      btn.classList.contains('pill-btn') ||
      btn.classList.contains('tab-btn') ||
      btn.classList.contains('billing-btn') ||
      btn.classList.contains('rail-item') ||
      btn.getAttribute('role') === 'tab';
    if (p && groupLike) {
      Array.from(p.children).forEach((s) => s.classList.remove('active'));
      btn.classList.add('active');
    }
    if (btn.classList.contains('step')) btn.classList.toggle('done');
  };

  window.addEventListener(
    'click',
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      // Chrome clicks the common ancestor of press and release. Keep an existing selection
      // when dragging from it and releasing on a sibling.
      const preserveSelection = e.detail > 0 && pressedSelection && !pressedSelection.contains(t);
      pressedSelection = null;
      if (mode === 'play') {
        const link = t.closest('[data-dc-link]');
        if (link) {
          e.preventDefault();
          e.stopPropagation();
          post('navigate', { id: link.getAttribute('data-dc-link') || '' });
          return;
        }
        // Fragment and javascript: links stay; anything else would navigate the frame away
        const a = t.closest('a[href]');
        const href = (a?.getAttribute('href') || '').trim();
        if (a && !href.startsWith('#') && !/^javascript:/i.test(href)) e.preventDefault();
        if (!cfg.hasScripts) zeroJsFeedback(t);
        return;
      }
      if (mode === 'text') {
        e.preventDefault();
        e.stopPropagation();
        insertText(t, e.clientX, e.clientY);
        return;
      }
      if (mode !== 'inspect') return;
      if (editing && editing.contains(t)) return;
      e.preventDefault();
      e.stopPropagation();
      const draggedBoard = boardPress && e.detail > 0 && (boardPress.moved || Math.hypot(e.screenX - boardPress.x, e.screenY - boardPress.y) >= 3);
      boardPress = null;
      if (spaceHeld || preserveSelection || draggedBoard || (e.detail > 0 && suppressDragClick)) {
        return;
      }
      const el = pick(t);
      if (!el) {
        if (!e.shiftKey) { select([]); post('backgroundSelected'); }
        return;
      }
      selectTarget(targetForSelection(el), e.shiftKey);
    },
    true,
  );

  window.addEventListener(
    'dblclick',
    (e) => {
      if (mode !== 'inspect' || e.shiftKey) return;
      const hit = pick(e.target);
      const el = hit && targetForSelection(hit);
      if (!el || editing?.contains(el)) return;
      e.preventDefault();
      e.stopPropagation();
      if (spaceHeld || !canEditText(el)) return;
      if (selection.length !== 1 || selection[0] !== el) select([el]);
      startEdit(el);
    },
    true,
  );

  window.addEventListener('submit', (e) => e.preventDefault(), true);

  window.addEventListener('mousedown', (e) => {
    if (mode !== 'inspect' || e.button !== 0 || editing?.contains(e.target as Node)) return;
    const control = e.target instanceof Element && e.target.closest('input,textarea,button,select,a[href],[contenteditable]');
    if (e.shiftKey || control) {
      e.preventDefault();
      editing?.blur();
      window.getSelection()?.removeAllRanges();
    }
  }, true);

  document.addEventListener('mousemove', (e) => {
    if (mode !== 'inspect') return;
    const el = pick(e.target);
    if (el === hovered) return;
    if (hovered) hovered.removeAttribute('data-dc-hover');
    hovered = el;
    if (el) el.setAttribute('data-dc-hover', 'true');
  });
  document.addEventListener('mouseout', (e) => {
    if (e.relatedTarget || !hovered) return;
    hovered.removeAttribute('data-dc-hover');
    hovered = null;
  });

  for (const kind of ['selectstart', 'dragstart']) {
    window.addEventListener(kind, e => {
      if (mode === 'inspect' && !editing?.contains(e.target as Node)) e.preventDefault();
    }, true);
  }
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.isPrimary) {
        finishElementDrag(false);
        suppressDragClick = false;
      }
      boardPress = null;
      if (mode === 'thumbnail') return;
      if (e.button === 0 && editing?.contains(e.target as Node)) return;
      const hit = mode === 'inspect' ? pick(e.target) : null;
      if (!hit && boardDragEnabled && mode === 'inspect' && e.button === 0 && !e.shiftKey && !spaceHeld) {
        boardPress = { pointer: e.pointerId, x: e.screenX, y: e.screenY, moved: false };
      }
      pressedSelection = mode === 'inspect' && e.button === 0 && !e.shiftKey
        ? selection.find(node => node.contains(e.target as Node)) ?? null : null;
      if (hit && e.isPrimary && e.button === 0 && !spaceHeld && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey &&
          e.target instanceof Element && startElementDrag(hit, e.pointerId, e.clientX, e.clientY, e.isTrusted)) {
        if (e.isTrusted) {
          e.target.setPointerCapture(e.pointerId);
        }
        return;
      }
      if (hit && boardDragEnabled && e.button === 0 && !e.shiftKey && !spaceHeld) {
        return;
      }
      forward('pointerdown', e);
    },
    true,
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (moveElementDrag(e.pointerId, e.clientX, e.clientY)) {
        return;
      }
      if (boardPress?.pointer === e.pointerId && Math.hypot(e.screenX - boardPress.x, e.screenY - boardPress.y) >= 3) boardPress.moved = true;
      // The first move after a press on a canvas layer can land directly in another
      // iframe before Chrome activates capture. That frame never saw the down.
      if (mode !== 'thumbnail' && e.buttons) forward('pointermove', e);
    },
    true,
  );
  for (const kind of ['pointerup', 'pointercancel'] as const) {
    window.addEventListener(
      kind,
      (e) => {
        const drag = elementDrag;
        if (drag?.pointer === e.pointerId) {
          if (kind === 'pointerup') {
            moveElementDrag(e.pointerId, e.clientX, e.clientY);
          }
          finishElementDrag(kind === 'pointerup' && (e.clientX !== drag.x || e.clientY !== drag.y));
          return;
        }
        if (mode !== 'thumbnail') forward(kind, e);
      },
      true,
    );
  }
  window.addEventListener('lostpointercapture', e => {
    if (elementDrag?.pointer === e.pointerId) {
      finishElementDrag(false);
    }
  }, true);
  window.addEventListener('blur', () => {
    spaceHeld = false;
    finishElementDrag(false);
  });
  window.addEventListener(
    'contextmenu',
    (e) => {
      // The browser's text menu operates on the caret/range and accepts external plain text.
      if (mode === 'play' || mode === 'thumbnail' || (editing && e.target instanceof Node && editing.contains(e.target))) return;
      e.preventDefault();
      if (mode === 'inspect') {
        const hit = pick(e.target);
        const el = hit && targetForSelection(hit);
        if (!el) { select([]); forward('contextmenu', e); return; }
        if (!selection.includes(el)) selectTarget(el, false);
        post('contextmenu', { info: currentInfo(), clientX: e.clientX, clientY: e.clientY });
      } else forward('contextmenu', e);
    },
    true,
  );
  window.addEventListener(
    'wheel',
    (e) => {
      if (mode === 'thumbnail') return;
      const zoomGesture = e.ctrlKey || e.metaKey;
      if (mode === 'play' && !zoomGesture) return;
      e.preventDefault();
      forward('wheel', e);
    },
    { capture: true, passive: false },
  );
  for (const kind of ['keydown', 'keyup'] as const) {
    window.addEventListener(
      kind,
      (e) => {
        if (mode === 'thumbnail' || e.defaultPrevented || e.isComposing || e.keyCode === 229 || isEditable(e.target)) return;
        if (mode === 'play') {
          // Playback owns its keyboard. Escape and canvas zoom still belong to the surrounding view.
          if (e.key === 'F6') e.preventDefault();
          if (e.key === 'F6' || e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && ['=', '+', '-', '0'].includes(e.key))) forward(kind, e);
          return;
        }
        if (kind === 'keydown' && e.key === 'Escape' && elementDrag) {
          e.preventDefault();
          finishElementDrag(false);
          return;
        }
        if (e.code === 'Space') spaceHeld = kind === 'keydown';
        // The host receives a separate event over postMessage. Cancel the original
        // browser command here, while native paste and inline text editing still work.
        if (kind === 'keydown') {
          const command = e.metaKey || e.ctrlKey;
          const key = e.key.toLowerCase();
          const active = selection.at(-1);
          if (mode === 'inspect' && !command && !e.altKey && !e.isComposing && active?.parentElement) {
            if (e.key === 'Tab') {
              const siblings = visibleChildren(active.parentElement);
              const index = siblings.indexOf(active);
              if (index >= 0) {
                e.preventDefault();
                const next = (index + (e.shiftKey ? -1 : 1) + siblings.length) % siblings.length;
                selectTarget(siblings[next], false);
                return;
              }
            }
            if (e.key === 'Enter' && e.shiftKey) {
              e.preventDefault();
              if (active.parentElement !== body() && isCanvasNode(active.parentElement)) select([active.parentElement]);
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey && selection.length === 1 && active.dataset.dcLocked !== 'true') {
              e.preventDefault();
              if (canEditText(active)) startEdit(active);
              else {
                const children = visibleChildren(active);
                if (children.length) select(children);
              }
              return;
            }
          }
          if (!command && !e.altKey && (selection.length || boardDragEnabled) &&
              ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) e.preventDefault();
          if (e.key === 'F6' || e.code === 'Space' || (command && ['a', 'c', 'd', 'f', 'g', 'l', 'x', 'z', '0', '-', '=', '+'].includes(key))) e.preventDefault();
        }
        forward(kind, e);
      },
      true,
    );
  }

  let measureFrame = 0;
  const measureSelection = () => {
    if (mode !== 'inspect' || !selection.length || measureFrame) return;
    measureFrame = requestAnimationFrame(() => {
      measureFrame = 0;
      if (mode === 'inspect' && selection.length) post('select', { info: currentInfo() });
    });
  };
  window.addEventListener('resize', measureSelection);
  window.addEventListener('scroll', measureSelection, true);

  let commentFrame = 0;
  const measureComments = () => {
    if (mode === 'play' || !watched.length || commentFrame) return;
    commentFrame = requestAnimationFrame(() => {
      commentFrame = 0;
      if (watched.length) post('commentPositions', { positions: commentPositions() });
    });
  };
  window.addEventListener('scroll', measureComments, true);
  window.addEventListener('resize', measureComments);
  document.fonts?.addEventListener('loadingdone', measureComments);

  window.addEventListener('message', (e) => {
    if (e.source !== host) return;
    const d = e.data as (ToFrameMessage & { dc?: string }) | null;
    if (!d || typeof d !== 'object' || d.dc !== cfg.loadId) return;
    if (d.type === 'readText' && mode === 'inspect') {
      // Ask the rendered document instead of guessing which text survives its CSS and media queries.
      const runs: VisibleText[] = [];
      const walk = document.createTreeWalker(body(), NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const el = node.parentElement, text = node.textContent;
        if (!el || !text?.trim() || el.closest('script,style,noscript,template,[hidden],[data-dc-locked="true"],textarea,[data-dc-slot]')) continue;
        if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
        range.selectNodeContents(node);
        if (!range.getClientRects().length) continue;
        runs.push({ selector: selectorOf(el), child: Array.prototype.indexOf.call(el.childNodes, node), text,
          selected: selection.some(item => item.contains(node)) });
      }
      post('visibleText', { runs });
    }
    else if (d.type === 'watchComments' && mode !== 'play') {
      watchComments(d.targets);
      measureComments();
    }
    else if (d.type === 'mode') setMode(d.mode);
    else if (d.type === 'restoreBody' && mode !== 'play') {
      // Keep the same browsing context, scroll position and stylesheet. Replace
      // the inert contents in one task, without reporting a new undoable edit.
      restoring = true;
      try {
        clearMarkers();
        boardPress = pressedSelection = null;
        suppressDragClick = false;
        body().innerHTML = d.html;
      } finally { restoring = false; }
      reportOrigin();
      post('restored', { tree: buildTree(), theme: readTheme() });
      if (mode === 'inspect') run('select', [d.selectors, true]);
    }
    else if (d.type === 'renderSvg' && mode !== 'play') {
      const selected = d.wholeBoard ? [body()] : inDocumentOrder(selection);
      void renderCopy(selected, d.wholeBoard, svgFor).catch(() => null)
        .then(svg => post('renderedSvg', { request: d.request, svg }));
    }
    else if (d.type === 'measureSelection') measureSelection();
    else if (d.type === 'tweaks') applyTweaks(d.block, d.attrs || {}, d.removed || []);
    else if (d.type === 'boardDrag') boardDragEnabled = d.enabled;
    else if (d.type === 'inspectPoint' && mode === 'inspect') {
      document.elementFromPoint(d.x, d.y)?.dispatchEvent(new MouseEvent(d.menu ? 'contextmenu' : 'click', {
        clientX: d.x, clientY: d.y, bubbles: true, cancelable: true,
      }));
    } else if (d.type === 'inspectDrag' && mode === 'inspect') {
      if (d.phase === 'start') {
        finishElementDrag(false);
        suppressDragClick = false;
        hostBoardPointer = null;
        const target = document.elementFromPoint(d.x, d.y);
        const hit = pick(target);
        if (hit) {
          startElementDrag(hit, d.pointer, d.x, d.y);
        } else if (target && boardDragEnabled) {
          // After a zoom Chrome can deliver the press to the iframe tag.
          // The host holds capture, but only the child can identify bare paper.
          hostBoardPointer = d.pointer;
        }
      } else if (elementDrag?.pointer === d.pointer) {
        if (d.phase !== 'cancel') {
          moveElementDrag(d.pointer, d.x, d.y);
        }
        if (d.phase !== 'move') {
          finishElementDrag(d.phase === 'commit' && (d.x !== elementDrag.x || d.y !== elementDrag.y));
        }
      }
      if (hostBoardPointer === d.pointer) {
        const kind = d.phase === 'start' ? 'pointerdown' : d.phase === 'move' ? 'pointermove'
          : d.phase === 'commit' ? 'pointerup' : 'pointercancel';
        // Use a separate id so native host moves aren't processed twice.
        // Host coordinates are relative to the fixed frame origin at press.
        forward(kind, new PointerEvent(kind, {
          pointerId: -2 - d.pointer, pointerType: 'mouse', button: 0,
          buttons: kind === 'pointerdown' || kind === 'pointermove' ? 1 : 0,
          clientX: d.x, clientY: d.y, screenX: d.x, screenY: d.y,
        }));
        if (kind === 'pointerup' || kind === 'pointercancel') hostBoardPointer = null;
      }
    }
    else if (d.type === 'settleEdits') post('editsSettled', { request: d.request });
    else if (d.type === 'cmd' && mode !== 'play') run(d.name, d.args || []);
    else if (d.type === 'scrollBy') {
      const unit = d.deltaMode === 1 ? 16 : d.deltaMode === 2 ? innerHeight : 1;
      scrollBy(d.deltaX * unit, d.deltaY * unit);
    }
  });

  let originFrame = 0;
  const reportOrigin = () => {
    originFrame = 0;
    measureComments();
    if (!innerWidth || !innerHeight) return;
    const probe = document.createElement('span');
    probe.style.cssText = 'all:initial!important;position:absolute!important;left:0!important;top:0!important;width:0!important;height:0!important;visibility:hidden!important';
    body().append(probe);
    const { left, top } = probe.getBoundingClientRect();
    probe.remove();
    post('lineOrigin', { x: left, y: top });
  };
  const scheduleOrigin = () => { if (!originFrame) originFrame = requestAnimationFrame(reportOrigin); };
  window.addEventListener('resize', scheduleOrigin);
  window.addEventListener('scroll', scheduleOrigin);
  const ready = () => {
    if (cfg.measureContent) {
      // Isolated static copy, with a fixed reference viewport. Never observe
      // the board we're resizing or include viewport-attached decorations.
      for (const node of body().querySelectorAll<HTMLElement>('*')) {
        if (getComputedStyle(node).position === 'fixed') node.style.setProperty('display', 'none', 'important');
      }
      for (const img of document.images) img.loading = 'eager';
      const measure = async () => {
        if (document.readyState !== 'complete') await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
        void body().offsetHeight;
        await Promise.all([document.fonts.ready, ...Array.from(document.images, img => img.decode().catch(() => {}))]);
        post('contentHeight', { height: Math.max(root.scrollHeight, body().scrollHeight, body().offsetHeight) });
      };
      void measure();
      return;
    }
    // The host can mount an artboard while its iframe still has a zero-sized viewport.
    const theme = readTheme();
    let needsLayout = !theme.textStyles.length;
    const observer = new ResizeObserver(() => {
      scheduleOrigin();
      // A hidden pane can report ready before its first usable layout.
      // Only rescan once, and only when the initial text presets were empty.
      if (needsLayout && innerWidth && innerHeight && body().getClientRects().length) {
        needsLayout = false;
        const visible = readTheme();
        if (visible.textStyles.length) post('theme', { theme: visible });
      }
    });
    observer.observe(root);
    observer.observe(body());
    reportOrigin();
    post('ready', { tree: buildTree(), theme });
  };
  // The temporary measuring frame can finish loading before the host gives it
  // a viewport. Wait for layout so a zero measurement cannot shrink a long page.
  // BoardLayout removes the frame on timeout, cancelling any pending frame.
  const measureAfterLayout = () => {
    if (innerWidth && innerHeight && body().getClientRects().length) ready();
    else requestAnimationFrame(measureAfterLayout);
  };
  const onReady = cfg.measureContent ? () => requestAnimationFrame(measureAfterLayout) : ready;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady, { once: true });
  else onReady();
}
