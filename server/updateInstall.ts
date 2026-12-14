import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { unzipSync } from 'fflate';
import { REPOSITORY_URL, RELEASE_VERSION } from '../src/utils/releaseInfo';
import { compareVersions, installedVersions, installVersion, isVersion, isVersionReady, runtimeFiles } from '../scripts/release/launcher.mjs';

const archiveLimit = 32 * 1024 * 1024;
const base = path.join(os.homedir(), '.design-canvas', 'plugin');

async function managedKey() {
  const server = path.join(base, 'versions', RELEASE_VERSION, runtimeFiles[0]);
  if (path.basename(process.argv[1] || '') !== 'launcher.mjs'
      || await fs.realpath(process.argv[1]) !== await fs.realpath(path.join(base, 'launcher.mjs'))
      || fileURLToPath(import.meta.url) !== await fs.realpath(server)) {
    throw new Error('请先使用 Open Design 安装包启用画布内更新。');
  }
  const key = createPublicKey(await fs.readFile(path.join(base, 'update-public.pem')));
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new Error('安装包更新公钥无效。');
  }
  return key;
}

export async function canInstallUpdate(): Promise<boolean> {
  try {
    await managedKey();
    return true;
  } catch {
    return false;
  }
}

export async function isUpdatePrepared(version: string): Promise<boolean> {
  return isVersion(version) && compareVersions(version, RELEASE_VERSION) > 0
    && await canInstallUpdate() && await isVersionReady(base, version);
}

async function download(url: URL, limit: number): Promise<Buffer> {
  const signal = AbortSignal.timeout(30000);
  let response = await fetch(url, { redirect: 'manual', credentials: 'omit', signal });
  // GitHub sends downloads to a short-lived asset URL. No other redirect is allowed.
  if (response.status === 302) {
    await response.body?.cancel();
    const target = new URL(response.headers.get('location') || '', url);
    if (target.origin !== 'https://release-assets.githubusercontent.com' || target.username || target.password) {
      throw Error('下载地址不属于 GitHub Release 资源。');
    }
    response = await fetch(target, { redirect: 'error', credentials: 'omit', signal });
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('暂时无法下载新版画布。');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw new Error('更新文件超出预期大小。');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

export async function installUpdate(version: string): Promise<{version: string}> {
  const key = await managedKey();
  if (!isVersion(version) || compareVersions(version, RELEASE_VERSION) <= 0) {
    throw new Error('请选择比当前画布更新的稳定版本。');
  }
  const [highest] = await installedVersions(base);
  if (highest && compareVersions(highest, version) > 0) {
    throw new Error('已安装更高版本的 Open Design。');
  }
  if (highest === version && await isVersionReady(base, version)) {
    return { version };
  }
  const release = new URL(REPOSITORY_URL + '/releases/download/v' + version + '/');
  const manifest = JSON.parse((await download(new URL('update.json', release), 4096)).toString('utf8'));
  const { sha256, size, signature } = manifest;
  if (manifest.version !== version || typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)
      || !Number.isSafeInteger(size) || size <= 0 || size > archiveLimit || typeof signature !== 'string') {
    throw new Error('更新清单无效。');
  }
  const signed = Buffer.from(['design-canvas-update-v1', version, sha256, size, ''].join('\n'));
  if (!verify(null, signed, key, Buffer.from(signature, 'base64'))) {
    throw new Error('更新签名校验失败。');
  }
  const archive = await download(new URL('open-design.zip', release), size);
  if (archive.length !== size || createHash('sha256').update(archive).digest('hex') !== sha256) {
    throw new Error('更新安装包校验失败。');
  }
  const names = runtimeFiles.map(name => 'plugin/' + name);
  const files = unzipSync(archive, { filter(entry) {
    if (!names.includes(entry.name)) {
      return false;
    }
    if (entry.originalSize > archiveLimit) {
      throw new Error('更新文件超出预期大小。');
    }
    return true;
  } });
  await installVersion(base, version, names.map(name => files[name]));
  return { version };
}
