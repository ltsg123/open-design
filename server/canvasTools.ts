import { randomUUID } from 'node:crypto';
import { checkpoint, projectHistory } from './projectHistory';
import { blockedEdit } from './protectEdits';
import type { HistoryCommand } from '../src/types/review';
import { isDeepStrictEqual } from 'node:util';
import {
  ArtboardItem,
  CanvasHeadingItem,
  CanvasPage,
  DesignProject,
  StickyColor,
  StickyNoteItem,
  TweakControl,
  TweakEditor,
  TweakValue,
  TweakValues,
} from '../src/types/design';
import { stickyPalette } from '../src/utils/stickyColors';
import { commentTarget, getProjectPages, syncProjectPages } from '../src/utils/pageHelpers';
import { publishPreview } from './previewPublisher';
import { EDITMODE_REGEX, TWEAK_KEY_PATTERN, buildStarterArtboardHtml, resolveTweakValues, syncTweaksIntoHtml, STARTER_TWEAK_CONTROLS } from '../src/data/templates';
import { createUpdateChecker } from './updateCheck';
import { canInstallUpdate, installUpdate, isUpdatePrepared } from './updateInstall';
import { BoardStore, safeFileName, safeId } from './boardStore';
import { CanvasState, CanvasViewState } from './canvasState';
import { BatchExportFormat, ExportFormat, exportArtboardToDisk, exportProjectToDisk, getDownloadsDir, revealExportedPath, saveFeedbackToDisk, writeClipboardPng, writeSystemClipboard } from './exportService';

const updatesManagedByCodex = process.env.DESIGN_CANVAS_INSTALL_CHANNEL === 'codex-plugin';
const checkForUpdate = createUpdateChecker();

export const APP_URI = 'ui://design-canvas/app.html';

export interface ToolResult {
  _meta?: Record<string, unknown>;
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface ToolContext {
  store: BoardStore;
  state: CanvasState;
  conversation?: string;
  /** which surface is calling: an AI host (stdio) or the local browser canvas */
  client: CanvasViewState['client'];
  /** open_design_canvas side effects owned by the transport (browser fallback) */
  onOpenCanvas?: (projectId: string, openInBrowser: boolean) => Promise<{ browserUrl?: string; note?: string; viewMeta?: { browserUrl?: string; preferSidePanel: boolean } }>;
}

const ok = (text: string, structuredContent?: Record<string, unknown>): ToolResult => ({
  content: [{ type: 'text', text }],
  ...(structuredContent ? { structuredContent } : {}),
});
const fail = (text: string): ToolResult => ({ isError: true, content: [{ type: 'text', text }] });

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

const TWEAK_EDITORS: TweakEditor[] = ['color', 'range', 'int', 'float', 'boolean', 'enum', 'text'];
const STICKY_COLORS: StickyColor[] = [...stickyPalette.map(color => color.id), 'sand'];
const DEVICE_SIZES = {
  desktop: { width: 1440, height: 1024 },
  tablet: { width: 834, height: 1194 },
  mobile: { width: 390, height: 844 },
} as const;
const ROW_GAP = 120;
/** Room above a row for its section title, clear of the artboard name labels even when zoomed far out */
const SECTION_SPACE = 240;
const COLUMN_GAP = 80;
const LEFT = 60;
const MAX_ARTBOARDS_PER_CALL = 6;
const MAX_NOTES_PER_CALL = 6;

const tweakControlSchema = {
  type: 'object',
  description:
    'Optional control that writes a CSS variable --<key>. Enum and boolean controls also set data-<key> on <body>.',
  properties: {
    key: { type: 'string', description: 'Unique kebab-case key' },
    label: { type: 'string', description: 'Short label shown in the Tweaks panel' },
    editor: { type: 'string', enum: TWEAK_EDITORS },
    default: {
      type: 'string',
      description: 'Initial value as text. Match the existing design value.',
    },
    options: {
      type: 'array',
      items: { type: 'string' },
      description: 'Allowed enum values or optional color swatches.',
    },
    min: { type: 'number' },
    max: { type: 'number' },
    step: { type: 'number' },
    unit: { type: 'string', description: 'Appended to numbers in CSS, e.g. "px"' },
    section: { type: 'string', description: 'Optional group name in the panel' },
  },
  required: ['key', 'label', 'editor', 'default'],
};

const artboardInputSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Name shown above the frame.' },
    fileName: { type: 'string', description: 'HTML file name (made unique if taken).' },
    html: {
      type: 'string',
      description:
        'One HTML document. Embed the original styles and assets for offline display. Report unavailable resources without substituting artwork.',
    },
    kind: {
      type: 'string',
      enum: ['page', 'fixed'],
      description: 'Frame type. Defaults to page for desktop and fixed for mobile or tablet.',
    },
    device: {
      type: 'string',
      enum: ['desktop', 'tablet', 'mobile'],
      description: 'Size preset: desktop 1440×1024, tablet 834×1194, mobile 390×844.',
    },
    width: { type: 'number', description: 'Original viewport width in px, 200–4000. Overrides device.' },
    height: { type: 'number', description: 'Original viewport height in px, 200–12000. Overrides device.' },
    recommended: { type: 'boolean' },
    tweaks: { type: 'array', maxItems: 12, items: tweakControlSchema, description: 'Only for requested interactive controls. Omit to keep the HTML unchanged.' },
  },
  required: ['title', 'html'],
};

const stickyInputSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    bullets: { type: 'array', items: { type: 'string' } },
    color: { type: 'string', enum: STICKY_COLORS },
  },
  required: ['title', 'bullets'],
};

