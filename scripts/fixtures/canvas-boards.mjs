import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { saved } from './canvas-driver.mjs';

async function testCommandFocus(ui, project, first) {
  const { click, key, send, q, board, title, evaluate, waitFor, replace, frame } = ui;
  const heading = title('Double-click to rename artboard');
  await click(heading);
  const x = (await project.read()).artboards[0].x;
  await key('ArrowRight');
  await saved(project.read, p => p.artboards[0].x === x + 1);
  await key('z', 'KeyZ', 2);
  const before = await saved(project.read, p => p.artboards[0].x === x);
  const input = q('.canvas-viewport input[data-canvas-rename]');
  await key('F2');
  await replace(input, 'Draft');
  await send('Input.imeSetComposition', { text: '草稿', selectionStart: 2, selectionEnd: 2 });
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229 });
  assert.ok(await evaluate(`document.activeElement === ${input}`), 'IME confirmation must not commit the rename');
  await send('Input.insertText', { text: '草稿' });
  await key('Escape');
  await waitFor(`!${input} && ${heading}?.textContent === 'Alpha'`);
  await key('F2');
  await waitFor(`!!${input}`);
  await key('Enter');
  await waitFor(`!${input}`);
  const pages = q('[data-canvas-toolbar] button');
  await click(pages);
  await click(title('Rename page'));
  await replace(q('.canvas-screen-overlay input[data-canvas-rename]'), 'Cancelled page');
  await key('Escape');
  await waitFor(`!!${title('Rename page')} && !${q('input[data-canvas-rename]')} && ${pages}.textContent.includes('Page 1')`);
  await key('Escape');
  await waitFor(`!${title('Rename page')}`);

  const paste = () => evaluate(`(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'Never paste behind the dialog');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  })()`);
  const clipboard = "localStorage.getItem('design-canvas.clipboard.v1')";
  const priorCopy = await evaluate(clipboard);
  const share = title('Share and export');
  const dialog = q('[role=dialog][aria-label="Share and export"]');
  await click(share);
  await waitFor(`${dialog}?.contains(document.activeElement)`);
  for (const k of ['Delete', 'Backspace', 'F2']) await key(k);
  for (const k of ['x', 'c', 'd', 'z']) await key(k, 'Key' + k.toUpperCase(), 2);
  await key('h', 'KeyH');
  await paste();
  await click(q('[data-share-tab=share]'));
  await replace(q('input[aria-label="Publishing endpoint"]'), 'https://preview.example.com');
  await key('Escape');
  await waitFor(`!${dialog} && document.activeElement === ${share}`);
  assert.ok(await evaluate(`!!${board(first.id)}.querySelector('[data-resize-handle]') && ${title('Select or edit')}.ariaPressed === 'true'`));
  assert.equal(await evaluate(clipboard), priorCopy);
  assert.equal((await project.read()).revision, before.revision, 'Cancelling and editing a modal leave the project untouched');
  await key('z', 'KeyZ', 10);
  await saved(project.read, p => p.artboards.length === 2 && p.artboards[0].x === x + 1 && p.artboards[0].title === 'Alpha' && !p.headings.length);
  await key('z', 'KeyZ', 2);
  await saved(project.read, p => p.artboards[0].x === x);

  // Opening and dismissing the modal must preserve an inner selection, too.
  const art = frame(first.id);
  await ui.press(await ui.point(art, .3, .08));
  const selected = q('[aria-label="Selection actions"]');
  await waitFor(`document.activeElement === ${art} && !!${selected}`);
  await click(share);
  await waitFor(`${dialog}?.contains(document.activeElement)`);
  await key('Delete');
  await paste();
  await key('Escape');
  await waitFor(`!${dialog} && !!${selected}`);
  await key('Escape');
  await waitFor(`!${selected}`);
  assert.equal((await project.read()).artboards[0].html, before.artboards[0].html);
  console.log('PASS modal and input shortcuts, layered Escape, IME, cancelled rename, retained redo and iframe selection');
}

