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
      await press(await point(frame(ab.id),.52,.18));
      await click(title('Add comment'));
      const checkbox = q('input[type=checkbox]');
      await waitFor(`!!${checkbox}`);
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
      if (i===1) { await drawer(); await click(button('Send to AI for edits')); }
      await waitFor(`fixture.messages.length === ${i+1}`);
      const message = await evaluate(`fixture.messages[${i}].content[0].text`);
      for (const part of [project.projectId,ab.id,'#title',text]) assert.ok(message.includes(part));
      await saved(project.read,p=>p.comments.length===i+2 && p.comments.at(-1).resolved);
    }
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
    await click(button('New canvas'));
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
    const result = await tool(name,args);
    if (name==='app_create_project') starterId = result.structuredContent.project.id;
    return result;
  });
}
