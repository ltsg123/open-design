import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

// Test the release directory on disk using the MCP configuration Codex will read.
const root = fileURLToPath(new URL('../', import.meta.url));
const market = path.join(path.resolve(root, process.env.DESIGN_CANVAS_RELEASE_DIR || 'dist-release'), 'marketplace');
const catalog = JSON.parse(await fs.readFile(path.join(market, '.agents/plugins/marketplace.json')));
assert.equal(catalog.name, 'design-canvas');
assert.equal(catalog.interface.displayName, 'Open Design');
const plugin = path.join(market, catalog.plugins[0].source.path);
const manifest = JSON.parse(await fs.readFile(path.join(plugin, '.codex-plugin/plugin.json')));
assert.equal(catalog.plugins[0].name, manifest.name);
assert.equal(manifest.interface.displayName, 'Open Design');
const skill = await fs.readFile(path.join(plugin, manifest.skills, 'design-canvas/SKILL.md'), 'utf8');
assert.match(skill, /open_design_canvas/);
const description = skill.match(/^description: (.+)$/m)?.[1] || '';
assert.match(description, /visual drafts.*设计一个首页/);
assert.match(description, /follow-up edits.*把按钮改成蓝色/);
assert.match(description, /Skip .*architecture.*databases.*APIs.*code.*advice/);
assert.match(skill, /get_canvas_feedback/);
assert.match(skill, /read_artboard[\s\S]+update_artboard/);
assert.match(skill, /chatLinked: true/);
assert.doesNotMatch(skill, /any web page|warm editorial|genuinely different|avoid AI tropes|#[a-f0-9]{6}\b/i);
assert.equal(manifest.version, JSON.parse(await fs.readFile(path.join(root, 'package.json'))).version);
const { mcpServers } = JSON.parse(await fs.readFile(path.join(plugin, manifest.mcpServers)));
const config = mcpServers.design_canvas;
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-marketplace-'));
const client = new Client({ name: 'Codex', version: '1' });
const desktop = new Client({ name: 'Codex', version: '1' }, {
  capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } },
});
try {
  const windows = process.platform === 'win32';
  const command = windows ? process.env.ComSpec : config.command;
  const args = windows ? ['/d', '/c', config.command.replaceAll('/', '\\') + '.cmd'] : [];
  const launch = { command, args, cwd: path.resolve(plugin, config.cwd), env: {
    ...process.env, ...config.env, HOME: temp, USERPROFILE: temp, DESIGN_CANVAS_DATA_DIR: temp,
    DESIGN_CANVAS_DISABLE_UPDATE_CHECK: '1', CODEX_MCP_NODE_PATH: process.execPath, PATH: windows ? process.env.SystemRoot + '\\System32' : '/bin:/usr/bin',
  } };
  await client.connect(new StdioClientTransport(launch));
  assert.equal(client.getInstructions(), undefined, 'Marketplace installation must not inject global instructions');
  assert.equal(client.getServerVersion().version, manifest.version);
  const tools = (await client.listTools()).tools;
  assert.ok(tools.some(tool => tool.name === 'open_design_canvas'));
  const resource = (await client.listResources()).resources[0];
  const { contents } = await client.readResource({ uri: resource.uri });
  assert.ok(contents[0].text.includes('<html'));
  // A standalone MCP client in a desktop chat cannot present the editor.
  const standalone = await client.callTool({ name: 'open_design_canvas', arguments: {} });
  assert.equal(typeof standalone.structuredContent?.browserUrl, 'undefined', 'desktop probes must not fall back to a browser URL');
  assert.match(standalone.content[0].text, /Codex/);
  await desktop.connect(new StdioClientTransport(launch));
  const embedded = await desktop.callTool({ name: 'open_design_canvas', arguments: { projectId: standalone.structuredContent.projectId } });
  assert.equal(embedded.isError, undefined);
  assert.equal(embedded._meta?.preferSidePanel, true);
  assert.equal(embedded.structuredContent.projectId, standalone.structuredContent.projectId);
  assert.equal(typeof embedded.structuredContent.browserUrl, 'undefined');
  assert.doesNotMatch(embedded.content[0].text, /localhost|127\.0\.0\.1/);
  // A terminal user can still ask for the browser explicitly.
  const browser = await client.callTool({ name: 'open_design_canvas', arguments: {
    projectId: standalone.structuredContent.projectId, openInBrowser: true,
  } });
  assert.equal(new URL(browser.structuredContent.browserUrl).hostname, '127.0.0.1');
  const update = await client.callTool({ name: 'app_check_update', arguments: {} });
  assert.equal(update.structuredContent.managedByCodex, true);
  console.log('PASS packaged marketplace manifest, Codex runtime launcher, canvas UI and Codex-managed updates');
} finally {
  await Promise.all([client.close(), desktop.close()]);
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5 });
}
