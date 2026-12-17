import { serializeDomToSvg } from './clipboardSvg';

/**
 * This function is serialized into the static editing frame. Paint CSS-only
 * layers in a detached SVG image, then embed only its PNG pixels. No raw HTML,
 * editor markup or author scripts reach the clipboard. Ordinary shapes, text
 * and inline SVG never need an image round trip.
 */
export async function renderClipboardSvg(nodes: Element[], wholeBoard: boolean, serialize: typeof serializeDomToSvg): Promise<string | null> {
  const root = document.documentElement;
  const body = document.body;
  const clipped = (axis: 'overflowX'|'overflowY') => [root,body].some(el => /^(hidden|clip)$/.test(getComputedStyle(el)[axis]));
  const bounds = wholeBoard ? {
    x:0, y:0, width: clipped('overflowX') ? innerWidth : Math.max(innerWidth, root.scrollWidth),
    height: clipped('overflowY') ? innerHeight : Math.max(innerHeight, root.scrollHeight, body.scrollHeight),
  } : undefined;
  const jobs: { source: Element; layer: string; x:number; y:number; width:number; height:number }[] = [];
  const svg = serialize(nodes, 1, bounds, (source, layer, area) => {
    if (jobs.length >= 32) throw Error('Too many paint layers');
    jobs.push({ source, layer, ...area });
    return 'dc-paint:' + jobs.length;
  });
  if (!svg || !jobs.length) return svg;
  // The image decoder deliberately cannot fetch remote resources. For a
  // missing resource ask the static renderer for a specific error instead of
  // silently replacing a photo with a transparent rectangle.
  const local = (url: string) => /^data:image\//i.test(url) || url.startsWith('#');
  for (const { source, layer } of jobs) {
    const elements = layer === 'tree' ? [source, ...source.querySelectorAll('*')] : [source];
    for (const el of elements) {
      if (getComputedStyle(el).display === 'none') continue;
      if (el.matches('input[type=password],input[type=file],iframe,object,embed,video,audio,canvas')) return null;
      if (el instanceof HTMLImageElement && (!el.naturalWidth || !local(el.currentSrc))) return null;
      if ((el instanceof SVGImageElement || el instanceof SVGUseElement) && !local(el.href.baseVal)) return null;
      if (el instanceof HTMLInputElement && el.type === 'image' && !local(el.src)) return null;
      for (const pseudo of [null,'::before','::after']) {
        const style = getComputedStyle(el,pseudo);
        if (pseudo && (style.content === 'none' || style.content === 'normal')) continue;
        for (const value of [style.backgroundImage,style.maskImage || '',style.content]) {
          for (const m of value.matchAll(/url\(\s*["']?([^"')\s]+)/gi)) if (!local(m[1])) return null;
        }
      }
    }
  }
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const images = doc.querySelectorAll('image[href^="dc-paint:"]');
  if (images.length !== jobs.length) return null;

  // Preserve layout and inherited styles, including generated content. The
  // clone lives in a document with no browsing context. Only data images and
  // local SVG references can participate in the snapshot.
  const isolated = document.implementation.createHTMLDocument('');
  const clone = isolated.importNode(root, true);
  const originals = [root, ...root.querySelectorAll('*')];
  const copies = [clone, ...clone.querySelectorAll('*')];
  if (originals.length !== copies.length) return null;
  const targets = jobs.map(({ source }) => copies[originals.indexOf(source)]);
  for (const el of copies) {
    if (el.matches('script,link,meta,base,iframe,object,embed,video,audio,template,animate,animateTransform,set')) {
      el.remove();
      continue;
    }
    if (el.matches('input[type=password],input[type=file]')) el.removeAttribute('value');
    for (const attr of [...el.attributes]) {
      if (/^(on|data-dc-|srcset|srcdoc|action|formaction|autofocus)/i.test(attr.name) ||
          (['src','href','poster'].includes(attr.localName) && !attr.value.startsWith('#') &&
           !(/^data:image\//i.test(attr.value) && el.matches('image,img')))) el.removeAttributeNode(attr);
    }
  }
  const rules = isolated.createElement('style');
  rules.textContent = '*,*::before,*::after { transition:none!important;animation:none!important;outline:none!important }';
  clone.querySelector('head')!.append(rules);
  const xml = new XMLSerializer();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let pixels = 0;
  for (const [index, image] of Array.from(images).entries()) {
    const {layer, x, y, width, height} = jobs[index];
    const target = targets[index] as HTMLElement | SVGElement;
    if (!target?.style || !clone.contains(target) || width > 16384 || height > 16384) return null;
    const scale = Math.min(2, 8192 / Math.max(width,height), Math.sqrt(8_000_000/(width*height)));
    canvas.width = Math.ceil(width*scale);
    canvas.height = Math.ceil(height*scale);
    pixels += canvas.width*canvas.height;
    if (pixels > 24_000_000) return null;
    // Hide unrelated paint without taking up or removing layout space.
    const restore: (() => void)[] = [];
    for (const item of copies) {
      if (!(item instanceof HTMLElement || item instanceof SVGElement) || !clone.contains(item)) continue;
      if (layer === 'tree' && target.contains(item) && item !== target) continue;
      const saved = item.getAttribute('style');
      restore.push(() => saved === null ? item.removeAttribute('style') : item.setAttribute('style',saved));
      const visible = item === target && (layer === 'box' || layer === 'tree');
      item.style.setProperty('visibility',visible ? 'visible' : 'hidden','important');
      if (!visible && (item === clone || item.localName === 'body')) item.style.setProperty('background','transparent','important');
      if (item !== target && item.contains(target)) item.style.setProperty('opacity','1','important');
    }
    const extra = isolated.createElement('style');
    target.setAttribute('data-copy-paint','');
    if (layer === 'box') {
      target.style.setProperty('-webkit-text-fill-color','transparent','important');
      target.style.setProperty('opacity','1','important');
      extra.textContent = '[data-copy-paint]::before,[data-copy-paint]::after{visibility:hidden!important}';
    } else if (layer === 'before' || layer === 'after') {
      extra.textContent = '[data-copy-paint]::' + layer + '{visibility:visible!important}';
    }
    clone.querySelector('head')!.append(extra);
    const markup = xml.serializeToString(clone);
    for (const undo of restore) undo();
    target.removeAttribute('data-copy-paint');
    extra.remove();
    if (markup.length > 12_000_000) return null;
    const sourceSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+canvas.width+'" height="'+canvas.height+
      '" viewBox="'+[x,y,width,height].join(' ')+'" preserveAspectRatio="none"><foreignObject width="'+innerWidth+
      '" height="'+innerHeight+'" overflow="visible">'+markup+'</foreignObject></svg>';
    const raster = new Image();
    raster.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sourceSvg);
    await raster.decode();
    ctx.drawImage(raster,0,0);
    const png = canvas.toDataURL('image/png');
    if (!png.startsWith('data:image/png;base64,')) return null;
    image.setAttribute('href', png);
  }
  return xml.serializeToString(doc.documentElement);
}
