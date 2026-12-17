import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { canvasDriver, saved } from './canvas-driver.mjs';
import { withEmbeddedHost } from './embedded-host.mjs';
import { testProjectLink } from './project-link.mjs';

// In 1.3.8 the first drag on a real HTML node must edit that node, even
// when the board starts selected. A drag on bare paper moves the board.
export async function firstElementGesture(ui, read, expected) {
  const before = (await read()).artboards[0];
  const surface = ui.frame(before.id);
  await ui.waitFor(`${surface} && ${ui.doc}.defaultView.framesReady.has(${surface}.contentWindow)`);
  const bounds = await ui.frameBounds(surface);
  const scale = bounds.width / before.width;
  const view = `${ui.doc}.defaultView`;
  await ui.evaluate(`${view}.firstEdit = null;
    ${view}.frameLoads = 0;
    ${surface}.addEventListener('load', () => ${view}.frameLoads++);
    ${view}.addEventListener('message', e => {
      if (e.source === ${surface}?.contentWindow && e.data?.type === 'select') ${view}.lastSelection = e.data.info;
    });
    ${view}.addEventListener('message', function onEdit(e) {
      if (e.source !== ${surface}?.contentWindow || e.data?.type !== 'edited') return;
      ${view}.firstEdit = e.data.info;
      ${view}.removeEventListener('message',onEdit);
    })`);
  await ui.drag(await ui.point(surface,.36,.13), 34,25);
  const edit = await ui.waitFor(`${view}.firstEdit`);
  if (expected) assert.equal(edit.selector,expected);
  assert.ok(Math.abs(edit.rect.left * scale - 34) < 2 && Math.abs(edit.rect.top * scale - 25) < 2,
    'The HTML node follows the pointer at the current zoom');
  await saved(read, p=>p.artboards.some(a=>a.id===before.id && a.x===before.x && a.y===before.y && a.html!==before.html));
  if (expected === '#title') {
    await ui.evaluate(`window.exportCalls = 0;
      const originalFetch = window.fetch;
      window.fetch = (url,init) => {
        if (url === '/__dc/tool' && JSON.parse(init.body).name === 'app_export_artboard') window.exportCalls++;
        return originalFetch(url,init);
      };`);
    await ui.press(await ui.point(surface,.36,.19), 'right');
    await ui.menu('Copy as SVG');
    await ui.waitFor("window['text/plain']?.includes('>First element</text>')");
    assert.equal(await ui.evaluate('window.exportCalls'),0,'Copy moved text from the live selection, without a Chrome export');
    assert.equal(await ui.evaluate("new DOMParser().parseFromString(window['text/plain'],'image/svg+xml').documentElement.localName"),'svg');
    await ui.evaluate('window.fetch=originalFetch');
  }
  for (const redo of [false,true,false]) {
    await ui.key('z','KeyZ',redo ? 12 : 4);
    await saved(read,p=>p.artboards.some(a=>a.id===before.id && (a.html!==before.html)===redo && a.x===before.x && a.y===before.y));
    const selection = `${view}.lastSelection`;
    await ui.waitFor(`${selection}?.selector === ${JSON.stringify(edit.selector)} &&
      Math.abs(${selection}.rect.left - ${redo ? edit.rect.left : 0}) < 1 &&
      Math.abs(${selection}.rect.top - ${redo ? edit.rect.top : 0}) < 1`);
    assert.equal(await ui.evaluate(`${view}.frameLoads`),0,'Undo and redo must keep the visible artboard document mounted');
  }
}

