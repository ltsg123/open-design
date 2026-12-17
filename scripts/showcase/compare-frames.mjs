// Capture the actual browser motion of the itinerary, independently of render speed.
import { chromeExecutable, openChromePage } from '../fixtures/chrome-page.mjs';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const dir = path.resolve(process.argv[2] || 'dist-release/showcase');
const profile = await mkdtemp(path.join(os.tmpdir(),'od-route-'));
const browser = await openChromePage(chromeExecutable,profile);
const {send,evaluate,waitFor}=browser;
try {
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:820,deviceScaleFactor:1,mobile:false});
  for(const lang of ['zh','en']){
    const url=pathToFileURL(path.join(dir,'daymark-'+lang+'.html')).href;
    await send('Page.navigate',{url});
    await waitFor('location.href==='+JSON.stringify(url)+' && document.getElementById("itinerary")?.getAttribute("aria-expanded")==="false"');
    await evaluate('window.visit=s=>{document.querySelector(s).click();document.body.offsetWidth;window.motion=document.getAnimations();motion.forEach(a=>a.pause());return motion.length};true');
    for (const [name,selector,frames] of [['unfold','#itinerary',13],['sail','[data-day="3"]',15]]){
      const count=await evaluate('visit('+JSON.stringify(selector)+')');
      assert.ok(count>0,'Expected a CSS transition in '+name);
      for (let f=0;f<=frames;f++){
        await evaluate('motion.forEach(a=>{a.currentTime='+f+'*1000/30});document.body.offsetWidth;true');
        const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,
          clip:{x:704,y:0,width:576,height:820,scale:1.5}});
        await writeFile(path.join(dir,lang+'-'+name+f+'.png'),Buffer.from(data,'base64'));
      }
      await evaluate('motion.forEach(a=>a.finish());true');
    }
    assert.equal(await evaluate('document.querySelector("#route-stop").textContent'),lang==='zh'?'真锅岛':'Manabe Island');
    console.log('PASS',lang,'itinerary reveal and route to day 3');
  }
}finally{
  await browser.close();
  await rm(profile,{recursive:true,force:true,maxRetries:4});
}
