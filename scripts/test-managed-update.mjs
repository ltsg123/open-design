// Install and update two real MCP builds, isolated from the user's config, boards, and release portal.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import { chromeExecutable, openChromePage } from './fixtures/chrome-page.mjs';
import { installVersion, runtimeFiles } from './release/launcher.mjs';

const exec = promisify(execFile);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'open design update '));
const base = path.join(temp, '.design-canvas', 'plugin');
const configDir = path.join(temp, '.codex');
const config = path.join(configDir, 'config.toml');
const env = { ...process.env, HOME: temp, USERPROFILE: temp, CODEX_HOME: configDir, DESIGN_CANVAS_DATA_DIR: path.join(temp, 'drawings') };
const packageFile = path.join(root, 'package.json');
const metadata = JSON.parse(await fs.readFile(packageFile, 'utf8'));
const current = metadata.version;
const next = current.replace(/\d+$/, digits => String(Number(digits) + 1));
const unpacked = path.join(temp, 'package');
const fixture = path.join(temp, 'release-origin.mjs');
const clients = [];
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const app = await fs.readFile(path.join(root, 'dist-mcp-app/mcp-app.html'));
const pem = publicKey.export({ type: 'spki', format: 'pem' });
let page;

async function serverBuild(version) {
  const result = await build({ absWorkingDir: root, entryPoints: ['server/mcpServer.ts'], write: false, bundle: true,
    platform: 'node', format: 'esm', target: 'node20', banner: { js: "import { createRequire as __dcFixtureRequire } from 'node:module'; const require = __dcFixtureRequire(import.meta.url);" },
    plugins: [{ name: 'fixture-version', setup(plugin) {
      plugin.onLoad({ filter: /package\.json$/ }, args => {
        if (args.path === packageFile) {
          return { loader: 'json', contents: JSON.stringify({ ...metadata, version }) };
        }
      });
    } }],
  });
  return result.outputFiles[0].contents;
}

async function connect(expected, entry = path.join(base, 'launcher.mjs')) {
  const client = new Client({ name: 'Codex', version: '1' }, {
    capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } },
  });
  clients.push(client);
  const transport = new StdioClientTransport({ command: process.execPath, args: ['--import', pathToFileURL(fixture).href, entry], env, cwd: temp, stderr: 'inherit' });
  await client.connect(transport);
  assert.equal(client.getServerVersion().version, expected);
  return client;
}

function tool(client, name, args = {}) {
  return client.callTool({ name, arguments: args });
}

async function release(bytes, key = privateKey, corruptPayload = false) {
  const zip = Buffer.from(zipSync({ ['plugin/' + runtimeFiles[0]]: bytes, ['plugin/' + runtimeFiles[1]]: app }));
  const sha256 = createHash('sha256').update(zip).digest('hex');
  const signature = sign(null, Buffer.from(['design-canvas-update-v1', next, sha256, zip.length, ''].join('\n')), key).toString('base64');
  await fs.writeFile(path.join(temp, 'update.json'), JSON.stringify({ version: next, sha256, size: zip.length, signature }));
  if (corruptPayload) {
    zip[0] ^= 1;
  }
  await fs.writeFile(path.join(temp, 'update.zip'), zip);
}

