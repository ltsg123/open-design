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
  assert.equal(await evaluate(`${q('header [title="Current Open Design version"]')}.textContent`),'v'+version);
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
    assert.equal(await evaluate(`(${item('Object snapping')}).getAttribute('aria-checked')`), String(state));
    await menu('Object snapping');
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
  await click(title('Focus on one artboard'));
  await click(button('Fill'));
  const single = q('iframe[title="Artboard"]');
  await waitFor(`${single}.getBoundingClientRect().width > 400`);
  await click(button('Fit'));
  await waitFor(`${single}.getBoundingClientRect().width === 400`);
  await click(pages);
  await click(button('South', '.canvas-screen-overlay'));
  await waitFor(`${single}.srcdoc.includes('South')`);
  await click(title('View all artboards'));
  await click(title('Prototypes'));
  await click(button('North','.canvas-screen-overlay'));
  await waitFor(`!${q('.canvas-viewport')} && ${single}.srcdoc.includes('North')`);
  await click(title('View all artboards'));
  await click(pages);
  await click(button('New page'));
  await waitFor(`${pages}.textContent.includes('Page 2') && !${single}`);
  await click(pages);
  await click(`${all('button[title="Rename page"]')}[1]`);
  await replace(q('.canvas-screen-overlay input'), 'Alternate');
  await key('Enter');
  await waitFor(`${pages}.textContent.includes('Alternate')`);
  await click(button('Page 1'));
  await waitFor(`!!${frame(a.id)}`);
  const base = await saved(project.read, p=>p.pages[1]?.name === 'Alternate' && p.activePageId === p.pages[0].id);
  await ui.frameBounds(frame(a.id));
  await drag(await point(title('Double-click to rename artboard')), 31, 26);
  const moved = await saved(project.read, p=>p.artboards[0].x !== base.artboards[0].x);
  await waitFor(`!!${q('[data-save="saved"]')}`);
  // The other window visits the vacant second page without editing the drawing.
  await evaluate(`(() => {
    const request=window.fetch;
    window.fetch=async(url,init)=>{
      const r=await request(url,init);
      if(url==='/__dc/tool' && JSON.parse(init.body).name==='app_get_board') {
        const revision=(await r.clone().json()).structuredContent.project.revision;
        requestAnimationFrame(()=>requestAnimationFrame(()=>window.pagePoll=revision));
      }
      return r;
    };
  })()`);
  const peer = moved.pages[1];
  const visited = await data('app_save_board', { project: { ...moved, activePageId:peer.id,
    headings:peer.headings,artboards:peer.artboards,stickyNotes:peer.stickyNotes,
    comments:peer.comments,shapes:peer.shapes,strokes:peer.strokes } });
  assert.ok(visited.ok);
  await waitFor('window.pagePoll === '+visited.revision);
  assert.ok(await evaluate(`!!${frame(a.id)} && ${pages}.textContent.includes('Page 1')`));
  await key('z','KeyZ',2);
  await saved(project.read, p=>p.artboards[0]?.x === base.artboards[0].x);
  console.log('PASS peer page changes preserve this editor’s active page and undo');
  await click(pages);
  await click(`${all('button[title="Delete page"]')}[1]`);
  await saved(project.read, p => p.pages.length === 1 && p.artboards.length === 2);
  console.log('PASS zoom menu including history, resize release, single view, prototypes and page lifecycle');

  // Creating a project must not inherit the previous board's hand tool.
  await click(title('Pan'));
  const library = q('header button');
  await click(library);
  await click(button('Start with an example'));
  await waitFor(`!!${title('Tweaks · Main')}`);
  const starterId = await evaluate("new URL(location.href).searchParams.get('project')");
  assert.notEqual(starterId,project.projectId);
  const starter = async () => (await data('app_get_board', { projectId: starterId })).project;
  await waitFor(`${title('Select or edit')}.ariaPressed==='true'`);
  await firstElementGesture(ui, starter);
  await drag(await point(title('Double-click to rename artboard')), 34, 25);
  await saved(starter, p => p.artboards[0].y > 20);
  await click(title('Tweaks · Main'));
  await click(button('dark'));
  await saved(starter, p => p.artboards[0].html.includes('data-surface="dark"'));
  await click(title('Collapse inspector'));
  await click(library);
  await click(q(`header button[data-project-id="${project.projectId}"]`));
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
  await click(title('Shapes'));
  for (const label of ['Rectangle','Oval','Line','Arrow']) {
    const option = `${all('.canvas-screen-overlay button')}.find(b=>b.textContent.startsWith('${label}'))`;
    await click(option);
    await waitFor(`!!${q('button[aria-label="' + label + '"][aria-pressed=true]')}`);
    await click(title('Shapes'));
  }
  await key('Escape');
  await click(title('Prototypes'));
  await click(button('South','.canvas-screen-overlay'));
  await waitFor(`!${q('.canvas-viewport')} && ${single}.srcdoc.includes('South')`);
  await click(title('View all artboards'));
  assert.deepEqual(await evaluate('window.errors'), []);
  await size();
  console.log('PASS narrow toolbar hit testing: shapes, zoom and prototypes');

  await testPreviewGroups({ ui, open, data });
}

