// The product resource and every MCP tool in this sequence pass through Codex.
// The parent webview handles the UI protocol on a loopback address.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { chromeExecutable, coverage, openChromePage } from '../fixtures/chrome-page.mjs';
import { canvasDriver, saved } from '../fixtures/canvas-driver.mjs';
import { withEmbeddedHost } from '../fixtures/embedded-host.mjs';
import { connectCodex } from './codex.mjs';
import { implementRoute } from './route.mjs';

const out=path.resolve(process.argv[2] || 'dist-release/showcase');
await mkdir(out,{recursive:true});

async function record(lang) {
  const cn=lang==='zh';
  const tr=(en,zh)=>cn?zh:en;
  const temp=await mkdtemp(path.join(os.tmpdir(),'od-codex-'));
  const codex=await connectCodex(temp,chromeExecutable);
  const {tools,bundle}=codex;
  const data=async(...args)=>(await tools(...args)).structuredContent;
  const browser=await openChromePage(chromeExecutable,path.join(temp,'profile'));
  const ui=canvasDriver(browser,true);
  const {send,evaluate,waitFor,frameBounds,q,all,point,frame,click,press,title,key,button}=ui;
  const points={};
  const viewport=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  async function shot(name,pt,delay=155,width=1440,height=900) {
    await pause(delay);
    // Chromium can return an unpainted layer tree during modal transitions.
    // In this fixture every non-empty frame contains the large SVG landscape.
    let frame;
    for(let attempt=0;attempt<4;attempt++){
      const opts=attempt===3 ? {} : {captureBeyondViewport:true,clip:{x:0,y:0,width,height,scale:1.5}};
      const {data}=await send('Page.captureScreenshot',{format:'png',...opts});
      frame=Buffer.from(data,'base64');
      if(name==='empty' || frame.length>260000)break;
      frame=null;
      await pause(360);
    }
    assert.ok(frame,'Missing Daymark artwork in '+name);
    await writeFile(path.join(out,lang+'-'+name+'.png'),frame);
    if(pt)points[name]=pt;
  }
  try {
    coverage.app=bundle;
    await send('Page.enable');
    await viewport(1440,900);
    await send('Page.addScriptToEvaluateOnNewDocument',{source:'try {localStorage.setItem("open-design.language",'+JSON.stringify(cn?'zh-CN':'en')+')} catch{}'});
    const opened=await tools('open_design_canvas');
    const {projectId}=opened.structuredContent;
    const read=async()=>(await data('app_get_board',{projectId})).project;
    const projectName=tr('Daymark · Sailing holidays','Daymark · 濑户内海之旅');
    await data('app_save_board',{project:{...await read(),title:projectName,canvasTitle:projectName}});
    await withEmbeddedHost(async host=>{
      await send('Page.navigate',{url:host+'/?live&messages&preferSidePanel'});
      await waitFor('window.fixture?.ready');
      await evaluate('document.querySelector("iframe").contentWindow.postMessage({jsonrpc:"2.0",method:"ui/notifications/tool-result",params:'+JSON.stringify(opened)+'}, location.origin)');
      await waitFor('fixture.requests.includes("fullscreen")');
      await waitFor(ui.doc+'.body.innerText.includes('+JSON.stringify(projectName)+')');
      await waitFor('!!'+title(tr('Share and export','分享与导出')));
      await shot('empty',null,320);
      const {created:[{id:artboardId}]}=await data('create_artboards',{projectId,artboards:[{
        fileName:'daymark.html',kind:'fixed',title:tr('Daymark / Landing page','Daymark / 旅行首页'),
        width:1280,height:820,html:await readFile('examples/daymark.html','utf8'),
      }]});
      const el=frame(artboardId);
      await frameBounds(el);
      await pause(520);
      const at=(x,y)=>point(el,x/1280,y/820);
      await shot('web');
      const start=await at(190,243);
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',...start});
      await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...start});
      for(let i=0;i<=16;i++){
        const a=(1-Math.cos(i*Math.PI/16))/2;
        const pt={x:start.x+a*94,y:start.y+a*13};
        await send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...pt});
        await shot('move'+i,pt,28);
      }
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...points.move16});
      const moved=await saved(read,p=>/<h1[^>]+style=/.test(p.artboards[0].html));
      await shot('moved',points.move16);
      await press(await at(156,533));
      await pause(150);
      const comment=title(tr('Add comment','添加批注'));
      await shot('selection',await point(comment));
      await click(comment);
      const input=q('textarea[placeholder="'+tr('Add a comment…','写下批注…')+'"]');
      await click(input);
      const request=tr('Make the button orange. Keep my title in place.','只把按钮改成橙色，标题位置别动。');
      points.request=request;
      for(let i=0;i<9;i++){
        await ui.type(request.slice(Math.floor(i*request.length/9),Math.floor((i+1)*request.length/9)));
        await shot('type'+i,await point(input),45);
      }
      const check=q('input[type=checkbox]');
      await shot('check',await point(check));
      await click(check);
      const post=button(tr('Post and send to AI','留言并发给 AI'));
      await shot('send',await point(post),350);
      await click(post);
      await waitFor('fixture.messages.length===1');
      const msg=await evaluate('fixture.messages[0].content[0].text');
      const original=await saved(read,p=>p.comments[0]?.delivery==='sent');
      for(const token of [projectId,artboardId,original.comments[0].id,request])assert.ok(msg.includes(token),'Wrong host request');
      await shot('pin',await at(168,533));
      const {openComments:[pin]}=await data('get_canvas_feedback',{projectId});
      assert.equal(pin.status,'sent');
      assert.equal(pin.artboardId,artboardId);
      assert.equal(pin.text,request);
      assert.equal(pin.element.selector,'#itinerary');
      console.log(lang,'PASS side panel, ui/message, target, text and delivery');
      const board=await data('read_artboard',{projectId,artboardId});
      assert.ok(board.html===moved.artboards[0].html && board.editedByPerson,'Read back the manual edit');
      const summary=tr('Button changed to orange. Your title stayed in place.','按钮已改为橙色，标题位置保留。');
      await data('update_artboard',{projectId,artboardId,baseVersion:board.htmlVersion,
        html:board.html.replace('background:#16372f;color:#fff2d9','background:#ce441b;color:#fff2d9'),
        addressedCommentIds:[pin.id],summary});
      const after=await data('read_artboard',{projectId,artboardId});
      assert.ok(after.html.includes('#ce441b') && after.html.replace('#ce441b','#16372f')===board.html,'Only the requested color can change');
      const updated=(await data('get_canvas_feedback',{projectId})).openComments[0];
      assert.equal(updated.status,'review');
      assert.equal(updated.replies.at(-1).text,summary);
      console.log(lang,'PASS title preserved, only #itinerary color changed, review ready');
      await waitFor(el+'.srcdoc.includes("#ce441b")',9000);
      await pause(550);
      await press({x:25,y:420});
      await shot('webafter',await at(168,533));
      await click(title(tr('Show all comments','显示所有评论')));
      const compare=all('button')+'.find(b=>b.textContent.startsWith('+JSON.stringify(tr('Compare v','对比 v'))+'))';
      await shot('review',await point(compare));
      await click(compare);
      await waitFor('!!'+button(tr('Restore only this board','仅恢复此画板')));
      await shot('compare',null,1100);
      await key('Escape');
      const confirm=title(tr('Confirm and resolve','确认并解决'));
      if(!await evaluate('!!'+confirm))await click(title(tr('Show all comments','显示所有评论')));
      await shot('confirm',await point(confirm));
      await click(confirm);
      await saved(read,p=>p.comments[0].resolved);
      const approved=await data('read_artboard',{projectId,artboardId});
      assert.ok(approved.html===after.html);
      await writeFile(path.join(out,lang+'-approved.html'),approved.html);
      console.log(lang,'PASS approved artwork returned by Codex');
      await click(title(tr('Share and export','分享与导出')));
      await click(q('[data-share-tab=review]'));
      const snapshot=await waitFor(q('iframe[title="'+tr('Read-only review','只读评审')+'"]')+'?.srcdoc');
      await writeFile(path.join(temp,'review.html'),snapshot);
    },tools);
    const web=canvasDriver(browser);
    await send('Page.navigate',{url:pathToFileURL(path.join(temp,'review.html')).href});
    await waitFor('!!'+web.button(tr('Play prototype','播放原型')));
    const art=web.q('iframe');
    await waitFor(art+'?.srcdoc.includes("inspection")');
    await frameBounds(art);
    const first=await point(art,156/1280,533/820);
    const next=await point(art,168/1280,450/820);
    await press(first);await shot('measure',first);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...next});
    await waitFor("document.querySelector('output')?.textContent.includes('Δy 29 px')");
    await shot('distance',next);
    const source=await readFile(path.join(out,lang+'-approved.html'),'utf8');
    const result=implementRoute(source,cn);
    assert.ok(result.includes(source.match(/<h1[^>]*>/)[0]));
    const filename=path.join(out,'daymark-'+lang+'.html');
    await writeFile(filename,result);
    await viewport(1280,820);
    await send('Page.navigate',{url:pathToFileURL(filename).href});
    const target=web.q('#itinerary');
    await waitFor(target+'?.getAttribute("aria-expanded")==="false"');
    const anchor=await point(target);
    await shot('site',anchor,320,1280,820);
    await press(anchor);
    await waitFor('!!document.querySelector("#route-panel:not([hidden])")');
    const third=web.q('button[data-day="3"]');
    await frameBounds(third);
    const day=await point(third);
    await shot('route',day,600,1280,820);
    await press(day);
    await waitFor('document.getElementById("route-stop")?.textContent.includes('+JSON.stringify(tr('Manabe Island','真锅岛'))+')');
    await shot('island',day,640,1280,820);
    for(let i=1;i<=6;i++){
      await web.click(web.q('button[data-day="'+i+'"]'));
      await waitFor('document.querySelector("#route-panel").dataset.current==="'+i+'"');
    }
    await key('Escape');
    await waitFor('document.querySelector("#route-panel").hidden');
    console.log(lang,'PASS read-only spacing 29px, implemented local webpage, 6 interactive days and Escape');
    await writeFile(path.join(out,lang+'-points.json'),JSON.stringify(points,null,2));
  } catch(error) {
    await shot('troubleshoot').catch(()=>{});
    throw error;
  } finally {
    coverage.app=null;
    await browser.close();
    codex.close();
    await rm(temp,{recursive:true,force:true,maxRetries:4});
  }
}
for(const lang of (process.argv[3] ? [process.argv[3]] : ['zh','en']))await record(lang);
