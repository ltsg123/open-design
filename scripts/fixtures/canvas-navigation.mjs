import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { saved } from './canvas-driver.mjs';
import { firstElementGesture } from './canvas-entry.mjs';

export async function testNavigation({ ui, open, data, size }) {
  const { q, all, title, click, button, item, menu, frame, board, drag, press, point, key, replace, waitFor, evaluate, send } = ui;
  const project = await open();
  const [a,b] = await project.add('North', 'South');
  await send('Page.navigate', { url: project.url });
  await waitFor(`!!${frame(b.id)}`);
  await ui.frameBounds(frame(a.id));
  const {version} = JSON.parse(await readFile(new URL('../../package.json',import.meta.url)));
  assert.equal(await evaluate(`${q('header [title="Open Design 当前版本"]')}.textContent`),'v'+version);
  const zoom = q('button[aria-label^="Zoom,"]');
  const choose = async name => { await click(zoom); await menu(name); };
  const pct = value => waitFor(`${zoom}.textContent === '${value}%'`);
  for (const value of [25, 50, 75, 150, 200, 100]) {
    await choose(value + '%');
    await pct(value);
  }
  await choose('Zoom in');
  await pct(120);
  await choose('Zoom out');
  await pct(100);
  await choose('Zoom to selection');
  await waitFor(`${frame(a.id)}.getBoundingClientRect().width > 400`);
  for (const [name,id] of [['Next artboard',b.id], ['Previous artboard',a.id]]) {
    await choose(name);
    await waitFor(`!!${board(id)}.querySelector('[data-resize-handle]') && Math.abs(${frame(id)}.getBoundingClientRect().x - 410) < 2`);
  }
  for (const state of [true,false]) {
    await click(zoom);
    assert.equal(await evaluate(`(${item('Layout guides')}).getAttribute('aria-checked')`), String(state));
    await menu('Layout guides');
  }
  await choose('Fit artboards');
  await pct(100);
  const width = `parseFloat(${board(a.id)}.style.width)`;
  await drag(await point(q(`[data-canvas-object="${a.id}"] [data-resize-handle="se"]`)), 32, 20, 'left', .5);
  await waitFor(`${width} === 432 && ${board(a.id)}.style.height === '320px'`);
  for (const [name,w] of [['Undo',400], ['Redo',432], ['Undo',400]]) {
    await choose(name);
    await waitFor(`${width} === ${w}`);
  }
  const pages = q('[data-canvas-toolbar] button');
  await click(title('单画板聚焦'));
  await click(button('Fill'));
  const single = q('iframe[title="Artboard"]');
  await waitFor(`${single}.getBoundingClientRect().width > 400`);
  await click(button('Fit'));
  await waitFor(`${single}.getBoundingClientRect().width === 400`);
  await click(pages);
  await click(button('South', '.canvas-screen-overlay'));
  await waitFor(`${single}.srcdoc.includes('South')`);
  await click(title('多画板白板'));
  await click(title('Prototypes'));
  await click(button('North','.canvas-screen-overlay'));
  await waitFor(`!${q('.canvas-viewport')} && ${single}.srcdoc.includes('North')`);
  await click(title('多画板白板'));
  await click(pages);
  await click(button('New page'));
  await waitFor(`${pages}.textContent.includes('Page 2') && !${single}`);
  await click(pages);
  await click(`${all('button[title="重命名页面"]')}[1]`);
  await replace(q('.canvas-screen-overlay input'), 'Alternate');
  await key('Enter');
  await waitFor(`${pages}.textContent.includes('Alternate')`);
  await click(button('Page 1'));
  await waitFor(`!!${frame(a.id)}`);
  await click(pages);
  await click(`${all('button[title="删除页面"]')}[1]`);
  await saved(project.read, p => p.pages.length === 1 && p.artboards.length === 2);
  console.log('PASS zoom menu including history, resize release, single view, prototypes and page lifecycle');

  // Creating a project must not inherit the previous board's hand tool.
  await click(title('抓手平移'));
  const library = q('header button');
  await click(library);
  await click(button('新建空白画布项目'));
  await waitFor(`!!${title('Tweaks · Main')}`);
  const starterId = await evaluate("new URL(location.href).searchParams.get('project')");
  assert.notEqual(starterId,project.projectId);
  const starter = async () => (await data('app_get_board', { projectId: starterId })).project;
  await waitFor(`${title('选择 / 编辑')}.ariaPressed==='true'`);
  await firstElementGesture(ui, starter);
  await drag(await point(title('双击重命名画板')), 34, 25);
  await saved(starter, p => p.artboards[0].y > 20);
  await click(title('Tweaks · Main'));
  await click(button('dark'));
  await saved(starter, p => p.artboards[0].html.includes('data-surface="dark"'));
  await click(title('收起检视器'));
  await click(library);
  await click(button('新设计画布2','header'));
  await waitFor(`!!${frame(a.id)}`);
  assert.equal(await evaluate("new URL(location.href).searchParams.get('project')"), project.projectId);
  console.log('PASS library → create starter, drag without reload, change Tweak, reopen correct project');

  for (const width of [320, 390, 520, 640, 820, 1280]) {
    await size(width,760);
    await ui.frameBounds(q('[data-canvas-toolbar]'));
    const covered = await evaluate(`${all('header button:not(dialog *), header a, [data-canvas-toolbar] button')}.filter(b => {
      const r=b.getBoundingClientRect();
      return !b.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
    }).map(b => b.title || b.ariaLabel || b.textContent)`);
    assert.deepEqual(covered, [], 'unreachable toolbar controls at ' + width + 'px');
  }
  await size(390,760);
  await click(library);
  await waitFor(`${q('header')}.innerText.includes('v${version}')`);
  await click(library);
  await choose('Fit artboards');
  await click(title('形状工具'));
  for (const label of ['Rectangle','Oval','Line','Arrow']) {
    const option = `${all('.canvas-screen-overlay button')}.find(b=>b.textContent.startsWith('${label}'))`;
    await click(option);
    await waitFor(`!!${q('button[aria-label="' + label + '"][aria-pressed=true]')}`);
    await click(title('形状工具'));
  }
  await key('Escape');
  await click(title('Prototypes'));
  await click(button('South','.canvas-screen-overlay'));
  await waitFor(`!${q('.canvas-viewport')} && ${single}.srcdoc.includes('South')`);
  await click(title('多画板白板'));
  assert.deepEqual(await evaluate('window.errors'), []);
  await size();
  console.log('PASS narrow toolbar hit testing: shapes, zoom and prototypes');
}
