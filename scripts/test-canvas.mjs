// Real compiled app, isolated stdio server and Chrome profile. No user projects or Downloads.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { coverage, chromeExecutable, openChromePage } from './fixtures/chrome-page.mjs';
import { canvasDriver } from './fixtures/canvas-driver.mjs';
import { testArrangement } from './fixtures/selection-arrangement.mjs';
import { testImportRepair } from './fixtures/import-repair.mjs';
import { testStaticSvg } from './fixtures/verify-static-svg.mjs';
import { testClipboardSvg } from './fixtures/clipboard-svg.mjs';
import { testOutput } from './fixtures/output.mjs';
import { testWideExport } from './fixtures/wide-export.mjs';
import { testSaves } from './fixtures/canvas-saves.mjs';
import { testLanguage } from './fixtures/language.mjs';
import { testNavigation } from './fixtures/canvas-navigation.mjs';
import { testCanvasCommands } from './fixtures/canvas-commands.mjs';
import { testBoards, testInspector } from './fixtures/canvas-boards.mjs';
import { testElements } from './fixtures/canvas-elements.mjs';
import { testTextContrast } from './fixtures/text-contrast.mjs';
import { testInspectorPrecision, testStyleControls, testDesignSources } from './fixtures/inspector-precision.mjs';
import { testComments, testTools } from './fixtures/canvas-comments.mjs';
import { testReview } from './fixtures/canvas-review.mjs';
import { testEntry, testJoin } from './fixtures/canvas-entry.mjs';

assert.ok(chromeExecutable, 'Canvas regression requires Chrome/Chromium. Set CHROME_PATH.');
const root = await mkdtemp(path.join(os.tmpdir(), 'dc-ui-'));
const client = new Client({ name: 'Codex', version: 'regression' }, {
  capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } },
});
let browser;
try {
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: ['--import', './scripts/fixtures/release-manifest-fetch.mjs', 'dist-mcp/design-canvas-mcp.mjs',
      '--data_dir=' + path.join(root, 'data'), '--html=' + (coverage.app || path.resolve('dist-mcp-app/mcp-app.html'))],
    env: { HOME: root, PATH: process.env.PATH, DESIGN_CANVAS_PORT: '0', DESIGN_CANVAS_EXPORT_DIR: path.join(root, 'exports'),
      CHROME_PATH: chromeExecutable },
  }));
  async function tool(name, args = {}, meta) {
    const result = await client.callTool({ name, arguments: args, _meta: meta });
    assert.ok(!result.isError, name + ': ' + result.content[0]?.text);
    return result;
  }
  const data = async (name, args) => (await tool(name, args)).structuredContent;
  const open = async () => {
    const result = await tool('open_design_canvas');
    const { projectId } = result.structuredContent;
    const read = async () => (await data('app_get_board', { projectId })).project;
    const add = async (...titles) => (await data('create_artboards', { projectId, artboards: titles.map(title => ({
      title, kind: 'fixed', width: 400, height: 300,
      // Text and empty paper are separate drag targets from 1.3.8 onwards.
      html: `<!doctype html><html><head><style>body,h1,p{margin:0}main{background:#ffe}h1{height:76px}</style></head><body><main><h1 id="title">${title}</h1><p>Subtitle</p></main></body></html>`,
    })) })).created;
    return { projectId, url: result._meta.browserUrl, read, add };
  };
  browser = await openChromePage(chromeExecutable, path.join(root, 'profile'));
  const size = (width = 1280, height = 860) => browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await size(); await browser.send('Page.enable');
  await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.errors = [];
    Object.defineProperty(navigator, 'clipboard', { value: {
      async write(items) {
        window.clip = items;
        for (const type of items[0].types) {
          let blob;
          try { blob = await items[0].getType(type); }
          catch (e) { window.errors.push(type + ': ' + e.message); throw e; }
          window[type] = type === 'image/png' ? blob.size : await blob.text();
        }
      },
      async writeText(text) { window['text/plain'] = text; },
      async read() { return window.clip || []; },
    } });
    addEventListener('error', e => window.errors.push(e.message));
    addEventListener('unhandledrejection', e => window.errors.push(String(e.reason)));
    window.framesReady = new Set();
    addEventListener('message', e => {
      if (e.data?.type === 'ready') framesReady.add(e.source);
    });
  ` });
  const ui = canvasDriver(browser);
  const context = { open, tool, data, size, ui };
  const suites = {
    precision: testInspectorPrecision, styleSources: testStyleControls, designSources: testDesignSources,
    commands: testCanvasCommands,
    review: () => testReview({ ...context, root }),
    language: testLanguage, navigation: testNavigation, boards: testBoards, inspector: testInspector, elements: testElements,
    contrast: testTextContrast, output: testOutput, svg: testClipboardSvg, staticSvg: testStaticSvg,
    tools: testTools, comments: testComments, entry: testEntry, join: testJoin, saves: testSaves, wide: testWideExport, repair: testImportRepair, arrange: testArrangement,
  };
  const requested = process.argv.slice(2);
  for (const name of requested.length ? requested : Object.keys(suites)) {
    assert.ok(Object.hasOwn(suites, name), 'Unknown canvas suite: ' + name);
    await suites[name](context);
  }
} catch (error) {
  if (browser) console.error(await browser.evaluate(`[window.errors, document.body?.innerText.slice(0, 600)]`).catch(() => null));
  throw error;
} finally {
  await browser?.close();
  await client.close();
  await rm(root, { recursive: true, force: true, maxRetries: 4 });
}
