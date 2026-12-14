import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

// The repository and git command are fixed, regardless of the requested URL.
export async function serveMarketplace(req, res, route, url, repository) {
  const advertise = req.method === 'GET' && route === 'marketplace.git/info/refs' && url.search === '?service=git-upload-pack';
  const fetch = req.method === 'POST' && route === 'marketplace.git/git-upload-pack' && !url.search;
  if (!advertise && !fetch) {
    res.writeHead(404).end();
    return;
  }
  if (fetch && req.headers['content-type'] !== 'application/x-git-upload-pack-request') {
    res.writeHead(415).end();
    return;
  }
  await stat(join(repository, 'HEAD'));
  let body = Buffer.alloc(0);
  if (fetch) {
    const limit = 65536;
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) {
        res.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks, size);
    if (req.headers['content-encoding'] === 'gzip') {
      try {
        body = gunzipSync(body, { maxOutputLength: limit });
      } catch {
        res.writeHead(400).end();
        return;
      }
    } else if (req.headers['content-encoding']) {
      res.writeHead(415).end();
      return;
    }
  }
  const args = ['-c', 'safe.directory=' + repository, 'upload-pack', '--stateless-rpc'];
  if (advertise) {
    args.push('--advertise-refs');
  }
  args.push(repository);
  const child = spawn('git', args, { stdio: ['pipe', 'pipe', 'ignore'] });
  const timeout = setTimeout(() => child.kill('SIGKILL'), 30_000);
  res.once('close', () => child.kill());
  child.once('error', () => {
    if (!res.headersSent) {
      res.writeHead(503).end();
    } else {
      res.destroy();
    }
  });
  child.stdin.on('error', () => {}); // A disconnect can close the child's input early.
  child.once('spawn', () => {
    res.writeHead(200, { 'Content-Type': 'application/x-git-upload-pack-' + (advertise ? 'advertisement' : 'result') });
    if (advertise) {
      res.write('001e# service=git-upload-pack\n0000');
    }
    child.stdout.pipe(res, { end: false });
    child.stdin.end(body);
  });
  child.once('close', code => {
    clearTimeout(timeout);
    if (code === 0) {
      res.end();
    } else {
      res.destroy();
    }
  });
}
