import assert from 'node:assert/strict';
import { canvasDriver, saved } from './canvas-driver.mjs';
import { withEmbeddedHost } from './embedded-host.mjs';

export async function testLanguage({ ui, open, tool, size }) {
  const project = await open();
  const [board] = await project.add('分享 · Blue {0}');
  const { send, waitFor, evaluate, click, q, frame, point, drag, key, choose } = ui;
  const select = q('header select');
  const menu = q('header button[aria-expanded]');
  const language = 'document.documentElement?.lang';
  const original = (await project.read()).artboards[0].html;
  await size(900, 760);
  await send('Page.navigate', { url: project.url });
  await waitFor(`!!${frame(board.id)}`);
  await ui.frameBounds(frame(board.id));
  assert.equal(await evaluate(language), 'en');
  await evaluate(`void (window.boardFrame = ${frame(board.id)})`);
  await drag(await point(frame(board.id), .37, .13), 38, 22);
  await saved(project.read, p => p.artboards[0].html !== original);
  const edited = (await project.read()).artboards[0];
  await click(menu);
  await choose(select, 'zh-CN');
  await waitFor(`${language} === "zh-CN" && !!${q('[title="分享与导出"]')}`);
  assert.ok(await evaluate(`window.boardFrame === ${frame(board.id)}`));
  assert.equal((await project.read()).artboards[0].html, edited.html);
  assert.equal((await project.read()).artboards[0].title, '分享 · Blue {0}');
  await click(menu);
  await key('z', 'KeyZ', 2);
  await saved(project.read, p => p.artboards[0].html === original);
  await send('Page.reload');
  await waitFor('!window.boardFrame && !!document.body');
  await waitFor(`${language} === "zh-CN" && !!${q('[title="显示所有评论"]')}`);
  await click(menu);
  await choose(select, 'auto');
  await waitFor(`${language} === "en" && !!${q('[title="Share and export"]')}`);
  assert.equal(await evaluate('localStorage.getItem("open-design.language")'), null);

  await withEmbeddedHost(async host => {
    const child = canvasDriver(ui, true);
    const doc = child.doc;
    const hostLanguage = locale => evaluate(`document.querySelector('iframe').contentWindow.postMessage({
      jsonrpc:'2.0',method:'ui/notifications/host-context-changed',params:{displayMode:"fullscreen",locale:${JSON.stringify(locale)}}},location.origin)`);
    await send('Page.navigate', { url: host + '/?live' });
    await waitFor('window.fixture?.ready');
    await evaluate(`window.fixture.open('${project.projectId}')`);
    await waitFor(`!!${child.frame(board.id)}`);
    await hostLanguage('zh-Hans-CN');
    await waitFor(`!!${child.title('分享与导出')}`);
    await child.click(child.q('header button[aria-expanded]'));
    await child.choose(child.q('header select'), 'en');
    await waitFor(`!!${child.title('Share and export')}`);
    await hostLanguage('zh-TW');
    await waitFor(`${doc}.documentElement.lang === "en" && ${child.q('header select')}.value === 'en'`);
    // Reopen the menu to reset the native select's incremental type-ahead buffer.
    await child.click(child.q('header button[aria-expanded]'));
    await child.click(child.q('header button[aria-expanded]'));
    await child.choose(child.q('header select'), 'auto');
    await waitFor(`!!${child.title('分享与导出')}`);
    await hostLanguage('fr-FR');
    await waitFor(`!!${child.title('Share and export')}`);
  }, tool);
  await size(1280, 860);
  console.log('PASS language detection, live host locale, explicit preference, reload, content preservation and undo');
}
