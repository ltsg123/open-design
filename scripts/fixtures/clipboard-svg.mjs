import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Runs in the same Chrome session as the editor. Decode the actual clipboard
// payload as an independent image, with no access to the source HTML or styles.
async function inspectCopy(points, reference) {
  const source = window['text/plain'];
  const root = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
  if (root.localName !== 'svg' || root.querySelector('parsererror,foreignObject,script,iframe,object,embed,style,animate,set'))
    throw Error('Expected static SVG markup');
  if (window['image/svg+xml'] && source !== window['image/svg+xml']) throw Error('Clipboard SVG formats differ');
  for (const node of [root, ...root.querySelectorAll('*')]) {
    for (const attr of node.attributes) {
      const { localName: name, value } = attr;
      if (/^on/i.test(name)) throw Error('Event handler in copied SVG');
      if (name === 'href' && value.startsWith('#') && !root.ownerDocument.getElementById(value.slice(1)))
        throw Error('Dangling reference in copied SVG: ' + value);
      if (name === 'href' && !value.startsWith('#') &&
          !(node.localName === 'image' && /^data:image\/(png|webp|jpe?g|gif);base64,/i.test(value)))
        throw Error('Non-local image or link in copied SVG');
      for (const [, id] of value.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/gi)) {
        if (!id.startsWith('#') || !root.ownerDocument.getElementById(id.slice(1)))
          throw Error('External or dangling paint reference');
      }
    }
  }
  const load = async url => {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  };
  const url = URL.createObjectURL(new Blob([source], { type:'image/svg+xml' }));
  let image;
  try { image = await load(url); } finally { URL.revokeObjectURL(url); }
  const { naturalWidth: width, naturalHeight: height } = image;
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently:true });
  ctx.drawImage(image,0,0);
  const pixels = points.map(([x,y]) => [...ctx.getImageData(x,y,1,1).data]);
  let error = 0;
  if (reference) {
    // Compare low-resolution pixels in the same browser to tolerate font hinting.
    const thumb = new OffscreenCanvas(96,72).getContext('2d', { willReadFrequently:true });
    thumb.imageSmoothingQuality = 'high';
    const sample = img => {
      thumb.clearRect(0,0,96,72);
      thumb.drawImage(img,0,0,96,72);
      return thumb.getImageData(0,0,96,72).data;
    };
    const a = sample(await load('data:image/png;base64,' + reference)), b = sample(image);
    for (let i=0;i<a.length;i++) error += Math.abs(a[i]-b[i]);
    error /= a.length;
  }
  return { width, height, pixels, error, text:[...root.querySelectorAll('text')].map(t=>t.textContent).join(' '),
    images:root.querySelectorAll('image').length, raster:root.getAttribute('data-dc-raster') };
}

