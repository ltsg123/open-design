import assert from 'node:assert/strict';
import { canvasDriver, saved } from './canvas-driver.mjs';
import { withEmbeddedHost } from './embedded-host.mjs';
import { firstElementGesture } from './canvas-entry.mjs';

export async function testTools({ ui, open }) {
  const { q, click, title, button, press, drag, replace, waitFor, send, type, key, evaluate } = ui;
  const project = await open();
  await send('Page.navigate', { url:project.url });
  await waitFor(`${q('[aria-label^="Zoom,"]')}?.textContent === '50%'`);
  await click(title('New artboard'));
  await drag({x:680,y:260}, 280,220);
  await saved(project.read,p=>p.artboards[0]?.width===560 && p.artboards[0].height===440);
  await click(title('Pencil'));
  for (const name of ['1 px','2 px','4 px','8 px','Solid','Dashed','Dotted']) {
    await click(title(name));
    await waitFor(`${title(name)}.ariaPressed==='true'`);
  }
  await drag({x:80,y:230},155,100);
  await saved(project.read,p=>p.shapes.some(s=>s.kind==='drawing' && s.strokeWidth===8 && s.borderStyle==='dotted'));
  await click(title('Rectangle (R)'));
  await drag({x:750,y:560},170,120);
  await click(title('Lock'));
  await waitFor(`${title('Fill')}.disabled`);
  await click(title('Unlock'));
  await ui.color(title('Fill'),'#113344');
  await saved(project.read,p=>p.shapes.some(s=>s.fill==='#113344'));
  await press({x:810,y:595}, 'right');
  await ui.menu('Copy as SVG');
  await waitFor("window['text/plain']?.includes('<rect')");
  await click(title('Comment'));
  await click(q('[aria-label="Cancel comment"]'));
  await click(title('Add text'));
  await press({x:300,y:335});
  await waitFor("document.activeElement.tagName==='TEXTAREA'");
  await type('Notes');
  await press({x:120,y:710});
  const heading = q('[data-canvas-heading]');
  await click(heading);
  const styles = q('button[aria-label^="Text style "]');
  await click(styles);
  await click(button('Custom'));
  await replace(q('input[aria-label=Size]'),'36');
  await key('Enter');
  await saved(project.read,p=>p.headings[0]?.customSize === 36);
  await click(button('Theme'));
  await click(button('Large40px'));
  await key('Escape');
  const format = async collection => {
    await ui.color(title(collection==='headings' ? 'Text color' : 'Ink'),'#AA7722');
    for (const label of ['Bold','Italic','Lock position']) await click(title(label));
    await saved(project.read,p=>{
      const item = p[collection][0];
      return item.locked && item.bold && item.italic &&
        (collection==='headings' ? item.color : item.textColor) === '#AA7722';
    });
    await click(title('Unlock position'));
  };
  await format('headings');
  await click(title('Add comment'));
  await click(q('[aria-label="Cancel comment"]'));
  await click(styles);
  await click(button('Sticky Note'));
  await saved(project.read,p=>!p.headings.length && p.stickyNotes[0]?.bullets[0]==='Notes');
  await format('stickyNotes');
  await click(title('Comment on this note'));
  await click(q('[aria-label="Cancel comment"]'));
  await click(styles);
  await click(button('Title'));
  await saved(project.read,p=>!p.stickyNotes.length && p.headings[0]?.text==='Notes');
  await click(title('Properties / Code'));
  await click(button('Rectangle','aside'));
  await click(title('Align left'));
  await saved(project.read,p=>p.shapes[0].x===p.shapes[1].x);
  await key('z','KeyZ',2);
  await saved(project.read,p=>p.shapes[0].x!==p.shapes[1].x);
  await click(title('Collapse inspector'));
  await key('l','KeyL',8);
  await drag({x:280,y:520},160,60);
  await click(title('Properties / Code'));
  for (const [name,choices] of [['Line style',['dashed','solid','dotted']],['Start',['open','none','filled']],['End',['filled','none','open']]]) {
    for (const choice of choices) {
      const span = `${ui.all('[role=radiogroup][aria-label="' + name + '"] span')}.find(n=>n.textContent==='${choice}')`;
      await click(span);
      await waitFor(`(${span}).previousElementSibling.checked`);
    }
  }
  await replace(q('input[aria-label=Thickness]'),'6');
  await ui.color(title('Stroke color'),'#003344');
  await replace(q('input[aria-label="Offset X"]'),'132');
  await click(q('input[aria-label=Opacity]'));
  await saved(project.read,p=>p.shapes.some(s=>s.startCap==='filled' && s.endCap==='open' && s.strokeWidth===6 &&
    s.borderStyle==='dotted' && s.opacity===.5 && s.x===132 && s.stroke==='#003344'));
  console.log('PASS shape alignment, arrow inspector thickness, caps, stroke styles, position and opacity');
  assert.deepEqual(await evaluate('window.errors'), []);
  console.log('PASS tool buttons: draw frame, pencil settings, rectangle, SVG, lock, title/note styles, conversion and comment entry');
}

