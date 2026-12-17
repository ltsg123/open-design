// Shared high-resolution canvas primitives for the launch and comparison films.
window.createStage=async(names,points,launch=false)=>{
  const imgs={};
  await Promise.all(names.map(async key=>{
    const name=key.replace(/^(zh|en)-/,'');
    if(!launch&&!/^(codex|claude|control-.*|phone|petal|dashboard|pulse|sail\d+|unfold\d+|site|route|island|web|moved|move\d+|webafter|selection|type\d+|check|send|pin|compare|review)$/.test(name))return;
    const im=new Image(); im.src=key+'.png';await im.decode();imgs[name]=im;
  }));
  const canvas=document.createElement('canvas');
  canvas.width=1920;canvas.height=1080;
  const ctx=canvas.getContext('2d',{alpha:false});
  const ink='#151d26',red='#cc4d26',blue='#2353df',white='#ffffff',ivory='#faf8f3';
  const clamp=n=>Math.max(0,Math.min(1,n));
  const mix=(a,b,v)=>a+(b-a)*v;
  const ease=x=>.5-.5*Math.cos(Math.PI*clamp(x));
  const out=x=>1-(1-clamp(x))**4;
  const layer=draw=>{ctx.save();draw();ctx.restore()};
  const group=(x,y,scale,angle,draw)=>layer(()=>{
    ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);draw();
  });
  function box(x,y,w,h,r,fill,stroke,width=1){
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}
  }
  function circle(x,y,r,fill){
    ctx.beginPath();ctx.arc(x,y,Math.max(0,r),0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();
  }
  function line(x,y,X,Y,color,width=2){
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
  }
  function shadow(x,y,w,h,r,fill=white,size=43){
    layer(()=>{
      ctx.shadowBlur=size;ctx.shadowOffsetY=size*.45;ctx.shadowColor='#1a244633';
      box(x,y,w,h,r,fill);
    });
  }
  function text(s,x,y,size,limit,color=ink,align='left',weight=550,font='sans',spacing=-.04){
    layer(()=>{
      ctx.fillStyle=color;ctx.textAlign=align;
      ctx.letterSpacing=spacing*size+'px';
      const fonts={sans:'"Helvetica Neue","PingFang SC",sans-serif',serif:'"Times New Roman","Songti SC",serif',code:'Menlo,monospace'};
      ctx.font=weight+' '+size+'px '+fonts[font];
      ctx.fillText(s,x,y,limit);
    });
  }
  function center(s,x,y,sz,w,c=ink,weight=550,font='sans',sp=-.04){
    text(s,x,y,sz,w,c,'center',weight,font,sp);
  }
  function mark(x,y,w,color=ink){
    group(x,y,w/100,0,()=>{
      for(let i=0;i<3;i++)box(5+19*i,43-19*i,51,51,10,null,color,7.5);
    });
  }
  function app(which,x,y,w){
    if(imgs[which]){
      const pad=which==='claude'?.129:.105;
      ctx.drawImage(imgs[which],x-w*pad,y-w*pad,w*(1+pad*2),w*(1+pad*2));
    }else{
      box(x,y,w,w,w*.22,which==='claude'?red:blue);
      center(which==='claude'?'C':'›_',x+w*.5,y+w*.73,w*.69,w*.86,white,650);
    }
  }
  function cursor(x,y,color,age,mag=1){
    group(x,y,mag,0,()=>{
      if(age>=0&&age<.52){
        layer(()=>{ctx.globalAlpha*=1-age/.52;circle(0,0,15+out(age/.52)*48,color+'42');ctx.lineWidth=3.5;ctx.strokeStyle=color;ctx.stroke()});
      }
      ctx.rotate(-.11);
      const s=1-.16*Math.sin(Math.PI*clamp(age/.27));ctx.scale(s,s);
      ctx.lineWidth=4.8;ctx.lineJoin='round';ctx.shadowColor='#18263b66';ctx.shadowBlur=6;ctx.shadowOffsetY=4;
      const p=new Path2D('M0 0L5 54L19 39L31 61L41 55L28 33L50 30Z');
      ctx.fillStyle=color;ctx.strokeStyle=white;ctx.stroke(p);ctx.fill(p);
    });
  }
  function frame(x,y,w,h,r,draw){
    layer(()=>{box(x,y,w,h,r);ctx.clip();draw()});
  }
  // Project screen coordinates from the device-independent capture viewport.
  function lens(name,x,y,w,h,cx,cy,viewWidth,r=24){
    const im=imgs[name],width=1440,height=width*im.height/im.width;
    const scale=Math.max(w/viewWidth,h/height);
    const sx=clamp((cx-w/scale/2)/Math.max(.00001,width-w/scale))*(width-w/scale);
    const sy=clamp((cy-h/scale/2)/Math.max(.00001,height-h/scale))*(height-h/scale);
    frame(x,y,w,h,r,()=>ctx.drawImage(im,x-sx*scale,y-sy*scale,width*scale,height*scale));
    return (a,b)=>[x+(a-sx)*scale,y+(b-sy)*scale];
  }
  function point(a){
    return typeof a==='string'?[points[a].x,points[a].y]:a;
  }
  function go(from,to,u){
    const [a,b]=point(from),[x,y]=point(to),v=ease(u);
    return [mix(a,x,v),mix(b,y,v)-22*Math.sin(Math.PI*clamp(u))];
  }
  function control(name,x,y,w,r=18){
    const img=imgs['control-'+name],h=w*img.height/img.width;
    shadow(x-13,y-12,w+26,h+24,r,name==='tools'?'#ececec':white,22);
    ctx.drawImage(img,x,y,w,h);
  }
  function check(x,y,w,fill=blue){
    circle(x,y,w,fill);ctx.lineJoin='round';ctx.lineCap='round';
    line(x-.44*w,y,x-.1*w,y+w*.32,white,w*.17);line(x-.1*w,y+w*.32,x+w*.5,y-w*.34,white,w*.17);
  }
  function selection(x,y,w,h,color){
    box(x,y,w,h,1,null,color,3.1);
    for(const u of [x,x+w])for(const v of [y,y+h])box(u-5,v-5,10,10,1,white,color,2.2);
  }
  function background(t){
    for(let i=0;i<2;i++){
      const x=i*960;
      const g=ctx.createLinearGradient(x,0,x+340,1080);
      g.addColorStop(0,i?'#f1f5ff':'#fff8ec');g.addColorStop(1,i?'#c9d9ff':'#ffd1b2');
      box(x,0,960,1080,0,g);
      layer(()=>{
        box(x,0,960,1080,0);ctx.clip();
        ctx.strokeStyle=i?'#315bcc22':'#c3471824';ctx.lineWidth=1.65;
        for(let j=0;j<16;j++){
          ctx.beginPath();ctx.ellipse(i?2090:-170,796+Math.sin(t*.84)*60,530+j*14,280+j*14,i?.93:-.93,0,Math.PI*2);ctx.stroke();
        }
      });
    }
    line(960,0,960,1080,'#ffffff88',2);
  }
  function type(s,v){return Array.from(s).slice(0,Math.round(s.length*clamp(v))).join('')}
  function letterbox(s,y,cn){
    const size=cn?55:58;
    const width=Math.min(1780,Math.max(638,(cn?s.length*size:s.length*size*.49)+138));
    shadow(960-width/2,y-76,width,113,56,ink,24);
    center(s,960,y,size,width-100,white,550,'sans',cn?-.025:-.036);
  }
  function mast(cn,illustrateBoth=false){
    app('claude',55,43,71); text('Claude Design',148,104,70,500,ink,'left',550,'serif',-.058);
    app('codex',1015,43,71);text('Open Design',1107,104,65,417,ink,'left',650,'sans',-.063);
    text('in Codex',1513,102,46,198,blue,'left',550);
    text(cn?'流程示意':'Illustration',899,96,29,165,'#994327','right',500);
    text(illustrateBoth?(cn?'流程示意':'Illustration'):(cn?'画布实录':'UI capture'),1860,96,29,150,'#2547b5','right',500);
  }
  function openHeader(title,tag,cn){
    box(0,0,1920,1080,0,'#111827');
    app('codex',55,46,65);text('Codex',138,100,55,210,white,'left',620);
    text('+',311,96,42,46,'#a9b8e0');
    mark(363,52,50,white);text('Open Design',428,98,47,306,white);
    text(title,1855,99,cn?47:52,1065,white,'right',560);
    if(tag)text(tag,62,1040,31,1600,'#c8d3ef','left',450,'sans',-.01);
  }
  function illustration(t,x,y,w,h,cx,cy,vw,dx=0,dy=0,orange=false,selected=false,r=24){
    const z=Math.max(w/vw,h/820),sx=Math.max(0,Math.min(1280-w/z,cx-w/z/2)),sy=Math.max(0,Math.min(820-h/z,cy-h/z/2));
    const pos=(u,v)=>[x+(u-sx)*z,y+(v-sy)*z];
    frame(x,y,w,h,r,()=>{
      group(x-sx*z,y-sy*z,z,0,()=>{
        window.paintSail(ctx,t,dx,dy,orange);
        if(selected)selection(62+dx,179+dy,465,210,red);
      });
    });
    return pos;
  }
  return {imgs,canvas,ctx,ink,red,blue,white,ivory,clamp,mix,ease,out,layer,group,box,circle,line,shadow,text,center,mark,app,cursor,frame,lens,point,go,control,check,selection,background,type,letterbox,mast,openHeader,illustration};
};
