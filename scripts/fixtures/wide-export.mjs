import assert from 'node:assert/strict';

export async function testWideExport({ ui, data, tool }) {
  const html = '<!doctype html><style>body{margin:0;background:red}@media(min-width:3900px){body{background:lime}}</style><body></body>';
  for (const width of [3840, 3841, 4000]) for (const scale of [1, 2]) {
    const png = await data('app_export_artboard', { format:'png', fileName:'wide', html,
      width, height:240, scale, destination:'clipboard' });
    const sample = await ui.send('Runtime.evaluate', { awaitPromise:true, returnByValue:true, expression:`(async () => {
      const blob = new Blob([Uint8Array.from(atob("${png.data}"), c => c.charCodeAt(0))], { type:'image/png' });
      const image = await createImageBitmap(blob);
      const ctx = new OffscreenCanvas(1, 1).getContext('2d');
      ctx.drawImage(image, -50, -50);
      return [image.width, image.height, ...ctx.getImageData(0,0,1,1).data];
    })()` });
    assert.deepEqual(sample.result.value, [width * scale, 240 * scale, ...(width >= 3900 ? [0,255,0] : [255,0,0]), 255]);
  }
  const oversized = await tool('app_export_artboard', { format:'png', fileName:'huge', html,
    width:16385, height:240, scale:1, destination:'clipboard' }).catch(error => error);
  assert.match(oversized.message, /16384/);
  console.log('PASS 3840, 3841 and 4000 px at 1× and 2× retain the CSS viewport and breakpoint colors');
}
