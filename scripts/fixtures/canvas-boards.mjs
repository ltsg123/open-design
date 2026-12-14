import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { saved } from './canvas-driver.mjs';

export async function testBoards({ ui, open }) {
  const { q, all, click, button, title, point, press, menu, key, board, frame, waitFor, evaluate, replace, send } = ui;
  const project = await open();
  const [a, b] = await project.add('Alpha','Beta');
  await send('Page.navigate', { url: project.url });
  await waitFor(`!!${frame(b.id)}`);
  await ui.frameBounds(frame(b.id));
  const header = id => q(`[data-canvas-object="${id}"] button[title="双击重命名画板"]`);
  const run = async (name, id = a.id) => {
    await press(id ? await point(header(id)) : { x: 45, y: 410 }, 'right');
    await menu(name);
  };
  await run('Copy link to page', null);
  const pageURL = new URL(await waitFor("window['text/plain']"));
  assert.equal(pageURL.searchParams.get('project'), project.projectId);
  assert.equal(pageURL.searchParams.get('page'),'page-1');
  assert.equal(pageURL.searchParams.has('artboard'),false);
  await run('Copy link to artboard');
  await waitFor(`window['text/plain'].includes('artboard=${a.id}')`);
  await run('Copy as HTML');
  await waitFor("window['text/html']?.includes('Alpha</h1>')");
  await run('Copy as SVG');
  await waitFor("window['text/plain']?.includes('<svg')");
  await run('Copy as PNG');
  const png = await waitFor(`window['image/png'] > 100 ? {size:window['image/png']} :
    (window.errors.length || document.querySelector('[role=status]')?.textContent?.match(/失败|错误|无法|超时/))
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
  await waitFor(`!!${q('[aria-label="项目缩略图 · Beta"]')}`);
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
  await click(title('多画板白板'));
  await ui.drag({x:60,y:530},90,20,'middle');
  await run('Fit artboards', null);
  await waitFor(`${frame(a.id)}.getBoundingClientRect().x === ${before.x}`);
  console.log('PASS page and artboard right-click: links, PNG/SVG/HTML, paste, thumbnail, rename, locks, play and fit');

  const share = () => click(title('分享与导出'));
  const dialog = '[role=dialog][aria-label="分享与导出"]';
  await share();
  await waitFor(`!!${q(dialog)}`);
  await ui.press({x:12,y:620});
  await waitFor(`!${q(dialog)}`);
  const choice = name => click(`${all(dialog + ' button')}.find(b=>b.textContent.startsWith('${name}'))`);
  await share();
  await choice('导出');
  await choice('更多格式');
  await choice('返回');
  await choice('PNG');
  await click(button('Cancel'));
  await waitFor(`!${q('[data-export-picker]')}`);
  await share();
  await click(q('button[aria-label="关闭分享"]'));
  await waitFor(`!${q(dialog)}`);
  await share();
  await choice('保存 HTML 副本');
  const file = async ext => {
    const message = await waitFor(`${q('span[title^="已保存到 "]')}?.title.endsWith('.${ext}') && ${q('span[title^="已保存到 "]')}.title`);
    return readFile(message.slice('已保存到 '.length));
  };
  assert.match((await file('html')).toString(), /Renamed/);
  for (const [label,w] of [['PNG 1×',400], ['PDF',0], ['PNG 2×',800]]) {
    await click(title('导出画板 · Renamed'));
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
  await click(title('属性 / 代码'));
  const divider = q('[aria-label="Resize properties panel"]');
  await drag(await point(divider),-63,0);
  await waitFor(`${q('aside')}.offsetWidth === 399`);
  const x = `parseFloat(${board(a.id)}.style.left)`;
  const left = initial.artboards[0].x, right = initial.artboards[1].x;
  for (const [label, target] of [['右对齐',right], ['水平居中',Math.round((left+right)/2)], ['左对齐',left]]) {
    if (label === '左对齐') await click(`${ui.all('button[title="展开内部图层树"]')}[1].parentElement.parentElement`);
    await click(title(label));
    const pos = label === '左对齐' ? `parseFloat(${board(b.id)}.style.left)` : x;
    await waitFor(`${pos} === ${target}`);
    await key('z','KeyZ',2);
    await waitFor(`${pos} === ${label === '左对齐' ? right : left}`);
  }
  await click(`${title('展开内部图层树')}.parentElement.parentElement`);
  await click(title('隐藏画板'));
  await waitFor(`!${frame(a.id)}`);
  await click(title('显示画板'));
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
  for (const [name,style] of [['实线','solid'], ['虚线','dashed'], ['点线','dotted'], ['无边框','none']]) {
    await click(title(name));
    await saved(project.read,p=>p.artboards[0].borderStyle===style);
  }
  await click(title('锁定位置'));
  await waitFor(`!${board(a.id)}.querySelector('[data-resize-handle]')`);
  await click(title('解锁位置'));
  await click(title('复制 ('));
  await waitFor(`${q('.canvas-viewport')}.querySelectorAll('iframe').length===3`);
  await click(q('aside button[title=删除]'));
  await waitFor(`${q('.canvas-viewport')}.querySelectorAll('iframe').length===2`);
  await click(`${title('展开内部图层树')}.parentElement.parentElement`);
  await click(button('Code','aside'));
  const code = q('aside textarea');
  await click(button('复制','aside'));
  await waitFor("window['text/plain']?.includes('Inspector</h1>')");
  await replace(code, '<main><div><p>Updated by code</p></div></main>');
  await key('s','KeyS',2);
  await saved(project.read,p=>p.artboards[0].html.includes('Updated by code'));
  await click(button('Properties','aside'));
  await click(button('点选画板内部元素'));
  await click(title('展开内部图层树'));
  await click(q('aside button[aria-label^="切换子图层"]'));
  const treeRow = q('aside button[aria-label^="切换子图层"]');
  await waitFor(`${treeRow}.ariaExpanded === 'true'`);
  await click(`${treeRow}.parentElement`);
  await waitFor(`!!(${button('父级','aside')})`);
  await click(`${title('展开内部图层树')}.parentElement.parentElement`);
  await click(button('删除画板'));
  await waitFor(`!${frame(a.id)} && !!${frame(b.id)}`);
  for (const [label,id,remove] of [['Title “Subtitle”','heading','删除文字'],['Note “Memo”','note','删除便签'],['rectangle','rect','删除图形']]) {
    await click(button(label,'aside'));
    if (id === 'note') {
      await replace(q('aside input[placeholder=可选标题]'),'Task');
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
      await click(q('aside button[title=虚线]'));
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
