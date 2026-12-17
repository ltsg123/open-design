import assert from 'node:assert/strict';

// Right-click and drag the mounted layers; position and stacking checks use Chrome's actual hit target.
export async function testCanvasLayers(browser, browserUrl, tool, blank) {
  const id = 'canvas-layer-fixture';
  const url = new URL(browserUrl);
  url.searchParams.set('project', id);
  const board = { id: 'layer-board', title: 'Frame', fileName: 'frame.html', width: 360, height: 260,
    x: 300, y: 20, html: '<!doctype html><h1>Destination frame</h1>', tweaks: {}, lineCount: 1, stackOrder: 0 };
  const notes = [
    { id: 'note-a', title: 'Source style', bullets: ['Source body'], width: 155, color: 'pink', bold: true, x: 10, y: 60, stackOrder: 5 },
    { id: 'note-b', title: 'Second note', bullets: ['Keep content'], width: 155, color: 'blue', x: 20, y: 180, stackOrder: 2 },
  ];
  const legacy = { id: 'old-ink', points: [{ x: 360, y: 160 }, { x: 460, y: 190 }], color: '#668833', strokeWidth: 4 };
  const initial = { ...blank, strokes: [legacy], id, title: 'Layer fixture', canvasTitle: 'Layer fixture', artboards: [board], stickyNotes: notes,
    headings: [{ id: 'layer-text', kind: 'text', text: 'Overlapping heading', x: 4, y: 64, size: 'lg', stackOrder: 1 }],
    shapes: [{ id: 'layer-shape', kind: 'rectangle', x: 85, y: 48, width: 110, height: 100,
      fill: '#42c688', stroke: '#182818', strokeWidth: 1, stackOrder: 4 },
      ...['ellipse','line','arrow'].map((kind,i) => ({ id: kind, kind, x: 530, y: 40 + i*78,
        width: 80, height: 45, fill: '#c58533', stroke: '#724bf1', strokeWidth: i ? 3 : 0, stackOrder: 1 }))] };
  assert.ok((await tool('app_save_board', { project: initial })).structuredContent.ok);
  await browser.send('Page.navigate', { url: url.href });
  const { evaluate, waitFor, send } = browser;
  const layer = id => `document.querySelector('[data-canvas-object="${id}"]')`;
  const menu = label => `Array.from(document.querySelectorAll('[role="menuitem"]')).find(b=>b.firstElementChild?.textContent===${JSON.stringify(label)})`;
  const pressed = (type, p, button = 'left', modifiers = 0) => send('Input.dispatchMouseEvent', {
    type, ...p, button, modifiers, buttons: type === 'mousePressed' ? (button === 'left' ? 1 : 2) : 0, clickCount: 1 });
  const click = async (p, button = 'left', modifiers = 0) => {
    await pressed('mousePressed', p, button, modifiers);
    await pressed('mouseReleased', p, button, modifiers);
  };
  const hit = p => `document.elementFromPoint(${p.x},${p.y})?.closest('[data-canvas-object]')?.dataset.canvasObject`;
  const point = async (id, fx = .5, fy = .5) => {
    const r = await evaluate(`${layer(id)}.getBoundingClientRect().toJSON()`);
    return { x: r.x + fx*r.width, y: r.y + fy*r.height };
  };
  const choose = async (p, label) => {
    await click(p, 'right');
    await waitFor(`Boolean(${menu(label)}) && !(${menu(label)}).disabled`);
    await evaluate(`(${menu(label)}).scrollIntoView({block:'nearest'})`);
    const r = await browser.frameBounds(`(${menu(label)})`);
    await click({ x: r.x + r.width/2, y: r.y + r.height/2 });
    await waitFor("!document.querySelector('[role=menu]')");
  };
  const key = async (letter, modifiers) => {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {
      type, key: letter, code: 'Key'+letter.toUpperCase(), windowsVirtualKeyCode: letter.toUpperCase().charCodeAt(0), modifiers });
  };
  const read = async () => (await tool('app_get_board', { projectId: id })).structuredContent.project;
  const saved = async predicate => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const project = await read();
      if (predicate(project)) return project;
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    throw new Error('Canvas did not persist ' + predicate);
  };
  await waitFor(`Boolean(${layer('note-b')}) && Boolean(${layer('layer-text')})`);
  await browser.frameBounds(layer('note-a'));
  await click(await point('ellipse'));
  await click(await point('line'), 'left', 8);
  const groupBox = "document.querySelector('[data-canvas-multi-selection]')";
  await waitFor(`!!${groupBox} && document.querySelectorAll('[data-selection-member]').length === 2`);
  const bounds = await evaluate(`(() => {
    const a = ${layer('ellipse')}.getBoundingClientRect(), b = ${layer('line')}.getBoundingClientRect();
    const r = ${groupBox}.getBoundingClientRect();
    return [r.left - Math.min(a.left, b.left), r.top - Math.min(a.top, b.top),
      r.right - Math.max(a.right, b.right), r.bottom - Math.max(a.bottom, b.bottom)];
  })()`);
  assert.ok(bounds.every(d => Math.abs(d) < 1), 'The common outline includes the full extent of both objects');
  assert.equal(await evaluate("document.querySelectorAll('[data-line-endpoint]').length"), 0);
  assert.equal(await evaluate(hit(await point('line'))), 'line', 'Individual outlines allow clicking through to the line');
  assert.equal(await evaluate(`${groupBox}.querySelectorAll('[data-resize-handle]').length`), 8);
  const resizeGroup = async (corner, dx, dy) => {
    const handle = await browser.frameBounds(`${groupBox}.querySelector('[data-resize-handle=${corner}]')`);
    const start = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
    const end = { x: start.x + dx, y: start.y + dy };
    await pressed('mousePressed', start);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...end, button: 'left', buttons: 1 });
    await pressed('mouseReleased', end);
  };
  const groupBefore = await evaluate(`${groupBox}.getBoundingClientRect().toJSON()`);
  const screenEnds = `(() => { const line = ${layer('line')}.querySelector('[data-line-hit]');
    return [1, 2].map(i => {const p = new DOMPoint(line.getAttribute('x'+i), line.getAttribute('y'+i)).matrixTransform(line.getScreenCTM());
      return {x:p.x, y:p.y};}); })()`;
  const initialEnds = await evaluate(screenEnds);
  await resizeGroup('nw', 20, 0);
  await saved(p => p.shapes.find(s => s.id === 'ellipse').width < initial.shapes.find(s => s.id === 'ellipse').width - 5);
  const groupAfter = await evaluate(`${groupBox}.getBoundingClientRect().toJSON()`);
  assert.ok(['top', 'right', 'bottom'].every(edge => Math.abs(groupAfter[edge] - groupBefore[edge]) < 1),
    'Dragging the top-left corner horizontally keeps the other three edges fixed');
  const newEnds = await evaluate(screenEnds);
  const sx = (groupBefore.width - 20) / groupBefore.width;
  for (let i = 0; i < 2; i++) {
    assert.ok(Math.abs(newEnds[i].x - (groupBefore.right + (initialEnds[i].x - groupBefore.right) * sx)) < 1.5);
    assert.ok(Math.abs(newEnds[i].y - initialEnds[i].y) < 1, 'Purely horizontal scaling keeps both shaft endpoints at their original height');
  }
  await key('z',2);
  await saved(p => p.shapes.every(s => initial.shapes.some(before => before.id === s.id && before.width === s.width) || s.id === legacy.id));
  await waitFor(`Math.abs(${groupBox}.getBoundingClientRect().width - ${groupBefore.width}) < 1`);
  assert.equal(await evaluate(hit(await point('arrow'))), 'arrow', 'The arrangement toolbar leaves the neighbouring arrow accessible');
  await click(await point('arrow'));
  await choose(await point('ellipse'), 'Lock');
  await saved(p => p.shapes.find(s => s.id === 'ellipse').locked);
  await click(await point('line'), 'left', 8);
  await waitFor(`!!${groupBox}`);
  await resizeGroup('se', 14, 12);
  const mixed = await saved(p => p.shapes.find(s => s.id === 'line').points?.length === 2);
  const locked = mixed.shapes.find(s => s.id === 'ellipse');
  const original = initial.shapes.find(s => s.id === 'ellipse');
  assert.deepEqual([locked.x, locked.y, locked.width, locked.height], [original.x, original.y, original.width, original.height]);
  await key('z',2);
  await saved(p => !p.shapes.find(s => s.id === 'line').points);
  await key('z',2);
  await saved(p => !p.shapes.find(s => s.id === 'ellipse').locked);
  await click(await point('layer-text', .7));
  await click(await point('line'), 'left', 8);
  await waitFor("!!document.querySelector('[data-selection-member=layer-text]') && !!document.querySelector('[data-selection-member=line]')");
  const textMetrics = () => evaluate(`(() => {
    const text = ${layer('layer-text')}.querySelector('.whitespace-pre');
    const { x, y, width, height } = text.getBoundingClientRect();
    return { x, y, width, height, size: getComputedStyle(text).fontSize };
  })()`);
  const beforeText = await textMetrics();
  await resizeGroup('nw', 28, 14);
  await saved(p => p.headings[0].x > initial.headings[0].x && p.headings[0].y > initial.headings[0].y);
  const afterText = await textMetrics();
  assert.ok(Math.abs(afterText.x - beforeText.x - 28) < 1 && Math.abs(afterText.y - beforeText.y - 14) < 1,
    'The heading follows the resized selection in both axes');
  assert.equal(afterText.size, beforeText.size);
  assert.ok(Math.abs(afterText.width - beforeText.width) < .1 && Math.abs(afterText.height - beforeText.height) < .1,
    'Hug text keeps its rendered content dimensions');
  await key('z', 2);
  await saved(p => p.headings[0].x === initial.headings[0].x && p.headings[0].y === initial.headings[0].y);
  const legacyPoint = await point(legacy.id);
  assert.equal(await evaluate(hit(legacyPoint)), legacy.id);
  await choose(legacyPoint, 'Delete');
  await saved(p => !p.strokes?.length && !p.shapes.some(sh => sh.id === legacy.id));

  for (const shape of initial.shapes) {
    const directional = shape.kind === 'line' || shape.kind === 'arrow';
    const target = directional ? await point(shape.id) : await point(shape.id, .9, .42);
    const svg = `${layer(shape.id)}.querySelector(':scope > svg')`;
    assert.equal(await evaluate(hit(target)), shape.id);
    await choose(target,'Flip horizontal');
    await waitFor(`${svg}.getScreenCTM().a < 0 && ${svg}.getScreenCTM().d > 0`);
    await choose(target,'Flip vertical');
    await waitFor(`${svg}.getScreenCTM().a < 0 && ${svg}.getScreenCTM().d < 0`);
    if (directional) {
      await click(target,'right');
      await waitFor(`Boolean((${menu('Swap fill and stroke')})?.disabled)`);
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
      await waitFor("!document.querySelector('[role=menu]')");
    } else {
      await choose(target,'Swap fill and stroke');
      const fill = shape.strokeWidth ? shape.stroke : 'transparent';
      await waitFor(`${svg}.firstElementChild.getAttribute('fill') === ${JSON.stringify(fill)}
        && ${svg}.firstElementChild.getAttribute('stroke') === ${JSON.stringify(shape.fill)}`);
      await saved(p => p.shapes.find(s => s.id===shape.id)?.fill === fill);
      await key('z',2);
      await waitFor(`${svg}.firstElementChild.getAttribute('fill') === ${JSON.stringify(shape.fill)}`);
    }
  }
  await saved(p => p.shapes.every(s => s.flipX && s.flipY));
  await evaluate('window.beforeShapeReload = true');
  await send('Page.reload',{ignoreCache:true});
  await waitFor(`!window.beforeShapeReload && Boolean(${layer('arrow')}) && ${layer('arrow')}.querySelector(':scope > svg').getScreenCTM().a < 0`);
  console.log('PASS shape commands: four kinds flip, open shapes disable color swap, closed shapes swap and undo, reload preserves mirroring');
  await browser.frameBounds(layer('note-a'));
  await evaluate(`Object.defineProperty(navigator,'clipboard',{ configurable:true,value:{
    write: async items => {window.layerClipboard=items}, read: async () => window.layerClipboard || []
  } })`);
  const a = await point('note-a', .16), b = await point('note-b'), shape = await point('layer-shape', .92, .55);
  // Font metrics change the note height across platforms. Test the same point
  // inside all three objects before and after each stacking command.
  const overlap = await evaluate(`(() => {
    const boxes = [${layer('note-a')}, ${layer('layer-shape')}, ${layer('layer-text')}]
      .map(el => el.getBoundingClientRect());
    const left = Math.max(...boxes.map(b => b.left)), top = Math.max(...boxes.map(b => b.top));
    const right = Math.min(...boxes.map(b => b.right)), bottom = Math.min(...boxes.map(b => b.bottom));
    return right - left > 2 && bottom - top > 2 ? {x:(left+right)/2, y:(top+bottom)/2} : null;
  })()`);
  assert.ok(overlap, 'The note, rectangle and text must share a visible hit area');
  assert.equal(await evaluate(hit(overlap)), 'note-a');
  await choose(a,'Copy properties');
  await choose(b,'Paste properties');
  await waitFor(`getComputedStyle(${layer('note-b')}).backgroundColor === getComputedStyle(${layer('note-a')}).backgroundColor`);
  const styled = (await saved(p => p.stickyNotes[1].bold)).stickyNotes[1];
  assert.deepEqual([styled.color, styled.title, styled.bullets], ['pink','Second note',['Keep content']]);
  await choose(a,'Send to back');
  await waitFor(`${hit(overlap)} === 'layer-shape'`);
  await choose(shape,'Send to back');
  await waitFor(`${hit(overlap)} === 'layer-text'`);
  const exposedNote = await point('note-a', .16, .94);
  assert.equal(await evaluate(hit(exposedNote)), 'note-a');
  await choose(exposedNote,'Bring to front');
  await waitFor(`${hit(overlap)} === 'note-a'`);

  await choose(b,'Cut');
  await waitFor(`!(${layer('note-b')})`);
  const blankPoint = await evaluate(`(() => {const v=document.querySelector('.canvas-viewport'), r=v.getBoundingClientRect();
    for(let y=r.bottom-36;y>r.top+70;y-=12)for(let x=r.left+30;x<r.right-10;x+=12)
      if(document.elementFromPoint(x,y)===v)return {x,y};})()`);
  assert.ok(blankPoint);
  await choose(blankPoint,'Paste');
  await saved(p => p.stickyNotes.some(n => n.title==='Second note' && n.id!=='note-b' && n.bullets[0]==='Keep content'));

  await click(a);
  const exposedShape = await point('layer-shape', .94, .9);
  assert.equal(await evaluate(hit(exposedShape)), 'layer-shape');
  await click(exposedShape,'left',8);
  await choose(a,'Group');
  const grouped = await saved(p => p.stickyNotes[0].groupPath?.length && p.shapes[0].groupPath?.at(-1)===p.stickyNotes[0].groupPath.at(-1));
  const startX = grouped.stickyNotes[0].x, startShapeX = grouped.shapes[0].x;
  const end = await point('layer-board', .43, .55);
  assert.ok(await evaluate(`document.elementFromPoint(${end.x},${end.y})?.tagName==='IFRAME'`));
  await pressed('mousePressed', a);
  for (const t of [.3,.6,1]) await send('Input.dispatchMouseEvent', {type:'mouseMoved',button:'left',buttons:1,
    x:a.x+t*(end.x-a.x),y:a.y+t*(end.y-a.y)});
  await pressed('mouseReleased', end);
  const moved = await saved(p => p.stickyNotes[0].x>startX+50);
  assert.equal(moved.stickyNotes[0].x-startX,moved.shapes[0].x-startShapeX);
  assert.equal(moved.stickyNotes[0].y-grouped.stickyNotes[0].y,moved.shapes[0].y-grouped.shapes[0].y);
  await key('z',2);
  await saved(p=>p.stickyNotes[0].x===startX && p.shapes[0].x===startShapeX && p.shapes[0].groupPath.length===1);
  await key('z',10);
  await saved(p=>p.stickyNotes[0].x===moved.stickyNotes[0].x && p.shapes[0].x===moved.shapes[0].x);
  await choose(await point('note-a',.16),'Ungroup');
  await saved(p=>!p.stickyNotes[0].groupPath?.length && !p.shapes[0].groupPath?.length);
  console.log('PASS canvas layers: real hit order, property paste, cut/paste, group drag across iframe, undo/redo and ungroup persisted');

  await key('p', 0);
  const penBar = `document.querySelector('[role="toolbar"][aria-label="Drawing options"]')`;
  await waitFor(`Boolean(${penBar})`);
  const control = async (bar, title) => {
    const r = await browser.frameBounds(`${bar}.querySelector('button[title="${title}"]')`);
    await click({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  };
  await control(penBar, '4 px');
  await control(penBar, 'Dashed');
  const view = await browser.frameBounds("document.querySelector('.canvas-viewport')");
  const start = { x: view.x + view.width * .35, y: view.y + view.height * .75 };
  const bend = { x: start.x + 40, y: start.y - 44 };
  const finish = { x: bend.x + 44, y: bend.y + 26 };
  const drag = async points => {
    await pressed('mousePressed', points[0]);
    for (const p of points.slice(1)) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, ...p });
    await pressed('mouseReleased', points.at(-1));
  };
  await drag([start, bend, finish]);
  const drawn = (await saved(p => p.shapes.some(sh => sh.kind === 'drawing'))).shapes.find(sh => sh.kind === 'drawing');
  assert.deepEqual([drawn.strokeWidth, drawn.borderStyle, drawn.points.length], [4, 'dashed', 3]);
  await key('v', 0);
  await waitFor(`!(${penBar})`);
  const mid = { x: (start.x + bend.x) / 2, y: (start.y + bend.y) / 2 };
  assert.equal(await evaluate(hit(mid)), drawn.id);
  assert.notEqual(await evaluate(hit({x: finish.x - 14, y: start.y - 3})), drawn.id);
  await click(mid);
  const shapeBar = `document.querySelector('[role="toolbar"][aria-label="Shape actions"]')`;
  await waitFor(`Boolean(${shapeBar})`);
  assert.deepEqual(await evaluate(`Array.from(${shapeBar}.querySelectorAll('button'), b => b.title)`), ['Stroke','Line style','Lock','Comment']);
  assert.deepEqual(await evaluate(`Array.from(${layer(drawn.id)}.querySelectorAll('[data-resize-handle]'), el => el.dataset.resizeHandle).sort()`),
    ['ne', 'nw', 'se', 'sw']);
  const corner = await point(drawn.id, 1, 1);
  assert.equal(await evaluate(`document.elementFromPoint(${corner.x}, ${corner.y})?.dataset.resizeHandle`), 'se');
  await drag([corner, {x: corner.x + 24, y: corner.y + 16}]);
  const resized = (await saved(p => p.shapes.find(s => s.id === drawn.id)?.width > drawn.width + 20)).shapes.find(s => s.id === drawn.id);
  assert.ok(resized.height > drawn.height);
  assert.deepEqual(resized.points, drawn.points);
  await key('z', 2);
  await saved(p => p.shapes.find(s => s.id === drawn.id)?.width === drawn.width);
  await click(mid);
  await control(shapeBar, 'Line style');
  await control(penBar, 'Dotted');
  await saved(p => p.shapes.find(s => s.id === drawn.id)?.borderStyle === 'dotted');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await waitFor(`!(${penBar})`);
  assert.equal(await evaluate(hit(mid)), drawn.id);
  const movedTo = { x: mid.x + 84, y: mid.y + 8 };
  await drag([mid, movedTo]);
  const movedInk = (await saved(p => p.shapes.find(s => s.id === drawn.id)?.x > drawn.x + 30)).shapes.find(s => s.id === drawn.id);
  assert.deepEqual(movedInk.points, drawn.points);
  assert.notEqual(await evaluate(hit(mid)), drawn.id);
  assert.equal(await evaluate(hit(movedTo)), drawn.id);
  await click(movedTo, 'right');
  await waitFor(`document.querySelector('[role="menu"]')?.ariaLabel === "Drawing actions"`);
  assert.equal(await evaluate(`(${menu('Swap fill and stroke')}).disabled`), true);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await choose(movedTo, 'Duplicate');
  await saved(p => p.shapes.filter(s => s.kind === 'drawing').length === 2);
  await key('z', 2);
  await saved(p => p.shapes.filter(s => s.kind === 'drawing').length === 1);
  console.log('PASS freehand: legacy paths, pencil settings, hit testing, four-corner resize, line toolbar, drag, right-click duplicate and undo');
}
