import assert from 'node:assert/strict';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { canvasDriver, saved } from './canvas-driver.mjs';
import { withEmbeddedHost } from './embedded-host.mjs';

export async function testReview({ ui, open, data, tool, root }) {
  const project = await open();
  const { projectId, read, url } = project;
  const [a,b] = await project.add('Alpha','Beta');
  const initial = await read();
  const [alpha,beta] = initial.artboards;
  const pin = (id, number, text, board = a) => ({
    id, number, text, author: 'You', createdAt: 'Just now', resolved:false,
    artboardId: board.id, selector: '#title', tagName: 'h1', canvasX: 260, canvasY: 38,
  });
  const comments = [pin('c1',1,'Change the paper'),pin('c2',2,'Separate request'),
    { ...pin('c3',3,'Keep this heading'), resolved:true }];
  const second = { ...initial.pages[0], name:'Second', id:'page-two', artboards:[beta], comments:[pin('c4',4,'Check footer',b)] };
  const moved = alpha.html.replace('id="title"','id="title" data-component="Hero" style="transform: translate(26px, 19px);"')
    .replace('<p>',`<p data-dc-link="${b.id}">`);
  const save = p => data('app_save_board', { project:p });
  const history = command => data('app_project_history', { projectId, command });
  const update = args => data('update_artboard', { projectId, artboardId:a.id, summary:'Paper only', ...args });
  const reload = async () => {
    await ui.send('Page.navigate', { url });
    await ui.waitFor(`!!${ui.frame(a.id)}`);
    await ui.frameBounds(ui.frame(a.id));
  };
  assert.ok((await save({ ...initial, artboards:[{...alpha,html:moved}], comments,
    stickyNotes:[{id:'memo',title:'Confirm desktop',bullets:[],x:550,y:245,width:140,color:'yellow'}],
    pages:[initial.pages[0],second] })).ok);
  assert.ok((await history({action:'list'})).entries.some(e=>e.revision===initial.revision && e.bytes>0));
  const { q, click, button, title, waitFor, evaluate, choose, key, press, point, frame, replace } = ui;
  const drawer = () => click(title('Show all comments'));
  const panel = async name => {
    await click(q('[aria-label="Project menu"]'));
    await click(button(name,'header'));
    await waitFor(`!!${q('dialog[open][aria-label="'+name+'"]')}`);
  };
  const close = () => click(q('dialog[open] button[aria-label="Close"]'));
  const toggle = name => click(`${ui.all('dialog label')}.find(n=>n.textContent.trim()===${JSON.stringify(name)}).querySelector('input')`);
  const replyField = q('textarea[aria-label="Reply to comment"]');
  await reload();
  const original = await ui.rect(frame(a.id));
  await drawer();
  assert.equal(await evaluate(`!!${q('[data-thread=c4]')}`),false);
  await choose(q('[aria-label="Comment pages"]'),'all');
  await choose(q('[aria-label="Filter by artboard"]'),b.id);
  await choose(q('[aria-label="Filter by status"]'),'pending');
  await waitFor(`!!${q('[data-thread=c4]')} && !${q('[data-thread=c1]')}`);
  await click(button('Check footer','[data-thread=c4]'));
  await waitFor(`!!${frame(b.id)} && !!${q('[data-comment-id=c4]')}`);
  await click(button('Back to comments'));
  await waitFor(`!!${frame(a.id)} && ${q('[aria-label="Filter by artboard"]')}?.value==='${b.id}'`);
  assert.deepEqual(await ui.frameBounds(frame(a.id)),original);
  await choose(q('[aria-label="Filter by artboard"]'),'');
  await click(button('Reply','[data-thread=c1]'));
  await click(button('Cancel','[data-thread=c1]'));
  await click(button('Reply','[data-thread=c1]'));
  await replace(replyField,'Use the warmer option');
  await click(button('Save reply','[data-thread=c1]'));
  await saved(read,p=>p.comments[0].replies?.[0].text==='Use the warmer option');
  for (const id of ['c1','c2','c4']) await click(q('[data-thread='+id+'] input'));
  await click(button('Preview 3 selected'));
  await click(button('Exclude','[data-review-list]'));
  await waitFor(`!${q('[data-review-list] pre')}.textContent.includes('Change the paper')`);
  await click(button('Back to comments'));
  await click(button('Preview 2 selected'));
  await click(button('Copy request'));
  await waitFor("window['text/plain']?.includes('Check footer')");
  const copied = await evaluate("window['text/plain']");
  for (const value of [projectId,'Second',b.id,'#title','c4','Separate request']) assert.ok(copied.includes(value));
  assert.ok(!copied.includes('Change the paper'));
  assert.ok(!(await read()).comments.some(c=>c.delivery));
  console.log('PASS cross-page comments, camera return, filters, thread reply, preview, exclude and offline request copy');

  const compose = async () => {
    await press(await point(frame(a.id),.25,.2));
    await click(title('Add comment'));
    await waitFor(`!!${q('textarea[placeholder="Add a comment…"]')}`);
  };
  await compose();
  await click(q('textarea[placeholder="Add a comment…"]'));
  await ui.type('Survive reload');
  await waitFor(`${q('textarea[placeholder="Add a comment…"]')}.value==='Survive reload'`);
  await click(q('[aria-label="Cancel comment"]'));
  await reload();
  await compose();
  assert.equal(await evaluate(`${q('textarea[placeholder="Add a comment…"]')}.value`),'Survive reload');
  await click(button('Post comment only'));
  await saved(read,p=>p.comments.at(-1).text==='Survive reload');

  await withEmbeddedHost(async host => {
    const child = canvasDriver(ui,true);
    await child.send('Page.navigate', {url:host+'/?live&messages'});
    await child.waitFor('window.fixture?.ready');
    await child.evaluate(`window.fixture.open('${projectId}')`);
    await child.click(child.title('Show all comments'));
    await child.choose(child.q('[aria-label="Comment pages"]'),'all');
    for (const id of ['c1','c4']) await child.click(child.q('[data-thread='+id+'] input'));
    await child.click(child.button('Preview 2 selected'));
    const expected = await child.evaluate(`${child.q('[data-review-list] pre')}.textContent`);
    await child.click(child.button('Send to current chat'));
    await waitFor('fixture.messages.length === 1');
    assert.equal(await evaluate('fixture.messages[0].content[0].text'),expected);
    const stored = await saved(read,p=>p.comments[0].delivery==='sent' && p.pages[1].comments[0].delivery==='sent');
    assert.ok(!stored.comments[1].delivery);
  }, tool);
  console.log('PASS unsent comment recovery, local post and one host message for exactly two selected comments');
  await reload();
  await panel('Protect manual edits');
  for (const key of ['Keep positions','Keep wording','Keep colors','Only allow edits to these boards']) await toggle(key);
  await click(q('dialog input[aria-label="Select page Second"]'));
  await click(q('dialog input[aria-label="Select artboard Beta"]'));
  await click(button('Apply edit protection'));
  await saved(read,p=>p.aiGuard?.artboardIds?.length===1);
  const before = await data('read_artboard',{projectId,artboardId:a.id});
  const baseVersion = before.htmlVersion;
  assert.deepEqual(before.aiGuard.artboardIds,[a.id]);
  await assert.rejects(update({artboardId:b.id,title:'Wrong scope'}),/selected artboard scope/);
  await assert.rejects(update({baseVersion,html:moved.replace('translate(26px, 19px)','translate(0,0)')}),/protected layout/);
  await assert.rejects(update({baseVersion,html:moved.replace('Alpha','New words')}),/protected copy/);
  const paper = moved.replace('#ffe','#edcfad');
  await assert.rejects(update({baseVersion,html:paper}),/protected colors/);
  await panel('Protect manual edits');
  await toggle('Keep colors');
  await click(button('Apply edit protection'));
  const ready = await saved(read,p=>p.aiGuard?.position && !p.aiGuard.colors);
  await update({baseVersion,html:paper,addressedCommentIds:['c1']});
  const after = await read();
  assert.equal(after.artboards[0].html,paper);
  assert.equal(after.comments[0].replies.at(-1).before,ready.revision);
  assert.equal(after.comments[0].replies.at(-1).after,after.revision);
  await update({artboardId:b.id,summary:'Cannot confirm the intended footer',addressedCommentIds:['c4']});
  assert.equal((await read()).pages[1].comments[0].replies.at(-1).changed,false);
  await reload();
  await drawer();
  await choose(q('[aria-label="Comment pages"]'),'all');
  await waitFor("document.body.innerText.includes('No design change') && document.body.innerText.includes('Cannot confirm')");
  await click(button(`Compare v${ready.revision} and v${after.revision}`));
  await waitFor(`${q('dialog[open]')}?.innerText.includes('1 changed artboard')`);
  assert.ok(await evaluate(`${ui.all('[data-checkpoint-preview]')}.length===2 && ${ui.all('[data-checkpoint-preview]')}.every(el=>{
    const box=el.getBoundingClientRect(), frame=el.querySelector('iframe').getBoundingClientRect();
    return Math.abs(box.left-frame.left)<1 && Math.abs(box.top-frame.top)<1 && Math.abs(box.width-frame.width)<1 && Math.abs(box.height-frame.height)<1;
  })`),'Both transformed iframes fit their preview, including large artboards');
  await close();
  console.log('PASS scoped AI writes, protected manual translation, wording and colors, explicit no-change reason and linked comparison');
  await panel('Implementation handoff');
  await click(q('dialog input[aria-label="Select page Second"]'));
  await click(button('Generate handoff'));
  await waitFor(`!!${q('dialog pre')}`);
  await click(button('Copy handoff'));
  await waitFor("window['text/plain']?.includes('Implementation handoff')");
  const handoff = await evaluate("window['text/plain']");
  for (const value of ['Keep this heading','Separate request','Second','Beta','Confirm desktop','Hero','Subtitle → Beta']) assert.ok(handoff.includes(value),value);
  await close();
  const prior = await read();
  await save({...prior, canvasTitle:'Revised project'});
  await reload();
  await panel('Implementation handoff');
  await waitFor(`!!${q('dialog [role=alert]')} && ${button('Copy handoff')}.disabled`);
  await close();
  console.log('PASS selected-page handoff with decisions, questions, links, notes and component sources expires on revision change');

  await panel('Version history');
  await click(button('Save checkpoint'));
  await waitFor(`${q('dialog[open]')}?.innerText.includes('Saved a local checkpoint')`);
  const list = (await history({action:'list'})).entries;
  const selectVersion = async (name, revision) => {
    const el = q('dialog select[aria-label="'+name+'"]');
    await waitFor(`${el}?.querySelector('option[value="${revision}"]') !== null && !!${el}`);
    await evaluate(`${el}.focus()`);
    for (const text of 'v'+revision) await ui.send('Input.dispatchKeyEvent',{type:'char',text});
    await waitFor(`${el}.value==='${revision}'`);
  };
  assert.ok(list.some(e=>e.revision===ready.revision && e.bytes>0));
  await selectVersion('Before',ready.revision);
  await selectVersion('After',after.revision);
  // Changing a revision replaces the comparison and recenters the dialog.
  // Wait for the requested snapshots before hit-testing the restore button.
  const previews = ui.all('dialog[open] [data-checkpoint-preview] iframe');
  await waitFor(`${previews}.length === 2 && ${previews}[0].srcdoc.includes('background:#ffe') &&
    ${previews}[1].srcdoc.includes('background:#edcfad')`);
  await ui.frameBounds(button('Restore only this board'));
  await click(button('Restore only this board'));
  await click(button('Confirm restore to current project'));
  const restored = await saved(read,p=>p.artboards[0].html===moved);
  assert.equal(restored.pages[1].comments[0].replies.at(-1).changed,false);
  await waitFor(`!${q('dialog[open]')}`);
  await panel('Version history');
  await selectVersion('Before',after.revision);
  await ui.frameBounds(button(`Open v${after.revision} as a copy`));
  await click(button(`Open v${after.revision} as a copy`));
  await waitFor(`new URL(location.href).searchParams.get('project') !== '${projectId}'`);
  const copiedId = await evaluate("new URL(location.href).searchParams.get('project')");
  const snapshot = (await data('app_get_board',{projectId:copiedId})).project;
  assert.ok(snapshot.artboards[0].html===paper && !snapshot.pages.some(p=>p.comments.length));
  await reload();
  await panel('Duplicate project');
  await toggle('Include comments and replies');
  await click(button('Create independent copy'));
  await waitFor(`new URL(location.href).searchParams.get('project') !== '${projectId}'`);
  const copyId = await evaluate("new URL(location.href).searchParams.get('project')");
  const copy = (await data('app_get_board',{projectId:copyId})).project;
  assert.notEqual(copyId,copiedId);
  assert.equal(copy.pages.length,2);
  assert.equal(copy.comments[0].replies[0].text,'Use the warmer option');
  assert.ok(!copy.comments[0].delivery);
  await save({...copy,canvasTitle:'Only on copy'});
  assert.equal((await read()).canvasTitle,'Revised project');
  assert.equal((await data('app_project_history',{projectId:copyId,command:{action:'list'}})).handoff,undefined);
  // Read the original snapshots from another service process with a fresh state.
  const client = new Client({name:'Checkpoint reader',version:'test'});
  try {
    await client.connect(new StdioClientTransport({
      command:process.execPath, args:['dist-mcp/design-canvas-mcp.mjs','--data_dir='+path.join(root,'data')],
      env:{HOME:root, PATH:process.env.PATH, DESIGN_CANVAS_PORT:'0'},
    }));
    const response = await client.callTool({name:'app_project_history',arguments:{projectId,command:{action:'read',revision:after.revision}}});
    assert.equal(response.structuredContent.snapshot.artboards[0].html,paper);
  } finally { await client.close(); }
  assert.deepEqual(await evaluate('window.errors'),[]);
  console.log('PASS durable checkpoints across service processes, individual rollback and project copies with or without comments');
}
