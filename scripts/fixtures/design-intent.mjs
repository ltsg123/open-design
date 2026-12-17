import assert from 'node:assert/strict';

// Check both the guidance exposed to MCP-only clients and the actual writes
// that follow it. Tool calls are explicit here, without an online model.
export async function testDesignIntent(byName, tool) {
  const open = byName.get('open_design_canvas').description;
  assert.match(open, /visual draft.*设计一个首页/);
  assert.match(open, /Skip .*architecture.*database.*API.*code.*advice/);
  assert.match(open, /Never reopen to edit/);
  for (const tool of ['create_artboards', 'update_artboard', 'add_sticky_notes', 'get_canvas_feedback', 'read_artboard']) {
    assert.equal(byName.get(tool)._meta?.ui?.resourceUri, undefined, tool + ' must not create a view');
  }
  function inPlace(result) {
    assert.doesNotMatch(result.content[0].text, /open_design_canvas/);
    assert.equal(result.structuredContent.openedAt, undefined);
    assert.equal(result.structuredContent.browserUrl, undefined);
    assert.equal(result._meta, undefined);
  }
  assert.match(byName.get('get_canvas_feedback').description, /把按钮改成蓝色.*chatLinked/);
  assert.match(byName.get('update_artboard').description, /再清爽一点.*baseVersion/);

  const chat = { threadId: 'draft' };
  const other = { threadId: 'another-draft' };
  const send = async (name, args = {}, meta = chat) => {
    const result = await tool(name, args, meta);
    assert.ok(!result.isError, result.content[0].text);
    return result;
  };
  const data = async (...args) => (await send(...args)).structuredContent;
  const opened = await send('open_design_canvas');
  assert.match(opened.content[0].text, /create_artboards/);
  const first = await send('create_artboards', { artboards: [{ title: 'Home', html: '<h1>Original</h1>' }] });
  assert.equal(first.structuredContent.chatLinked, true);
  assert.equal(first.structuredContent.projectId, opened.structuredContent.projectId);
  inPlace(first);
  const initial = await data('get_canvas_feedback');
  assert.equal(initial.chatLinked, true);
  assert.doesNotMatch(initial.personIsViewing, /no canvas open/i);
  inPlace(await send('add_sticky_notes', { notes: [{ title: 'Consider a shorter title' }] }));
  assert.match(first.content[0].text, /get_canvas_feedback\(\{\}\).*read_artboard.*update_artboard/);

  // The project menu now links this chat to a second design. Follow its
  // selected button even though the two canvases have the same board title.
  const { projectId, created } = await data('create_artboards', { artboards: [
    { title: 'Account', html: '<p>Account</p>' },
    { title: 'Home', html: '<h1>Home</h1><button style="background:red">Join</button>' },
  ] }, other);
  const { project } = await data('app_get_board', { projectId });
  project.artboards[1].html = project.artboards[1].html.replace('<h1>', '<h1 style="transform:translateX(24px)">');
  assert.ok((await data('app_save_board', { project })).ok);
  assert.ok((await data('app_link_project', { projectId, expectedProjectId: first.structuredContent.projectId })).linked);
  const selectedElement = { artboardId: created[1].id, selector: 'button', tag: 'button' };
  await data('app_poll', { projectId, view: { selectedElement } });
  const feedback = await data('get_canvas_feedback');
  assert.equal(feedback.projectId, projectId);
  const { artboardId, selector } = feedback.personIsViewing.selectedElement;
  assert.equal(selector, 'button');
  const before = await data('read_artboard', { artboardId });
  assert.equal(before.editedByPerson, true);
  const updated = await send('update_artboard', {
    artboardId, baseVersion: before.htmlVersion, html: before.html.replace('background:red', 'background:blue'),
    summary: '把按钮改成蓝色',
  });
  inPlace(updated);
  assert.equal(updated.structuredContent.projectId, projectId);
  assert.match(updated.content[0].text, /get_canvas_feedback\(\{\}\)/);
  const saved = await data('app_get_board', { projectId });
  assert.deepEqual(saved.project.artboards.map(board => board.html), [
    '<p>Account</p>', '<h1 style="transform:translateX(24px)">Home</h1><button style="background:blue">Join</button>',
  ]);
  const target = { projectId: first.structuredContent.projectId, artboardId: first.structuredContent.created[0].id };
  const original = await data('read_artboard', target);
  assert.equal(original.html, '<h1>Original</h1>');
  const explicit = await send('update_artboard', { ...target, title: 'Earlier draft', summary: 'Rename the first draft' });
  inPlace(explicit);
  assert.ok(explicit.content[0].text.includes('get_canvas_feedback(' + JSON.stringify({ projectId: target.projectId }) + ')'));
  assert.equal((await data('get_canvas_feedback')).projectId, projectId);

  const unlinked = await tool('get_canvas_feedback', {}, { threadId: 'unlinked' });
  assert.ok(unlinked.isError);
  assert.match(unlinked.content[0].text, /projectId/);
  assert.doesNotMatch(unlinked.content[0].text, /create_artboards/);
  console.log('PASS visual request guidance, linked follow-up edits, selected target, preserved manual move and project isolation');
}
