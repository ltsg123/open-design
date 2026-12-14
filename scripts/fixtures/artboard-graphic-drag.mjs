import assert from 'node:assert/strict';

export async function testArtboardGraphicDrag(browser, browserUrl, tool, blank) {
  const projectId = 'graphic-drag-fixture';
  const width = 500, height = 320;
  const html =
    '<!doctype html><style>body{margin:0}.arrow{position:absolute;left:90px;top:120px;width:150px;height:40px}' +
    '.arrow svg{position:absolute;inset:0;width:100%;height:100%}.caption{position:absolute;left:40px;top:12px}</style>' +
    '<div class="arrow"><svg viewBox="0 0 150 40"><polygon points="0,10 120,10 120,0 150,20 120,40 120,30 0,30"/></svg>' +
    '<span class="caption">Offer</span></div>' +
    '<div id="glyph" style="position:absolute;left:65px;top:220px;width:22px;font:21px monospace">→</div>' +
    '<div id="cell" style="position:absolute;left:255px;top:215px;width:165px;min-height:55px;padding:4px;background:#eee;box-sizing:border-box">Step one</div>' +
    '<div style="transform:scale(.9) rotate(5deg);display:flex;gap:12px;margin:16px">' +
    '<button id="flow-button" type="button" style="transform:rotate(-4deg)">Flow button</button>' +
    '<div id="flow-card" style="padding:10px;background:#eee"><strong>01</strong><span>Flow card</span></div><div id="flow-sibling">Flow item</div></div>';
  await tool('app_save_board', { project: { ...blank, id: projectId, canvasTitle: 'Diagram' } });
  const result = await tool('create_artboards', { projectId, artboards: [{ title: 'Sequence diagram', fileName: 'diagram.html', kind: 'fixed', width, height, html }] });
  const artboardId = result.structuredContent.created[0].id;
  const url = new URL(browserUrl);
  url.searchParams.set('project', projectId);
  url.searchParams.delete('panel');
  const board = `document.querySelector('[data-canvas-object="${artboardId}"]')`;
  const frame = board + ".querySelector('iframe')";
  const { send, evaluate, waitFor } = browser;
  async function open() {
    await send('Page.navigate', { url: url.href });
    await waitFor('Boolean(' + board + '?.querySelector("iframe")?.srcdoc)');
    await browser.frameBounds(frame);
    const { result } = await send('Runtime.evaluate', { expression: frame });
    const { node } = await send('DOM.describeNode', { objectId: result.objectId });
    // Chrome may render a sandboxed frame in its own process. Measure both painted
    // elements in the actual frame without changing its sandbox or author HTML.
    const { targetInfos } = await browser.call('Target.getTargets', { filter: [{ type: 'iframe' }] });
    if (targetInfos.some(target => target.targetId === node.frameId)) {
      const { sessionId } = await browser.call('Target.attachToTarget', { targetId: node.frameId, flatten: true });
      return params => browser.call('Runtime.evaluate', params, sessionId);
    }
    const { executionContextId } = await send('Page.createIsolatedWorld', { frameId: node.frameId });
    return params => send('Runtime.evaluate', { ...params, contextId: executionContextId });
  }
  async function boxes(measure, selectors = ['.arrow polygon', '.arrow .caption']) {
    const { result, exceptionDetails } = await measure({ returnByValue: true,
      expression: JSON.stringify(selectors) + '.map(s => document.querySelector(s).getBoundingClientRect().toJSON())' });
    assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
    return result.value;
  }
  const pointer = (type, point, buttons) => send('Input.dispatchMouseEvent', {
    type, ...point, buttons, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1,
  });
  async function click(point) {
    await pointer('mouseMoved', point, 0);
    await pointer('mousePressed', point, 1);
    await pointer('mouseReleased', point, 0);
  }
  const measure = await open();
  await evaluate(`window.graphicSelection = null; window.addEventListener('message', event => {
    if (event.source === ${frame}.contentWindow && (event.data.type === 'select' || event.data.type === 'edited')) {
      window.graphicSelection = event.data.info?.selector;
    }
  });`);
  const original = await boxes(measure);
  const header = await browser.frameBounds(board + '.querySelector(":scope > .cursor-move")');
  await click({ x: header.x + 25, y: header.y + header.height / 2 });
  const selected = board + '.querySelector(":scope > [data-resize-handle]")';
  await waitFor('Boolean(' + selected + ')');
  const boardXY = '[' + board + '.style.left,' + board + '.style.top]';
  const initialXY = await evaluate(boardXY);
  const start = async () => {
    const rect = await browser.frameBounds(frame);
    return { x: rect.x + (original[0].x + original[0].width * 0.74) * rect.width / width,
      y: rect.y + (original[0].y + original[0].height / 2) * rect.height / height };
  };
  const dragBy = async (point, dx, dy) => {
    await pointer('mouseMoved', point, 0);
    await pointer('mousePressed', point, 1);
    await pointer('mouseMoved', { x: point.x + dx, y: point.y + dy }, 1);
    await pointer('mouseReleased', { x: point.x + dx, y: point.y + dy }, 0);
  };
  await dragBy({ x: header.x + 25, y: header.y + header.height / 2 }, 12, 9);
  await waitFor(board + '.style.left !== ' + JSON.stringify(initialXY[0]));
  assert.deepEqual(await boxes(measure), original, 'Dragging the selected board keeps its contents together');
  const boardAfter = await evaluate(boardXY);
  const point = await start();
  const rect = await browser.frameBounds(frame);
  const dx = 40, dy = 24;
  await dragBy(point, dx * rect.width / width, dy * rect.height / height);
  await send('Page.captureScreenshot');
  function verifyMoved(actual) {
    actual.forEach((box, i) => {
      const moved = [box.x - original[i].x, box.y - original[i].y];
      assert.ok(Math.abs(moved[0] - dx) <= 2 && Math.abs(moved[1] - dy) <= 2,
        (i ? 'Label' : 'Arrow') + ' moved ' + moved.join(', ') + ', expected ' + [dx, dy].join(', '));
    });
  }
  verifyMoved(await boxes(measure));
  assert.deepEqual(await evaluate(boardXY), boardAfter);
  const zoom = rect.width / width;
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 2, actual + ' should be near ' + expected);
  async function resize(edge, dx, dy) {
    const handle = board + '.querySelector(' + JSON.stringify('[aria-label="Resize from ' + edge + '"]') + ')';
    await waitFor('Boolean(' + handle + ')');
    const h = await browser.frameBounds(handle);
    await dragBy({ x: h.x + h.width / 2, y: h.y + h.height / 2 }, dx * zoom, dy * zoom);
    await send('Page.captureScreenshot');
  }
  const textObjects = ['#glyph', '#cell'];
  for (const selector of textObjects) {
    const [before] = await boxes(measure, [selector]);
    const centre = { x: rect.x + (before.x + before.width / 2) * zoom, y: rect.y + (before.y + before.height / 2) * zoom };
    await click(centre);
    await send('Page.captureScreenshot');
    await dragBy(centre, 16 * zoom, 9 * zoom);
    await send('Page.captureScreenshot');
    const [moved] = await boxes(measure, [selector]);
    near(moved.x - before.x, 16);
    near(moved.y - before.y, 9);
    await resize('left', -18, 5);
    const [wider] = await boxes(measure, [selector]);
    near(wider.width - moved.width, 18);
    near(wider.right, moved.right);
    near(wider.height, moved.height);
    await resize('top', 5, 8);
    const [shorter] = await boxes(measure, [selector]);
    near(shorter.height - wider.height, -8);
    near(shorter.bottom, wider.bottom);
    near(shorter.width, wider.width);
  }
  const flow = ['#flow-button', '#flow-card', '#flow-sibling'];
  const flowBefore = await boxes(measure, flow);
  async function dragWidget(selector) {
    const [target] = await boxes(measure, [selector]);
    const pointIn = async (x, y) => {
      const point = { x: rect.x + x * zoom, y: rect.y + y * zoom };
      const { result } = await measure({ returnByValue: true,
        expression: `document.elementFromPoint(${x}, ${y}) === document.querySelector(${JSON.stringify(selector)})` });
      const hitFrame = await evaluate(`document.elementFromPoint(${point.x}, ${point.y}) === ${frame}`);
      return result.value && hitFrame ? point : null;
    };
    const pickPoint = async () => {
      // Find an exposed part of the element, away from any overlay or resize handle.
      for (const y of [.5, .72, .28, .2, .8, .15, .85]) {
        for (const x of [.5, .38, .63, .16, .84, .1, .9]) {
          const point = await pointIn(target.x + target.width * x, target.y + target.height * y);
          if (point) return point;
        }
      }
      throw new Error('No visible drag surface for ' + selector);
    };
    await click(await pickPoint());
    await waitFor(`window.graphicSelection === ${JSON.stringify(selector)}`);
    await browser.frameBounds(frame);
    await dragBy(await pickPoint(), 18 * zoom, 10 * zoom);
    await send('Page.captureScreenshot');
    const [moved] = await boxes(measure, [selector]);
    assert.ok(Math.abs(moved.x - target.x - 18) < 2, selector + ' follows the pointer from its own visible surface');
  }
  await dragWidget('#flow-button');
  await dragWidget('#flow-card');
  const flowAfter = await boxes(measure, flow);
  for (const i of [0, 1]) {
    near(flowAfter[i].x - flowBefore[i].x, 18);
    near(flowAfter[i].y - flowBefore[i].y, 10);
  }
  assert.deepEqual(flowAfter[2], flowBefore[2], 'Dragging flex children preserves the adjacent layout');
  const finalBoxes = await boxes(measure, textObjects);
  let persisted = false;
  const deadline = Date.now() + 5000;
  while (!persisted && Date.now() < deadline) {
    const saved = (await tool('read_artboard', { projectId, artboardId })).structuredContent;
    persisted = saved.editedByPerson && /id="cell"[^>]*?;\s*height:/.test(saved.html) && /id="flow-button"[^>]*?transform:/.test(saved.html);
    if (!persisted) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  assert.equal(persisted, true, 'Drag saved to the board store');
  const reopened = await open();
  verifyMoved(await boxes(reopened));
  const reloaded = await boxes(reopened, textObjects);
  for (const [i, box] of reloaded.entries()) {
    for (const key of ['x', 'y', 'width', 'height']) {
      near(box[key], finalBoxes[i][key]);
    }
  }
  const reloadedFlow = await boxes(reopened, flow);
  for (const [i, box] of reloadedFlow.entries()) {
    near(box.x, flowAfter[i].x);
    near(box.y, flowAfter[i].y);
  }
  assert.deepEqual(await evaluate(boardXY), boardAfter);
  console.log('PASS HTML diagram: move the selected board, then drag its arrow and label together and reopen at the saved coordinates');
  console.log('PASS positioned text boxes and arrow glyphs: move, independently resize and reopen');
  console.log('PASS HTML button and card drag: transformed parent, unchanged adjacent layout, saved coordinates');
}
