import { t } from '../i18n';
import { importClaudeClipboard } from './importClaudeClipboard';
import type { CanvasClip } from './canvasClipboard';

export interface ExternalClipboardData {
  html?: string;
  text?: string;
  svg?: string;
  /** A PNG from a system clipboard item encoded as a data URL. */
  png?: string;
}

const svgNS = 'http://www.w3.org/2000/svg';
const htmlNS = 'http://www.w3.org/1999/xhtml';
const htmlTags = new Set(('div span p section article main header footer nav aside figure figcaption h1 h2 h3 h4 h5 h6 ' +
  'b strong i em u s del small sub sup mark code pre blockquote ul ol li dl dt dd br hr a button picture img table caption ' +
  'thead tbody tfoot tr th td').split(' '));
const svgTags = new Set(('svg g defs path rect circle ellipse line polyline polygon text tspan title desc ' +
  'linearGradient radialGradient stop clipPath mask pattern marker symbol use image foreignObject').split(' '));
const svgAttributes = new Set(('viewBox preserveAspectRatio x y dx dy x1 y1 x2 y2 cx cy r rx ry d points width height ' +
  'fill stroke opacity fill-opacity stroke-opacity stroke-width stroke-linecap stroke-linejoin stroke-miterlimit ' +
  'stroke-dasharray stroke-dashoffset fill-rule clip-rule clip-path mask marker-start marker-mid marker-end ' +
  'transform vector-effect color font-family font-size font-weight font-style text-anchor dominant-baseline ' +
  'letter-spacing gradientUnits gradientTransform spreadMethod offset stop-color stop-opacity fx fy fr pathLength ' +
  'clipPathUnits maskUnits maskContentUnits patternUnits patternContentUnits patternTransform markerWidth ' +
  'markerHeight markerUnits refX refY orient textLength lengthAdjust').split(' '));
const cssProperties = new Set(('color background background-color background-image background-size background-position background-repeat ' +
  'font font-family font-size font-weight font-style line-height letter-spacing word-spacing white-space text-align ' +
  'text-decoration text-transform text-shadow vertical-align width height min-width max-width min-height max-height ' +
  'margin margin-top margin-right margin-bottom margin-left padding padding-top padding-right padding-bottom padding-left ' +
  'border border-top border-right border-bottom border-left border-width border-style border-color border-radius ' +
  'border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius box-shadow ' +
  'box-sizing aspect-ratio opacity display position left top right bottom inset z-index overflow overflow-x overflow-y ' +
  'flex flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-content align-self justify-content ' +
  'grid-template-columns grid-template-rows grid-auto-columns grid-auto-rows grid-column grid-row grid-auto-flow ' +
  'grid-column-start grid-column-end grid-row-start grid-row-end gap column-gap row-gap order justify-items justify-self ' +
  'transform transform-origin object-fit object-position list-style-type fill fill-opacity stroke stroke-width stroke-opacity ' +
  'stroke-linecap stroke-linejoin stroke-dasharray').split(' '));
for (const edge of ['top', 'right', 'bottom', 'left']) {
  for (const detail of ['width', 'style', 'color']) cssProperties.add('border-' + edge + '-' + detail);
}
const cssFunctions = new Set(('rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix linear-gradient ' +
  'radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient calc min max clamp ' +
  'minmax repeat fit-content matrix matrix3d rotate rotatex rotatey rotatez rotate3d scale scalex scaley scale3d ' +
  'translate translatex translatey translatez translate3d skew skewx skewy').split(' '));
const identifier = /^[-\w:.]+$/;
const maxMarkupLength = 4 * 1024 * 1024;