// Host messages and file reveal are captured by the parent fixture, never sent to a chat or OS.
export async function testComments({ ui, open, tool, data }) {
  let starterId;
  let reviewBeforeWrite;
  const writes = [];
  const project = await open();
  const [ab] = await project.add('Comments');
  await withEmbeddedHost(async host => {
    const child = canvasDriver(ui,true);
    const { q, doc, click, button, title, waitFor, press, point, frame, type, replace, send, evaluate } = child;
    await send('Page.navigate', { url: host + '/?live&messages' });
    await waitFor('window.fixture?.ready');
    await evaluate(`window.fixture.open('${project.projectId}')`);
    await waitFor(`!!${frame(ab.id)}`);
    await child.frameBounds(frame(ab.id));
    const submit = async (text, immediate = false) => {
      const p = await point(frame(ab.id),.36,.18);
      await waitFor(`${doc}.elementFromPoint(${p.x},${p.y}) === ${frame(ab.id)}`);
      await press(p);
      await click(title('Add comment'));
      const checkbox = q('input[type=checkbox]');
      await waitFor(`!!${checkbox}`);
      if (text === 'Review') assert.equal(await evaluate(`${checkbox}.checked`),false);
      if (await evaluate(`${checkbox}.checked`) !== immediate) await click(checkbox);
      await click(q('textarea[placeholder="Add a comment…"]'));
      await type(text);
      await click(title('Post comment'));
      await waitFor(`!${title('Post comment')}`);
    };
    const pin = n => click(button(String(n),'.canvas-viewport'));
    const drawer = () => click(title('Show all comments'));
    await submit('Review');
    await saved(project.read,p=>p.comments[0]?.selector==='#title' && !p.comments[0].resolved);
    assert.equal(await evaluate('fixture.messages.length'),0);
    await pin(1);
    await click(title('Edit comment'));
    await click(button('Cancel'));
    await click(title('Edit comment'));
    await replace(q('.canvas-screen-overlay textarea'),'Revised');
    await click(button('Save'));
    await saved(project.read,p=>p.comments[0].text==='Revised');
    await click(q('button[aria-label="Close comment"]'));
    await drawer();
    await click(button('All'));
    await click(button('Open'));
    await click(`${child.all('p')}.find(el=>el.textContent==='Revised')`);
    await click(title('Mark as resolved'));
    await saved(project.read,p=>p.comments[0].resolved);
    await drawer();
    await waitFor(`${doc}.body.innerText.includes('No comments yet')`);
    await click(button('All'));
    await click(title('Reopen comment'));
    await saved(project.read,p=>!p.comments[0].resolved);
    await click(title('Resolve'));
    await saved(project.read,p=>p.comments[0].resolved);
    await click(title('Delete comment'));
    await click(q('button[aria-label="Close comments"]'));
    await saved(project.read,p=>!p.comments.length);
    await submit('Discard');
    await pin(1);
    await click(title('Remove comment'));
    await waitFor(`!(${button('1','.canvas-viewport')})`);
    await submit('Resolve');
    await drawer();
    await click(title('Resolve'));
    await click(q('button[aria-label="Close comments"]'));
    await saved(project.read,p=>p.comments.length===1 && p.comments[0].resolved);
    for (const [i,text] of ['Pin','Drawer','Automatic'].entries()) {
      await submit(text,i===2);
      if (i===0) { await pin(2); await click(button('Ask AI to update the artboard')); }
      let originalX;
      if (i===1) {
        originalX = (await saved(project.read, p=>p.comments.at(-1)?.text===text)).artboards[0].x;
        await child.frameBounds(frame(ab.id));
        await child.drag(await point(frame(ab.id),.8,.77),35,28);
        await saved(project.read, p=>p.artboards[0].x !== originalX);
        await drawer();
        await click(button('Send to AI for edits'));
      }
      await waitFor(`fixture.messages.length === ${i+1}`);
      const message = await evaluate(`fixture.messages[${i}].content[0].text`);
      assert.match(message, /in place without opening another tab/);
      for (const part of [project.projectId,ab.id,'#title',text]) assert.ok(message.includes(part));
      const received = await saved(project.read,p=>p.comments.length===i+2 && p.comments.at(-1).delivery==='sent');
      assert.equal(received.comments.at(-1).resolved,false);
      assert.ok(message.includes(received.comments.at(-1).id));
      if (i===1) {
        await child.key('z','KeyZ',2);
        const undo = await saved(project.read, p=>p.artboards[0].x === originalX);
        assert.equal(undo.comments.at(-1).delivery,'sent');
        await child.key('z','KeyZ',10);
        const redo = await saved(project.read, p=>p.artboards[0].x === received.artboards[0].x);
        assert.equal(redo.comments.at(-1).delivery,'sent');
        assert.equal(await evaluate('fixture.messages.length'),2);
        console.log('PASS a later host receipt survives layout undo and redo without resending');
      }
    }
    const feedback = async () => (await data('get_canvas_feedback',{projectId:project.projectId})).openComments;
    const sent = await feedback();
    assert.deepEqual(sent.map(c=>c.status),['sent','sent','sent']);
    const change={projectId:project.projectId,artboardId:ab.id,summary:'Review callback'};
    await assert.rejects(data('update_artboard',{...change,addressedCommentIds:['missing']}),/open comment IDs/);
    await data('update_artboard',change);
    assert.deepEqual((await feedback()).map(c=>c.status),['sent','sent','sent']);
    await data('update_artboard',{...change,addressedCommentIds:[sent[0].id]});
    assert.deepEqual((await feedback()).map(c=>c.status),['review','sent','sent']);
    await drawer();
    await click(title('Confirm and resolve'));
    await saved(project.read,p=>p.comments[1].resolved);
    assert.deepEqual((await feedback()).map(c=>c.status),['sent','sent']);
    await click(q('button[aria-label="Close comments"]'));
    await evaluate('fixture.declineMessage=true');
    await submit('Retry',true);
    await saved(project.read,p=>p.comments.at(-1).delivery==='failed');
    await evaluate('fixture.declineMessage=false');
    await drawer();
    await click(button('Retry sending'));
    await saved(project.read,p=>p.comments.at(-1).delivery==='sent');
    assert.equal(await evaluate('fixture.messages.length'),5);
    console.log('PASS host delivery, rejection and retry, explicit review confirmation and reopen');
    const savedStatus = () => waitFor(`!!${q('[data-save="saved"]')}`);
    await submit('Fast reply');
    const pending = await saved(project.read,p=>p.comments.at(-1).text==='Fast reply');
    await savedStatus();
    writes.length=0;
    reviewBeforeWrite=pending.comments.at(-1).id;
    await drawer();
    await click(button('Send to AI for edits'));
    const reviewed = await saved(project.read,p=>p.comments.at(-1).delivery==='review');
    await savedStatus();
    assert.equal(reviewed.revision,pending.revision+1);
    assert.deepEqual(writes,[project.projectId],'The older delivery receipt needs no new revision or recovery copy');
    writes.length=0;
    const other = reviewed.comments.find(c=>c.delivery==='sent');
    reviewBeforeWrite=other.id;
    await child.frameBounds(frame(ab.id));
    await child.drag(await point(frame(ab.id),.8,.77),35,28);
    const moved = await saved(project.read,p=>p.artboards[0].x!==reviewed.artboards[0].x);
    await savedStatus();
    const pinAfter = moved.comments.find(c=>c.id===other.id);
    assert.equal(pinAfter.delivery,'review');
    assert.equal(pinAfter.canvasX-other.canvasX,moved.artboards[0].x-reviewed.artboards[0].x);
    assert.equal(moved.revision,reviewed.revision+2);
    assert.deepEqual(writes,[project.projectId,project.projectId],'One stale attempt and one merged write');
    console.log('PASS simultaneous review with chat receipt or pin movement saves once without copies');
    assert.deepEqual(await evaluate(`${doc}.defaultView.errors`), []);
    console.log('PASS pins and drawer: compose, cancel, edit, jump, filter, resolve, delete and three simulated host message routes');
    await press({x:45,y:420});
    await click(title('Export artboard · Comments'));
    await child.menu('HTML');
    await click(button('Show file'));
    await waitFor("fixture.reveal?.endsWith('.zip')");
    await send('Page.navigate',{url:host + '/?live&release=new'});
    await waitFor('window.fixture?.ready');
    await evaluate("window.fixture.open('empty')");
    await click(button('Send feedback'));
    await click(q('button[aria-label="Close feedback"]'));
    await click(q('a[aria-label^="View update"]'));
    await click(q('button[aria-label="Close update"]'));
    await click(button('Start with an example'));
    await waitFor(`!!${title('Tweaks · Main')}`);
    await firstElementGesture(child,async () => (await data('app_get_board',{projectId:starterId})).project);
    await child.drag(await point(title('Double-click to rename artboard')), 35,28);
    await waitFor(`parseFloat(${q('[data-canvas-object]')}.style.top) > 20`);
    await send('Page.navigate',{url:host + '/?live'});
    await waitFor('window.fixture?.ready');
    await evaluate("window.fixture.open('empty')");
    await child.choose(q('select[aria-label="Open existing canvas"]'),project.projectId);
    await waitFor(`!!${frame(ab.id)}`);
    console.log('PASS host file reveal request, empty-state feedback, update dialog, manual creation and first drag');
  }, async (name,args) => {
    if (name==='app_get_board' && args.projectId==='empty') return { content:[],structuredContent:{
      project:null, projects:[{id:project.projectId, title:'Existing'}]
    } };
    if (name==='app_save_board') {
      writes.push(args.project.id);
      if (reviewBeforeWrite) {
        const id=reviewBeforeWrite;
        reviewBeforeWrite=undefined;
        await data('update_artboard',{projectId:project.projectId,artboardId:ab.id,
          summary:'Ready to review',addressedCommentIds:[id]});
      }
    }
    const result = await tool(name,args);
    if (name==='app_create_project') starterId = result.structuredContent.project.id;
    return result;
  });
  await testCommentAnchors({open, data, ui});
}

