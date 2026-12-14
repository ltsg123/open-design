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
    const { projectId: aId } = await open(first, a);
    const create = { artboards: [{ title: 'First chat', fileName: 'first.html', html: '<main>First chat</main>' }] };
    await data(first('create_artboards', create, a));
    const other = await open(second, b);
    assert.notEqual(other.projectId, aId);
    assert.equal(other.artboardCount, 0);
    assert.equal((await open(first, b)).projectId, other.projectId);
    assert.equal((await open(second, a)).artboardCount, 1);
    assert.equal((await open(second, { threadId: 'A' })).projectId, aId);
    await data(first('app_poll', { projectId: aId, view: { pageName: 'First selection' } }));
    await data(second('app_poll', { projectId: other.projectId, view: { pageName: 'Second selection' } }));
    assert.equal((await data(second('get_canvas_feedback', {}, a))).personIsViewing.page, 'First selection');
    assert.equal((await data(first('app_poll', { projectId: aId }))).activity.projectId, aId);
    assert.equal((await data(second('app_get_board', {}))).project, null);
    assert.equal((await data(first('app_poll', {}))).activity, null);
    // Deliberately re-opening a saved project remains possible in any connection.
    await data(second('open_design_canvas', { projectId: aId }, b));
    assert.equal((await open(first, b)).projectId, aId);
    const anonymousA = await open(first);
    await data(first('create_artboards', create));
    const anonymousB = await open(first);
    assert.notEqual(anonymousA.projectId, anonymousB.projectId);
    assert.equal(anonymousB.artboardCount, 0);
    assert.equal((await first('create_artboards', create)).isError, true);
    assert.equal((await data(first('create_artboards', { ...create, projectId: anonymousB.projectId }))).projectId, anonymousB.projectId);
    console.log('PASS project isolation across shared and separate MCP sessions, reconnection, explicit reopening and anonymous hosts');
  } finally {
    await Promise.all(clients.map(client => client.close()));
  }
}
