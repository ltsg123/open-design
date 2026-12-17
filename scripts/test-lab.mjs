// Run the entire local feedback loop with a disposable server, profile and data.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { chromeExecutable, openChromePage } from './fixtures/chrome-page.mjs';
import { canvasDriver, saved } from './fixtures/canvas-driver.mjs';

assert.ok(chromeExecutable,'Install Chrome/Chromium or set CHROME_PATH');
const root=await mkdtemp(join(tmpdir(),'canvas-lab-check-'));
const child=spawn(process.execPath,['lab/server.mjs'],{
  env:{...process.env,CANVAS_LAB_PORT:'0',CANVAS_LAB_DATA:root},stdio:['ignore','pipe','inherit'],
});
const exited=once(child,'exit');
let browser;
try {
  const ready=await Promise.race([once(child.stdout,'data'),exited]);
  const url=String(ready[0]).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(url,'Test server failed to start');
  assert.equal((await fetch(url+'/api/info',{method:'POST'})).status,403);
  const {version}=await (await fetch(url+'/health')).json();
  assert.equal(version,JSON.parse(await readFile('package.json','utf8')).version);
  browser=await openChromePage(chromeExecutable,join(root,'profile'));
  const ui=canvasDriver(browser);
  const {send,waitFor,evaluate,click,button,q,title,drag,press,type,frameBounds}=ui;
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url});
  const frame=q('main iframe');
  const doc=frame+'?.contentDocument';
  const inner=selector=>doc+'?.querySelector('+JSON.stringify(selector)+')';
  async function innerPoint(selector,x=.5,y=.5) {
    const pos=await ui.rect(frame);
    const local=await frameBounds(inner(selector));
    return {x:pos.x+local.x+local.width*x,y:pos.y+local.y+local.height*y};
  }
  const count=goal=>waitFor(`${doc}?.querySelectorAll('[data-canvas-object] iframe').length===${goal}`);
  const id=()=>evaluate('new URL(location.href).searchParams.get("project")');
  const record=async project=>JSON.parse(await readFile(join(root,'projects','boards',project,'board.json'),'utf8'));
  await count(2);
  const initial=await id();
  await click(button('从空画布重试'));
  await waitFor(`new URL(location.href).searchParams.get('project')!=='${initial}'`);
  await count(2);
  const project=await id();
  const left=async ()=>(await record(project)).pages[0].artboards[0].x;
  const start=await left();
  await drag(await innerPoint('button[title="Double-click to rename artboard"]'),37,16);
  await saved(left,x=>x>start+25);
  assert.equal((await record(initial)).pages[0].artboards[0].x,start);
  console.log('PASS lab: cold creation, first drag persisted and previous project retained');
  // Exercise the actual nested Lab frame and the travel poster from the first scene.
  // Never write to the maintainer's pasteboard or launch a second browser.
  const app=frame+'.contentWindow';
  await press(await innerPoint('button[aria-label="Project menu"]'));
  await press(await innerPoint('[data-review-panel="versions"]'));
  await waitFor(`!!${inner('dialog[open] [aria-label="Before"]')}`);
  await press(await innerPoint('dialog[open] button[aria-label="Close"]'));
  console.log('PASS lab: project history loads through the same local app-only tool');
  await evaluate(`(() => {
    const w=${app}, request=w.fetch;
    w.exports=0;
    w.fetch=(url,init)=>{
      if(url==='/__dc/tool' && ['app_export_artboard','app_copy_clipboard'].includes(JSON.parse(init.body).name)){
        w.exports++; throw Error('SVG should stay in the live frame');
      }
      return request(url,init);
    };
    Object.defineProperty(w.navigator,'clipboard',{value:{
      async write(items){
        if(w.textOnly) throw Error('Rich clipboard not supported');
        w.svg=await (await items[0].getType('text/plain')).text();
      },
      async writeText(value){ w.svg=value }
    }});
  })()`);
  await evaluate(`${inner('button[title="Share and export"]')}.click()`);
  await evaluate(`${inner('[data-share-tab=share]')}.click()`);
  const address=inner('[aria-label="Publishing endpoint"]');
  await waitFor(`${address}?.value==='' && ${doc}.body.innerText.includes('Local preview')`);
  assert.ok(!await evaluate(`!!${inner('[aria-label="Publishing token"]')}`));
  await evaluate(`${address}.focus()`);
  const example='https://preview.example.com/share';
  await send('Input.insertText',{text:example});
  await evaluate(`Array.from(${doc}.querySelectorAll('[role=dialog] button')).find(b=>b.textContent==='Save endpoint').click()`);
  assert.deepEqual(await readdir(join(root,'previews')),[]);
  await evaluate(`Array.from(${doc}.querySelectorAll('[role=dialog] button')).find(b=>b.textContent.includes('Create and copy local link')).click()`);
  const preview=await waitFor(`${inner('[aria-label="Local link"]')}?.value`);
  assert.equal(new URL(preview).origin,url);
  assert.match(new URL(preview).pathname,/^\/preview\/[a-f0-9]{32}$/);
  assert.match(await (await fetch(preview)).text(),/sandbox="allow-scripts"/);
  await evaluate(`${inner('button[aria-label="Close sharing"]')}.click()`);
  console.log('PASS lab: custom publication stays local and never asks for credentials');
  const copySvg=async (p,expected)=>{
    await evaluate(`${app}.svg=''`);
    await press(p,'right');
    const item=`Array.from(${doc}.querySelectorAll('[role=menuitem]')).find(b=>b.firstElementChild.textContent==='Copy as SVG')`;
    await waitFor(`!!(${item})`);
    await evaluate(`(${item}).scrollIntoView({block:'nearest'})`);
    const base=await ui.rect(frame), box=await ui.rect(item);
    await press({x:base.x+box.x+box.width/2,y:base.y+box.y+box.height/2});
    await waitFor(`${app}.svg || ${app}.exports || ${doc}.body.innerText.includes('Cannot convert')`);
    assert.equal(await evaluate(`${app}.exports`),0,'Copy as SVG should not start headless Chrome');
    assert.match(await evaluate(`${app}.svg`),expected);
    assert.equal(await evaluate(`new DOMParser().parseFromString(${app}.svg,'image/svg+xml').documentElement.localName`),'svg');
  };
  const poster='[data-canvas-object] iframe';
  await copySvg(await innerPoint(poster,.5,.52),/<path /);
  const heading=await innerPoint(poster,.42,.165);
  await drag(heading,17,8);
  await waitFor(`${app}.labContext().actions.includes('修改画板元素')`);
  await copySvg({x:heading.x+17,y:heading.y+8},/>Setouchi<\/text>/);
  await copySvg(await innerPoint('button[title="Double-click to rename artboard"]'),/width="420" height="536"/);
  const second = (await record(project)).pages[0].artboards[1].id;
  const ticket = `[data-canvas-object="${second}"] button[title="Double-click to rename artboard"]`;
  await evaluate(`${app}.textOnly=true`);
  await copySvg(await innerPoint(ticket),/spreadMethod="repeat"/);
  console.log('PASS lab: copy illustration, moved text, poster and striped ticket as SVG without an external browser');
  await click(button('中途加入'));
  await waitFor(`location.search.includes("scene=join")&&!!${inner('.canvas-viewport')}`);
  assert.equal(await id(),project);
  await count(2);
  const peer=await openChromePage(chromeExecutable,join(root,'peer'));
  try {
    const joinUrl=await evaluate(q('.sceneActions a')+'.href');
    await peer.send('Page.navigate',{url:joinUrl});
    await peer.waitFor(`${doc}?.querySelectorAll('[data-canvas-object] iframe').length===2`);
    assert.equal(await peer.evaluate('new URL(location.href).searchParams.get("project")'),project);
    await click(button('追加一张画板'));
    await count(3);
    await peer.waitFor(`${doc}?.querySelectorAll('[data-canvas-object] iframe').length===3`);
  } finally {await peer.close();}
  await click(title('390 像素窄屏'));
  await waitFor(`${frame}.clientWidth===390`);
  await evaluate(`${inner('button[title="Share and export"]')}.click()`);
  await evaluate(`${inner('[data-share-tab=share]')}.click()`);
  await waitFor(`${address}?.value==='${example}'`);
  const popover=inner('[role="dialog"][aria-label="Share and export"]');
  assert.ok(await evaluate(`${popover}.scrollWidth <= ${popover}.clientWidth`));
  await evaluate(`${inner('button[aria-label="Close sharing"]')}.click()`);
  await click(title('桌面宽度'));
  await waitFor(`${frame}.clientWidth>900`);
  await click(button('图形与组合'));
  await waitFor(`!!${inner('[data-canvas-object=box-0]')}`);
  await click(button('空白画布'));
  await waitFor(`location.search.includes('scene=blank') && !!${inner('.canvas-viewport')} && !${inner('[data-canvas-object]')}`);
  await click(button('组件编辑'));
  await count(1);
  const player=await id();
  await evaluate(`${inner('button[title="Share and export"]')}.click()`);
  await evaluate(`${inner('[data-share-tab=share]')}.click()`);
  await waitFor(`${address}?.value===''`);
  await evaluate(`${inner('button[aria-label="Close sharing"]')}.click()`);
  console.log('PASS lab: saved address survives rejoin in a narrow view and stays isolated by project');
  await click(q('.tasks label'));
  await press(await innerPoint('button[title="Send feedback"]'));
  await waitFor(`!!${q('dialog[open] #summary')}`);
  console.log('PASS lab: rejoin, peer insert, width switch, native layers, blank canvas and canvas feedback button');
  await click(q('#summary'));await type('测试问题abc');
  await click(q('#expect'));await type('预期结果');
  await click(q('.flag input'));
  const image=join(root,'test.png');
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  await writeFile(image,Buffer.from(screenshot.data,'base64'));
  const {root:page}=await send('DOM.getDocument',{depth:1});
  const {nodeId}=await send('DOM.querySelector',{nodeId:page.nodeId,selector:'input[type=file]'});
  await send('DOM.setFileInputFiles',{nodeId,files:[image]});
  await waitFor(`!!${q('.attachment img')}`);
  await click(button('保存反馈'));
  await waitFor(`!!${q('.saved code')}`);
  const code=await evaluate(`${q('.saved code')}.textContent.slice(1)`);
  const readReport=async()=>JSON.parse(await readFile(join(root,'feedback',code+'.json'),'utf8'));
  const report=await readReport();
  assert.equal(report.summary,'测试问题abc');
  assert.equal(report.project,player);
  assert.ok(report.blocking&&report.attempted.length===1&&report.scene==='elements'&&report.version===version);
  assert.equal(report.expected,'预期结果');
  assert.deepEqual(await readFile(join(root,'feedback',report.image)),await readFile(image));
  // Page.reload returns before the old JS context is detached. Wait for the
  // new document so a cached history count cannot satisfy this assertion.
  const loader=async()=> (await send('Page.getFrameTree')).frameTree.frame.loaderId;
  const previousLoader=await loader();
  await send('Page.reload');
  await saved(loader, value=>value && value!==previousLoader);
  await waitFor("document.querySelector('.history b')?.textContent==='1'");
  await click(q('.history'));
  await click(q('.record'));
  await click(button('标记已解决'));
  await saved(readReport,item=>item.resolved);
  await click(button('打开关联项目'));
  await count(1);
  assert.equal(await id(),player);
  await click(button('写反馈'));
  await click(button('建议'));
  await click(q('#summary'));await type('改进建议');
  await click(button('保存反馈'));
  await waitFor(`!!${q('.saved code')}`);
  assert.equal((await readdir(join(root,'feedback'))).filter(f=>f.endsWith('.json')).length,2);
  console.log('PASS lab: screenshot, metadata, feedback history, status, reopen and second report saved locally');
} catch(err) {
  console.error(await browser?.evaluate('document.body.innerText.slice(-480)').catch(()=>null));
  throw err;
} finally {
  await browser?.close();
  if(child.exitCode===null)child.kill();
  await exited;
  await rm(root,{recursive:true,force:true,maxRetries:4});
}
