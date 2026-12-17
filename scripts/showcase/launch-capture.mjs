// Extra scenes for the launch film. Only sample files and temporary Codex threads.
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as pause} from 'node:timers/promises';
import {canvasDriver, saved} from '../fixtures/canvas-driver.mjs';
import {chromeExecutable, coverage, openChromePage} from '../fixtures/chrome-page.mjs';
import {withEmbeddedHost} from '../fixtures/embedded-host.mjs';
import {connectCodex} from './codex.mjs';

const output = path.resolve(process.argv[2] || 'dist-release/showcase');
await mkdir(output,{recursive:true});
const sizes = {
  daymark:[1280,820,'Daymark / Landing page','Daymark / 旅行首页'],
  pulse:[1200,760,'Pulse / Streaming analytics','Pulse / 音乐数据'],
  petal:[390,844,'Petal / Now playing','Petal / 正在播放'],
};
const original = 'Paper Planets';
const replacement = 'Soft Collision';

async function record(lang) {
  assert.ok(['en','zh'].includes(lang));
  const cn = lang==='zh';
  const temp = await mkdtemp(path.join(os.tmpdir(),'od-launch-'));
  const prefix = path.join(output,lang+'-');
  const positions = {};
  const oldApp = coverage.app;
  let codex, browser;
  try {
    codex = await connectCodex(temp,chromeExecutable);
    const data = async (...args)=>(await codex.tools(...args)).structuredContent;
    coverage.app = codex.bundle;
    browser = await openChromePage(chromeExecutable,path.join(temp,'chrome'));
    const {send, evaluate, waitFor, frameBounds, frame, doc, point, press, drag, key, type} = canvasDriver(browser,true);
    const width = 1440, height = 900;
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    const language = cn?'zh-CN':'en';
    await send('Page.addScriptToEvaluateOnNewDocument',{source:
      'try { localStorage.setItem("open-design.language",'+JSON.stringify(language)+'); } catch {}'});
    async function shot(name, delay=100) {
      await pause(delay);
      const {data} = await send('Page.captureScreenshot',{
        format:'png', captureBeyondViewport:true, clip:{x:0,y:0,width,height,scale:1.5},
      });
      const bytes = Buffer.from(data,'base64');
      assert.equal(bytes.readUInt32BE(16),2160);
      assert.equal(bytes.readUInt32BE(20),1350);
      await writeFile(prefix+name+'.png',bytes);
    }
    async function project(host,names,title) {
      const initial=(await data('app_create_project',{title,starter:false,language})).project;
      const projectId=initial.id;
      const opened=await codex.tools('open_design_canvas',{projectId});
      const read=async()=>(await data('app_get_board',{projectId})).project;
      assert.equal(initial.artboards.length,0);
      const artboards=await Promise.all(names.map(async name=>{
        const [width,height,en,zh]=sizes[name];
        let html=await readFile('examples/'+name+'.html','utf8');
        if (name==='petal') html=html.replace(replacement,original);
        return {fileName:name+'.html',width,height,title:cn?zh:en,kind:'fixed',html};
      }));
      const {created}=await data('create_artboards',{projectId,artboards});
      await send('Page.navigate',{url:host+'/?live&messages&preferSidePanel'});
      await waitFor('window.fixture?.ready');
      await evaluate('document.querySelector("iframe").contentWindow.postMessage({jsonrpc:"2.0",method:"ui/notifications/tool-result",params:'+JSON.stringify(opened)+'}, location.origin)');
      await waitFor('fixture.requests.includes("fullscreen")');
      await waitFor(doc+'.body.innerText.includes('+JSON.stringify(title)+')');
      await frameBounds(frame(created.at(-1).id));
      await pause(420);
      return {created,projectId,read};
    }
    await withEmbeddedHost(async host=>{
      const fleet=await project(host,['daymark','pulse','petal'],cn?'设计工作室':'Design studio');
      await key('1','Digit1',8);
      await pause(280);
      await press({x:24,y:470});
      await drag({x:55,y:517},0,159,'middle');
      await pause(340);
      positions.fleet=await Promise.all(fleet.created.map(async board=>{
        const {x,y,width,height}=await frameBounds(frame(board.id));
        assert.ok(x>0 && y>0 && x+width<1440 && y+height<900);
        return {x,y,width,height};
      }));
      await shot('fleet');
      console.log(lang,'PASS three sample artboards visible',positions.fleet);
      const {created,read,projectId}=await project(host,['petal'],cn?'Petal · 正在播放':'Petal · Now playing');
      const artboardId=created[0].id, phone=frame(artboardId);
      const pt=await point(phone,110/390,497/844);
      positions.title=pt;
      const {x,y,width,height}=await frameBounds(phone);
      positions.phone={x,y,width,height};
      await shot('typebefore');
      await evaluate('const w='+doc+'.defaultView; w.addEventListener("message",e=>{ if(e.source==='+phone+'.contentWindow && e.data?.info) window.trackSelection=e.data.info; });true');
      await press(pt);
      await waitFor('window.trackSelection?.selector==="#track"');
      for(const event of ['mousePressed','mouseReleased']){
        await send('Input.dispatchMouseEvent',{type:event,...pt,button:'left',buttons:event==='mousePressed'?1:0,clickCount:2});
      }
      await waitFor('window.trackSelection?.editingText');
      await shot('typing0');
      for (const [i,char] of [...replacement].entries()){
        await type(char);
        await shot('typing'+(i+1),40);
      }
      await key('Escape');
      await waitFor('window.trackSelection?.text==='+JSON.stringify(replacement)+' && !window.trackSelection.editingText');
      await shot('typeafter');
      await press({x:37,y:420});
      await shot('typedone');
      await saved(read,p=>p.artboards[0].html.includes(replacement));
      const result=await data('read_artboard',{projectId,artboardId});
      assert.ok(result.editedByPerson && !result.html.includes(original));
      assert.match(result.html,/<h1[^>]*id="track"[^>]*>Soft Collision<\/h1>/);
      console.log(lang,'PASS double-click, 14 typed characters, saved artboard',positions.title,positions.phone);
      await writeFile(prefix+'launch.json',JSON.stringify(positions,null,2));
    },codex.tools);
  } finally {
    coverage.app=oldApp;
    await browser?.close();
    codex?.close();
    await rm(temp,{recursive:true,force:true,maxRetries:4});
  }
}
for(const lang of (process.argv[3]?[process.argv[3]]:['zh','en']))await record(lang);
