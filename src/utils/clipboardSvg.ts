import type { CanvasClip } from './canvasClipboard';

const svgNamespace = 'http://www.w3.org/2000/svg';

/** Runs in the selection's own document. Full-page exports supply their bounds in document coordinates. */
export function serializeDomToSvg(
  nodes: Element[],
  viewportScale = 1,
  pageBounds?: { x: number; y: number; width: number; height: number },
): string | null {
  const ns = 'http://www.w3.org/2000/svg';
  if (!nodes.length || !Number.isFinite(viewportScale) || viewportScale <= 0) return null;
  const roots = nodes.filter(el => !nodes.some(other => other !== el && other.contains(el)));
  const boxes = roots.map(el => el.getBoundingClientRect());
  const left = pageBounds ? pageBounds.x - window.scrollX : Math.min(...boxes.map(b => b.left));
  const top = pageBounds ? pageBounds.y - window.scrollY : Math.min(...boxes.map(b => b.top));
  const width = pageBounds?.width ?? (Math.max(...boxes.map(b => b.right)) - left) / viewportScale;
  const height = pageBounds?.height ?? (Math.max(...boxes.map(b => b.bottom)) - top) / viewportScale;
  if (![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
  const make = (tag: string, attributes: Record<string, string | number>) => {
    const el = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
    return el;
  };
  const svg = make('svg', { width, height, viewBox: '0 0 ' + width + ' ' + height });
  const pen = document.createElement('canvas').getContext('2d');
  const invisible = (color: string) => !color || color === 'transparent' || color === 'rgba(0, 0, 0, 0)';
  let canvasBackgroundSource: Element | undefined;
  if (pageBounds) {
    const root = document.documentElement;
    const rootStyle = getComputedStyle(root);
    if (rootStyle.backgroundImage !== 'none') return null;
    // CSS propagates the body's background across the page when the root is transparent.
    canvasBackgroundSource = invisible(rootStyle.backgroundColor) ? document.body : root;
    const background = getComputedStyle(canvasBackgroundSource);
    if (background.backgroundImage !== 'none') return null;
    svg.append(make('rect', { x: 0, y: 0, width, height, fill: invisible(background.backgroundColor) ? 'white' : background.backgroundColor }));
  }
  const allowedSvg = /^(svg|g|defs|rect|circle|ellipse|path|line|polyline|polygon|linearGradient|radialGradient|stop|clipPath|title|desc|text|tspan|use|symbol)$/;
  const svgAttrs = /^(id|viewBox|preserveAspectRatio|d|points|x|y|dx|dy|width|height|r|rx|ry|cx|cy|x1|x2|y1|y2|fx|fy|fr|gradientUnits|gradientTransform|spreadMethod|offset|transform|clipPathUnits|textLength|lengthAdjust)$/;
  const paints = ['fill','fill-opacity','fill-rule','stroke','stroke-width','stroke-opacity','stroke-dasharray','stroke-linecap','stroke-linejoin','opacity','stop-color','stop-opacity','clip-path','clip-rule','font-family','font-size','font-weight','font-style','letter-spacing','text-anchor'];
  const mirrorSvg = (source: Element): Element | null => {
    if (!allowedSvg.test(source.localName)) return null;
    const copy = make(source.localName, {});
    for (const {name, value} of Array.from(source.attributes)) {
      if (svgAttrs.test(name)) copy.setAttribute(name, value);
      if ((name === 'href' || name === 'xlink:href') && value.startsWith('#')) copy.setAttribute('href', value);
    }
    const style = getComputedStyle(source);
    for (const key of paints) {
      const value = style.getPropertyValue(key).replaceAll(document.baseURI.split('#')[0] + '#', '#');
      if (value && !/url\(\s*["']?(?!#)[^"'#\s]/i.test(value)) copy.setAttribute(key, value);
    }
    for (const child of Array.from(source.childNodes)) {
      if (child instanceof Element) {
        const mirrored = mirrorSvg(child);
        if (mirrored) copy.append(mirrored);
        else if (!['script','style','metadata'].includes(child.localName)) return null;
      } else if (child.nodeType === Node.TEXT_NODE) copy.append(child.textContent ?? '');
    }
    return copy;
  };
  const addText = (textNode: Text, style: CSSStyleDeclaration, group: Element) => {
    const value = textNode.data;
    if (!value.trim() || !pen) return;
    const range = document.createRange();
    const pre = style.whiteSpace.includes('pre');
    pen.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    const metrics = pen.measureText('Hg');
    for (let start = 0; start < value.length;) {
      // Find the longest run on the same rendered line. Range uses the original
      // document's shaping, wrapping, scrolling, padding, and inline layout.
      range.setStart(textNode, start);
      range.setEnd(textNode, value.length);
      let end = value.length;
      if (range.getClientRects().length !== 1) {
        let lo = start + 1, hi = end;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          range.setEnd(textNode, mid);
          if (range.getClientRects().length <= 1) lo = mid;
          else hi = mid - 1;
        }
        end = lo;
        range.setEnd(textNode, end);
      }
      const rect = range.getBoundingClientRect();
      const content = value.slice(start, end).replace(/\u200b/g, '');
      if (rect.width && rect.height && content.trim()) {
        const ascent = metrics.fontBoundingBoxAscent ?? parseFloat(style.fontSize) * .8;
        const descent = metrics.fontBoundingBoxDescent ?? parseFloat(style.fontSize) * .2;
        const baseline = (rect.height / viewportScale + ascent - descent) / 2;
        const text = make('text', { x: (rect.x - left) / viewportScale, y: (rect.y - top) / viewportScale + baseline,
          'font-family': style.fontFamily, 'font-weight': style.fontWeight, 'font-style': style.fontStyle,
          'font-size': style.fontSize, fill: style.color });
        if (style.letterSpacing !== 'normal') text.setAttribute('letter-spacing', style.letterSpacing);
        if (pre) text.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
        text.textContent = pre ? content : content.replace(/[\t\r\n ]+/g, ' ');
        group.append(text);
      }
      start = end;
    }
  };
  // Computed hard stops (including repeating barcode stripes) are already
  // expanded to RGB stops. Reject other image layers instead of dropping them.
  let gradientIndex = 0;
  const linearPaint = (image: string, w: number, h: number) => {
    const match = image.match(/^(repeating-)?linear-gradient\((?:(to right|90deg|to bottom|180deg), )?(.+)\)$/);
    if (!match) return null;
    const horizontal = match[2] === 'to right' || match[2] === '90deg';
    const size = horizontal ? w : h;
    const stops = match[3].split(/,\s*(?=rgba?\()/);
    const colors = [];
    for (const [i, stop] of stops.entries()) {
      const color = stop.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)(?: ([\d.]+)(px|%))?$/);
      if (!color || (!color[5] && i > 0 && i < stops.length - 1)) return null;
      const pos = !color[5] ? (i ? size : 0) : Number(color[5]) * (color[6] === '%' ? size / 100 : 1);
      colors.push({ pos, rgb: `rgb(${color[1]}, ${color[2]}, ${color[3]})`, alpha: color[4] || '1' });
    }
    const length = match[1] ? colors.at(-1)?.pos : size;
    if (!length || !size || (match[1] && colors[0].pos !== 0)) return null;
    const id = 'dc-gradient-' + (++gradientIndex);
    const gradient = make('linearGradient', {id, x2: horizontal ? length/size : 0, y2: horizontal ? 0 : length/size,
      spreadMethod: match[1] ? 'repeat' : 'pad'});
    for (const {pos,rgb,alpha} of colors) gradient.append(make('stop',{offset:pos/length,'stop-color':rgb,'stop-opacity':alpha}));
    const defs = make('defs', {});
    defs.append(gradient);
    svg.append(defs);
    return 'url(#' + id + ')';
  };
  const paint = (el: Element, parent: Element): boolean => {
    if (el.matches('style,script,template,[data-resize-handle],[data-dc-slot],[data-overlay-family]')) return true;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return true;
    const r = el.getBoundingClientRect();
    const x = (r.left - left) / viewportScale, y = (r.top - top) / viewportScale;
    const w = r.width / viewportScale, h = r.height / viewportScale;
    // Bounds and text ranges already include translations made by dragging.
    const m = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
    const translation = m.is2D && m.a === 1 && m.d === 1 && !m.b && !m.c;
    if (el instanceof SVGSVGElement) {
      const copy = mirrorSvg(el);
      if (!copy || !w || !h) return false;
      copy.removeAttribute('transform');
      copy.setAttribute('x', String(x)); copy.setAttribute('y', String(y));
      copy.setAttribute('width', String(w)); copy.setAttribute('height', String(h));
      // Canvas shapes use a CSS reflection about the center of the SVG viewport.
      if (!translation) {
        if (!m.is2D || Math.abs(m.a) !== 1 || Math.abs(m.d) !== 1 || m.b || m.c) return false;
        const g = make('g', {transform: 'translate(' + (m.a < 0 ? 2*x+w : 0) + ' ' + (m.d < 0 ? 2*y+h : 0) + ') scale(' + m.a + ' ' + m.d + ')'});
        g.append(copy); parent.append(g);
      } else parent.append(copy);
      return true;
    }
    if (!(el instanceof HTMLElement) || el.matches('img,video,iframe,canvas,object,embed,input,select,textarea') ||
        !translation || style.clipPath !== 'none' ||
        style.maskImage !== 'none' || style.filter !== 'none') return false;
    for (const pseudo of ['::before', '::after']) {
      const content = getComputedStyle(el, pseudo).content;
      if (content && content !== 'normal' && content !== 'none') return false;
    }
    const group = make('g', {});
    if (Number(style.opacity) !== 1) group.setAttribute('opacity', style.opacity);
    const border = parseFloat(style.borderTopWidth) || 0;
    const fill = el !== canvasBackgroundSource && !invisible(style.backgroundColor);
    const image = style.backgroundImage === 'none' ? null : linearPaint(style.backgroundImage, w, h);
    if (style.backgroundImage !== 'none' && !image) return false;
    if (fill || border || image) {
      const radius = style.borderTopLeftRadius.split(' ');
      const radiusPx = (size: string, side: number) => size.endsWith('%') ? parseFloat(size) * side / 100 : parseFloat(size) || 0;
      const rect = make('rect', {x: x + border/2, y: y + border/2, width: Math.max(0,w-border), height: Math.max(0,h-border),
        fill: fill ? style.backgroundColor : 'none', rx: radiusPx(radius[0], w), ry: radiusPx(radius[1] ?? radius[0], h)});
      if (image) {
        if (fill) group.append(rect.cloneNode());
        rect.setAttribute('fill', image);
      }
      if (border) { rect.setAttribute('stroke', style.borderTopColor); rect.setAttribute('stroke-width', String(border)); }
      group.append(rect);
    }
    for (const child of Array.from(el.childNodes)) {
      if (child instanceof Text) addText(child, style, group);
      else if (child instanceof Element && !paint(child, group)) return false;
    }
    if (el instanceof HTMLLIElement && style.listStyleType !== 'none') {
      const firstLine = group.querySelector('text');
      if (!firstLine || !['decimal', 'disc', 'circle', 'square'].includes(style.listStyleType)) return false;
      const marker = firstLine.cloneNode(false) as Element;
      const parentList = el.parentElement;
      const siblings = parentList ? Array.from(parentList.children).filter(child => child instanceof HTMLLIElement) : [];
      const start = parentList instanceof HTMLOListElement ? parentList.start : 1;
      if (parentList instanceof HTMLOListElement && (parentList.reversed || siblings.some(li => li.hasAttribute('value')))) return false;
      marker.textContent = style.listStyleType === 'decimal' ? String(start + siblings.indexOf(el)) + '.'
        : style.listStyleType === 'circle' ? '◦' : style.listStyleType === 'square' ? '▪' : '•';
      marker.setAttribute('text-anchor', 'end');
      marker.setAttribute('x', String(x - parseFloat(style.fontSize) * .25));
      group.prepend(marker);
    }
    if (group.childElementCount) parent.append(group);
    return true;
  };
  if (!roots.every(el => paint(el, svg)) || !svg.childElementCount) return null;
  return new XMLSerializer().serializeToString(svg);
}

/** Produce one portable vector fragment in the original coordinates of all selected layers. */
export function canvasClipSvg(clip: CanvasClip): string | null {
  const parts: { markup: string; x: number; y: number; width: number; height: number }[] = [];
  if (clip.kind === 'elements') {
    for (const item of clip.items) {
      if (!item.svg) return null;
      parts.push({ markup: item.svg, x: item.rect.left, y: item.rect.top, width: item.rect.width, height: item.rect.height });
    }
  } else {
    for (const {kind, data} of clip.items) {
      if (kind === 'artboard') return null;
      const el = document.querySelector<HTMLElement>('[data-canvas-object="' + CSS.escape(data.id) + '"]');
      if (!el) return null;
      const bounds = el.getBoundingClientRect();
      const scale = bounds.width / parseFloat(getComputedStyle(el).width);
      // The line viewport includes its painted caps. Copy the artwork without its pointer targets.
      const line = kind === 'shape' ? el.querySelector<SVGSVGElement>(':scope > svg[data-line-art]') : null;
      const markup = serializeDomToSvg([line ?? el], scale);
      if (!markup) return null;
      parts.push({markup, x: line ? parseFloat(el.style.left) : data.x, y: line ? parseFloat(el.style.top) : data.y,
        width: bounds.width/scale, height: bounds.height/scale});
    }
  }
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0].markup;
  const left = Math.min(...parts.map(p => p.x)), top = Math.min(...parts.map(p => p.y));
  const width = Math.max(...parts.map(p => p.x + p.width)) - left, height = Math.max(...parts.map(p => p.y + p.height)) - top;
  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('width', String(width)); svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  for (const [index, part] of parts.entries()) {
    const node = new DOMParser().parseFromString(part.markup, 'image/svg+xml').documentElement;
    if (node.localName !== 'svg') return null;
    const ids = new Map<string, string>();
    for (const el of [node, ...node.querySelectorAll('[id]')]) if (el.id) {
      const previous = el.id; el.id = 'selection-' + index + '-' + previous; ids.set(previous, el.id);
    }
    for (const el of [node, ...node.querySelectorAll('*')]) for (const att of Array.from(el.attributes)) {
      let value = att.value.replace(/url\(\s*["']?#([^)'"]+)["']?\s*\)/g, (match, id: string) => ids.has(id) ? 'url(#' + ids.get(id) + ')' : match);
      if (att.localName === 'href' && value.startsWith('#') && ids.has(value.slice(1))) value = '#' + ids.get(value.slice(1));
      if (value !== att.value) el.setAttributeNS(att.namespaceURI, att.name, value);
    }
    node.setAttribute('x', String(part.x-left)); node.setAttribute('y', String(part.y-top)); svg.append(node);
  }
  return new XMLSerializer().serializeToString(svg);
}
