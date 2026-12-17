// Inspect an inert template. Nothing is mounted, fetched or executed. Report
// counts only, since asset addresses can include private paths or API keys.
export function linkedAssetCount(html: string): number {
  const template = document.createElement('template');
  template.innerHTML = html;
  const assets = new Set<string>();
  function add(value?: string | null) {
    const url = value?.trim();
    if (url && !/^(?:data:|#|about:blank$)/i.test(url)) assets.add(url);
  }
  function css(value: string) {
    for (const match of value.matchAll(/(?:url\(\s*|@import\s+)(?:"([^"]+)"|'([^']+)'|([^\s)'";]+))/gi)) {
      const url = match[1] || match[2] || match[3];
      if (!/^url\(/i.test(url)) add(url);
    }
  }
  for (const el of template.content.querySelectorAll('[src], [poster], [srcset], link[href], image, use, style, [style]')) {
    add(el.getAttribute('src'));
    add(el.getAttribute('poster'));
    if (el.matches('link, image, use')) add(el.getAttribute('href') || el.getAttribute('xlink:href'));
    for (const item of (el.getAttribute('srcset') || '').split(/,\s+(?!\d+[wx])/)) add(item.trim().split(/\s+/)[0]);
    if (el.localName === 'style') css(el.textContent || '');
    if (el.hasAttribute('style')) css(el.getAttribute('style')!);
  }
  return assets.size;
}
