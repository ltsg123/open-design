// Original 120 BPM stereo score. Uncompressed signed 16-bit PCM for the encoder.
import { writeFile } from 'node:fs/promises';
const rate=48000, length=64;
const L=new Float32Array(rate*length), R=L.slice();
let seed=19;
const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)*2-1;
const sin=x=>Math.sin(x*2*Math.PI);
function note(start,duration,volume,pan,voice){
  const offset=Math.round(start*rate);
  for(let i=0;i<duration*rate && i+offset<L.length;i++){
    const time=i/rate;
    const value=voice(time)*volume*Math.min(1,(duration-time)*80);
    L[offset+i]+=value*Math.sqrt((1-pan)*.5);
    R[offset+i]+=value*Math.sqrt((1+pan)*.5);
  }
}
const hz=n=>440*2**((n-69)/12);
const chords=[[38,57,60,64,65],[34,53,57,60,62],[41,57,60,64,67],[36,55,58,62,64]];
for(let bar=0;bar<32;bar++){
  const start=bar*2, chord=chords[bar%4], root=hz(chord[0]);
  const light=bar<2||bar===11||bar===26||bar>=31;
  chord.slice(1).forEach((m,j)=>{
    const f=hz(m);
    note(start+.018*j,2.55,.061,(j-1.5)/2,t=>Math.min(1,t*6)*Math.exp(-t*.94)*(sin(f*t)+.7*sin((f+.68)*t)+.16*sin(f*2*t)));
  });
  for(const b of (light?[0]:[0,.75,1.5])){
    const f=b===1.5?root*1.5:root;
    note(start+b,.62,.31,0,t=>Math.min(1,t*38)*Math.exp(-4*t)*(sin(f*t)+.34*sin(2*f*t)+.12*sin(3*f*t)));
  }
  for(const [i,k] of (light?[[0,3],[.75,2]]:[[0,3],[.375,4],[.75,2],[1.25,1],[1.625,2]])){
    const f=hz(chord[k]+12);
    for(let echo=0;echo<3;echo++){
      note(start+i+.375*echo,.9,.12*(.37**echo),Math.sin(i*4+echo)*.67,t=>Math.min(1,t*220)*Math.exp(-7*t)*(sin(f*t+.21*sin(f*2*t)*Math.exp(-8*t))+.31*sin(f*2*t)+.1*sin(f*3*t)));
    }
  }
  for(let i=0;i<4;i++){
    const s=start+i*.5;
    if(!light||!i)note(s,.36,.58,0,t=>Math.exp(-12*t)*Math.min(1,t*800)*sin(t*49+2.4*(1-Math.exp(-45*t))));
    if(light)continue;
    if(i%2)note(s,.19,.185,.1,t=>(noise()*.82+sin(184*t)*.36)*Math.exp(-22*t));
    let prev=0;
    note(s+.25,.14,.09,i%2?.31:-.32,t=>{const n=noise(),v=n-prev;prev=n;return v*Math.exp(-35*t);});
  }
  if(bar%2===0 && bar<31){
    let last=0;
    note(start+3.44,.89,.057,0,t=>{last=.88*last+noise()*.12;return last*Math.exp(-Math.abs(t-.56)*7);});
  }
}
const data=Buffer.alloc(L.length*4);
for(let i=0;i<L.length;i++){
  const vol=Math.min(1,i/500,(L.length-i)/rate/.89);
  for(const [j,channel] of [L,R].entries())data.writeInt16LE(Math.round(29000*vol*Math.tanh(1.64*channel[i])),4*i+2*j);
}
await writeFile(process.argv[2],data);