async function firstGesture(ui, project, id) {
  const { doc, frame, board, q, title, click, rect, point, drag, waitFor, evaluate, key, send } = ui;
  const viewport = q('.canvas-viewport');
  const surface = frame(id);
  const layer = board(id);
  await waitFor(`${surface} && ${doc}.defaultView.framesReady.has(${surface}.contentWindow)`);
  const initial = (await project.read()).artboards.find(b => b.id === id);
  const start = await ui.frameBounds(surface);
  const scale = start.width / initial.width;
  const position = `parseFloat(${layer}.style.left)`;
  const moved = (dx, dy) => `Math.abs(${position} - ${initial.x + dx/scale}) < 2 && Math.abs(parseFloat(${layer}.style.top) - ${initial.y + dy/scale}) < 2 && !${viewport}.hasAttribute('data-canvas-gesture')`;
  // No reload, tool switch, title click or other priming gesture.
  await drag(await point(surface), 39, 31);
  await waitFor(moved(39, 31));
  await saved(project.read, p => p.artboards.some(b => b.id === id && Math.abs(b.x - initial.x - 39 / scale) < 2));
  await key('z', 'KeyZ', 2);
  await waitFor(moved(0, 0));
  await key('ArrowRight', 'ArrowRight', 8);
  await waitFor(`${position} === ${initial.x + 10}`);
  await key('z', 'KeyZ', 2);
  await waitFor(moved(0, 0));
  // Deselection used to leave the frame swallowing every subsequent drag.
  await ui.press({ x: 14, y: 350 });
  await waitFor(`!${layer}.querySelector('[data-resize-handle]')`);
  await drag(await point(surface), 42, 34);
  await waitFor(moved(42, 34));
  await waitFor(`!!${layer}.querySelector('[data-resize-handle]')`);
  const before = await rect(surface);
  await click(title('Pan'));
  await drag(await point(surface), -53, -26, 'left', .6);
  await waitFor(`Math.abs(${surface}.getBoundingClientRect().left - ${before.x - 53}) < 1`);
  await click(title('Select or edit'));
  for (const mode of ['middle', 'space']) {
    const p = await point(surface);
    if (mode === 'space') await send('Input.dispatchKeyEvent', {type:'keyDown', key:' ', code:'Space', windowsVirtualKeyCode:32});
    await drag(p, 24, 19, mode === 'middle' ? 'middle' : 'left');
    if (mode === 'space') await send('Input.dispatchKeyEvent', {type:'keyUp', key:' ', code:'Space', windowsVirtualKeyCode:32});
    await waitFor(`Math.abs(${surface}.getBoundingClientRect().left + ${start.width / 2} - ${p.x + 24}) < 1`);
  }
  assert.ok(await evaluate(moved(42,34)), 'panning changes the camera only');
  assert.deepEqual(await evaluate(`${doc}.defaultView.errors`), []);
  await saved(project.read, p => p.artboards.some(b => b.id === id && Math.abs(b.x - initial.x - 42 / scale) < 2));
}