async function testPreviewGroups({ ui, open, data }) {
  const { q, frame, title, button, waitFor, evaluate, click, press, point, key, send, menu } = ui;
  const project = await open();
  const [poster, demo, hidden] = await project.add('Poster', 'Demo', 'Hidden');
  const original = await project.read();
  const artboards = original.artboards.map(ab => {
    if (ab.id === hidden.id) return { ...ab, hidden: true };
    if (ab.id === poster.id) return { ...ab, html: ab.html.replace('</head>', '<script type="application/json">{}</script></head>') };
    return { ...ab, html: '<button style="position:fixed;inset:0;width:100%;height:100%" data-dc-link="' + poster.id + '">Demo</button>' +
      '<script>parent.postMessage("demo started","*")</script>' };
  });
  assert.ok((await data('app_save_board', { project: { ...original, artboards } })).ok);
  await send('Page.navigate', { url: project.url });
  await waitFor('!!' + frame(demo.id));
  await ui.frameBounds(frame(poster.id));
  await evaluate('window.starts=0;addEventListener("message",e=>{if(e.data==="demo started") starts++})');
  await click(q('button[aria-label^="Zoom,"]'));
  await menu('75%');
  await press(await point(frame(poster.id), .3, .1));
  const selected = q('[aria-label="Selection actions"]');
  await waitFor('!!' + selected);
  const position = await ui.rect(frame(poster.id));
  const group = label => '.canvas-screen-overlay section[aria-label="' + label + '"]';
  const run = group('Run prototypes'), view = group('View static designs');
  const showMenu = () => click(title('Prototypes'));
  const single = q('iframe[title="Artboard"]');
  await showMenu();
  await waitFor('!!' + button('Poster', view) + ' && !!' + button('Demo', run));
  assert.ok(!await evaluate(button('Hidden', '.canvas-screen-overlay')));
  await click(title('Move Demo to static designs'));
  await saved(project.read, p => p.artboards.find(a => a.id === demo.id).previewMode === 'static');
  await click(button('Demo', view));
  await waitFor('!'+ q('.canvas-viewport') + ' && ' + single + '.style.pointerEvents==="none"');
  await ui.frameBounds(single);
  assert.equal(await evaluate('window.starts'), 0, 'Static preview must not run author JavaScript');
  await click(q('[data-canvas-toolbar] button'));
  await waitFor('!!' + button('Poster', '.canvas-screen-overlay'));
  assert.ok(!await evaluate(button('Hidden', '.canvas-screen-overlay')));
  await key('Escape');
  await key('Escape');
  await waitFor('!!' + selected);
  assert.deepEqual(await ui.rect(frame(poster.id)), position);

  await showMenu();
  await click(title('Move Demo to prototypes'));
  await click(button('Demo', run));
  await waitFor('window.starts===1');
  await ui.frameBounds(single);
  await press(await point(single));
  await waitFor(single + '.srcdoc.includes("Poster")');
  await click(title('View all artboards'));
  await waitFor('!!' + selected);
  assert.deepEqual(await ui.rect(frame(poster.id)), position);
  await key('Escape');
  await key('a', 'KeyA', 2);
  const multi = q('[data-canvas-multi-selection]');
  await waitFor('!!' + multi);
  await click(button('PLAY', '[data-canvas-object="' + demo.id + '"]'));
  await click(button('Play on canvas'));
  await waitFor('window.starts===2');
  await ui.frameBounds(frame(demo.id));
  await press(await point(frame(demo.id)));
  await waitFor('!!' + q('[data-canvas-object="' + poster.id + '"][data-dc-live-artboard]'));
  await click(button('EDIT'));
  await waitFor('!!' + multi);
  assert.deepEqual(await ui.rect(frame(poster.id)), position, 'In-canvas links must restore the original camera on exit');
  assert.deepEqual(await evaluate('window.errors'), []);
  console.log('PASS preview grouping, hidden artboards, manual corrections, static script isolation, prototype links and canvas selection');
}