function staticValue(value: string, ids: ReadonlySet<string>, isolated: boolean): boolean {
  if (/[\\@{};<>\u0000-\u001f]|\/\*|\*\//.test(value)) return false;
  let localReferences = true;
  const withoutRefs = value.replace(/url\(\s*(["']?)#([-\w:.]+)\1\s*\)/gi, (_, _quote, id) => {
    if (!ids.has(id)) localReferences = false;
    return '';
  });
  if (!localReferences) return false;
  return Array.from(withoutRefs.matchAll(/([\w-]+)\s*\(/g)).every(([, name]) => cssFunctions.has(name.toLowerCase()) || (isolated && name === 'var'));
}

const shorthands = ('background background-position font border border-top border-bottom border-left border-right ' +
  'border-color border-width border-style border-radius margin padding gap grid-column grid-row inset overflow flex text-decoration').split(' ');

function copyStyles(source: CSSStyleDeclaration, target: CSSStyleDeclaration, ids: ReadonlySet<string>, notices?: Set<string>) {
  const isolated = !!notices;
  // With var(), CSSOM enumerates pending longhands whose values are empty.
  // Read the authored shorthand itself and apply the same static-value policy.
  const names = Array.from(source);
  if (isolated && names.some(name => !source.getPropertyValue(name))) {
    names.push(...shorthands.filter(name => source.getPropertyValue(name).includes('var(')));
  }
  for (const name of names) {
    const value = source.getPropertyValue(name);
    if (!value) continue;
    const generatedText = isolated && name === 'content' && /^(?:none|normal|"[^"]*"|'[^']*')$/.test(value);
    if ((cssProperties.has(name) || generatedText || (isolated && /^--[\w-]+$/.test(name))) && staticValue(value, ids, isolated)) {
      target.setProperty(name, value, source.getPropertyPriority(name));
    } else if (/(?:url|image-set)\s*\(/i.test(value)) {
      notices?.add(t("Linked images were not included"));
    } else if (notices && source.cssText.includes(name + ':')) {
      notices?.add(t("Some styles were not supported"));
    }
  }
}

// Whole documents open in a fresh artboard, so class/id selectors remain scoped to
// that design. Never insert a stylesheet from the clipboard into an existing artboard.
function artboardCss(input: Document, doc: Document, ids: ReadonlySet<string>, notices: Set<string>): string {
  const unsupported = t("Some styles were not supported");
  // Keep viewport conditions, never the original contents of a grouping rule.
  // Even within a media query, every selector and declaration is filtered again.
  function media(condition: string, content: string) {
    if (!/^[\w\s.,:()+%<>=\/-]+$/.test(condition) || /<\/|url\s*\(/i.test(condition) || condition === 'not all') {
      notices.add(unsupported);
      return '';
    }
    return content ? '@media ' + condition + '{' + content + '}' : '';
  }
  function cleanRules(rules: CSSRuleList, depth = 0): string {
    const result: string[] = [];
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule && depth < 8) {
        result.push(media(rule.conditionText, cleanRules(rule.cssRules, depth + 1)));
      } else if (rule instanceof CSSFontFaceRule) {
        notices.add(t("Custom fonts were not loaded"));
      } else if (rule instanceof CSSStyleRule && /^[\w.#*,:>+~\s-]+$/.test(rule.selectorText)) {
        const decl = doc.createElement('span').style;
        copyStyles(rule.style, decl, ids, notices);
        if (decl.cssText) result.push(rule.selectorText + '{' + decl.cssText + '}');
        if (rule.cssRules?.length) notices.add(unsupported);
      } else notices.add(unsupported);
    }
    return result.join('\n');
  }
  const result: string[] = [];
  for (const style of input.querySelectorAll('style')) {
    const sheet = new CSSStyleSheet();
    const css = style.textContent || '';
    if (/@import\b/i.test(css)) notices.add(t("Linked stylesheets were not loaded"));
    sheet.replaceSync(css);
    const rules = cleanRules(sheet.cssRules);
    const condition = style.getAttribute('media')?.trim();
    result.push(condition ? media(condition, rules) : rules);
  }
  return result.join('\n');
}

export function rasterData(value: string): boolean {
  // Keep self-contained raster images. SVG and HTML data URLs can contain active documents.
  return value.length <= 24 * 1024 * 1024 &&
    /^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/|gif;base64,R0lGOD|webp;base64,UklGR)[A-Za-z0-9+/]*={0,2}$/i.test(value);
}

const boardTags = new Set(['body','label','input','textarea','select','option','optgroup']);
const staticContainers = new Set(['sc-if','sc-for','form']);
const withoutBindings = (s: string) => s.replace(/\{\{[^{}]*\}\}/g, '');

function copyElement(node: Element, doc: Document, ids: ReadonlySet<string>, depth: number, notices?: Set<string>): Element | null {
  const isolated = !!notices;
  if (depth > 80) return null;
  const tag = node.localName === 'x-dc' || (isolated && staticContainers.has(node.localName)) ? 'div' : node.localName;
  const svg = node.namespaceURI === svgNS;
  if (svg ? !svgTags.has(tag) : node.namespaceURI !== htmlNS || !(htmlTags.has(tag) || (isolated && boardTags.has(tag)))) return null;
  const result = svg ? doc.createElementNS(svgNS, tag) : doc.createElement(tag);
  if (tag === 'button') result.setAttribute('type', 'button');
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    if (tag === 'input') {
      const type = (node.getAttribute('type') || 'text').toLowerCase();
      if (['hidden','password','file','image'].includes(type)) return null;
      result.setAttribute('type', ['checkbox','radio','range','number','search'].includes(type) ? type : 'text');
      if (node.hasAttribute('checked')) result.setAttribute('checked', '');
    }
    result.setAttribute('disabled', '');
    const placeholder = node.getAttribute('placeholder');
    if (placeholder) result.setAttribute('placeholder', withoutBindings(placeholder));
  }
  if (tag === 'option' && node.hasAttribute('selected')) result.setAttribute('selected', '');
  if ((svg || isolated) && identifier.test(node.id)) result.id = node.id;
  if (isolated && node.hasAttribute('class')) result.setAttribute('class', withoutBindings(node.getAttribute('class')!).trim());
  for (const attr of Array.from(node.attributes)) {
    const { name, value } = attr;
    if (/^on/i.test(name)) notices?.add(t("Scripts and external dependencies were not loaded"));
    if (svg && svgAttributes.has(name) && staticValue(value, ids, isolated)) result.setAttribute(name, value);
    if (svg && (name === 'href' || name === 'xlink:href') &&
        ((value.startsWith('#') && ids.has(value.slice(1))) || (tag === 'image' && rasterData(value)))) {
      result.setAttribute('href', value);
    }
    if (tag === 'img' && name === 'src' && rasterData(value)) result.setAttribute('src', value);
    if (!svg && ['alt', 'title', 'dir', 'lang'].includes(name)) result.setAttribute(name, value);
    if (!svg && ['width', 'height', 'colspan', 'rowspan', 'start'].includes(name) && /^\d{1,5}$/.test(value)) {
      result.setAttribute(name, value);
    }
  }
  if (tag === 'img' && !result.hasAttribute('src')) {
    // Retain the original size and alternative text without keeping a URL.
    notices?.add(t("Linked images were not included"));
    result.setAttribute('data-dc-missing-image', 'true');
    if (!result.getAttribute('alt')) result.setAttribute('alt', t("Missing image"));
  }
  if ((tag === 'image' || tag === 'use') && !result.hasAttribute('href')) notices?.add(t("Linked images were not included"));
  if (node.hasAttribute('style')) {
    // Parse individual declarations with the browser, then admit only static presentation properties.
    const source = (node as HTMLElement | SVGElement).style;
    const target = (result as HTMLElement | SVGElement).style;
    copyStyles(source, target, ids, notices);
  }
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.textContent || '';
      result.append(doc.createTextNode(isolated ? withoutBindings(text) : text));
    }
    else if (child.nodeType === Node.ELEMENT_NODE) {
      const clean = copyElement(child as Element, doc, ids, depth + 1, notices);
      if (clean) result.append(clean);
    }
  }
  return result;
}

function vectorIds(elements: NodeListOf<Element>) {
  return new Set(Array.from(elements).filter(el => el.namespaceURI === svgNS && identifier.test(el.id)).map(el => el.id));
}

export function cleanArtboard(markup: string, notices: Set<string>): string {
  if (!markup || markup.length > maxMarkupLength) return '';
  // Detached HTML documents have no browsing context. Parsing here retains the
  // document body and stylesheet selectors without activating scripts or resources.
  const input = document.implementation.createHTMLDocument('');
  input.documentElement.innerHTML = markup;
  const elements = input.querySelectorAll('*');
  if (elements.length > 10000) return '';
  if (input.querySelector('sc-for,sc-if,[sc-for],[sc-if],script[type="text/x-dc"]') || markup.includes('{{')) {
    notices.add(t("Dynamic templates were not expanded"));
  }
  if (input.querySelector('input,textarea,select,form')) notices.add(t("Form controls are static"));
  if (input.querySelector('script')) notices.add(t("Scripts and external dependencies were not loaded"));
  if (input.querySelector('link[rel~="stylesheet"]')) notices.add(t("Linked stylesheets were not loaded"));
  if (input.querySelector('link[as="font"]')) notices.add(t("Custom fonts were not loaded"));
  if (input.querySelector('[srcset], picture, [poster]')) notices.add(t("Linked images were not included"));
  const doc = document.implementation.createHTMLDocument('');
  const ids = vectorIds(elements);
  const body = copyElement(input.body, doc, ids, 0, notices);
  if (!body) return '';
  doc.body.replaceWith(body);
  const css = artboardCss(input, doc, ids, notices);
  // A JS-only mount node, once its scripts are removed, contains no design.
  if (!body.textContent?.trim() && !body.querySelector('img,path,rect,circle,line,text,ellipse,polygon,polyline,hr,input,textarea,select') &&
      !/(?:background|border|box-shadow|content)\s*[-\w]*\s*:/i.test(css + body.outerHTML)) return '';
  const style = doc.createElement('style');
  style.textContent = 'body{margin:0}\n' + css;
  doc.head.append(style);
  return '<!doctype html>' + doc.documentElement.outerHTML;
}

function cleanMarkup(markup: string, doc: Document, notices: Set<string>, limit = maxMarkupLength): Element[] {
  if (!markup || markup.length > limit) return [];
  const input = doc.createElement('template');
  input.innerHTML = markup;
  const elements = input.content.querySelectorAll('*');
  if (elements.length > 10000) return [];
  // A fragment may be inserted into an existing design. Do not apply global
  // media rules there, but make the loss visible to the person pasting it.
  if (Array.from(input.content.querySelectorAll('style')).some(style =>
    style.hasAttribute('media') || /@media\b/i.test(style.textContent || ''))) {
    notices.add(t("Media queries require a separate artboard"));
  }
  const ids = vectorIds(elements);
  const roots: Element[] = [];
  for (const node of Array.from(input.content.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      const span = doc.createElement('span');
      span.textContent = node.textContent;
      roots.push(span);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const clean = copyElement(node as Element, doc, ids, 0);
      if (clean) roots.push(clean);
    }
  }
  return roots;
}

export function importExternalClipboard(data: ExternalClipboardData, ownSvg = false): CanvasClip | null {
  const doc = document.implementation.createHTMLDocument('');
  const text = data.text ?? '';
  let html = data.html;
  let figmaLayers = false;
  if (data.html?.includes('data-appifact-object')) {
    const native = importClaudeClipboard(data.html, cleanArtboard);
    if (native) return native;
    // An unreadable private payload may still include an HTML preview.
    if (html && html.length <= maxMarkupLength) {
      const template = doc.createElement('template');
      template.innerHTML = html;
      const marker = template.content.querySelector('[data-appifact-object]');
      if (marker && !marker.firstElementChild && !marker.textContent?.trim()) html = undefined;
    }
  }
  // A marker copied in another browser origin has no local cache entry. Its HTML
  // children still carry the editable DOM structure, unlike the vector preview.
  let editableFragment: string | undefined;
  if (html && html.length <= maxMarkupLength && /data-(?:design-canvas-copy|buffer)/i.test(html)) {
    const template = doc.createElement('template');
    template.innerHTML = html;
    editableFragment = template.content.querySelector('[data-design-canvas-copy]')?.innerHTML;
    figmaLayers = !!template.content.querySelector('[data-buffer][data-metadata],span[data-buffer*="(figma)"]');
    if (figmaLayers) html = Array.from(template.content.querySelectorAll('svg, img'))
      .filter(el => !el.parentElement?.closest('svg')).map(el => el.outerHTML).join('');
  }
  const rootTag = text.match(/^\s*(?:<\?xml\s[^>]*>\s*)?<([a-z][\w-]*)\b/i)?.[1].toLowerCase();
  const plainMarkup = rootTag && (rootTag === 'svg' || htmlTags.has(rootTag));
  let roots: Element[] = [];
  const notices = new Set<string>();
  let source = 'external';
  for (const markup of [editableFragment, data.svg, html, plainMarkup ? text : undefined]) {
    if (!markup) continue;
    notices.clear();
    // Our own SVG may contain embedded PNGs. Keep the normal markup limit for
    // external input and the same element count and sanitization for both.
    roots = cleanMarkup(markup, doc, notices, ownSvg && markup === data.svg ? 32 * 1024 * 1024 : maxMarkupLength);
    if (roots.length) break;
  }
  if ((!roots.length || (roots.length === 1 && roots[0].matches('img[data-dc-missing-image]'))) &&
      data.png && rasterData(data.png)) {
    const img = doc.createElement('img');
    img.src = data.png;
    roots = [img];
  }
  if (!roots.length && !figmaLayers && text.trim() && text.length <= maxMarkupLength && !plainMarkup) {
    const label = doc.createElement('div');
    label.style.whiteSpace = 'pre-wrap';
    label.textContent = text;
    roots.push(label);
    source = 'external:text';
  }
  if (!roots.length) return null;

  // Clipboard HTML has no measured rectangles. Measure an isolated, already-clean fragment,
  // so named SVG gradients work and adjacent blocks keep their relative placement.
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;contain:strict;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const surface = document.createElement('div');
  surface.style.cssText = 'position:relative;width:max-content;max-width:800px;font:16px/1.3 sans-serif;';
  for (const el of roots) {
    if (el.namespaceURI === svgNS && el.localName === 'svg' && !el.hasAttribute('width') && !el.hasAttribute('height')) {
      const box = el.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
      if (box?.length === 4 && box[2] > 0 && box[3] > 0 && box.every(Number.isFinite)) {
        el.setAttribute('width', String(box[2]));
        el.setAttribute('height', String(box[3]));
      }
    }
    surface.append(el);
  }
  shadow.append(surface);
  document.body.append(host);
  try {
    const items = roots.map(el => {
      const r = el.getBoundingClientRect();
      let width = r.width, height = r.height;
      // PNG IHDR width and height are available without waiting for an asynchronous image decode.
      if (el.localName === 'img' && !el.hasAttribute('width') && !el.hasAttribute('height') && !el.hasAttribute('style')) {
        const src = el.getAttribute('src') || '';
        if (src.startsWith('data:image/png;base64,') && src.length >= 54) {
          const header = Uint8Array.from(atob(src.slice(22, 54)), c => c.charCodeAt(0));
          if (header.length >= 24) {
            const view = new DataView(header.buffer);
            width = Math.min(16384, view.getUint32(16));
            height = Math.min(16384, view.getUint32(20));
          }
        }
      }
      const html = el.outerHTML;
      return { html, styledHtml: html, rect: { left: r.left, top: r.top, width: Math.max(1, width), height: Math.max(1, height) } };
    });
    if (surface.querySelector('img[data-dc-missing-image]')) notices.add(t("Linked images were not included"));
    return { kind: 'elements', source, items, importNotice: [...notices].join('\n') || undefined };
  } finally {
    host.remove();
  }
}
