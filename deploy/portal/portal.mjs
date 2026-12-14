import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, stat, statfs, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { serveMarketplace } from './marketplace-http.mjs';
import { installPrompt } from './install-prompt.mjs';

const prefix = '/design-canvas/';
const releases = process.env.RELEASE_DIR;
const repository = join(releases, '..', 'marketplace.git');
const reports = process.env.REPORT_DIR;
const shares = process.env.SHARE_DIR || join(process.env.STATE_DIRECTORY || '/var/lib/design-canvas-portal', 'shares');
const origin = new URL(process.env.PUBLIC_ORIGIN).origin;
const versionPattern = /^\d+\.\d+\.\d+$/;
const shareIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const categories = ['使用问题', '安装问题', '改进建议'];
const limit = 64 * 1024;
const shareLimit = 16 * 1024 * 1024;
const hour = 60 * 60_000;
const shareToken = process.env.DESIGN_CANVAS_SHARE_TOKEN || '';
const uploadsEnabled = /^[A-Za-z0-9._~+/-]{32,1024}$/.test(shareToken);
const feedbackEnabled = process.env.DESIGN_CANVAS_FEEDBACK_ENABLED !== '0';

// Reserve capacity before awaiting body reads or writes. The trusted proxy overwrites X-Real-IP.
function hourlyQuota() {
  const counts = new Map();
  let total = 0, reset = 0;
  return (req, res) => {
    const now = Date.now();
    if (now >= reset) { counts.clear(); total = 0; reset = now + hour; }
    const address = req.headers['x-real-ip'] || req.socket.remoteAddress;
    const used = counts.get(address) || 0;
    if (used >= 20 || total >= 1000) {
      res.setHeader('Retry-After', Math.ceil((reset - now) / 1000));
      return false;
    }
    counts.set(address, used + 1);
    total++;
    return true;
  };
}
const allowFeedback = hourlyQuota();
const allowShare = hourlyQuota();

