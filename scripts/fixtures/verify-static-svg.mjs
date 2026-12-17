import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';

// npm run test:canvas -- staticSvg
export async function testStaticSvg({ tool, ui }) {
  async function copy(html, selector) {
    const result = await tool('app_export_artboard', {
      format: 'svg', destination: 'clipboard', fileName: 'static.html',
      html: '<!doctype html><body style="margin:0">' + html, width: 180, height: 120, selector, scale: 2,
    });
    const { data, mimeType } = result.structuredContent;
    assert.equal(mimeType, 'image/svg+xml');
    return Buffer.from(data, 'base64').toString();
  }
  const simple = await copy('<h1>Title</h1>');
  assert.match(simple, /<text[^>]*>Title<\/text>/);
  assert.doesNotMatch(simple, /<image|data-dc-raster/);

  // Overlapping siblings must disappear. A script changing the color must remain inert.
  const clipped = '<div id="shape" style="margin:12px;width:48px;height:24px;background:lime;clip-path:circle(10px)"></div>';
  const svg = await copy(clipped +
    '<div style="position:absolute;inset:0;background:blue"><input type="password"></div>' +
    '<script>document.querySelector("#shape").style.background="red"</script>', '#shape');
  assert.match(svg, /<svg [^>]*width="48" height="24" viewBox="0 0 48 24" data-dc-raster="full"/);
  assert.doesNotMatch(svg, /<script|foreignObject|password|onclick/i);
  const png = svg.match(/<image [^>]*href="data:image\/png;base64,([a-zA-Z0-9+/=]+)"/)?.[1];
  assert.ok(png);
  const { result } = await ui.send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: `(async () => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob("${png}"), c => c.charCodeAt(0))], {type:"image/png"}));
    const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
    ctx.drawImage(image, 0, 0);
    return [image.width, image.height, ctx.getImageData(1,1,1,1).data[3], ...ctx.getImageData(48,24,1,1).data];
  })()` });
  assert.deepEqual(result.value, [96, 48, 0, 0, 255, 0, 255]);
  const overhang = '<div style="width:240px;height:340px;background:#aaa;box-shadow:0 2px 6px #666"></div>';
  const board = await copy('<style>body{overflow:hidden}</style>' + overhang + '<iframe hidden></iframe>');
  assert.match(board, /viewBox="0 0 180 120" data-dc-raster="full"/);
  const longPage = '<style>html{overflow-x:clip}</style>' + overhang;
  assert.match(await copy(longPage), /viewBox="0 0 180 340"/);
  const pngSize = async html => {
    const result = await tool('app_export_artboard', {
      format:'png', destination:'clipboard', fileName:'bounds.html', width:180, height:120, scale:1,
      html:'<!doctype html><body style="margin:0">' + html,
    });
    const image = Buffer.from(result.structuredContent.data, 'base64');
    return [image.readUInt32BE(16), image.readUInt32BE(20)];
  };
  assert.deepEqual(await pngSize(longPage), [180,340]);
  assert.deepEqual(await pngSize('<style>body{overflow:hidden}</style>' + overhang), [180,120]);
  await assert.rejects(copy('<input type="password" value="secret">'), /密码/);
  await assert.rejects(copy('<iframe srcdoc="<p>Embedded</p>"></iframe>'), /嵌入内容/);
  await assert.rejects(copy('<canvas></canvas>'), /嵌入内容/);
  await assert.rejects(copy('<div id="a" style="opacity:0">Hidden</div>', '#a'), /没有可导出的尺寸/);
  await assert.rejects(copy('<img src="data:image/png;base64,AAAA">'), /图片未能加载/);

  let requests = 0;
  const server = createServer((_req, res) => { requests++; res.writeHead(404).end(); });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/missing.png';
    await assert.rejects(copy('<img src="' + url + '">'), /图片未能加载/);
    await assert.rejects(copy('<input type="image" src="' + url + '">'), /图片未能加载/);
    await assert.rejects(copy('<svg><use href="' + url + '#icon"/></svg>'), /图片未能加载/);
    await assert.rejects(copy('<div style="height:30px;background:url(' + url + ')"></div>'), /图片未能加载/);
    assert.equal(requests, 0);
  } finally {
    server.close();
  }
  console.log('PASS static SVG: vector text, transparent 2× clip, full board, inert scripts, no remote requests, missing and sensitive content rejected');
}