export async function testClipboardSvg({ open, data, ui, size }) {
  const { send, frame, point, waitFor, press, menu, q, evaluate, frameBounds } = ui;
  await size(1600,1200);
  await send('Page.bringToFront');
  const header = id => q(`[data-canvas-object="${id}"] button[title="Double-click to rename artboard"]`);
  async function show(project, id) {
    await send('Page.navigate', {url:project.url});
    const surface = frame(id);
    await waitFor(`${surface} && framesReady.has(${surface}.contentWindow)`);
    return frameBounds(surface);
  }
  const trackSelection = id => evaluate(`addEventListener('message', e=>{
    if(e.source===${frame(id)}.contentWindow && e.data?.type==='select') window.selected=e.data.info?.selectors;
  })`);
  async function copy(target, points=[], reference='') {
    await evaluate("window['text/plain']=window['image/svg+xml']=null");
    await press(target,'right');
    await menu('Copy as SVG');
    await waitFor("!!window['text/plain']",15000);
    const {result, exceptionDetails} = await send('Runtime.evaluate', {
      expression:`(${inspectCopy})(${JSON.stringify(points)},${JSON.stringify(reference)})`,
      awaitPromise:true,returnByValue:true,
    });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
    assert.notEqual(result.value.raster, 'full', 'Do not flatten the entire selection');
    return result.value;
  }
  const project = await open();
  const png = await evaluate(`(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = '#009944';
    ctx.fillRect(0,0,300,150);
    return ctx.canvas.toDataURL();
  })()`);
  const html = `<!doctype html><html><head><style>
    *{box-sizing:border-box;margin:0}body{background:white}
    main{display:grid;grid-template-columns:repeat(3,200px);gap:48px;padding:48px}
    main>*{display:block;width:200px;height:96px;background:#ed4000;color:white;font:24px/96px Arial;text-align:center;border:0}
    #wash{background:linear-gradient(45deg,red,blue)}
    #soft{filter:blur(2px)}
    #badge:after{content:"";display:block;width:40px;height:40px;background:#bf00ff}
    #card{box-shadow:12px 12px 0 #0097ff}
    </style></head><body><main>
      <button id="buy" onclick="alert(1)">Buy now</button><img id="photo" src="${png}">
      <div id="wash"></div><div id="soft">Blur</div><div id="badge"></div><div id="card">Card</div>
    </main><a href="https://example.invalid/external">Link</a></body></html>`;
  const {created:[board]} = await data('create_artboards',{projectId:project.projectId,
    artboards:[{title:'SVG mix',width:800,height:400,kind:'fixed',html}]});
  await show(project,board.id);
  await trackSelection(board.id);
  const pos = i => point(frame(board.id),(148+248*(i%3))/800,(96+144*Math.floor(i/3))/400);
  await press(await pos(0));
  await waitFor("window.selected?.includes('#buy')");
  // Finish multi-selection before opening any menu over the photo.
  await frameBounds(frame(board.id));
  await press(await pos(1),'left',8);
  await waitFor("window.selected?.length===2 && selected.includes('#buy') && selected.includes('#photo')");
  const mixed = await copy(await pos(1),[[220,48],[300,48]]);
  assert.match(mixed.text,/Buy now/);
  assert.ok(mixed.images>0);
  assert.deepEqual([mixed.width,mixed.height,mixed.pixels[0][3],mixed.pixels[1]], [448,96,0,[0,153,68,255]]);
  await ui.key('Escape');
  const buy = await copy(await pos(0),[[12,10]]);
  assert.deepEqual([buy.width,buy.height,buy.images,buy.pixels[0]], [200,96,0,[237,64,0,255]]);
  assert.match(buy.text,/Buy now/);
  const photo = await copy(await pos(1),[[30,30]]);
  assert.deepEqual([photo.width,photo.height,photo.pixels[0]], [200,96,[0,153,68,255]]);
  const shadow = await copy(await pos(5));
  assert.ok(shadow.width>200 && shadow.height>96,'Shadow must extend beyond card edges');
  assert.match(shadow.text,/Card/);
  const art = await copy(await point(header(board.id)),[[550,136],[736,56],[100,240],[310,207],[750,246]]);
  const [red,blue,soft,badge,shade] = art.pixels;
  assert.ok(red[0]>220 && red[2]<35 && blue[2]>220 && blue[0]<35,'Diagonal gradient stops');
  assert.deepEqual(soft,[237,64,0,255]);
  assert.deepEqual(badge,[191,0,255,255]);
  assert.deepEqual(shade,[0,151,255,255]);
  assert.match(art.text,/Buy now/);
  console.log('PASS SVG clipboard: vector button, PNG, mixed selection, transparent gap, gradient, filter, pseudo-element and shadow');

  // Some hosts allow writing but deny reads. The menu must paste the last
  // successful SVG copy, even after the normal Copy command cached a card.
  await press(await pos(5),'right');
  await menu('Copy');
  await waitFor("window['text/html']?.includes('Card')");
  assert.match((await copy(await pos(0))).text,/Buy now/);
  await evaluate(`navigator.clipboard.read = async () => {
    window.readDenied = true;
    throw new DOMException('Clipboard read denied','NotAllowedError');
  };
  addEventListener('message', e => {
    if (e.source === ${frame(board.id)}.contentWindow && e.data?.type === 'edited') window.pasted = e.data.bodyHtml;
  })`);
  await press(await pos(0),'right');
  await menu('Paste');
  await waitFor('window.readDenied && !!window.pasted');
  assert.match(await evaluate(`new DOMParser().parseFromString(window.pasted,'text/html').querySelector('svg')?.textContent || ''`),
    /Buy now/,'Denied reads should paste the SVG button, not the previously copied card');
  console.log('PASS SVG clipboard: denied clipboard read pastes the newest SVG');

  // The symbol lives outside the selected subtree and is never visible on its own.
  const sprite = await open();
  const iconHtml = `<!doctype html><body style="margin:0">
    <svg style="display:none"><symbol id="tile" viewBox="0 0 100 80">
      <rect x="10" y="12" width="80" height="56" fill="#0567dc"/>
    </symbol></svg>
    <div id="icon" style="width:100px;height:80px">
      <svg width="100" height="80" style="display:block;pointer-events:none"><use href="#tile"/></svg>
    </div></body>`;
  const {created:[icons]} = await data('create_artboards',{projectId:sprite.projectId,
    artboards:[{title:'Shared sprite',width:300,height:200,kind:'fixed',html:iconHtml}]});
  await show(sprite,icons.id);
  const icon = await copy(await point(frame(icons.id),50/300,40/200),[[50,40],[4,4]]);
  assert.deepEqual([icon.width,icon.height,icon.pixels[0],icon.pixels[1][3]], [100,80,[5,103,220,255],0]);
  console.log('PASS SVG clipboard: shared sprite icon renders independently with transparent edges');

  for (const [title,width,height,label] of [
    ['pulse',1200,760,'248,560'],['petal',390,844,'Soft Collision'],['daymark',1280,820,'Daymark'],
    ['flux-poster',510,628,'FLUX'],['flux-pass',400,628,'Festival'],
  ]) {
    const p = await open();
    const html = await readFile(new URL(`../../examples/${title}.html`,import.meta.url),'utf8');
    const {created:[ab]} = await data('create_artboards',{projectId:p.projectId,
      artboards:[{title,kind:'fixed',width,height,html}]});
    const box = await show(p,ab.id);
    const {data:reference} = await send('Page.captureScreenshot',{format:'png',
      clip:{x:box.x,y:box.y,width:box.width,height:box.height,scale:1}});
    const svg = await copy(await point(header(ab.id)),[],reference);
    assert.deepEqual([svg.width,svg.height],[width,height],title);
    assert.ok(svg.text.includes(label),title+' should retain vector text');
    assert.ok(svg.error<12,`${title} SVG differs from original by ${svg.error.toFixed(2)} levels`);
    assert.deepEqual(await evaluate('window.errors'),[]);
    console.log(`PASS SVG clipboard: ${title} · ${width}×${height}, editable text, image error ${svg.error.toFixed(2)}/255`);
  }
  const combo = await open();
  const [one,two] = await combo.add('Left','Right');
  const base = await combo.read();
  await data('app_save_board', {project:{...base,
    artboards:base.artboards.map((b,i)=>({...b,x:480*i,y:0})),
    shapes:[{ id:'tile', kind:'rectangle', x:930,y:60,width:100,height:90,fill:'#0055cc',stroke:'#0055cc',strokeWidth:0 }],
  }});
  await show(combo,one.id);
  await frameBounds(frame(two.id));
  await press(await point(header(one.id)));
  await press(await point(header(two.id)),'left',8);
  await waitFor('document.querySelectorAll("[data-selection-member]").length===2');
  const both = await copy(await point(header(two.id)),[[440,120]]);
  assert.match(both.text,/Left/);
  assert.match(both.text,/Right/);
  assert.deepEqual([both.width,both.height,both.pixels[0][3]],[880,300,0]);
  await press(await point(ui.board('tile')),'left',8);
  await waitFor('document.querySelectorAll("[data-selection-member]").length===3');
  const combined = await copy(await point(ui.board('tile')),[[980,100]]);
  assert.match(combined.text,/Left/);
  assert.match(combined.text,/Right/);
  assert.deepEqual([combined.width,combined.height,combined.pixels[0]],[1030,300,[0,85,204,255]]);
  console.log('PASS SVG clipboard: two artboards, mixed canvas selection and relative positions');
  // Force a complex subtree, so rasterizing a parent cannot hide a broken
  // resource or quietly include a protected field in an otherwise valid copy.
  for (const [child,reason] of [
    ['<img src="https://example.invalid/missing.png" width="20" height="20">','Embed or repair missing images before copying.'],
    ['<input type="password" value="private">','Exclude password or file inputs before copying.'],
  ]) {
    const p = await open();
    const html = `<!doctype html><body style="margin:0"><section id="blocked" style="height:150px;filter:blur(1px);background:#4cd">Card${child}</section></body>`;
    const {created:[ab]} = await data('create_artboards',{projectId:p.projectId,
      artboards:[{title:'Unavailable content',width:300,height:200,kind:'fixed',html}]});
    await show(p,ab.id);
    await evaluate("window['text/plain']=window['image/svg+xml']='unchanged'");
    await trackSelection(ab.id);
    const area = await point(frame(ab.id),.8,.5);
    await press(area);
    await waitFor("window.selected?.includes('#blocked')");
    await press(area,'right');
    await menu('Copy as SVG');
    await waitFor(`window['text/plain']!=='unchanged' ||
      document.querySelector('span[role=status][title]')?.title===${JSON.stringify(reason)}`,20000);
    assert.deepEqual(await evaluate("[window['text/plain'],window['image/svg+xml']]"),['unchanged','unchanged']);
  }
  console.log('PASS SVG clipboard: complex selections with unavailable images or password fields rejected before clipboard commit');
  await size();
}