export async function testEntry({ open, tool, ui, size }) {
  const fresh = await open();
  await ui.send('Page.navigate', { url: fresh.url });
  await ui.waitFor("!!document.querySelector('.canvas-viewport')");
  assert.equal(await ui.evaluate("document.querySelectorAll('[data-canvas-object]').length"), 0);
  const [first] = await fresh.add('Cold start');
  await firstGesture(ui, fresh, first.id);
  console.log('PASS empty browser → live MCP creation → first drag, nudge, undo, reselect, hand/middle/Space pan');
  const before = (await fresh.read()).artboards[0];
  await ui.send('Page.reload');
  await ui.waitFor(`${ui.board(first.id)} && parseFloat(${ui.board(first.id)}.style.left) === ${before.x}`);
  await firstGesture(ui, fresh, first.id);
  console.log('PASS existing browser project → restored position and first drag');
  const layer = ui.board(first.id);
  // Inspecting a child must not swallow a later press on the blank paper.
  const paper = ui.frame(first.id);
  await ui.frameBounds(paper);
  await ui.press(await ui.point(paper, .33, .13));
  await ui.waitFor(`!!document.querySelector('[aria-label="Selection actions"]') && !${layer}.querySelector('[data-resize-handle]')`);
  const startRect = await ui.frameBounds(paper);
  const left = `parseFloat(${layer}.style.left)`;
  const originalLeft = await ui.evaluate(left);
  await ui.drag(await ui.point(paper, .3, .74), 45, 28);
  await ui.waitFor(`Math.abs((${left} - ${originalLeft}) * ${startRect.width/first.width} - 45) <= 2 && !!${layer}.querySelector('[data-resize-handle]')`);
  await ui.key('z','KeyZ',2);
  await ui.waitFor(`${left} === ${originalLeft}`);
  console.log('PASS inspecting text → drag bare artboard without an extra click → restore with one undo');
  for (const factor of [.5, .75, 2]) {
    await ui.click(ui.q('button[aria-label^="Zoom,"]'));
    await ui.menu(factor*100 + '%');
    const surface = ui.frame(first.id);
    await ui.waitFor(`Math.abs(${surface}.getBoundingClientRect().width - ${first.width * factor}) < 1`);
    const r = await ui.frameBounds(surface);
    const x = `parseFloat(${layer}.style.left)`;
    const initial = await ui.evaluate(x);
    const start = { x:r.left+r.width/2, y:Math.max(160,r.top+r.height/2) };
    const end = { x:start.x+60, y:start.y+38 };
    const active = "document.querySelector('.canvas-viewport').hasAttribute('data-canvas-gesture')";
    await ui.waitFor(`document.elementFromPoint(${start.x},${start.y}) === ${surface} && !${active}`);
    await ui.evaluate(`(() => {
      window.dragTrace?.abort();
      window.dragTrace = new AbortController();
      const options = { signal:window.dragTrace.signal, capture:true };
      window.zoomEvents = [];
      for(const kind of ['pointerdown','pointermove','pointerup','pointercancel','blur']) {
        window.addEventListener(kind, e => window.zoomEvents.push([kind,e.target?.tagName,e.isTrusted,e.clientX,e.clientY]), options);
      }
      window.addEventListener('message', e => {
        if(e.source === ${surface}?.contentWindow)
          window.zoomEvents.push([e.data.type,e.data.kind,e.data.clientX,e.data.clientY,e.data.info?.selector]);
      },options);
    })()`);
    await ui.send('Input.dispatchMouseEvent', { type:'mouseMoved', ...start, buttons:0 });
    await ui.mouse('mousePressed', start);
    try {
      // A host press can claim the board only once the pointer starts moving.
      await ui.mouse('mouseMoved', {x:start.x+30,y:start.y+19});
      await ui.waitFor(active);
      await ui.waitFor(`Math.abs((${x} - ${initial}) * ${factor} - 30) <= 2`);
      await ui.mouse('mouseMoved', end);
    } catch (error) {
      const state = await ui.evaluate(`[${x}, ${surface}.getBoundingClientRect().toJSON(),window.zoomEvents.slice(-16)]`);
      throw new Error(`Zoom ${factor} from ${initial}: ${JSON.stringify(state)}. ${error.message}`);
    } finally {
      await ui.mouse('mouseReleased', end);
      await ui.evaluate('window.dragTrace.abort()');
    }
    await ui.waitFor(`!${active} && Math.abs((${x} - ${initial}) * ${factor} - 60) <= 2`);
    await ui.key('z','KeyZ',2);
    await ui.waitFor(`${x} === ${initial}`);
  }
  console.log('PASS board travel at 50%, 75% and 200% matches screen distance');

  const content = await open();
  await ui.send('Page.navigate',{url:content.url});
  await ui.waitFor("!!document.querySelector('.canvas-viewport')");
  await content.add('First element');
  await firstElementGesture(ui,content.read,'#title');
  await ui.send('Page.reload');
  await firstElementGesture(ui,content.read,'#title');
  console.log('PASS live creation and rejoin: first drag edits the heading, leaves its board fixed and undoes independently');

  await withEmbeddedHost(async url => {
    await size(460, 780);
    const embedded = canvasDriver(ui, true);
    for (const join of [false, true]) {
      const project = await open();
      const existing = join && await project.add('Already here');
      await ui.send('Page.navigate', { url: url + '/?live' });
      await ui.waitFor('window.fixture?.ready');
      await ui.evaluate(`window.fixture.open('${project.projectId}', ${join ? 120000 : 0})`);
      if (join) await embedded.click(embedded.button('Open canvas in side panel'));
      await ui.waitFor(`!!${embedded.q('.canvas-viewport')}`);
      const [ab] = existing || await project.add('Live panel');
      await firstGesture(embedded, project, ab.id);
      await embedded.click(embedded.title('Exit full screen'));
      await embedded.click(embedded.button('Open canvas in side panel'));
      await ui.waitFor(`!!${embedded.frame(ab.id)}`);
      assert.deepEqual(await ui.evaluate('window.fixture.requests'), ['fullscreen','inline','fullscreen']);
      console.log('PASS narrow embedded host: ' + (join ? 'historical rejoin' : 'first live creation') + ', dragging, panel collapse and return');
    }
  }, tool);
  await size();
}

