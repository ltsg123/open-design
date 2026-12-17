import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saved } from './canvas-driver.mjs';

export async function testCanvasCommands(ctx) {
  const {ui,open,data}=ctx;
  const { q, all, title, click, press, point, key, replace, frame, waitFor, evaluate, send, button, menu } = ui;
  const editor = await open();
  const [first,peer,locked,hidden] = await editor.add('Pear','Peer','Locked','Hidden');
  const original = await editor.read();
  const artboards = original.artboards.map((ab,i) => ({
    ...ab,
    locked: ab.id===locked.id,
    hidden: ab.id===hidden.id,
    html: i ? '<h1>Peer</h1><button data-dc-link="gone">Next</button><button data-dc-link="'+hidden.id+'">Hidden board</button>'+
        (i > 1 ? '<span>Pear</span>' : '') :
      '<!doctype html><head><style>body{margin:0}.gone{display:none}</style></head><body><main id="main">'+
      '<h1 id="label" style="height:90px;margin:0">Pear pear</h1><span class="gone">Pear</span>'+
      '<span data-dc-locked="true">Pear</span><script type="application/json">"Pear"</script>'+
      '<button style="position:fixed;inset:50% 0 0;width:100%;height:50%" data-dc-link="'+peer.id+'">Next</button></main></body>',
  }));
  const note = { id:'test-note',title:'Memo',bullets:['Pear'],color:'yellow',width:170,x:60,y:360 };
  const comment = {id:'test-pin',number:1,author:'Review',createdAt:'Now',text:'Keep with the board',artboardId:first.id,offset:{x:20,y:250},resolved:false};
  const fixture = { ...original, artboards, stickyNotes:[note], comments:[comment],
    headings:[{id:'test-title',text:'Pear',x:240,y:360,kind:'text'}]};
  assert.ok((await data('app_save_board',{project:fixture})).ok);
  await send('Page.navigate',{url:editor.url});
  const poster = frame(first.id);
  await waitFor('!!'+poster);
  await ui.frameBounds(poster);
  const dial = 'dialog[aria-label="Canvas tools"]';
  const cmd = (name) => click(button(name,dial));
  const field = name => q(dial+' [aria-label="'+name+'"]');
  const heading = id => q('[data-canvas-object="'+id+'"] button[title="Double-click to rename artboard"]');
  const show = async name => { await click(title('Canvas tools')); await cmd(name); };
  const undo = () => key('z','KeyZ',2);
  const close = () => click(field('Close'));
  const context = async (id,name) => { await press(await point(heading(id)), 'right'); await menu(name); };
  const result = n => waitFor(field('Matches') + '?.textContent === "1 / '+n+'"');
  const s = async (n) => { await replace(field('Find'),'Pear'); await result(n); };
  await key('f','KeyF',2);
  await s(5);
  await click(title('Next match'));
  await waitFor(field('Matches')+'.textContent==="2 / 5"');
  await click(title('Previous match'));
  await click(all(dial+' input[type=checkbox]')+'[0]');
  await result(4);
  await replace(field('Replace with'),'Plum');
  await waitFor(q(dial+' ins')+'.textContent==="Plum"');
  await cmd('Replace all');
  const changed=await saved(editor.read,p=>p.headings[0].text==='Plum' && p.stickyNotes[0].bullets[0]==='Plum' && p.artboards[0].title==='Plum');
  assert.match(changed.artboards[0].html,/>Plum pear<\/h1>/);
  assert.match(changed.artboards[0].html,/class="gone">Pear/);
  assert.match(changed.artboards[0].html,/locked="true">Pear/);
  assert.match(changed.artboards[0].html,/json">"Pear"/);
  assert.equal(changed.artboards[2].html,artboards[2].html);
  assert.equal(changed.artboards[3].html,artboards[3].html);
  await undo();
  await saved(editor.read,p=>p.artboards[0].title==='Pear'&&p.stickyNotes[0].bullets[0]==='Pear'&&p.headings[0].text==='Pear');
  await click(heading(first.id));
  await show('Find and replace');
  await s(5);
  await click(all(dial+' input[type=checkbox]')+'[1]');
  await result(3);
  await click(title('Next match'));
  await cmd('Show on canvas');
  await waitFor('!!'+q('[aria-label="Selection actions"]'));
  await key('f','KeyF',2);
  await s(5);
  await click(all(dial+' input[type=checkbox]')+'[1]');
  await result(2);
  await replace(field('Replace with'),'<b>literal</b>');
  await cmd('Replace');
  await saved(editor.read,p=>p.artboards[0].html.includes('&lt;b&gt;literal&lt;/b&gt; pear'));
  await undo();
  await saved(editor.read,p=>p.artboards[0].html===artboards[0].html);
  console.log('PASS find, rendered visibility, locked and hidden exclusions, scoped literal replacement and one-step undo');

  // Start with a new frame. Undo may asynchronously restore the previous selection.
  await send('Page.navigate',{url:editor.url});
  await waitFor('!!'+poster);
  await ui.frameBounds(poster);
  await evaluate('window.lastSelected="";addEventListener("message",e=>{if(e.source==='+poster+'.contentWindow && e.data?.type==="select") window.lastSelected=e.data.info?.selector})');
  await press(await point(poster,.3,.1));
  await waitFor('window.lastSelected==="#label" && !!'+q('[aria-label="Selection actions"]'));
  await key('Enter','Enter',8);
  await waitFor('window.lastSelected==="#main"');
  await key('?','Slash',8);
  await waitFor(field('Shortcut context')+'?.value==="frame"');
  await ui.choose(field('Shortcut context'),'object');
  await close();
  await key('F6');
  await waitFor('!!document.activeElement.closest("[data-canvas-toolbar]")');
  await key('F6','F6',8);
  await waitFor('document.activeElement.matches(".canvas-viewport")');
  await key('Escape');
  await waitFor('!'+q('[aria-label="Selection actions"]'));
  await click(heading(first.id));
  const remove = type => send('Input.dispatchKeyEvent',{type,key:'Delete',code:'Delete',windowsVirtualKeyCode:46});
  await remove('keyDown');
  await waitFor('!!'+q('[data-delete-target][data-canvas-object="'+first.id+'"]'));
  await key('Escape');
  await remove('keyUp');
  assert.ok(await evaluate('!!'+poster));
  await key('Delete');
  await saved(editor.read,p=>p.artboards.length===3);
  await undo();
  await saved(editor.read,p=>p.artboards.length===4);
  console.log('PASS focus-specific shortcuts, focus traversal, delete preview and escape cancellation');

  await context(first.id,'Create variants');
  await cmd('Alternative layout');
  const alternative = await saved(editor.read,p=>p.artboards.length===5);
  assert.equal(alternative.artboards.at(-1).derivedFrom.id,first.id);
  assert.equal(alternative.artboards.at(-1).height,artboards[0].height);
  assert.match(alternative.artboards.at(-1).html,/grid-template-columns/);
  assert.equal(alternative.artboards[0].html,artboards[0].html);
  await undo();
  await saved(editor.read,p=>p.artboards.length===4);
  await click(q('button[aria-label^="Zoom,"]'));
  await menu('Fit artboards');
  await click(heading(first.id));
  await show('Create variants');
  await cmd('Empty, loading and error states');
  const variants = await saved(editor.read,p=>p.artboards.length===7);
  assert.deepEqual(variants.artboards.slice(4).map(b=>b.derivedFrom.state),['empty','loading','error']);
  assert.match(variants.artboards[5].html,/<progress/);
  await undo();
  await saved(editor.read,p=>p.artboards.length===4);
  console.log('PASS editable derived layout and empty, loading, error states preserve the original');

  await testTransferAndRoutes(ctx,editor,{first,peer,hidden});
  await testSectionsAndTable(ctx);
  await testCreation(ctx);
}


async function testTransferAndRoutes({ui}, editor, {first,peer}) {
  const { q, title, click, press, point, key, replace, frame, waitFor, evaluate, send, button, menu } = ui;
  const dial = 'dialog[aria-label="Canvas tools"]';
  const cmd = name => click(button(name,dial));
  const field = name => q(dial+' [aria-label="'+name+'"]');
  const show = async name => { await click(title('Canvas tools')); await cmd(name); };
  const open = async id => {
    await send('Page.navigate',{url:editor.url});
    await waitFor('!!'+frame(id));
    await ui.frameBounds(frame(id));
  };
  const heading = id => q('[data-canvas-object="'+id+'"] button[title="Double-click to rename artboard"]');
  await open(first.id);
  await key('a','KeyA',2);
  await waitFor('!!'+q('[data-canvas-multi-selection]'));
  await show('Move or copy to page');
  await replace(field('Page name'),'Copy');
  await cmd('Copy to page');
  const copied = await saved(editor.read,p=>p.pages.length===2 && p.artboards.length===2);
  assert.equal(copied.pages[0].artboards.length,4);
  assert.equal(copied.stickyNotes.length,1);
  assert.notEqual(copied.stickyNotes[0].id,'test-note');
  assert.equal(copied.comments[0].artboardId,copied.artboards[0].id);
  assert.notEqual(copied.comments[0].id,'test-pin');
  assert.match(copied.artboards[0].html,new RegExp('data-dc-link="'+copied.artboards[1].id+'"'));
  await key('z','KeyZ',2);
  await saved(editor.read,p=>p.pages.length===1 && p.artboards.length===4);
  await ui.frameBounds(frame(peer.id));
  await press(await point(heading(peer.id)), 'right');
  await menu('Move or copy to page');
  await replace(field('Page name'),'Demo');
  await cmd('Move to page');
  const moved = await saved(editor.read,p=>p.pages.length===2 && p.artboards.length===1);
  assert.equal(moved.artboards[0].id, peer.id);
  assert.equal(moved.pages[0].artboards.length,3);
  await click(q('[data-canvas-toolbar] button'));
  await click(button('Page 1'));
  await ui.frameBounds(frame(first.id));
  await click(heading(first.id));
  await show('Move or copy to page');
  await ui.choose(field('Destination page'),'');
  await waitFor('!!'+field('Page name'));
  await click(field('Close'));
  await show('Move or copy to page');
  await waitFor(field('Destination page')+'.value==="'+moved.activePageId+'"');
  await cmd('Move to page');
  const combined = await saved(editor.read,p=>p.artboards.length===2 && p.comments.length===1);
  assert.equal(combined.comments[0].id,'test-pin');
  assert.equal(combined.comments[0].artboardId,first.id);
  assert.equal(combined.pages[0].comments.length,0);
  await key('z','KeyZ',2);
  await saved(editor.read,p=>p.pages.length===2 && p.artboards.length===3 && p.comments.length===1);
  console.log('PASS move, copy, new or existing pages, linked targets, notes, comments and undo');

  await click(title('Prototypes'));
  await click(button('Prototype routes','.canvas-screen-overlay'));
  await waitFor(q(dial)+'.innerText.includes("Demo / Peer")');
  const summary = await evaluate(q(dial)+'.innerText');
  assert.match(summary,/Missing target · gone/);
  assert.match(summary,/Hidden target · Hidden/);
  await ui.choose(field('Presentation start'),peer.id);
  await cmd('Set as start');
  await saved(editor.read,p=>p.pages[1].artboards[0].prototypeStart);
  await open(first.id);
  await show('Prototype routes');
  await waitFor(field('Presentation start')+'.value==="'+peer.id+'"');
  await ui.choose(field('Presentation start'),first.id);
  await cmd('Start presentation');
  const single = q('iframe[title="Artboard"]');
  await waitFor('!'+q('.canvas-viewport')+' && '+single+'.srcdoc.includes("Pear pear")');
  await ui.frameBounds(single);
  await press(await point(single,.5,.7));
  await waitFor('!!'+title('Back one step')+' && '+single+'.srcdoc.includes("<h1>Peer</h1>")');
  await click(title('Back one step'));
  await waitFor(single+'.srcdoc.includes("Pear pear")');
  await key('Escape');
  await waitFor('!!'+frame(first.id));
  assert.deepEqual(await evaluate('window.errors'),[]);
  console.log('PASS prototype routes, persisted starting board, hidden and broken targets, cross-page jump and return');
}

async function testSectionsAndTable({ui,open}) {
  const { q, title, click, key, replace, frame, waitFor, evaluate, send, button, menu, point, drag } = ui;
  const project = await open();
  const [a,b] = await project.add('One','Two');
  await send('Page.navigate',{url:project.url});
  await waitFor('!!'+frame(a.id));
  await ui.frameBounds(frame(a.id));
  const dial='dialog[aria-label="Canvas tools"]';
  const cmd = name => click(button(name,dial));
  const field = name=>q(dial+' [aria-label="'+name+'"]');
  const shapes = async name => { await click(title('Shapes')); await click(button(name,'.canvas-screen-overlay')); };
  const fit = async () => { await click(q('button[aria-label^="Zoom,"]')); await menu('Fit artboards'); };
  await click(title('Double-click to rename artboard'));
  await shapes('Section');
  await replace(field('Section name'),'Products');
  await cmd('Create section');
  const grouped = await saved(project.read,p=>p.headings[0]?.sectionMembers?.length===1);
  await fit();
  await click(q('[data-canvas-object="'+b.id+'"] button[title="Double-click to rename artboard"]'));
  await shapes('Section');
  await ui.choose(field('Target section'),grouped.headings[0].id);
  await cmd('Add to section');
  const section = await saved(project.read,p=>p.headings[0]?.sectionMembers?.length===2);
  await fit();
  const header = q('[data-canvas-heading]');
  await drag(await point(header),42,20);
  const changed = await saved(project.read,p=>p.headings[0].x>section.headings[0].x+20);
  for (const i of [0,1]) assert.equal(changed.artboards[i].x-section.artboards[i].x,changed.headings[0].x-section.headings[0].x);
  await click(title('Collapse section'));
  await waitFor('!'+frame(a.id)+' && !'+frame(b.id));
  await saved(project.read,p=>p.headings[0].collapsed);
  await send('Page.navigate',{url:project.url});
  await waitFor('!!'+title('Expand section'));
  await ui.frameBounds(header);
  await click(title('Expand section'));
  await waitFor('!!'+frame(a.id)+' && !!'+frame(b.id));
  console.log('PASS sections collect selected boards, drag as a unit and retain collapsed state on reload');
  await shapes('Table');
  await replace(field('Table data'),'Item\tCost\nPear\t12\nBerry\t15');
  for (const label of ['Add row','Remove row','Add column','Remove column']) await cmd(label);
  await waitFor(q(dial+' table')+'.rows.length===3 && '+q(dial+' table')+'.rows[0].cells.length===2');
  await cmd('Copy CSV');
  await waitFor('window["text/plain"]?.includes("Pear,12")');
  await cmd('Create table');
  const created = await saved(project.read,p=>p.artboards.length===3);
  const table = created.artboards.at(-1);
  assert.match(table.html,/<td>Pear<\/td>/);
  await waitFor('!!'+q('[data-canvas-object="'+table.id+'"] [data-resize-handle]'));
  await shapes('Table');
  await replace(field('Table data'),'Name,Cost\n"Tea, green",7');
  await cmd('Update table');
  await saved(project.read,p=>p.artboards.length===3 && p.artboards.at(-1).html.includes('Tea, green'));
  assert.deepEqual(await evaluate('window.errors'),[]);
  console.log('PASS table TSV and CSV input, row and column editing, CSV copy and editable HTML artboard');
}

async function testCreation({ui,data}) {
  const { q, click, button, waitFor, evaluate,send }=ui;
  const library = q('header button');
  const id = () => evaluate('new URL(location.href).searchParams.get("project")');
  const original = await id();
  await click(library);
  await click(button('New blank canvas'));
  await waitFor('new URL(location.href).searchParams.get("project")!=="'+original+'"');
  const blank=await id();
  assert.equal((await data('app_get_board',{projectId:blank})).project.artboards.length,0);
  const temp = await mkdtemp(join(tmpdir(),'design-source-'));
  try {
    const path=join(temp,'sample.html');
    await writeFile(path,'<h1>New import</h1><img src="private.png"><script>bad()</script>');
    await click(library);
    await send('Page.setInterceptFileChooserDialog',{enabled:true});
    await click(button('Import HTML or SVG'));
    const {root}=await send('DOM.getDocument');
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'header input[type=file][accept*=".svg"]'});
    await send('DOM.setFileInputFiles',{nodeId,files:[path]});
    await send('Page.setInterceptFileChooserDialog',{enabled:false});
    await waitFor('new URL(location.href).searchParams.get("project")!=="'+blank+'"');
    const imported=await id();
    const project = await saved(async()=>(await data('app_get_board',{projectId:imported})).project,p=>p.artboards.length===1);
    assert.match(project.artboards[0].html,/New import/);
    assert.doesNotMatch(project.artboards[0].html,/bad\(\)|private\.png/);
  } finally { await rm(temp,{recursive:true,force:true}); }
  assert.deepEqual(await evaluate('window.errors'),[]);
  console.log('PASS zero-board creation, local static import with scripts and resource addresses removed');
}
