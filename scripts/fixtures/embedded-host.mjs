import { coverage } from './chrome-page.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

// Runs in the parent document; the child uses the real bundled SDK and UI.
function installHost() {
  let frame = document.querySelector('iframe');
  const query = new URLSearchParams(location.search);
  const fullscreen = !query.has('inlineOnly') && !query.has('lateModes');
  window.fixture = {
    modes: [],
    messages: [],
    requests: [],
    links: [],
    boardRequests: [],
    polls: 0,
    contexts: 0,
    allowSidePanel() {
      frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed',
        params: { displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'] } }, location.origin);
    },
    updateChecks: 0,
    installRequests: [],
    release: query.get('release'),
    open(projectId, age = 0) {
      this.lastOpen = { projectId, openedAt: new Date(Date.now() - age).toISOString() };
      this.result(this.lastOpen);
    },
    result(structuredContent) {
      frame.contentWindow.postMessage({
        jsonrpc: '2.0', method: 'ui/notifications/tool-result',
        params: { content: [], _meta: { preferSidePanel: query.has('preferSidePanel') }, structuredContent },
      }, location.origin);
    },
    remount() {
      this.ready = false;
      const next = frame.cloneNode(false);
      frame.replaceWith(next);
      frame = next;
    },
  };
  window.addEventListener('message', ({ data, source, origin }) => {
    if (source !== frame.contentWindow || origin !== location.origin || data?.jsonrpc !== '2.0') return;
    const { method, id, params } = data;
    const reply = result => source.postMessage({ jsonrpc: '2.0', id, result }, origin);
    if (method === 'ui/initialize') {
      window.fixture.modes = params.appCapabilities.availableDisplayModes;
      reply({
        protocolVersion: params.protocolVersion, hostInfo: { name: query.get('host') || 'Codex', version: '1' },
        hostCapabilities: { serverTools: {}, ...(query.has('messages') && { message: {} }), updateModelContext: {}, ...(query.has('openLinks') && { openLinks: {} }) },
        hostContext: { displayMode: query.has('startFull') ? 'fullscreen' : 'inline', availableDisplayModes: fullscreen ? ['inline', 'fullscreen'] : ['inline'] },
      });
    } else if (method === 'ui/notifications/initialized') {
      window.fixture.ready = true;
    } else if (method === 'ui/update-model-context') {
      window.fixture.contexts++;
      reply({});
    } else if (method === 'ui/open-link') {
      window.fixture.links.push(params.url);
      reply({});
    } else if (method === 'ui/request-display-mode') {
      window.fixture.requests.push(params.mode);
      reply({ mode: params.mode });
    } else if (method === 'ui/message') {
      window.fixture.messages.push(params);
      reply(window.fixture.declineMessage ? { isError: true } : {});
    } else if (method === 'tools/call') {
      if (params.name === 'app_reveal_file') {
        window.fixture.reveal = params.arguments.filePath;
        reply({ content: [], structuredContent: { ok: true } });
      } else if (params.name === 'app_check_update') {
        window.fixture.updateChecks++;
        if (window.fixture.release === 'rpc-error') {
          source.postMessage({ jsonrpc: '2.0', id, error: { code: -32000, message: 'Offline fixture' } }, origin);
        } else {
          const latestVersion = window.fixture.release === 'new' ? '99.0.0' : null;
          const recheckAfterMs = window.fixture.release === 'offline' ? 5 * 60 * 1000 : 6 * 60 * 60 * 1000;
          reply({ content: [], structuredContent: { latestVersion, recheckAfterMs, canInstall: query.has('managed'), managedByCodex: query.has('plugin') } });
        }
      } else if (params.name === 'app_install_update') {
        window.fixture.installRequests.push(params.arguments);
        if (window.fixture.installRequests.length === 1 && query.has('retry')) {
          reply({ isError: true, content: [{ type: 'text', text: '更新签名校验失败。' }] });
        } else {
          reply({ content: [], structuredContent: { version: params.arguments.version } });
        }
      } else if (query.has('exportTest') || query.has('editTest') || query.has('live')) {
        fetch('/tool', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params) })
          .then(response => response.json()).then(reply);
      } else if (params.name === 'app_get_board') {
        const id = params.arguments.projectId || 'unrequested-previous-board';
        window.fixture.boardRequests.push(id);
        const project = { id, title: id, canvasTitle: id, folder: 'design', designSystem: '',
          headings: [], artboards: [], stickyNotes: [], comments: [], revision: 1 };
        const sendBoard = () => reply({ content: [], structuredContent: { project: query.has('empty') ? null : project, projects: [], activity: { seq: 1, projectId: id } } });
        if (id === window.fixture.deferBoard) window.fixture.releaseBoard = sendBoard;
        else sendBoard();
      } else if (params.name === 'app_poll') {
        window.fixture.polls++;
        reply({ content: [], structuredContent: { revision: 1, activity: window.fixture.activity || null } });
      } else {
        reply({ content: [], structuredContent: { revision: 1 } });
      }
    }
  });
  frame.src = '/mcp-app.html';
}

