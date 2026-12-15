import assert from 'node:assert/strict';
import { withEmbeddedHost } from './embedded-host.mjs';

export async function testPrototypeReset(browser) {
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0}button{width:100vw;height:100vh}</style>
    <button onclick="this.textContent='Booked';parent.postMessage({booking:'booked'},'*')">Edited reservation</button>
    <script>parent.postMessage({booking:'initial'},'*')</script>`;
  const board = {
    id: 'reset-board', title: 'Reservation', fileName: 'reserve.html', x: 0, y: 0, width: 360, height: 360,
    html, originalHtml: html.replace('Edited reservation', 'Original reservation'), borderRadius: 18, lineCount: 3,
    tweaks: { spacing: 1.3, corners: 16 }, tweakControls: [
      { key: 'spacing', label: 'Spacing', editor: 'float', min: 0.5, max: 2, default: 1.1 },
      { key: 'corners', label: 'Corners', editor: 'int', min: 0, max: 30, default: 8 },
    ],
  };
  const project = { id: 'reset-fixture', title: 'Reset fixture', canvasTitle: 'Reset fixture', revision: 1,
    folder: 'design', designSystem: '', artboards: [board], stickyNotes: [], headings: [], comments: [] };
  const canvas = "document.querySelector('iframe').contentDocument";
  const frame = canvas + '.querySelector(\'iframe[title="Artboard"]\')';
  const button = name => `Array.from(${canvas}.querySelectorAll('button')).find(b => b.textContent.trim() === ${JSON.stringify(name)})`;
  async function press(x, y) {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await browser.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left',
        buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
    }
  }
  async function click(selector) {
    await browser.waitFor(`Boolean(${selector})`);
    const rect = await browser.frameBounds(`(${selector})`);
    await press(rect.x + rect.width / 2, rect.y + rect.height / 2);
  }
  await withEmbeddedHost(async host => {
    await browser.send('Page.navigate', { url: host + '/?exportTest' });
    await browser.waitFor('window.fixture?.ready');
    await browser.evaluate("window.fixture.open('reset-fixture')");
    await browser.waitFor(`${canvas}?.querySelector('iframe[title="Artboard"]')?.srcdoc.includes('Edited reservation')`);
    await browser.evaluate(`window.booking = []; ${canvas}.defaultView.addEventListener('message', e => {
      if (e.source === ${frame}?.contentWindow && e.data?.booking) window.booking.push(e.data.booking);
    })`);
    await click(`${canvas}.querySelector('button[title="Tweaks · Reservation"]')`);
    const spacing = `${canvas}.querySelector('input[type=range][aria-label=Spacing]')`;
    const resetSpacing = `${canvas}.querySelector('button[aria-label="Reset Spacing"]')`;
    await browser.waitFor(`Boolean(${resetSpacing})`);
    // Focus reveals the same row action as hover, without shifting the other fields.
    await browser.evaluate(`(${spacing}).focus()`);
    await click(resetSpacing);
    await browser.waitFor(`(${spacing}).value === '1.1' && !(${resetSpacing})`);
    assert.equal(await browser.evaluate(`${canvas}.querySelector('input[type=range][aria-label=Corners]').value`), '16');
    await click(`${canvas}.querySelector('button[title="Collapse inspector"]')`);
    for (const mode of ['Play on canvas', 'Play full screen']) {
      await click(button('PLAY'));
      await click(button(mode));
      await browser.waitFor("window.booking.at(-1) === 'initial'");
      const rect = await browser.frameBounds(frame);
      await press(rect.x + rect.width / 2, rect.y + Math.min(120, rect.height / 2));
      await browser.waitFor("window.booking.at(-1) === 'booked'");
      const reset = mode === 'Play on canvas' ? 'Reset prototype · Reservation' : 'Reset prototype';
      await click(`${canvas}.querySelector('button[title="${reset}"]')`);
      await browser.waitFor("window.booking.at(-1) === 'initial'");
      assert.ok(await browser.evaluate(`${frame}.srcdoc.includes('Edited reservation')`));
      if (mode === 'Play on canvas') await click(button('EDIT'));
    }
  }, async name => ({ content: [], structuredContent: name === 'app_get_board' ? { project, projects: [] } : { revision: 1 } }));
  console.log('PASS independent Tweak reset and prototype reset: book and restart in canvas and focused play with authored edits intact');
}
