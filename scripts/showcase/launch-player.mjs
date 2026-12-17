// Turn a copy of the Petal artboard into a silent, clickable motion prototype.
// The same player loop powers the standalone page and the 30 fps film capture.
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromeExecutable, openChromePage } from '../fixtures/chrome-page.mjs';

const out=path.resolve(process.argv[2] || 'dist-release/showcase/player');
await mkdir(out,{recursive:true});
const file=path.join(out,'petal-player.html');
const source=await readFile(new URL('../../examples/petal.html',import.meta.url),'utf8');

const controls=`<style>
#track{color:#ff966a}
.pause{position:relative;border:0;cursor:pointer;padding:0}
.pause:focus-visible{outline:3px solid white;outline-offset:5px}
.pause::after{position:absolute;content:"";inset:-2px;border-radius:50%;box-shadow:0 0 0 var(--ring,0px) #ff96cd32}
</style>
<script>
(() => {
  const play=document.querySelector('.pause');
  const glyph=play.querySelector('path');
  const pauseIcon=glyph.getAttribute('d');
  const playIcon='M3 2 Q3 -1 6 1 L23 12 Q26 14 23 16 L6 27 Q3 29 3 26Z';
  const time=document.querySelector('time');
  const cover=document.querySelector('article');
  const petals=Array.from(cover.querySelectorAll('g'),el=>{
    const base=el.getAttribute('transform');
    const ring=base.includes('scale(.26)')?3:base.includes('scale(.45)')?2:base.includes('scale(.68)')?1:0;
    return {el,base,ring};
  });
  const bars=Array.from(document.querySelectorAll('.wave rect'),el=>({el,h:+el.getAttribute('height')}));
  const format=t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
  let playing=false,elapsed=0,start=0,id;
  const clock=()=>window.petaltime??performance.now();
  function icon(){
    play.setAttribute('aria-label',playing?'Pause':'Play');
    glyph.setAttribute('d',playing?pauseIcon:playIcon);
  }
  function paint(s){
    const t=Math.min(240,98+s);
    const beat=Math.pow(.5+.5*Math.cos(4*Math.PI*s),3);
    const run=playing?1-Math.exp(-12*s):0;
    // Each of the four paper rings has its own angular velocity and spring.
    const eased=s-.12*(1-Math.exp(-s/.12));
    const turn=[17,-27,38,-56];
    for(const {el,base,ring} of petals){
      const radius=1+run*(.018+.063*beat+.028*Math.sin(4*Math.PI*s-ring*.76));
      el.setAttribute('transform',base+' rotate('+turn[ring]*eased+') scale('+radius+')');
    }
    cover.style.boxShadow='0 12px 40px rgba(254,61,131,'+(.08+run*(.18+.23*beat))+')';
    const progress=t/240;
    bars.forEach(({el,h},i)=>{
      const u=i/(bars.length-1);
      const amplitude=.5+.5*Math.sin(i*.35-s*12);
      const wave=.5+.5*Math.sin(i*.79+s*18);
      const height=Math.min(43,h+run*(12*amplitude+10*wave+7*beat-h*.48));
      el.setAttribute('height',height);
      el.setAttribute('y',22-height/2);
      el.setAttribute('fill',Math.abs(u-progress)<.009?'#fff4d1':u<progress?'#ff9aca':playing?'#ab728c':'#85677d');
    });
    time.firstChild.nodeValue=format(Math.floor(t))+' ';
    time.lastElementChild.textContent='−'+format(240-Math.floor(t));
    play.style.setProperty('--ring',(run*(2+8*beat))+'px');
    play.style.transform='scale('+(1+run*(.011+.038*beat)-.13*Math.sin(Math.min(1,s/.21)*Math.PI))+')';
  }
  function tick(){
    const s=elapsed+(clock()-start)/1000;
    if(s>=142){
      playing=false;elapsed=0;icon();paint(0);return;
    }
    paint(s);
    if(window.petaltime===undefined)id=requestAnimationFrame(tick);
  }
  play.addEventListener('click',()=>{
    if(playing){
      playing=false;elapsed+=(clock()-start)/1000;cancelAnimationFrame(id);paint(elapsed);
    }else{
      playing=true;start=clock();tick();
    }
    icon();
  });
  if(window.petaltime!==undefined)window.drawPetalFrame=ms=>{window.petaltime=ms;if(playing)tick()};
  icon();paint(0);
})();
</script>`;
await writeFile(file,source.replace(/<div class="pause">(.+?)<\/div>/,'<button type="button" class="pause">$1</button>')
  .replace('</body>',controls+'</body>'));

const profile=await mkdtemp(path.join(tmpdir(),'od-petal-'));
const browser=await openChromePage(chromeExecutable,profile);
const {send,evaluate,waitFor,frameBounds}=browser;
try{
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:false});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'window.petaltime=0'});
  await send('Page.navigate',{url:pathToFileURL(file).href});
  await waitFor('document.querySelector(".pause")?.ariaLabel==="Play"');
  const b=await frameBounds('document.querySelector(".pause")');
  const x=b.x+b.width/2,y=b.y+b.height/2;
  const click=async()=>{
    for(const type of ['mousePressed','mouseReleased']){
      await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
    }
  };
  const clickFrame=15;
  console.log('Petal play button',JSON.stringify({x,y,clickFrame}));
  const flower='document.querySelector("article g").getAttribute("transform")';
  const before=await evaluate(flower);
  for(let f=0;f<=75;f++){
    await evaluate('drawPetalFrame('+f+'*1000/30)');
    if(f===clickFrame){
      await click();
      await waitFor('document.querySelector(".pause").ariaLabel==="Pause"');
    }
    const shot=await send('Page.captureScreenshot',{format:'png'});
    const bytes=Buffer.from(shot.data,'base64');
    assert.equal(bytes.readUInt32BE(16),780);
    assert.equal(bytes.readUInt32BE(20),1688);
    await writeFile(path.join(out,'player'+f+'.png'),bytes);
  }
  assert.notEqual(await evaluate(flower),before);
  assert.equal(await evaluate('document.querySelector("time").firstChild.textContent.trim()'),'1:40');
  await click();
  await waitFor('document.querySelector(".pause").ariaLabel==="Play"');
  const paused=await evaluate(flower);
  await evaluate('drawPetalFrame(3200)');
  assert.equal(await evaluate(flower),paused);
  console.log('PASS 76 frames at 780×1688, play, flower motion, 1:38 to 1:40 and pause');
}finally{
  await browser.close();
  await rm(profile,{recursive:true,force:true,maxRetries:4});
}
