import fs from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The launcher runs outside the editor, so it follows the terminal locale.
export function terminalText(english, chinese) {
  const locale = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale;
  return /^zh(?:[-_.]|$)/i.test(locale) ? chinese : english;
}

export const runtimeFiles = ['bin/design-canvas-mcp.mjs', 'assets/mcp-app.html'];

export function isVersion(value) {
  return typeof value === 'string' && value.length <= 32 && /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(value)
    && value.split('.').map(Number).every(Number.isSafeInteger);
}

export function compareVersions(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

export async function installedVersions(base) {
  const entries = await fs.readdir(path.join(base, 'versions'), { withFileTypes: true }).catch(error => {
    if (error.code !== 'ENOENT') {
      throw error;
    }
    return [];
  });
  return entries.filter(entry => entry.isDirectory() && isVersion(entry.name)).map(entry => entry.name).sort((a, b) => compareVersions(b, a));
}

// Verify the staged server can complete MCP initialization with the declared version before making it visible.
async function checkStartup(entryPoint, version, dataDir) {
  const child = spawn(process.execPath, [entryPoint, '--data_dir', dataDir], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  const lines = createInterface({ input: child.stdout });
  let timeout;
  const exited = new Promise(resolve => child.once('close', resolve));
  try {
    await new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error(terminalText('The updated canvas timed out while starting.', '新版画布启动超时。'))), 12000);
      child.once('error', reject);
      child.stdin.once('error', reject);
      child.once('close', () => reject(new Error(terminalText('The updated canvas failed to start.', '新版画布启动失败。'))));
      lines.on('line', line => {
        try {
          const message = JSON.parse(line);
          if (message.id === 1 && message.result?.serverInfo?.name === 'design-canvas' && message.result.serverInfo.version === version) {
            resolve();
          } else if (message.id === 1) {
            reject(new Error(terminalText('The updated canvas returned an unexpected version.', '新版画布的启动版本校验失败。')));
          }
        } catch (error) {
          reject(error);
        }
      });
      child.stdin.write(JSON.stringify({jsonrpc: '2.0', id: 1, method: 'initialize', params: {
        protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'design-canvas-installer', version: '1' },
      }}) + '\n');
    });
  } finally {
    clearTimeout(timeout);
    lines.close();
    child.kill('SIGKILL');
    await exited;
  }
}

function hashes(contents) {
  return contents.map(data => createHash('sha256').update(data).digest('hex')).join('\n');
}

async function verifiedEntry(directory) {
  const contents = await Promise.all(runtimeFiles.map(name => fs.readFile(path.join(directory, name))));
  if (hashes(contents) !== await fs.readFile(path.join(directory, 'hashes'), 'utf8')) {
    throw new Error(terminalText('Canvas verification failed.', '画布程序校验失败。'));
  }
  return path.join(directory, runtimeFiles[0]);
}

export async function isVersionReady(base, version) {
  if (!isVersion(version)) {
    return false;
  }
  try {
    const [highest] = await installedVersions(base);
    if (version !== highest) {
      return false;
    }
    await verifiedEntry(path.join(base, 'versions', version));
    return true;
  } catch {
    return false;
  }
}

export async function installVersion(base, version, contents) {
  if (!isVersion(version) || contents.length !== runtimeFiles.length || contents.some(file => !file?.length)) {
    throw new Error(terminalText('Missing version or runtime files.', '画布安装包缺少版本或程序文件。'));
  }
  const versions = path.join(base, 'versions');
  await fs.mkdir(versions, { recursive: true });
  const [highest] = await installedVersions(base);
  if (highest && compareVersions(version, highest) < 0) {
    throw new Error(terminalText('A newer version of Open Design is already installed.', '已安装更高版本的 Open Design。'));
  }
  const directory = path.join(versions, version);
  const manifest = hashes(contents);
  async function matchesExisting() {
    try {
      await verifiedEntry(directory);
    } catch {
      return false;
    }
    if (await fs.readFile(path.join(directory, 'hashes'), 'utf8') !== manifest) {
      throw new Error(terminalText('A different build of this version is already installed.', '同一版本的画布程序内容不一致。'));
    }
    return true;
  }
  if (highest === version && await matchesExisting()) {
    return;
  }
  const stage = await fs.mkdtemp(path.join(versions, '.install-'));
  try {
    for (const [index, name] of runtimeFiles.entries()) {
      const target = path.join(stage, name);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, contents[index]);
    }
    await fs.writeFile(path.join(stage, 'hashes'), manifest);
    const dataDir = path.join(stage, 'probe');
    await checkStartup(path.join(stage, runtimeFiles[0]), version, dataDir);
    await fs.rm(dataDir, { recursive: true, force: true });
    try {
      // Atomic publish. The launcher always selects the highest valid version, even across concurrent installs.
      await fs.rename(stage, directory);
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code)) {
        throw error;
      }
      if (!await matchesExisting()) {
        // Repair from the same verified package. Readers see a verified release or fall back to the previous one.
        for (const name of [...runtimeFiles, 'hashes']) {
          const target = path.join(directory, name);
          await fs.mkdir(path.dirname(target), { recursive: true });
          await fs.rename(path.join(stage, name), target);
        }
      }
    }
  } finally {
    await fs.rm(stage, { recursive: true, force: true });
  }
}

async function launch() {
  const base = path.dirname(fileURLToPath(import.meta.url));
  for (const version of await installedVersions(base)) {
    try {
      const entry = await verifiedEntry(path.join(base, 'versions', version));
      await import(pathToFileURL(entry).href);
      return;
    } catch (error) {
      console.error('Open Design ' + version + ': ' + error.message);
    }
  }
  throw new Error(terminalText('No working version of Open Design was found. Reinstall the plugin.', '找不到可启动的 Open Design。请重新安装。'));
}

// Only run as the installed launcher's entry point. The installer and server bundle the helpers above.
if (path.basename(fileURLToPath(import.meta.url)) === 'launcher.mjs' && process.argv[1]
    && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  launch().catch(error => { console.error(error.message); process.exitCode = 1; });
}
