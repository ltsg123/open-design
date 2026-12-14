import assert from 'node:assert/strict';
import { chromeExecutable as chrome, openChromePage } from './fixtures/chrome-page.mjs';
import { testPrototypeReset } from './fixtures/prototype-reset.mjs';
import { testVisualFidelity } from './fixtures/visual-fidelity.mjs';
import { testEmbeddedHost } from './fixtures/embedded-host.mjs';
import { testReleaseNoticeHost } from './fixtures/release-notice.mjs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

if (!chrome) {
  console.log('SKIP frame interactions: install Chromium or set CHROME_PATH to run these checks');
  process.exit(0);
}

const dir = mkdtempSync(path.join(os.tmpdir(), 'dc-frame-test-'));
let browser;
try {
  await build({
    entryPoints: [fileURLToPath(new URL('./fixtures/frame-interactions.js', import.meta.url))],
    bundle: true,
    outfile: path.join(dir, 'fixture.js'),
  });
  const page = path.join(dir, 'index.html');
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>
    body { font: 16px/1.45 Arial; } section,article { max-width: 360px; transform: scale(.9) rotate(2deg); }
    p { margin: 7px 0; } #first { font-size: 19px; }
  </style><script defer src="fixture.js"></script>
  <section><p id="first" style="color: red">First</p><p>Following sibling</p></section>
  <article><p id="second">Second<br>line</p><p id="following">Another sibling</p></article>
  <output id="result">pending</output>`);
  browser = await openChromePage(chrome, path.join(dir, 'profile'));
  await browser.send('Page.navigate', { url: pathToFileURL(page).href });
  const result = await browser.waitFor("document.querySelector('#result')?.textContent?.replace(/^pending$/, '')");
  assert.equal(result, 'passed', `Frame interaction regression: ${result}`);
  console.log('PASS frame interactions: selection, groups, layout, scale, locks and serialization');

  await build({
    entryPoints: [fileURLToPath(new URL('./fixtures/scale-drag.jsx', import.meta.url))],
    bundle: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    outfile: path.join(dir, 'scale-drag.js'),
  });
  const dragPage = path.join(dir, 'drag.html');
  writeFileSync(dragPage, '<!doctype html><meta charset="utf-8"><style>iframe{display:block;border:0;width:100%;height:100%}</style><div id="root"></div><script src="scale-drag.js"></script>');
  await browser.send('Page.navigate', { url: pathToFileURL(dragPage).href });
  await browser.waitFor("document.querySelector('#element-scale')?.value === '100%'");
  const handle = `document.querySelector('[aria-label="Scale from right"]').getBoundingClientRect()`;
  const handleBox = await browser.frameBounds(`document.querySelector('[aria-label="Scale from right"]')`);
  const x = handleBox.x + handleBox.width / 2, y = handleBox.y + handleBox.height / 2;
  const mouse = (type, dx, buttons) => browser.send('Input.dispatchMouseEvent', {
    type, x: x + dx, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1,
  });
  // Move off the handle over the opaque-origin iframe at 75% zoom. The frame's
  // original 200px box is 150 screen pixels wide, so 75px of travel must yield 150%.
  await mouse('mouseMoved', 0, 0);
  await mouse('mousePressed', 0, 1);
  await mouse('mouseMoved', 30, 1);
  await browser.waitFor("document.querySelector('#element-scale')?.value === '120%'");
  await mouse('mouseReleased', 75, 0);
  await browser.waitFor("document.querySelector('#element-scale')?.value === '150%'");
  const finalX = await browser.waitFor(`(r => Math.abs(r.left + r.width / 2 - ${x + 75}) < 0.1)(${handle})`);
  assert.equal(finalX, true);
  console.log('PASS real pointer drag across sandboxed frame: live preview and release position');
  await browser.send('Page.navigate', { url: pathToFileURL(dragPage).href + '?direct' });
  await browser.waitFor("document.querySelector('iframe')?.srcdoc.includes('id=\"target\"')");
  const bounds = await browser.frameBounds("document.querySelector('iframe')");
  const point = (type, x, y, buttons) => browser.send('Input.dispatchMouseEvent', {
    type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1,
  });
  const output = "document.querySelector('output')";
  const selected = `JSON.parse(${output}.textContent || 'null')`;
  const coord = (x, y) => [bounds.x + x * .75, bounds.y + y * .75];
  const clickAt = async xy => {
    await point('mouseMoved', ...xy, 0);
    await point('mousePressed', ...xy, 1);
    await point('mouseReleased', ...xy, 0);
  };
  const drag = async (start, end) => {
    await point('mouseMoved', ...start, 0);
    await point('mousePressed', ...start, 1);
    await point('mouseMoved', ...end, 1);
    await point('mouseReleased', ...end, 0);
  };
  for (const [id, xy] of [['#target', [100, 100]], ['#relative', [145, 181]], ['#positioned', [385, 227]]]) {
    const start = coord(...xy);
    await clickAt(start);
    await browser.waitFor(`${output}.dataset.selector === '${id}'`);
    const before = await browser.evaluate(selected);
    const changes = Number(await browser.evaluate(`${output}.dataset.changes`));
    await drag(start, coord(xy[0] + 70, xy[1] + 13));
    await browser.waitFor(`Number(${output}.dataset.changes) === ${changes + 1}`);
    const after = await browser.evaluate(selected);
    assert.ok(Math.abs(after.left - before.left - 70) < 1, id + ' follows the pointer horizontally');
    assert.ok(Math.abs(after.top - before.top - 13) < 1, id + ' follows the pointer vertically');
    assert.equal(after.width, before.width, id + ' keeps its width');
    assert.equal(after.height, before.height, id + ' keeps its height');
  }
  const movedHeading = coord(170, 113);
  await clickAt(movedHeading);
  await browser.waitFor(`${output}.dataset.selector === '#target'`);
  const pressKey = async (key, modifiers = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await browser.send('Input.dispatchKeyEvent', { type, key, modifiers });
    }
  };
  await pressKey('Tab');
  await browser.waitFor(`${output}.dataset.selector === '#relative'`);
  await pressKey('Tab', 8);
  await browser.waitFor(`${output}.dataset.selector === '#target'`);
  await pressKey('Enter');
  await browser.waitFor(`${output}.dataset.editing === 'true'`);
  await pressKey('Escape');
  await browser.waitFor(`${output}.dataset.editing === 'false'`);
  const geometry = await browser.evaluate(selected);
  const corner = await browser.frameBounds(`document.querySelector('[aria-label="Bottom right selection corner"]')`);
  const cornerCenter = [corner.x + corner.width / 2, corner.y + corner.height / 2];
  await drag(cornerCenter, [cornerCenter[0] + 30, cornerCenter[1] + 15]);
  assert.deepEqual(await browser.evaluate(selected), geometry);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await browser.send('Input.dispatchMouseEvent', { type, x: cornerCenter[0], y: cornerCenter[1], button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
  }
  await browser.waitFor(`${output}.dataset.elementMenu === 'true'`);
  const changes = await browser.evaluate(`${output}.dataset.changes`);
  await point('mousePressed', ...movedHeading, 1);
  await point('mouseMoved', movedHeading[0] + 27, movedHeading[1] + 10, 1);
  await browser.waitFor(`(${selected}).left > ${geometry.left} + 20`);
  await pressKey('Escape');
  await point('mouseReleased', movedHeading[0] + 27, movedHeading[1] + 10, 0);
  await browser.waitFor(`Math.abs((${selected}).left - ${geometry.left}) < 1`);
  assert.equal(await browser.evaluate(`${output}.dataset.changes`), changes);
  console.log('PASS normal selection: static, relative and absolute headings move at zoom, Escape restores position and corners keep the original size');
  await testEmbeddedHost(browser);
  await testReleaseNoticeHost(browser);
  await testPrototypeReset(browser);
  await testVisualFidelity(browser, dir);
} finally {
  await browser?.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