export async function withEmbeddedHost(check, callTool) {
  const bundle = await readFile(coverage.app || new URL('../../dist-mcp-app/mcp-app.html', import.meta.url));
  const hostPage = `<!doctype html><meta charset="utf-8"><style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style><iframe title="Open Design"></iframe>
    <script>(${installHost.toString()})();</script>`;
  const server = createServer(async (req, res) => {
    if (req.url === '/tool' && req.method === 'POST' && callTool) {
      const origin = 'http://127.0.0.1:' + server.address().port;
      if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') { res.writeHead(403).end(); return; }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { name, arguments: args } = JSON.parse(Buffer.concat(chunks).toString());
      if (!['app_get_board', 'app_link_project', 'app_poll', 'app_save_board', 'app_project_history', 'app_create_project', 'app_export_artboard', 'app_export_project', 'app_publish_preview'].includes(name)) { res.writeHead(404).end('{}'); return; }
      const result = await callTool(name, args);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(result));
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (req.url === '/mcp-app.html') {
      res.setHeader('Content-Security-Policy', "connect-src 'self'");
    }
    res.end(req.url === '/mcp-app.html' ? bundle : hostPage);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await check('http://127.0.0.1:' + server.address().port);
  } finally {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
}

export async function testEmbeddedHost(browser) {
  await withEmbeddedHost(async host => {
    const waitForBoard = id => browser.waitFor(`document.querySelector('iframe')?.contentDocument?.title === ${JSON.stringify(id + ' · Open Design')}`);
    async function loadHost(query) {
      await browser.send('Page.navigate', { url: host + '/' + query });
      await browser.waitFor('window.fixture?.ready');
      assert.deepEqual(await browser.evaluate('window.fixture.modes'), ['inline', 'fullscreen']);
    }
    async function openBoard(id, age = 0) {
      await browser.evaluate(`window.fixture.open(${JSON.stringify(id)}, ${age})`);
      await waitForBoard(id);
    }
    const doc = "document.querySelector('iframe').contentDocument";
    const feedback = `${doc}.querySelector('button[title="Send feedback"]')`;
    await loadHost('');
    await openBoard('first-request');
    assert.deepEqual(await browser.evaluate('window.fixture.boardRequests'), ['first-request']);
    await browser.waitFor(`Boolean(${feedback})`);
    await browser.evaluate("window.fixture.activity = { seq: 2, projectId: 'another-chat' }");
    const previousPolls = await browser.evaluate('window.fixture.polls');
    await browser.waitFor('window.fixture.polls > ' + (previousPolls + 1));
    assert.equal(await browser.evaluate(`${doc}.title`), 'first-request · Open Design');
    assert.equal(await browser.evaluate('window.fixture.contexts'), 0, 'A passive canvas must not attach context to the composer');
    await browser.evaluate("window.fixture.deferBoard = 'slow-board'; window.fixture.open('slow-board')");
    await browser.waitFor('Boolean(window.fixture.releaseBoard)');
    await openBoard('second-request');
    await browser.evaluate('window.fixture.releaseBoard()');
    await browser.send('Page.captureScreenshot');
    assert.equal(await browser.evaluate(`${doc}.title`), 'second-request · Open Design');
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), ['fullscreen']);
    // A new inline view can replay the original result while it still looks live.
    // Keep the host and its request counter, replacing only the app iframe.
    await loadHost('?recentReplay');
    await openBoard('same-project');
    await browser.waitFor(`Boolean(${feedback})`);
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), ['fullscreen']);
    await browser.evaluate('window.fixture.remount()');
    await browser.waitFor('window.fixture.ready');
    assert.ok(await browser.evaluate('Date.now() - Date.parse(window.fixture.lastOpen.openedAt) < 60000'));
    await browser.evaluate('window.fixture.result(window.fixture.lastOpen)');
    await waitForBoard('same-project');
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), ['fullscreen'], 'Replayed result opened a second panel');
    const openPanel = `Array.from(${doc}.querySelectorAll('button')).find(b => b.textContent === 'Open canvas in side panel')`;
    await browser.waitFor(`Boolean(${openPanel})`);
    await browser.evaluate(`(${openPanel}).click()`);
    await browser.waitFor(`Boolean(${feedback})`);
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), ['fullscreen', 'fullscreen']);
    // An open initially presented fullscreen is consumed too. Neither collapse
    // nor a replay may reopen it, but a later explicit open should still work.
    await loadHost('?startFull');
    await openBoard('native-panel');
    await browser.waitFor(`Boolean(${feedback})`);
    await browser.evaluate('window.fixture.allowSidePanel()');
    await browser.waitFor(`Boolean(${openPanel})`);
    await browser.evaluate(`
      window.fixture.result(window.fixture.lastOpen);
      window.fixture.result({ projectId: 'unrelated-write' });
      window.fixture.open('native-panel');
    `);
    await browser.waitFor(`Boolean(${feedback})`);
    assert.deepEqual(await browser.evaluate('window.fixture.boardRequests'), ['native-panel', 'native-panel']);
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), ['fullscreen']);
    await loadHost('?writeResults');
    // A write can be ignored by the view. Wait for delivery, not for a board load.
    await browser.evaluate(`
      window.fixture.received = 0;
      ${doc}.defaultView.addEventListener('message', ({data}) => {
        if (data?.method === 'ui/notifications/tool-result') window.fixture.received++;
      });
      window.fixture.result({ projectId: 'edited-board' });
      window.fixture.result({ projectId: 'edited-board' });
    `);
    await browser.waitFor('window.fixture.received === 2');
    await browser.send('Page.captureScreenshot');
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), [], 'Write results should not open a panel');
    assert.deepEqual(await browser.evaluate('window.fixture.boardRequests'), []);
    console.log('PASS embedded host: recent replay, native collapse, manual reopen and repeated writes stay in one editor');
    await loadHost('?replay');
    await openBoard('replayed-request', 120_000);
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), []);
    await browser.waitFor(`${doc}.body.innerText.includes('Open canvas in side panel')`);
    assert.equal(await browser.evaluate(`Boolean(${feedback})`), false);
    await loadHost('?lateModes');
    await openBoard('late-host-capabilities');
    await browser.evaluate('window.fixture.allowSidePanel()');
    await browser.waitFor(`Boolean(${feedback})`);
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), ['fullscreen']);
    await loadHost('?inlineOnly');
    await openBoard('inline-request');
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), []);
    assert.equal(await browser.evaluate(`Boolean(${feedback})`), false);
    const openInline = `Array.from(${doc}.querySelectorAll('button')).find(b => b.textContent === 'Open canvas')`;
    await browser.waitFor(`Boolean(${openInline})`);
    await browser.evaluate(`(${openInline}).click()`);
    await browser.waitFor(`Boolean(${feedback})`);
    await loadHost('?host=generic&preferSidePanel');
    await openBoard('server-hinted-panel');
    await browser.waitFor(`Boolean(${feedback})`);
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), ['fullscreen']);
    await loadHost('?host=generic');
    await openBoard('generic-inline');
    await browser.waitFor(`Boolean(${feedback})`);
    assert.deepEqual(await browser.evaluate('window.fixture.requests'), []);
    const online = `${doc}.querySelector('dialog[open] a[href*="/issues/new"]')`;
    await browser.evaluate(`(${feedback}).click()`);
    await browser.waitFor(`Boolean(${online})`);
    await browser.evaluate(`(${online}).click()`);
    await browser.waitFor(`${doc}.querySelector('dialog input[readonly]')?.value === (${online}).href`);
    await loadHost('?openLinks');
    await openBoard('hosted-feedback');
    await browser.waitFor(`Boolean(${feedback})`);
    await browser.evaluate(`(${feedback}).click()`);
    await browser.waitFor(`Boolean(${online})`);
    await browser.evaluate(`(${online}).click()`);
    await browser.waitFor('window.fixture.links.length === 1');
    assert.equal(await browser.evaluate('window.fixture.links[0]'), await browser.evaluate(`(${online}).href`));
    console.log('PASS embedded feedback opens via host SDK with a copyable URL when the host cannot open links');
    console.log('PASS embedded MCP App: capabilities, requested project, pinned board, stale reads, delayed sidebar capability, replay, no composer context and inline hosts');
  });
}