const PANE_META = {
  ui: { resourceUri: APP_URI },
  'openai/ui': { preferredModelDisplayMode: 'fullscreen' },
};
const APP_ONLY = { ui: { visibility: ['app'] } };
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const WRITES = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export const TOOL_DEFINITIONS = [
  {
    name: 'open_design_canvas',
    title: 'Open Design',
    description:
      'Open or resume Open Design when the user requests a canvas or a visual draft of a website, app screen, dashboard or prototype (e.g. “设计一个首页”), even without naming Open Design. ' +
      'Skip architecture, database, API, code-only and advice-only requests. Respect explicit tool choices. Open once for the initial draft or when explicitly asked to reopen. For existing designs start with get_canvas_feedback. Never reopen to edit, refresh or verify a change. If the subject of “设计” is unclear, ask what to design.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Saved canvas to reopen. Omit for the current conversation’s canvas.' },
        focusArtboardId: { type: 'string', description: 'Artboard to pan to.' },
        openInBrowser: { type: 'boolean', description: 'Set true only in a terminal session when the person requests a browser canvas.' },
      },
    },
    annotations: WRITES,
    _meta: PANE_META,
  },
  {
    name: 'create_artboards',
    title: 'Create artboards',
    description:
      'Create a new visual design in Open Design from HTML. Add new screens or requested alternatives to the linked canvas without reopening it. Each call adds up to six boards. For revisions use update_artboard.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: {
          type: 'string',
          description: 'Existing canvas to add to, or a new kebab-case id to start a canvas. Omit to use the current canvas.',
        },
        projectTitle: { type: 'string', description: 'Title when starting a new canvas.' },
        sectionTitle: { type: 'string', description: 'Title shown above this row (for a group of artboards).' },
        artboards: { type: 'array', minItems: 1, maxItems: MAX_ARTBOARDS_PER_CALL, items: artboardInputSchema },
        stickyNotes: { type: 'array', maxItems: MAX_NOTES_PER_CALL, items: stickyInputSchema },
      },
      required: ['artboards'],
    },
    annotations: WRITES,
  },
  {
    name: 'read_artboard',
    title: 'Read artboard',
    description:
      'Read one artboard\'s current HTML, htmlVersion, size and tweaks. Always read before update_artboard: the person may have edited it by hand.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        artboardId: { type: 'string', description: 'Artboard id or fileName.' },
      },
      required: ['artboardId'],
    },
    annotations: READ_ONLY,
  },
  {
    name: 'update_artboard',
    title: 'Update artboard',
    description:
      'Revise the existing Open Design artboard in place for visual follow-ups like “再清爽一点” or “make the title larger”. The canvas syncs automatically. Preserve unrelated content and manual edits. HTML replacement requires baseVersion from read_artboard.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        artboardId: { type: 'string', description: 'Artboard id or fileName.' },
        baseVersion: { type: 'number', description: 'htmlVersion from read_artboard. Required with html.' },
        html: { type: 'string', description: 'Full replacement HTML document, keeping the person\'s hand edits.' },
        title: { type: 'string' },
        kind: { type: 'string', enum: ['page', 'fixed'] },
        width: { type: 'number' },
        height: { type: 'number' },
        tweaks: { type: 'array', maxItems: 12, items: tweakControlSchema, description: 'Replaces the tweak controls.' },
        tweakValues: {
          type: 'array',
          description: 'Set current tweak values.',
          items: {
            type: 'object',
            properties: { key: { type: 'string' }, value: { type: 'string' } },
            required: ['key', 'value'],
          },
        },
        addressedCommentIds: {
          type: 'array', items: { type: 'string' },
          description: 'IDs of open comments on this artboard specifically addressed by this update. Marks them ready for human review, never resolved.',
        },
        summary: { type: 'string', description: 'One line on what changed, or the actual reason for no change. Posted as a reply to addressedCommentIds.' },
      },
      required: ['artboardId', 'summary'],
    },
    annotations: WRITES,
  },
  {
    name: 'add_sticky_notes',
    title: 'Add sticky notes',
    description: 'Add short sticky notes to the canvas (below a given artboard, or below everything).',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        nearArtboardId: { type: 'string', description: 'Place the notes under this artboard.' },
        notes: { type: 'array', minItems: 1, maxItems: MAX_NOTES_PER_CALL, items: stickyInputSchema },
      },
      required: ['notes'],
    },
    annotations: WRITES,
  },
  {
    name: 'get_canvas_feedback',
    title: 'Get canvas feedback',
    description:
      'For visual edits in a design conversation, including “把按钮改成蓝色” or “重新设计一下”, check the current artboards, selection, comments, manual edits, tweaks and notes here. ' +
      'If chatLinked, omit projectId to follow the current chat. Otherwise reuse the returned ID. A user-specified target takes precedence. Clarify ambiguous targets before editing.',
    inputSchema: { type: 'object', properties: { projectId: { type: 'string' } } },
    annotations: READ_ONLY,
  },
  {
    name: 'list_design_projects',
    title: 'List canvases',
    description: 'List saved canvases with artboard and open-comment counts, most recent first.',
    inputSchema: { type: 'object', properties: {} },
    annotations: READ_ONLY,
  },

  // --- App-only tools: called by the canvas UI, hidden from the model ---
  {
    name: 'app_project_history',
    description: 'App-only: local checkpoints, review, project duplication and handoff.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' }, command: { type: 'object' } },
      required: ['projectId', 'command'],
    },
    _meta: APP_ONLY,
  },
  {
    name: 'app_check_update',
    description: 'App-only: check the Open Design download site for a newer stable version.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'app_install_update',
    description: 'App-only: prepare the advertised signed update for the next canvas service start.',
    inputSchema: { type: 'object', properties: { version: { type: 'string' } }, required: ['version'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'app_get_board',
    description: 'App-only: load a canvas with all artboard HTML, plus the canvas list.',
    inputSchema: { type: 'object', properties: { projectId: { type: 'string' } } },
    _meta: APP_ONLY,
  },
  {
    name: 'app_link_project',
    description: 'App-only: link this chat to a saved project after the person chooses it in the project menu.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' }, expectedProjectId: { type: ['string', 'null'] } },
      required: ['projectId', 'expectedProjectId'], additionalProperties: false,
    },
    annotations: WRITES,
    _meta: APP_ONLY,
  },
  {
    name: 'app_save_board',
    description: 'App-only: persist the person\'s canvas edits.',
    inputSchema: { type: 'object', properties: { project: { type: 'object' } }, required: ['project'] },
    _meta: APP_ONLY,
  },
  {
    name: 'app_create_project',
    description: 'App-only: create a blank canvas or an editable example.',
    inputSchema: { type: 'object', properties: { title: { type: 'string' }, starter: { type: 'boolean' }, language: { type: 'string' } } },
    _meta: APP_ONLY,
  },
  {
    name: 'app_poll',
    description: 'App-only: report the view (selection, page) and learn about newer revisions or agent activity.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' }, view: { type: 'object' } },
    },
    _meta: APP_ONLY,
  },
  {
    name: 'app_export_artboard',
    description: 'App-only: export an artboard or selected element to a file or clipboard payload.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['html', 'html-zip', 'png', 'jpeg', 'pdf', 'svg'] },
        fileName: { type: 'string' },
        html: { type: 'string' },
        svgContent: { type: 'string' },
        scale: { type: 'number', enum: [0.5, 1, 2, 4] },
        paper: { type: 'string', enum: ['a4', 'letter', 'artboard'] },
        background: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$' },
        selector: { type: 'string' },
        destination: { type: 'string', enum: ['file', 'clipboard'] },
        width: { type: 'number' },
        height: { type: 'number' },
      },
      required: ['format', 'fileName', 'html'],
    },
    _meta: APP_ONLY,
  },
  {
    name: 'app_export_project',
    description: 'App-only: export the current page as PDF or PNG ZIP, selected HTML files as a delivery ZIP, or a complete project backup.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' }, pageId: { type: 'string' }, format: { type: 'string', enum: ['pdf', 'png-zip', 'delivery-zip', 'project-zip'] },
        paper: { type: 'string', enum: ['a4', 'letter', 'artboard'] },
        revision: { type: 'integer' }, artboardIds: { type: 'array', items: { type: 'string' } }, scale: { type: 'number', enum: [1, 2] }, fileName: { type: 'string' },
      },
      required: ['projectId', 'format'],
    },
    _meta: APP_ONLY,
  },
  {
    name: 'app_publish_preview',
    description: 'App-only: publish the visible artboards as a shareable snapshot.',
    inputSchema: {
      type: 'object', properties: {
        endpoint: { type: 'string', maxLength: 2048 }, token: { type: 'string', maxLength: 1024 },
        title: { type: 'string' }, html: { type: 'string' },
      }, required: ['endpoint', 'title', 'html'],
    },
    _meta: APP_ONLY,
  },
  {
    name: 'app_save_feedback',
    description: 'App-only: save a user-written Markdown feedback file in Downloads.',
    inputSchema: { type: 'object', properties: { details: { type: 'string', maxLength: 8192 }, language: { type: 'string', enum: ['en', 'zh-CN'] } }, required: ['details'] },
    _meta: APP_ONLY,
  },
  {
    name: 'app_reveal_file',
    description: 'App-only: reveal an exported file or canvas folder in Finder.',
    inputSchema: { type: 'object', properties: { filePath: { type: 'string' } }, required: ['filePath'] },
    _meta: APP_ONLY,
  },
  {
    name: 'app_copy_png',
    description: 'App-only: copy a rendered selection as a native PNG when the embedded view cannot write images.',
    inputSchema: { type: 'object', properties: { png: { type: 'string' } }, required: ['png'] },
    _meta: APP_ONLY,
  },
  {
    name: 'app_copy_clipboard',
    description: 'App-only: copy text and its optional HTML or SVG representations to the system clipboard.',
    inputSchema: { type: 'object', properties: { text: { type: 'string' }, html: { type: 'string' }, svg: { type: 'string' }, svgFromText: { type: 'boolean' } }, required: ['text'] },
    _meta: APP_ONLY,
  },
];

