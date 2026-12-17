import { serializeDomToSvg } from '../src/utils/clipboardSvg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, ChildProcess } from 'node:child_process';
import WebSocket from 'ws';
import { paperSize, type PdfPaper } from '../src/utils/outputOptions';

export interface RenderInput {
  html: string;
  width: number;
  height: number;
  scale?: .5 | 1 | 2 | 4;
  paper?: PdfPaper;
  background?: string;
  selector?: string;
}

/** An isolated headless Chrome used only for the product's static export renderer. */
export async function createChromeRenderer() {
  const windowsPaths = process.platform === 'win32'
    ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
        .flatMap(dir => dir ? [
          path.join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(dir, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
          path.join(dir, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
        ] : [])
    : [];
  const executable = [
    process.env.CHROME_PATH, ...windowsPaths,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].find(p => p && fs.existsSync(p));
  if (!executable) throw new Error('未找到 Chrome、Chromium 或 Edge，无法渲染 PNG/PDF/SVG。可以通过 CHROME_PATH 指定浏览器路径。');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-render-'));
  let chromeProcess: ChildProcess | undefined;
  let socket: WebSocket | undefined;
  const pending = new Map<number, { resolve: (v: any) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }>();
  let nextId = 0;
  const close = async () => {
    pending.forEach(({ reject, timer }) => { clearTimeout(timer); reject(new Error('Renderer closed')); });
    pending.clear();
    const child = chromeProcess;
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      // A successful export must not race background writes to Chrome's profile.
      // Ask the browser to stop its workers, and await exit even on the kill path.
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
        child.once('exit', () => { clearTimeout(timer); resolve(); });
        if (socket?.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ id: ++nextId, method: 'Browser.close' }));
        } else {
          child.kill('SIGTERM');
        }
      });
    }
    socket?.close();
    await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  };
  try {
    const endpoint = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Chrome renderer 启动超时')), 10000);
      // This disposable profile renders static pages and needs no OS keychain.
      chromeProcess = spawn(executable, ['--headless=new', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars',
        '--no-first-run', '--disable-background-networking', '--use-mock-keychain', '--password-store=basic',
        '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      chromeProcess.stderr!.on('data', (chunk) => {
        stderr = (stderr + chunk.toString()).slice(-10000);
        const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
      chromeProcess.once('error', (error) => { clearTimeout(timer); reject(error); });
      chromeProcess.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Chrome renderer exited (${code})`)); });
    });
    socket = new WebSocket(endpoint);
    await new Promise<void>((resolve, reject) => { socket!.once('open', resolve); socket!.once('error', reject); });
    socket.on('message', (bytes) => {
      const message = JSON.parse(bytes.toString());
      if (!message.id) return;
      const call = pending.get(message.id);
      if (!call) return;
      clearTimeout(call.timer);
      pending.delete(message.id);
      if (message.error) call.reject(new Error(message.error.message));
      else call.resolve(message.result);
    });
    socket.on('close', () => {
      pending.forEach(({ reject, timer }) => { clearTimeout(timer); reject(new Error('Chrome renderer disconnected')); });
      pending.clear();
    });
    const send = (method: string, params: object = {}, sessionId?: string): Promise<any> => new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Renderer timeout: ${method}`)); }, 20000);
      pending.set(id, { resolve, reject, timer });
      socket!.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });

    // Page.navigate can finish while Runtime.evaluate still sees about:blank.
    // Match the document loader, including load events that beat the command reply.
    async function navigate(sessionId: string, url: string) {
      const connection = socket!;
      const loaded = new Set<string>();
      let expected: string | undefined;
      let complete: () => void;
      const ready = new Promise<void>(resolve => { complete = resolve; });
      const onMessage = (bytes: WebSocket.RawData) => {
        const event = JSON.parse(bytes.toString());
        if (event.sessionId !== sessionId || event.method !== 'Page.lifecycleEvent' || event.params.name !== 'load') return;
        loaded.add(event.params.loaderId);
        if (expected && event.params.loaderId === expected) complete();
      };
      let timeout: NodeJS.Timeout | undefined;
      connection.on('message', onMessage);
      try {
        await send('Page.setLifecycleEventsEnabled', { enabled:true }, sessionId);
        const result = await send('Page.navigate', { url }, sessionId);
        if (result.errorText || !result.loaderId) throw new Error(result.errorText || '未能载入画板');
        expected = result.loaderId;
        if (!loaded.has(result.loaderId)) {
          await Promise.race([ready, new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(new Error('画板加载超时')), 20000);
          })]);
        }
      } finally {
        clearTimeout(timeout);
        connection.off('message', onMessage);
      }
    }

    const render = async (input: RenderInput, format: 'png' | 'jpeg' | 'pdf' | 'svg'): Promise<Buffer> => {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      try {
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        const call = (method: string, params: object = {}) => send(method, params, sessionId);
        await call('Page.enable');
        await call('Emulation.setDeviceMetricsOverride', { width: input.width, height: input.height, deviceScaleFactor: input.scale || 2, mobile: false });
        // Author scripts stay inert, and data: documents cannot read other local files.
        await call('Emulation.setScriptExecutionDisabled', { value: true });
        // Copying artwork must not silently fetch its external images in a new browser.
        if (format === 'svg') {
          await call('Network.enable');
          await call('Network.setBlockedURLs', { urls: ['http://*', 'https://*', 'file://*', 'ftp://*'] });
        }
        await navigate(sessionId, `data:text/html;base64,${Buffer.from(input.html).toString('base64')}`);
        const evaluate = async (expression: string) => {
          const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
          if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || '无法渲染画板');
          return result.result?.value;
        };
        await evaluate('document.fonts.ready.then(() => true)');
        if (format === 'pdf') {
          await call('Emulation.setEmulatedMedia', { media: 'screen' });
          const paper = input.paper || 'a4';
          const [paperWidth, paperHeight] = paperSize(paper, input);
          const fixed = paper === 'artboard';
          // Printing at the board's CSS viewport keeps typography selectable.
          // For flowing paper, let Chromium paginate lines instead of slicing bitmaps.
          const css = '@page{size:' + paperWidth + 'in ' + paperHeight + 'in!important;margin:0!important}' +
            (fixed ? 'html,body{overflow:hidden!important}' : 'p,li{orphans:2;widows:2}img,tr,figure{break-inside:avoid}');
          await evaluate(`(()=>{const s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.append(s);return true})()`);
          // An explicit print break inside a fixed board must not push visible content
          // onto a second page that will be discarded by the one-page export.
          if (fixed) await evaluate(`(() => {
            for (const el of document.querySelectorAll('body,body *')) {
              for (const side of ['before', 'after', 'inside']) {
                el.style?.setProperty('break-' + side, 'auto', 'important');
              }
            }
            return true;
          })()`);
          const { data } = await call('Page.printToPDF', { printBackground: true, displayHeaderFooter: false,
            paperWidth, paperHeight, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
            preferCSSPageSize: true, ...(fixed ? { pageRanges: '1' } : {}) });
          if (!fixed) return Buffer.from(data, 'base64');
          const { PDFDocument } = await import('pdf-lib');
          const pdf = await PDFDocument.load(Buffer.from(data, 'base64'));
          pdf.getPage(0).setSize(input.width * .75, input.height * .75);
          return Buffer.from(await pdf.save());
        }
        const selector = input.selector || '';
        const snapshot = await evaluate(`(${exportSnapshot.toString()})(${JSON.stringify(selector)}, ${format === 'svg' ? serializeDomToSvg.toString() : 'null'})`);
        if (snapshot.error) throw new Error(snapshot.error);
        if (snapshot.svg) return Buffer.from(snapshot.svg);
        if (selector || format === 'svg') {
          const rgb = parseInt(input.background?.slice(1) || 'ffffff', 16);
          const color = format === 'jpeg'
            ? { r: (rgb >> 16) & 255, g: (rgb >> 8) & 255, b: rgb & 255, a: 1 }
            : { r: 0, g: 0, b: 0, a: 0 };
          await call('Emulation.setDefaultBackgroundColorOverride', { color });
        }
        const clip = snapshot.rect;
        if (clip.width * clip.height * (input.scale || 2) ** 2 > 200_000_000) throw new Error('画板过大，请使用 PNG 1× 或 PDF 导出');
        const { data } = await call('Page.captureScreenshot', { format: format === 'svg' ? 'png' : format,
          ...(format === 'jpeg' && {quality: 94}), fromSurface: true, captureBeyondViewport: true, clip: { ...clip, scale: 1 } });
        if (format === 'svg') {
          // Keep the CSS size. The embedded PNG contains device pixels at the requested scale.
          const { width, height } = clip;
          return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" data-dc-raster="full">` +
            `<image width="${width}" height="${height}" href="data:image/png;base64,${data}"/></svg>`);
        }
        return Buffer.from(data, 'base64');
      } finally {
        await send('Target.closeTarget', { targetId }).catch(() => {});
      }
    };
    return { render, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/** Serialized into Chrome; all references must be local browser APIs. */
function exportSnapshot(selector: string, toSvg: typeof serializeDomToSvg | null) {
  const targets = selector ? [...document.querySelectorAll(selector)] : [document.body];
  if (!targets.length) return { error: '所选元素不存在，请重新选择' };
  const boxes = targets.map(target => target.getBoundingClientRect());
  const left = Math.min(...boxes.map(box => box.left));
  const top = Math.min(...boxes.map(box => box.top));
  // Match the live SVG viewport. A decorative overhang on a fixed board
  // can increase scrollWidth even when the browser clips it at the edge.
  const root = document.documentElement;
  const clipped = (axis: 'overflowX' | 'overflowY') =>
    [root, document.body].some(el => /^(hidden|clip)$/.test(getComputedStyle(el)[axis]));
  const rect = selector
    ? { x: Math.max(0, left + scrollX), y: Math.max(0, top + scrollY),
        width: Math.max(...boxes.map(box => box.right)) - left, height: Math.max(...boxes.map(box => box.bottom)) - top }
    : { x: 0, y: 0, width: clipped('overflowX') ? innerWidth : Math.max(innerWidth, root.scrollWidth),
        height: clipped('overflowY') ? innerHeight : Math.max(innerHeight, root.scrollHeight, document.body.scrollHeight) };
  if (!rect.width || !rect.height) return { error: '所选元素没有可导出的尺寸' };
  if (toSvg) {
    const visible = (element: Element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    if (selector && !targets.some(visible)) return { error: '所选元素没有可导出的尺寸' };
    // A static render cannot recover runtime pixels or prove that remote resources loaded.
    // Inspect only the selected subtree. Hidden items and unrelated siblings are not painted.
    const missing = { error: '图片未能加载，请先嵌入图片或修复资源' };
    const local = (url: string) => /^data:image\//i.test(url) || url.startsWith('#');
    for (const node of document.querySelectorAll('*')) {
      if (selector && !targets.some(target => target.contains(node))) continue;
      if (!visible(node)) continue;
      if (node.matches('input[type=password],input[type=file]')) {
        return { error: '所选内容含密码或文件输入框，请排除这些控件后重试' };
      }
      if (node.matches('iframe,object,embed,canvas,video,audio')) {
        return { error: '无法静态复制嵌入内容、画布或媒体，请先替换为图片' };
      }
      if (node instanceof HTMLImageElement && (!node.complete || !node.naturalWidth || !local(node.currentSrc))) return missing;
      if (node instanceof HTMLInputElement && node.type === 'image' && !local(node.src)) return missing;
      if (node instanceof SVGImageElement && !local(node.href.baseVal)) return missing;
      if (node instanceof SVGUseElement && !node.href.baseVal.startsWith('#')) return missing;
      for (const pseudo of [null, '::before', '::after']) {
        const style = getComputedStyle(node, pseudo);
        if (pseudo && (style.content === 'none' || style.content === 'normal')) continue;
        for (const value of [style.backgroundImage, style.maskImage || '', style.content]) {
          for (const match of value.matchAll(/url\(\s*["']?([^"')\s]+)/gi)) {
            if (!local(match[1])) return missing;
          }
        }
      }
    }
    const svg = toSvg(targets, 1, selector ? undefined : rect, undefined, true);
    if (svg) return { rect, svg };
  }
  if (selector) {
    // Hide unrelated paint without removing layout boxes or changing inherited
    // visibility inside the selection. This also removes overlapping siblings.
    const nodes = [...document.querySelectorAll<HTMLElement | SVGElement>('*')].filter(node => node.style);
    const visible = nodes.map(node => targets.some(target => target.contains(node)) ? getComputedStyle(node).visibility : 'hidden');
    nodes.forEach((node, i) => node.style.setProperty('visibility', visible[i], 'important'));
    for (const root of [document.documentElement, document.body]) {
      if (!targets.includes(root)) root.style.setProperty('background', 'transparent', 'important');
    }
  }
  return { rect };
}
