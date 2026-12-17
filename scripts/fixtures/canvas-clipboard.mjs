import assert from 'node:assert/strict';

/** Exercise the real frame protocol and mounted canvas, with a local clipboard instead of the user's pasteboard. */
export async function testCanvasClipboard(browser, url, source, dest) {
  const { send, evaluate, waitFor } = browser;
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (window === top) {
    window.fixtureEvents = [];
    window.addEventListener('message', e => {
      const frame = [...document.querySelectorAll('iframe')].find(f => f.contentWindow === e.source);
      if (frame) fixtureEvents.push({ board: frame.closest('[data-canvas-object]').dataset.canvasObject, ...e.data });
    });
    Object.defineProperty(navigator, 'clipboard', { value: {
      write: async items => { window.fixtureClipboard = items },
      writeText: async text => { window.fixtureText = text },
      read: async () => window.fixtureReadEmpty ? [] : window.fixtureClipboard || [],
    } });
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = async (request) => request.name === 'clipboard-read' ? { state: 'granted' } : query(request);
    window.pasteFixture = async () => {
      const data = new DataTransfer();
      for (const item of window.fixtureClipboard || []) for (const type of item.types) data.setData(type, await (await item.getType(type)).text());
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    };
  }` });
  await send('Page.navigate', { url });
  const selector = (id, suffix) => `document.querySelector('[data-canvas-object="${id}"] ${suffix}')`;
  const count = "document.querySelectorAll('iframe[title=\"Artboard\"]').length";
  const info = id => `window.fixtureEvents.filter(e => e.board === '${id}' && 'info' in e).at(-1)?.info`;
  const body = id => `window.fixtureEvents.filter(e => e.board === '${id}' && e.type === 'edited').at(-1)?.bodyHtml`;
  const click = async (x, y, modifiers = 0) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, modifiers });
  };
  const clickElement = async expression => {
    await waitFor(`Boolean(${expression})`);
    const r = await browser.frameBounds(`(${expression})`);
    await click(r.x + r.width / 2, r.y + r.height / 2);
  };
  const findBlank = () => evaluate(`(() => {
    const v = document.querySelector('.canvas-viewport');
    const r = v.getBoundingClientRect();
    for (let y = r.y + 72; y < r.bottom - 4; y += 10) for (let x = r.x + 8; x < r.right; x += 10) {
      if (document.elementFromPoint(x,y) === v) return {x,y};
    }
  })()`);
  const contextAction = async (x, y, label) => {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x, y, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
    }
    const item = `Array.from(document.querySelectorAll('[role="menuitem"]')).find(button => button.firstElementChild.textContent === '${label}')`;
    await waitFor(`Boolean(${item})`);
    const r = await evaluate(`(${item}).getBoundingClientRect().toJSON()`);
    await click(r.x + r.width / 2, r.y + r.height / 2);
    await waitFor(`!(${item})`);
  };
  const key = async (letter, character = letter, modifiers = 2) => {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {
      type, key: character, code: 'Key' + letter.toUpperCase(), windowsVirtualKeyCode: letter.toUpperCase().charCodeAt(0), modifiers,
    });
  };
  await waitFor(`window.fixtureEvents?.some(e => e.board === '${source}' && e.type === 'ready') && Boolean(${selector(dest, 'iframe')})`);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('iframe[title=Artboard]'), frame => [frame.getAttribute('sandbox'), frame.hasAttribute('srcdoc')])"),
    [['allow-scripts', true], ['allow-scripts', true]], 'Both artboards render in opaque-origin iframes');
  const destBoard = `document.querySelector('[data-canvas-object="${dest}"]')`;
  const button = (scope, label) => `Array.from(${scope}.querySelectorAll('button')).find(b => b.textContent.trim() === '${label}')`;
  const playing = `${destBoard}.dataset.dcLiveArtboard === 'true'`;
  await clickElement(button(destBoard, 'PLAY'));
  await clickElement(button('document', 'Play on canvas'));
  await waitFor(playing);
  const frame = await browser.frameBounds(selector(source, 'iframe'));
  await click(frame.x + frame.width / 2, frame.y + frame.height * .12);
  await waitFor(`${info(source)}?.selector === '#clip-title'`);
  const x = frame.x + frame.width / 2, y = frame.y + frame.height * .12;
  await contextAction(x, y, 'Copy');
  await waitFor('window.fixtureClipboard?.length');
  const copy = await evaluate("JSON.parse(localStorage.getItem('design-canvas.clipboard.v1')).clip");
  assert.equal(copy.kind, 'elements');
  assert.equal(copy.source, source);
  assert.equal(copy.items.length, 1);
  assert.match(copy.items[0].svg, /<text[ >]/);
  assert.doesNotMatch(copy.items[0].svg, /foreignObject/);
  assert.ok(await evaluate("window.fixtureClipboard[0].types.includes('text/html')"));

  const preview = await browser.frameBounds(selector(dest, 'iframe'));
  await click(preview.x + preview.width / 2, preview.y + preview.height * .65);
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
  await waitFor(`fixtureEvents.some(e => e.board === '${dest}' && e.prototypeKey === 'Delete')`);
  assert.equal(await evaluate(`fixtureEvents.some(e => e.board === '${dest}' && e.kind === 'keydown' && e.key === 'Delete')`), false);
  assert.equal(await evaluate(count), 2);
  // Some embedded hosts advertise a readable clipboard but return no items.
  await evaluate('window.fixtureReadEmpty = true');
  await contextAction(x, y, 'Paste');
  await evaluate('window.fixtureReadEmpty = false');
  await waitFor(`${body(source)}?.includes('clip-title-copy-')`);
  const siblings = await evaluate(`new DOMParser().parseFromString(${body(source)}, 'text/html').querySelectorAll('section > h1').length`);
  assert.equal(siblings, 2, 'Paste after the selected heading in normal flow');
  await key('z');
  await waitFor(`${info(source)} === null`);
  await click(x, y);
  await waitFor(`${info(source)}?.selector === '#clip-title'`);
  await key('d');
  await waitFor(`/clip-title-copy-/.test(${info(source)}?.selector)`);
  assert.equal(await evaluate(count), 2, 'Duplicate edits the heading in the other artboard');
  await key('z');
  await waitFor(`${info(source)} === null`);

  // Undo the next duplication in the same task, before React can paint the changed HTML.
  await click(x, y);
  await waitFor(`${info(source)}?.selector === '#clip-title'`);
  const lastLoad = id => `fixtureEvents.filter(e => e.board === '${id}' && e.type === 'ready').at(-1)?.dc`;
  const playingLoad = await evaluate(lastLoad(dest));
  await evaluate(`window.addEventListener('message', function undoBeforePaint(e) {
    if (e.source !== ${selector(source, 'iframe')}.contentWindow || e.data.type !== 'edited' || !e.data.info?.id.startsWith('clip-title-copy-')) return;
    window.removeEventListener('message', undoBeforePaint);
    window.fixtureUndoLoad = e.data.dc;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true, cancelable: true }));
  })`);
  await key('d');
  await waitFor(`window.fixtureUndoLoad && ${info(source)} === null && fixtureEvents.filter(e=>e.board==='${source}' && e.type==='restored').length === 3`);
  assert.equal(await evaluate(lastLoad(source)), await evaluate('window.fixtureUndoLoad'), 'Undo during paste keeps the source frame mounted');
  assert.equal(await evaluate(`JSON.stringify(fixtureEvents.filter(e=>e.board==='${source}' && e.type==='restored').at(-1).tree).includes('clip-title-copy-')`), false);
  assert.equal(await evaluate(lastLoad(dest)), playingLoad, 'Undo preserves the other playing artboard');

  const emptyCanvas = await findBlank();
  await contextAction(emptyCanvas.x, emptyCanvas.y, 'Paste');
  await waitFor(`${count} === 3`);
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('[title="Double-click to rename artboard"]')).at(-1).textContent`), 'Artboard 1');
  assert.equal(await evaluate(playing), true);
  await key('z');
  await waitFor(`${count} === 2`);
  await clickElement(button(destBoard, 'EDIT'));
  const header = await evaluate(`${selector(dest, '[title="Double-click to rename artboard"]')}.getBoundingClientRect().toJSON()`);
  await click(header.x + header.width / 2, header.y + header.height / 2);
  await evaluate('void window.pasteFixture()');
  await waitFor(`${body(dest)}?.includes('clip-title-copy-')`);
  const rect = await evaluate(`${info(dest)}.rect`);
  const rootStyle = await evaluate(`new DOMParser().parseFromString(${body(dest)}, 'text/html').querySelector('body > h1').style.color`);
  assert.equal(rootStyle, 'rgb(120, 30, 60)');
  assert.ok(Math.abs(rect.left - 20) <= 1 && Math.abs(rect.top - 12) <= 1, 'Cross-artboard paste keeps source coordinates');
  await key('z');

  const blank = await findBlank();
  await click(blank.x, blank.y);
  const initial = await evaluate(count);
  await evaluate('void window.pasteFixture()');
  await waitFor(`${count} === ${initial + 1}`);
  const newBoard = await evaluate(`Array.from(document.querySelectorAll('iframe[title="Artboard"]')).at(-1).parentElement.parentElement.getBoundingClientRect().toJSON()`);
  assert.ok(Math.abs(newBoard.x + newBoard.width / 2 - blank.x) <= 1 && Math.abs(newBoard.y + newBoard.height / 2 - blank.y) <= 1, 'New artboard is centered on the canvas click');
  // A plain-text copy from another application must never revive a cached selection.
  await key('z');
  await waitFor(`${count} === ${initial}`);
  await click(blank.x, blank.y);
  await evaluate(`window.fixtureClipboard = [new ClipboardItem({ 'text/plain': new Blob(['other application'], { type: 'text/plain' }) })];void window.pasteFixture()`);
  await waitFor("Array.from(document.querySelectorAll('[data-canvas-heading]')).some(el => el.textContent.includes('other application'))");
  assert.equal(await evaluate(count), initial, 'Plain text becomes an editable canvas heading');
  await key('z');
  await waitFor("!Array.from(document.querySelectorAll('[data-canvas-heading]')).some(el => el.textContent.includes('other application'))");
  await click(blank.x, blank.y);
  // Context-menu Paste reads another app's current SVG even after an internal copy.
  await evaluate(`window.fixtureClipboard = [new ClipboardItem({ 'text/plain': new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="144" height="84"><rect width="144" height="84" fill="#2156ac"/></svg>'], { type: 'text/plain' }) })]`);
  await contextAction(blank.x, blank.y, 'Paste');
  await waitFor(`${count} === ${initial + 1}`);
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('iframe[title="Artboard"]')).at(-1).srcdoc.includes('#2156ac')`), true);
  await key('z');
  await waitFor(`${count} === ${initial}`);
  const claude = (src) => {
    const artboards = typeof src === 'string' ? [{title:'Static sample',src}] : src;
    const payload = { appifact:1,kind:'design-artboards',data:{artboards} };
    const html = '<span data-appifact-object="'+Buffer.from(JSON.stringify(payload)).toString('base64')+'"></span>';
    return evaluate(`window.fixtureClipboard = [new ClipboardItem({'text/html':new Blob([${JSON.stringify(html)}],{type:'text/html'})})]`);
  };
  await claude('<x-dc><p sc-if="ready">Example {{name}}</p><input placeholder="Name"></x-dc><script src="support.js"></script>');
  await evaluate('void window.pasteFixture()');
  await waitFor(`${count} === ${initial+1} && ['1 of 1 artboards','templates','controls','Scripts'].every(word=>document.querySelector('span[role=status]')?.innerText.includes(word))`);
  await key('z');
  await waitFor(`${count} === ${initial}`);
  await claude('<div id="root"></div><script>mount()</script>');
  await contextAction(blank.x, blank.y, 'Paste');
  await waitFor("document.querySelector('span[role=status]')?.innerText.includes('Skipped 1 artboard')");
  assert.equal(await evaluate(count), initial,'A script-only app explains the omission without creating an empty board');
  await claude([
    {title:'Photo', w:320,h:180,src:'<h2>Photo</h2><img src="./hero.jpg" alt="Hero">'},
    {title:'Mobile',dx:360,w:320,h:180,src:'<style>.card{color:red}@media(max-width:480px){.card{color:blue}}</style><h2 class="card">Hello</h2>'},
  ]);
  await evaluate('void window.pasteFixture()');
  await waitFor(`${count} === ${initial+2} && document.querySelector('span[role=status]')?.innerText.includes('Photo — Linked images')`);
  const [photo, mobile] = await evaluate('Array.from(document.querySelectorAll(\'iframe[title="Artboard"]\'), f => f.srcdoc).slice(-2)');
  assert.ok(photo.includes('data-dc-missing-image="true"') && !photo.includes('hero.jpg'));
  assert.ok(mobile.includes('@media') && mobile.includes('color: blue'));
  await key('z');
  await waitFor(`${count} === ${initial}`);
  // Shift-select two whole artboards, then paste their group at the last canvas click.
  for (const [id, modifiers] of [[source, 0], [dest, 8]]) {
    const r = await evaluate(`${selector(id, '[title="Double-click to rename artboard"]')}.getBoundingClientRect().toJSON()`);
    await click(r.x + r.width / 2, r.y + r.height / 2, modifiers);
  }
  await evaluate('window.fixtureClipboard = []');
  await key('c');
  await waitFor('window.fixtureClipboard.length');
  await click(blank.x, blank.y);
  await evaluate('void window.pasteFixture()');
  await waitFor(`${count} === ${initial + 2}`);
  const centers = await evaluate(`Array.from(document.querySelectorAll('iframe[title="Artboard"]')).slice(-2).map(e => {
    const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })`);
  assert.ok(Math.abs((centers[0].x + centers[1].x) / 2 - blank.x) <= 1);
  assert.ok(Math.abs((centers[0].y + centers[1].y) / 2 - blank.y) <= 1);
  await key('z');
  await waitFor(`${count} === ${initial}`);
  // macOS Option changes KeyboardEvent.key even when Command is also down.
  const optionCommand = 1 | 4;
  await click(blank.x, blank.y);
  await key('l', '¬', optionCommand);
  await waitFor('Boolean(window.fixtureText)');
  await waitFor("document.body.innerText.includes('Local page edit link copied. Do not share.')");
  const pageLink = new URL(await evaluate('window.fixtureText'));
  assert.equal(pageLink.searchParams.get('project'), new URL(url).searchParams.get('project'));
  assert.ok(pageLink.searchParams.get('page'));
  assert.equal(pageLink.searchParams.has('artboard'), false);
  await clickElement(selector(dest, '[title="Double-click to rename artboard"]'));
  await key('l', '¬', optionCommand);
  await waitFor(`new URL(window.fixtureText).searchParams.get('artboard') === '${dest}'`);
  await waitFor("document.body.innerText.includes('Local artboard edit link copied. Do not share.')");
  const boardLink = new URL(await evaluate('window.fixtureText'));
  boardLink.searchParams.delete('artboard');
  assert.ok(boardLink.href === pageLink.href, 'Both edit links should use the same local editor');

  const srcBounds = await browser.frameBounds(selector(source, 'iframe'));
  await click(srcBounds.x + srcBounds.width / 2, srcBounds.y + srcBounds.height * .12);
  await waitFor(`${info(source)}?.selector === '#clip-title'`);
  const color = await evaluate(`${info(source)}.styles.color`);
  await key('c', 'ç', optionCommand);
  const destBounds = await browser.frameBounds(selector(dest, 'iframe'));
  await click(destBounds.x + destBounds.width / 2, destBounds.y + destBounds.height * .65);
  await waitFor(`${info(dest)}?.text === 'Prototype action'`);
  assert.notEqual(await evaluate(`${info(dest)}.styles.color`), color);
  await key('v', '√', optionCommand);
  await waitFor(`${info(dest)}?.styles.color === ${JSON.stringify(color)} && ${info(dest)}?.text === 'Prototype action'`);
  console.log('PASS Mac Option–Command shortcuts: page and artboard links, copy and paste element properties using Option characters');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  console.log('PASS clipboard: right-click copy/paste, isolated playback shortcuts, sibling order, cross-artboard style and placement, canvas artboard creation, multiselection and undo');
}
