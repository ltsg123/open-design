/* All pointer targets are coordinates captured from the live workbench. */
window.prepare = async function (names, points) {
  const imgs = {};
  await Promise.all(names.map(async name=>{
    const image = new Image();
    image.src = name + '.png';
    await image.decode();
    imgs[name.replace(/^(en|zh)-/,'')] = image;
  }));
  const canvas = document.createElement('canvas');
  canvas.width = 1920; canvas.height = 1080;
  document.body.append(canvas);
  const ctx = canvas.getContext('2d',{alpha:false});
  const ink = '#101215', lime = '#cbff5d', paper = '#f5f4ed', iris = '#b1a2ff', orange = '#ff713f';
  const clamp = t=>Math.max(0,Math.min(1,t));
  const ease = x=>.5-.5*Math.cos(Math.PI*clamp(x));
  const out = x=>1-Math.pow(1-clamp(x),4);
  const mix = (a,b,t)=>a+(b-a)*t;
  const rect = (x,y,w,h,r,color)=>{
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);
    if(color){ctx.fillStyle=color;ctx.fill()}
  };
  const bg = color=>rect(0,0,1920,1080,0,color);
  const dot = (x,y,r,color)=>{ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill()};
  function text(value,x,y,size,color,weight=600,spacing=-.045,align='left',limit=1800,mono=false){
    ctx.save();
    ctx.textAlign=align;
    ctx.fillStyle=color;
    ctx.font=weight+' '+size+'px '+(mono?'Menlo, monospace':'"Helvetica Neue", "PingFang SC", Arial, sans-serif');
    ctx.letterSpacing=size*spacing+'px';
    ctx.fillText(value,x,y,limit);ctx.restore();
  }
  function path(points,color,line=2){
    ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=color;ctx.lineWidth=line;ctx.stroke();
  }
  function cursor(x,y,press=100,scale=1) {
    ctx.save();ctx.translate(x,y);
    if(press>=0&&press<.45){
      ctx.globalAlpha=1-press/.45;
      ctx.beginPath();ctx.arc(0,0,14+out(press/.45)*38,0,7);
      ctx.lineWidth=6;ctx.strokeStyle='#4b83ff';ctx.stroke();
    }
    ctx.globalAlpha=1;
    const factor=scale*(1-(press>=0&&press<.24 ? .22*Math.sin(press/.24*Math.PI):0));
    ctx.scale(factor,factor);ctx.rotate(-.14);
    ctx.shadowOffsetY=3;ctx.shadowBlur=8;ctx.shadowColor='#0004';
    const arrow=new Path2D('M0 0L3 40L13 30L22 48L29 44L20 27L35 26Z');
    ctx.lineWidth=5;ctx.lineJoin='round';ctx.strokeStyle='white';ctx.stroke(arrow);ctx.fillStyle=ink;ctx.fill(arrow);ctx.restore();
  }
  function card(name,x,y,w,angle=0,r=16,shadow=48) {
    const image=imgs[name],h=image.height*w/image.width;
    ctx.save();ctx.translate(x+w/2,y+h/2);ctx.rotate(angle);ctx.translate(-w/2,-h/2);
    ctx.shadowBlur=shadow;ctx.shadowOffsetY=shadow*.36;ctx.shadowColor='#08081b40';
    rect(0,0,w,h,r,ink);ctx.shadowColor='transparent';
    rect(0,0,w,h,r);ctx.clip();ctx.drawImage(image,0,0,w,h);ctx.restore();
  }
  const getPoint = value=>typeof value==='string'?points[value]:{x:value[0],y:value[1]};
  function move(a,b,t){
    const p=getPoint(a),q=getPoint(b);
    return [mix(p.x,q.x,ease(t)),mix(p.y,q.y,ease(t))-22*Math.sin(clamp(t)*Math.PI)];
  }
  function scene(name,cx,cy,width,frame,pt,time=20,scale=1) {
    const [x,y,w,h]=frame;
    const aspect=imgs[name].height/imgs[name].width;
    const viewport=['site','route','island'].includes(name)?1280:1440;
    const k=w/width;
    const sx=Math.max(0,Math.min(viewport-width,cx-width/2)),sy=Math.max(0,Math.min(viewport*aspect-h/k,cy-h/k/2));
    ctx.save();
    rect(x,y,w,h,24,ink);ctx.clip();
    ctx.drawImage(imgs[name],x-sx*k,y-sy*k,viewport*k,viewport*aspect*k);
    if(pt){
      const dest=getPoint(pt);
      cursor(x+(dest.x-sx)*k,y+(dest.y-sy)*k,time,scale);
    }
    ctx.restore();
  }
  function logo(x,y,s,c){
    ctx.save();ctx.translate(x,y);ctx.scale(s/100,s/100);
    for(let i=0;i<3;i++){
      ctx.beginPath();ctx.roundRect(5+i*19,43-i*19,51,51,9);
      ctx.lineWidth=7;ctx.strokeStyle=c;ctx.stroke();
    }
    ctx.restore();
  }
  function lines(t,x,y,r,color){
    ctx.save();ctx.translate(x,y);ctx.globalAlpha=.21;ctx.strokeStyle=color;
    for(let i=0;i<23;i++){
      ctx.rotate(.036);ctx.lineWidth=1.4;
      const a=r*(1-.016*i);
      ctx.beginPath();ctx.ellipse(0,0,a,a*(.5+.2*Math.sin(i*.06+t)),t*.19,0,7);ctx.stroke();
    }
    ctx.restore();
  }
  function codexMark(x,y,w){
    if(imgs.codex)ctx.drawImage(imgs.codex,x-w*.105,y-w*.105,w*1.21,w*1.21);
    else {
      rect(x,y,w,w,w*.25,'#4465f6');
      text('›_',x+w*.5,y+w*.63,w*.61,'white',600,-.06,'center',w*.83,true);
    }
  }
  function pulse(t,x,y,color,done) {
    ctx.save();ctx.translate(x,y);
    if(done) {
      dot(0,0,15,'#c8efb5');
      path([[-7,0],[-2,5],[7,-6]],'#144637',3.4);
    }else{
      ctx.beginPath();ctx.arc(0,0,12,t*5,t*5+4.4);ctx.lineWidth=4;ctx.strokeStyle=color;ctx.stroke();
    }
    ctx.restore();
  }
  function arrow(x,y,enabled=true) {
    dot(x,y,26,enabled?ink:'#d8dadd');
    ctx.lineCap='round';ctx.lineJoin='round';
    path([[x,y+11],[x,y-11]],'#fff',3.7);
    path([[x-10,y-1],[x,y-11],[x+10,y-1]],'#fff',3.7);
  }
  const full=[60,130,1800,908];
  const board=[627,130,1233,908];
  window.draw = (t,cn=false) => {
    const tr=(a,b)=>cn?b:a;
    const stamp=(num,title,color=paper,accent=lime)=>{
      rect(58,36,84,59,14,accent);
      text(num,100,77,31,ink,600,-.04,'center',74,true);
      text(title,167,82,cn?47:54,color,600,cn?-.016:-.045,'left',1190);
      codexMark(1407,42,48);
      text('Codex',1468,81,39,color,600,-.045);
      text('+',1593,80,38,color,400);
      logo(1636,45,43,color);
      text('Open Design',1690,79,35,color,600,-.045,'left',172);
      rect(60,1062,1800,4,2,color+'2a');rect(60,1062,1800*clamp(t/64),4,2,accent);
    };
    const sentence=(s,x,y,limit,color=ink,size=30,weight=480,p=1,dy=42)=>{
      const rows=s.split('|'),letters=Math.ceil(s.replaceAll('|','').length*clamp(p));
      let left=letters;
      for(const line of rows){
        text(line.slice(0,Math.max(0,left)),x,y,size,color,weight,cn?-.012:-.022,'left',limit);
        left-=line.length;y+=dy;
      }
    };
    const ask=tr('Use Open Design to build|an island sailing site with|a sunset and a route button.','用 Open Design 做个海岛|旅行首页。画上落日和帆船，|再加个「查看航线」按钮。');
    const task=tr('Turn this design into a page.|Clicking “View the route”|should open a six-day trip.','把定稿做成网页。点击|「查看航线」按钮，就能|展开六天的行程。');
    const response=tr('The button is orange.|Your title stayed in place.','按钮已改为橙色，|标题位置保留。');
    const request=points.request.replace('. Keep','. |Keep').replace('，','，|');
    const chat=(phase)=>{
      const x=60,w=541;
      rect(x,130,w,908,24,'#fcfcfd');
      codexMark(93,158,54);text('Codex',163,200,45,ink,630,-.048);
      rect(385,164,182,45,22,'#e9ecf4');
      text(tr('Scripted chat','对话演示'),476,195,23,'#4b5365',540,0,'center',159);
      path([[x,239],[x+w,239]],'#e0e1e7',1.6);
      const field=(content,p=0)=>{
        const h=content?223:106,y=1005-h;
        rect(87,y,488,h,25,'#fff');ctx.strokeStyle='#ced2d7';ctx.lineWidth=2;ctx.stroke();
        if(content)sentence(content,113,y+49,435,ink,30,475,p,41);
        else text(tr('Ask Codex…','继续问 Codex…'),157,y+63,27,'#868d96',460,-.016);
        const bottom=content?y+h-44:y+53;
        text('+',110,bottom+12,38,'#59606b',450);
        arrow(529,bottom,Boolean(content));
      };
      const bubble=(value,top,rows,progress=1)=>{
        ctx.save();ctx.globalAlpha=clamp(progress);ctx.translate(0,(1-out(progress))*23);
        rect(123,top,448,rows*41+40,25,'#ebeff6');
        sentence(value,147,top+49,401,ink,29,490,1,41);
        ctx.restore();
      };
      const action=(name,y,done=false)=>{
        pulse(t,114,y-8,'#455dff',done);
        text(name,146,y,24,done?'#3e5953':'#3449c7',500,-.014,'left',405,true);
      };
      if(phase==='build'){
        bubble(ask,268,3);
        action('create_artboards',487,true);
        sentence(tr('Your homepage is ready.|Try moving the headline.','首页做好了。|试试直接拖动标题。'),100,548,472,ink,31,490);
        if(t>=17.75){
          bubble(request,629,2,(t-17.75)/.3);
          if(t>=18.4){
            action(t<19.15?'get_canvas_feedback':t<20?'read_artboard':'update_artboard',807,t>=20.65);
            if(t>=20.65)sentence(response,100,852,462,ink,30,500,(t-20.65)/.72,38);
          }
        }
        field(null);
      }else if(phase==='asking'){
        bubble(ask,268,3,(t-5.48)/.24);
        action(t<6.45?'open_design_canvas':'create_artboards',487,t>=7.01);
        if(t>=7.01)sentence(tr('Your homepage is ready.|Try moving the headline.','首页做好了。|试试直接拖动标题。'),100,548,472,ink,31,490,(t-7.01)/.78);
        field(null);
      }else{
        action('update_artboard',306,true);
        sentence(response,100,367,461,ink,31,490);
        if(t<54.8) {
          field(task,.15+(t-52.5)*.51);
          cursor(446+83*ease((t-53.35)/1.15),845+116*ease((t-53.69)/.92),t-54.63,.84);
        }else{
          bubble(task,470,3,(t-54.8)/.24);
          action('read_artboard',693,t>=55.44);
          if(t>55.44)action('daymark.html',756,t>56.12);
          if(t>=56.12)sentence(tr('Ready. Try the route button.','网页已生成，点按钮试试。'),100,838,461,ink,30,490,(t-56.12)/.59);
          field(null);
        }
      }
    };
    if(t<3){
      bg('#f1f4ff');
      lines(t*.6,1710,470,560,'#675dce');
      const lift=(1-out(t/.85))*26;
      ctx.save();ctx.translate(0,lift);
      codexMark(93,65,147);
      text('Codex',269,191,142,ink,650,-.071);
      text('+',724,185,116,'#7282ad',410,-.04);
      logo(862,76,129,ink);
      text('Open Design',1022,191,142,ink,650,-.068,'left',823);
      text(tr('Start in Codex. Edit on canvas. Try it in a browser.','在 Codex 里提需求，在画布上改，最后做成网页。'),960,307,cn?54:59,ink,500,cn?-.025:-.043,'center',1680);
      ctx.restore();
      const dy=i=>Math.sin(t*1.8+i)*9+(1-out((t+i*.09)/1.08))*42;
      card('pulse',978+12*t,476+dy(1),877,.056,22);
      card('daymark',548-11*t,363+dy(0),1112,-.023,22,59);
      card('petal',1484+12*t,368+dy(2),320,.048,34,64);
      const y=534+dy(3);
      ctx.save();ctx.translate(51,y);ctx.rotate(-.032);
      ctx.shadowColor='#0c185336';ctx.shadowBlur=45;ctx.shadowOffsetY=16;
      rect(0,0,515,301,28,'#fff');ctx.shadowColor='transparent';
      codexMark(28,26,51);text('Codex',92,66,38,ink,600);
      sentence(tr('Build a sailing website|with Open Design.','用 Open Design 做一个|海岛旅行网站。'),32,144,453,ink,38,520,1,51);
      text('+',35,271,41,'#78797d',450);arrow(463,252);
      cursor(525-60*out(t/1.35),303-54*out(t/1.45),t-1.5,1.2);
      ctx.restore();
    } else if(t<8){
      bg('#18224d');stamp('01',tr('Ask Codex to open a design canvas','在 Codex 里说出你要的网页'),paper,'#b9c7ff');
      const s=out((t-5.48)/.64);
      lines(t*.37,1480,540,755,'#a2a7ff');
      if(s<1){
        ctx.save();ctx.globalAlpha=1-s;ctx.translate(-440*s,-55*s);
        codexMark(734,189,127);
        text('Codex',894,294,109,paper,600,-.062);
        rect(295,362,1330,437,52,'#fafafa');
        const prompt=tr('Use Open Design to build an island sailing|site with a sunset and a route button.','用 Open Design 做个海岛旅行首页。|画上落日和帆船，再加个「查看航线」按钮。');
        sentence(prompt,366,493,1190,ink,cn?56:59,515,.13+(t-3.1)*.50,88);
        text('+',368,735,69,'#666872',400);
        logo(452,685,52,'#2c48ba');
        text('Open Design',523,727,37,'#2c48ba',550);
        ctx.save();ctx.translate(1516,706);ctx.scale(1.92,1.92);arrow(0,0);ctx.restore();
        text(tr('Scripted chat','对话演示'),959,895,32,'#b9c7ff',450,.015,'center');
        cursor(1333+183*ease((t-4.29)/.95),572+134*ease((t-4.46)/.77),t-5.29,1.47);
        ctx.restore();
      }
      if(s>0){
        ctx.save();ctx.globalAlpha=s;
        chat('asking');
        ctx.translate(335*(1-s),0);
        scene(t<6.93?'empty':'web',720,450,1220,board);
        if(t<6.93){
          const p=1-ease((t-6.6)/.33);
          ctx.save();ctx.globalAlpha=s*p;
          rect(884,481,713,172,29,'#ffffff');
          logo(938,527,72,ink);
          text('Open Design',1042,586,54,ink,590,-.047);
          pulse(t,1534,565,'#4266eb',false);ctx.restore();
        }
        ctx.restore();
      }
    } else if(t<12){
      bg('#133a31');stamp('02',tr('Drag the headline yourself','亲手把标题拖到合适的位置'),paper,'#fcba69');
      const u=t-8;
      const z=ease((u-.22)/.96);
      const i=Math.floor(clamp((u-1.31)/1.23)*16);
      const pt=u<1.31?move([726,496],'move0',u/1.18):u<2.85?'move'+i:move('move16','pin',(u-2.9)/1.06);
      scene(u<1.31?'web':u<2.65?'move'+i:'moved',720-203*z,450+17*z,1220-439*z,board,pt,u-1.31);
      chat('build');
    } else if(t<18){
      bg('#133a31');stamp('03',tr('Send a pinned comment back to Codex','选中按钮，把批注发回 Codex'),paper,'#fcba69');
      const u=t-12,z=ease(u/1.03);
      const name=u<.88?'selection':u<3.42?'type'+Math.min(8,Math.floor(clamp((u-1.03)/2.16)*9)):u<4.19?'check':u<5.75?'send':'pin';
      const pt=u<.88?move('pin','selection',u/.77):u<3.42?null:u<4.19?move('type8','check',(u-3.4)/.66):move([354,766],'send',(u-4.58)/.82);
      scene(name,517-90*z,467+173*z,781-289*z,board,pt,u<4.19?10:u<5.75?u-4.19:u-5.75);
      chat('build');
    } else if(t<23){
      bg('#133a31');stamp('04',tr('Codex edits the button. Your title stays put.','Codex 改了按钮，标题还在你放的位置'),paper,'#fcba69');
      const z=ease((t-18.02)/.9);
      scene(t<20.63?'pin':'webafter',427+88*z,640-130*z,492+198*z,board);
      chat('build');
      const sent=clamp((t-17.91)/.79);
      if(sent<1){
        const x=mix(1100,497,out(sent)),y=mix(684,664,sent)-Math.sin(Math.PI*sent)*115;
        dot(x,y,32,'#3064e8');text('1',x,y+13,36,'white',600,0,'center');
      }
      const h=(t-20.63);
      if(h>=0 && h<.76){
        ctx.save();ctx.globalAlpha=1-ease(h/.76);
        const pad=12+out(h/.76)*39;
        rect(757-pad,740-pad,314+pad*2,85+pad*2,50+pad);
        ctx.strokeStyle='#ff863d';ctx.lineWidth=5;ctx.stroke();ctx.restore();
      }
    } else if(t<27){
      bg(ink);stamp('05',tr('Check the change before you approve it','对照改稿前后，确认后再解决批注'));
      if(t<24.32){
        scene('review',1173,244,626,[990,130,870,908],move([997,406],'review',(t-23)/1.05),t-24.1);
        scene('webafter',475,456,613,[60,130,906,908]);
      } else if(t<26.45){
        scene('compare',720,449,1250-72*ease((t-24.32)/2.12),full,move([973,327],[886,514],(t-24.32)/1.6));
      } else scene('confirm',1183,251,946,full,'confirm',t-26.68);
    } else if(t<30){
      bg(ink);stamp('06',tr('Measure spacing in the read-only copy','在只读副本里核对间距'));
      const u=t-27,z=ease(u/.9);
      const pos=move('measure','distance',(u-.7)/.7);
      const name=u<1.34?'measure':'distance';
      scene(name,520-40*z,535,1020-150*z,[60,130,1800,697],pos,u-.22);
      scene(name,720,879,717,[60,851,1800,187]);
    } else if(t<36) {
      const u=t-30;
      bg(ink); stamp('07',tr('Play a working dashboard','用真实交互验证数据看板'));
      const zoom=ease((u-1.45)/.85)-ease((u-4.6)/1);
      const name=u<1?'dashboard':u<1.6?'playmenu':u<2.85?'running':u<4.2?'month':'quarter';
      let pt=u<1?move([869,410],'dashboard',u/.9):u<1.6?move('dashboard','playmenu',(u-1)/.5):
        u<2.85?move('playmenu','month',(u-1.9)/.82):move('month','quarter',(u-3.38)/.71);
      const click=u<1?10:u<1.6?u-1:u<2.85?u-1.6:u<4.2?u-2.85:u-4.2;
      scene(name,720,417-zoom*4,1440-206*zoom,full,pt,click);
    } else if(t<40) {
      const u=t-36;
      bg('#301526');stamp('08',tr('Tune the mobile interface','调整移动端界面的字色'),paper,'#ffa1d7');
      const n=u<.7?'track':u<1.91?'color':u<3.12?'coral':'trackdone';
      const pt=u<.7?move([652,568],'track',u/.6):u<2.6?move('track','color',(u-.78)/.84):null;
      scene(n,691,620,731-80*ease(u/1.8),[704,130,1156,908],pt,u<.7?u:u<1.91?u-.7:u-1.91);
      lines(t,300,500,450,'#ff87ce');
      const mobile=356+16*ease(u/2);
      card('petal',349-mobile/2,165+10*Math.cos(t*2),mobile,-.045+.015*Math.sin(t),34);
      dot(604,832,28,u<1.91?'#fff3f9':'#ff966a');
      if(u>1.91){ctx.strokeStyle='#ff966a';ctx.lineWidth=2;ctx.beginPath();ctx.arc(604,832,32+7*Math.sin((u-1.9)*5),0,7);ctx.stroke()}
    } else if(t<43) {
      const u=t-40;
      bg('#301526');stamp('09',tr('Export a single layer','选中一层，单独导出'),paper,'#ffa1d7');
      if(u<.85)scene('inspector',964,461,1112,full,move([751,422],[1179,704],u/.8));
      else {
        lines(t,400,600,530,'#ff87ce');
        text(tr('Just the','只导出'),106,457,cn?100:123,paper,600,-.06);
        text(tr('artwork.','这朵花。'),106,589,cn?100:123,'#ffa1d7',600,-.06);
        text('PNG   /   2×   /   676 × 676',113,705,32,paper,400,-.035,'left',650,true);
        scene('crop',720,450,745-40*ease((u-.85)/2),[889,130,970,908],move([677,704],[877,658],(u-1)/1.53));
      }
    } else if(t<48){
      const u=t-43;
      bg('#19246a');stamp('10',tr('Align three artboards at once','批量对齐，排好整组设计'),paper,iris);
      const n=u<.62?'group':u<1.32?'group0':u<2?'group1':u<3.32?'align':'aligned';
      const pt=u<.62?move([343,311],'group0',u/.55):u<1.32?move('group0','group1',(u-.68)/.57):u<2?move('group1','group2',(u-1.34)/.6):move('group2','align',(u-2.15)/1.02);
      const k=1+.155*(1-ease((u-1.8)/.7));
      const w=1414*k;
      scene(n,720,450,1440,[(1920-w)/2,130,w,884],pt,u<.62?10:u<1.32?u-.62:u<2?u-1.32:u<3.32?u-2:u-3.32);
    } else if(t<52.5) {
      const u=t-48;
      bg(ink);stamp('11',tr('Export the selected artboards','只交付选中的画板'));
      if(u<1.45)scene('exports',1167,237,818+318*ease((u-.7)/.8),full,move([1309,82],'exports',(u-.12)/1));
      else {
        const pt=u<2.52?move([1053,165],'chooser',(u-1.45)/.91):move('chooser','chosen',(u-2.77)/.98);
        if (u<3.82) scene(u<2.52?'chooser':'chosen',720,426,1440,[191,126,1538,940],pt,u<2.52?99:u-2.52);
        else scene('delivered',720,725,930,full);
      }
    } else if(t<57.3){
      bg('#18224d');stamp('12',tr('Ask Codex to implement the approved design','把确认过的设计交给 Codex 写成网页'),paper,'#b9c7ff');
      if(t<56.17){
        scene('measure',720,450,1220,board);
        if(t>54.97){
          ctx.save();ctx.globalAlpha=out((t-54.97)/.27);
          rect(820,808,840,141,27,ink);
          text('</>',865,895,51,lime,600,-.045,'left',130,true);
          text('daymark.html',1000,893,44,paper,500,-.025,'left',440,true);
          pulse(t,1596,881,lime,t>=56);
          ctx.restore();
        }
      }else {
        scene('site',592,410,1110,board);
      }
      chat('code');
    } else if(t<61.4){
      bg('#18224d');stamp('13',tr('Try the six-day route in a browser','在浏览器里试用六天行程'),paper,'#b9c7ff');
      const z=ease((t-58.86)/1.8);
      const p=t<58.44?move([633,482],'site',(t-57.3)/1):move('site','route',(t-58.45)/1.17);
      const name=t<58.44?'site':t<59.91?'route':'island';
      scene(name,640+23*z,409-15*z,1280-38*z,full,p,t<59.91?t-58.44:t-59.91,1.13);
    } else {
      const u=t-61.4;
      bg('#e2eaff');lines(t*.41,1592,484,731,'#4452bd');
      const d=1-out(u/.65);
      ctx.save();ctx.translate(0,75*d);
      codexMark(728,158,154);
      text('+',956,279,89,'#7181a6',500,-.064,'center');
      logo(1033,162,148,ink);
      text('Open Design',953,553,199,ink,650,-.075,'center');
      text(tr('Build your next site with Codex.','打开 Codex，试试「用 Open Design 做个旅行网站」。'),960,685,cn?61:69,ink,510,cn?-.026:-.042,'center');
      rect(535,817,850,98,49,ink);
      text('github.com/ltsg123/open-design',960,879,37,paper,520,-.02,'center',758,true);
      cursor(1371+28*d,899-14*Math.sin(u*2),u-1.52,1.16);ctx.restore();
    }
    // Kinetic cuts on musical downbeats. All artwork stays at its true aspect ratio.
    for(const [cut,color] of [[3,'#9fbaff'],[8,'#fcba69'],[23,lime],[30,lime],[36,'#ffa1d7'],[43,iris],[48,iris],[52.5,'#b9c7ff'],[61.4,'#b9c7ff']]){
      const p=(t-cut+.205)/.41;
      if(p<=0 || p>=1)continue;
      const edge=4300*ease(p)-2200;
      ctx.fillStyle=color;
      ctx.beginPath();ctx.moveTo(edge,0);ctx.lineTo(edge+2200,0);ctx.lineTo(edge+1975,1080);ctx.lineTo(edge-225,1080);ctx.fill();
    }
    return canvas.toDataURL('image/jpeg',.955).split(',')[1];
  };
};
