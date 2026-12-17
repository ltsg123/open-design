import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { handleToolCall, ToolContext } from './canvasTools';

/**
 * The same canvas UI in a local browser tab, for AI clients that cannot show an MCP App view
 * (terminal agents) or when the person wants a bigger window. Only the canvas's own app_* tools
 * are reachable, only from 127.0.0.1, and only with the per-install token.
 */

const DEFAULT_PORT = 7457;
const BROWSER_TOOLS = new Set([
  'app_check_update',
  'app_install_update',
  'app_get_board',
  'app_save_board',
  'app_project_history',
  'app_create_project',
  'app_poll',
  'app_export_artboard',
  'app_export_project',
  'app_publish_preview',
  'app_save_feedback',
  'app_reveal_file',
  'app_copy_clipboard',
  'app_copy_png',
]);
const MAX_BODY_BYTES = 48 * 1024 * 1024;

const PAGE_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com data:',
  'img-src data: blob:',
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function loadToken(dataDir: string): string {
  const file = path.join(dataDir, 'browser-token');
  try {
    const existing = fs.readFileSync(file, 'utf-8').trim();
    if (/^[a-f0-9]{32,}$/.test(existing)) return existing;
  } catch {
    // create below
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const token = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(file, token, { encoding: 'utf-8', mode: 0o600 });
  return token;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function openInBrowser(url: string): void {
  const [cmd, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '""', url]]
        : ['xdg-open', [url]];
  try {
    spawn(cmd, args as string[], { detached: true, stdio: 'ignore' }).unref();
  } catch {
    // the URL is also returned to the agent
  }
}

export function createBrowserBridge(opts: {
  dataDir: string;
  serverBuild: string;
  readAppHtml: () => string;
  toolContext: Omit<ToolContext, 'client' | 'onOpenCanvas'>;
}) {
  const token = loadToken(opts.dataDir);
  let baseUrl: string | null = null;
  let starting: Promise<string> | null = null;

  function handle(req: http.IncomingMessage, res: http.ServerResponse, port: number): void {
    const host = req.headers.host || '';
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
      res.writeHead(421).end();
      return;
    }
    const url = new URL(req.url || '/', `http://${host}`);

    if (req.method === 'GET' && url.pathname === '/__dc/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ app: 'design-canvas', dataDir: opts.dataDir, serverBuild: opts.serverBuild }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/') {
      if (!safeEqual(url.searchParams.get('t') || '', token)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('链接已失效：请在对话里让 AI 重新打开 Open Design。');
        return;
      }
      let html: string;
      try {
        html = opts.readAppHtml();
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(String(err));
        return;
      }
      const boot = `<script>window.__DC_BRIDGE__=${JSON.stringify({ token })};</script>`;
      const page = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}${boot}`) : `${boot}${html}`;
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': PAGE_CSP,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(page);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/__dc/tool') {
      const contentType = String(req.headers['content-type'] || '');
      const given = String(req.headers['x-dc-token'] || '');
      if (!contentType.startsWith('application/json') || !safeEqual(given, token)) {
        res.writeHead(403).end();
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY_BYTES) req.destroy();
        else chunks.push(c);
      });
      req.on('end', async () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf-8')) as { name?: string; arguments?: unknown };
          if (!body.name || !BROWSER_TOOLS.has(body.name)) {
            res.writeHead(404).end();
            return;
          }
          const result = await handleToolCall(body.name, body.arguments, { ...opts.toolContext, client: 'browser' });
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'application/json' }).end(
            JSON.stringify({ isError: true, content: [{ type: 'text', text: err instanceof Error ? err.message : 'error' }] }),
          );
        }
      });
      return;
    }

    res.writeHead(404).end();
  }

  function listen(port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => handle(req, res, (server.address() as { port: number }).port));
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.unref();
        resolve((server.address() as { port: number }).port);
      });
    });
  }

  async function sameCanvasServerAt(port: number): Promise<boolean> {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/__dc/health`, { signal: AbortSignal.timeout(800) });
      const info = (await res.json()) as { app?: string; dataDir?: string; serverBuild?: string };
      return info.app === 'design-canvas' && info.dataDir === opts.dataDir && info.serverBuild === opts.serverBuild;
    } catch {
      return false;
    }
  }

  /** Start (or reuse another process's) local canvas server; resolves to the canvas URL. */
  async function ensure(): Promise<string> {
    if (baseUrl) return baseUrl;
    if (!starting) {
      starting = (async () => {
        const preferred = Number(process.env.DESIGN_CANVAS_PORT) || DEFAULT_PORT;
        let port: number;
        try {
          port = await listen(preferred);
        } catch {
          port = (await sameCanvasServerAt(preferred)) ? preferred : await listen(0);
        }
        baseUrl = `http://127.0.0.1:${port}/?t=${token}`;
        return baseUrl;
      })();
    }
    return starting;
  }

  return { ensure };
}