async function testCommentAnchors({open, data, ui}) {
  const project = await open();
  const [ab] = await project.add('Anchor');
  const page = await project.read();
  const {x,y} = page.artboards[0];
  // A 1.4.0 file may have absolute coordinates only, including a drifted pin.
  const legacy = {author:'You', createdAt:'Just now', resolved:false, text:'Legacy'};
  await data('app_save_board',{project:{...page,comments:[
    {...legacy,id:'element',number:1,artboardId:ab.id,selector:'#title',tagName:'h1',canvasX:x+60,canvasY:y+8},
    {...legacy,id:'board',number:2,artboardId:ab.id,canvasX:x+10,canvasY:y+160},
    {...legacy,id:'free',number:3,canvasX:x+320,canvasY:y+240},
  ]}});
  const {waitFor, frame, send, drag, point, title, q, click, button, key, press} = ui;
  const surface = frame(ab.id);
  const at = (id,left,top) => {
    const pin = q(`[data-comment-id="${id}"]`);
    return waitFor(`${pin} && Math.abs(parseFloat(${pin}.style.left)-${left}) < 1 &&
      Math.abs(parseFloat(${pin}.style.top)-${top}) < 1`);
  };
  const ready = async () => {
    await waitFor(`${surface} && window.framesReady.has(${surface}.contentWindow)`);
    await ui.frameBounds(surface);
  };
  await send('Page.navigate',{url:project.url});
  await ready();
  await at('element',x+200,y+38);
  await drag(await point(title('Double-click to rename artboard')),130,100);
  const moved = await saved(project.read,p=>p.artboards[0].x > x && p.artboards[0].y > y);
  const board = moved.artboards[0];
  await at('element',board.x+200,board.y+38);
  await at('board',board.x+10,board.y+160);
  await at('free',x+320,y+240);
  await click(q('button[aria-label^="Zoom,"]'));
  await ui.menu('75%');
  await waitFor(`Math.abs(${surface}.getBoundingClientRect().width - ${board.width * .75}) < 1`);
  const scale = (await ui.frameBounds(surface)).width / board.width;
  await drag(await point(surface,.2,.15),34,25);
  await saved(project.read,p=>p.artboards[0].html!==board.html && Math.abs(p.comments[0].offset.x-200-34/scale)<1);
  await at('element',board.x+200+34/scale,board.y+38+25/scale);
  await key('z','KeyZ',2);
  await saved(project.read,p=>p.artboards[0].html===board.html);
  await at('element',board.x+200,board.y+38);
  await key('z','KeyZ',10);
  await saved(project.read,p=>p.artboards[0].html!==board.html);
  await at('element',board.x+200+34/scale,board.y+38+25/scale);
  await send('Page.reload');
  await ready();
  await at('element',board.x+200+34/scale,board.y+38+25/scale);
  await press(await point(surface,.2,.18));
  await waitFor(`!!${title('Add comment')}`);
  await key('Delete');
  await saved(project.read,p=>p.comments[0].detached && !p.artboards[0].html.includes('<h1'));
  const feedback = async () => (await data('get_canvas_feedback',{projectId:project.projectId})).openComments;
  assert.equal((await feedback())[0].targetChanged,true);
  await press(await point(surface,.08,.03));
  await waitFor(`!!${title('Add comment')}`);
  await click(title('Show all comments'));
  await waitFor(`document.body.innerText.includes('Target changed')`);
  await click(button('Attach to selection'));
  await saved(project.read,p=>!p.comments[0].detached && p.comments[0].tagName==='p');
  assert.ok(!(await feedback())[0].targetChanged);
  await waitFor(`!!${q('button[aria-label="Close comment"]')} && !document.body.innerText.includes('Target changed')`);
  assert.deepEqual(await ui.evaluate('window.errors'),[]);
  console.log('PASS legacy pins, board and element movement, reload, detached target warning and reattachment');
}