export async function testBoards({ ui, open }) {
  const { q, all, click, button, title, point, press, menu, key, board, frame, waitFor, evaluate, replace, send } = ui;
  const project = await open();
  const [a, b] = await project.add('Alpha','Beta');
  await send('Page.navigate', { url: project.url });
  await waitFor(`!!${frame(b.id)}`);
  await ui.frameBounds(frame(b.id));
  await testCommandFocus(ui, project, a);
  const header = id => q(`[data-canvas-object="${id}"] button[title="Double-click to rename artboard"]`);
  const run = async (name, id = a.id) => {
    await press(id ? await point(header(id)) : { x: 45, y: 410 }, 'right');
    await menu(name);
  };
  await run('Copy local page edit link', null);
  const pageURL = new URL(await waitFor("window['text/plain']"));
  await waitFor("document.body.innerText.includes('Local page edit link copied. Do not share.')");
  const editor = new URL(project.url);
  assert.ok(pageURL.origin === editor.origin && editor.searchParams.get('t') && pageURL.searchParams.get('t') === editor.searchParams.get('t'), 'Local links should reopen in this editor');
  assert.equal(pageURL.searchParams.get('project'), project.projectId);
  assert.equal(pageURL.searchParams.get('page'),'page-1');
  assert.equal(pageURL.searchParams.has('artboard'),false);
  await run('Copy local artboard edit link');
  await waitFor(`window['text/plain'].includes('artboard=${a.id}')`);
  await waitFor("document.body.innerText.includes('Local artboard edit link copied. Do not share.')");
  await run('Copy as HTML');
  await waitFor("window['text/html']?.includes('Alpha</h1>')");
  await run('Copy as SVG');
  await waitFor("window['text/plain']?.includes('<svg')");
  await run('Copy as PNG');
  const png = await waitFor(`window['image/png'] > 100 ? {size:window['image/png']} :
    (window.errors.length || document.querySelector('[role=status]')?.textContent?.match(/failed|error|cannot|timed out/i))
      ? {errors:window.errors, toast:document.querySelector('[role=status]')?.textContent} : null`, 30000);
  assert.ok(png.size > 100, 'Board PNG: ' + JSON.stringify(png));
  await run('Copy');
  await waitFor("!!localStorage.getItem('design-canvas.clipboard.v1')");
  await run('Paste',b.id);
  const count = `${all('.canvas-viewport iframe')}.length`;
  await waitFor(`${count} === 3`);
  await key('z','KeyZ',2);
  await waitFor(`${count} === 2`);
  await run('Set as thumbnail', b.id);
  await saved(project.read, p => p.pages[0].thumbnailArtboardId === b.id);
  await click(q('header button'));
  await waitFor(`!!${q('[aria-label="Project thumbnail · Beta"]')}`);
  await click(q('header button'));
  await run('Rename');
  await replace(q('.canvas-viewport input'),'Renamed');
  await key('Enter');
  await saved(project.read, p => p.artboards[0].title === 'Renamed');
  await run('Lock');
  await waitFor(`!${board(a.id)}.querySelector('[data-resize-handle]')`);
  const before = await ui.rect(frame(a.id));
  await ui.drag(await point(frame(a.id)), 45, 38);
  assert.deepEqual(await ui.rect(frame(a.id)), before);
  await run('Unlock');
  await run('Play on canvas');
  await click(button('EDIT'));
  await run('Play full screen', b.id);
  await waitFor(`!${q('.canvas-viewport')} && ${q('iframe')}.srcdoc.includes('Beta')`);
  await click(title('View all artboards'));
  await ui.drag({x:60,y:530},90,20,'middle');
  await run('Fit artboards', null);
  await waitFor(`${frame(a.id)}.getBoundingClientRect().x === ${before.x}`);
  console.log('PASS page and artboard right-click: links, PNG/SVG/HTML, paste, thumbnail, rename, locks, play and fit');

  const share = () => click(title('Share and export'));
  const dialog = '[role=dialog][aria-label="Share and export"]';
  await share();
  await waitFor(`!!${q(dialog)}`);
  await ui.press({x:12,y:620});
  await waitFor(`!${q(dialog)}`);
  const choice = name => click(`${all(dialog + ' button')}.find(b=>b.textContent.startsWith('${name}'))`);
  await share();
  await choice('Export');
  await choice('Backup');
  await choice('Export');
  await choice('PNG');
  await click(button('Cancel'));
  await waitFor(`!${q('[data-export-picker]')}`);
  await share();
  await click(q('button[aria-label="Close sharing"]'));
  await waitFor(`!${q(dialog)}`);
  await share();
  await choice('Read-only');
  await waitFor("document.querySelector('iframe[title=\"Read-only review\"]')?.srcdoc.includes('Renamed')");
  await choice('Save HTML copy');
  const file = async ext => {
    const message = await waitFor(`${q('span[title^="Saved to "]')}?.title.endsWith('.${ext}') && ${q('span[title^="Saved to "]')}.title`);
    return readFile(message.slice('Saved to '.length));
  };
  assert.match((await file('html')).toString(), /Renamed/);
  for (const [label,w] of [['PNG 1×',400], ['PDF',0], ['PNG 2×',800]]) {
    await click(title('Export artboard · Renamed'));
    await menu(label);
    const bytes = await file(w ? 'png' : 'pdf');
    if (w) assert.equal(bytes.readUInt32BE(16),w);
    else assert.equal(bytes.subarray(0,4).toString(), '%PDF');
  }
  console.log('PASS individual board PNG 1×/2× and PDF, HTML copy, share back/close and picker cancellation');
}

