import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { thirdPartyNotices } from './release/third-party-notices.mjs';
import { zipSync } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFile(path.join(root, file));
const { version } = JSON.parse(await read('package.json'));
const output = path.resolve(root, process.env.DESIGN_CANVAS_RELEASE_DIR || 'dist-release');
const keyFile = process.env.DESIGN_CANVAS_UPDATE_PRIVATE_KEY_FILE;
const signingKey = keyFile ? createPrivateKey(await fs.readFile(keyFile)) : null;
if (signingKey && signingKey.asymmetricKeyType !== 'ed25519') throw new Error('Update signing requires an Ed25519 private key.');
await fs.mkdir(output, {recursive:true});
// Use stable timestamps and modes so builds from the same inputs produce identical ZIPs.
const entry = data => [Buffer.from(data), {
  mtime: new Date(2000, 0, 1), os: 3, attrs: 0o100644 * 65536,
}];
const files = ['bin/design-canvas-mcp.mjs', 'assets/mcp-app.html'];
const portable = {};
for (const file of files) {
  portable['plugin/' + file] = entry(await read('plugin/' + file));
}
portable['LICENSE'] = entry(await read('LICENSE'));

portable['THIRD-PARTY-NOTICES.txt'] = entry(await thirdPartyNotices(root));

const installer = await build({entryPoints: [path.join(root, 'scripts/release/install-codex.mjs')], bundle: true,
  platform: 'node', target: 'node20', format: 'esm', write: false});
portable['install-codex.mjs'] = entry(installer.outputFiles[0].contents);
portable['launcher.mjs'] = entry(await read('scripts/release/launcher.mjs'));
portable['version.txt'] = entry(version + '\n');
if (signingKey) {
  portable['update-public.pem'] = entry(createPublicKey(signingKey).export({ type: 'spki', format: 'pem' }));
}
portable['INSTALL.txt'] = entry([
  'Open Design ' + version, '',
  'Install Node.js 20 or later. Open a terminal in this extracted folder and run',
  'node install-codex.mjs', '',
  'Restart Codex, start a new chat and ask “Open the Open Design canvas.”',
  'Select the project name at the top left to change the interface language.',
  'Keep ~/.design-canvas when updating to preserve your projects.',
  'Updates and checksums are available at https://github.com/ltsg123/open-design/releases/latest',
].join('\n'));
portable['安装说明.txt'] = entry([
  'Open Design ' + version, '',
  '下载和更新请访问 https://github.com/ltsg123/open-design/releases/latest',
  '使用本机 Node.js 20 或更新版本，在解压目录运行 node install-codex.mjs。安装完成后重启 Codex。',
  '打开新的 Codex 对话，输入「打开 Open Design」。',
  ...(signingKey ? ['有新版时可以在画布里更新。'] : []),
  '本机数据：~/.design-canvas。迭代和更新时保留此目录。',
].join('\n'));
const name = 'open-design.zip';
const ordered = Object.fromEntries(Object.keys(portable).sort().map(key => [key, portable[key]]));
const bytes = zipSync(ordered, {level: 9});
await fs.writeFile(path.join(output, name), bytes);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const checksum = (hash, filename) => hash + '  ' + filename + '\n';
let sums = checksum(sha256, name);
const manifestFile = path.join(output, 'update.json');
if (signingKey) {
  const size = bytes.length;
  const payload = ['design-canvas-update-v1', version, sha256, String(size), ''].join('\n');
  const signature = sign(null, Buffer.from(payload), signingKey).toString('base64');
  const manifest = JSON.stringify({ version, sha256, size, signature }) + '\n';
  await fs.writeFile(manifestFile, manifest);
  sums += checksum(createHash('sha256').update(manifest).digest('hex'), 'update.json');
} else {
  await fs.rm(manifestFile, { force: true });
}
await fs.writeFile(path.join(output, 'SHA256SUMS'), sums);
console.log(path.relative(root, path.join(output, name)));
