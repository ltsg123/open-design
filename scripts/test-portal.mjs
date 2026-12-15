import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const tmp = await mkdtemp(join(tmpdir(), 'design-canvas-portal-'));
let child;
try {
  await cp(join(root, 'deploy/portal'), tmp, { recursive: true });
  await cp(join(root, 'plugin/assets/logo.svg'), join(tmp, 'logo.svg'));
  await mkdir(join(tmp, 'releases/1.2.0'), { recursive: true });
  await writeFile(join(tmp, 'releases/CURRENT'), '1.2.0\n');
  await writeFile(join(tmp, 'releases/1.2.0/design-canvas-1.2.0.zip'), 'archive');
  const installerFiles = ['design-canvas-1.2.0-macos-arm64.pkg', 'design-canvas-1.2.0-macos-x64.pkg', 'design-canvas-1.2.0-windows-x64.exe'];
  for (const name of installerFiles) {
    await writeFile(join(tmp, 'releases/1.2.0', name), 'release material');
  }
  const snapshot = join(tmp, 'market-input');
  const gitRepo = join(tmp, 'marketplace.git');
  const manifestPath = join(snapshot, 'plugins/design-canvas/.codex-plugin/plugin.json');
  const snapshotFiles = ['.agents/plugins/marketplace.json', ...['.codex-plugin/plugin.json', '.mcp.json', 'skills/design-canvas/SKILL.md', 'bin/design-canvas-server',
    'bin/design-canvas-server.cmd', 'bin/design-canvas-mcp.mjs', 'assets/mcp-app.html', 'assets/logo.svg', 'LICENSE',
    'THIRD-PARTY-NOTICES.txt'].map(file => 'plugins/design-canvas/' + file)];
  for (const file of snapshotFiles) {
    await mkdir(join(snapshot, file, '..'), { recursive: true });
    await writeFile(join(snapshot, file), 'fixture');
  }
  await writeFile(join(snapshot, 'private-file'), 'must not ship');
  async function publish(version) {
    await writeFile(manifestPath, JSON.stringify({ name: 'design-canvas', version }));
    await exec('bash', [join(tmp, 'publish-marketplace.sh'), snapshot, gitRepo]);
    await writeFile(join(tmp, 'MARKETPLACE_VERSION'), version);
  }
  await publish('1.3.1');
  async function start(token = '', feedback = '1') {
    if (child) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
    child = spawn(process.execPath, ['portal.mjs'], { cwd: tmp, stdio: ['ignore', 'pipe', 'inherit'], env: {
      ...process.env, PORT: '0', RELEASE_DIR: join(tmp, 'releases'), REPORT_DIR: join(tmp, 'private'), SHARE_DIR: join(tmp, 'shares'), PUBLIC_ORIGIN: 'https://portal.example',
      DESIGN_CANVAS_SHARE_TOKEN: token, DESIGN_CANVAS_FEEDBACK_ENABLED: feedback,
    }});
    const lines = createInterface({ input: child.stdout });
    const [line] = await Promise.race([once(lines, 'line'), once(child, 'exit').then(() => { throw new Error('Portal exited before startup'); })]);
    return 'http://127.0.0.1:' + line.split(' ').at(-1) + '/design-canvas/';
  }
  const token = 'test-fixture-only'.repeat(2);
  const base = await start(token);
  const landing = await (await fetch(base)).text();
  assert.match(landing, /<h1>Open Design<\/h1>/);
  assert.ok(landing.includes('https://github.com/ltsg123/open-design/blob/main/docs/cli.md#update'));
  const prompt = landing.match(/<textarea[^>]+id="install-prompt"[^>]*>([^<]+)<\/textarea>/)[1];
  assert.equal(prompt.split('\n').length, 4);
  const previousNames = /\b(?:design[ _-]+canvas|canvas[ _-]+design)\b/i;
  assert.doesNotMatch(landing.replace(/<[^>]+>/g, ''), previousNames);
  const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const notes = (await readdir(join(root, 'docs/releases'))).filter(name => /^v\d+\.\d+\.\d+\.md$/.test(name));
  assert.ok(notes.includes(`v${version}.md`), 'Missing release notes for ' + version);
  for (const file of ['README.md', 'README.en.md', 'README.zh-CN.md', ...notes.map(name => 'docs/releases/' + name)]) {
    const guide = await readFile(join(root, file), 'utf8');
    assert.ok(guide.includes('Open Design') && guide.includes('docs/cli.md'), file);
    assert.doesNotMatch(guide, previousNames, file);
  }
  const cli = await readFile(join(root, 'docs/cli.md'), 'utf8');
  assert.ok(cli.includes('codex plugin marketplace upgrade design-canvas'));
  assert.ok(cli.includes('codex plugin add design-canvas@design-canvas'));
  assert.match(landing, /node install-codex\.mjs/);
  const links = [...landing.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
  const zip = 'https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip';
  assert.equal(links.filter(link => link === zip).length, 2);
  for (const link of links.filter(link => /releases?\/|download|\.(zip|exe|pkg|mcpb)/i.test(link))) {
    assert.ok(link === zip || link === 'https://github.com/ltsg123/open-design/releases/latest', link);
  }
  assert.doesNotMatch(landing, /Claude Desktop|Claude Code|\.mcpb/i);
  const shareHtml = '<!doctype html><html><body><h1>Share fixture</h1></body></html>';
  const upload = (origin, credential) => fetch(origin + 'share', {
    method: 'POST', headers: credential ? { Authorization: 'Bearer ' + credential } : {},
    body: new URLSearchParams({ title: 'Share fixture', html: shareHtml }),
  });
  assert.equal((await upload(base)).status, 401);
  assert.equal((await upload(base, token.toUpperCase())).status, 401);
  assert.deepEqual(await readdir(join(tmp, 'shares')), []);
  const sharePost = await upload(base, token);
  assert.equal(sharePost.status, 201);
  assert.equal(sharePost.headers.get('access-control-allow-origin'), null);
  const shareResult = await sharePost.json();
  assert.equal(shareResult.ok, true);
  assert.match(shareResult.id, /^[a-f0-9-]{36}$/);
  assert.equal(shareResult.url, 'https://portal.example/design-canvas/share/' + shareResult.id);
  assert.equal(shareResult.sizeBytes, Buffer.byteLength(shareHtml));
  const shared = await fetch(base + 'share/' + shareResult.id);
  assert.equal(shared.status, 200);
  assert.equal(await shared.text(), shareHtml);
  assert.match(shared.headers.get('cache-control'), /no-store/);
  assert.match(shared.headers.get('content-security-policy'), /unsafe-inline/);
  assert.match(shared.headers.get('content-security-policy'), /^sandbox allow-scripts;/);
  assert.equal(shared.headers.get('x-robots-tag'), 'noindex');
  assert.equal((await fetch(base + 'share', { method: 'OPTIONS' })).status, 405);
  const concurrent = await Promise.all(Array.from({length: 21}, () => upload(base, token)));
  assert.equal(concurrent.filter(r => r.status === 201).length, 19);
  assert.equal(concurrent.filter(r => r.status === 429).length, 2);
  const oldRelease = base + 'releases/1.2.0/';
  assert.match(landing, /复制给 Codex 安装/);
  assert.ok(landing.includes('codex plugin marketplace add ltsg123/open-design --ref marketplace'));
  assert.ok(landing.includes('https://github.com/ltsg123/open-design/releases/latest'));
  assert.ok(landing.includes('https://github.com/ltsg123/open-design/blob/main/docs/cli.md#install'));
  const url = base + 'marketplace.git';
  const clone = join(tmp, 'clone');
  await exec('git', ['clone', '--quiet', '--depth=1', url, clone]);
  assert.equal((await exec('git', ['-C', clone, 'rev-parse', '--is-shallow-repository'])).stdout.trim(), 'true');
  assert.equal(JSON.parse(await readFile(join(clone, 'plugins/design-canvas/.codex-plugin/plugin.json'))).version, '1.3.1');
  assert.deepEqual((await exec('git', ['-C', clone, 'ls-files'])).stdout.trim().split('\n').sort(), snapshotFiles.sort());
  await publish('1.3.2');
  await publish('1.3.2');
  await exec('git', ['-C', clone, 'pull', '--ff-only']);
  assert.equal(JSON.parse(await readFile(join(clone, 'plugins/design-canvas/.codex-plugin/plugin.json'))).version, '1.3.2');
  await assert.rejects(publish('1.3.1'), /downgrade/);
  await assert.rejects(exec('git', ['-C', clone, 'push', 'origin', 'HEAD:refs/heads/unwanted']));
  for (const route of ['/HEAD', '/config', '/objects/info/packs', '/info/refs?service=git-receive-pack']) {
    assert.equal((await fetch(url + route)).status, 404);
  }
  assert.match(landing, /script src="\/design-canvas\/copy-install.js"/);
  const copy = await fetch(base + 'copy-install.js');
  assert.match(copy.headers.get('content-type'), /javascript/);
  assert.match(await copy.text(), /clipboard\.writeText/);
  for (const name of installerFiles) {
    assert.ok(!landing.includes(name));
    assert.equal((await fetch(oldRelease + name)).status, 404);
  }
  assert.doesNotMatch(landing, /Install-Codex\.(cmd|command)/i);
  for (const method of ['GET', 'HEAD']) {
    const archive = await fetch(oldRelease + 'design-canvas-1.2.0.zip', { method, redirect: 'manual' });
    assert.equal(archive.status, 302);
    assert.equal(archive.headers.get('location'), zip);
    assert.equal(archive.headers.get('cache-control'), 'no-store');
    assert.equal(await archive.text(), '');
    for (const name of ['design-canvas-1.3.0.zip', 'design-canvas-1.2.0.mcpb', 'SHA256SUMS', 'update.json', ...installerFiles]) {
      assert.equal((await fetch(oldRelease + name, { method, redirect: 'manual' })).status, 404);
    }
  }
  const manifest = await fetch(base + 'latest.json');
  assert.match(manifest.headers.get('content-type'), /application\/json/);
  assert.equal(manifest.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await manifest.json(), { version: '1.2.0' });
  assert.deepEqual(await (await fetch(base + 'marketplace-version.json')).json(), { version: '1.3.2' });
  const form = await fetch(base + 'feedback?v=1.1.0');
  // A no-referrer policy makes Chromium send Origin: null on HTML form posts.
  assert.equal(form.headers.get('referrer-policy'), 'same-origin');
  const oldForm = await form.text();
  assert.match(oldForm, /name="version" value="1.1.0"/);
  assert.match(oldForm, /新版 1\.3\.2 已发布/);
  for (const query of ['', '?v=1.3.2', '?v=1.10.0', '?v=invalid']) {
    assert.doesNotMatch(await (await fetch(base + 'feedback' + query)).text(), /查看更新/);
  }
  await writeFile(join(tmp, 'releases/CURRENT'), '1.10.0\n');
  assert.deepEqual(await (await fetch(base + 'latest.json')).json(), { version: '1.10.0' });
  assert.match(await (await fetch(base)).text(), /v1\.3\.2/);
  assert.match(await (await fetch(base + 'feedback?v=1.2.0')).text(), /新版 1\.3\.2 已发布/);
  const data = { version: '1.1.0', category: '使用问题', title: '窗口大小', description: '拖动窗口后观察到的现象。' };
  const post = (fields, origin='https://portal.example') => fetch(base + 'feedback', { method: 'POST', redirect: 'manual', headers: { Origin: origin }, body: new URLSearchParams(fields) });
  assert.equal((await post(data, 'https://external.example')).status, 403);
  assert.equal((await fetch(base + 'feedback', {method:'POST', body:new URLSearchParams(data)})).status, 403);
  assert.equal((await post({ ...data, title: '' })).status, 400);
  assert.equal((await post({ ...data, description: 'a'.repeat(70000) })).status, 413);
  const result = await post(data);
  assert.equal(result.status, 303);
  const receipt = result.headers.get('location');
  const id = receipt.split('/').at(-1);
  const received = await (await fetch(new URL(receipt, base))).text();
  assert.match(received, /反馈已收到/); assert.ok(received.includes(id));
  assert.equal(received.includes(data.description), false);
  const [file] = await readdir(join(tmp, 'private'));
  assert.equal(file, id + '.json');
  const { createdAt, ...stored } = JSON.parse(await readFile(join(tmp, 'private', file), 'utf8'));
  assert.ok(Date.parse(createdAt)); assert.deepEqual(stored, { id, ...data });
  assert.equal((await fetch(base + 'reports/' + file)).status, 404);
  assert.equal((await fetch(base + 'releases/1.2.0/' + file)).status, 404);
  // Two invalid same-origin submissions and one receipt used three slots.
  // Simultaneous submissions must share the remaining hourly quota.
  const batch = await Promise.all(Array.from({ length: 18 }, () => post(data)));
  const receipts = batch.filter(r => r.status === 303);
  const limited = batch.filter(r => r.status === 429);
  assert.equal(receipts.length, 17);
  assert.equal(limited.length, 1);
  assert.ok(Number(limited[0].headers.get('retry-after')) > 0);
  const files = receipts.map(r => r.headers.get('location').split('/').at(-1) + '.json');
  assert.deepEqual((await readdir(join(tmp, 'private'))).sort(), [file, ...files].sort());
  assert.equal((await post(data)).status, 429);
  const readOnly = await start('', '0');
  assert.equal((await upload(readOnly, token)).status, 403);
  assert.equal(await (await fetch(readOnly + 'share/' + shareResult.id)).text(), shareHtml);
  assert.equal((await fetch(readOnly + 'feedback')).status, 403);
  assert.equal((await fetch(readOnly + 'feedback', {method:'POST', headers:{Origin:'https://portal.example'}, body:new URLSearchParams(data)})).status, 403);
  console.log('Portal download, feedback storage, receipt, privacy and limits passed');
} finally {
  if (child && child.exitCode === null && child.signalCode === null) { const done = once(child, 'exit'); child.kill(); await done; }
  await rm(tmp, { recursive: true, force: true });
}
