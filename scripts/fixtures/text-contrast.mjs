import assert from 'node:assert/strict';

export async function testTextContrast({ open, data, ui }) {
  const { q, frame, send, press, point, click, key, button, waitFor, evaluate, replace } = ui;
  const project = await open();
  const { created: [board] } = await data('create_artboards', { projectId: project.projectId, artboards: [{
    title: 'Contrast', width: 620, height: 480, kind: 'fixed',
    html: `<!doctype html><style>
      body{margin:0;background:black}main{background:#ffffff80}p{margin:0;background:white;color:#777;font:16px/60px Arial}
      i{position:absolute;top:300px;left:0;width:200px;height:60px;background:#abc;pointer-events:none}
      .badge::after{content:"";position:absolute;inset:0;background:#def8}
    </style><main>
      <p style="background:#ffffff80;color:black">Layered background</p>
      <p>Normal text</p><p style="font-size:24px;line-height:30px">Large<br>text</p>
      <p style="background:linear-gradient(red,blue)">Gradient</p>
      <p style="background-image:url(data:image/svg+xml,%3Csvg/%3E)">Image</p>
      <p>Overlap</p><i></i><p class="badge" style="position:relative">Pseudo-element</p>
      <p style="opacity:.5">Faded</p>
    </main>`,
  }] });
  await send('Page.navigate', { url: project.url });
  const art = frame(board.id);
  await ui.frameBounds(art);
  const bar = name => q(`[role=toolbar] button[title="${name}"]`);
  const status = q('[role=dialog] [role=status]');
  const check = expected => waitFor(`${status}?.textContent === ${JSON.stringify(expected)}`);
  const select = async row => {
    await press(await point(art, .1, (row + .5) / 8));
    await ui.frameBounds(bar('Text color'));
    await click(bar('Text color'));
  };
  await select(0);
  await check('Contrast 11.51:1 · Sufficient');
  await click(button('Custom', '[role=dialog]'));
  await replace(q('input[aria-label="Alpha percent"]'), '50');
  await check('Contrast 3.47:1 · Insufficient');
  await key('Escape');
  await select(1);
  await check('Contrast 4.47:1 · Insufficient');
  await key('Escape');
  await select(2);
  await check('Contrast 4.47:1 · Sufficient');
  await key('Escape');
  for (const row of [3, 4, 5, 6, 7]) {
    await select(row);
    await check('Check contrast manually');
    await key('Escape');
  }
  await select(1);
  await key('Escape');
  await click(bar('Properties'));
  await click(q('aside button[title="Text color"]'));
  await check('Contrast 4.47:1 · Insufficient');
  await click(button('Custom', '[role=dialog]'));
  await replace(q('input[aria-label="Hex color"]'), '#000000');
  await key('Enter');
  await check('Contrast 21.00:1 · Sufficient');
  await key('Escape');
  await click(q('aside button[title="Fill"]'));
  assert.ok(!(await evaluate(`!!${status}`)), 'Fill controls must not grade text contrast');
  await key('Escape');
  assert.deepEqual(await evaluate('window.errors'), []);
  console.log('PASS text contrast in both pickers, alpha layers, multiline large type, complex backgrounds and fill exclusion');
}
