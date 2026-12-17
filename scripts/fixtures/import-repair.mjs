import assert from 'node:assert/strict';
import { saved } from './canvas-driver.mjs';

export async function testImportRepair({ ui, open, size }) {
  const { send, waitFor, evaluate, click, press, menu, title, q, key } = ui;
  const project = await open();
  await size(1200, 800);
  await send('Page.navigate', { url: project.url });
  await waitFor("!!document.querySelector('.canvas-viewport')");
  const src = '<style>@media (max-width: 480px){p{color:blue}}</style><p>New arrivals</p>' +
    '<img width="90" height="66" alt="Cover" src="./private/cover.jpg">';
  const payload = { appifact:1, kind:'design-artboards', data:{ artboards:[{title:'Catalog',src,w:340,h:220}] } };
  const html = '<span data-appifact-object="'+Buffer.from(JSON.stringify(payload)).toString('base64')+'"></span>';
  await evaluate(`window.clip = [new ClipboardItem({'text/html':new Blob([${JSON.stringify(html)}],{type:'text/html'})})];true`);
  const paste = async (x, action) => {
    await press({ x, y:350 }, 'right');
    await menu(action);
  };
  await paste(300, 'Paste as locked reference');
  const reference = (await saved(project.read, p => p.artboards.length === 1)).artboards[0];
  assert.ok(reference.locked && reference.html.includes('@media') && !reference.html.includes('private/cover'));
  await paste(820, 'Paste');
  const editable = (await saved(project.read, p => p.artboards.length === 2)).artboards[1];
  assert.ok(!editable.locked && editable.html.includes('data-dc-missing-image'));
  await click(title('Properties / Code'));
  const input = q('aside input[type=file][aria-label="Choose image for Cover"]');
  await waitFor(`!!${input}`);
  const supply = async valid => evaluate(`(() => {
    const image = document.createElement('canvas').toDataURL().split(',')[1];
    const file = new File([Uint8Array.from(atob(${valid} ? image : 'eA=='), c => c.charCodeAt(0))], 'cover.png', {type:'image/png'});
    const dt = new DataTransfer();
    dt.items.add(file);
    const target = ${input};
    target.files = dt.files;
    target.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await supply(false);
  await waitFor("document.querySelector('aside [role=alert]')?.textContent.includes('Cannot read')");
  await supply(true);
  const result = await saved(project.read, p => p.artboards[1].html.includes('src="data:image/png;base64,'));
  assert.equal(result.artboards[0].html, reference.html);
  assert.equal(result.artboards[1].originalHtml, editable.html);
  assert.ok(!result.artboards[1].html.includes('data-dc-missing-image'));
  await evaluate(`${q('.canvas-viewport')}.focus()`);
  await key('z','KeyZ',2);
  await saved(project.read, p => p.artboards[1].html === editable.html);
  await key('z','KeyZ',10);
  await saved(project.read, p => p.artboards[1].html === result.artboards[1].html);
  await evaluate('window.beforeReload=true');
  await send('Page.reload');
  await waitFor(`!window.beforeReload && !!${ui.frame(editable.id)}`);
  assert.ok(await evaluate(`${ui.frame(editable.id)}.srcdoc.includes('data:image/png;base64,')`));
  console.log('PASS locked reference, editable paste, missing image repair, source isolation, undo, redo and reload');
}
