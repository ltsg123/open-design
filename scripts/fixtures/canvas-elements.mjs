import assert from 'node:assert/strict';
import { saved } from './canvas-driver.mjs';

export async function testElements({ open, data, ui, size }) {
  const { q, all, frame, press, click, title, button, menu, key, replace, waitFor, evaluate, send, drag, point } = ui;
  const project = await open();
  const { created: [ab] } = await data('create_artboards', { projectId: project.projectId, artboards: [{
    title:'Styles', width:620, height:480, kind:'fixed',
    html: `<!doctype html><html><head><style>body{margin:0}main{background:#ddd;display:flex;flex-direction:column;height:480px}
      h1{margin:90px 80px 4px;font:32px Arial;color:#594;}p{font:18px Georgia;color:#415799}</style></head>
      <body><main id="card"><h1 id="heading">Heading</h1><p>Second</p>
        <img id="photo" style="position:absolute;left:200px;top:240px;width:100px;height:80px"
          src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==">
      </main></body></html>`,
    tweaks:[{key:'accent',label:'Accent',editor:'color',default:'#142536',options:['#142536','#ABCDEF']},
      {key:'wide', label:'Wide',editor:'boolean',default:false}, {key:'name',label:'Name',editor:'text',default:'First'},
      {key:'space',label:'Space',editor:'int',min:0,max:20,step:1,default:2}],
  }] });
  await send('Page.navigate', { url:project.url });
  await waitFor(`!!${frame(ab.id)}`);
  await ui.frameBounds(frame(ab.id));
  await evaluate(`window.EyeDropper = class { async open(){return {sRGBHex:'#339955'}} };
    window.addEventListener('message', ({data}) => {
      if (data.type === 'select' || data.type === 'edited') window.info = data.info;
    })`);
  const bar = name => q(`[role=toolbar] button[title="${name}"]`);
  const actions = '[role=toolbar][aria-label="Selection actions"]';
  const titles = () => evaluate(`${all(actions + ' button')}.map(b=>b.title || b.ariaLabel.split(':')[0])`);
  const checkNarrow = async width => {
    await size(width,760);
    await ui.frameBounds(q(actions));
    const covered = await evaluate(`${all(actions + ' button, aside button[title="Collapse inspector"]')}.filter(b => {
      const r = b.getBoundingClientRect();
      return (b.closest('[role=toolbar]') && r.right > document.querySelector('aside').getBoundingClientRect().left)
        || !b.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
    }).map(b => b.title || b.ariaLabel)`);
    assert.deepEqual(covered, [], 'Unreachable selection or return controls at ' + width + 'px');
  };
  const style = (name,value) => waitFor(`window.info?.styles.${name} === ${JSON.stringify(value)}`);
  const escape = () => key('Escape');
  const enter = async (expr, value) => { await replace(expr,value); await key('Enter'); };
  const { field, compact, color, choose } = ui;
  const checkColor = (prop, value) => waitFor(`window.info?.styles.${prop}.toUpperCase()==='${value}'`);
  const comment = async () => {
    await click(bar('Add comment'));
    await click(q('button[aria-label="Cancel comment"]'));
    await waitFor(`!${q('textarea[placeholder="Add a comment…"]')}`);
  };
  const lock = async () => {
    await click(bar('Lock'));
    await waitFor('window.info.locked');
    await click(bar('Unlock'));
    await waitFor('!window.info.locked');
  };
  await click(title('Tweaks · Styles'));
  await click(q('[role=switch][aria-label=Wide]'));
  await replace(q('input[aria-label=Name]'),'New');
  await replace(q('input[aria-label="Space value"]'),'16');
  await saved(project.read,p=>p.artboards[0].tweaks.space===16);
  await click(q('input[aria-label=Space]'));
  await saved(project.read,p=>p.artboards[0].tweaks.space===10);
  await click(title('Accent'));
  await click(q('[role=dialog] button[aria-pressed=false]'));
  await saved(project.read,p=>p.artboards[0].tweaks.accent.toUpperCase()==='#ABCDEF');
  await click(button('Custom'));
  await click(q('[aria-label="Saturation and brightness"]'));
  await waitFor(`Math.abs(${q('[aria-label="Saturation and brightness"]')}.ariaValueNow - 50)<=1`);
  await click(q('input[aria-label=Hue]'));
  await waitFor(`Math.abs(${q('input[aria-label=Hue]')}.value-180)<3`);
  await click(q('input[aria-label=Alpha]'));
  await saved(project.read,p=>/^#[0-9a-f]{6}80$/i.test(p.artboards[0].tweaks.accent));
  await replace(q('input[aria-label="Alpha percent"]'),'100');
  await click(title('Pick color from screen'));
  await click(q('button[aria-label=Close]'));
  await saved(project.read,p=>p.artboards[0].tweaks.wide && p.artboards[0].tweaks.name==='New' && p.artboards[0].html.includes('#339955'));
  await click(title('Collapse inspector'));
  console.log('PASS live Tweaks: boolean, text, theme swatch, custom color and simulated eyedropper');

  await press(await point(frame(ab.id),.4,.6));
  await waitFor("window.info?.selector === '#photo'");
  const fullBox = ['Fill color','Border width and color','Corner radius','Padding','Lock','Add comment','Properties'];
  assert.deepEqual(await titles(), fullBox);
  await click(bar('Properties'));
  await waitFor(`!!${q('aside')}`);
  assert.deepEqual(await titles(), ['Lock','Add comment']);
  await checkNarrow(390);
  await lock();
  await comment();
  await click(title('Collapse inspector'));
  await size();
  await ui.frameBounds(frame(ab.id));
  assert.deepEqual(await titles(), fullBox);

  await click(title('Focus on one artboard'));
  await click(title('Properties / Code'));
  const single = q('iframe[title=Artboard]');
  await ui.frameBounds(single);
  await press(await point(single,.4,.6));
  await waitFor(`!!${bar('Add comment')}`);
  assert.deepEqual(await titles(), ['Lock','Add comment']);
  await click(title('Collapse inspector'));
  await waitFor(`!!${bar('Fill color')}`);
  assert.deepEqual(await titles(), fullBox);
  await click(title('View all artboards'));
  await ui.frameBounds(frame(ab.id));

  const heading = () => point(frame(ab.id), .38, .22);
  await press(await heading());
  await waitFor("window.info?.selector === '#heading'");
  await color(bar('Text color'),'#112233');
  await checkColor('color','#112233');
  await click(q('button[aria-label^="Text style:"]'));
  await replace(q('input[aria-label="Search styles"]'),'Georgia');
  await click(q('[role=dialog] button[aria-pressed=false]'));
  await click(button('Custom'));
  await click(q('button[aria-label^="Font:"]'));
  await replace(q('input[aria-label="Search fonts"]'),'mono');
  await click(button('monospace','[aria-label=Font]'));
  await waitFor("window.info.styles.fontFamily.includes('monospace')");
  await click(q('button[aria-label^="Weight:"]'));
  await click(button('Medium'));
  await style('fontWeight','500');
  for (const [label,value,prop,expected] of [
    ['Font size','24','fontSize','24px'], ['Line height','1.5','lineHeight','36px'], ['Letter spacing','2','letterSpacing','2px'],
  ]) {
    await enter(q('input[aria-label="'+label+'"]'), value);
    await style(prop,expected);
  }
  await escape();
  await click(bar('Bold'));
  await style('fontWeight','700');
  await click(bar('Italic'));
  await style('fontStyle','italic');
  await click(bar('Underline'));
  await waitFor("window.info.styles.textDecoration.includes('underline')");
  await click(bar('Link target'));
  await choose(q('.canvas-screen-overlay select'),ab.id);
  await waitFor(`window.info.linkTarget === '${ab.id}'`);
  await click(bar('Link target'));
  await replace(q('input[placeholder="https://..."]'),'https://example.invalid/');
  await click(button('Apply'));
  await waitFor("window.info.href === 'https://example.invalid/'");
  await click(bar('List style'));
  for (const [label,kind] of [['Bulleted list','disc'],['Numbered list','decimal'],['None','none']]) {
    await click(title(label));
    await style('listStyleType',kind);
  }
  await escape();
  await click(bar('Text alignment'));
  for (const value of ['Center','Right','Justify','Left']) {
    await click(title(value));
    await style('textAlign',value.toLowerCase());
  }
  await escape();
  await lock();
  await comment();
  await click(bar('Properties'));
  await waitFor(`!!${q('aside textarea')}`);
  assert.deepEqual(await titles(), ['Text style','Italic','Underline','List style','Text alignment','Lock','Add comment']);
  await checkNarrow(320);
  await click(button('Tweaks','aside'));
  await waitFor(`!!${bar('Text color')}`);
  await checkNarrow(520);
  await click(bar('Properties'));
  await size();
  await ui.frameBounds(q('aside'));
  await replace(q('aside textarea'),'Inspector edit');
  await waitFor("window.info.text==='Inspector edit'");
  await replace(compact('Size'),'28');
  await style('fontSize','28px');
  await choose(compact('Weight','select'),'600');
  await style('fontWeight','600');
  await color(q('aside button[title="Text color"]'),'#775511');
  await checkColor('color','#775511');
  await enter(field('Destination'),'https://example.invalid/page');
  await waitFor("window.info.href==='https://example.invalid/page'");
  await choose(field('Artboard','select'),'');
  await waitFor("!window.info.linkTarget");
  for (const [name, prop, size] of [['Width','width','314px'], ['Height','height','58px']]) {
    await choose(field(name,'select'),'fill');
    await style(prop,'100%');
    await enter(field(name), size);
    await style(prop,size);
  }
  await enter(field('Min height'),'40');
  await style('minHeight','40px');
  await choose(field('Position','select'),'relative');
  await style('position','relative');
  await replace(field('Grow'),'2');
  await style('flexGrow','2');
  await click(button('Code','aside'));
  await waitFor(`!!${bar('Link target')} && !!${bar('Bold')} && !!${bar('Text color')}`);
  await click(button('<h1>','aside'));
  await replace(q('aside textarea'),'<h1 id="heading">New heading</h1>');
  await click(button('Apply code changes (⌘S)'));
  await saved(project.read,p=>p.artboards[0].html.includes('New heading'));
  await click(button('Full page','aside'));
  await waitFor(`${q('aside textarea')}.value.includes('<main')`);
  await click(button('Properties','aside'));
  await click(button('Parent'));
  await waitFor("window.info?.selector === '#card'");
  assert.deepEqual(await titles(), ['Lock','Add comment']);
  await lock();
  await comment();
  await click(title('Collapse inspector'));
  await waitFor(`!!${bar('Fill color')}`);
  assert.deepEqual(await titles(), fullBox);
  console.log('PASS selection actions for text, containers and images in both views across Properties, Code, Tweaks and narrow panels');
  console.log('PASS element text styles, font/weight, emphasis, hyperlinks, lists, alignment, lock, code scope, apply and parent');

  await color(bar('Fill color'),'#113366');
  await checkColor('backgroundColor','#113366');
  await click(bar('Border width and color'));
  await replace(q('.canvas-screen-overlay input[type=number]'),'3');
  await style('borderWidth','3px');
  await color(title('Border color'),'#335577');
  await checkColor('borderColor','#335577');
  for (const [name,prop,value] of [['Corner radius','borderRadius','24px'],['Padding','paddingTop','32px']]) {
    await click(bar(name));
    await click(q('.canvas-screen-overlay input[type=range]'));
    await style(prop,value);
  }
  await escape();
  await lock();
  await comment();
  await click(bar('Properties'));
  await click(button('row','aside'));
  await style('flexDirection','row');
  await click(button('column','aside'));
  await style('flexDirection','column');
  await choose(field('Layout','select'),'grid');
  await style('display','grid');
  for (const [label,value,prop] of [
    ['Columns','2fr 1fr','gridTemplateColumns'], ['Rows','1fr 1fr','gridTemplateRows'], ['Gap','8px','gap'],
  ]) {
    await enter(field(label),value);
    await style(prop,value);
  }
  await replace(field('Padding'),'18');
  await style('paddingLeft','18px');
  await click(title('Set padding for each side'));
  for (const [i,side] of ['Top','Right','Bottom','Left'].entries()) {
    await replace(compact(side[0]), String(i+10));
    await style('padding' + side, (i+10)+'px');
  }
  await color(q('aside button[title=Fill]'),'#335577');
  await checkColor('backgroundColor','#335577');
  await click(title('Clear fill'));
  await style('backgroundColor','#00000000');
  await click(field('Opacity'));
  await waitFor('Math.abs(Number(window.info.styles.opacity)-.5) < .02');
  await replace(field('Radius'),'14');
  await style('borderRadius','14px');
  await click(q('aside button[title="Dashed"]'));
  await style('borderStyle','dashed');
  await replace(q('aside input[aria-label="Border width"]'),'4');
  await style('borderWidth','4px');
  await color(q('aside button[title=Stroke]'),'#222255');
  await checkColor('borderColor','#222255');
  await click(q('button[aria-label="Toggle effects"]'));
  await waitFor(`${q('button[aria-label="Toggle effects"]')}.ariaExpanded==='true'`);
  await choose(field('Shadow','select'),'soft');
  await waitFor("window.info.styles.boxShadow.includes('16px')");
  await click(button('Advanced','aside'));
  await enter(field('Class'),'demo-card');
  await waitFor("window.info.className==='demo-card'");
  await replace(q('input[placeholder=cssProp]'),'opacity');
  await replace(q('input[placeholder=value]'),'0.75');
  await click(title('Apply style'));
  await saved(project.read,p=>p.artboards[0].html.includes('opacity: 0.75'));
  await click(title('Collapse inspector'));
  console.log('PASS container toolbar and inspector: border, radius, padding, lock, layout, fill, effects and applied CSS');

  // A non-overlay scrollbar can occupy part of the 620px artboard on Linux.
  // Compare against the original element, independent of the viewport and zoom.
  const originalWidth = await evaluate('window.info.rect.width');
  assert.ok(originalWidth > 580 && originalWidth <= 620, 'Selected the full-width card: ' + originalWidth);
  const scaled = ratio => waitFor(`Math.abs(window.info.rect.width - ${originalWidth * ratio}) < 2`);
  for (const keep of [false,true]) {
    await press(await point(frame(ab.id), .04,.8),'right');
    await menu('Scale…');
    const handle = q('button[aria-label="Scale from right"]');
    await ui.frameBounds(handle);
    const start = await point(handle);
    const screenWidth = await evaluate(`${handle}.parentElement.getBoundingClientRect().width`);
    assert.equal(await evaluate(`document.elementFromPoint(${start.x},${start.y})?.closest('button') === ${handle}`), true);
    await drag(start, -screenWidth / 10, 0);
    try {
      await waitFor(`${q('#element-scale')}.value==='90%'`);
    } catch (err) {
      throw Error(`Scale ${keep ? 'apply' : 'cancel'} started at ${screenWidth}px, got ${await evaluate(`${q('#element-scale')}?.value`)}. ${err.message}`);
    }
    await scaled(.9);
    if (!keep) {
      await replace(q('#element-scale'),'80%');
      await scaled(.8);
    }
    await ui.frameBounds(q('#element-scale'));
    await click(title(keep ? 'Done (' : 'Cancel ('));
    await waitFor(`!${q('#element-scale')}`);
    await scaled(keep ? .9 : 1);
  }
  assert.deepEqual(await evaluate('window.errors'), []);
  console.log('PASS element scale handle drag, cancel and apply');
}
