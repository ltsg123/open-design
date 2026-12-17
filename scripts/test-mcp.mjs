// End-to-end checks for the built MCP server (dist-mcp) over stdio, plus its local browser bridge.
// Everything runs in temp folders: no real canvases, no real Downloads, no browser tab.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { testCanvasText } from './fixtures/canvas-text.mjs';
import { testSessionIsolation } from './fixtures/session-isolation.mjs';
import { testDesignIntent } from './fixtures/design-intent.mjs';
import { testUpdateCheck } from './fixtures/update-check.mjs';
import { testFeedback } from './fixtures/feedback.mjs';
import { testReleaseNoticeBrowser } from './fixtures/release-notice.mjs';
import { testCodexPanelExports, testHostedExports, testShareExport } from './fixtures/share-export.mjs';
import { testElementMenu } from './fixtures/element-menu.mjs';
import { testShapeDrawing } from './fixtures/shape-drawing.mjs';
import { testCanvasLayers } from './fixtures/canvas-layers.mjs';
import { testRectangleResize } from './fixtures/rectangle-resize.mjs';
import { testArtboardGraphicDrag } from './fixtures/artboard-graphic-drag.mjs';
import { testCanvasClipboard } from './fixtures/canvas-clipboard.mjs';
import { testCanvasShortcuts } from './fixtures/canvas-shortcuts.mjs';
import { testArtboardText, testArtboardInteriorDrag, testHostedElementDrag } from './fixtures/artboard-text.mjs';
import { coverage, chromeExecutable, openChromePage } from './fixtures/chrome-page.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverBundle = path.join(repoRoot, 'dist-mcp', 'design-canvas-mcp.mjs');
const appHtml = coverage.app || path.join(repoRoot, 'dist-mcp-app', 'mcp-app.html');
if (!fs.existsSync(serverBundle) || !fs.existsSync(appHtml)) {
  console.error('Missing build output. Run `npm run build` first.');
  process.exit(1);
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-mcp-test-'));
const dataDir = path.join(tmpRoot, 'data');
const exportDir = path.join(tmpRoot, 'exports');
const port = 47000 + Math.floor(Math.random() * 2000);
const manifestFixture = pathToFileURL(path.join(repoRoot, 'scripts/fixtures/release-manifest-fetch.mjs')).href;
const proc = spawn(process.execPath, ['--import', manifestFixture, serverBundle, `--data_dir=${dataDir}`, `--html=${appHtml}`], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: { ...process.env, DESIGN_CANVAS_EXPORT_DIR: exportDir, DESIGN_CANVAS_PORT: String(port) },
});

let buf = '';
let nextId = 1;
const pending = new Map();
proc.stdout.on('data', (chunk) => {
  buf += chunk.toString();
  let idx;
  while ((idx = buf.indexOf('\n')) !== -1) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  }
});

function rpc(method, params) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${method}`)), 60000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      resolve(msg);
    });
    proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}

async function tool(name, args = {}, _meta) {
  const res = await rpc('tools/call', { name, arguments: args, _meta });
  if (res.error) throw new Error(`${name}: ${res.error.message}`);
  return res.result;
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const text = (r) => (r.content || []).map((c) => c.text).join('\n');
const page = (title, body, extra = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>body{margin:0;font-family:system-ui}main{padding:var(--pad,32px)}${extra}</style></head><body><main>${body}</main></body></html>`;