try {
  await fs.mkdir(configDir);
  const legacy = path.join(base, '1234567890abcdef', runtimeFiles[0]);
  await fs.mkdir(path.dirname(legacy), { recursive: true });
  await fs.writeFile(legacy, '// previous installation');
  const original = '# Existing settings\n[features]\nfoo = true\n';
  await fs.writeFile(config, original + ['# BEGIN Design Canvas installer', '[mcp_servers.design_canvas]', 'command = ' + JSON.stringify(process.execPath),
    'args = [' + JSON.stringify(legacy) + ']', '# END Design Canvas installer', ''].join('\n'));
  const [currentServer, nextServer] = await Promise.all([serverBuild(current), serverBuild(next)]);
  for (const [index, name] of runtimeFiles.entries()) {
    const target = path.join(unpacked, 'plugin', name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, [currentServer, app][index]);
  }
  const installer = path.join(unpacked, 'install-codex.mjs');
  await build({ absWorkingDir: root, entryPoints: ['scripts/release/install-codex.mjs'], outfile: installer, bundle: true, platform: 'node', format: 'esm', target: 'node20' });
  await fs.copyFile(path.join(root, 'scripts/release/launcher.mjs'), path.join(unpacked, 'launcher.mjs'));
  await fs.writeFile(path.join(unpacked, 'version.txt'), current);
  await fs.writeFile(path.join(unpacked, 'update-public.pem'), pem);
  await Promise.all([exec(process.execPath, [installer], { env }), exec(process.execPath, [installer], { env })]);
  const migrated = await fs.readFile(config, 'utf8');
  assert.match(migrated, /^# BEGIN Open Design installer$/m);
  assert.ok(migrated.startsWith(original) && migrated.includes(JSON.stringify(path.join(base, 'launcher.mjs'))));
  assert.equal(await fs.readFile(legacy, 'utf8'), '// previous installation');
  await fs.writeFile(fixture, [
    "import fs from 'node:fs/promises';",
    'globalThis.fetch = async (input, options) => {',
    "  const base = 'https://github.com/ltsg123/open-design/releases/download/v" + next + "/';",
    "  if (options.redirect !== (String(input).startsWith(base) ? 'manual' : 'error')) throw Error('unexpected redirect policy');",
    '  switch (String(input)) {',
    "    case 'https://api.github.com/repos/ltsg123/open-design/releases/latest': return Response.json({tag_name: 'v" + next + "', assets:[{name:'open-design.zip'},{name:'update.json'}]});",
    "    case base + 'update.json': return new Response(await fs.readFile(new URL('./update.json', import.meta.url)));",
    "    case base + 'open-design.zip': return Response.redirect('https://release-assets.githubusercontent.com/fixture', 302);",
    "    case 'https://release-assets.githubusercontent.com/fixture': return new Response(await fs.readFile(new URL('./update.zip', import.meta.url)));",
    "    default: throw Error('Unexpected network request');",
    '  }', '};',
  ].join('\n'));
  const client = await connect(current);
  const status = async () => (await tool(client, 'app_check_update')).structuredContent;
  assert.equal((await status()).canInstall, true);
  assert.equal((await status()).prepared, false);
  const unmanaged = await connect(current, path.join(unpacked, 'plugin', runtimeFiles[0]));
  assert.equal((await tool(unmanaged, 'app_check_update')).structuredContent.canInstall, false);
  const keyfile = path.join(base, 'update-public.pem');
  await fs.unlink(keyfile);
  assert.equal((await tool(client, 'app_check_update')).structuredContent.canInstall, false);
  await fs.writeFile(keyfile, pem);
  const project = (await tool(client, 'app_create_project', { title: '保留原画稿' })).structuredContent.project;
  const update = () => tool(client, 'app_install_update', { version: next });
  await release(nextServer, generateKeyPairSync('ed25519').privateKey);
  assert.match((await update()).content[0].text, /签名校验失败/);
  await release(nextServer, privateKey, true);
  assert.match((await update()).content[0].text, /安装包校验失败/);
  await release(Buffer.from('throw Error("startup error")'));
  assert.match((await update()).content[0].text, /启动失败|updated canvas failed to start/);
  assert.deepEqual(await fs.readdir(path.join(base, 'versions')), [current]);
  await release(nextServer);
  if (chromeExecutable) {
    const opened = await tool(client, 'open_design_canvas', { projectId: project.id });
    page = await openChromePage(chromeExecutable, path.join(temp, 'chrome'));
    await page.send('Page.navigate', { url: opened._meta.browserUrl });
    const button = "Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'Update now')";
    await page.waitFor('Boolean(' + button + ')');
    await page.evaluate(button + '.click()');
    await page.waitFor("Array.from(document.querySelectorAll('button')).some(button => button.disabled && button.textContent.trim() === 'Restart Codex')");
    console.log('PASS browser clicked update and showed restart feedback');
  }
  // Remove the portal payload after preparation. Repeat requests must complete from the verified local version.
  if (!chromeExecutable) {
    assert.equal((await update()).structuredContent.version, next);
  }
  await fs.unlink(path.join(temp, 'update.zip'));
  await fs.unlink(path.join(temp, 'update.json'));
  assert.equal((await status()).prepared, true);
  if (page) {
    await page.evaluate('window.beforeUpdateReload = true');
    await page.send('Page.reload');
    await page.waitFor("!window.beforeUpdateReload && document.readyState === 'complete' && Array.from(document.querySelectorAll('button')).some(button => button.disabled && button.textContent.includes('Restart Codex'))");
  }
  for (const result of await Promise.all([update(), update()])) {
    assert.equal(result.structuredContent.version, next);
  }
  assert.equal((await tool(client, 'app_get_board', { projectId: project.id })).structuredContent.project.title, project.title);
  assert.equal(await fs.readFile(config, 'utf8'), migrated);
  const upgraded = await connect(next);
  const uri = (await upgraded.listResources()).resources[0].uri;
  assert.ok((await upgraded.readResource({ uri })).contents[0].text.includes('<html'));
  assert.equal((await tool(upgraded, 'app_get_board', { projectId: project.id })).structuredContent.project.title, project.title);
  await assert.rejects(installVersion(base, current, [currentServer, app]), /更高版本|newer version/);
  await fs.writeFile(path.join(base, 'versions', next, runtimeFiles[0]), '// broken bytes');
  await connect(current);
  assert.equal((await status()).prepared, false);
  await release(nextServer);
  assert.equal((await update()).structuredContent.version, next);
  await connect(next);
  assert.equal((await status()).prepared, true);
  console.log('PASS legacy migration, signature, payload, failed startup, repeat update, MCP reconnect, existing drawing, fallback and repair');
} finally {
  await page?.close();
  await Promise.all(clients.map(client => client.close()));
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5 });
}
