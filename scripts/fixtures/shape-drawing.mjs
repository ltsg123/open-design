import assert from 'node:assert/strict';

/** Measure the painted geometry in screen space across real pointer and keyboard gestures. */
export async function testShapeDrawing(browser, browserUrl, tool, blank) {
  const projectId = 'shape-drawing-fixture';
  const saved = await tool('app_save_board', { project: { ...blank, id: projectId, canvasTitle: 'Line drawing',
    headings: [{ id: 'drawing-title', kind: 'text', text: 'Drawing test', x: 0, y: 0, size: 'sm' }] } });
  assert.ok(saved.structuredContent.ok);
  const url = new URL(browserUrl);
  url.searchParams.set('project', projectId);
  url.searchParams.delete('panel');
  const { send, evaluate, waitFor } = browser;
  await send('Page.navigate', { url: url.href });
  await waitFor("!!document.querySelector('[data-canvas-heading=drawing-title]')");
  await browser.frameBounds("document.querySelector('[data-canvas-heading=drawing-title]')");
  const view = await browser.frameBounds("document.querySelector('.canvas-viewport')");
  const at = (fx, fy) => ({ x: Math.round(view.x + view.width * fx), y: Math.round(view.y + view.height * fy) });
  const pointer = (type, point, modifiers = 0) => send('Input.dispatchMouseEvent', { type, ...point,
    button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, modifiers });
  const key = async (name, code, keyCode, modifiers = 0) => {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {
      type, key: name, code, modifiers, windowsVirtualKeyCode: keyCode });
  };
  const clickControl = async expression => {
    await waitFor(`Boolean(${expression})`);
    await evaluate(`(${expression}).scrollIntoView({ block: "nearest" })`);
    const rect = await browser.frameBounds(expression);
    const p = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    await pointer('mousePressed', p);
    await pointer('mouseReleased', p);
  };
  const selectTool = async kind => {
    await clickControl("document.querySelector('button[title^=\"Shapes\"]')");
    await clickControl(`Array.from(document.querySelectorAll('button')).find(b => b.firstElementChild?.textContent === '${kind}')`);
  };
  const undo = () => key('z', 'KeyZ', 90, 2);
  const committed = '[data-canvas-object] [data-line-shaft]';
  const preview = '[data-line-preview] [data-line-shaft]';
  const noLines = () => waitFor(`!document.querySelector('${committed}')`);
  const screenPoints = async selector => {
    await waitFor(`Boolean(document.querySelector('${selector}'))`);
    return evaluate(`(() => {
      const line = document.querySelector('${selector}');
      return [0, line.getTotalLength()].map(length => {
        const p = line.getPointAtLength(length).matrixTransform(line.getScreenCTM());
        return { x: p.x, y: p.y };
      });
    })()`);
  };
  const closeTo = (actual, expected, label) => {
    for (const [i, point] of actual.entries()) assert.ok(Math.hypot(point.x - expected[i].x, point.y - expected[i].y) < 1.5,
      `${label}, endpoint ${i}: got ${JSON.stringify(point)}, expected ${JSON.stringify(expected[i])}`);
  };
  // Renderer coordinates come from the SVG geometry, including its transform,
  // rather than the bounding rectangle, which cannot identify the arrow's tip.
  const draw = async (kind, start, end) => {
    await selectTool(kind);
    await pointer('mousePressed', start);
    await pointer('mouseMoved', end);
    closeTo(await screenPoints(preview), [start, end], kind + ' preview');
    await pointer('mouseReleased', end);
    await waitFor(`!document.querySelector('[data-line-preview]')`);
    closeTo(await screenPoints(committed), [start, end], kind + ' after release');
    assert.equal(await evaluate("document.querySelectorAll('[data-line-endpoint]').length"), 2, 'Two endpoint handles after creation');
  };
  const zoomButton = "document.querySelector('button[aria-label^=\"Zoom,\"]')";
  await clickControl(zoomButton);
  await clickControl("Array.from(document.querySelectorAll('[role=menuitemcheckbox]')).find(b => b.firstElementChild?.textContent === '50%')");
  await waitFor(`${zoomButton}.getAttribute('aria-label') === 'Zoom, 50%'`);

  const start = at(.62, .57);
  for (const [kind, end] of [
    ['Line', { x: start.x - 112, y: start.y }],
    ['Arrow', { x: start.x - 2, y: start.y - 79 }],
    ['Arrow', { x: start.x + 113, y: start.y + 2 }],
    ['Line', { x: start.x, y: start.y + 81 }],
  ]) {
    await draw(kind, start, end);
    await undo();
    await noLines();
  }

  // A tap creates an immediately editable 160-unit horizontal line at any zoom.
  await key('l', 'KeyL', 76);
  await pointer('mousePressed', start);
  await pointer('mouseReleased', start);
  const end = { x: start.x + 80, y: start.y };
  closeTo(await screenPoints(committed), [start, end], 'default click');

  const otherEnd = { x: start.x - 64, y: start.y + 41 };
  assert.equal(await evaluate(`document.elementFromPoint(${end.x}, ${end.y})?.closest('[data-line-endpoint]')?.dataset.lineEndpoint`), 'end');
  await pointer('mousePressed', end);
  await pointer('mouseMoved', otherEnd);
  await pointer('mouseReleased', otherEnd);
  closeTo(await screenPoints(committed), [start, otherEnd], 'endpoint crosses the fixed end');
  await undo();
  closeTo(await screenPoints(committed), [start, end], 'one undo restores the endpoint');
  await undo();
  await noLines();
  console.log('PASS line and arrow drawing: live and final endpoints at 50% zoom, axial and reversed drags, click defaults, endpoint editing and undo');

  const boardProject = 'artboard-shape-drawing-fixture';
  const board = { id: 'drawing-board', title: 'Drawing surface', fileName: 'drawing.html', sectionId: '', kind: 'fixed',
    x: 0, y: 0, width: 400, height: 240, tweaks: {}, lineCount: 1,
    html: '<!doctype html><body style="position:relative;margin:12px"><h2 style="margin:0">Drawing surface</h2></body>' };
  assert.ok((await tool('app_save_board', { project: { ...blank, id: boardProject,
    canvasTitle: 'Artboard lines', artboards: [board] } })).structuredContent.ok);
  url.searchParams.set('project', boardProject);
  const frame = `document.querySelector('[data-canvas-object="${board.id}"] iframe')`;
  const countBoardLines = 'window.fixtureLineIds.length';
  const selected = 'window.fixtureSelectedLine';
  await send('Page.enable');
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(window === top) {
    window.addEventListener('message', event => {
      const {source, data} = event;
      if (source !== ${frame}?.contentWindow) return;
      if (window.delayedLineEdits && (data.type === 'edited' || data.type === 'editsSettled')) {
        event.stopImmediatePropagation();
        window.delayedLineEdits.push(event);
        return;
      }
      if (data.type === 'ready') { window.fixtureLineLoad = data.dc; window.fixtureSelectedLine = null; }
      if (data.tree) window.fixtureLineIds = data.tree.filter(n=>n.tagName==='svg').map(n=>n.selector.slice(1));
      if (data.type === 'select') window.fixtureSelectedLine = data.info;
    }, true);
  }` });
  await send('Page.navigate', { url: url.href });
  await waitFor(`!!${frame}?.srcdoc`);
  const box = await browser.frameBounds(frame);
  const inside = (x, y) => ({ x: Math.round(box.left + x * box.width), y: Math.round(box.top + y * box.height) });
  const scale = box.width / board.width;
  const from = inside(.68, .63);
  const sentinelStart = { x: Math.round(box.left - 25), y: inside(.20, .82).y };
  const sentinelEnd = inside(.24, .82);
  await draw('Line', sentinelStart, sentinelEnd);
  assert.equal(await evaluate(countBoardLines), 0, 'A line starting outside remains on the canvas when released inside a board');
  const checkCanvasLine = async () => closeTo(await screenPoints(committed), [sentinelStart, sentinelEnd], 'existing canvas line');

  // The sandbox reports the shaft's actual getPointAtLength / getScreenCTM coordinates.
  const boardEnds = `[${selected}.artboardLine.start, ${selected}.artboardLine.end].map(p => ({
    x: ${box.x} + p.x * ${scale}, y: ${box.y} + p.y * ${scale} }))`;
  const hasEnd = point => `${selected}?.artboardLine && Math.hypot((${boardEnds})[1].x - ${point.x},
    (${boardEnds})[1].y - ${point.y}) < 1.5`;
  for (const [kind, start, stop] of [
    ['Line', inside(.16, .46), inside(.73, .46)],
    ['Arrow', from, inside(.26, .30)],
    ['Line', inside(.28, .55), { x: sentinelStart.x, y: inside(.10, .75).y }],
    ['Arrow', inside(.12, .36), null],
  ]) {
    await selectTool(kind);
    await pointer('mousePressed', start);
    if (stop) await pointer('mouseMoved', stop);
    await pointer('mouseReleased', stop ?? start);
    await waitFor(`${countBoardLines} === 1 && ${selected}?.tagName === 'svg' && ${selected}.id === window.fixtureLineIds[0]`);
    assert.equal(await evaluate(`document.querySelectorAll('${committed}').length`), 1, 'The artboard SVG does not add a canvas layer');
    const end = stop ?? { x: start.x + 160 * scale, y: start.y };
    closeTo(await evaluate(boardEnds), [start, end], kind + ' inside board');
    if (kind === 'Arrow' && stop) {
      const movedEnd = inside(.76, .39);
      const beforeDragLoad = await evaluate('window.fixtureLineLoad');
      assert.equal(await evaluate(`document.elementFromPoint(${end.x}, ${end.y})?.closest('[data-line-endpoint]')?.dataset.lineEndpoint`), 'end');
      await pointer('mousePressed', end);
      await pointer('mouseMoved', movedEnd);
      // Make the edit's round trip slower than the next keyboard shortcut.
      await evaluate('window.delayedLineEdits = []');
      await pointer('mouseReleased', movedEnd);
      await waitFor(hasEnd(movedEnd));
      closeTo(await evaluate(boardEnds), [start, movedEnd], 'artboard endpoint drag');
      await undo();
      await waitFor("window.delayedLineEdits.some(e => e.data.type === 'edited')");
      await evaluate(`(() => {
        const events = window.delayedLineEdits;
        window.delayedLineEdits = null;
        for (const event of events) window.dispatchEvent(new MessageEvent('message', event));
      })()`);
      await waitFor(hasEnd(end));
      assert.equal(await evaluate('window.fixtureLineLoad'),beforeDragLoad,'Undo restores the selected line without reloading');
      assert.equal(await evaluate(countBoardLines), 1, 'Undoing the delayed endpoint commit preserves the SVG');
      closeTo(await evaluate(boardEnds), [start, end], 'one undo restores the original SVG endpoints');
    }
    await undo();
    await waitFor(`${countBoardLines} === 0`);
    await checkCanvasLine();
  }
  await selectTool('Arrow');
  await pointer('mousePressed', from);
  await pointer('mouseMoved', inside(.20, .40));
  await key('Escape', 'Escape', 27);
  await pointer('mouseReleased', inside(.20, .40));
  await waitFor("!document.querySelector('[data-line-preview]')");
  assert.equal(await evaluate(countBoardLines), 0, 'Esc cancels an in-progress artboard stroke');
  await checkCanvasLine();
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  console.log('PASS artboard lines: start-point ownership, selected DOM SVG, reversed endpoints, click placement, cancellation and single-step undo');
}