function rawRequest({ method = 'GET', pathName, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: bridgePort, method, path: pathName, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf-8') }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

let bridgePort = port;

try {
  // --- Handshake: a client that shows MCP App views, so no browser tab is opened ---
  const init = await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } },
    clientInfo: { name: 'Codex', version: '1.0.0' },
  });
  assert(init.result.instructions === undefined, 'Open Design must not send global instructions on connect');
  proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);

  const { tools } = (await rpc('tools/list', {})).result;
  const byName = new Map(tools.map((t) => [t.name, t]));
  const modelTools = ['open_design_canvas', 'create_artboards', 'read_artboard', 'update_artboard', 'add_sticky_notes', 'get_canvas_feedback', 'list_design_projects'];
  const appTools = ['app_check_update', 'app_install_update', 'app_get_board', 'app_link_project', 'app_save_board', 'app_create_project', 'app_poll', 'app_export_artboard', 'app_export_project', 'app_publish_preview', 'app_save_feedback', 'app_reveal_file', 'app_copy_clipboard','app_copy_png'];
  appTools.push('app_project_history');
  for (const n of modelTools) {
    assert(byName.has(n), `Missing tool ${n}`);
    assert(!byName.get(n)._meta?.ui?.visibility, `${n} must be visible to the model`);
  }
  const visible = JSON.stringify(tools.filter(t => !t._meta?.ui?.visibility));
  assert(!/any web page|start of a design task|genuinely different|warm editorial|gradient washes|avoid AI tropes|declare a few|#[a-f0-9]{6}\b/i.test(visible),
    'Canvas tool descriptions must not prescribe a design style, palette, workflow or number of concepts');
  assert(/user requests a canvas/.test(byName.get('open_design_canvas').description), 'Canvas opening must stay scoped');
  assert(!byName.get('create_artboards').inputSchema.properties.artboards.items.required.includes('tweaks'),
    'Tweak controls must remain optional');
  for (const n of appTools) {
    assert(byName.has(n), `Missing tool ${n}`);
    assert(byName.get(n)._meta?.ui?.visibility?.[0] === 'app', `${n} must be app-only`);
  }
  const viewUri = byName.get('open_design_canvas')._meta?.ui?.resourceUri;
  assert(byName.get('app_publish_preview').inputSchema.required.includes('endpoint'), 'Publish endpoint must be explicit');
  const noEndpoint = await tool('app_publish_preview', {title:'offline', html:'<p>private</p>'});
  assert(noEndpoint.isError && text(noEndpoint).includes('地址'), 'Missing endpoint must not fall back to a default');
  assert(/^ui:\/\/design-canvas\/app-[a-f0-9]{16}\.html$/.test(viewUri), 'open_design_canvas lacks a build-specific view');
  assert((await rpc('resources/list', {})).result.resources.some(r => r.uri === viewUri), 'Canvas resource list disagrees with tool metadata');
  const resource = await rpc('resources/read', { uri: viewUri });
  assert(resource.result.contents[0].text.includes('<html'), 'Canvas view HTML not served');
  assert(byName.get('open_design_canvas')._meta?.['openai/ui']?.preferredModelDisplayMode === 'fullscreen',
    'Codex should prefer the side panel before loading the canvas');
  const presentation = resource.result.contents[0]._meta?.['openai/ui'];
  assert(presentation?.preferredDisplayMode === 'fullscreen' && presentation.availableDisplayModes.includes('inline'),
    'Canvas resource must prefer the side panel and support compact inline presentation');
  console.log(`PASS handshake: no global instructions, ${modelTools.length} model tools, ${appTools.length} app-only tools, canvas view`);

  await testUpdateCheck(tmpRoot, init.result.serverInfo.version);
  await testSessionIsolation(serverBundle, appHtml, tmpRoot);
  const release = await tool('app_check_update');
  assert(release.structuredContent.latestVersion === '99.0.0', 'Host tool did not read the fixed release manifest');
  assert(release.structuredContent.canInstall === false, 'Source checkouts must use manual updates');
  assert((await tool('app_install_update', { version: '99.0.0' })).isError, 'Source checkout must reject in-place updates');
  assert((await tool('app_check_update', { url: 'https://example.invalid' })).isError, 'Update tool must reject parameters');

  // --- No demo data on a fresh install ---
  const empty = await tool('app_get_board');
  assert(empty.structuredContent.project === null, 'Fresh install should have no canvas');
  console.log('PASS fresh install starts empty');

  await testDesignIntent(byName, tool);

  // --- Open: creates a canvas, starts the browser bridge, records activity ---
  const opened = await tool('open_design_canvas');
  const projectId = opened.structuredContent.projectId;
  assert(!JSON.stringify([opened.content, opened.structuredContent]).includes('127.0.0.1'), 'Native tool result exposed a local URL in the chat');
  assert(opened._meta?.preferSidePanel === true, 'Native Codex result must request side-panel presentation');
  const browserUrl = opened._meta?.browserUrl;
  assert(projectId && browserUrl, 'open_design_canvas must return projectId and browserUrl');
  assert(new URL(browserUrl).searchParams.get('project') === projectId, 'Side panel link must target the opened project');
  assert(new URL(browserUrl).searchParams.get('panel') === 'codex', 'Codex browser panel must use native file delivery');
  assert(Number.isFinite(Date.parse(opened.structuredContent.openedAt)), 'Live open must be distinguishable from a restored chat');
  bridgePort = Number(new URL(browserUrl).port);
  const token = new URL(browserUrl).searchParams.get('t');
  console.log('PASS open_design_canvas');

  if (chromeExecutable) {
    const blank = (await tool('app_get_board', { projectId })).structuredContent.project;
    const textProjectId = 'text-interaction-fixture';
    const saved = await tool('app_save_board', { project: {
      ...blank, id: textProjectId, canvasTitle: 'Canvas text fixture',
      stickyNotes: [{ id: 'sticky-fixture', title: '方向说明', bullets: ['文字与留白', '突出预约入口'],
        x: 30, y: 180, width: 240, color: 'yellow' }],
    } });
    assert(saved.structuredContent.ok, 'Cannot create isolated text canvas');
    const url = new URL(browserUrl);
    url.searchParams.delete('panel');
    url.searchParams.set('project', textProjectId);
    const browser = await openChromePage(chromeExecutable, path.join(tmpRoot, 'text-browser'));
    try {
      await testHostedElementDrag(browser, tool, blank);
      await testReleaseNoticeBrowser(browser, url.href);
      await testFeedback(browser, url.href, tmpRoot, exportDir);
      // The host and Node can have different locales. Check both within one process.
      for (const [language, heading] of [['zh-CN', '使用反馈'], ['en', 'feedback']]) {
        const details = '中文 text {0}';
        const report = await tool('app_save_feedback', { details, language });
        const body = fs.readFileSync(report.structuredContent.filePath, 'utf8');
        assert(body.startsWith('# Open Design ' + heading + '\n') && body.endsWith(details + '\n'), 'Feedback locale or content mismatch');
      }
      console.log('PASS per-request feedback language and verbatim user content');
      await testCanvasText(browser, url.href);
      const board = await tool('create_artboards', { projectId: textProjectId, artboards: [{
        title: 'Text artboard', width: 600, height: 360, fileName: 'text.html', kind: 'fixed',
        html: page('Text artboard', '<h1 id="title" style="position:absolute;inset:0;margin:0">Original title</h1>'),
      }] });
      await testArtboardText(browser, url.href, board.structuredContent.created[0].id);
      const clipProject = 'clipboard-fixture';
      await tool('app_save_board', { project: { ...blank, id: clipProject, canvasTitle: 'Clipboard fixture' } });
      const clipBoards = await tool('create_artboards', { projectId: clipProject, artboards: [
        { title: 'Source', fileName: 'source.html', width: 360, height: 240, kind: 'fixed',
          html: page('Source', '<section><h1 id="clip-title">Source title</h1></section>', 'main{padding:0}body{margin:0;padding:12px 20px}h1{color:rgb(120,30,60);margin:0;font-size:30px}') },
        { title: 'Destination', fileName: 'destination.html', width: 360, height: 240, kind: 'fixed', html: page('Destination', `<section>Destination</section><button style="position:absolute;inset:40% 0 10%;width:100%" onkeydown="parent.postMessage({prototypeKey:event.key},'*')">Prototype action</button>`) },
      ] });
      const [source, dest] = clipBoards.structuredContent.created;
      const shareProject = (await tool('app_get_board', { projectId: clipProject })).structuredContent.project;
      shareProject.artboards[1].html += '<img hidden src="./photo.jpg">';
      const shareId = 'share-fixture';
      await tool('app_save_board', { project: { ...shareProject, id: shareId, canvasTitle: 'Share fixture' } });
      url.searchParams.set('project', clipProject);
      await testArtboardInteriorDrag(browser, url.href, source.id, dest.id);
      await testCanvasClipboard(browser, url.href, source.id, dest.id);
      const menuId = 'menu-fixture';
      await tool('app_save_board', {project: {...blank, id: menuId, canvasTitle: 'Menu fixture'}});
      await tool('create_artboards', { projectId: menuId, artboards: [{title:'Menu commands',fileName:'menu.html',width:480,height:460,kind:'fixed',
        html:page('Menu', '<section><h1 id="title">One</h1><p id="subtitle">Two</p></section><p><span id="word">Letters</span></p><svg id="mark" width="60" height="30"><rect width="60" height="30" fill="red" stroke="blue"/></svg>', '#title{color:rgb(120,30,60)}')}] });
      url.searchParams.set('project',menuId);
      await testElementMenu(browser,url.href);
      await testCanvasLayers(browser, url.href, tool, blank);
      await testRectangleResize(browser, url.href, tool, blank);
      await testCanvasShortcuts(browser, url.href, tool, blank);
      await testShapeDrawing(browser, url.href, tool, blank);
      await testArtboardGraphicDrag(browser, url.href, tool, blank);
      url.searchParams.set('project', shareId);
      const shareBrowser = await openChromePage(chromeExecutable, path.join(tmpRoot, 'share-browser'));
      try {
        await testShareExport(shareBrowser, url.href, path.join(tmpRoot, 'browser-downloads'), 'Share fixture', 'Source', 'Destination');
        await tool('create_artboards', { projectId: shareId, artboards: [{ title: 'Omitted', fileName: 'omitted.html',
          width: 360, height: 240, kind: 'fixed', html: page('Omitted', '<p>Omitted from selected exports</p>') }] });
        await testHostedExports(shareBrowser, tool, shareId, exportDir);
        await testCodexPanelExports(shareBrowser, url.href, exportDir);
      } finally {
        await shareBrowser.close();
      }

    } finally {
      await browser.close();
    }
  } else {
    console.log('SKIP canvas text interactions: install Chromium or set CHROME_PATH');
  }

  // --- Create: validation is all-or-nothing ---
  const bad = await tool('create_artboards', {
    projectId,
    artboards: [
      { title: 'Good', fileName: 'good.html', html: page('Good', '<h1>Good</h1>') },
      { title: 'Bad', fileName: 'bad.html', html: page('Bad', '<h1>Bad</h1>'), tweaks: [{ key: 'Bad Key', label: 'x', editor: 'color', default: '#000' }] },
    ],
  });
  assert(bad.isError, 'Invalid tweak key must reject the call');
  assert((await tool('read_artboard', { projectId, artboardId: 'good.html' })).isError, 'Rejected call must not create anything');

  const created = await tool('create_artboards', {
    projectId,
    sectionTitle: 'Directions',
    artboards: [
      {
        title: 'Editorial',
        fileName: 'editorial.html',
        kind: 'page',
        html: page('Editorial', '<h1>Ship notes</h1><button>Read</button>', 'h1{color:var(--accent)}'),
        tweaks: [
          { key: 'accent', label: 'Accent', editor: 'color', default: '#B4532A', options: ['#B4532A', '#1F5F8B'] },
          { key: 'theme', label: 'Theme', editor: 'enum', default: 'light', options: ['light', 'dark'] },
          { key: 'pad', label: 'Padding', editor: 'range', default: '32', min: 16, max: 64, unit: 'px' },
        ],
      },
      { title: 'Mobile', fileName: 'mobile.html', kind: 'fixed', device: 'mobile', html: page('Mobile', '<h1>Hi</h1><script src="https://cdn.tailwindcss.com"></script>') },
    ],
    stickyNotes: [{ title: 'Why two', bullets: ['Editorial vs compact'] }],
  });
  assert(!created.isError, `create_artboards failed: ${text(created)}`);
  const [ed, mob] = created.structuredContent.created;
  assert(ed.width >= 1280 && ed.width <= 1440, 'Page artboard width should be 1280–1440');
  assert(mob.width === 390 && mob.height === 844, 'Mobile preset should be 390×844');
  assert(ed.htmlVersion === 1 && mob.htmlVersion === 1, 'New artboards start at htmlVersion 1');
  assert(created.structuredContent.warnings.some((w) => /tailwind|script/i.test(w)), 'External script should produce a warning');
  const board1 = (await tool('app_get_board', { projectId })).structuredContent.project;
  const edAb = board1.artboards.find((a) => a.id === ed.id);
  const mobAb = board1.artboards.find((a) => a.id === mob.id);
  assert(mobAb.x - (edAb.x + edAb.width) === 80, 'Artboards in a row should be 80px apart');
  assert(/\/\*EDITMODE-BEGIN\*\/[\s\S]*--accent: #B4532A;[\s\S]*--pad: 32px;/.test(edAb.html), 'Tweak CSS block missing');
  assert(/<body[^>]*data-theme="light"/.test(edAb.html), 'Enum tweak should set data-theme on <body>');
  assert(board1.stickyNotes.length === 1, 'Sticky note missing');
  console.log('PASS create_artboards: validation, sizes, spacing, tweaks, warnings, notes');

  // --- Revise: baseVersion protects hand edits ---
  const noBase = await tool('update_artboard', { projectId, artboardId: ed.id, html: page('Editorial', '<h1>v2</h1>') });
  assert(noBase.isError && /read_artboard/.test(text(noBase)), 'HTML write without baseVersion must be refused');
  const v2 = await tool('update_artboard', { projectId, artboardId: ed.id, baseVersion: 1, html: page('Editorial', '<h1>v2</h1>', 'h1{color:var(--accent)}') });
  assert(!v2.isError && v2.structuredContent.htmlVersion === 2, `Update with baseVersion failed: ${text(v2)}`);
  assert((await tool('read_artboard', { projectId, artboardId: ed.id })).structuredContent.html.includes('--accent'), 'Tweak block must survive an agent rewrite');

  // the person edits the artboard in the canvas
  const board2 = (await tool('app_get_board', { projectId })).structuredContent.project;
  const handEdited = {
    ...board2,
    artboards: board2.artboards.map((a) => (a.id === ed.id ? { ...a, html: a.html
      .replace('<h1>v2</h1>', '<h1>Hand title</h1>').replace('--accent: #B4532A;', '--accent: #4D10FB;') } : a)),
  };
  const saved = await tool('app_save_board', { project: handEdited });
  assert(saved.structuredContent.ok, 'app_save_board failed');
  const afterHand = await tool('read_artboard', { projectId, artboardId: ed.id });
  assert(afterHand.structuredContent.editedByPerson === true && afterHand.structuredContent.htmlVersion === 3, 'Hand edit not detected');
  const stale = await tool('update_artboard', { projectId, artboardId: ed.id, baseVersion: 2, html: page('Editorial', '<h1>clobber</h1>') });
  assert(stale.isError, 'Write based on an old version must be refused');
  assert((await tool('read_artboard', { projectId, artboardId: ed.id })).structuredContent.html.includes('Hand title'), 'Hand edit was lost');

  const renamed = await tool('update_artboard', { projectId, artboardId: ed.id, title: 'Renamed' });
  assert(renamed.structuredContent.htmlVersion === 3, 'Renaming a board must not rewrite hand-edited CSS');
  const afterRename = (await tool('read_artboard', { projectId, artboardId: ed.id })).structuredContent;
  assert(afterRename.html === afterHand.structuredContent.html && afterRename.html.includes('--accent: #4D10FB;'),
    'A rename must preserve the original CSS and markup');

  // a tweak value change keeps the "edited by hand" flag
  const tweakOnly = await tool('update_artboard', { projectId, artboardId: ed.id, tweakValues: [{ key: 'accent', value: '#1F5F8B' }, { key: 'theme', value: 'dark' }] });
  assert(!tweakOnly.isError, `Tweak value update failed: ${text(tweakOnly)}`);
  const afterTweak = await tool('read_artboard', { projectId, artboardId: ed.id });
  assert(afterTweak.structuredContent.html.includes('--accent: #1F5F8B;') && afterTweak.structuredContent.html.includes('data-theme="dark"'), 'Tweak values not written into HTML');
  assert(afterTweak.structuredContent.editedByPerson === true, 'Value-only change must keep the hand-edit flag');
  const badValue = await tool('update_artboard', { projectId, artboardId: ed.id, tweakValues: [{ key: 'theme', value: 'neon' }] });
  assert(badValue.isError, 'Enum value outside options must be refused');
  const injected = await tool('update_artboard', { projectId, artboardId: ed.id, tweakValues: [{ key: 'accent', value: 'red;}</style><script>alert(1)</script>' }] });
  const injectedHtml = (await tool('read_artboard', { projectId, artboardId: ed.id })).structuredContent.html;
  assert(injected.isError || !/<script>alert/.test(injectedHtml), 'Tweak value must not inject markup');

  const fresh = await tool('read_artboard', { projectId, artboardId: ed.id });
  const keep = await tool('update_artboard', { projectId, artboardId: ed.id, baseVersion: fresh.structuredContent.htmlVersion, html: fresh.structuredContent.html.replace('Hand title', 'Hand title, refined') });
  assert(!keep.isError, `Update after re-read failed: ${text(keep)}`);
  assert((await tool('read_artboard', { projectId, artboardId: ed.id })).structuredContent.editedByPerson === false, 'Agent rewrite should clear the hand-edit flag');
  console.log('PASS update_artboard: baseVersion, hand edits kept, tweak values, injection guard');

  // --- Canvas saves: an old revision is refused ---
  for (const revision of [1, undefined, Number.MAX_SAFE_INTEGER]) {
    const oldSave = await tool('app_save_board', { project: { ...board2, revision } });
    assert(oldSave.structuredContent.stale === true, 'Save without an exact base revision must be refused');
  }
  console.log('PASS stale, missing and future revisions refused');

  // --- Live view: poll reports selection and comments; activity moves ---
  const before = (await tool('app_poll', { projectId, view: {} })).structuredContent;
  await tool('add_sticky_notes', { projectId, nearArtboardId: mob.id, notes: [{ title: 'Check contrast', bullets: [] }] });
  const after = (await tool('app_poll', { projectId })).structuredContent;
  assert(after.activity.seq > before.activity.seq && after.activity.projectId === projectId, 'Agent activity should advance');
  assert(after.revision > before.revision, 'Revision should advance after an agent write');

  const board3 = (await tool('app_get_board', { projectId })).structuredContent.project;
  await tool('app_save_board', {
    project: {
      ...board3,
      comments: [
        ...board3.comments,
        { id: 'c1', number: 1, artboardId: ed.id, x: 10, y: 10, text: 'Make the button bigger', resolved: false, createdAt: new Date().toISOString(), selector: 'main > button', tagName: 'button', elementText: 'Read' },
      ],
    },
  });
  await tool('app_poll', {
    projectId,
    view: { pageId: board3.activePageId, pageName: 'Page 1', mode: 'canvas', selectedArtboardIds: [ed.id], visibleArtboardIds: [ed.id, mob.id], selectedElement: { artboardId: ed.id, selector: 'main > h1', tag: 'h1', text: 'Hand title' }, edits: 3 },
  });
  const feedback = (await tool('get_canvas_feedback', { projectId })).structuredContent;
  assert(feedback.personIsViewing?.selectedArtboards?.[0]?.id === ed.id, 'Selection not reported');
  assert(feedback.personIsViewing.selectedElement?.selector === 'main > h1', 'Selected element not reported');
  assert(feedback.openComments.length === 1 && feedback.openComments[0].element?.selector === 'main > button', 'Open comment not reported');
  console.log('PASS live view: activity, revision, selection, comments');

  // --- Browser bridge ---
  const noToken = await rawRequest({ pathName: '/' });
  assert(noToken.status === 403, 'Canvas page without token must be refused');
  const pageRes = await rawRequest({ pathName: `/?t=${token}` });
  assert(pageRes.status === 200 && pageRes.body.includes('__DC_BRIDGE__'), 'Canvas page not served');
  assert(/default-src 'none'/.test(pageRes.headers['content-security-policy'] || ''), 'Canvas page lacks CSP');
  assert(/connect-src 'self';/.test(pageRes.headers['content-security-policy'] || ''), 'Canvas network policy should allow the local bridge');
  const wrongHost = await rawRequest({ pathName: `/?t=${token}`, headers: { Host: 'evil.example:80' } });
  assert(wrongHost.status === 421, 'Foreign Host header must be refused');
  const json = { 'Content-Type': 'application/json', 'X-DC-Token': token };
  const noTok = await rawRequest({ method: 'POST', pathName: '/__dc/tool', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'app_get_board' }) });
  assert(noTok.status === 403, 'Bridge call without token must be refused');
  const formPost = await rawRequest({ method: 'POST', pathName: '/__dc/tool', headers: { 'Content-Type': 'text/plain', 'X-DC-Token': token }, body: '{}' });
  assert(formPost.status === 403, 'Non-JSON bridge call must be refused');
  const modelViaBridge = await rawRequest({ method: 'POST', pathName: '/__dc/tool', headers: json, body: JSON.stringify({ name: 'create_artboards', arguments: {} }) });
  assert(modelViaBridge.status === 404, 'Model tools must not be reachable from the browser page');
  const viaBridge = await rawRequest({ method: 'POST', pathName: '/__dc/tool', headers: json, body: JSON.stringify({ name: 'app_get_board', arguments: { projectId } }) });
  assert(viaBridge.status === 200 && JSON.parse(viaBridge.body).structuredContent.project.id === projectId, 'Bridge app_get_board failed');
  assert(!('chatProjectId' in JSON.parse(viaBridge.body).structuredContent), 'A browser has no chat ID');
  const browserLink = await rawRequest({ method: 'POST', pathName: '/__dc/tool', headers: json, body: JSON.stringify({ name: 'app_link_project', arguments: { projectId, expectedProjectId: null } }) });
  assert(browserLink.status === 404, 'Browser tabs may not relink a conversation');
  const update = await rawRequest({ method: 'POST', pathName: '/__dc/tool', headers: json, body: JSON.stringify({ name: 'app_check_update' }) });
  assert(update.status === 200 && JSON.parse(update.body).structuredContent.latestVersion === '99.0.0', 'Browser update check differs from host');
  console.log('PASS browser bridge: token, Host check, CSP, JSON only, app tools only');

  // --- Artboard isolation: each artboard is a sandboxed srcdoc iframe with an opaque origin ---
  const ui = fs.readFileSync(appHtml, 'utf-8');
  assert(ui.includes('"allow-scripts"'), 'Artboard frames must use sandbox="allow-scripts" (src/utils/artboardFrame.ts FRAME_SANDBOX)');
  assert(
    !ui.includes('allow-same-origin'),
    'Canvas UI must not grant allow-same-origin: artboard scripts would reach the canvas page, its MCP App connection and the bridge token',
  );
  console.log('PASS artboard isolation: sandbox restricts artboards to opaque origins');

  // --- Export into a temp folder ---
  for (const fmt of ['html', 'html-zip', 'svg', 'png', 'pdf']) {
    const exp = await tool('app_export_artboard', {
      format: fmt,
      fileName: 'editorial.html',
      html: page('Export', '<h1>Export</h1>'),
      svgContent: fmt === 'svg' ? '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>' : undefined,
      width: 800,
      height: 600,
    });
    const sc = exp.structuredContent;
    if ((fmt === 'png' || fmt === 'pdf') && !sc?.ok && /chrome|chromium|browser/i.test(sc?.error || '')) {
      console.log(`SKIP export ${fmt.toUpperCase()}: ${sc.error}`);
      continue;
    }
    assert(sc?.ok && sc.filePath.startsWith(exportDir) && fs.existsSync(sc.filePath), `Export ${fmt} failed: ${JSON.stringify(sc)}`);
    const raw = fs.readFileSync(sc.filePath);
    if (fmt === 'html-zip') assert(strFromU8(unzipSync(raw)['editorial.html']).includes('<h1>Export</h1>'), 'HTML ZIP must contain the complete web page');
    if (fmt === 'png') assert(raw.subarray(1, 4).toString() === 'PNG', 'Invalid PNG');
    if (fmt === 'pdf') assert(raw.subarray(0, 5).toString() === '%PDF-', 'Invalid PDF');
    console.log(`PASS export ${fmt.toUpperCase()} (${raw.length} bytes)`);
  }

  // --- Export fidelity: device pixels, element crop, pagination, ordered batches ---
  const cropHtml = page('Crop', '<div id="target" onclick="alert(1)" style="position:absolute;left:20px;top:30px;width:90px;height:60px;background:#286458">Crop</div><script>document.body.innerHTML="unsafe"</script>');
  const dimensions = (bytes) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)].join('x');
  const beforeClipboard = fs.readdirSync(exportDir).sort().join(',');
  for (const scale of [1, 2]) {
    const result = (await tool('app_export_artboard', { format: 'png', fileName: 'crop.html', html: cropHtml, width: 320, height: 240, scale, destination: 'clipboard' })).structuredContent;
    assert(result?.ok && result.mimeType === 'image/png', `Clipboard PNG failed: ${JSON.stringify(result)}`);
    assert(dimensions(Buffer.from(result.data, 'base64')) === `${320 * scale}x${240 * scale}`, `Wrong ${scale}x PNG dimensions`);
  }
  const cropped = (await tool('app_export_artboard', { format: 'png', fileName: 'crop.html', html: cropHtml, width: 320, height: 240, scale: 2, selector: '#target', destination: 'clipboard' })).structuredContent;
  assert(cropped.ok && dimensions(Buffer.from(cropped.data, 'base64')) === '180x120', `Element crop failed: ${JSON.stringify(cropped)}`);
  const svgCrop = (await tool('app_export_artboard', { format: 'svg', fileName: 'crop.html', html: cropHtml, width: 320, height: 240, selector: '#target', destination: 'clipboard' })).structuredContent;
  const svgText = Buffer.from(svgCrop.data || '', 'base64').toString();
  assert(svgCrop.ok && /width="90" height="60"/.test(svgText) && !/<script|onclick=/.test(svgText), 'Element SVG must be cropped with scripts and handlers removed');
  const boardSvg = (await tool('app_export_artboard', { format: 'svg', fileName: 'margin.html',
    html: '<html style="background:#c09"><body style="margin:18px"><p>Viewport</p></body></html>',
    width: 320, height: 240, destination: 'clipboard' })).structuredContent;
  const fullSvg = Buffer.from(boardSvg.data || '', 'base64').toString();
  assert(boardSvg.ok && /width="320" height="240"/.test(fullSvg) && /rgb\(204, 0, 153\)|#cc0099|#c09/i.test(fullSvg),
    'Whole-board SVG must keep the viewport size and document background outside the body: ' + (boardSvg.error || fullSvg.slice(0, 260)));
  const missing = await tool('app_export_artboard', { format: 'png', fileName: 'missing.html', html: cropHtml, width: 320, height: 240, selector: '#missing', destination: 'clipboard' });
  assert(missing.isError && /元素不存在/.test(missing.structuredContent.error), 'Missing selection must return a useful error');
  assert(beforeClipboard === fs.readdirSync(exportDir).sort().join(','), 'Clipboard rendering must not create download files');
  const fullLength = (await tool('app_export_artboard', { format: 'png', fileName: 'full.html', html: '<!doctype html><html><body style="margin:0"><div style="height:700px;background:green">Full length</div></body></html>', width: 320, height: 240, scale: 1, destination: 'clipboard' })).structuredContent;
  assert(fullLength.ok && dimensions(Buffer.from(fullLength.data, 'base64')) === '320x700', 'Full-length PNG must include content beyond the frame viewport');
  console.log('PASS export fidelity: PNG 1×/2×, element PNG/SVG crop, inert scripts, no clipboard files');

  const tallHtml = page('Tall', '<div style="height:2500px;background:linear-gradient(#286458,#ffffff)">Long page</div>');
  const tall = (await tool('app_export_artboard', { format: 'pdf', fileName: 'tall.html', html: tallHtml, width: 794, height: 2500 })).structuredContent;
  const tallPdf = await PDFDocument.load(fs.readFileSync(tall.filePath));
  assert(tallPdf.getPageCount() === 3, `Long artboard should paginate to 3 A4 pages, got ${tallPdf.getPageCount()}`);

  const batchProject = (await tool('app_get_board', { projectId })).structuredContent.project;
  const batchBoards = [
    { ...batchProject.artboards[0], id: 'last', fileName: 'last.html', x: 500, y: 100, width: 320, height: 240, html: page('Last', '<h1>Last</h1>') },
    { ...batchProject.artboards[0], id: 'first', fileName: 'first.html', x: 100, y: 100, width: 794, height: 2500, html: tallHtml },
    { ...batchProject.artboards[0], id: 'hidden', fileName: 'hidden.html', hidden: true, x: 0, y: 0, width: 320, height: 240, html: page('Hidden', '<h1>Hidden</h1>') },
  ];
  assert((await tool('app_save_board', { project: { ...batchProject, artboards: batchBoards, pages: [...batchProject.pages, { ...batchProject.pages[0], id: 'page-two', name: 'Second page', artboards: [{ ...batchBoards[0], id: 'other-page', fileName: 'other-page.html', html: page('Other page', '<h1>Other page source</h1>') }], comments: [], stickyNotes: [], headings: [] }] } })).structuredContent.ok, 'Cannot save batch fixture');
  const batchPng = (await tool('app_export_project', { projectId, format: 'png-zip' })).structuredContent;
  assert(batchPng.ok, `Batch PNG failed: ${batchPng.error}`);
  const pngFiles = unzipSync(fs.readFileSync(batchPng.filePath));
  assert(Object.keys(pngFiles).join(',') === '01-first.png,02-last.png', 'PNG ZIP must follow canvas positions and exclude hidden artboards');
  assert(dimensions(Buffer.from(pngFiles['02-last.png'])) === '640x480', 'Batch PNG must render at 2×');
  const batchPdf = (await tool('app_export_project', { projectId, format: 'pdf' })).structuredContent;
  assert(batchPdf.ok && (await PDFDocument.load(fs.readFileSync(batchPdf.filePath))).getPageCount() === 4, 'Batch PDF must preserve all A4 pages from every visible artboard');
  const delivery = (await tool('app_export_project', { projectId, format: 'delivery-zip', artboardIds: ['last'] })).structuredContent;
  assert(delivery.ok, 'Selected delivery ZIP failed');
  const selected = unzipSync(fs.readFileSync(delivery.filePath));
  assert(Object.keys(selected).join() === '01-last.html' && strFromU8(selected['01-last.html']) === batchBoards[0].html,
    'A delivery ZIP contains only the selected current HTML, without project metadata or old content');
  for (const artboardIds of [undefined, [], ['hidden'], ['first','missing'], ['other-page']]) {
    assert((await tool('app_export_project', { projectId, format: 'delivery-zip', artboardIds })).isError,
      'Invalid deliveries must never expand to other boards');
  }
  assert((await tool('app_export_project', { projectId, revision: batchProject.revision, format: 'delivery-zip', artboardIds: ['last'] })).isError,
    'If the project changes after preview, do not deliver an unreviewed revision');
  const projectZip = (await tool('app_export_project', { projectId, format: 'project-zip' })).structuredContent;
  assert(projectZip.ok, `Project ZIP failed: ${projectZip.error}`);
  const projectFiles = unzipSync(fs.readFileSync(projectZip.filePath));
  assert(JSON.parse(strFromU8(projectFiles['project.json'])).id === projectId && Object.keys(projectFiles).filter((name) => name.endsWith('.html')).length === 4 && Object.entries(projectFiles).some(([name, bytes]) => name.includes('other-page.html') && strFromU8(bytes).includes('Other page source')), 'Project ZIP needs manifest and all source HTML, including hidden artboards');
  assert((await tool('app_export_project', { projectId, format: 'pdf', pageId: 'missing' })).isError, 'Missing batch page must fail');
  assert((await tool('app_export_project', { projectId, format: 'png-zip', artboardIds: ['missing'] })).isError, 'Missing artboards must not silently expand the selection');
  console.log('PASS paginated PDF, ordered PNG ZIP, combined PDF, complete project ZIP');

  // --- File safety ---
  const original = path.join(tmpRoot, 'original');
  fs.writeFileSync(original, 'unchanged');
  fs.symlinkSync(original, path.join(exportDir, 'collision.html'));
  const safeExport = (await tool('app_export_artboard', { fileName: '../collision.html', html: '<p>Snapshot</p>', format: 'html' })).structuredContent;
  assert(safeExport.filePath === path.join(exportDir, 'collision (1).html') && fs.readFileSync(original, 'utf8') === 'unchanged',
    'Sanitize nested names and write a distinct file if an export name is already a symlink');
  const link = path.join(dataDir, 'boards', 'escape-link');
  fs.symlinkSync('/etc/hosts', link);
  assert((await tool('app_reveal_file', { filePath: link })).isError, 'Reveal through a symlink must be blocked');

  const evilDir = path.join(dataDir, 'boards', 'evil-board');
  fs.mkdirSync(path.join(evilDir, 'files'), { recursive: true });
  fs.symlinkSync('/etc/hosts', path.join(evilDir, 'files', 'leak.html'));
  fs.writeFileSync(
    path.join(evilDir, 'board.json'),
    JSON.stringify({
      schemaVersion: 4,
      revision: 1,
      updatedAt: new Date().toISOString(),
      id: 'evil-board',
      folder: 'design',
      title: 'Evil',
      canvasTitle: 'Evil',
      designSystem: '',
      activePageId: 'p1',
      pages: [
        {
          id: 'p1',
          name: 'Page 1',
          headings: [],
          stickyNotes: [],
          comments: [],
          shapes: [],
          strokes: [],
          artboards: [{ id: 'ab-evil', title: 'Evil', fileName: 'leak.html', htmlFile: 'files/leak.html', sectionId: '', x: 0, y: 0, width: 1000, height: 600, tweaks: {}, lineCount: 1 }],
        },
      ],
    }),
  );
  const evil = (await tool('app_get_board', { projectId: 'evil-board' })).structuredContent.project;
  assert(!/localhost|127\.0\.0\.1/.test(evil.artboards[0].html), 'A symlinked artboard file leaked /etc/hosts');
  console.log('PASS file safety: symlink reveal, symlinked artboard file');

  console.log('ALL OPEN DESIGN MCP TESTS PASSED');
} catch (err) {
  console.error(`FAIL ${err.message}`);
  process.exitCode = 1;
} finally {
  proc.kill();
  fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5 });
}
