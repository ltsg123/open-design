import assert from 'node:assert/strict';

/** Real Command key events, with a private clipboard and an opaque artboard. */
export async function testCanvasShortcuts(browser, browserUrl, tool, blank) {
  const projectId = 'canvas-shortcut-fixture';
  const board = { id: 'shortcut-board', title: 'Board', sectionId: '', fileName: 'board.html', kind: 'fixed',
    html: '<!doctype html><body style="margin:0"><section><h1 id="word" style="margin:0;height:90px">Inside text</h1>' +
      '<p id="sibling" style="margin:0">Same section</p><p id="last" style="margin:0">Last sibling</p>' +
      '</section><aside id="outside">Separate object</aside><svg id="vector" width="32" height="24" ' +
      'style="position:absolute;left:205px;top:90px"><rect width="32" height="24" fill="teal"/></svg></body>',
    x: 0, y: 0, width: 260, height: 150, tweaks: {}, lineCount: 1 };
  const heading = { id: 'shortcut-heading', kind: 'text', text: 'Outside text', size: 'lg', x: 310, y: 210 };
  const shape = { id: 'shortcut-rectangle', kind: 'rectangle', x: 310, y: 100, width: 64, height: 40,
    fill: '#025d56', stroke: 'none', strokeWidth: 0 };
  const lockedShape = { ...shape, id: 'shortcut-locked-shape', y: 160, locked: true };
  const lockedBoard = { ...board, id: 'shortcut-locked-board', title: 'Locked board', fileName: 'locked.html', x: -450, locked: true };
  const hidden = { ...board, id: 'shortcut-hidden', title: 'Hidden', fileName: 'hidden.html', hidden: true };
  const distantBoard = { ...board, id: 'shortcut-distant', title: 'West board', fileName: 'west.html', x: -900 };
  const note = { id: 'shortcut-note', title: 'Note', bullets: ['Test'], x: 310, y: 0, width: 130, color: 'yellow' };
  const firstPage = { id: 'shortcut-page-1', name: 'First page', artboards: [board, distantBoard, hidden, lockedBoard], headings: [heading],
    stickyNotes: [note], shapes: [shape, lockedShape], strokes: [], comments: [] };
  const secondPage = { id: 'shortcut-page-2', name: 'Second page', artboards: [],
    headings: [{ ...heading, id: 'shortcut-other-page' }], stickyNotes: [], shapes: [], strokes: [], comments: [] };
  const fixture = { ...blank, id: projectId, canvasTitle: 'Keyboard shortcuts', artboards: firstPage.artboards,
    headings: firstPage.headings, stickyNotes: firstPage.stickyNotes, shapes: firstPage.shapes,
    activePageId: firstPage.id, pages: [firstPage, secondPage] };
  assert.ok((await tool('app_save_board', { project: fixture })).structuredContent.ok);
  const { send, evaluate, waitFor } = browser;
  const url = new URL(browserUrl);
  url.searchParams.set('project', projectId);
  url.searchParams.delete('panel');
  await send('Page.navigate', { url: url.href });
  const frame = `document.querySelector('[data-canvas-object="${board.id}"] iframe')`;
  const title = `document.querySelector('[data-canvas-heading="${heading.id}"]')`;
  await waitFor(`Boolean(${frame} && ${title})`);
  await browser.frameBounds(frame);
  await evaluate(`window.shortcutWrites = 0;
    window.addEventListener('message', event => {
      if (event.source !== ${frame}?.contentWindow) return;
      if (event.data?.type === 'select' || event.data?.type === 'edited') window.shortcutInner = event.data.info;
      if (event.data?.tree) {
        const section = event.data.tree.find(n=>n.tagName==='section');
        window.shortcutOrder = section?.children.map(n=>n.selector.slice(1)).join(',');
      }
    });
    Object.defineProperty(navigator, 'clipboard', { configurable:true, value: {
      write:async () => { window.shortcutWrites++ }, writeText:async () => { window.shortcutWrites++ }
    } });`);

  const key = async (key, code, virtualKey, modifiers = 0, commands = []) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: virtualKey, modifiers, commands });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: virtualKey, modifiers });
  };
  const click = async ({ x, y }, count = 1) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', {
      type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: count });
  };
  const center = rect => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
  const selectAll = () => key('a', 'KeyA', 65, 4, ['selectAll']);

  // The native editor command remains available to both kinds of text editor.
  const textPoint = center(await browser.frameBounds(title));
  await click(textPoint);
  await click(textPoint, 2);
  await waitFor("document.activeElement?.tagName === 'TEXTAREA'");
  await selectAll();
  await waitFor('document.activeElement.selectionStart === 0 && document.activeElement.selectionEnd === document.activeElement.value.length');
  await send('Input.insertText', { text: 'Replaced canvas text' });
  await key('Escape', 'Escape', 27);
  await waitFor(`${title}.textContent.includes('Replaced canvas text')`);
  await key('Escape', 'Escape', 27);

  const rect = await browser.frameBounds(frame);
  const inside = { x: rect.x + rect.width / 2, y: rect.y + rect.height * .22 };
  await click(inside);
  await waitFor(`document.activeElement === ${frame} && window.shortcutInner?.selector === '#word'`);
  await click(inside, 2);
  await waitFor('window.shortcutInner?.editingText === true');
  // Collapse the initial selection so a broken Command+A cannot pass accidentally.
  await key('ArrowRight', 'ArrowRight', 39);
  await selectAll();
  await send('Input.insertText', { text: 'Replaced frame text' });
  await key('Escape', 'Escape', 27);
  await waitFor("window.shortcutInner?.text === 'Replaced frame text' && !window.shortcutInner.editingText");

  await click(inside);
  await waitFor(`document.activeElement === ${frame} && window.shortcutInner?.selector === '#word'`);
  const originalOrder = "window.shortcutOrder === 'word,sibling,last'";
  const reordered = "window.shortcutOrder === 'sibling,word,last'";
  await waitFor(originalOrder);
  await key('ArrowRight', 'ArrowRight', 39);
  await waitFor(reordered);
  await key('ArrowLeft', 'ArrowLeft', 37);
  await waitFor(originalOrder);
  await key('ArrowRight', 'ArrowRight', 39, 8);
  await waitFor(reordered);
  await key('z', 'KeyZ', 90, 4);
  await waitFor(originalOrder);
  await click({ x: rect.x + rect.width * 221 / board.width, y: rect.y + rect.height * 102 / board.height });
  await waitFor("window.shortcutInner?.selector === '#vector'");
  await key('ArrowRight', 'ArrowRight', 39);
  await waitFor("window.shortcutInner?.rect.left === 206 && window.shortcutInner?.rect.top === 90");
  await key('ArrowDown', 'ArrowDown', 40, 8);
  await waitFor("window.shortcutInner?.rect.left === 206 && window.shortcutInner?.rect.top === 100");
  await key('z', 'KeyZ', 90, 4);
  await waitFor("window.shortcutInner?.selector === '#vector' && window.shortcutInner?.rect.top === 90");
  await key('Escape', 'Escape', 27);
  await waitFor(`!document.querySelector('[role="toolbar"][aria-label="Selection actions"]')`);
  await click(inside);
  await waitFor(`document.activeElement === ${frame} && window.shortcutInner?.selector === '#word'`);
  await selectAll();
  await waitFor("window.shortcutInner?.selectors?.length === 3");
  assert.deepEqual((await evaluate('window.shortcutInner.selectors')).sort(), ['#last', '#sibling', '#word']);
  assert.equal(await evaluate('window.shortcutInner.memberRects.length'), 3);
  await key('c', 'KeyC', 67, 4);
  await waitFor('window.shortcutWrites === 1');
  const clipboard = "JSON.parse(localStorage.getItem('design-canvas.clipboard.v1')).clip";
  const frameCopy = await evaluate(clipboard);
  assert.equal(frameCopy.kind, 'elements');
  assert.equal(frameCopy.source, board.id);
  assert.deepEqual(frameCopy.items.map(item => item.html.match(/\bid="([^"]+)"/)?.[1]).sort(), ['last', 'sibling', 'word']);

  await key('l', 'KeyL', 76, 8);
  await waitFor(`Boolean(document.querySelector('button[aria-label="Arrow"][aria-pressed="true"]'))`);
  await key('Escape', 'Escape', 27);

  await click(center(await browser.frameBounds(title)));
  const headingX = await evaluate(`${title}.offsetLeft`);
  await key('ArrowRight', 'ArrowRight', 39);
  await waitFor(`${title}.offsetLeft === ${headingX + 1}`);
  await key('ArrowRight', 'ArrowRight', 39, 8);
  await waitFor(`${title}.offsetLeft === ${headingX + 11}`);
  await key('z', 'KeyZ', 90, 4);
  await waitFor(`${title}.offsetLeft === ${headingX + 1}`);
  await key('z', 'KeyZ', 90, 4);
  await waitFor(`${title}.offsetLeft === ${headingX}`);
  await selectAll();
  await key('c', 'KeyC', 67, 4);
  await waitFor('window.shortcutWrites === 2');
  const copy = await evaluate(clipboard);
  assert.equal(copy.kind, 'objects');
  const ids = copy.items.map(item => item.data.id).sort();
  assert.deepEqual(ids, [board.id, distantBoard.id, heading.id, shape.id, note.id].sort(), 'Copy the unlocked visible layers on the active page');
  assert.equal(await evaluate("getSelection()?.toString()"), '', 'Canvas select-all must not select browser UI text');

  const allIds = [...ids, lockedBoard.id, lockedShape.id];
  const positions = `${JSON.stringify(allIds)}.map(id => {
    const node = document.querySelector('[data-canvas-object="' + id + '"]');
    return [node.offsetLeft, node.offsetTop];
  })`;
  const before = await evaluate(positions);
  const above = before.map(([x, y], i) => [x, ids.includes(allIds[i]) ? y - 10 : y]);
  await key('ArrowUp', 'ArrowUp', 38, 8);
  await waitFor(`JSON.stringify(${positions}) === '${JSON.stringify(above)}'`);
  await key('z', 'KeyZ', 90, 4);
  await waitFor(`JSON.stringify(${positions}) === '${JSON.stringify(before)}'`);
  await selectAll();
  await key('Escape', 'Escape', 27);
  const zoomButton = `document.querySelector('button[aria-label^="Zoom,"]')`;
  const zoom = `parseInt(${zoomButton}.textContent, 10)`;
  const fitSelection = `[...document.querySelectorAll('[role="menu"] button')].find(button => button.textContent.includes('⇧2'))`;
  const checkNoSelection = async () => {
    await click(center(await browser.frameBounds(zoomButton)));
    await waitFor(`(${fitSelection})?.disabled === true`);
    await click(center(await browser.frameBounds(zoomButton)));
  };
  await checkNoSelection();

  await click(center(await browser.frameBounds(title)));
  await key('@', 'Digit2', 50, 8);
  await waitFor(`${zoom} > 100`);
  await key('!', 'Digit1', 49, 8);
  await waitFor(`${zoom} < 100`);
  const west = await browser.frameBounds(`document.querySelector('[data-canvas-object="${distantBoard.id}"]')`);
  const east = await browser.frameBounds(frame);
  const viewportWidth = await evaluate('window.innerWidth');
  assert.ok(west.left >= -1 && east.right <= viewportWidth + 1, 'Fit artboards brings both distant boards on screen');
  await key('0', 'Digit0', 48, 4);
  await waitFor(`${zoom} === 100`);
  const activeTool = title => `!!document.querySelector('button[aria-pressed="true"][title^="${title}"]')`;
  await key('a', 'KeyA', 65);
  await waitFor(activeTool('New artboard'));
  await key('s', 'KeyS', 83);
  await waitFor(activeTool('Add sticky note'));
  await key('f', 'KeyF', 70);
  assert.ok(await evaluate(activeTool('Add sticky note')), 'F leaves the current tool active');
  await key('p', 'KeyP', 80);
  await waitFor(activeTool('Pencil'));
  await key('n', 'KeyN', 78);
  await waitFor(activeTool('Select or edit'));
  await key('c', 'KeyC', 67, 4);
  await waitFor('window.shortcutWrites === 3');
  assert.deepEqual((await evaluate(clipboard)).items.map(item => item.data.id), [board.id], 'N selects the next artboard');

  const blankPoint = await evaluate(`(() => {
    const viewport = document.querySelector('.canvas-viewport'), box = viewport.getBoundingClientRect();
    for (const fy of [.9,.7,.5]) for (const fx of [.1,.9,.5]) {
      const x = box.left + box.width * fx, y = box.top + box.height * fy;
      const hit = document.elementFromPoint(x, y);
      if (hit?.closest('.canvas-viewport') === viewport && !hit.closest('[data-canvas-object]')) return { x, y };
    }
  })()`);
  assert.ok(blankPoint, 'An empty patch of the canvas is visible');
  const firstBoardButton = `document.querySelector('[data-canvas-object="${board.id}"] button[title="Double-click to rename artboard"]')`;
  await click(blankPoint);
  await key('Tab', 'Tab', 9);
  await waitFor(`document.activeElement === ${firstBoardButton} && ${firstBoardButton}.getAttribute('aria-pressed') === 'false'`);
  await checkNoSelection();
  await click(blankPoint);
  await key('Enter', 'Enter', 13);
  await checkNoSelection();
  console.log('PASS canvas shortcuts: editor and iframe focus, object selection, copy, single and multiple layer nudges, undo, Escape and keyboard zoom');
}