export async function testInspector({ ui, open, data }) {
  const { q, title, click, button, waitFor, evaluate, frame, board, send, drag, point, key, replace } = ui;
  const project = await open();
  const [a,b] = await project.add('Inspector', 'Peer');
  const initial = await project.read();
  await data('app_save_board', { project: { ...initial,
    headings: [{ id:'heading', text:'Subtitle', x:60,y:375, size:'sm' }],
    stickyNotes: [{ id:'note', title:'Memo', bullets:['Body'], x:320,y:375,width:230,color:'yellow' }],
    shapes: [{ id:'rect', kind:'rectangle', x:650,y:375,width:160,height:100,fill:'#fcc',stroke:'#111',strokeWidth:1 }],
  } });
  await send('Page.navigate', { url: project.url });
  await waitFor(`!!${frame(b.id)}`);
  await ui.frameBounds(frame(a.id));
  await click(title('Properties / Code'));
  const divider = q('[aria-label="Resize properties panel"]');
  await drag(await point(divider),-63,0);
  await waitFor(`${q('aside')}.offsetWidth === 399`);
  const x = `parseFloat(${board(a.id)}.style.left)`;
  const left = initial.artboards[0].x, right = initial.artboards[1].x;
  for (const [label, target] of [['Align right',right], ['Center horizontally',Math.round((left+right)/2)], ['Align left',left]]) {
    if (label === 'Align left') await click(`${ui.all('button[title="Expand layers"]')}[1].parentElement.parentElement`);
    await click(title(label));
    const pos = label === 'Align left' ? `parseFloat(${board(b.id)}.style.left)` : x;
    await waitFor(`${pos} === ${target}`);
    await key('z','KeyZ',2);
    await waitFor(`${pos} === ${label === 'Align left' ? right : left}`);
  }
  await click(`${title('Expand layers')}.parentElement.parentElement`);
  await click(title('Hide artboard'));
  await waitFor(`!${frame(a.id)}`);
  await click(title('Show artboard'));
  await waitFor(`!!${frame(a.id)}`);
  await replace(q('aside input[type=text]'),'Revised');
  await replace(ui.field('Width'),'512');
  await replace(ui.field('Height'),'460');
  await replace(ui.compact('X'),'72');
  await replace(ui.compact('Y'),'64');
  await click(ui.field('Opacity'));
  await replace(ui.field('Radius'),'12');
  await ui.choose(ui.field('Shadow','select'),'elevated');
  await saved(project.read,p => {
    const board = p.artboards[0];
    return board.title === 'Revised' && board.width === 512 && board.height === 460 &&
      board.x === 72 && board.y === 64 && Math.abs(board.opacity-.58)<.02 &&
      board.borderRadius === 12 && board.shadow === 'elevated';
  });
  for (const [label,width,height] of [['Desktop',1440,1024],['Tablet',834,1194],['Mobile',390,844]]) {
    await click(button(label,'aside'));
    await waitFor(`${board(a.id)}.style.width === '${width}px' && ${board(a.id)}.style.height === '${height}px'`);
  }
  for (const [name,style] of [['Solid','solid'], ['Dashed','dashed'], ['Dotted','dotted'], ['No border','none']]) {
    await click(title(name));
    await saved(project.read,p=>p.artboards[0].borderStyle===style);
  }
  await click(title('Lock position'));
  await waitFor(`!${board(a.id)}.querySelector('[data-resize-handle]')`);
  await click(title('Unlock position'));
  await click(title('Duplicate ('));
  await waitFor(`${q('.canvas-viewport')}.querySelectorAll('iframe').length===3`);
  await click(q('aside button[title="Delete"]'));
  await waitFor(`${q('.canvas-viewport')}.querySelectorAll('iframe').length===2`);
  await click(`${title('Expand layers')}.parentElement.parentElement`);
  await click(button('Code','aside'));
  const code = q('aside textarea');
  await click(button('Copy','aside'));
  await waitFor("window['text/plain']?.includes('Inspector</h1>')");
  await replace(code, '<main><div><p>Updated by code</p></div></main>');
  await key('s','KeyS',2);
  await saved(project.read,p=>p.artboards[0].html.includes('Updated by code'));
  await click(button('Properties','aside'));
  await click(button('Select an element on the artboard'));
  await click(title('Expand layers'));
  await click(q('aside button[aria-label^="Toggle child layers"]'));
  const treeRow = q('aside button[aria-label^="Toggle child layers"]');
  await waitFor(`${treeRow}.ariaExpanded === 'true'`);
  await click(`${treeRow}.parentElement`);
  await waitFor(`!!(${button('Parent','aside')})`);
  await click(`${title('Expand layers')}.parentElement.parentElement`);
  await click(button('Delete artboard'));
  await waitFor(`!${frame(a.id)} && !!${frame(b.id)}`);
  for (const [label,id,remove] of [['Title “Subtitle”','heading','Delete text'],['Note “Memo”','note','Delete note'],['Rectangle','rect','Delete shape']]) {
    await click(button(label,'aside'));
    const action = name => q(`.canvas-selection-toolbar button[title="${name}"]`);
    await waitFor(`!!${action(id === 'rect' ? 'Lock' : 'Lock position')}`);
    assert.equal(await evaluate(`!!${action(({heading:'Text color',note:'Fill color',rect:'Fill'})[id])}`), false);
    assert.ok(await evaluate(`!!${action(({heading:'Add comment',note:'Comment on this note',rect:'Comment'})[id])}`));
    if (id === 'note') {
      await replace(q('aside input[placeholder="Optional title"]'),'Task');
      await replace(ui.field('Width'),'285');
      await click(q('aside button[aria-pressed=false][title]'));
      await saved(project.read, p=>p.stickyNotes[0].color !== 'yellow' && p.stickyNotes[0].title==='Task' && p.stickyNotes[0].width===285);
    } else if (id === 'heading') {
      await replace(q('aside textarea'),'Changed');
      await ui.color(q('aside button[title="Text color"]'),'#2555CC');
      await saved(project.read,p=>p.headings[0].text === 'Changed' && p.headings[0].color==='#2555CC');
    } else {
      await replace(ui.field('Width'),'220');
      await replace(ui.field('Height'),'180');
      await ui.color(ui.field('Fill','button'),'#AA55BB');
      await ui.color(ui.field('Stroke','button'),'#114466');
      await click(q('aside button[title="Dashed"]'));
      await saved(project.read,p=>p.shapes.some(s=>s.width===220 && s.height===180 && s.fill==='#AA55BB'
        && s.stroke==='#114466' && s.borderStyle==='dashed'));
    }
    await click(button(remove,'aside'));
    await waitFor(`!${board(id)}`);
  }
  await saved(project.read,p=>p.artboards.length===1 && !p.shapes.length && !p.headings.length && !p.stickyNotes.length);
  assert.deepEqual(await evaluate('window.errors'), []);
  console.log('PASS inspector resize, alignment, visibility/lock, sizes, border styles, copy/delete, source editing, tree and all layer types');
}
