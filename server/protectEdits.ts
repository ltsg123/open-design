import type { ArtboardItem, DesignProject } from '../src/types/design';

// Compare authored declarations, not rendered pixels. Do not execute project
// code on the server. Keep node order and selectors so a preserved transform
// cannot silently switch from one heading to another.
function authored(html: string) {
  const text: string[] = [];
  const layout: string[] = [];
  const colors: string[] = [];
  const structure: string[] = [];
  const scripts: string[] = [];
  function css(raw: string, selector = '') {
    const source = raw.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of source.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;}]+)/g)) {
      const prop = m[1].toLowerCase(), value = m[2].trim();
      const pair = selector + ' ' + prop + ':' + value;
      const color = /^(?:.*color|background.*|fill|stroke|box-shadow|text-shadow|opacity|filter|outline|border(?:-(?:top|right|bottom|left))?)$/.test(prop);
      const colorToken = prop.startsWith('--') && /#|(?:rgb|hsl|oklch|color|lab|lch)\(/i.test(value);
      if (color || prop.startsWith('--')) colors.push(pair);
      if ((!color && !colorToken) || /^border/.test(prop)) layout.push(pair);
      if (prop === 'content') text.push(pair);
    }
  }
  const source = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, block => { scripts.push(block); return ''; })
    .replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_, block: string) => {
      for (const rule of block.split('}')) {
        const idx = rule.lastIndexOf('{');
        if (idx < 0) continue;
        const selector = rule.slice(0, idx).trim();
        css(rule.slice(idx + 1), selector);
      }
      return '';
    }).replace(/<!--[\s\S]*?-->/g, '');
  for (const match of source.matchAll(/<(?:[^>"']|"[^"]*"|'[^']*')*>|[^<]+/g)) {
    const token = match[0];
    if (!token.startsWith('<')) {
      if (token.trim()) text.push(token);
      continue;
    }
    const tag = token.match(/^<\/?[\w:-]+/)?.[0] || '';
    const identity = [tag];
    layout.push(tag);
    colors.push(tag);
    for (const attr of token.matchAll(/\s+([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      const name = attr[1].toLowerCase(), value = attr[2] ?? attr[3] ?? attr[4];
      const pair = name + '=' + value;
      if (name === 'style') css(value);
      else if (/^(?:title|value|alt|placeholder|aria-label)$/.test(name)) text.push(pair);
      else if (/^(?:fill|color|stroke|bgcolor|opacity)$/.test(name)) colors.push(pair);
      else if (/^(?:id|class|data-dc-origin)$/.test(name)) identity.push(pair);
      else if (/^(?:width|height|viewbox|transform|x|y|cx|cy|d|points)$/.test(name)) layout.push(pair);
    }
    structure.push(identity.join(' '));
  }
  return { text, layout, colors, structure, scripts };
}

export function blockedEdit(guard: DesignProject['aiGuard'], old: ArtboardItem, next: ArtboardItem): string | undefined {
  if (!guard) return;
  if (guard.artboardIds && !guard.artboardIds.includes(old.id)) return 'outside the selected artboard scope';
  if (!guard.position && !guard.copy && !guard.colors) return;
  const before = authored(old.html);
  const after = authored(next.html);
  const changed = (part: keyof typeof before) => JSON.stringify(before[part]) !== JSON.stringify(after[part]);
  if (changed('scripts')) return 'executable content changed while manual edits are protected';
  if (guard.copy && (changed('text') || old.title !== next.title)) return 'protected copy changed';
  if ((guard.colors || guard.position) && changed('structure')) return 'protected element structure or selectors changed';
  if (guard.position && (old.width !== next.width || old.height !== next.height || old.kind !== next.kind || changed('layout'))) {
    return 'protected layout or position changed';
  }
  if (guard.colors && changed('colors')) return 'protected colors changed';
}
