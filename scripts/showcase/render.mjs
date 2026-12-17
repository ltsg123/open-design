import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { chromeExecutable, openChromePage } from '../fixtures/chrome-page.mjs';

const comparison=process.argv.includes('--compare');
const launch=process.argv.includes('--launch');
if(launch && comparison)throw Error('Select one film');
const [folder, mode, output, music] = process.argv.slice(2).filter(arg=>arg!=='--compare'&&arg!=='--launch');
const length = launch ? 55 : comparison ? 40 : 64;
if (!folder || !output || !['en','zh','proof-en','proof-zh'].includes(mode)) {
  throw Error('Usage: node scripts/showcase/render.mjs frames en|zh|proof-en|proof-zh output [music.pcm] [--compare | --launch]');
}
const dir = path.resolve(folder);
const lang = mode.endsWith('zh') ? 'zh' : 'en';
const icon = process.env.CODEX_ICON || '/Applications/ChatGPT.app/Contents/Resources/icon-codex-light.png';
const names = (await readdir(dir)).filter(f=>/^[a-z0-9-]+\.png$/.test(f) && f !== 'debug.png' &&
  !f.includes('troubleshoot') && (launch || comparison || !/^(en|zh)-(unfold|sail)\d+/.test(f)) && !f.startsWith(lang === 'en' ? 'zh-' : 'en-')).map(f=>f.slice(0,-4));
const local = new Map();
if (launch) {
  for (const folder of ['player','extra']) {
    for(const file of await readdir(path.join(dir,folder))){
      if(!/^[a-z0-9-]+\.png$/.test(file) || file.startsWith(lang==='zh'?'en-':'zh-') || file.includes('debug'))continue;
      local.set(file.slice(0,-4),path.join(dir,folder,file));
    }
  }
}
if (existsSync(icon)) local.set('codex',icon);
if (comparison||launch) {
  if (process.env.CLAUDE_ICON) local.set('claude',process.env.CLAUDE_ICON);
  for (const part of ['bar','line','feedback','tools']) local.set('control-'+part,new URL('reference/'+part+'.png',import.meta.url));
}
names.push(...local.keys());
const readPoints = async f=>JSON.parse(await readFile(path.join(dir,f+'.json'),'utf8'));
const points = {...await readPoints('focus'),...await readPoints(lang+'-points')};
// A single loopback origin keeps canvas export available without Chrome file access flags.
const stage = createServer(async (req,res)=>{
  if (req.url === '/') return res.end('<!doctype html><title>Open Design</title>');
  const name = req.url.slice(1,-4);
  if (!req.url.endsWith('.png') || !names.includes(name)) return res.writeHead(404).end();
  res.setHeader('Content-Type','image/png');
  res.end(await readFile(local.get(name) ?? path.join(dir,name+'.png')));
});
stage.listen(0,'127.0.0.1');
await once(stage,'listening');
const profile = await mkdtemp(path.join(os.tmpdir(), 'od-render-'));
const browser = await openChromePage(chromeExecutable, profile);
const fps = 30;
const cn = mode.endsWith('zh');
async function frame(time) {
  const data = await browser.evaluate('window.draw('+time+','+cn+')');
  return Buffer.from(data, 'base64');
}
let encoder;
try {
  const url = 'http://127.0.0.1:'+stage.address().port+'/';
  await browser.send('Page.navigate',{url});
  await browser.waitFor('location.href==='+JSON.stringify(url)+'&& document.readyState==="complete"');
  for (const file of (comparison||launch ? ['studio.js','sail.js',launch?'launch.js':'comparison.js'] : ['timeline.js'])) {
    await browser.evaluate(await readFile(new URL(file,import.meta.url),'utf8')+'\n;true');
  }
  const prep = await browser.send('Runtime.evaluate', {
    expression: 'window.prepare('+JSON.stringify(names)+','+JSON.stringify(points)+').then(()=>true)',
    awaitPromise:true, returnByValue:true,
  });
  if (prep.exceptionDetails) throw Error(prep.exceptionDetails.exception?.description || prep.exceptionDetails.text);
  if (mode.startsWith('proof')) {
    await mkdir(output,{recursive:true});
    const checks = launch ? [5.45,10.23,15.84,21.52,25,29.4,35.02,39.51,42.23,45,48,48.52,49.35,51,51.27,0,0.85,2.44,3.64,4.86,5.8,6.4,7.44,9.33,9.9,10.4,11.4,12.3,13.17,14.14,15.33,16.02,16.7,17.3,18.1,18.86,19.78,20.35,21.16,21.9,23.25,24.57,25.54,26.8,27.88,28.59,29.1,29.94,31.1,31.87,32.73,33.65,34.65,35.23,36.16,37.44,38.76,39.36,39.93,40.7,41.93,42.61,43.82,44.64,45.18,46.36,47.63,48.43,49.02,50.64,51.4,52.33,53.5,54.79] : comparison ? [0,0.6,1.65,3.42,4.5,5.65,7.28,8.6,10.42,11.75,12.65,13.5,14.86,15.7,16.7,17.42,18.63,19.65,20.55,21.71,22.51,23.76,24.24,25.2,26.62,27.76,28.63,29.67,30.84,31.8,32.74,33.68,34.24,35.24,35.82,36.65,37.64,39.44] : [0,1.9,3.9,5.2,6.3,7.55,9.1,10.66,11.72,12.56,13.72,15.4,16.2,17.26,18.3,19.45,20.6,22.15,23.71,25.42,26.64,27.59,29.2,31.2,33.5,34.85,37.7,39.6,42.2,44.3,46.78,49.15,51.25,53.1,54.7,55.6,56.77,57.55,58.44,59.55,60.75,61.44,62.33,63.5];
    for (const t of checks) {
      await writeFile(path.join(output,t.toFixed(2).padStart(5,'0')+'.jpg'),await frame(t));
    }
  } else {
    encoder = spawn(process.env.FFMPEG || 'ffmpeg', [
      '-y','-hide_banner','-loglevel','error','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
      '-f','s16le','-ar','48000','-ac','2','-i',music,
      '-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
      '-c:v','libx264','-preset','veryfast','-crf','17','-threads','4','-c:a','aac','-b:a','192k','-movflags','+faststart',output,
    ],{stdio:['pipe','inherit','inherit']});
    const done = once(encoder,'close');
    for (let i=0;i<length*fps;i++) {
      if (i%(fps*4)===0) console.log(mode,(i/fps)+'s');
      if (!encoder.stdin.write(await frame(i/fps))) await once(encoder.stdin,'drain');
    }
    encoder.stdin.end();
    const [code] = await done;
    if (code!==0) throw Error('Encoding failed ('+code+')');
  }
} finally {
  if (encoder && encoder.exitCode===null) encoder.kill();
  stage.close();
  await browser.close();
  await rm(profile,{recursive:true,force:true});
}
