import type { CanvasClip } from './canvasClipboard';

const svgNamespace = 'http://www.w3.org/2000/svg';
type Box = { x: number; y: number; width: number; height: number };
type PaintLayer = 'tree' | 'box' | 'before' | 'after';
type Rasterize = (source: Element, layer: PaintLayer, area: Box) => string;

/** Serialized into both the live sandbox and the static renderer. Keep dependencies local. */
export function serializeDomToSvg(
  nodes: Element[], viewportScale = 1, pageBounds?: Box, rasterize?: Rasterize, strictEffects = false,
): string | null {
  const ns = 'http://www.w3.org/2000/svg';
  if (!nodes.length || !Number.isFinite(viewportScale) || viewportScale <= 0) return null;
  const roots = nodes.filter(el => !nodes.some(other => other !== el && other.contains(el)));
  const bleed = (style: CSSStyleDeclaration) => {
    if (!rasterize) return 0;
    const shadows = style.boxShadow.split(/,\s*(?![^(]*\))/).map(shadow => {
      const [x = 0, y = 0, blur = 0, spread = 0] = [...shadow.matchAll(/(-?[\d.]+)px/g)].map(m => +m[1]);
      return shadow.includes('inset') ? 0 : Math.max(Math.abs(x), Math.abs(y)) + 1.5 * blur + spread;
    });
    const blur = Number(style.filter.match(/blur\(([\d.]+)px/)?.[1] || 0);
    return Math.min(256, Math.ceil(Math.max(0, ...shadows, blur * 3)));
  };
  const boxes = roots.map(el => {
    const r = el.getBoundingClientRect(), pad = pageBounds ? 0 : bleed(getComputedStyle(el)) * viewportScale;
    return { left: r.left - pad, top: r.top - pad, right: r.right + pad, bottom: r.bottom + pad };
  });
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
  const raster = (el: Element, parent: Element, layer: PaintLayer, pad = 0) => {
    if (!rasterize) return false;
    const r = el.getBoundingClientRect();
    const x = Math.max(0, (r.left - left) / viewportScale - pad);
    const y = Math.max(0, (r.top - top) / viewportScale - pad);
    const w = Math.min(width, (r.right - left) / viewportScale + pad) - x;
    const h = Math.min(height, (r.bottom - top) / viewportScale + pad) - y;
    if (w <= 0 || h <= 0) return true;
    const href = rasterize(el, layer, { x: x + left + scrollX, y: y + top + scrollY, width: w, height: h });
    parent.append(make('image', { x, y, width: w, height: h, preserveAspectRatio: 'none', href }));
    return true;
  };
  if (pageBounds) {
    const root = document.documentElement;
    const rootStyle = getComputedStyle(root);
    if (rootStyle.backgroundImage !== 'none') return null;
    canvasBackgroundSource = invisible(rootStyle.backgroundColor) ? document.body : root;
    const background = getComputedStyle(canvasBackgroundSource);
    svg.append(make('rect', { x: 0, y: 0, width, height, fill: invisible(background.backgroundColor) ? 'white' : background.backgroundColor }));
  }
  // Only emit passive geometry and local paint references. Never clone a script,
  // event handler, remote reference or an author-supplied SVG data document.
  const localPaint = (raw: string) => {
    const value = raw.replaceAll(document.baseURI.split('#')[0] + '#', '#');
    return !value.includes('url(') || /^url\(["']?#[\w:.-]+["']?\)(?:\s+(?:none|rgba?\([^)]+\)))?$/.test(value) ? value : '';
  };
  const safeImage = (url: string) => url.length <= 24 * 1024 * 1024 &&
    /^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/|gif;base64,R0lGOD|webp;base64,UklGR)[A-Za-z0-9+/]*={0,2}$/i.test(url);
  const allowedSvg = /^(svg|g|defs|rect|circle|ellipse|path|line|polyline|polygon|linearGradient|radialGradient|stop|clipPath|title|desc|text|tspan|use|symbol|image|pattern|filter|feTurbulence|mask)$/;
  const svgAttrs = /^(id|viewBox|preserveAspectRatio|d|points|x|y|dx|dy|width|height|r|rx|ry|cx|cy|x1|x2|y1|y2|fx|fy|fr|gradientUnits|gradientTransform|spreadMethod|offset|transform|clipPathUnits|textLength|lengthAdjust|patternUnits|patternContentUnits|patternTransform|filterUnits|baseFrequency|numOctaves|seed|stitchTiles|type|maskUnits|maskContentUnits)$/;
  const paints = ['fill','fill-opacity','fill-rule','stroke','stroke-width','stroke-opacity','stroke-dasharray','stroke-linecap','stroke-linejoin','opacity','stop-color','stop-opacity','clip-path','clip-rule','font-family','font-size','font-weight','font-style','letter-spacing','text-anchor'];
  const references = new Set<string>();
  const mirrorSvg = (source: Element): Element | null => {
    if (!allowedSvg.test(source.localName)) return null;
    const copy = make(source.localName, {});
    for (const {name, value} of Array.from(source.attributes)) {
      if (svgAttrs.test(name)) copy.setAttribute(name, value);
      if (name === 'href' || name === 'xlink:href') {
        if (!value.startsWith('#') && !(source.localName === 'image' && safeImage(value))) return null;
        if (value.startsWith('#')) references.add(value.slice(1));
        copy.setAttribute('href', value);
      }
    }
    const style = getComputedStyle(source);
    for (const key of paints) {
      const value = localPaint(style.getPropertyValue(key));
      if (value) copy.setAttribute(key, value);
    }
    if (style.filter !== 'none') {
      const filter = localPaint(style.filter);
      if (!filter.startsWith('url(')) return null;
      copy.setAttribute('filter', filter);
    }
    if (source.hasAttribute('mask')) {
      const mask = localPaint(source.getAttribute('mask')!);
      if (!mask.startsWith('url(')) return null;
      copy.setAttribute('mask', mask);
    }
    for (const attr of copy.attributes) {
      const id = attr.value.match(/^url\(\s*["']?#([\w:.-]+)["']?\s*\)/)?.[1];
      if (id) references.add(id);
    }
    if (style.mixBlendMode !== 'normal') copy.setAttribute('style', 'mix-blend-mode:' + style.mixBlendMode);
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
  let gradientIndex = 0;
  const linearPaint = (image: string, x: number, y: number, w: number, h: number) => {
    const match = image.match(/^(repeating-)?linear-gradient\((?:(to right|to left|to top|to bottom|-?[\d.]+deg), )?(.+)\)$/);
    if (!match || !w || !h) return null;
    const direction = match[2] || 'to bottom';
    const degrees = direction.endsWith('deg') ? parseFloat(direction) :
      ['to top','to right','to bottom','to left'].indexOf(direction) * 90;
    const radians = degrees * Math.PI / 180;
    const dx = Math.sin(radians), dy = -Math.cos(radians);
    const size = Math.abs(dx * w) + Math.abs(dy * h);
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
    const x1 = x + (w - dx * size) / 2, y1 = y + (h - dy * size) / 2;
    const gradient = make('linearGradient', {id, gradientUnits:'userSpaceOnUse', x1, y1, x2: x1 + dx * length, y2: y1 + dy * length,
      spreadMethod: match[1] ? 'repeat' : 'pad'});
    for (const {pos,rgb,alpha} of colors) gradient.append(make('stop',{offset:pos/length,'stop-color':rgb,'stop-opacity':alpha}));
    const defs = make('defs', {});
    defs.append(gradient);
    svg.append(defs);
    return 'url(#' + id + ')';
  };
  const paint = (el: Element, parent: Element): boolean => {
    if (el.matches('style,script,template,input[type=hidden],[data-resize-handle],[data-dc-slot],[data-overlay-family]')) return true;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return true;
    const r = el.getBoundingClientRect();
    const x = (r.left - left) / viewportScale, y = (r.top - top) / viewportScale;
    const w = r.width / viewportScale, h = r.height / viewportScale;
    // Bounds and text ranges already include translations made by dragging.
    const m = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
    const translation = m.is2D && m.a === 1 && m.d === 1 && !m.b && !m.c;
    const snapshot = () => raster(el, parent, 'tree', bleed(style));
    if (el instanceof SVGSVGElement) {
      const copy = mirrorSvg(el);
      if (!copy || !w || !h) return snapshot();
      copy.removeAttribute('transform');
      copy.setAttribute('x', String(x)); copy.setAttribute('y', String(y));
      copy.setAttribute('width', String(w)); copy.setAttribute('height', String(h));
      // Canvas shapes use a CSS reflection about the center of the SVG viewport.
      if (!translation) {
        if (!m.is2D || Math.abs(m.a) !== 1 || Math.abs(m.d) !== 1 || m.b || m.c) return snapshot();
        const g = make('g', {transform: 'translate(' + (m.a < 0 ? 2*x+w : 0) + ' ' + (m.d < 0 ? 2*y+h : 0) + ') scale(' + m.a + ' ' + m.d + ')'});
        g.append(copy); parent.append(g);
      } else parent.append(copy);
      return true;
    }
    if (!(el instanceof HTMLElement) || el.matches('iframe,object,embed,video,audio,input[type=password],input[type=file]')) return false;
    if (!translation || style.clipPath !== 'none' || style.maskImage !== 'none' || style.filter !== 'none' ||
        style.writingMode !== 'horizontal-tb' || style.textShadow !== 'none' || el.matches('input,select,textarea')) return snapshot();
    const group = make('g', {});
    if (Number(style.opacity) !== 1) group.setAttribute('opacity', style.opacity);
    const border = parseFloat(style.borderTopWidth) || 0;
    const fill = el !== canvasBackgroundSource && !invisible(style.backgroundColor);
    const image = style.backgroundImage === 'none' ? null : linearPaint(style.backgroundImage, x, y, w, h);
    const radius = style.borderTopLeftRadius.split(' ');
    const radiusPx = (size: string, side: number) => size.endsWith('%') ? parseFloat(size) * side / 100 : parseFloat(size) || 0;
    const rx = radiusPx(radius[0], w), ry = radiusPx(radius[1] ?? radius[0], h);
    const differentSides = [style.borderRight,style.borderBottom,style.borderLeft].some(side => side !== style.borderTop);
    if ((style.backgroundImage !== 'none' && !image) ||
        ((rasterize || strictEffects) && (style.boxShadow !== 'none' || differentSides || (border && style.borderTopStyle !== 'solid')))) {
      if (!raster(el, group, 'box', bleed(style))) return false;
    } else if (fill || border || image) {
      const rect = make('rect', {x: x + border/2, y: y + border/2, width: Math.max(0,w-border), height: Math.max(0,h-border),
        fill: fill ? style.backgroundColor : 'none', rx, ry});
      if (image) {
        if (fill) group.append(rect.cloneNode());
        rect.setAttribute('fill', image);
      }
      if (border) { rect.setAttribute('stroke', style.borderTopColor); rect.setAttribute('stroke-width', String(border)); }
      group.append(rect);
    }
    let content = group;
    if (style.overflowX === 'hidden' || style.overflowY === 'hidden' ||
        (el.matches('img,canvas') && (rx || ry))) {
      const id = 'dc-clip-' + (++gradientIndex);
      const clip = make('clipPath', { id });
      clip.append(make('rect', { x, y, width:w, height:h, rx, ry }));
      content = make('g', {'clip-path':'url(#'+id+')'});
      group.append(clip, content);
    }
    if (el instanceof HTMLImageElement || el instanceof HTMLCanvasElement) {
      let href = '';
      if (el instanceof HTMLImageElement) {
        if (!el.naturalWidth) return false;
        href = el.currentSrc || el.src;
        if (!safeImage(href) || !['fill','contain','cover'].includes(style.objectFit) ||
            (style.objectFit !== 'fill' && style.objectPosition !== '50% 50%')) return snapshot();
      } else {
        if (!el.width || !el.height || el.width * el.height > 16_000_000) return false;
        try { href = el.toDataURL('image/png'); } catch { return false; }
        if (!safeImage(href)) return false;
      }
      const preserveAspectRatio = style.objectFit === 'cover' ? 'xMidYMid slice' :
        style.objectFit === 'contain' ? 'xMidYMid meet' : 'none';
      content.append(make('image', { x, y, width:w, height:h, href, preserveAspectRatio }));
    }
    const pseudo = (side: 'before' | 'after') => {
      const value = getComputedStyle(el, '::' + side).content;
      return !value || value === 'normal' || value === 'none' || raster(el, content, side, 48);
    };
    if (!pseudo('before')) return false;
    for (const child of Array.from(el.childNodes)) {
      if (child instanceof Text) addText(child, style, content);
      else if (child instanceof Element && !paint(child, content)) return false;
    }
    if (!pseudo('after')) return false;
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
  // A selected icon may point to a hidden sprite or paint server elsewhere
  // in the source document. Include only referenced, sanitized definitions.
  if (references.size) {
    const ids = new Set(Array.from(svg.querySelectorAll('[id]'), el => el.id));
    const defs = make('defs', {});
    // Set iteration also visits dependencies added by mirrorSvg below.
    for (const id of references) {
      if (ids.has(id)) continue;
      const original = document.getElementById(id);
      if (!(original instanceof SVGElement) || defs.childElementCount >= 256) return null;
      const definition = mirrorSvg(original);
      if (!definition) return null;
      defs.append(definition);
      ids.add(id);
      for (const node of definition.querySelectorAll('[id]')) ids.add(node.id);
    }
    if (defs.childElementCount) svg.prepend(defs);
  }
  return new XMLSerializer().serializeToString(svg);
}

/** Produce one portable vector fragment in the original coordinates of all selected layers. */
export function canvasClipSvg(clip: CanvasClip, boards?: ReadonlyMap<string, string>): string | null {
  const parts: { markup: string; x: number; y: number; width: number; height: number }[] = [];
  if (clip.kind === 'elements') {
    for (const item of clip.items) {
      if (!item.svg) return null;
      parts.push({ markup: item.svg, x: item.rect.left, y: item.rect.top, width: item.rect.width, height: item.rect.height });
    }
  } else {
    for (const {kind, data} of clip.items) {
      if (kind === 'artboard') {
        const markup = boards?.get(data.id);
        if (!markup) return null;
        parts.push({ markup, x:data.x, y:data.y, width:data.width, height:data.height });
        continue;
      }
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
