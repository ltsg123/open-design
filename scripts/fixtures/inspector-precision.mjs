import assert from 'node:assert/strict';
import { saved } from './canvas-driver.mjs';

async function start({ ui, open, data }) {
  const project = await open();
  const { q, all, send, frame, click, title, evaluate, waitFor, button, key, replace } = ui;
  const html = (size, tall = false) => `<!doctype html><html><head><style>
    :root{--tone:#224466} body{margin:0} .sample{font-size:${size}px; color:var(--tone); padding:4px; background-color:#FCFCFA; border-top-left-radius:2px}
    #parent{letter-spacing:2px} #second{border-top-left-radius:10px} #stage{display:flex;flex-direction:column}
    #card{height:160px} #first,#second{height:40px}
  </style></head><body>
    ${tall ? '<div style="height:3150px" class="sample">Long page</div><img style="display:block" src="data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2250%22%20height=%2270%22/%3E"><div style="position:fixed;top:6000px;height:150px">Fixed</div>'
      : `<main id="stage"><article id="card" data-component="Button"><section><div><div><div><div id="parent"><div class="sample" id="first" style="padding-left:11px;background-color:red">Alpha</div>
        <div class="sample" id="second">Beta</div></div></div></div></div></section></article>
        <svg width="50" height="50"><rect width="25" height="25"/></svg></main>`}
  </body></html>`;
  const { created } = await data('create_artboards', { projectId: project.projectId, artboards: [
    { title: 'Primary', width: 400, height: 480, html: html(16) },
    { title: 'Secondary', width: 400, height: 480, html: html(22, true) },
    { title: 'Untouched', width: 400, height: 480, html: html(18) },
  ] });
  const [a, b] = created;
  const art = frame(a.id);
  await send('Page.navigate', { url: project.url });
  await ui.frameBounds(art);
  await evaluate(`window.addEventListener('message', ({data}) => {
    if (data.type === 'select' || data.type === 'edited') window.info = data.info;
  })`);
  const field = name => q('aside [aria-label="' + name + '"]');
  const summary = label => all('aside summary') + '.find(s => s.textContent.trim().startsWith(' + JSON.stringify(label) + '))';
  const layer = i => all('aside button[title="Expand layers"]') + '[' + i + '].parentElement.parentElement';
  const press = name => click(button(name, 'aside'));
  const enter = async (expr, value) => { await replace(expr, String(value)); await key('Enter'); };
  const choose = async (expr, includes) => {
    await waitFor(`!!${expr}`);
    const index = await evaluate(`Array.from(${expr}.options).findIndex(o => o.textContent.includes(${JSON.stringify(includes)}))`);
    assert.ok(index >= 0, 'Missing choice ' + includes + ' in ' + await evaluate(`${expr}.innerText`));
    await ui.frameBounds(expr);
    await evaluate(`(() => {
      const select = ${expr};
      select.focus();
      select.selectedIndex = ${index};
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(`${expr}.selectedIndex === ${index}`);
  };
  await click(title('Properties / Code'));
  await ui.frameBounds(art);
  const select = async () => {
    await ui.press(await ui.point(art, .16, .045));
    await waitFor("window.info?.selector === '#first'");
  };
  return { project, a, b, field, summary, layer, press, enter, choose, select };
}

export async function testInspectorPrecision(context) {
  const { ui } = context;
  const { q, click, key, replace, evaluate, waitFor, title, point, board } = ui;
  const { project, a, b, field, summary, layer, press, enter, select, choose } = await start(context);
  await select();
  const first = q('aside [data-layer-focus][title="#first"]');
  const second = q('aside [data-layer-focus][title="#second"]');
  await waitFor(`${first}?.ariaSelected === 'true' && ${q('aside [role=tree]')}.scrollTop > 0`);
  await waitFor("document.querySelector('aside').innerText.includes('SVG is one layer')");
  await replace(field('Search layers'), 'beta');
  await waitFor(`!${first} && !!${second}`);
  await key('Escape');
  await replace(field('Search layers'), '');
  await click(field('Layer tree height'));
  await waitFor(`parseInt(${field('Layer tree height')}.value) > 168`);
  await click(summary('Spacing and fill overrides'));
  await click(title('Clear override for Padding · Left'));
  await waitFor("window.info?.details['padding-left']==='4px' && window.info.details['background-color']==='rgb(255, 0, 0)'");
  await click(title('Clear override for Fill'));
  await waitFor("window.info?.details['background-color']==='rgb(252, 252, 250)'");
  await click(summary('Corners, edges and overflow'));
  await enter(field('Top left'), 18);
  await enter(field('Left · Border width'), 5);
  await ui.choose(field('Left · Border style'), 'solid');
  await enter(field('Left · Border color'), '#112233');
  await ui.choose(field('Vertical overflow'), 'hidden');
  await enter(field('Aspect ratio'), '2 / 1');
  await waitFor("window.info.details['border-top-left-radius']==='18px' && window.info.details['border-left-width']==='5px' && window.info.details['border-left-color']==='rgb(17, 34, 51)' && window.info.details['overflow-y']==='hidden' && window.info.details['aspect-ratio']==='2 / 1'");
  await click(title('Clear override for Aspect ratio'));
  await waitFor("window.info.details['aspect-ratio']==='auto'");
  await click(first);
  await ui.press(await point(second), 'left', 8);
  await waitFor("window.info?.selectors.length===2");
  await click(summary('Corners, edges and overflow'));
  assert.equal(await evaluate(`${field('Top left')}.placeholder`), 'Mixed');
  await enter(field('Bottom left'), 7);
  await saved(project.read, p => p.artboards[0].html.match(/border-bottom-left-radius: 7px/g)?.length === 2 && p.artboards[0].html.includes('border-top-left-radius: 18px'));
  await click(q('aside [data-layer-focus][title="#card"]'));
  await waitFor(`${title('Align left')}.disabled && document.querySelector('aside').innerText.includes('parent flex layout')`);
  await click(title('Select parent container'));
  await waitFor("window.info.selector==='#stage'");
  console.log('PASS deep tree selection, search and height, parent layout, isolated reset and mixed corners, border, overflow and ratio');

  await click(layer(1));
  const before = await project.read();
  await press('Fit height to content');
  await waitFor("document.querySelector('aside').innerText.includes('× 3228 px')");
  assert.equal((await project.read()).artboards[1].height, 480);
  await press('Cancel');
  await press('Fit height to content');
  await press('Apply height');
  await saved(project.read, p => p.artboards[1].height === 3228);
  await press('Fit height to content');
  await waitFor("document.querySelector('aside').innerText.includes('× 3228 px')");
  await key('z', 'KeyZ', 2);
  await saved(project.read, p => p.artboards[1].height === 480);
  await click(summary('Layout grid'));
  await click(q('aside details[open] input[type=checkbox]'));
  await ui.choose(field('Grid type'), 'rows');
  await waitFor(`!!${board(b.id)}.querySelector('[data-layout-grid=rows]')`);
  await choose(field('Grid type'), 'Grid');
  await waitFor(`!!${board(b.id)}.querySelector('[data-layout-grid=grid]')`);
  await replace(q('aside details[open] input[type=number]'), '6');
  await ui.choose(field('Copy grid to'), a.id);
  await press('Copy grid');
  const savedGrid = await saved(project.read, p => p.artboards[0].layoutGrid?.count === 6);
  assert.deepEqual(savedGrid.artboards[0].layoutGrid, savedGrid.artboards[1].layoutGrid);
  assert.deepEqual(savedGrid.artboards.map(ab => ab.html), before.artboards.map(ab => ab.html));
  assert.equal(savedGrid.artboards[2].layoutGrid, undefined);
  await ui.send('Page.navigate', { url: project.url });
  await waitFor(`!!${board(a.id)}?.querySelector('[data-layout-grid=grid]')`);
  console.log('PASS fixed and auto height with decoded image and fixed footer, cancel and undo, grid copy, persistence and untouched HTML');
}

export async function testStyleControls(context) {
  const { ui } = context;
  const { click, title, evaluate, waitFor, replace, q, key } = ui;
  const { project, field, summary, press, select, choose, layer, enter } = await start(context);
  await select();
  await press('Code');
  await click(summary('Style sources'));
  const css = field('CSS declaration');
  await choose(css, '.sample · color');
  await waitFor("document.querySelector('aside').innerText.includes('--tone → #224466')");
  await replace(field('CSS value'), '#A02438');
  await press('Only this layer');
  await saved(project.read, p => p.artboards[0].html.includes('color: rgb(160, 36, 56)'));
  await choose(css, '.sample · font-size');
  await replace(field('CSS value'), '19px');
  const expected = 'Change shared rule · 2 matches';
  await waitFor(`!!(${ui.button(expected, 'aside')})`);
  assert.ok(!(await project.read()).artboards[0].html.includes('font-size:19px'));
  await press(expected);
  await saved(project.read, p => p.artboards[0].html.includes('font-size:19px'));
  await waitFor("window.info.styles.fontSize==='19px'");
  await choose(css, 'Ancestor · #parent');
  await press('Select parent container');
  await waitFor("window.info.selector==='#parent'");
  console.log('PASS CSS variables, layer-only changes, ancestor selection, direct match preview and shared source edit');

  await press('Tweaks');
  await click(summary('Create a tweak from a style'));
  await choose(field('Style to control'), '.sample · font-size');
  await replace(field('Control name'), 'Reading size');
  await click(field('Link tweak to Secondary'));
  const before = await project.read();
  assert.ok(!before.artboards[0].tweakControls?.length);
  await press('Create control on 2 artboards');
  const created = await saved(project.read, p => p.artboards[1].tweakControls?.[0]?.default === 22);
  const token = created.artboards[0].tweakControls[0].key;
  assert.equal(created.artboards[0].tweakControls[0].default, 19);
  assert.equal(created.artboards[2].html, before.artboards[2].html);
  await enter(field('Reading size value'), '25');
  await saved(project.read, p => p.artboards.slice(0,2).every(a => a.tweaks[token] === 25 && a.html.includes('--' + token + ': 25px')));
  const reset = async () => {
    const control = field('Reset Reading size');
    await waitFor(`!!${control}`);
    // A modified value must be resettable without hovering the input first.
    assert.deepEqual(await evaluate(`(() => {
      const style = getComputedStyle(${control});
      return [style.opacity, style.pointerEvents];
    })()`), ['1', 'auto']);
    await click(control);
  };
  await reset();
  await saved(project.read, p => p.artboards[0].tweaks[token] === 19 && p.artboards[1].tweaks[token] === 25);
  await press('Properties');
  await click(layer(1));
  await press('Tweaks');
  await reset();
  await saved(project.read, p => p.artboards[1].tweaks[token] === 22);
  await press('Properties');
  await click(layer(0));
  await press('Tweaks');
  await click(summary('Create a tweak from a style'));
  await choose(field('Style to control'), '.sample · background-color');
  await replace(field('Control name'), 'Heading fill');
  await press('Create control on this artboard');
  await ui.color(title('Heading fill'), '#345678');
  await saved(project.read, p => p.artboards[0].html.includes('#345678') && !p.artboards[1].html.includes('#345678'));
  await choose(field('Style to control'), '.sample · padding');
  await replace(field('Control name'), 'Side inset');
  await press('Create control on this artboard');
  await enter(field('Side inset value'), '9');
  await saved(project.read, p => p.artboards[0].html.includes(': 9px;') && p.artboards[1].tweakControls.length === 1);
  assert.deepEqual(await evaluate('window.errors'), []);
  console.log('PASS preview and create linked controls on chosen boards only, independent restoration of each original value');
}

export async function testDesignSources(context) {
  const { ui, open } = context;
  const { project, field, summary, press, select } = await start(context);
  const { click, evaluate, waitFor, replace, q } = ui;
  const other = await open();
  await press('Tweaks');
  const expand = () => click(summary('Project design system'));
  await expand();
  const upload = async (index, files) => {
    await waitFor(`document.querySelectorAll('aside details[open] input[type=file]').length === 3`);
    await evaluate(`(() => {
      const input = document.querySelectorAll('aside details[open] input[type=file]')[${index}];
      const transfer = new DataTransfer();
      for (const [name, content] of ${JSON.stringify(files)}) transfer.items.add(new File([content], name));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(`document.querySelector('aside').innerText.includes(${JSON.stringify(files[0][0])}) && !document.querySelector('aside fieldset:disabled')`);
  };
  await upload(0, [['Button.tsx', 'private source'], ['Card.tsx', 'private card']]);
  await upload(1, [['brand.css', ':root { --accent: #BE3656; }']]);
  await upload(2, [['Mock.svg', '<svg/>']]);
  await replace(field('System version'), 'v1');
  await replace(field('Design rules'), 'Use brand accent');
  assert.equal((await project.read()).designSources, undefined);
  await press('Apply to this project');
  const initial = await saved(project.read, p => p.designSources?.files.length === 4);
  assert.ok(!JSON.stringify(initial.designSources).includes('private source'));
  assert.deepEqual(initial.designSources.files.find(f => f.kind === 'style').tokens, ['--accent: #BE3656']);
  await expand();
  await click(field('Forget Mock.svg'));
  await press('Discard changes');
  await waitFor(`!!${field('Forget Mock.svg')}`);
  await upload(0, [['Card.tsx', 'updated card']]);
  await replace(field('System version'), 'v2');
  await waitFor("document.querySelector('aside').innerText.includes('Missing component · Button') && document.querySelector('aside').innerText.includes('Changed · Card.tsx')");
  assert.equal((await project.read()).designSources.version, 'v1');
  await press('Apply to this project');
  await saved(project.read, p => p.designSources?.version === 'v2' && p.designSources.files.some(f => f.name === 'Button.tsx' && f.missing));
  assert.equal((await other.read()).designSources, undefined);
  await press('Properties');
  await select();
  await click(q('aside button[title="Fill"]'));
  await waitFor(`!!${q('[role=dialog] button[aria-label="#BE3656"]')}`);
  assert.deepEqual(await evaluate('window.errors'), []);
  console.log('PASS local source fingerprints, project color swatches, previewed resync, missing component, discard and project isolation');
}
