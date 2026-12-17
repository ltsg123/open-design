import { version as releaseVersion } from '../package.json';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { RESOURCE_MIME_TYPE, getUiCapability } from '@modelcontextprotocol/ext-apps/server';
import { createBoardStore, resolveDataDir } from './boardStore';
import { createCanvasState } from './canvasState';
import { APP_URI, TOOL_DEFINITIONS, ToolContext, handleToolCall } from './canvasTools';
import { createBrowserBridge, openInBrowser } from './browserBridge';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function getArg(flag: string): string | undefined {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1);
  }
  const idx = process.argv.indexOf(flag);
  return idx !== -1 ? process.argv[idx + 1] : undefined;
}

const DATA_DIR = resolveDataDir(getArg('--data_dir'));
const BOARDS_DIR = path.join(DATA_DIR, 'boards');

/** The canvas UI bundle: next to the server in a plugin install, or the dev build output. */
const APP_HTML_PATH =
  getArg('--html') ||
  process.env.DESIGN_CANVAS_APP_HTML ||
  [path.resolve(__dirname, '../assets/mcp-app.html'), path.resolve(__dirname, '../dist-mcp-app/mcp-app.html')].find((p) =>
    fs.existsSync(p),
  ) ||
  path.resolve(__dirname, '../assets/mcp-app.html');

function readAppHtml(): string {
  if (!fs.existsSync(APP_HTML_PATH)) throw new Error(`Open Design UI bundle not found at ${APP_HTML_PATH} (run npm run build)`);
  return fs.readFileSync(APP_HTML_PATH, 'utf-8');
}

// Hosts cache MCP App resources by URI across tool calls and conversations.
// A new UI build must get its own resource key when this server starts.
const resourceUri = fs.existsSync(APP_HTML_PATH)
  ? APP_URI.replace('.html', '-' + createHash('sha256').update(readAppHtml()).digest('hex').slice(0, 16) + '.html')
  : APP_URI;

const store = createBoardStore(BOARDS_DIR);
const state = createCanvasState(DATA_DIR);
const serverBuild = createHash('sha256').update(fs.readFileSync(fileURLToPath(import.meta.url))).digest('hex').slice(0, 16);
const bridge = createBrowserBridge({ dataDir: DATA_DIR, serverBuild, readAppHtml, toolContext: { store, state } });

// Initialization can reach every conversation. Keep canvas-specific guidance on the tools.
const server = new Server(
  { name: 'design-canvas', title: 'Open Design', version: releaseVersion },
  { capabilities: { tools: {}, resources: {} } },
);

function clientShowsAppViews(): boolean {
  const ui = getUiCapability(server.getClientCapabilities());
  return Boolean(ui?.mimeTypes?.includes(RESOURCE_MIME_TYPE));
}

const pendingBrowserOpens = new Set<string>();

/** In a client without MCP App views, the browser tab is the canvas: open it unless one is already open. */
async function onOpenCanvas(projectId: string, browserRequested: boolean) {
  const showsApp = clientShowsAppViews();
  const plugin = process.env.DESIGN_CANVAS_INSTALL_CHANNEL === 'codex-plugin';
  if (plugin && !showsApp && !browserRequested) {
    // Older hosts may still render the linked MCP resource. Leave presentation to them.
    return {
      viewMeta: { preferSidePanel: true },
      note: 'This client did not advertise embedded views. Use the registered Open Design tool in a Codex desktop chat. In a terminal, request a browser canvas explicitly.',
    };
  }
  const link = new URL(await bridge.ensure());
  link.searchParams.set('project', projectId);
  const codexPanel = showsApp && /codex|chatgpt/i.test(server.getClientVersion()?.name || '');
  if (codexPanel) link.searchParams.set('panel', 'codex');
  const browserUrl = link.href;
  if (showsApp) {
    return { viewMeta: { browserUrl, preferSidePanel: codexPanel } };
  }
  // Repeated calls can arrive before the first window has a chance to poll.
  if (!pendingBrowserOpens.has(projectId)) {
    pendingBrowserOpens.add(projectId);
    const openedAt = Date.now();
    setTimeout(() => {
      pendingBrowserOpens.delete(projectId);
      const viewAppeared = state.viewSeenWithin(projectId, Date.now() - openedAt + 500, 'host');
      if (!viewAppeared && !state.viewSeenWithin(projectId, 5000, 'browser')) openInBrowser(browserUrl);
    }, 2500);
  }
  return {
    browserUrl,
    note: 'Open Design opens in the local browser.',
  };
}

const toolContext: ToolContext = { store, state, client: 'host', onOpenCanvas };

const RESOURCE_META = {
  // Codex selects the initial presentation before the embedded app connects.
  'openai/ui': { availableDisplayModes: ['fullscreen', 'inline'], preferredDisplayMode: 'fullscreen' },
  ui: {
    prefersBorder: false,
    csp: { resourceDomains: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'] },
    permissions: { clipboardWrite: {} },
  },
};

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: resourceUri,
      name: 'Open Design',
      description: 'Live HTML artboards on a pan/zoom canvas with comments, tweaks and direct editing.',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: RESOURCE_META,
    },
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  const uri = req.params.uri;
  if (uri !== APP_URI && !/^ui:\/\/design-canvas\/app-[a-f0-9]{16}\.html$/.test(uri)) throw new Error(`Unknown resource URI: ${uri}`);
  return { contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: readAppHtml(), _meta: RESOURCE_META }] };
});

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOL_DEFINITIONS.map(tool => tool.name === 'open_design_canvas'
    ? { ...tool, _meta: { ...tool._meta, ui: { ...tool._meta?.ui, resourceUri } } }
    : tool),
}));

function conversationKey(meta?: Record<string, unknown>): string | undefined {
  if (!meta) return;
  let turn = meta['x-codex-turn-metadata'];
  if (typeof turn === 'string') {
    try { turn = JSON.parse(turn); } catch { turn = undefined; }
  }
  const thread = turn && typeof turn === 'object' && 'thread_id' in turn ? turn.thread_id : undefined;
  const id = thread || meta.threadId || meta['openai/session'];
  if (typeof id !== 'string' || !id.trim()) return;
  return JSON.stringify([server.getClientVersion()?.name, id]);
}

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const conversation = conversationKey(req.params._meta);
  const result = await handleToolCall(req.params.name, req.params.arguments, { ...toolContext, conversation });
  return result as unknown as Record<string, unknown>;
});

async function main() {
  await server.connect(new StdioServerTransport());
}

main().catch((err) => {
  console.error('[Open Design] Fatal error:', err);
  process.exit(1);
});
