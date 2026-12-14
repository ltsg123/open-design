/** Only a complete HTTPS POST endpoint. Never infer a host from release metadata or a board. */
export function publishEndpoint(value: string): URL | null {
  const raw = value.trim();
  if (raw.length > 2048 || !/^https:\/\/[^/]/i.test(raw) || /[\s\\?#@\x00-\x1f\x7f]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname;
    if (!host.includes('.') || /^[0-9.]+$/.test(host) || /(?:^|\.)(?:local|localhost|internal)$/.test(host)
        || host.split('.').some(part => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) return null;
    return url;
  } catch {
    return null;
  }
}

export const validPublishToken = (token: string) => /^[A-Za-z0-9._~+/-]{1,1024}=*$/.test(token) && token.length <= 1024;

export function previewLink(endpoint: URL, data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const { id, url, ok } = data as Record<string, unknown>;
  if (ok === false) return null;
  if (typeof url === 'string') {
    const parsed = publishEndpoint(url);
    return parsed?.origin === endpoint.origin ? parsed.href : null;
  }
  if (typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)) {
    return endpoint.href.replace(/\/$/, '') + '/' + id;
  }
  return null;
}
