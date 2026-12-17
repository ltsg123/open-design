import assert from 'node:assert/strict';
import { saved } from './canvas-driver.mjs';

// Delay one real read, drop one request, or lose a reply after the real MCP
// server committed. Never mock the manifest, revision check, or after-reload view.
export async function testSaves({ ui, open, size, data }) {
  const { waitFor, frame, board, evaluate, send, drag, point, key, click, button, q } = ui;
  await size(1280, 860);
  const ready = async id => {
    const el = frame(id);
    await waitFor(`${el} && framesReady.has(${el}.contentWindow)`);
    await ui.frameBounds(el);
  };
  const start = async (mode, prepare) => {
    const p = await open();
    const [a] = await p.add('First');
    if (prepare) assert.ok((await data('app_save_board', { project: prepare(await p.read()) })).ok);
    if (mode === 'reload') {
      // The hydrated project repeats the same HTML in its active page and
      // baseline. A naive multi-snapshot draft would exceed session quota.
      const base = await p.read();
      const html = base.artboards[0].html + '<!--' + 'x'.repeat(520000) + '-->';
      await data('app_save_board', { project:{ ...base, artboards:[{...base.artboards[0],html,originalHtml:html}] } });
    }
    const initial = await p.read();
    await send('Page.navigate', { url: p.url });
    await ready(a.id);
    await evaluate(`(() => {
      const original = window.fetch.bind(window);
      window.scenario = ${JSON.stringify(mode)};
      window.writes = [];
      window.fetch = async (url, init) => {
        if (url !== '/__dc/tool') return original(url, init);
        const {name, arguments: args} = JSON.parse(init.body);
        const write = name === 'app_save_board';
        if (write) {
          writes.push([args.project.revision, args.project.artboards.map(a => a.title)]);
          if (scenario === 'offline' || scenario === 'reload' || scenario === 'fail' && writes.length === 1) throw Error('Offline');
        }
        const response = await original(url, init);
        if (name === 'app_get_board' && scenario === 'read') {
          window.scenario = 'held';
          await new Promise(resolve => window.unblock = resolve);
        }
        if (write && scenario === 'lost' && writes.length === 1) throw Error('Reply lost');
        return response;
      };
    })()`);
    const { x, y } = initial.artboards[0];
    const move = async () => {
      await drag(await point(frame(a.id)), 58, 46);
      await waitFor(`parseFloat(${board(a.id)}.style.left) === ${x+58}`);
    };
    return { ...p, initial, id: a.id, x, y, move };
  };
  const waitSaved = () => waitFor(`!!${q('[data-save="saved"]')}`);
  const waitFailed = () => waitFor(`!!${q('[data-save="failed"]')}`);
  const reload = async p => {
    await send('Page.reload');
    await waitFor('!window.writes && !!document.body');
    await ready(p.id);
  };
  const position = (p, x, y) => saved(p.read, current =>
    current.artboards.some(a => a.id === p.id && a.x === x && a.y === y));
  {
    const p = await start('read');
    const [b] = await p.add('Second');
    await waitFor('!!window.unblock');
    await p.move();
    await evaluate('window.unblock()');
    await waitSaved();
    const after = await position(p, p.x+58, p.y+46);
    assert.ok(after.artboards.some(a => a.id === b.id), 'peer addition retained');
    assert.deepEqual(await evaluate('writes'), [
      [p.initial.revision, ['First']], [p.initial.revision + 1, ['First', 'Second']],
    ]);
    await evaluate(`${q('.canvas-viewport')}.focus({ preventScroll:true })`);
    await key('z', 'KeyZ', 2);
    assert.ok((await position(p, p.x, p.y)).artboards.some(a => a.id === b.id), 'undo retained peer change');
    await key('z', 'KeyZ', 10);
    await position(p, p.x+58, p.y+46);
    await reload(p);
    await ready(b.id);
    assert.equal(await evaluate(`parseFloat(${board(p.id)}.style.left)`), p.x+58);
    console.log('PASS edit during outstanding read merges the new board across undo, redo and reload');
  }
  for (const mode of ['fail', 'lost', 'offline', 'reload']) {
    const p = await start(mode);
    await p.move();
    await waitFailed();
    if (mode === 'offline') {
      await evaluate("window.scenario = 'retry'");
      await click(button('Retry save'));
    }
    if (mode === 'reload') {
      const length = await evaluate(`sessionStorage.getItem("open-design.pending.${p.projectId}")?.length`);
      assert.ok(length > 520000 && length < 600000, 'Store a single copy of repeated HTML');
      await reload(p);
    }
    await waitSaved();
    const after = await position(p, p.x+58, p.y+46);
    assert.equal(after.revision, p.initial.revision+1, 'exactly one revision committed');
    if (mode === 'reload') assert.equal(after.artboards[0].html,p.initial.artboards[0].html);
    if (mode === 'lost') assert.equal(await evaluate('writes.length'), 1);
    assert.equal(await evaluate(`sessionStorage.getItem("open-design.pending.${p.projectId}")`), null);
    console.log('PASS unconfirmed edit retained and saved once · ' + mode);
  }
  for (const action of ['Open copy', 'Dismiss recovery notice']) {
    const p = await start('offline');
    await p.move();
    await waitFailed();
    const remote = { ...p.initial, artboards: p.initial.artboards.map(a => ({ ...a, x: 321 })) };
    assert.ok((await data('app_save_board', { project: remote })).ok);
    await evaluate("window.scenario = 'retry'");
    await click(button('Retry save'));
    await waitFor(`!!${q('[data-recovery]')}`);
    assert.equal((await p.read()).artboards[0].x, 321);
    if (action === 'Open copy') {
      await click(button(action));
      await waitFor(`new URL(location.href).searchParams.get('project') !== '${p.projectId}'`);
      const copyId = await evaluate("new URL(location.href).searchParams.get('project')");
      const copy = (await data('app_get_board', { projectId: copyId })).project;
      assert.equal(copy.artboards[0].x, p.x+58);
      assert.match(copy.title, /recovered copy/);
    } else {
      await click(q('button[aria-label="Dismiss recovery notice"]'));
      await waitFor(`!${q('[data-recovery]')}`);
      assert.equal(await evaluate(`parseFloat(${board(p.id)}.style.left)`), 321);
    }
    console.log('PASS same-object conflict keeps server original and separate local copy · ' + action);
  }
  for (const peer of ['move', 'delete', 'rename page']) {
    const p = await start('offline', base => {
      const page = id => ({ id, name: id, artboards: [], comments: [], headings: [], stickyNotes: [], shapes: [], strokes: [] });
      const comment = { id: 'pin', number: 1, text: 'Adjust heading', author: 'Reviewer', createdAt: 'Now',
        artboardId: base.artboards[0].id, offset: { x: 24, y: 20 }, resolved: false, delivery: 'review',
        replies: [{ id: 'reply', by: 'assistant', text: 'Adjusted', at: '2026-12-16T09:00:00Z', before: 1, after: 2 }] };
      return { ...base, comments: [comment], pages: [...base.pages, page('B'), page('C')] };
    });
    await click(q('[data-canvas-object="' + p.id + '"] button[title="Double-click to rename artboard"]'));
    await click(ui.title('Canvas tools'));
    const dialog = 'dialog[aria-label="Canvas tools"]';
    await click(button('Move or copy to page', dialog));
    await waitFor(q(dialog + ' [aria-label="Destination page"]') + '?.value === "B"');
    await click(button('Move to page', dialog));
    await waitFailed();
    const { artboards, comments, pages: [a, b, c] } = p.initial;
    const empty = { artboards: [], comments: [] };
    const remote = peer === 'rename page'
      ? { ...p.initial, pages: [a, b, { ...c, name: 'Peer' }] }
      : { ...p.initial, ...empty, pages: [{ ...a, ...empty }, b, peer === 'move' ? { ...c, artboards, comments } : c] };
    assert.ok((await data('app_save_board', { project: remote })).ok);
    await evaluate("window.scenario = 'retry'");
    await click(button('Retry save'));
    const owners = project => project.pages.flatMap(page => page.artboards.filter(board => board.id === p.id).map(() => page.id));
    if (peer === 'rename page') {
      const merged = await saved(p.read, project => project.pages[1].artboards.length === 1);
      assert.deepEqual(owners(merged), ['B']);
      assert.equal(merged.pages[2].name, 'Peer');
      assert.equal(merged.pages[1].comments[0].replies[0].after, 2);
    } else {
      await waitFor('!!' + q('[data-recovery]'));
      const original = await p.read();
      assert.deepEqual(owners(original), peer === 'move' ? ['C'] : []);
      if (peer === 'move') assert.equal(original.pages[2].comments[0].replies[0].after, 2);
      await click(button('Open copy'));
      await waitFor(`new URL(location.href).searchParams.get('project') !== '${p.projectId}'`);
      const projectId = await evaluate("new URL(location.href).searchParams.get('project')");
      const copy = (await data('app_get_board', { projectId })).project;
      assert.deepEqual(owners(copy), ['B']);
      assert.deepEqual(copy.comments, copy.pages[1].comments);
      assert.equal(copy.comments[0].delivery, undefined);
      const [reply] = copy.comments[0].replies;
      assert.equal(reply.text, 'Adjusted');
      assert.equal(reply.before, undefined);
      assert.equal(reply.after, undefined);
    }
    console.log('PASS cross-page move vs peer ' + peer + ' preserves identity and project-local history');
  }
}
