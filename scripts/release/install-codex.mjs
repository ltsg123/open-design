import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createPublicKey, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parse } from 'smol-toml';
import { installVersion, isVersion, runtimeFiles, terminalText } from './launcher.mjs';

const begin = '# BEGIN Open Design installer';
const end = '# END Open Design installer';
const name = 'design_canvas';

async function readConfig(file) {
  try {
    return await fs.readFile(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return '';
    throw err;
  }
}

function newConfig(original, node, server) {
  const previous = parse(original).mcp_servers?.[name];
  const block = [begin, '[mcp_servers.design_canvas]', 'command = ' + JSON.stringify(node),
    'args = [' + JSON.stringify(server) + ']', end].join('\n');
  // Recognize only complete installer-owned blocks, including the previous marker.
  const managed = /^# BEGIN (Open Design|Design Canvas) installer\r?\n\[mcp_servers\.design_canvas\]\r?\ncommand = [^\r\n]+\r?\nargs = [^\r\n]+\r?\n# END \1 installer(?=\r?$)/m;
  if (previous && !managed.test(original)) {
    throw new Error(terminalText('Your custom Open Design configuration was preserved. Check for a conflicting design_canvas service in Codex MCP settings.', '已有自定义的 Open Design 配置（design_canvas）。请在 Codex 的 MCP 设置中检查同名服务。现有配置已保留。'));
  }
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const section = block.replaceAll('\n', eol);
  const result = managed.test(original) ? original.replace(managed, () => section)
    : original + (original ? eol + eol : '') + section + eol;
  const check = parse(result).mcp_servers?.[name];
  if (check?.command !== node || check?.args?.[0] !== server) throw new Error(terminalText('Cannot register Open Design in the existing configuration.', '无法在现有配置中注册 Open Design。'));
  return result;
}

async function replaceFile(target, contents) {
  const temp = target + '.install-' + randomUUID();
  try {
    await fs.writeFile(temp, contents, { flag: 'wx', mode: 0o600 });
    await fs.rename(temp, target);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

async function install() {
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error(terminalText('Install Node.js 20 or later from https://nodejs.org/', '需要 Node.js 20 或更新版本：https://nodejs.org/'));
  const unpacked = path.dirname(fileURLToPath(import.meta.url));
  const contents = await Promise.all(runtimeFiles.map(file => fs.readFile(path.join(unpacked, 'plugin', file))));
  const version = (await fs.readFile(path.join(unpacked, 'version.txt'), 'utf8')).trim();
  if (!isVersion(version)) {
    throw new Error(terminalText('Invalid installer version.', '安装包版本无效。'));
  }
  const base = path.join(os.homedir(), '.design-canvas', 'plugin');
  const server = path.join(base, 'launcher.mjs');
  const launcher = await fs.readFile(path.join(unpacked, 'launcher.mjs'));
  const key = await fs.readFile(path.join(unpacked, 'update-public.pem'), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') {
      throw error;
    }
    return null;
  });
  if (key !== null && createPublicKey(key).asymmetricKeyType !== 'ed25519') {
    throw new Error(terminalText('Invalid update public key.', '安装包更新公钥无效。'));
  }
  const configDir = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  await fs.mkdir(configDir, {recursive: true});
  const configPath = path.join(configDir, 'config.toml');
  // Keep a user's existing symlink and permissions.
  const file = await fs.realpath(configPath).catch(err => {
    if (err.code === 'ENOENT') return configPath;
    throw err;
  });
  const original = await readConfig(file);
  const next = newConfig(original, process.execPath, server);
  await installVersion(base, version, contents);
  // Only a manually installed package supplies the launcher and trust anchor.
  await replaceFile(server, launcher);
  if (key !== null) {
    await replaceFile(path.join(base, 'update-public.pem'), key);
  }
  if (original !== next) {
    const mode = (await fs.stat(file).catch(() => null))?.mode ?? 0o600;
    const tmp = file + '.design-canvas-' + randomUUID();
    try {
      await fs.writeFile(tmp, next, {flag: 'wx', mode});
      const live = await readConfig(file);
      if (live === original) {
        await fs.rename(tmp, file);
      } else if (live !== next) {
        throw new Error(terminalText('Codex settings changed. Run the installer again.', 'Codex 设置正在更新。请重试安装。'));
      }
    } finally {
      await fs.rm(tmp, {force: true});
    }
  }
  console.log(terminalText('Installation complete. Restart Codex and ask “Open Design, open a canvas” in a new chat.', '安装完成。在 Codex 新对话中输入「打开 Open Design」。'));
}

install().catch(err => { console.error(terminalText('Installation failed. ', '安装失败：') + err.message); process.exitCode = 1; });