export const MODEL_TOOL_NAMES = new Set(
  TOOL_DEFINITIONS.filter((t) => !(t._meta && 'ui' in t._meta && 'visibility' in (t._meta.ui as object))).map((t) => t.name),
);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function num(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function parseTweakValue(editor: TweakEditor, raw: unknown): TweakValue | undefined {
  if (editor === 'boolean') {
    if (typeof raw === 'boolean') return raw;
    if (raw === 'true' || raw === '1') return true;
    if (raw === 'false' || raw === '0') return false;
    return undefined;
  }
  if (editor === 'range' || editor === 'int' || editor === 'float') {
    const n = num(raw);
    if (n === undefined) return undefined;
    return editor === 'int' ? Math.round(n) : n;
  }
  return typeof raw === 'string' || typeof raw === 'number' ? String(raw) : undefined;
}

/** Validate agent-declared tweak controls; any problem rejects the whole call with a fix list. */
export function parseTweakControls(raw: unknown, where: string): { controls?: TweakControl[]; errors: string[] } {
  if (raw === undefined || raw === null) return { errors: [] };
  if (!Array.isArray(raw)) return { errors: [`${where}.tweaks must be an array`] };
  if (raw.length > 12) return { errors: [`${where}.tweaks: at most 12 controls (got ${raw.length}); keep only real levers`] };
  const errors: string[] = [];
  const controls: TweakControl[] = [];
  const seen = new Set<string>();
  raw.forEach((item, i) => {
    const r = (item || {}) as Record<string, unknown>;
    const at = `${where}.tweaks[${i}]`;
    const key = str(r.key) || '';
    const editor = str(r.editor) as TweakEditor;
    if (!TWEAK_KEY_PATTERN.test(key)) errors.push(`${at}.key "${key}" must be kebab-case like "accent" or "card-radius"`);
    else if (seen.has(key)) errors.push(`${at}.key "${key}" is used twice`);
    seen.add(key);
    if (!TWEAK_EDITORS.includes(editor)) {
      errors.push(`${at}.editor must be one of ${TWEAK_EDITORS.join(', ')}`);
      return;
    }
    const options = Array.isArray(r.options) ? r.options.map(String).filter(Boolean).slice(0, 8) : undefined;
    if (editor === 'enum' && (!options || options.length < 2)) errors.push(`${at}: enum needs 2–8 options`);
    const def = parseTweakValue(editor, r.default);
    if (def === undefined) errors.push(`${at}.default "${String(r.default)}" is not a valid ${editor} value`);
    else if (editor === 'enum' && options && !options.includes(String(def))) {
      errors.push(`${at}.default "${def}" is not one of its options`);
    }
    controls.push({
      key,
      label: str(r.label) || key,
      editor,
      default: def ?? '',
      ...(options ? { options } : {}),
      ...(num(r.min) !== undefined ? { min: num(r.min) } : {}),
      ...(num(r.max) !== undefined ? { max: num(r.max) } : {}),
      ...(num(r.step) !== undefined ? { step: num(r.step) } : {}),
      ...(str(r.unit) ? { unit: str(r.unit) } : {}),
      ...(str(r.section) ? { section: str(r.section) } : {}),
    });
  });
  return errors.length ? { errors } : { controls, errors };
}

/** Report preview limitations without recommending changes to the artwork. */
export function externalResourceWarnings(html: string): string[] {
  const warnings: string[] = [];
  const scriptSrc = html.match(/<script\b[^>]*\bsrc\s*=\s*["']?([^"'\s>]+)/gi);
  if (scriptSrc) warnings.push(`<script src> is not loaded (${scriptSrc.length}×)`);
  const links = Array.from(html.matchAll(/<link\b[^>]*rel\s*=\s*["']?stylesheet[^>]*>/gi)).map((m) => m[0]);
  const badLinks = links.filter((l) => !/fonts\.googleapis\.com\/css2?/i.test(l));
  if (badLinks.length) warnings.push(`stylesheet <link> other than Google Fonts is not loaded (${badLinks.length}×)`);
  const imports = Array.from(html.matchAll(/@import\s+(?:url\()?["']?([^"')\s;]+)/gi)).map((m) => m[1]);
  if (imports.some((u) => !/fonts\.googleapis\.com/i.test(u))) warnings.push('@import of non-Google-Fonts CSS is not loaded');
  if (/<img\b[^>]*\bsrc\s*=\s*["']?(?:https?:)?\/\//i.test(html)) warnings.push('Remote <img> URLs are blocked in the canvas preview');
  if (/\burl\(\s*["']?(?:https?:)?\/\/(?!fonts\.(?:gstatic|googleapis)\.com\/)/i.test(html)) {
    warnings.push('Remote CSS assets may be blocked in the canvas preview');
  }
  if (/<iframe\b/i.test(html)) warnings.push('<iframe> does not render on the canvas');
  return warnings;
}

function findArtboard(project: DesignProject, query: string): { page: CanvasPage; ab: ArtboardItem } | { error: string } {
  const pages = getProjectPages(project);
  const byId: { page: CanvasPage; ab: ArtboardItem }[] = [];
  const byFile: { page: CanvasPage; ab: ArtboardItem }[] = [];
  for (const page of pages) {
    for (const ab of page.artboards) {
      if (ab.id === query) byId.push({ page, ab });
      else if (ab.fileName === query) byFile.push({ page, ab });
    }
  }
  const hits = byId.length ? byId : byFile;
  if (hits.length === 0) return { error: `Artboard "${query}" not found in canvas "${project.id}". Call get_canvas_feedback for ids.` };
  if (hits.length > 1) {
    return { error: `"${query}" matches several artboards (${hits.map((h) => h.ab.id).join(', ')}). Pass the exact artboard id.` };
  }
  return hits[0];
}

function replaceArtboard(project: DesignProject, abId: string, next: ArtboardItem, addressed: Set<string>, summary: string, changed: boolean): DesignProject {
  const reply = {
    id: randomUUID(), text: summary, by: 'assistant' as const, at: new Date().toISOString(), artboardId: abId, changed,
    ...(changed && project.revision ? { before: project.revision, after: project.revision + 1 } : {}),
  };
  const pages = getProjectPages(project).map((pg) => ({
    ...pg,
    artboards: pg.artboards.map((a) => (a.id === abId ? next : a)),
    comments: pg.comments.map(c => c.artboardId === abId && addressed.has(c.id) && !c.resolved
      ? { ...c, delivery: 'review' as const, replies: [...(c.replies ?? []), reply] } : c),
  }));
  const active = pages.find((p) => p.id === project.activePageId) || pages[0];
  return syncProjectPages({ ...project, pages, artboards: active.artboards, comments: active.comments });
}

function contentBottom(project: DesignProject): number | null {
  const bottoms = [
    ...project.artboards.map((a) => a.y + a.height),
    ...project.stickyNotes.map((n) => n.y + (n.height ?? Math.round(n.width * 0.75))),
    ...project.headings.map((h) => h.y + 80),
    ...(project.shapes || []).map((s) => s.y + s.height),
  ];
  return bottoms.length ? Math.max(...bottoms) : null;
}

function uniqueFileName(project: DesignProject, wanted: string, taken: Set<string>): string {
  for (const pg of getProjectPages(project)) for (const a of pg.artboards) taken.add(a.fileName.toLowerCase());
  const base = safeFileName(wanted);
  const stem = base.replace(/\.html$/i, '');
  let candidate = base;
  let i = 2;
  while (taken.has(candidate.toLowerCase())) candidate = `${stem}-${i++}.html`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

function newProject(id: string, title: string): DesignProject {
  return {
    id,
    folder: 'design',
    title,
    canvasTitle: title,
    designSystem: '',
    headings: [],
    artboards: [],
    stickyNotes: [],
    comments: [],
  };
}

function resolveProject(ctx: ToolContext, explicit: string | undefined): DesignProject | null {
  const id = explicit || ctx.state.boundProject(ctx.conversation);
  return id ? ctx.store.readBoard(id) : null;
}

// No chat identity means no safe target for a link. Never expose a shared
// connection's anonymous fallback as though it belonged to the current chat.
function chatProjectId(ctx: ToolContext) {
  return ctx.client === 'host' && ctx.conversation ? ctx.state.boundProject(ctx.conversation) : undefined;
}

// ZIP installs register the MCP server without the marketplace skill. Keep
// continuation guidance local to an actual design, never the global handshake.
function revisionHint(ctx: ToolContext, projectId: string): string {
  const args = chatProjectId(ctx) === projectId ? '{}' : JSON.stringify({ projectId });
  return `For visual follow-ups, check get_canvas_feedback(${args}), then read_artboard and update_artboard on the intended board. Respect explicit user targets.`;
}

const missingEditTarget = 'No canvas is linked here. For an existing design, use its projectId or ask which project to reopen.';

function canvasStatusLine(ctx: ToolContext, projectId: string): string {
  // Background panels stop polling. A missing heartbeat is never a reason to open a view.
  // An explicit edit can target another project without relinking the chat.
  if (ctx.conversation && chatProjectId(ctx) !== projectId) return 'This write did not switch the current chat’s project.';
  return 'Saved in place. The canvas syncs when visible. Do not open another tab to display or verify this change.';
}

function buildNotes(raw: Record<string, unknown>[], stamp: number, x0: number, y: number): StickyNoteItem[] {
  return raw.map((n, idx) => ({
    id: `sn-${stamp}-${idx + 1}`,
    title: String(n.title || ''),
    bullets: Array.isArray(n.bullets) ? n.bullets.map(String) : [],
    color: STICKY_COLORS.includes(n.color as StickyColor) ? n.color as StickyColor : stickyPalette[idx % stickyPalette.length].id,
    x: x0 + idx * 400,
    y,
    width: 360,
  }));
}

function editedByPerson(ab: ArtboardItem): boolean {
  return (ab.htmlVersion ?? 1) !== ab.agentVersion;
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

export async function handleToolCall(name: string, rawArgs: unknown, ctx: ToolContext): Promise<ToolResult> {
  const args = (rawArgs || {}) as Record<string, unknown>;
  const explicitId = str(args.projectId);

  if (!explicitId && !ctx.conversation && ctx.state.needsExplicitProject() &&
      ['create_artboards', 'read_artboard', 'update_artboard', 'add_sticky_notes', 'get_canvas_feedback'].includes(name)) {
    return fail('Multiple canvases are open on this connection. Pass the projectId from this chat’s open_design_canvas result.');
  }

  switch (name) {
    case 'open_design_canvas': {
      let proj = explicitId || ctx.conversation ? resolveProject(ctx, explicitId) : null;
      if (explicitId && !proj) return fail(`Canvas "${explicitId}" not found. Call list_design_projects.`);
      if (!proj) proj = ctx.store.createIfAbsent(newProject(ctx.state.initialProjectId(ctx.conversation), 'Untitled canvas'));
      ctx.state.bindProject(ctx.conversation, proj.id);
      const focusArtboardId = str(args.focusArtboardId) || proj.artboards[0]?.id;
      const activity = ctx.state.recordActivity(proj.id, focusArtboardId);
      const opened = ctx.onOpenCanvas ? await ctx.onOpenCanvas(proj.id, args.openInBrowser === true) : {};
      const lines = [
        `Open Design "${proj.canvasTitle}" (id ${proj.id}): ${proj.artboards.length} artboards, ${proj.stickyNotes.length} sticky notes.`,
        opened.note,
        ctx.conversation
          ? 'This chat follows the linked project. Omit projectId unless the user specifies a project.'
          : 'Use the returned projectId for this canvas in subsequent calls.',
        proj.artboards.length ? revisionHint(ctx, proj.id) : 'For a requested new design, add it here with create_artboards.',
      ].filter(Boolean);
      const result = ok(lines.join('\n'), {
        projectId: proj.id,
        chatLinked: Boolean(ctx.conversation),
        focusArtboardId,
        openedAt: activity.at,
        canvasTitle: proj.canvasTitle,
        artboardCount: proj.artboards.length,
        ...(opened.browserUrl ? { browserUrl: opened.browserUrl } : {}),
      });
      // Codex matches this result metadata within a conversation before mounting the app.
      // Keep the identity stable across edits, repeated opens and MCP process restarts.
      result._meta = { ...opened.viewMeta, 'openai/widgetSessionId': ctx.state.widgetSessionId(ctx.conversation, proj.id) };
      return result;
    }

    case 'create_artboards': {
      const rawBoards = Array.isArray(args.artboards) ? (args.artboards as Record<string, unknown>[]) : [];
      const rawNotes = Array.isArray(args.stickyNotes) ? (args.stickyNotes as Record<string, unknown>[]) : [];
      if (rawBoards.length < 1 || rawBoards.length > MAX_ARTBOARDS_PER_CALL) {
        return fail(`create_artboards takes 1–${MAX_ARTBOARDS_PER_CALL} artboards (got ${rawBoards.length}).`);
      }
      if (rawNotes.length > MAX_NOTES_PER_CALL) {
        return fail(`At most ${MAX_NOTES_PER_CALL} sticky notes per call (got ${rawNotes.length}); merge or shorten them.`);
      }
      const errors: string[] = [];
      const parsedControls = rawBoards.map((b, i) => {
        if (!str(b.html)) errors.push(`artboards[${i}].html is empty`);
        const { controls, errors: e } = parseTweakControls(b.tweaks, `artboards[${i}]`);
        errors.push(...e);
        return controls;
      });
      if (errors.length) return fail(`Nothing was created. Fix:\n- ${errors.join('\n- ')}`);

      const requestedId = explicitId ? safeId(explicitId) : undefined;
      let proj = requestedId ? ctx.store.readBoard(requestedId) : resolveProject(ctx, undefined);
      if (!proj) {
        proj = newProject(requestedId || ctx.state.initialProjectId(ctx.conversation), str(args.projectTitle) || str(args.sectionTitle) || 'Untitled canvas');
      }
      if (proj.aiGuard?.artboardIds) return fail('Not created. AI edits are limited to the selected artboards.');

      const stamp = Date.now();
      const bottom = contentBottom(proj);
      const sectionTitle = str(args.sectionTitle);
      const rowY = (bottom === null ? 0 : bottom + ROW_GAP) + (sectionTitle ? SECTION_SPACE : 0);
      const taken = new Set<string>();
      let x = LEFT;
      const warnings: string[] = [];

      const created: ArtboardItem[] = rawBoards.map((b, idx) => {
        const device = (['desktop', 'tablet', 'mobile'] as const).find((d) => d === b.device);
        const kind: 'page' | 'fixed' = b.kind === 'fixed' || b.kind === 'page' ? b.kind : device && device !== 'desktop' ? 'fixed' : 'page';
        const preset = DEVICE_SIZES[device || 'desktop'];
        const width = clamp(num(b.width) ?? preset.width, 200, 4000);
        const height = clamp(num(b.height) ?? preset.height, 200, 12000);
        const controls = parsedControls[idx] || [];
        const values = resolveTweakValues(controls, {});
        const html = syncTweaksIntoHtml(String(b.html), controls, values);
        const title = str(b.title) || `Option ${String.fromCharCode(65 + idx)}`;
        const w = externalResourceWarnings(html);
        if (w.length) warnings.push(`${title}: ${w.join('; ')}`);
        const ab: ArtboardItem = {
          id: `ab-${stamp}-${idx + 1}`,
          title,
          fileName: uniqueFileName(proj!, str(b.fileName) || `${safeId(title).toLowerCase()}.html`, taken),
          sectionId: sectionTitle ? `h-${stamp}` : '',
          recommended: Boolean(b.recommended),
          kind,
          x,
          y: rowY,
          width,
          height,
          html,
          tweakControls: controls,
          tweaks: values,
          originalHtml: html,
          originalTweaks: values,
          lineCount: html.split('\n').length,
        };
        x += width + COLUMN_GAP;
        return ab;
      });

      const headings: CanvasHeadingItem[] = sectionTitle
        ? [{ id: `h-${stamp}`, text: sectionTitle, x: LEFT, y: rowY - SECTION_SPACE + 30, size: 'lg', bold: true }]
        : [];
      const rowBottom = rowY + Math.max(...created.map((a) => a.height));
      const notes = buildNotes(rawNotes, stamp, LEFT, rowBottom + 80);

      checkpoint(ctx.store, proj, 'assistant');
      const saved = ctx.store.saveBoard(
        {
          ...proj,
          headings: [...proj.headings, ...headings],
          artboards: [...proj.artboards, ...created],
          stickyNotes: [...proj.stickyNotes, ...notes],
        },
        { agentWrittenIds: new Set(created.map((a) => a.id)) },
      );
      ctx.state.bindProject(ctx.conversation, saved.id);
      ctx.state.recordActivity(saved.id, created[0].id);
      const savedById = new Map(saved.artboards.map((a) => [a.id, a]));
      const createdOut = created.map((a) => ({
        id: a.id,
        title: a.title,
        fileName: a.fileName,
        kind: a.kind,
        width: a.width,
        height: a.height,
        htmlVersion: savedById.get(a.id)?.htmlVersion ?? 1,
      }));
      return ok(
        [
          `Added ${created.length} artboard(s)${notes.length ? ` and ${notes.length} sticky note(s)` : ''} to canvas "${saved.id}":`,
          ...createdOut.map((a) => `- ${a.title} (id ${a.id}, ${a.width}×${a.height} ${a.kind}, htmlVersion ${a.htmlVersion})`),
          ...(warnings.length ? ['', 'Will not render as intended:', ...warnings.map((w) => `- ${w}`)] : []),
          canvasStatusLine(ctx, saved.id),
          revisionHint(ctx, saved.id),
        ].join('\n'),
        { projectId: saved.id, chatLinked: Boolean(ctx.conversation), focusArtboardId: created[0].id, created: createdOut, warnings },
      );
    }

    case 'read_artboard': {
      const proj = resolveProject(ctx, explicitId);
      if (!proj) return fail(explicitId ? `Canvas "${explicitId}" not found.` : missingEditTarget);
      const hit = findArtboard(proj, str(args.artboardId) || '');
      if ('error' in hit) return fail(hit.error);
      const { page, ab } = hit;
      const meta = {
        projectId: proj.id,
        artboardId: ab.id,
        pageId: page.id,
        title: ab.title,
        fileName: ab.fileName,
        kind: ab.kind ?? 'page',
        width: ab.width,
        height: ab.height,
        htmlVersion: ab.htmlVersion ?? 1,
        editedByPerson: editedByPerson(ab),
        aiGuard: proj.aiGuard,
        tweakControls: ab.tweakControls || [],
        tweaks: ab.tweaks,
      };
      return ok(
        `${JSON.stringify(meta, null, 2)}\n\n${meta.editedByPerson ? 'The person edited this artboard by hand since your last write: keep their edits.\n\n' : ''}--- HTML ---\n${ab.html}`,
        { ...meta, html: ab.html },
      );
    }

    case 'update_artboard': {
      const proj = resolveProject(ctx, explicitId);
      if (!proj) return fail(explicitId ? `Canvas "${explicitId}" not found.` : missingEditTarget);
      const hit = findArtboard(proj, str(args.artboardId) || '');
      if ('error' in hit) return fail(hit.error);
      const { page, ab } = hit;
      const current = ab.htmlVersion ?? 1;
      const html = typeof args.html === 'string' && args.html.trim() ? args.html : undefined;
      if (html !== undefined && num(args.baseVersion) !== current) {
        return fail(
          `Not saved: "${ab.title}" is at htmlVersion ${current}, you sent ${args.baseVersion ?? 'no baseVersion'}. ` +
            'The person may have edited it by hand. Call read_artboard, keep their edits, then resend with that baseVersion.',
        );
      }
      const parsed = parseTweakControls(args.tweaks, 'update_artboard');
      if (parsed.errors.length) return fail(`Not saved. Fix:\n- ${parsed.errors.join('\n- ')}`);
      // The manual starter's controls belong to its sample markup. Preserve controls during
      // ordinary edits and on user-authored artboards, even when the agent omits their CSS block.
      const needsBlock = html !== undefined && !EDITMODE_REGEX.test(html);
      const replacingSample = needsBlock && isDeepStrictEqual(ab.tweakControls, STARTER_TWEAK_CONTROLS) &&
        // Versions through 1.3.13 marked the English starter as zh-CN.
        (ab.originalHtml?.replace('<html lang="zh-CN">', '<html lang="en">') === buildStarterArtboardHtml('Main') ||
          ab.originalHtml === buildStarterArtboardHtml('示例', {}, true));
      const controls = parsed.controls ?? (replacingSample ? [] : ab.tweakControls ?? []);
      const values: TweakValues = replacingSample || parsed.controls
        ? resolveTweakValues(controls, replacingSample ? {} : ab.tweaks) : { ...ab.tweaks };
      const valueErrors: string[] = [];
      for (const pair of Array.isArray(args.tweakValues) ? (args.tweakValues as Record<string, unknown>[]) : []) {
        const control = controls.find((c) => c.key === pair.key);
        if (!control) {
          valueErrors.push(`tweak "${String(pair.key)}" is not declared on this artboard`);
          continue;
        }
        const v = parseTweakValue(control.editor, pair.value);
        if (v === undefined || (control.editor === 'enum' && !control.options?.includes(String(v)))) {
          valueErrors.push(`"${String(pair.value)}" is not a valid value for ${control.key}`);
        } else values[control.key] = v;
      }
      if (valueErrors.length) return fail(`Not saved. Fix:\n- ${valueErrors.join('\n- ')}`);

      // Respect hand-edited CSS and body attributes during renames, resizes and text edits.
      const updateTweaks = parsed.controls !== undefined || (Array.isArray(args.tweakValues) && args.tweakValues.length > 0);
      const source = html ?? ab.html;
      const nextHtml = needsBlock || updateTweaks ? syncTweaksIntoHtml(source, controls, values) : source;
      const next: ArtboardItem = {
        ...ab,
        title: str(args.title) || ab.title,
        kind: args.kind === 'page' || args.kind === 'fixed' ? args.kind : ab.kind,
        width: num(args.width) !== undefined ? clamp(num(args.width)!, 200, 4000) : ab.width,
        height: num(args.height) !== undefined ? clamp(num(args.height)!, 200, 12000) : ab.height,
        html: nextHtml,
        tweakControls: controls,
        tweaks: values,
        ...(html !== undefined ? { originalHtml: nextHtml, originalTweaks: values } : {}),
        lineCount: nextHtml.split('\n').length,
      };
      // A value-only change keeps the "edited by hand" flag as it was
      const agentWrote = html !== undefined || !editedByPerson(ab);
      const addressed = new Set<string>();
      if (args.addressedCommentIds !== undefined) {
        if (!Array.isArray(args.addressedCommentIds)) return fail('addressedCommentIds must be an array.');
        const open = new Set(page.comments.filter(c => c.artboardId === ab.id && !c.resolved).map(c => c.id));
        for (const id of args.addressedCommentIds) {
          if (!open.has(id)) return fail('Not saved. Use only open comment IDs for this artboard from get_canvas_feedback.');
          addressed.add(id);
        }
      }
      const changed = next.html !== ab.html || next.title !== ab.title || next.width !== ab.width || next.height !== ab.height ||
        next.kind !== ab.kind || !isDeepStrictEqual(next.tweaks, ab.tweaks) || !isDeepStrictEqual(next.tweakControls, ab.tweakControls ?? []);
      const summary = str(args.summary);
      if (addressed.size && !summary) return fail('Supply a summary explaining the change or why it could not be made.');
      const blocked = blockedEdit(proj.aiGuard, ab, next);
      if (blocked && changed) return fail('Not saved: ' + blocked + '. Read the current artboard and preserve the protected edits.');
      if (changed) checkpoint(ctx.store, proj, 'assistant');
      const saved = ctx.store.saveBoard(replaceArtboard(proj, ab.id, next, addressed, summary || '', changed), {
        agentWrittenIds: agentWrote ? new Set([ab.id]) : undefined,
      });
      if (changed) checkpoint(ctx.store, saved, 'result');
      ctx.state.recordActivity(saved.id, ab.id);
      const savedAb = getProjectPages(saved).flatMap((p) => p.artboards).find((a) => a.id === ab.id);
      const warnings = html ? externalResourceWarnings(nextHtml) : [];
      return ok(
        [
          `Updated "${next.title}" (id ${ab.id}, page ${page.name}): ${str(args.summary) || 'updated'}. htmlVersion is now ${savedAb?.htmlVersion ?? current}.`,
          ...(warnings.length ? ['Will not render as intended:', ...warnings.map((w) => `- ${w}`)] : []),
          canvasStatusLine(ctx, saved.id),
          revisionHint(ctx, saved.id),
        ].join('\n'),
        { projectId: saved.id, focusArtboardId: ab.id, htmlVersion: savedAb?.htmlVersion ?? current, warnings },
      );
    }

    case 'add_sticky_notes': {
      const proj = resolveProject(ctx, explicitId);
      if (!proj) return fail(explicitId ? `Canvas "${explicitId}" not found.` : 'No canvas yet: create_artboards starts one.');
      const rawNotes = Array.isArray(args.notes) ? (args.notes as Record<string, unknown>[]) : [];
      if (rawNotes.length < 1 || rawNotes.length > MAX_NOTES_PER_CALL) {
        return fail(`add_sticky_notes takes 1–${MAX_NOTES_PER_CALL} notes (got ${rawNotes.length}).`);
      }
      const near = str(args.nearArtboardId) ? proj.artboards.find((a) => a.id === args.nearArtboardId || a.fileName === args.nearArtboardId) : undefined;
      const stamp = Date.now();
      const notes = near
        ? buildNotes(rawNotes, stamp, near.x, near.y + near.height + 60)
        : buildNotes(rawNotes, stamp, LEFT, (contentBottom(proj) ?? 0) + 80);
      if (proj.aiGuard?.artboardIds) return fail('Not created. AI edits are limited to the selected artboards.');
      checkpoint(ctx.store, proj, 'assistant');
      const saved = ctx.store.saveBoard({ ...proj, stickyNotes: [...proj.stickyNotes, ...notes] });
      ctx.state.recordActivity(saved.id, near?.id);
      return ok(`Added ${notes.length} sticky note(s) to canvas "${saved.id}". ${canvasStatusLine(ctx, saved.id)}`, {
        projectId: saved.id,
        addedCount: notes.length,
      });
    }

    case 'get_canvas_feedback': {
      const proj = resolveProject(ctx, explicitId);
      if (!proj) return fail(explicitId ? `Canvas "${explicitId}" not found.` : missingEditTarget);
      const pages = getProjectPages(proj);
      const all = pages.flatMap((pg) => pg.artboards.map((ab) => ({ pg, ab })));
      const titleOf = (id?: string) => all.find((x) => x.ab.id === id)?.ab.title;
      const view = ctx.state.readView(proj.id);
      const viewFresh = view && view.projectId === proj.id && Date.now() - Date.parse(view.at) < 10 * 60_000;
      const payload = {
        projectId: proj.id,
        chatLinked: chatProjectId(ctx) === proj.id,
        title: proj.title,
        revision: proj.revision ?? 0,
        aiGuard: proj.aiGuard,
        personIsViewing: viewFresh
          ? {
              page: view.pageName || view.pageId,
              mode: view.mode,
              selectedArtboards: (view.selectedArtboardIds || []).map((id) => ({ id, title: titleOf(id) })),
              selectedElement: view.selectedElement
                ? { ...view.selectedElement, artboardTitle: titleOf(view.selectedElement.artboardId) }
                : undefined,
              visibleArtboards: (view.visibleArtboardIds || []).slice(0, 12).map((id) => ({ id, title: titleOf(id) })),
              handEditsThisSession: view.edits,
            }
          : 'No recent selection information. The canvas may be in the background.',
        artboards: all.map(({ pg, ab }) => ({
          id: ab.id,
          title: ab.title,
          fileName: ab.fileName,
          page: pg.name,
          kind: ab.kind ?? 'page',
          size: `${ab.width}×${ab.height}`,
          htmlVersion: ab.htmlVersion ?? 1,
          editedByPerson: editedByPerson(ab),
          tweaks: ab.tweaks,
        })),
        openComments: pages.flatMap((pg) =>
          pg.comments
            .filter((c) => !c.resolved)
            .map((c) => ({
              id: c.id,
              number: c.number,
              status: c.delivery ?? 'open',
              replies: c.replies,
              targetChanged: c.detached || ((c.artboardId || c.layerId) && !commentTarget(pg, c)) || undefined,
              text: c.text,
              page: pg.name,
              artboardId: c.artboardId,
              layerId: c.layerId,
              artboardTitle: titleOf(c.artboardId),
              element: c.selector ? { selector: c.selector, tag: c.tagName, text: c.elementText?.slice(0, 80) } : undefined,
            })),
        ),
        stickyNotes: pages.flatMap((pg) =>
          pg.stickyNotes.map((n) => ({ id: n.id, page: pg.name, title: n.title, bullets: n.bullets })),
        ),
      };
      return ok(JSON.stringify(payload, null, 2), payload as unknown as Record<string, unknown>);
    }

    case 'list_design_projects': {
      const projects = ctx.store.listSummaries();
      return ok(JSON.stringify(projects, null, 2), { projects });
    }

    // --- App-only ---

    case 'app_check_update': {
      if (Object.keys(args).length) return fail('Update checks take no arguments.');
      const release = await checkForUpdate();
      if (updatesManagedByCodex) {
        return ok('Checked for a Codex plugin update', { ...release, canInstall: false, prepared: false, managedByCodex: true });
      }
      const canInstall = 'signedUpdate' in release && release.signedUpdate === true && await canInstallUpdate();
      const prepared = canInstall && release.latestVersion !== null && await isUpdatePrepared(release.latestVersion);
      return ok('Checked for an Open Design update', { ...release, canInstall, prepared });
    }

    case 'app_install_update': {
      if (updatesManagedByCodex) {
        return fail('请通过 Codex 插件市场更新 Open Design。');
      }
      const release = await checkForUpdate();
      if (Object.keys(args).length !== 1 || typeof args.version !== 'string' || args.version !== release.latestVersion || !('signedUpdate' in release && release.signedUpdate)) {
        return fail('版本信息已变更，请重新检查更新。');
      }
      try {
        return ok('Update prepared', await installUpdate(args.version));
      } catch (error) {
        return fail(error instanceof Error ? error.message : '更新失败，请重试。');
      }
    }

    case 'app_get_board': {
      const proj = explicitId || ctx.conversation ? resolveProject(ctx, explicitId) : null;
      if (explicitId && !proj) return fail(`Canvas "${explicitId}" not found.`);
      return ok(proj ? `Loaded ${proj.id}` : 'No canvases yet', {
        project: proj,
        installSource: updatesManagedByCodex ? 'marketplace' :
          /(?:^|[\\/])launcher\.mjs$/.test(process.argv[1] || '') ? 'zip' : 'local',
        chatProjectId: chatProjectId(ctx),
        projects: ctx.store.listSummaries(),
        boardsDir: proj ? ctx.store.boardDir(proj.id) : ctx.store.boardsDir,
        activity: proj ? ctx.state.readActivity(proj.id) : null,
      });
    }

    case 'app_link_project': {
      if (ctx.client !== 'host' || !ctx.conversation) return fail('This host did not identify a chat.');
      if (!explicitId || ctx.store.readBoard(explicitId)?.id !== explicitId) return fail('Canvas not found.');
      // A restored view may be behind another window's choice. Show the new
      // target before letting the person deliberately change it again.
      const current = chatProjectId(ctx);
      if (current !== args.expectedProjectId) {
        return ok('The linked project changed.', { linked: false, chatProjectId: current });
      }
      ctx.state.bindProject(ctx.conversation, explicitId);
      return ok('Linked this chat to the canvas', { linked: true, chatProjectId: explicitId });
    }

    case 'app_project_history': {
      const current = explicitId && ctx.store.readBoard(explicitId);
      if (!current || current.id !== explicitId) return fail('Canvas not found.');
      try {
        return ok('Local project history', projectHistory(ctx.store, current, args.command as HistoryCommand));
      } catch {
        return fail('Could not complete this local version action. Reload the current project and try again.');
      }
    }

    case 'app_save_board': {
      const proj = args.project as DesignProject | undefined;
      if (!proj?.id || !Array.isArray(proj.artboards)) return fail('Invalid project payload: id and artboards[] required.');
      const serverRev = ctx.store.readRevision(proj.id);
      if (serverRev > 0 && proj.revision !== serverRev) {
        return ok(`Skipped stale save for ${proj.id} (client rev ${proj.revision} differs from ${serverRev})`, {
          ok: false,
          stale: true,
          projectId: proj.id,
          revision: serverRev,
        });
      }
      const saved = ctx.store.saveBoard(proj, { beforeContentEdit: previous => checkpoint(ctx.store, previous, 'edit') });
      const versions = Object.fromEntries(getProjectPages(saved).flatMap((p) => p.artboards).map((a) => [a.id, a.htmlVersion]));
      return ok(`Saved ${saved.id} (rev ${saved.revision})`, { ok: true, projectId: saved.id, revision: saved.revision, htmlVersions: versions });
    }

    case 'app_create_project': {
      const stamp = Date.now();
      const title = str(args.title) || 'Untitled canvas';
      const chinese = args.language === 'zh-CN';
      const sampleTitle = chinese ? '示例' : 'Main';
      const html = buildStarterArtboardHtml(sampleTitle, {}, chinese);
      const values = resolveTweakValues(STARTER_TWEAK_CONTROLS, {});
      const proj: DesignProject = {
        ...newProject(`design-${randomUUID()}`, title),
        artboards: args.starter === false ? [] : [
          {
            id: `ab-${stamp}`,
            title: sampleTitle,
            fileName: 'main.html',
            sectionId: '',
            kind: 'page',
            x: LEFT,
            y: 0,
            width: 1440,
            height: 900,
            html,
            tweakControls: STARTER_TWEAK_CONTROLS,
            tweaks: values,
            originalHtml: html,
            originalTweaks: values,
            lineCount: html.split('\n').length,
          },
        ],
      };
      const saved = ctx.store.saveBoard(proj);
      if (ctx.conversation) ctx.state.bindProject(ctx.conversation, saved.id);
      return ok(`Created canvas ${saved.id}`, {
        project: saved,
        chatProjectId: chatProjectId(ctx),
        projects: ctx.store.listSummaries(),
        boardsDir: ctx.store.boardDir(saved.id),
      });
    }

    case 'app_poll': {
      const projectId = explicitId;
      // Only a view displaying this project counts as its heartbeat.
      const v = (args.view && typeof args.view === 'object' ? args.view : null) as Partial<CanvasViewState> | null;
      if (projectId && v) {
        ctx.state.writeView({
          client: ctx.client,
          projectId,
          pageId: str(v.pageId),
          pageName: str(v.pageName),
          mode: v.mode,
          selectedArtboardIds: Array.isArray(v.selectedArtboardIds) ? v.selectedArtboardIds.slice(0, 20).map(String) : [],
          visibleArtboardIds: Array.isArray(v.visibleArtboardIds) ? v.visibleArtboardIds.slice(0, 20).map(String) : [],
          selectedElement: v.selectedElement && typeof v.selectedElement === 'object' ? v.selectedElement : undefined,
          edits: typeof v.edits === 'number' ? v.edits : undefined,
          at: new Date().toISOString(),
        });
      }
      return ok('ok', {
        chatProjectId: chatProjectId(ctx),
        revision: projectId ? ctx.store.readRevision(projectId) : 0,
        activity: projectId ? ctx.state.readActivity(projectId) : null,
      });
    }

    case 'app_export_artboard': {
      const fmt = String(args.format || 'html').toLowerCase();
      if (!['html', 'html-zip', 'png', 'jpeg', 'pdf', 'svg'].includes(fmt)) return fail(`Unsupported export format: ${fmt}`);
      const result = await exportArtboardToDisk({
        format: fmt as ExportFormat,
        fileName: String(args.fileName || 'artboard.html'),
        html: String(args.html || ''),
        svgContent: str(args.svgContent),
        width: num(args.width),
        height: num(args.height),
        scale: args.scale === 1 || args.scale === 4 || args.scale === .5 ? args.scale : 2,
        paper: args.paper === 'letter' || args.paper === 'artboard' ? args.paper : 'a4',
        background: /^#[\da-f]{6}$/i.test(str(args.background) || '') ? str(args.background) : undefined,
        selector: str(args.selector),
        destination: args.destination === 'clipboard' ? 'clipboard' : 'file',
      });
      return {
        isError: !result.ok,
        content: [{ type: 'text', text: result.ok ? (result.data ? `Rendered ${fmt} for clipboard` : `Exported ${result.fileName} to ${result.filePath}`) : `Export failed: ${result.error}` }],
        structuredContent: result as unknown as Record<string, unknown>,
      };
    }

    case 'app_export_project': {
      const format = str(args.format);
      if (!format || !['pdf', 'png-zip', 'delivery-zip', 'project-zip'].includes(format)) return fail('Unsupported batch export format');
      const project = ctx.store.readBoard(String(args.projectId));
      if (!project) return fail('Canvas not found');
      if (args.revision !== undefined && args.revision !== project.revision) return fail('导出前画布已更新，请重新选择画板');
      if (args.artboardIds !== undefined && (!Array.isArray(args.artboardIds) || args.artboardIds.some(id => typeof id !== 'string'))) return fail('Invalid artboard selection');
      const result = await exportProjectToDisk(project, format as BatchExportFormat, str(args.pageId), {
        paper: args.paper === 'letter' || args.paper === 'artboard' ? args.paper : 'a4',
        artboardIds: args.artboardIds as string[] | undefined, scale: args.scale === 1 ? 1 : 2, fileName: str(args.fileName),
      });
      return { isError: !result.ok, content: [{ type: 'text', text: result.ok ? 'Exported project' : `Export failed: ${result.error}` }], structuredContent: result };
    }

    case 'app_publish_preview': {
      const title = str(args.title)?.trim();
      const html = str(args.html);
      if (!title || !html) {
        return fail('没有可发布的画板');
      }
      try {
        const url = await publishPreview(str(args.endpoint) || '', title, html, str(args.token) || '');
        return ok('已发布预览', { url });
      } catch (error) {
        return fail(error instanceof Error ? error.message : '发布失败');
      }
    }

    case 'app_save_feedback': {
      if (typeof args.details !== 'string' || !args.details.trim() || args.details.length > 8192) return fail('反馈内容须在 1 到 8192 字以内');
      try {
        return ok('Saved feedback file', saveFeedbackToDisk(args.details, args.language === 'zh-CN' ? 'zh-CN' : 'en'));
      } catch (error) {
        return fail(error instanceof Error ? error.message : '反馈文件保存失败');
      }
    }

    case 'app_reveal_file': {
      const target = str(args.filePath);
      if (!target) return fail('filePath is required.');
      const res = await revealExportedPath(target, [getDownloadsDir(), ctx.store.boardsDir]);
      return { isError: !res.ok, content: [{ type: 'text', text: res.ok ? `Revealed ${target}` : `Reveal failed: ${res.error}` }], structuredContent: res };
    }

    case 'app_copy_png': {
      const done = await writeClipboardPng(str(args.png) || '');
      return { isError: !done, content: [{ type: 'text', text: done ? 'Copied PNG' : 'Image clipboard unavailable' }], structuredContent: { ok: done } };
    }

    case 'app_copy_clipboard': {
      const text = String(args.text ?? '');
      const svg = args.svgFromText === true ? text : typeof args.svg === 'string' ? args.svg : undefined;
      const done = await writeSystemClipboard(text, typeof args.html === 'string' ? args.html : undefined, svg);
      return { isError: !done, content: [{ type: 'text', text: done ? 'Copied' : 'Clipboard unavailable' }], structuredContent: { ok: done } };
    }

    default:
      return fail(`Unknown tool: ${name}`);
  }
}
