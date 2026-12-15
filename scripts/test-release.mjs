// Test the bytes offered for download, from user directories outside the source tree.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, createPublicKey, verify } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { unzipSync } from 'fflate';
import { parse } from 'smol-toml';

const exec = promisify(execFile);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const out = path.resolve(root, process.env.DESIGN_CANVAS_RELEASE_DIR || 'dist-release');
const sums = (await fs.readFile(path.join(out, 'SHA256SUMS'), 'utf8')).trim().split(/\r?\n/);
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'Open Design release '));
const original = '# Keep my settings\r\n[features]\r\nexample = false\r\n';
const homeFor = name => path.join(temp, 'user ' + name);

function envFor(home) {
  return {
    ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, 'Codex settings'),
    NODE_PATH: '', DESIGN_CANVAS_APP_HTML: '', DESIGN_CANVAS_DATA_DIR: path.join(home, 'canvas data'),
    DESIGN_CANVAS_EXPORT_DIR: path.join(home, 'exports'), DESIGN_CANVAS_PORT: String(48000 + Math.floor(Math.random() * 8000)),
  };
}

async function extractZip() {
  const file = 'open-design.zip';
  const bytes = await fs.readFile(path.join(out, file));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  assert.ok(sums.includes(sha256 + '  ' + file));
  const destination = path.join(temp, 'Extracted ZIP');
  const files = unzipSync(bytes);
  const publicKey = files['update-public.pem'];
  assert.deepEqual(Object.keys(files).sort(), [
    'INSTALL.txt', 'LICENSE', 'THIRD-PARTY-NOTICES.txt', 'install-codex.mjs', 'launcher.mjs',
    'plugin/assets/mcp-app.html', 'plugin/bin/design-canvas-mcp.mjs', 'version.txt', '安装说明.txt',
    ...(publicKey ? ['update-public.pem'] : []),
  ].sort());
  assert.match(Buffer.from(files['INSTALL.txt']).toString(), /node install-codex\.mjs/);
  assert.equal(Buffer.from(files['version.txt']).toString().trim(), version);
  if (publicKey) {
    const manifest = await fs.readFile(path.join(out, 'update.json'));
    assert.ok(sums.includes(createHash('sha256').update(manifest).digest('hex') + '  update.json'));
    const { signature, ...metadata } = JSON.parse(manifest);
    assert.deepEqual(metadata, { version, sha256, size: bytes.length });
    const key = createPublicKey(Buffer.from(publicKey));
    assert.equal(key.asymmetricKeyType, 'ed25519');
    const payload = ['design-canvas-update-v1', version, sha256, String(bytes.length), ''].join('\n');
    assert.equal(verify(null, Buffer.from(payload), key, Buffer.from(signature, 'base64')), true);
    console.log('PASS release signature covers the ZIP version, digest and size');
  } else {
    await assert.rejects(fs.access(path.join(out, 'update.json')), { code: 'ENOENT' });
  }
  for (const [name, data] of Object.entries(files)) {
    const diskPath = path.join(destination, name);
    await fs.mkdir(path.dirname(diskPath), { recursive: true });
    await fs.writeFile(diskPath, data);
  }
  return destination;
}

async function smoke(command, args, env, native = true) {
  const client = new Client({ name: 'Codex', version: '1.0.0' }, {
    capabilities: native ? { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } } : {},
  });
  const transport = new StdioClientTransport({ command, args, env, cwd: temp, stderr: 'inherit' });
  try {
    await client.connect(transport);
    assert.equal(client.getInstructions(), undefined, 'ZIP installation must not inject global instructions');
    assert.equal(client.getServerVersion().version, version);
    const tool = (await client.listTools()).tools.find(tool => tool.name === 'open_design_canvas');
    const uri = tool._meta.ui.resourceUri;
    const { contents } = await client.readResource({ uri });
    assert.ok(contents[0].text.includes('<html'));
    assert.equal((await client.callTool({ name: 'app_get_board', arguments: {} })).structuredContent.project, null);
    const opened = await client.callTool({ name: 'open_design_canvas', arguments: {} });
    assert.ok(!opened.isError && opened.structuredContent.projectId);
    assert.doesNotMatch(JSON.stringify(opened.content), /127\.0\.0\.1/);
    if (native) assert.equal(opened.structuredContent.browserUrl, undefined);
    const url = new URL(native ? opened._meta.browserUrl : opened.structuredContent.browserUrl);
    assert.equal(url.hostname, '127.0.0.1');
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200);
    assert.ok((await response.text()).includes('<html'));
  } finally {
    await client.close();
  }
}

try {
  const codex = await extractZip();
  const installer = path.join(codex, 'install-codex.mjs');
  const env = envFor(homeFor('Codex'));
  await fs.mkdir(env.CODEX_HOME, { recursive: true });
  const config = path.join(env.CODEX_HOME, 'config.toml');
  const install = () => exec(process.execPath, [installer], { cwd: temp, env });
  const legacyBlock = [
    '# BEGIN Design Canvas installer', '[mcp_servers.design_canvas]', 'command = "node"',
    'args = ["/legacy/plugin/bin/design-canvas-mcp.mjs"]', '# END Design Canvas installer', '',
  ].join('\r\n');
  await fs.writeFile(config, original + '\r\n' + legacyBlock);
  const savedDraft = path.join(env.HOME, '.design-canvas', 'boards', 'existing-project', 'board.json');
  await fs.mkdir(path.dirname(savedDraft), { recursive: true });
  await fs.writeFile(savedDraft, '{"title":"已有设计稿"}');
  await install();
  assert.equal(await fs.readFile(savedDraft, 'utf8'), '{"title":"已有设计稿"}');
  const installed = await fs.readFile(config, 'utf8');
  assert.ok(installed.startsWith(original));
  assert.ok(!installed.includes('/legacy/plugin'));
  assert.ok(installed.includes('# BEGIN Open Design installer\r\n'));
  assert.ok(installed.includes('# END Open Design installer'));
  assert.equal(installed.match(/\[mcp_servers\.design_canvas\]/g)?.length, 1);
  const settings = parse(installed).mcp_servers.design_canvas;
  assert.equal(path.basename(settings.args[0]), 'launcher.mjs');
  await install();
  assert.equal(await fs.readFile(config, 'utf8'), installed);
  const conflict = original + '\r\n[mcp_servers.design_canvas]\r\ncommand = "custom"\r\n';
  await fs.writeFile(config, conflict);
  await assert.rejects(install, /design_canvas/);
  assert.equal(await fs.readFile(config, 'utf8'), conflict);
  await fs.writeFile(config, installed);

  await fs.rm(codex, { recursive: true, force: true });
  await smoke(settings.command, settings.args, env);
  await smoke(settings.command, settings.args, envFor(homeFor('CLI')), false);
  console.log('PASS CLI browser fallback and native-host URL privacy');
  console.log('PASS Codex migration preserves drafts and settings, repeat install and launch after removing ZIP');
} finally {
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5 });
}
