import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import ipaddr from 'ipaddr.js';
import { previewLink, publishEndpoint, validPublishToken } from '../src/utils/publish';

export function isPublicAddress(address: string) {
  const ip = ipaddr.parse(address);
  // Exclude mapped, transition, local and special-use addresses, including non-global IPv6.
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || (ip.toByteArray()[0] & 0xe0) === 0x20);
}

function send(endpoint: URL, body: string, token: string) {
  return new Promise<{ status: number; data: string }>((resolve, reject) => {
    const req = request(endpoint, {
      method: 'POST',
      agent: false,
      signal: AbortSignal.timeout(20_000),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
        Accept: 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      // Resolve once inside the socket lookup. Preserve the URL's Host and TLS identity.
      lookup(host, options, done) {
        lookup(host, { all: true }).then(records => {
          if (!records.length || !records.every(r => isPublicAddress(r.address))) throw Error('Non-public address');
          if (options.all) return done(null, records);
          const ip = records[0];
          done(null, ip.address, ip.family);
        }).catch(() => done(Error('Address unavailable'), '', 0));
      },
    }, res => {
      const status = res.statusCode || 0;
      if (status < 200 || status >= 300) {
        resolve({ status, data: '' });
        res.destroy(); // Never follow redirects with the snapshot or credentials.
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('error', reject);
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > 64 * 1024) res.destroy(Error('Response too large'));
        else chunks.push(chunk);
      });
      res.on('end', () => resolve({ status, data: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

export async function publishPreview(address: string, title: string, html: string, token: string) {
  const endpoint = publishEndpoint(address);
  if (!endpoint) throw Error('请填写有效的公网 HTTPS 发布地址');
  if (token && !validPublishToken(token)) throw Error('发布令牌格式无效');
  const body = new URLSearchParams({ title, html }).toString();
  if (Buffer.byteLength(body) > 16 * 1024 * 1024) throw Error('预览内容超过分享大小上限');
  const result = await send(endpoint, body, token).catch(() => null);
  if (!result) throw Error('无法连接发布服务，请检查公网地址与 HTTPS 证书');
  const { status, data } = result;
  if (status === 401 || status === 403) throw Error('无发布权限，请检查令牌或联系服务管理员');
  if (status === 413) throw Error('预览内容超过分享大小上限');
  if (status === 429) throw Error('发布过于频繁，请稍后再试');
  if (status < 200 || status >= 300) throw Error('发布失败，请检查接口地址和服务状态');
  let link: string | null = null;
  try { link = previewLink(endpoint, JSON.parse(data)); } catch { /* Never surface remote text. */ }
  if (!link) throw Error('发布服务未返回有效的同源预览链接');
  return link;
}
