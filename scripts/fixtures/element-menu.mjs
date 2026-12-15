import assert from 'node:assert/strict';

/** Right-click the rendered artboard, activate the menu with a real pointer and inspect the result. */
export async function testElementMenu(browser, url) {
  const { send, evaluate, waitFor } = browser;
  await send('Page.navigate', { url });
  await waitFor("document.body?.innerText.includes('Menu fixture') && !!document.querySelector('iframe[title=Artboard]')");
  const artboard = "document.querySelector('iframe[title=Artboard]')";
  const initialBox = await browser.frameBounds(artboard);
  let target, frameSession;
  async function frame(expr) {
    const { frameTree } = await send('Page.getFrameTree');
    const frameId = frameTree.childFrames?.[0]?.frame.id;
    let contextId;
    let sessionId;
    if (frameId) {
      contextId = (await send('Page.createIsolatedWorld', { frameId, worldName: 'verify-menu' })).executionContextId;
    } else {
      const { targetInfos } = await browser.call('Target.getTargets');
      const id = targetInfos.find(t => t.type === 'iframe' && t.url === 'about:srcdoc')?.targetId;
      assert.ok(id, 'The real artboard iframe is available');
      if (id !== target) {
        target = id;
        frameSession = (await browser.call('Target.attachToTarget', { targetId: id, flatten: true })).sessionId;
      }
      sessionId = frameSession;
    }
    const params = { expression: expr, contextId, returnByValue: true };
    const { result, exceptionDetails } = sessionId ? await browser.call('Runtime.evaluate', params, sessionId) : await send('Runtime.evaluate', params);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || expr);
    return result.value;
  }
  async function inside(expr) {
    for (let n = 0; n < 120; n++) {
      if (await frame(expr)) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error('Menu command did not produce ' + expr);
  }
  async function click(x, y, button = 'left', modifiers = 0) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers });
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mouseReleased' ? 0 : button === 'right' ? 2 : 1, clickCount: 1, modifiers });
    }
  }
  async function point(selector) {
    const candidates = await frame(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      const rect = element.getBoundingClientRect();
      const positions = [.5,.25,.75,.125,.875,.06,.94,.02,.98];
      const points = [];
      for (const fy of positions) for (const fx of positions) {
        const x = rect.left + fx * rect.width, y = rect.top + fy * rect.height;
        if (document.elementFromPoint(x, y) === element) points.push([x / innerWidth, y / innerHeight]);
      }
      return points;
    })()`);
    // The selection toolbar and resize handles sit outside the sandboxed frame.
    const spot = await evaluate(`(() => {
      const iframe = ${artboard}, rect = iframe.getBoundingClientRect();
      for (const [fx, fy] of ${JSON.stringify(candidates)}) {
        const x = rect.left + fx * rect.width, y = rect.top + fy * rect.height;
        if (document.elementFromPoint(x, y) === iframe) return [x, y];
      }
    })()`);
    assert.ok(spot, 'Can hit ' + selector + ' through the visible artboard');
    return spot;
  }
  let trace = '';
  const menu = "document.querySelector('[role=menu]')";
  const menuItem = label => `[...document.querySelectorAll('[role=menuitem]')].find(b=>b.firstElementChild.textContent === ${JSON.stringify(label)})`;
  async function open(selector) {
    trace = selector;
    await click(...await point(selector), 'right');
    // Canvas and artboard menus also use role=menu. Wait for the element
    // commands before reading their disabled state, even on a slow renderer.
    try {
      await waitFor(`Boolean(${menuItem('Move to first')})`);
    } catch (error) {
      const labels = await evaluate(`[...document.querySelectorAll('[role=menuitem]')].map(b => b.firstElementChild?.textContent)`);
      throw new Error('Expected element menu on ' + selector + ', got ' + JSON.stringify(labels), { cause: error });
    }
  }
  async function choose(label) {
    const button = menuItem(label);
    await waitFor(`Boolean(${button})`);
    assert.equal(await evaluate(`Boolean(${button}) && !(${button}).disabled`), true, label + ' is available on ' + await frame("document.querySelector('[data-dc-sel]')?.outerHTML.slice(0,160)") + ' at ' + trace);
    const rect = await evaluate(`(() => { const b = ${button}; b.scrollIntoView({block:'nearest'}); return b.getBoundingClientRect().toJSON() })()`);
    await click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await waitFor(`!(${menu})`);
  }
  const run = async (selector, label) => { await open(selector); await choose(label); };
  await evaluate(`Object.defineProperty(navigator,'clipboard',{ configurable:true,value:{
    writeText: async v=>window.menuText=v,
    write: async items => {
      window.menuData = {};
      for (const item of items) for (const type of item.types) {
        if (type === 'image/png') {
          window.pngStage = 'waiting for renderer';
          try {
            const blob = await item.getType(type);
            const header = new DataView(await blob.slice(0, 24).arrayBuffer());
            window.menuData[type] = {
              mime: blob.type, size: blob.size, width: header.getUint32(16), height: header.getUint32(20),
              signature: Array.from(new Uint8Array(header.buffer, 0, 8)),
            };
            window.pngStage = 'written';
          } catch (error) {
            window.pngStage = 'rejected: ' + error.message;
            throw error;
          }
        } else {
          window.menuData[type] = await (await item.getType(type)).text();
          if (type === 'text/plain') window.menuText = window.menuData[type];
        }
      }
    },
    read:async()=>[]
  }})`);
  async function copyPng(selector) {
    await evaluate("window.menuData = {}; window.pngStage = 'waiting for clipboard.write'");
    await run(selector, 'Copy as PNG');
    // Each PNG render may cold-start a second Chrome process. Wait for data,
    // with the renderer's startup and command budgets, never a fixed sleep.
    try {
      const result = await waitFor(`window.menuData['image/png'] ||
        (window.pngStage.startsWith('rejected:') && {error:window.pngStage})`, 30000);
      assert.ok(!result.error, result.error);
      assert.equal(result.mime, 'image/png');
      assert.deepEqual(result.signature, [137, 80, 78, 71, 13, 10, 26, 10]);
      assert.ok(result.size > 24 && result.width > 0 && result.height > 0);
    } catch (error) {
      const state = await evaluate(`[window.pngStage, document.querySelector('[role="status"]')?.textContent]`);
      throw new Error('Copy as PNG on ' + selector + ' (' + state.join(', ') + '): ' + error.message);
    }
  }
  // The system clipboard is available even before this canvas has made its first copy.
  await evaluate("localStorage.removeItem('design-canvas.clipboard.v1')");
  await click(...await point('#title'));
  const selected = await frame("document.querySelector('#title').getBoundingClientRect().toJSON()");
  const toolbar = await browser.frameBounds(`document.querySelector('[aria-label="Selection actions"]')`);
  const scale = initialBox.width / 480;
  assert.ok(toolbar.bottom <= initialBox.y + selected.top * scale + 1 ||
    toolbar.top >= initialBox.y + selected.bottom * scale - 1, 'The toolbar leaves its selected element exposed');
  await open('#title');
  assert.ok(await evaluate(`(${menuItem('Move to first')}).disabled && !(${menuItem('Move to last')}).disabled && !(${menuItem('Paste')}).disabled`));
  assert.ok(await evaluate(`(${menuItem('Detach instance')}).disabled && (${menuItem('Paste properties')}).disabled`));
  await choose('Copy properties');
  // Magnify the tightly spaced text rows so the toolbar has room between successive targets.
  const zoomLabel = "document.querySelector('button[aria-label^=Zoom]').getAttribute('aria-label')";
  const previousZoom = await evaluate(zoomLabel);
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', modifiers: 2, deltaX: 0, deltaY: -110,
    x: initialBox.x + initialBox.width * .35, y: initialBox.y + initialBox.height * .30 });
  await waitFor(`${zoomLabel} !== ${JSON.stringify(previousZoom)}`);
  await browser.frameBounds(artboard);
  await run('#subtitle', 'Paste properties');
  await inside("getComputedStyle(subtitle).color==='rgb(120, 30, 60)'");
  await run('#title', 'Duplicate');
  const copy = '[id^="title-copy-"]';
  await inside(`Boolean(document.querySelector('${copy}')) && getComputedStyle(document.querySelector('${copy}')).color===getComputedStyle(title).color`);
  await run(copy, 'Delete');
  await inside(`!document.querySelector('${copy}')`);
  await run('#title', 'Move to last');
  await inside("title===document.querySelector('section').lastElementChild");
  await open('#title');
  assert.ok(await evaluate(`(${menuItem('Move to last')}).disabled`));
  await choose('Move to first');
  await inside("title===document.querySelector('section').firstElementChild");
  await run('#title', 'Group');
  await inside("!!title.dataset.dcGroups");
  await run('#title', 'Ungroup');
  await inside("!title.dataset.dcGroups");
  await run('#title', 'Lock');
  await open('#title');
  assert.ok(await evaluate(`(${menuItem('Delete')}).disabled && (${menuItem('Duplicate')}).disabled`));
  await choose('Unlock');
  for (const mode of ['flex','grid']) {
    await run('#title', 'Wrap in ' + mode);
    await inside(`title.parentElement.style.display==='${mode}'`);
    // Hit the selected layout's own interior, away from its selection handles and child.
    await open(':has(> #title)');
    trace = 'unwrap '+mode;
    await choose('Ungroup');
    await inside("title.parentElement.tagName==='SECTION'");
  }
  await run('#word','Flip horizontal');
  await inside("word.style.display==='inline-block' && word.style.scale.startsWith('-1')");
  await run('#word','Flip vertical');
  await inside("word.style.scale==='-1' || word.style.scale==='-1 -1'");
  await run('#mark rect','Swap fill and stroke');
  await inside("getComputedStyle(document.querySelector('#mark rect')).fill==='rgb(0, 0, 255)'");
  await run('#mark rect','Copy as SVG');
  await waitFor("window.menuText?.includes('<svg') && !window.menuText.includes('<foreignObject')");
  await copyPng('#mark rect');
  await run('#title','Copy as HTML');
  await waitFor("window.menuText?.includes('<h1')");
  await run('#mark rect','Copy');
  await waitFor("window.menuData?.['text/html']?.includes('<svg')");
  await run('#mark rect','Paste');
  await inside("document.querySelectorAll('svg').length===2");
  await run('svg:nth-of-type(2) rect','Cut');
  await inside("document.querySelectorAll('svg').length===1");
  await click(...await point('#title'));
  await click(...await point('#word'), 'left', 8);
  await inside("document.querySelectorAll('[data-dc-sel]').length===2");
  await run('#word','Copy as HTML');
  await waitFor("window.menuText?.includes('<h1') && window.menuText.includes('<span')");
  await run('#word','Copy as SVG');
  await waitFor("window.menuText?.includes('<text') && !window.menuText.includes('<foreignObject')");
  await copyPng('#word');
  await click(...await point('#title'));
  await run('#title','Scale…');
  await waitFor("Boolean(document.querySelector('#element-scale'))");
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await run('#title','Ungroup');
  await inside("!document.querySelector('h1') && Boolean([...document.querySelectorAll('span[data-dc-sel]')].find(n=>n.textContent==='One'))");
  console.log('PASS element context menu: clipboard formats, duplicate, cut, ordering, lock, properties, group, text release, flex/grid, flips, SVG paint and scale');
}
