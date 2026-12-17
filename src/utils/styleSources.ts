import type { ArtboardItem, TweakControl, TweakValue } from '../types/design';
import { syncTweaksIntoHtml } from '../data/templates';

export interface Declaration {
  selector: string;
  property: string;
  value: string;
  inline: boolean;
  inherited: boolean;
  count: number;
  editable: boolean;
  write(value: string): string;
}

// Retain source offsets so changing a declaration preserves comments, scripts,
// unrelated whitespace and the tweak block. Nested at-rules stay in the editor.
function declarations(css: string, add: (selector: string, property: string, start: number, end: number) => void) {
  let depth = 0, bracket = 0, start = 0, colon = -1, selector = '';
  for (const token of css.matchAll(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|[{};:()]/g)) {
    const i = token.index!, char = token[0];
    if (char === '(') bracket++;
    if (char === ')') bracket--;
    if (bracket) continue;
    if (char === '{') {
      if (!depth) selector = css.slice(start, i).replace(/\/\*[\s\S]*?\*\//g, '').trim();
      depth++;
      start = i + 1;
      colon = -1;
    } else if (char === ':' && depth === 1 && colon < 0) colon = i;
    else if (char === ';' || char === '}') {
      if (depth === 1 && colon > start && selector && !selector.startsWith('@')) {
        const key = css.slice(start, colon).replace(/\/\*[\s\S]*?\*\//g, '').trim();
        const raw = css.slice(colon + 1, i).replace(/\s*!important\s*$/i, '');
        const value = raw.trim();
        const begin = colon + 1 + raw.indexOf(value);
        if (value && /^[-\w]+$/.test(key)) add(selector, key, begin, begin + value.length);
      }
      if (char === '}') depth--;
      start = i + 1;
      colon = -1;
    }
  }
}

const inherited = /^(?:--|color$|font|line-height|letter-spacing|text-align|text-transform|visibility|white-space|word-spacing|cursor|direction|list-style|fill|stroke)/;
const locked = '[data-dc-locked="true"]';

export function styleSources(html: string, selected?: string): Declaration[] {
  // A disconnected document has no browsing context and never executes authored scripts.
  const doc = document.implementation.createHTMLDocument('');
  doc.documentElement.innerHTML = html;
  const result: Declaration[] = [];
  let target: Element | null = null;
  try { target = selected ? doc.querySelector(selected) : null; } catch { return []; }
  if (selected && !target) return [];
  const selectorFor = (node: Element) => {
    if (node.id) return '#' + CSS.escape(node.id);
    const path: string[] = [];
    for (let el: Element | null = node; el?.parentElement; el = el.parentElement) {
      path.unshift(el.localName + ':nth-child(' + (Array.from(el.parentElement.children).indexOf(el) + 1) + ')');
      if (el === doc.body) break;
    }
    return path.join(' > ');
  };
  const nodes = target ? [target] : Array.from(doc.body.querySelectorAll('[style]'));
  if (target) for (let ancestor = target.parentElement; ancestor; ancestor = ancestor.parentElement) nodes.push(ancestor);
  for (const node of nodes) {
    if (!node.hasAttribute('style')) continue;
    const style = (node as HTMLElement).style;
    if (!style) continue;
    const ancestor = !!target && node !== target;
    for (const property of Array.from(style)) {
      if (ancestor && !inherited.test(property)) continue;
      const value = style.getPropertyValue(property);
      const selector = selectorFor(node);
      result.push({ property, value, selector, inline: true, count: 1, inherited: ancestor,
        editable: !node.closest(locked) && doc.querySelectorAll(selector).length === 1,
        write: next => {
          const old = node.getAttribute('style')!;
          style.setProperty(property, next, style.getPropertyPriority(property));
          const updated = '<!doctype html>\n' + doc.documentElement.outerHTML;
          node.setAttribute('style', old);
          return updated;
        } });
    }
  }
  for (const block of doc.querySelectorAll('style:not([media])')) {
    const css = block.textContent || '';
    const offset = html.indexOf(css);
    const identifiable = offset >= 0 && html.lastIndexOf(css) === offset && /<style\b[^>]*>$/i.test(html.slice(0, offset));
    const cache = new Map<string, Element[]>();
    declarations(css, (selector, property, start, end) => {
      let matched = cache.get(selector);
      if (!matched) {
        try { matched = Array.from(doc.querySelectorAll(selector)); } catch { return; }
        cache.set(selector, matched);
      }
      if (!matched.length) return;
      const ancestor = !!target && !matched.includes(target);
      if (ancestor && (!inherited.test(property) || !matched.some(el => el.contains(target)))) return;
      const value = css.slice(start, end);
      const editable = identifiable && !value.includes('/*') && !matched.some(el => el.closest(locked)) &&
        css.lastIndexOf('/*EDITMODE-BEGIN*/', start) <= css.lastIndexOf('/*EDITMODE-END*/', start);
      result.push({ property, value, selector, inline: false, count: matched.length, inherited: ancestor, editable,
        write: next => html.slice(0, offset + start) + next + html.slice(offset + end) });
    });
  }
  return result;
}

export function tweakDefault(decl: Declaration): TweakValue | undefined {
  if (!decl.editable || decl.value.includes('var(')) return;
  if (/^(?:color|background|background-color|border-color)$/.test(decl.property)) {
    if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(decl.value)) return decl.value;
    const color = decl.value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
    if (color) {
      const channels = color.slice(1, 4).map(Number);
      if (color[4]) channels.push(Math.round(Number(color[4]) * 255));
      if (channels.every(c => c >= 0 && c <= 255)) return '#' + channels.map(c => c.toString(16).padStart(2, '0')).join('');
    }
  }
  if (/^(?:font-size|letter-spacing|(?:row-|column-)?gap|(?:padding|margin)(?:-(?:top|bottom|left|right))?)$/.test(decl.property) &&
    /^(?:-?[\d.]+px|0)$/.test(decl.value) && Number.isFinite(parseFloat(decl.value))) return parseFloat(decl.value);
}

export function installTweak(board: ArtboardItem, source: Declaration, key: string, label: string, linkedBoardIds: string[]) {
  const value = tweakDefault(source);
  if (value === undefined || board.locked || board.hidden) return board;
  const control: TweakControl = { key, label, default: value, editor: typeof value === 'number' ? 'range' : 'color' };
  if (linkedBoardIds.length > 1) control.linkedBoardIds = linkedBoardIds;
  if (typeof value === 'number') {
    control.unit = 'px';
    control.min = Math.min(0, value);
    control.max = Math.max(128, value * 2);
    control.step = Number.isInteger(value) ? 1 : .1;
  }
  const tweakControls = [...(board.tweakControls || []), control];
  const tweaks = { ...board.tweaks, [key]: value };
  const html = syncTweaksIntoHtml(source.write('var(--' + key + ', ' + source.value + ')'), tweakControls, tweaks);
  return { ...board, tweakControls, tweaks, html };
}