// A second view can open before a drag is saved or while its reply is
// in transit. Neither case represents another editor changing the board.
async function secondOpen({ ui, open, tool, data }, delayedAck) {
  const project = await open();
  const { projectId } = project;
  const [ab] = await project.add('Shared');
  const before = (await project.read()).artboards[0];
  const child = canvasDriver(ui, true);
  const frame = child.frame(ab.id);
  const board = child.board(ab.id);
  const viewport = child.q('.canvas-viewport');
  const at = (x, y) => `parseFloat(${board}.style.left) === ${x} &&
    parseFloat(${board}.style.top) === ${y} && !${viewport}.hasAttribute('data-canvas-gesture')`;
  const persisted = (x, y) => saved(project.read, p => p.artboards.some(b => b.id === ab.id && b.x === x && b.y === y));
  const moved = { x: before.x + 51, y: before.y + 32 };
  let release;
  const held = new Promise(resolve => { release = resolve; });
  let polls = 0;
  let acknowledge;
  const waitingForAck = new Promise(resolve => { acknowledge = resolve; });
  await withEmbeddedHost(async host => {
    try {
      await ui.send('Page.navigate', { url: host + '/?live' });
      await ui.waitFor('window.fixture?.ready');
      await ui.evaluate(`window.fixture.open('${projectId}')`);
      await ui.waitFor(`${frame} && ${child.doc}.defaultView.framesReady.has(${frame}.contentWindow)`);
      await ui.frameBounds(frame);
      await saved(async () => polls, n => n > 0);
      const opened = await data('open_design_canvas',{ projectId });
      assert.equal(opened.projectId, projectId);
      await child.drag(await child.point(frame), 51, 32);
      await ui.waitFor(at(moved.x, moved.y));
      if (!delayedAck) release();
      await persisted(moved.x, moved.y);
      if (delayedAck) release();
      // A second poll proves the editor handled the first reply. In the
      // delayed case that reply reports a revision the save hasn't confirmed.
      await saved(async () => polls, n => n >= 2);
      acknowledge();
      // CDP sends keys to the focused frame. A drag can finish with focus
      // still on the outer host. Target the editor before testing its undo stack.
      await ui.evaluate(`${viewport}.focus({ preventScroll: true })`);
      await ui.waitFor(`${child.doc}.hasFocus() && ${child.doc}.activeElement === ${viewport}`);
      await child.key('z','KeyZ',2);
      await ui.waitFor(at(before.x, before.y));
      await persisted(before.x, before.y);
      if (!delayedAck) {
        for (const [action, pos] of [['Redo', moved], ['Undo', before]]) {
          await child.click(child.q('button[aria-label^="Zoom,"]'));
          await child.menu(action);
          await ui.waitFor(at(pos.x, pos.y));
          await persisted(pos.x, pos.y);
        }
      }
      await project.add('Remote edit');
      await ui.waitFor(`${child.doc}.body.innerText.includes('Remote edit')`);
      await child.click(child.q('button[aria-label^="Zoom,"]'));
      await ui.waitFor(`(${child.item('Undo')})?.disabled && (${child.item('Redo')})?.disabled`);
      console.log('PASS second open preserves drag and undo ' +
        (delayedAck ? 'before save acknowledgement' : 'during debounce') + ', remote edit resets stale history');
    } finally { release(); acknowledge(); }
  }, async (name,args) => {
    if (name === 'app_poll') {
      polls++;
      if (polls === 1) await held;
    }
    const result = await tool(name,args);
    if (delayedAck && name === 'app_save_board') await waitingForAck;
    return result;
  });
  return before;
}

