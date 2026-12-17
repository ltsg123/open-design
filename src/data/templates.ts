import { DesignProject, TweakControl, TweakValue, TweakValues } from '../types/design';

export const EDITMODE_REGEX = /\/\*EDITMODE-BEGIN\*\/[\s\S]*?\/\*EDITMODE-END\*\//;

export const TWEAK_KEY_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;

/** Strip characters that could break out of a CSS declaration or an HTML attribute. */
function sanitizeTweakText(raw: string): string {
  return raw.replace(/[{};<>"\\]/g, '').slice(0, 200);
}

export function resolveTweakValues(controls: TweakControl[] | undefined, values: TweakValues | undefined): TweakValues {
  const out: TweakValues = {};
  for (const c of controls || []) {
    const v = values?.[c.key];
    out[c.key] = v === undefined ? c.default : v;
  }
  return out;
}

export function formatTweakCssValue(control: TweakControl, value: TweakValue): string {
  if (control.editor === 'boolean') return value ? '1' : '0';
  if (control.editor === 'range' || control.editor === 'int' || control.editor === 'float') {
    const n = typeof value === 'number' ? value : Number(value);
    return `${Number.isFinite(n) ? n : 0}${control.unit ? sanitizeTweakText(control.unit) : ''}`;
  }
  return sanitizeTweakText(String(value));
}

/** `data-<key>` attributes for enum/boolean controls so CSS can branch on them. */
export function tweakDataAttributes(controls: TweakControl[] | undefined, values: TweakValues | undefined): Record<string, string> {
  const resolved = resolveTweakValues(controls, values);
  const attrs: Record<string, string> = {};
  for (const c of controls || []) {
    if (c.editor === 'enum') attrs[`data-${c.key}`] = sanitizeTweakText(String(resolved[c.key]));
    if (c.editor === 'boolean') attrs[`data-${c.key}`] = resolved[c.key] ? 'true' : 'false';
  }
  return attrs;
}

export function buildTweakCssBlock(controls: TweakControl[] | undefined, values: TweakValues | undefined): string {
  const resolved = resolveTweakValues(controls, values);
  const lines = (controls || []).map((c) => `  --${c.key}: ${formatTweakCssValue(c, resolved[c.key])};`);
  return `/*EDITMODE-BEGIN*/\n:root {\n${lines.join('\n')}\n}\n/*EDITMODE-END*/`;
}

function escapeAttr(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

/**
 * Write tweak values into the artboard HTML itself (EDITMODE `:root` block + `data-*` on <body>)
 * so exports and other tools see exactly what the canvas shows.
 */
export function syncTweaksIntoHtml(html: string, controls: TweakControl[] | undefined, values: TweakValues | undefined): string {
  if (!controls || controls.length === 0) return html;
  const block = buildTweakCssBlock(controls, values);
  let next = html;
  if (EDITMODE_REGEX.test(next)) {
    next = next.replace(EDITMODE_REGEX, block);
  } else if (/<style[^>]*>/i.test(next)) {
    next = next.replace(/<style[^>]*>/i, (m) => `${m}\n${block}\n`);
  } else if (/<\/head>/i.test(next)) {
    next = next.replace(/<\/head>/i, `<style>\n${block}\n</style>\n</head>`);
  } else {
    next = `<style>\n${block}\n</style>\n${next}`;
  }

  const attrs = tweakDataAttributes(controls, values);
  const keys = Object.keys(attrs);
  if (keys.length > 0) {
    next = next.replace(/<body\b([^>]*)>/i, (_m, rawAttrs: string) => {
      let a = rawAttrs;
      for (const k of keys) {
        const re = new RegExp(`\\s${k}="[^"]*"`, 'i');
        a = re.test(a) ? a.replace(re, ` ${k}="${escapeAttr(attrs[k])}"`) : `${a} ${k}="${escapeAttr(attrs[k])}"`;
      }
      return `<body${a}>`;
    });
  }
  return next;
}

/** Levers used by the built-in starter layouts (the agent declares its own per design). */
export const STARTER_TWEAK_CONTROLS: TweakControl[] = [
  { key: 'accent', label: 'Accent', editor: 'color', default: '#D97757', options: ['#D97757', '#3B6EA5', '#4A7C59', '#7C5286'] },
  { key: 'surface', label: 'Surface', editor: 'enum', default: 'cream', options: ['cream', 'white', 'stone', 'dark'] },
  { key: 'radius', label: 'Corner radius', editor: 'range', default: 12, min: 0, max: 28, step: 1, unit: 'px' },
  { key: 'density', label: 'Density', editor: 'float', default: 1, min: 0.8, max: 1.3, step: 0.02 },
];

const STARTER_SURFACE_CSS = `
body[data-surface="cream"] { --bg: #FAF9F5; --surface: #FFFFFF; --ink: #141413; --muted: #5E5D59; --border: rgba(20,20,19,0.10); }
body[data-surface="white"] { --bg: #FFFFFF; --surface: #F7F7F5; --ink: #141413; --muted: #5E5D59; --border: rgba(20,20,19,0.10); }
body[data-surface="stone"] { --bg: #F0EEE6; --surface: #FAF9F5; --ink: #1F1E1B; --muted: #5C5A53; --border: rgba(20,20,19,0.12); }
body[data-surface="dark"] { --bg: #1B1A18; --surface: #262522; --ink: #F3F1EA; --muted: #B5B2A8; --border: rgba(255,255,255,0.12); }`;

function starterDocument(title: string, values: TweakValues, bodyCss: string, bodyHtml: string): string {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
/*EDITMODE-BEGIN*/
/*EDITMODE-END*/
${STARTER_SURFACE_CSS}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif; }
${bodyCss}
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
  return syncTweaksIntoHtml(html, STARTER_TWEAK_CONTROLS, values);
}

/** Placeholder artboard a person starts from by hand (Heading / A line of text / Button). */
export function buildStarterArtboardHtml(title: string, values: TweakValues = {}, chinese = false): string {
  return starterDocument(
    title,
    values,
    `.frame { min-height: 100vh; padding: calc(64px * var(--density)); display: flex; flex-direction: column; justify-content: center; gap: calc(20px * var(--density)); }
h1 { margin: 0; font-size: 56px; line-height: 1.1; letter-spacing: -0.02em; }
p { margin: 0; font-size: 18px; color: var(--muted); max-width: 560px; }
a.button { align-self: flex-start; display: inline-flex; align-items: center; min-height: 44px; padding: 0 22px; border-radius: var(--radius); background: var(--accent); color: #fff; font-weight: 600; text-decoration: none; }`,
    `<main class="frame">
  <h1>${chinese ? '示例标题' : 'Heading'}</h1>
  <p>${chinese ? '双击修改文字，也可以删除这张示例画板。' : 'A line of text'}</p>
  <a class="button" href="#">${chinese ? '按钮' : 'Button'}</a>
</main>`,
  ).replace('<html lang="en">', chinese ? '<html lang="zh-CN">' : '<html lang="en">');
}

/** Placeholder shown before the first board loads; never written to disk. */
export const EMPTY_PROJECT: DesignProject = {
  id: '__loading__',
  folder: 'design',
  title: 'Open Design',
  canvasTitle: 'Open Design',
  designSystem: '',
  headings: [],
  artboards: [],
  stickyNotes: [],
  comments: [],
};