function authorized(req) {
  const actual = Buffer.from(req.headers.authorization || '');
  const expected = Buffer.from('Bearer ' + shareToken);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function hasSpace(dir) {
  const { bavail, bsize } = await statfs(dir);
  return bavail * bsize >= 256 * 1024 * 1024;
}

await mkdir(reports, { recursive: true, mode: 0o700 });
await mkdir(shares, { recursive: true, mode: 0o700 });
const css = await readFile(new URL('./style.css', import.meta.url));
const logo = await readFile(new URL('./logo.svg', import.meta.url));
const copyScript = await readFile(new URL('./copy-install.js', import.meta.url));
const page = (title, body) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Open Design</title><link rel="icon" href="${prefix}logo.svg"><link rel="stylesheet" href="${prefix}style.css"></head><body><main><header><a href="${prefix}"><img src="${prefix}logo.svg" alt="" width="38" height="38">Open Design</a><nav aria-label="主导航"><a href="${prefix}">下载</a><a href="${prefix}feedback">反馈</a></nav></header>${body}</main></body></html>`;

function nativeNames(version) {
  const stem = 'design-canvas-' + version;
  return ['-macos-arm64.pkg', '-macos-x64.pkg', '-windows-x64.exe'].map(suffix => stem + suffix);
}

async function hasNativePackages(version) {
  const folder = join(releases, version);
  // The deployment writes all three checksums only after their OS signatures pass.
  const sums = await readFile(join(folder, 'SHA256SUMS'), 'utf8');
  const published = new Set(sums.split(/\r?\n/).map(line => /^[0-9a-f]{64}  (\S+)$/.exec(line)?.[1]));
  return nativeNames(version).every(name => published.has(name));
}

function downloads(version) {
  const prompt = installPrompt();
  return page('安装插件', `<section class="intro"><p class="version">版本 ${version}</p><h1>安装 Open Design</h1><p>用 Codex 在画布里比较设计方案、修改文字和留下批注。</p></section>
  <section class="card"><h2>通过 GitHub 安装</h2><p>复制安装说明并发送到本机 Codex 对话。Codex 会从 GitHub 添加 Open Design 插件市场。</p>
  <p><a href="https://github.com/ltsg123/open-design/releases/latest">在 GitHub 下载最新版 ↗</a></p>
  <button type="button" id="copy-install" class="button" hidden>复制给 Codex 安装</button><span id="copy-status" role="status"></span>
  <details id="prompt-details"><summary>查看或手动复制安装说明</summary><textarea id="install-prompt" readonly rows="8" aria-label="给 Codex 的安装说明">${prompt.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</textarea></details>
  <script src="${prefix}copy-install.js" defer></script></section>
  <section class="first"><h2>第一次使用</h2><p>安装完成后，在新的 Codex 对话里输入「打开 Open Design」。</p>
  <details><summary>我已用旧安装器装过了</summary><p>同样使用上方的安装说明迁移。原画稿和批注仍在本机。</p></details>
  <details><summary>以后怎么更新？</summary><p>让 Codex 执行 <code>codex plugin marketplace upgrade design-canvas</code> 刷新市场。</p></details></section>
  <footer><a href="${prefix}feedback?v=${version}">遇到问题？提交反馈 ↗</a></footer>`);
}

function feedback(version, current) {
  const update = version.localeCompare(current, 'en', { numeric: true }) < 0
    ? `<aside class="update-notice">你正在使用 ${version}，新版 ${current} 已发布。<a href="https://github.com/ltsg123/open-design/releases/latest" target="_blank" rel="noopener">查看更新 ↗</a></aside>`
    : '';
  return page('提交反馈', `<section class="intro"><h1>提交反馈</h1><p>遇到了什么问题，或者希望画布怎样改进？反馈将发送给插件维护者。</p></section>
    ${update}
    <form method="post" action="${prefix}feedback"><input type="hidden" name="version" value="${version}">
    <label>反馈类型<select name="category">${categories.map(c => `<option>${c}</option>`).join('')}</select></label>
    <label>标题<input name="title" required maxlength="120" placeholder="一句话描述"></label>
    <label>详细说明<textarea name="description" required maxlength="5000" rows="6" placeholder="你用的是哪个应用？做了什么操作，实际看到了什么？"></textarea></label>
    <small>插件版本 ${version}。只会发送填写的内容和插件版本。请勿填写密钥、私人画布链接或客户资料。</small>
    <button class="button">提交反馈</button></form>`);
}

async function currentRelease() {
  const version = (await readFile(join(releases, 'CURRENT'), 'utf8')).trim();
  if (!versionPattern.test(version)) throw new Error('Invalid release pointer');
  return version;
}

function shareJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function shareHtml(req, res, html) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Content-Security-Policy', "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; script-src 'unsafe-inline'; img-src https: data: blob:; frame-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(html) });
  res.end(req.method === 'HEAD' ? undefined : html);
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  // Browsers also redact Origin on form POSTs under no-referrer. Keep it for this site's own form.
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  const reply = (status, body, type = 'text/html; charset=utf-8') => {
    res.writeHead(status, { 'Content-Type': type });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  const error = (status, message) => reply(status, page('提交状态', `<section class="intro"><h1>${message}</h1><p><a href="${prefix}feedback">返回反馈表单</a></p></section>`));
  try {
    const url = new URL(req.url, origin);
    if (!url.pathname.startsWith(prefix)) return reply(404, '', 'text/plain');
    const route = url.pathname.slice(prefix.length);
    if (route.startsWith('marketplace.git/')) {
      return await serveMarketplace(req, res, route, url, repository);
    }
    if (route === 'share' || route.startsWith('share/')) {
      if ((req.method === 'GET' || req.method === 'HEAD') && route.startsWith('share/')) {
        const id = route.slice('share/'.length);
        if (!shareIdPattern.test(id)) return reply(404, '');
        const html = await readFile(join(shares, id + '.html'), 'utf8');
        return shareHtml(req, res, html);
      }
      if (req.method !== 'POST' || route !== 'share') return shareJson(res, 405, { ok: false, error: '方法不支持' });
      if (!uploadsEnabled) return shareJson(res, 403, { ok: false, error: '未开启预览发布' });
      if (!authorized(req)) return shareJson(res, 401, { ok: false, error: '需要有效发布令牌' });
      if (!allowShare(req, res)) return shareJson(res, 429, { ok: false, error: '发布过于频繁，请稍后再试' });
      if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
        return shareJson(res, 415, { ok: false, error: '请使用表单发布预览' });
      }
      if (Number(req.headers['content-length']) > shareLimit) return shareJson(res, 413, { ok: false, error: '预览内容超过 16 MB' });
      if (!await hasSpace(shares)) return shareJson(res, 503, { ok: false, error: '暂时无法保存预览' });
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > shareLimit) return shareJson(res, 413, { ok: false, error: '预览内容超过 16 MB' });
        chunks.push(chunk);
      }
      const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
      const title = (form.get('title') || '').trim();
      const html = form.get('html') || '';
      if (!title || title.length > 200 || !html || Buffer.byteLength(html) > shareLimit) {
        return shareJson(res, 400, { ok: false, error: '请检查预览标题和内容' });
      }
      const id = randomUUID();
      const target = join(shares, id + '.html');
      await writeFile(target + '.tmp', html, { mode: 0o600, flag: 'wx' });
      await rename(target + '.tmp', target);
      return shareJson(res, 201, {
        ok: true,
        id,
        title,
        sizeBytes: Buffer.byteLength(html),
        url: new URL(prefix + 'share/' + id, origin).toString(),
      });
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (route === 'style.css') return reply(200, css, 'text/css; charset=utf-8');
      if (route === 'copy-install.js') return reply(200, copyScript, 'text/javascript; charset=utf-8');
      if (route === 'logo.svg') return reply(200, logo, 'image/svg+xml');
      if (route === 'latest.json') {
        return reply(200, JSON.stringify({ version: await currentRelease() }), 'application/json; charset=utf-8');
      }
      if (route === '' || route === 'feedback' || route === 'marketplace-version.json') {
        const current = (await readFile(join(releases, '..', 'MARKETPLACE_VERSION'), 'utf8')).trim();
        if (!versionPattern.test(current)) throw new Error('Invalid marketplace version');
        if (route === 'marketplace-version.json') {
          return reply(200, JSON.stringify({ version: current }), 'application/json; charset=utf-8');
        }
        const v = url.searchParams.get('v') || '';
        if (route === 'feedback' && !feedbackEnabled) return error(403, '已暂停接收反馈');
        return reply(200, route ? feedback(v.length <= 32 && versionPattern.test(v) ? v : current, current) : downloads(current));
      }
      const receipt = /^received\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.exec(route);
      if (receipt) {
        await stat(join(reports, receipt[1] + '.json'));
        return reply(200, page('反馈已收到', `<section class="intro"><h1>反馈已收到</h1><p>维护者可以用这个编号找到你的反馈。</p><code>${receipt[1]}</code></section><a href="${prefix}">返回下载页</a>`));
      }
      const match = /^releases\/(\d+\.\d+\.\d+)\/([^/]+)$/.exec(route);
      if (!match) return reply(404, '');
      const [, version, name] = match;
      const current = await currentRelease();
      const baseName = 'design-canvas-' + current;
      const portable = ['SHA256SUMS', 'update.json', baseName + '.zip'];
      if (version !== current) return reply(404, '');
      if (!portable.includes(name)) {
        if (!nativeNames(current).includes(name) || !await hasNativePackages(current)) return reply(404, '');
      }
      const path = join(releases, version, name);
      const file = await stat(path);
      const type = { 'SHA256SUMS': 'text/plain; charset=utf-8', 'update.json': 'application/json; charset=utf-8' }[name];
      res.writeHead(200, { 'Content-Type': type || 'application/octet-stream',
        'Content-Length': file.size, 'Content-Disposition': `attachment; filename="${name}"` });
      if (req.method === 'HEAD') return res.end();
      await pipeline(createReadStream(path), res);
      return;
    }
    if (req.method !== 'POST' || route !== 'feedback') return reply(405, '');
    if (!feedbackEnabled) return error(403, '已暂停接收反馈');
    if (req.headers.origin !== origin) return error(403, '请从本站提交反馈');
    if (!allowFeedback(req, res)) return error(429, '提交过于频繁，请稍后再试');
    if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') return error(415, '请使用反馈表单提交');
    if (Number(req.headers['content-length']) > limit) return error(413, '内容过长，请缩短后提交');
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) return error(413, '内容过长，请缩短后提交');
      chunks.push(chunk);
    }
    const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
    const field = name => form.getAll(name).length === 1 ? form.get(name).trim() : '';
    const [category, title, description, version] = ['category', 'title', 'description', 'version'].map(field);
    if (!categories.includes(category) || !title || title.length > 120 || !description || description.length > 5000 || !versionPattern.test(version) || version.length > 32) return error(400, '请检查标题和详细说明');
    const id = randomUUID();
    const record = { id, createdAt: new Date().toISOString(), version, category, title, description };
    if (!await hasSpace(reports)) return error(503, '暂时无法保存反馈');
    const target = join(reports, `${id}.json`);
    await writeFile(`${target}.tmp`, JSON.stringify(record, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    await rename(`${target}.tmp`, target);
    res.writeHead(303, { Location: `${prefix}received/${id}` }); res.end();
  } catch (err) {
    if (res.headersSent) return res.destroy();
    if (err.code === 'ENOENT') return reply(404, '');
    console.error('Portal request failed:', err.code || err.name);
    return error(500, '服务暂时不可用，请稍后再试');
  }
});
server.headersTimeout = 15_000;
server.requestTimeout = 30_000;
server.listen(Number(process.env.PORT || 18743), '127.0.0.1', () => console.log('Open Design portal listening on', server.address().port));
