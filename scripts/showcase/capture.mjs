// Run from the repository root after npm run build. No real projects or desktop account.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {setTimeout as pause} from 'node:timers/promises';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {openChromePage,chromeExecutable} from '../fixtures/chrome-page.mjs';
import {canvasDriver} from '../fixtures/canvas-driver.mjs';

const out = path.resolve(process.argv[2] || 'dist-release/showcase');
await mkdir(out,{recursive:true});
const temp = await mkdtemp(path.join(os.tmpdir(),'od-film-'));
const client = new Client({name:'Codex',version:'showcase'}, {capabilities:{extensions:{'io.modelcontextprotocol/ui':{mimeTypes:['text/html;profile=mcp-app']}}}});
const tools = async (name,args={}) => {
  const res=await client.callTool({name,arguments:args});
  if(res.isError) throw Error(String(res.content[0].text).slice(0,250));
  return res;
};
const data=async (...args)=>(await tools(...args)).structuredContent;
const browser=await openChromePage(chromeExecutable,path.join(temp,'profile'));
const ui=canvasDriver(browser);
const {waitFor,send,evaluate,frame,q,button,title,press,point,frameBounds,click,key}=ui;
const sizes={pulse:[1200,760,'Pulse / Streaming analytics'],petal:[390,844,'Petal / Now playing'],daymark:[1280,820,'Daymark / Landing page'],
 'flux-poster':[510,628,'FLUX / Poster'],'flux-pass':[400,628,'FLUX / Pass']};
const locations={};
let clip;
const view=(width=1440,height=900)=>{
  clip={x:0,y:0,width,height,scale:1.5};
  return send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
};
const shot=async(name,focus,delay=180)=>{
  await pause(delay);
  // Capturing beyond the viewport can transiently resize a ResizeObserver-driven picker.
  const options=['chooser','chosen','delivered'].includes(name)?{}:{clip,captureBeyondViewport:true};
  const {data:png}=await send('Page.captureScreenshot',{format:'png',...options});
  await writeFile(path.join(out,name+'.png'),Buffer.from(png,'base64'));
  if(focus)locations[name]=focus;
  console.log(name);
};
async function setup(names,title) {
  const r=await tools('open_design_canvas');
  const {projectId}=r.structuredContent;
  const read=async()=>(await data('app_get_board',{projectId})).project;
  await data('app_save_board',{project:{...await read(),title,canvasTitle:title}});
  const artboards=await Promise.all(names.map(async n=>{
    const [width,height,title]=sizes[n];
    return {width,height,title,fileName:n+'.html',kind:'fixed',html:await readFile('examples/'+n+'.html','utf8')};
  }));
  const {created}=await data('create_artboards',{projectId,artboards});
  await view();
  const url=new URL(r._meta.browserUrl);
  url.searchParams.delete('panel');
  await send('Page.navigate',{url:url.href});
  const el=frame(created[0].id);
  await frameBounds(frame(created.at(-1).id));
  await pause(400);
  const at=(x,y)=>point(el,x/artboards[0].width,y/artboards[0].height);
  return {projectId,created,read,el,at};
}

try {
  await client.connect(new StdioClientTransport({
    command:process.execPath,args:[process.env.SHOWCASE_SERVER||'dist-mcp/design-canvas-mcp.mjs','--data_dir='+path.join(temp,'data'),
      '--html='+(process.env.SHOWCASE_APP||path.resolve('dist-mcp-app/mcp-app.html'))],
    env:{HOME:temp,PATH:process.env.PATH,DESIGN_CANVAS_EXPORT_DIR:temp,DESIGN_CANVAS_PORT:'0',DESIGN_CANVAS_DISABLE_UPDATE_CHECK:'1',CHROME_PATH:chromeExecutable}
  }));
  await send('Page.enable');
  await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:temp});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'window.showSaveFilePicker=undefined;'});
  for(const [n,[width,height]] of Object.entries(sizes)){
    await view(width,height);
    await send('Page.navigate',{url:pathToFileURL(path.resolve('examples/'+n+'.html')).href});
    await waitFor("document.readyState==='complete'");
    await shot(n);
  }
  {
    const {at,el}=await setup(['pulse'],'Pulse · Music studio');
    await shot('dashboard',await point(button('PLAY')));
    await click(button('PLAY'));
    await shot('playmenu',await point(button('Play on canvas')));
    await click(button('Play on canvas'));
    await waitFor('!!'+button('EDIT'));
    await frameBounds(el);
    await shot('running',await at(954,135));
    await press(await at(1016,135));
    await shot('month',await at(1016,135));
    await press(await at(1105,135));
    await shot('quarter',await at(1105,135));
  }
  {
    const {at}=await setup(['petal'],'Petal · Now playing');
    await shot('phone');
    await press(await at(110,497));
    const color=q('[role=toolbar] button[title="Text color"]');
    await shot('track',await point(color));
    await click(color);
    await click(button('Custom','[role=dialog]'));
    const hex=q('input[aria-label="Hex color"]');
    await shot('color',await point(hex));
    await ui.replace(hex,'#FF966A');await key('Enter');
    await shot('coral',await point(hex));
    await key('Escape');await press({x:50,y:350});await shot('trackdone');
    await press(await at(195,290));await click(q('[role=toolbar] button[title="Properties"]'));
    await shot('inspector');
    await click(button('Export selection','aside'));
    await waitFor('document.querySelector("dialog[open] img")?.naturalWidth>0',15000);
    await shot('crop');
    await key('Escape');
  }
  {
    const {created}=await setup(['flux-poster','flux-pass','petal'],'Festival · Launch kit');
    const head=i=>q('[data-canvas-object="'+created[i].id+'"] button[title="Double-click to rename artboard"]');
    await shot('group');
    for(const i of [0,1,2]){
      const pt=await point(head(i));
      await press(pt,'left',i?8:0);await shot('group'+i,pt);
    }
    const central=q('button[aria-label="Center vertically"]');
    await shot('align',await point(central));
    await click(central);await shot('aligned',await point(central),380);
    await click(title('Share and export'));
    await click(q('[data-share-tab=review]'));
    await shot('readonly',null,680);
    await click(q('[data-share-tab=export]'));
    await shot('exports',await point(button('Delivery ZIPChoose visible HTML artboards on this page')));
    await click(button('Delivery ZIPChoose visible HTML artboards on this page'));
    const last=q('[data-export-picker] [role=checkbox][aria-label="Petal / Now playing"]');
    await frameBounds(last);
    await shot('chooser',await point(last));
    await click(last);
    const final=await frameBounds(last);
    assert.ok(final.width>100 && final.x>700, 'Unexpected picker geometry '+JSON.stringify(final));
    await shot('chosen',await point(button('Export 2 of 3 as HTML')),430);
    await click(button('Export 2 of 3 as HTML'));
    await waitFor('document.body.innerText.includes("Exported")');
    await shot('delivered');
  }
} catch(e) {
  await shot('debug');
  throw e;
} finally {
  await writeFile(path.join(out,'focus.json'),JSON.stringify(locations,null,2));
  await browser.close(); await client.close();await rm(temp,{recursive:true,force:true,maxRetries:4});
}
