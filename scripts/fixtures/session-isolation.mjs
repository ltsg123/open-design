// Exercise the same stdio + shared data directory used by multiple desktop chats.
import assert from 'node:assert/strict';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

export async function testSessionIsolation(bundle, appHtml, tmpRoot) {
  const clients = [];
  async function connect() {
    const client = new Client({ name: 'Codex', version: 'fixture' }, {
      capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } },
    });
    clients.push(client);
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [bundle, '--data_dir=' + path.join(tmpRoot, 'isolated-chats'), '--html=' + appHtml],
      env: { PATH: process.env.PATH, HOME: tmpRoot, DESIGN_CANVAS_PORT: '0' },
    }));
    return (name, args, meta) => client.callTool({ name, arguments: args, _meta: meta });
  }
  const data = async promise => {
    const value = await promise;
    assert.ok(!value.isError, value.content[0]?.text);
    return value.structuredContent;
  };
  try {
    const first = await connect();
    const second = await connect();
    // Root and child threads can intentionally share the Codex session_id.
    const a = { 'x-codex-turn-metadata': JSON.stringify({ session_id: 'root', thread_id: 'A' }) };
    const b = { 'x-codex-turn-metadata': { session_id: 'root', thread_id: 'B' } };
    const open = async (client, meta) => data(client('open_design_canvas', {}, meta));
    const [left, right] = await Promise.all([first, second].map(client => open(client, { threadId: 'simultaneous' })));
    assert.equal(left.projectId, right.projectId);
    const session = result => {
      const id = result._meta?.['openai/widgetSessionId'];
      assert.ok(typeof id === 'string' && id.length, 'Every open needs a Codex widget session');
      assert.equal(result.structuredContent['openai/widgetSessionId'], undefined);
      return id;
    };
    const firstOpen = await first('open_design_canvas', {}, a);
    const editor = session(firstOpen);
    const { projectId: aId } = await data(firstOpen);
    const create = { artboards: [{ title: 'First chat', fileName: 'first.html', html: '<main>First chat</main>' }] };
    await data(first('create_artboards', create, a));
    const other = await open(second, b);
    assert.equal(other.chatLinked, true);
    assert.notEqual(other.projectId, aId);
    assert.equal(other.artboardCount, 0);
    assert.equal((await open(first, b)).projectId, other.projectId);
    assert.equal((await open(second, a)).artboardCount, 1);
    assert.equal((await open(second, { threadId: 'A' })).projectId, aId);
    assert.equal(session(await second('open_design_canvas', { projectId: aId }, { threadId: 'A' })), editor);
    await data(first('app_poll', { projectId: aId, view: { pageName: 'First selection' } }));
    await data(second('app_poll', { projectId: other.projectId, view: { pageName: 'Second selection' } }));
    assert.equal((await data(second('get_canvas_feedback', {}, a))).personIsViewing.page, 'First selection');
    assert.equal((await data(first('app_poll', { projectId: aId }))).activity.projectId, aId);
    assert.equal((await data(second('app_get_board', {}))).project, null);
    assert.equal((await data(first('app_poll', {}))).activity, null);
    // Both a thumbnail and a deliberate project switch start with a read.
    // Only the dedicated action can change the conversation's implicit target.
    const link = { projectId: other.projectId, expectedProjectId: aId };
    const unlinked = { threadId: 'new-chat' };
    assert.equal((await data(first('app_get_board', { projectId: aId }, unlinked))).chatProjectId, null);
    assert.equal((await data(first('app_link_project', { projectId: aId, expectedProjectId: null }, unlinked))).linked, true);
    assert.equal((await data(second('get_canvas_feedback', {}, unlinked))).projectId, aId);
    assert.equal((await data(first('app_get_board', { projectId: other.projectId }, a))).chatProjectId, aId);
    assert.equal((await data(first('app_poll', { projectId: other.projectId, view: {} }, a))).chatProjectId, aId);
    assert.equal((await data(second('get_canvas_feedback', {}, a))).projectId, aId);
    assert.ok((await first('app_link_project', link)).isError);
    assert.ok((await first('app_link_project', { ...link, projectId: 'missing' }, a)).isError);
    assert.equal((await data(first('app_link_project', link, a))).chatProjectId, other.projectId);
    assert.equal((await data(second('get_canvas_feedback', {}, a))).projectId, other.projectId);
    assert.equal(session(await second('open_design_canvas', {}, a)), editor, 'Switching projects should reuse this chat’s editor');
    assert.equal((await data(second('get_canvas_feedback', { projectId: aId }, a))).projectId, aId);
    const back = { projectId: aId, expectedProjectId: other.projectId };
    assert.equal((await data(second('app_link_project', back, a))).chatProjectId, aId);
    assert.equal((await data(first('app_link_project', { ...link, expectedProjectId: other.projectId }, a))).linked, false);
    assert.equal((await data(second('get_canvas_feedback', {}, a))).projectId, aId);
    assert.equal((await data(first('get_canvas_feedback', {}, b))).projectId, other.projectId);
    assert.equal((await data(first('app_poll', { projectId: other.projectId }))).chatProjectId, undefined);
    console.log('PASS preview and polling do not relink a chat, explicit linking is scoped, anonymous and stale requests cannot replace a target');
    // Deliberately re-opening a saved project remains possible in any connection.
    const sameProject = await second('open_design_canvas', { projectId: aId }, b);
    assert.notEqual(session(sameProject), editor, 'Independent chats keep independent editor tabs');
    assert.equal((await open(first, b)).projectId, aId);

    const anon = await first('open_design_canvas', {});
    const anonymousA = await data(anon);
    assert.equal(session(await first('open_design_canvas', { projectId: anonymousA.projectId })), session(anon));
    assert.equal(anonymousA.chatLinked, false);
    await data(first('create_artboards', create));
    const another = await first('open_design_canvas', {});
    assert.notEqual(session(another), session(anon));
    const anonymousB = await data(another);
    assert.notEqual(anonymousA.projectId, anonymousB.projectId);
    assert.equal(anonymousB.artboardCount, 0);
    assert.equal((await first('create_artboards', create)).isError, true);
    assert.equal((await data(first('create_artboards', { ...create, projectId: anonymousB.projectId }))).projectId, anonymousB.projectId);
    console.log('PASS Codex editor identity survives edits, reconnection and project switching, with isolated chats and anonymous projects');
    console.log('PASS project isolation across shared and separate MCP sessions, reconnection, explicit reopening and anonymous hosts');

    // An ordinary document must survive opening, joining and editing without a theme or extra boards.
    const { projectId } = await open(first, { threadId: 'preserve-source' });
    const html = '<!doctype html><html><head><style>body{color:var(--accent,#9def11);background:linear-gradient(20deg,navy,black)}h1{font:italic 25px Georgia}</style></head><body data-surface="custom"><h1>Original</h1></body></html>';
    const request = { html, title: 'Original', width: 717, height: 333 };
    const { created } = await data(first('create_artboards', { projectId, artboards: [request] }));
    assert.equal(created.length, 1);
    const ref = { projectId, artboardId: created[0].id };
    const read = async (client, id = ref) => data(client('read_artboard', id));
    const initial = await read(first);
    assert.equal(initial.html, html);
    assert.deepEqual([initial.width, initial.height, initial.tweakControls, initial.tweaks], [717, 333, [], {}]);
    assert.equal((await data(second('open_design_canvas', { projectId }, b))).artboardCount, 1);
    assert.deepEqual(await read(second), initial);
    const edited = html.replace('Original', 'Revised');
    await data(second('update_artboard', { ...ref, html: edited, baseVersion: initial.htmlVersion, summary: 'Change text' }));
    assert.equal((await read(first)).html, edited);

    const remote = html.replace('</style>', 'h1{background:url(https://example.invalid/art.jpg)}</style>')
      .replace('</body>', '<img src="https://example.invalid/cover.png"></body>');
    const assets = await data(first('create_artboards', { projectId, artboards: [{ title: 'Assets', html: remote }] }));
    assert.ok(assets.warnings.some(w => w.includes('<img>')) && assets.warnings.some(w => w.includes('CSS')));
    assert.doesNotMatch(assets.warnings.join(' '), /placeholder|drop the library|replace with/i);
    assert.equal((await read(second, { projectId, artboardId: assets.created[0].id })).html, remote);

    // A complete document replacing the untouched manual demo must not inherit its CSS variables.
    const { project } = await data(first('app_create_project', {}));
    const starter = { projectId: project.id, artboardId: project.artboards[0].id };
    const base = await read(first, starter);
    assert.ok(base.tweakControls.length);
    await data(first('update_artboard', { ...starter, html, baseVersion: base.htmlVersion, summary: 'Replace sample' }));
    const replaced = await read(second, starter);
    assert.equal(replaced.html, html);
    assert.deepEqual([replaced.tweakControls, replaced.tweaks], [[], {}]);
    console.log('PASS source, size and styles preserved on first use, second client, text edit and sample replacement');
  } finally {
    await Promise.all(clients.map(client => client.close()));
  }
}
