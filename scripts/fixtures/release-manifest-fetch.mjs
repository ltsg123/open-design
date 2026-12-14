// Preloaded only by the MCP integration tests. Keep auto-checks deterministic and offline.
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';

https.request = (url, options, callback) => {
  if (url.href !== 'https://preview.example.com/client/share' || options.method !== 'POST') {
    throw Error('Unexpected publication in test');
  }
  const req = new EventEmitter();
  req.end = body => queueMicrotask(() => {
    const html = new URLSearchParams(body).get('html');
    const auth = options.headers.Authorization;
    const ok = html?.includes('Source title') && html.includes('sandbox="allow-scripts"')
      && !html.includes('__DC_BRIDGE__') && !html.includes('fixture-credential')
      && !html.includes(url.href) && !body.includes('fixture-credential')
      && (html.includes('Omitted') ? !auth : auth === 'Bearer fixture-credential');
    const res = Readable.from([Buffer.from(JSON.stringify({ ok, id: 'b1b0f057-6e68-4695-87df-a76cbe140995' }))]);
    res.statusCode = ok ? 201 : 400;
    callback(res);
  });
  return req;
};
syncBuiltinESMExports();

const localFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.href === 'https://api.github.com/repos/ltsg123/open-design/releases/latest') {
    return Response.json({ tag_name: 'v99.0.0' });
  }
  if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') throw new Error('Unexpected network request in test');
  return localFetch(input, options);
};