// A background tab stops polling. Cross the old six-second heartbeat expiry
// before editing, then let the original editor catch up on visibilitychange.
async function hiddenRevisions({ ui, open, tool, data }) {
  const project = await open();
  const [ab] = await project.add('Background board');
  const ref = { projectId: project.projectId, artboardId: ab.id };
  const initial = await data('read_artboard', ref);
  const child = canvasDriver(ui, true);
  const frame = child.frame(ab.id);
  let lastPoll = 0;
  await withEmbeddedHost(async host => {
    await ui.send('Page.navigate', { url: host + '/?live' });
    await ui.waitFor('window.fixture?.ready');
    await ui.evaluate(`window.fixture.open('${project.projectId}')`);
    await ui.waitFor(`${frame} && ${child.doc}.defaultView.framesReady.has(${frame}.contentWindow)`);
    await saved(async () => lastPoll, t => t > 0);
    // Body edits arrive in place. Read the artboard's rendered tree because
    // the iframe's original srcdoc stays unchanged after these updates.
    await ui.evaluate(`
      window.fixture.editor = ${child.doc};
      window.fixture.editor.defaultView.addEventListener('message', event => {
        if (event.source === ${frame}?.contentWindow && event.data?.tree) {
          window.fixture.rendered = JSON.stringify(event.data.tree);
        }
      });
      Object.defineProperty(window.fixture.editor, 'hidden', { configurable: true, value: true });
      window.fixture.editor.dispatchEvent(new Event('visibilitychange'));
    `);
    await delay(7000);
    assert.ok(Date.now() - lastPoll >= 6000, 'the hidden editor stopped polling');
    let baseVersion = initial.htmlVersion;
    for (const text of ['First revision', 'Latest revision']) {
      const result = await tool('update_artboard', {
        ...ref, baseVersion, html: initial.html.replace('Subtitle', text), summary: text,
      });
      assert.equal(result.structuredContent.projectId, ref.projectId);
      assert.doesNotMatch(result.content[0].text, /open_design_canvas/i);
      assert.equal(result.structuredContent.openedAt, undefined);
      assert.equal(result._meta?.preferSidePanel, undefined);
      assert.equal(result._meta?.browserUrl, undefined);
      baseVersion = result.structuredContent.htmlVersion;
    }
    assert.ok(await ui.evaluate(`!window.fixture.rendered?.includes('revision')`));
    await ui.evaluate(`
      delete window.fixture.editor.hidden;
      window.fixture.editor.dispatchEvent(new Event('visibilitychange'));
    `);
    await ui.waitFor("window.fixture.rendered?.includes('Latest revision')");
    assert.ok(await ui.evaluate(`window.fixture.editor === ${child.doc}`));
    assert.deepEqual(await ui.evaluate('window.fixture.requests'), ['fullscreen']);
    assert.deepEqual(await ui.evaluate('window.fixture.links'), []);
    console.log('PASS two edits after seven seconds hidden sync into the same panel without reopening');
  }, async (name, args) => {
    const result = await tool(name, args);
    if (name === 'app_poll') lastPoll = Date.now();
    return result;
  });
}

export async function testJoin(context) {
  const { ui, open, data } = context;
  await hiddenRevisions(context);
  const before = await secondOpen(context, true);
  await secondOpen(context, false);
  const remote = await open();
  await ui.send('Page.navigate',{url:remote.url});
  await ui.waitFor("!!document.querySelector('.canvas-viewport')");
  await data('app_save_board',{ project: { ...await remote.read(), artboards:[{ ...before, x:4800, y:2400 }] } });
  const el = ui.frame(before.id);
  await ui.waitFor(`!!${el}`);
  const r = await ui.frameBounds(el);
  assert.ok(r.x > 0 && r.right < 1280 && r.y > 80 && r.bottom < 860, 'the first peer-created board is on screen');
  await firstGesture(ui, remote, before.id);
  console.log('PASS first board added from another editor auto-fits and accepts the first drag');
  await testProjectLink(context, remote);
}
