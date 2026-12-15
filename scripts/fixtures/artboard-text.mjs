import assert from 'node:assert/strict';
import { withEmbeddedHost } from './embedded-host.mjs';

export async function testArtboardText(browser, url, artboardId) {
  const { send, evaluate, waitFor } = browser;
  const frame = `document.querySelector('[data-canvas-object="${artboardId}"] iframe')`;
  // Observe the same opaque-origin messages the editor receives. Real pointer and
  // keyboard input below must travel through the mounted canvas and focused frame.
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.testFrameEvents = [];
    let activeLoad;
    window.addEventListener('message', ({ source, data }) => {
      if (source !== ${frame}?.contentWindow) return;
      window.testFrameEvents.push(data);
      if (data.type === 'ready') {
        activeLoad = data.dc;
        window.testFrameSelection = undefined;
      } else if (data.dc === activeLoad && 'info' in data) {
        window.testFrameSelection = data.info;
      }
    });` });
  await send('Page.navigate', { url });
  await waitFor("window.testFrameEvents?.some(event => event.type === 'ready')");
  const latestInfo = 'window.testFrameSelection';
  async function click(x, y, count = 1) {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: count });
    }
  }
  async function key(key, code, virtualKey, modifiers = 0) {
    for (const type of ['keyDown', 'keyUp']) {
      await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: virtualKey, modifiers });
    }
  }
  // Let Chrome present the sandboxed frame's first surface before hit-testing it.
  const rect = await browser.frameBounds(frame);
  const x = Math.round(rect.left + rect.width * .45);
  const y = Math.round(rect.top + rect.height * .45);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await click(x, y);
  await waitFor(`${latestInfo}?.selector === '#title'`);
  await click(x, y);
  assert.equal(await evaluate(`${latestInfo}.editingText`), false);
  await click(x, y, 2);
  await waitFor(`${latestInfo}?.editingText`);
  await send('Input.insertText', { text: 'Edited title' });
  await key('Escape', 'Escape', 27);
  await waitFor(`${latestInfo}?.text === 'Edited title' && !${latestInfo}.editingText`);

  await key('t', 'KeyT', 84);
  const tool = 'document.querySelector(\'button[title="Add text (T)"]\')';
  await waitFor(`${tool}.getAttribute('aria-pressed') === 'true'`);
  await click(x, y);
  await waitFor(`${tool}.getAttribute('aria-pressed') === 'false' && ${latestInfo}?.text === 'Your text here' && ${latestInfo}.editingText`);
  await send('Input.insertText', { text: '你好' });
  await key('Escape', 'Escape', 27);
  await waitFor(`${latestInfo}?.text === '你好' && !${latestInfo}.editingText`);
  const textBox = await evaluate(`${latestInfo}.rect`);
  const textX = rect.left + (textBox.left + textBox.width * .35) * rect.width / 600;
  const textY = rect.top + (textBox.top + textBox.height / 2) * rect.height / 360;
  const dx = 56, dy = 26;
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: textX, y: textY });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: textX, y: textY, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: textX + dx, y: textY + dy, button: 'left', buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: textX + dx, y: textY + dy, button: 'left', buttons: 0, clickCount: 1 });
  await waitFor(`${latestInfo}?.text === '你好' && Math.abs(${latestInfo}.rect.left - ${textBox.left + dx * 600 / rect.width}) < 2`);
  assert.ok(Math.abs((await evaluate(`${latestInfo}.rect.top`)) - textBox.top - dy * 360 / rect.height) < 2);
  const body = await evaluate("window.testFrameEvents.filter(event => event.type === 'edited').at(-1).bodyHtml");
  assert.match(body, /<h1[^>]*>Edited title<div[^>]*>你好<\/div><\/h1>/);
  assert.equal(await evaluate("document.querySelectorAll('[data-canvas-heading]').length"), 0);
  await key('z', 'KeyZ', 90, 2);
  await waitFor(`${latestInfo}?.text === '你好' && Math.abs(${latestInfo}.rect.left - ${textBox.left}) < 2`);
  await key('z', 'KeyZ', 90, 2);
  await waitFor(`${latestInfo}?.text === 'Your text here' && !${latestInfo}.editingText`);
  await key('z', 'KeyZ', 90, 2);
  await waitFor(`${latestInfo} === null`);
  assert.equal(await evaluate("window.testFrameEvents.filter(e=>e.type==='ready').length"),1,'Text undo keeps the frame mounted');
  await send('Page.captureScreenshot');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await click(x, y);
  await waitFor(`${latestInfo}?.selector === '#title' && ${latestInfo}.outerHtml.endsWith('>Edited title</h1>')`);
  const original = await evaluate(`${latestInfo}.rect`);
  const edits = await evaluate("window.testFrameEvents.filter(e => e.type === 'edited').length");
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 25, y: y + 14, button: 'left', buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + 25, y: y + 14, button: 'left', buttons: 0, clickCount: 1 });
  await waitFor(`window.testFrameEvents.filter(e => e.type === 'edited').length === ${edits + 1}`);
  const moved = await evaluate(`${latestInfo}?.rect`);
  assert.ok(Math.abs(moved.left - original.left - 25 * 600 / rect.width) < 2);
  assert.ok(Math.abs(moved.top - original.top - 14 * 360 / rect.height) < 2);
  console.log('PASS artboard text: type in a new text box, leave editing, drag it, and undo its move independently of the text edit');
}

export async function testArtboardInteriorDrag(browser, url, source, destination) {
  const { send, evaluate, waitFor } = browser;
  const board = `document.querySelector('[data-canvas-object="${source}"]')`;
  const frame = board + ".querySelector('iframe')";
  const selected = board + ".querySelector(':scope > [data-resize-handle]')";
  const left = `parseFloat(${board}.style.left)`;
  const active = "document.querySelector('.canvas-viewport').hasAttribute('data-canvas-gesture')";
  await send('Page.navigate', { url });
  await waitFor(`Boolean(${board}?.querySelector('iframe'))`);
  const original = await browser.frameBounds(frame);
  const other = await browser.frameBounds(`document.querySelector('[data-canvas-object="${destination}"] iframe')`);
  const header = await browser.frameBounds(board + ".querySelector(':scope > .cursor-move')");
  const title = { x: original.x + original.width / 6, y: original.y + original.height / 8 };
  const boardTitle = { x: header.x + 30, y: header.y + header.height / 2 };
  const far = { x: other.x + other.width / 3, y: other.y + other.height / 2 };
  const mouse = (type, p) => send('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const click = async p => { await mouse('mousePressed', p); await mouse('mouseReleased', p); };
  const undo = async () => {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {
      type, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
  };
  const initialX = await evaluate(left);
  await click(boardTitle);
  await waitFor(`!!(${selected})`);
  const boardOutline = `getComputedStyle(${board}.querySelector(':scope > .relative.overflow-hidden')).outlineColor`;
  const selectedOutline = await evaluate(boardOutline);
  await evaluate(`window.insideSelection = null; window.insideEdits = []; window.addEventListener('message', e => {
    if (e.source !== ${frame}?.contentWindow) return;
    if (e.data.type === 'select') window.insideSelection = e.data.info?.selector;
    if (e.data.type === 'edited') window.insideEdits.push(e.data.info);
  });`);
  // A short first move within the source and a first move straight across to another
  // iframe must each produce exactly one undoable board drag.
  for (const shortFirst of [true, false]) {
    assert.equal(await evaluate(`document.elementFromPoint(${far.x}, ${far.y})?.tagName`), 'IFRAME');
    await mouse('mousePressed', boardTitle);
    if (shortFirst) {
      await mouse('mouseMoved', {x: boardTitle.x + 16, y: boardTitle.y + 12});
      await waitFor(`${left} > ${initialX} + 4`);
    }
    await mouse('mouseMoved', far);
    await mouse('mouseReleased', far);
    const dx = (far.x - boardTitle.x) * 360 / original.width;
    await waitFor(`Math.abs(${left} - ${initialX + dx}) < 2 && !${active} && !!(${selected})`);
    assert.equal(await evaluate('window.insideSelection ?? null'), null);
    await undo();
    await waitFor(`Math.abs(${left} - ${initialX}) < 1`);
    await browser.frameBounds(frame);
  }
  assert.equal(await evaluate('window.insideEdits.length'), 0);
  await mouse('mousePressed', title);
  await mouse('mouseMoved', far);
  await mouse('mouseReleased', far);
  await waitFor(`window.insideEdits.length === 1 && !(${selected})`);
  assert.equal(await evaluate('window.insideEdits[0].selector'), '#clip-title');
  const moved = await evaluate('window.insideEdits[0].rect');
  assert.ok(Math.abs(moved.left - 20 - (far.x - title.x) * 360 / original.width) < 2);
  assert.equal(await evaluate(left), initialX);
  await undo();
  await browser.frameBounds(frame);
  await click(title);
  await waitFor(`window.insideSelection === '#clip-title' && !(${selected})`);
  assert.notEqual(await evaluate(boardOutline), selectedOutline, 'only the selected heading keeps the blue outline');
  console.log('PASS artboard interior: drag heading directly, drag whole board by its title across another iframe, and undo each separately');
}

export async function testHostedElementDrag(browser, tool, blank) {
  const projectId = 'hosted-element-drag-fixture';
  await tool('app_save_board', { project: { ...blank, id: projectId, canvasTitle: 'Nested edits' } });
  const width = 600, height = 400;
  const html = `<!doctype html><style>
    * { box-sizing: border-box; } body { margin: 0; font: 18px/1.4 system-ui; } main { padding: 24px; }
    h1 { margin: 0; } #description { width: 185px; } #description strong { font-weight: 900; }
    #actions, #swatches { display: flex; gap: 16px; } button { padding: 8px 20px; }
    #task { flex: 1; min-width: 0; }
    #cards { display: grid; grid-template-columns: repeat(2, 1fr); gap: 24px; margin-top: 18px; }
    article { border: 1px solid #979797; padding: 14px 14px 22px; } h2 { margin: 0 0 28px; }
    #swatches div { width: 16px; height: 16px; background: #b53c23; }
  </style><main><h1 id="title">Layout and interaction</h1>
    <p id="description">Test a <strong>long inline phrase across several lines</strong> inside its paragraph.</p>
    <div id="actions"><button id="test-button" onclick="this.textContent = 'Pressed'"><span>Test interaction</span></button><input id="task" placeholder="Add a task"></div>
    <section id="cards"><article id="card"><h2 id="card-title">First card</h2><div id="swatches"><div></div><div></div></div></article>
    <article id="sibling"><h2>Second card</h2></article></section></main>`;
  const created = await tool('create_artboards', { projectId, artboards: [{ title: 'Nested HTML', fileName: 'nested.html', width, height, kind: 'fixed', html }] });
  const artboardId = created.structuredContent.created[0].id;
  const app = "document.querySelector('iframe').contentWindow";
  const board = `${app}.document.querySelector('[data-canvas-object="${artboardId}"]')`;
  const frame = `${board}?.querySelector('iframe')`;
  const selectedBoard = `Boolean(${board}?.querySelector(':scope > [data-resize-handle]'))`;
  const boardPosition = `[${board}.style.left, ${board}.style.top]`;
  const { send, evaluate, waitFor } = browser;
  const keys = async (key, code, windowsVirtualKeyCode, modifiers = 0) => {
    for (const type of ['keyDown', 'keyUp']) {
      await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers });
    }
  };
  const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', {
    type, x, y, buttons, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1,
  });
  const read = async () => (await tool('read_artboard', { projectId, artboardId })).structuredContent;
  const awaitSave = async (previous, action) => {
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline) {
      const saved = await read();
      if (saved.htmlVersion !== previous.htmlVersion) {
        return saved;
      }
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    throw new Error('The embedded editor did not save after ' + action);
  };
  // The bundled MCP App and the sandboxed artboard each run in their own iframe.
  // Drive the editor with browser pointer input while observing the actual artboard DOM.
  await withEmbeddedHost(async host => {
    // Keep the desktop fixture independent of headless Chrome's window defaults.
    // The entry/join suites exercise narrow, collapsed and expanded sidebars.
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 820, deviceScaleFactor: 1, mobile: false });
    let generation = 0;
    const open = async () => {
      const url = host + '/?editTest&load=' + (++generation);
      await send('Page.navigate', { url });
      await waitFor(`location.href === ${JSON.stringify(url)} && window.fixture?.ready`);
      await evaluate(`${app}.dragReports = []; ${app}.frameReady = false; ${app}.lastSelection = null; ${app}.addEventListener('message', e => {
        if (e.source !== ${frame}?.contentWindow) return;
        if (e.data.type === 'ready') ${app}.frameReady = true;
        if (e.data.type === 'select') ${app}.lastSelection = e.data.info?.selector;
        if (e.data.type === 'edited') ${app}.dragReports.push(e.data.info);
      }); window.fixture.open(${JSON.stringify(projectId)});`);
      await waitFor(`Boolean(${frame}?.srcdoc) && ${selectedBoard} && ${app}.frameReady`);
      return browser.frameBounds(frame);
    };
    async function expectDrag(selector, x, y) {
      try {
        await waitFor(`${app}.dragReports.length === 1`);
      } catch (err) {
        const state = await evaluate(`(() => {
          const hit = ${app}.document.elementFromPoint(${x}, ${y});
          return {selected:${app}.lastSelection, frameReady:${app}.frameReady,
            reports:${app}.dragReports.length, hit:hit?.tagName, label:hit?.getAttribute('aria-label'),
            frame:${frame}?.getBoundingClientRect().toJSON()};
        })()`);
        throw new Error(`Drag ${selector} at ${x},${y} failed: ${JSON.stringify(state)}. ${err.message}`);
      }
    }
    async function measure(selectors) {
      const { result } = await send('Runtime.evaluate', { expression: frame });
      const { node } = await send('DOM.describeNode', { objectId: result.objectId });
      const { targetInfos } = await browser.call('Target.getTargets', { filter: [{ type: 'iframe' }] });
      const target = targetInfos.find(item => item.targetId === node.frameId);
      const expression = `${JSON.stringify(selectors)}.map(selector => Array.from(document.querySelector(selector).getClientRects(), r => r.toJSON()))`;
      const params = { expression, returnByValue: true };
      if (target) {
        const { sessionId } = await browser.call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
        try {
          return (await browser.call('Runtime.evaluate', params, sessionId)).result.value;
        } finally {
          await browser.call('Target.detachFromTarget', { sessionId });
        }
      }
      const { executionContextId } = await send('Page.createIsolatedWorld', { frameId: node.frameId });
      return (await send('Runtime.evaluate', { ...params, contextId: executionContextId })).result.value;
    }
    const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 2, message + ': ' + actual + ' instead of ' + expected);
    const cases = [['#title', .25, .5], ['#description', .95, .15], ['#description strong', .3, .5],
      ['#test-button', .5, .5], ['#task', .55, .5], ['#card', .5, .91], ['#card-title', .4, .5], ['#swatches div:first-child', .5, .5]];
    const selectors = [...cases.map(([selector]) => selector), '#sibling'];
    await open();
    const originalBoxes = await measure(selectors);
    const originalPosition = await evaluate(boardPosition);
    const original = await read();
    for (const [selector, fractionX, fractionY] of cases) {
      const frameRect = await open();
      const zoom = frameRect.width / width;
      const [before] = await measure([selector]);
      const bounds = before[0];
      const x = frameRect.left + (bounds.left + bounds.width * fractionX) * zoom;
      const y = frameRect.top + (bounds.top + bounds.height * fractionY) * zoom;
      const dx = 35, dy = 20;
      const previous = await read();
      if (selector === '#test-button' || selector === '#card-title') {
        const choose = selector === '#card-title' ? '#card' : selector;
        const [[parent]] = await measure([choose]);
        const selectX = frameRect.left + (parent.left + parent.width / 2) * zoom;
        const selectY = frameRect.top + (parent.top + parent.height * (choose === '#card' ? .91 : .5)) * zoom;
        await mouse('mouseMoved', selectX, selectY, 0);
        await mouse('mousePressed', selectX, selectY, 1);
        await mouse('mouseReleased', selectX, selectY, 0);
        await waitFor(`${app}.lastSelection === ${JSON.stringify(choose)} && !(${selectedBoard})`);
        await browser.frameBounds(frame);
      }
      await mouse('mouseMoved', x, y, 0);
      await mouse('mousePressed', x, y, 1);
      await mouse('mouseMoved', x + dx * zoom, y + dy * zoom, 1);
      await mouse('mouseReleased', x + dx * zoom, y + dy * zoom, 0);
      await expectDrag(selector, x, y);
      assert.equal(await evaluate(selectedBoard), false, selector + ' replaces the initial artboard selection');
      assert.deepEqual(await evaluate(boardPosition), originalPosition);
      if (selector === '#test-button' || selector === '#card-title') {
        assert.equal(await evaluate(`${app}.dragReports[0].selector`), selector);
      }
      const saved = await awaitSave(previous, 'dragging ' + selector);
      const [moved, sibling] = await measure([selector, '#sibling']);
      assert.equal(moved.length, before.length, selector + ' preserves inline line breaks');
      for (const [i, rect] of moved.entries()) {
        near(rect.x - before[i].x, dx, selector + ' moves horizontally');
        near(rect.y - before[i].y, dy, selector + ' moves vertically');
        near(rect.width, before[i].width, selector + ' keeps the width');
      }
      let lastEdit = saved;
      let box = moved[0];
      const resizeHistory = [saved.html];
      if (selector === '#title' || selector === '#task' || selector === '#card') {
        for (const [edge, deltaX, deltaY] of [['left', -15, 5], ['right', 18, 5], ['top', 4, -12], ['bottom', 4, 11]]) {
          const handle = `${board}.querySelector('[aria-label="Resize from ${edge}"]')`;
          await waitFor(`Boolean(${handle})`);
          const bounds = await browser.frameBounds(handle);
          const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
          await mouse('mouseMoved', x, y, 0);
          await mouse('mousePressed', x, y, 1);
          await mouse('mouseMoved', x + deltaX * zoom, y + deltaY * zoom, 1);
          await mouse('mouseReleased', x + deltaX * zoom, y + deltaY * zoom, 0);
          lastEdit = await awaitSave(lastEdit, 'resizing ' + selector + ' from ' + edge);
          resizeHistory.push(lastEdit.html);
          const previous = box;
          [[box]] = await measure([selector]);
          if (edge === 'left' || edge === 'right') {
            near(box.width - previous.width, Math.abs(deltaX), edge + ' changes width');
            near(box.height, previous.height, edge + ' keeps height');
            near(box[edge === 'left' ? 'right' : 'left'], previous[edge === 'left' ? 'right' : 'left'], edge + ' anchors the opposite edge');
          } else {
            near(box.height - previous.height, Math.abs(deltaY), edge + ' changes height');
            near(box.width, previous.width, edge + ' keeps width');
            near(box[edge === 'top' ? 'bottom' : 'top'], previous[edge === 'top' ? 'bottom' : 'top'], edge + ' anchors the opposite edge');
          }
        }
      }
      assert.deepEqual(sibling, originalBoxes.at(-1), 'The neighbouring grid card stays in place');
      // Keep the keyboard shortcut inside the app, as when its desktop panel has focus.
      await evaluate(`${app}.focus(); ${app}.document.activeElement?.blur()`);
      if (lastEdit !== saved) {
        for (let step = 0; step < 4; step++) {
          await keys('z', 'KeyZ', 90, 2);
          lastEdit = await awaitSave(lastEdit, 'undoing resize of ' + selector);
          assert.equal(lastEdit.html, resizeHistory.at(-2 - step), 'One undo restores only the last edge change');
        }
        assert.equal(lastEdit.html, saved.html, 'Undo resize leaves the original move in place');
      }
      await keys('z', 'KeyZ', 90, 2);
      const undone = await awaitSave(lastEdit, 'undoing ' + selector);
      await open();
      assert.deepEqual(await measure(selectors), originalBoxes, selector + ' returns to its original position after one undo');
      assert.ok(undone.html.includes('id="test-button" onclick="this.textContent = \'Pressed\'"'), 'Authored button interaction survives the edit');
      assert.ok(!/translate\(/.test(undone.html), 'No drag translation persisted after undo');
    }
    const last = await read();
    assert.equal(last.html, original.html);
    const frameRect = await open();
    const [[swatch]] = await measure(['#swatches div:first-child']);
    const zoom = frameRect.width / width;
    const x = frameRect.left + (swatch.x + swatch.width / 2) * zoom;
    const y = frameRect.top + (swatch.y + swatch.height / 2) * zoom;
    await mouse('mouseMoved', x, y, 0);
    await mouse('mousePressed', x, y, 1);
    await mouse('mouseReleased', x, y, 0);
    await waitFor(`${app}.lastSelection?.endsWith('div:nth-of-type(1)') && !(${selectedBoard})`);
    await browser.frameBounds(frame);
    await mouse('mousePressed', x, y, 1);
    await mouse('mouseMoved', x + 25 * zoom, y + 13 * zoom, 1);
    await mouse('mouseReleased', x + 25 * zoom, y + 13 * zoom, 0);
    await expectDrag('selected swatch', x, y);
    const saved = await awaitSave(last, 'dragging an already selected swatch');
    await open();
    const [[reopened]] = await measure(['#swatches div:first-child']);
    near(reopened.x - swatch.x, 25, 'Selected swatch persists after reopening');
    near(reopened.y - swatch.y, 13, 'Selected swatch persists after reopening');
    assert.equal((await read()).htmlVersion, saved.htmlVersion);
    await send('Emulation.clearDeviceMetricsOverride');
  }, tool);
  console.log('PASS embedded element editing: first drag, nested selection, all four resize edges after moving, separate undo and reopen');
}
