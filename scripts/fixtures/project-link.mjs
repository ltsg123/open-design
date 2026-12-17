import assert from 'node:assert/strict';
import { canvasDriver } from './canvas-driver.mjs';
import { withEmbeddedHost } from './embedded-host.mjs';

export async function testProjectLink({ tool, ui, size }, browserProject) {
  // No identity in the browser. The fallback must copy only the project ID.
  const menu = 'header button[aria-label="Project menu"]';
  await ui.click(ui.q(menu));
  await ui.click(ui.button('Copy project ID for chat'));
  await ui.waitFor(`window['text/plain'] === 'projectId: ${browserProject.projectId}'`);

  const chat = { threadId: 'project-link' };
  const sibling = { threadId: 'independent-chat' };
  const feedback = async meta => (await tool('get_canvas_feedback', {}, meta)).structuredContent;
  const create = async (projectId, projectTitle, meta) => tool('create_artboards', {
    projectId, projectTitle, artboards: [{ title: projectTitle, html: '<h1>Sample</h1>' }],
  }, meta);
  await create('project-a', 'Orchard', chat);
  await create('project-b', 'Harbor', sibling);
  await size(320, 660);
  await withEmbeddedHost(async host => {
    const { send, waitFor, evaluate, click, q, button, point, mouse, key, doc } = canvasDriver(ui, true);
    const row = q('[data-project-id="project-b"]');
    const changed = q('#project-link-status');
    await send('Page.navigate', { url: host + '/?live' });
    await waitFor('window.fixture?.ready');
    await evaluate("window.fixture.open('project-a')");
    await click(q(menu));
    await mouse('mouseMoved', await point(row));
    await waitFor(`!!${q('[aria-label="Project thumbnail · Harbor"]')}`);
    assert.equal((await feedback(chat)).projectId, 'project-a');
    await click(row);
    await waitFor(`${changed}?.textContent === 'Chat uses Orchard'`);
    assert.equal((await feedback(chat)).projectId, 'project-a');
    await click(q(menu));
    await waitFor(`${q('header')}.innerText.includes('Viewing Harbor')`);
    await click(button('Link this project to the current chat'));
    await waitFor(`!${changed} && ${q('header')}.innerText.includes('Linked to this chat')`);
    assert.equal((await feedback(chat)).projectId, 'project-b');
    await click(q(menu));
    // Another view of the same conversation changes the target. The project
    // currently being edited must stay open and show the new mismatch.
    await tool('open_design_canvas', { projectId: 'project-a' }, chat);
    await waitFor(`${changed}?.textContent === 'Chat uses Orchard' && ${q(menu)}.innerText.includes('Harbor')`);
    assert.equal((await feedback(sibling)).projectId, 'project-b');
    // A host without a local editor URL must never copy its iframe address.
    await key('¬', 'KeyL', 1 | 4);
    await waitFor(`${doc}.body.innerText.includes('No local edit link available. Reopen the canvas from chat.')`);
    assert.ok(await evaluate(`!${doc}.defaultView['text/plain']`));
    assert.equal(await evaluate('window.fixture.contexts'), 0);
    assert.deepEqual(await evaluate('window.fixture.messages'), []);
  }, (name, args) => tool(name, args, chat));
  await size();
  console.log('PASS 320px chat linking, thumbnail isolation, external relink, ID-only browser fallback');
}
