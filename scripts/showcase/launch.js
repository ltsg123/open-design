// Launch film, 55 seconds. Every canvas action uses the recorded viewports.
window.prepare=async(names,points)=>{
  const assets=names.filter(key=>!/(debug|placeholder|troubleshoot|readonly|confirm|exports|chosen|chooser|crop|review|inspector|delivered|flux-|daymark|group2|^phone$)/.test(key));
  const {imgs,canvas,ctx,ink,red,blue,white,ivory,clamp,mix,ease,out,layer,group,box,circle,line,shadow,text,center,mark,app,cursor,frame,lens,point,go,control,check,selection,background,type,letterbox,mast,openHeader,illustration}=await window.createStage(assets,points,true);
  const tau=Math.PI*2, frost='#d8e8ff',black='#080b16',ice='#8bbfff',jade='#c6ff6c';
  const ramp=(t,a,b)=>ease((t-a)/(b-a));
  const alpha=(a,paint)=>{if(a>0)layer(()=>{ctx.globalAlpha*=clamp(a);paint()})};
  function glass(x,y,w,h,r,fill='#0b1022dc'){
    shadow(x,y,w,h,r,fill,28);
    box(x,y,w,h,r,null,'#ffffff4a',1.4);
  }
  function light(x,y,r,c,f=1){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,c);g.addColorStop(1,c.slice(0,7)+'00');
    alpha(f,()=>box(x-r,y-r,2*r,2*r,0,g));
  }
  function night(t,theme=0){
    const colors=[['#071021','#283bbf','#00869b'],['#160d23','#8c2769','#d23932'],['#0d0a1f','#4138c6','#217ff2']][theme];
    box(0,0,1920,1080,0,colors[0]);
    light(320+154*Math.sin(t),1000,1150,colors[1],.72);
    light(1645,248+280*Math.sin(t*.74),1075,colors[2],.53);
    // Orbiting filament field with a rotating axis and changing depth.
    layer(()=>{
      ctx.lineWidth=1.45;
      for(let j=0;j<29;j++){
        const phase=t*.76+j*.057;
        ctx.beginPath();ctx.moveTo(-20,735+j*11);
        ctx.bezierCurveTo(536,8+Math.cos(phase)*196,1278,1697-j*20,1970,344-305*Math.sin(phase));
        ctx.strokeStyle=theme===1?'#ffb6c22a':'#b0deff26';ctx.stroke();
      }
    });
  }
  function brand(x,y,k,lit=true){
    const color=lit?white:ink;
    group(x,y,k,0,()=>{
      app('codex',0,0,57);text('Codex',72,46,50,169,color,'left',650,'sans',-.065);
      text('+',238,45,42,40,lit?'#c1d1ed':'#657496','left',450);
      mark(290,5,46,color);text('Open Design',353,45,45,320,color,'left',620,'sans',-.054);
    });
  }
  function floatingBadge(x,y,k=.72){
    group(x,y,k,0,()=>{glass(0,0,680,96,48);brand(28,19,1)});
  }
  function send(x,y,age){
    circle(x,y,49,age<0?ink:blue);
    ctx.lineCap='round';line(x,y-20,x,y+22,white,6);line(x-17,y-2,x,y-20,white,6);line(x+17,y-2,x,y-20,white,6);
  }
  function compass(t,x,y,r,focus=0){
    group(x,y,r,0,()=>{
      for(let i=0;i<86;i++){
        const a=i*tau/86+t*.16,b=i%5===0?1.06:1.025;
        line(Math.cos(a),Math.sin(a),Math.cos(a)*b,Math.sin(a)*b,'#d1dfff44',.0023);
      }
      circle(0,0,.992,'#ffffff08');
      ctx.strokeStyle='#d1dfff44';ctx.lineWidth=.002;ctx.stroke();
      if(focus)circle(0,0,.98*focus,'#cbdffe22');
    });
  }
  function open(t,cn){
    background(t);
    const a=out(t/.72),s=ramp(t,2.36,3.48),q=ramp(t,4.88,6.08);
    const move=points['move'+Math.round(clamp((t-2.36)/1.12)*16)];
    const dx=move.x-points.move0.x,dy=move.y-points.move0.y;
    for(let i=0;i<2;i++){
      const x=480+960*i;
      group(x,156+16*(1-a),.955+.045*a,0,()=>{
        if(!i){
          app('claude',-381,-82,103);
          text('Claude Design',-250,3,105,622,ink,'left',570,'serif',-.062);
          center(cn?'流程示意':'Workflow illustration',0,68,31,541,'#96492c',460);
        }else{
          mark(-372,-76,95);text('Open Design',-250,1,100,617,ink,'left',660,'sans',-.068);
          app('codex',-122,32,54);text('in Codex',-53,75,46,223,blue,'left',580);
        }
      });
      group(x,551+(1-a)*61+7*Math.sin(t*1.74+i),.95+a*.05+.036*s,(i?1:-1)*(.022*(1-s)+.075*(1-a)),()=>{
        shadow(-418,-269,836,538,27,white,55);
        if(!i){
          const p=illustration(t,-409,-260,818,520,640,410,1280,dx,dy,false,t>2.12,17);
          control('line',-268,210,536,15);
          const [u,v]=p(196+dx,241+dy);
          cursor(u+113*(1-out(t/1.82)),v+100*(1-out(t/1.82)),red,t-2.12,1.03);
        }else{
          const n=t<2.12?'web':t>3.55?'moved':'move'+Math.round(clamp((t-2.36)/1.12)*16);
          const map=lens(n,-409,-260,818,520,720,520,1065,17);
          cursor(...map(move.x+266*(1-out(t/1.82)),move.y+121*(1-out(t/1.82))),blue,t-2.12);
        }
      });
    }
    const swap=ramp(t,1.94,2.48);
    alpha(1-swap,()=>center(cn?'喜欢 Claude Design？':'Like Claude Design?',960,981-46*swap,84,1614,ink,620,'sans',-.044));
    alpha(swap,()=>center(cn?'在 Codex 里，也能这样设计。':'Now design like this in Codex.',960,981+33*(1-swap),81,1680,ink,610,'sans',-.044));
    if(q>0){
      const x=mix(1343,960,q),y=mix(215,535,q),r=24+q*1350;
      frame(x-r,y-r,2*r,2*r,r,()=>command(t,cn));
      if(q<.8){ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.lineWidth=7*(1-q);ctx.strokeStyle='#a8c5ff';ctx.stroke()}
    }
  }
  function command(t,cn){
    night(t);
    const u=t-6,v=out((u+.28)/.87),exit=ramp(t,9.62,10.43);
    compass(t,960,553,476+exit*250);
    group(960,530,1-(1-v)*.09+exit*.23,0,()=>{
      const a=1-exit;
      alpha(a,()=>{
        app('codex',-253,-332,139);
        text('Codex',-80,-218,134,439,white,'left',660,'sans',-.077);
        shadow(-762,-124,1524,414,49,'#fcfcfe',65);
        const row1=cn?'用 Open Design 做个海岛旅行网站，':'Use Open Design to draft an island site,';
        const row2=cn?'再做一张数据看板和一个音乐 App。':'a dashboard and a music app.';
        const f=clamp(.15+(u+.08)/2.89);
        text(type(row1,1.83*f),-682,-3,cn?68:66,1361);
        text(type(row2,(f-.53)*2.16),-682,94,cn?68:66,1322);

        mark(-674,190,45,blue);text('Open Design',-612,226,41,310,blue,'left',580);
        send(653,205,u-3.5);
        cursor(...go([436,106],[653,205],(u-2.38)/1.04),ink,u-3.5,1.15);
        center(cn?'对话示意':'Scripted conversation',0,380,31,480,'#c3d3f6',440);
      });
    });
    if(exit>0)alpha(exit,()=>boards(t,cn));
  }
  function boards(t,cn){
    night(t);
    const v=out((t-9.64)/1.07),travel=ramp(t,11.6,13.04);
    const width=1750+170*travel,x=960-width/2,y=mix(244,0,travel),h=668+412*travel;
    group(960,535+(1-v)*317,1-.17*(1-v),.046*(1-v),()=>{
      ctx.translate(-960,-535);
      alpha(1-ramp(t,11.56,11.99),()=>brand(546,99,1.33));
      shadow(x,y,width,h,32*(1-travel),white,46);
      // The Daymark board in the multi-board capture expands to the same
      // viewport as the single-board recording before the mouse presses.
      const map=lens('fleet',x,y,width,h,mix(720,355,travel),mix(455,470,travel),mix(1373,532,travel),32*(1-travel));
      for(let i=0;i<3;i++){
        const [left,top]=map([68,635,1170][i],245);
        const [right,bottom]=map([643,1178,1373][i],683);
        const show=out((t-10.05-i*.24)/.62);
        alpha(1-show,()=>box(left,top,right-left,bottom-top,0,'#eeedea'));
      }
      alpha(1-ramp(t,11.56,11.99),()=>{
        const f=out((t-10.3)/.4);
        alpha(f,()=>{
          check(767,996,21,'#36a177');
          text('create_artboards',806,1008,34,440,'#e2ebff','left',490,'code');
        });
      });
    });
  }
  function drag(t,cn){
    const z=ramp(t,13,13.96);
    const a=Math.round(clamp((t-13.68)/1.32)*16);
    const n=t<13.65?'web':t<15.27?'move'+a:'moved';
    const map=lens(n,0,0,1920,1080,mix(720,501,z),mix(520,459,z),mix(1065,775,z),0);
    const pt=t<13.65?go([644,499],'move0',(t-13)/.6):point('move'+a);
    cursor(...map(...pt),blue,t-13.65,1.25);
    floatingBadge(55,48,.64);
  }
  function typography(t,cn){
    night(t,1);
    const v=ramp(t,15.82,16.47),picker=ramp(t,18.18,18.94),done=ramp(t,20.18,20.94);
    const name=t<16.3?'typebefore':t<18.03?'typing'+Math.floor(clamp((t-16.54)/1.26)*14):
      t<18.45?'typeafter':t<18.91?'track':t<20?'color':t<20.72?'coral':'trackdone';
    const rise=ramp(t,15.68,16.32);
    const w=1306,y=59;
    const map=lens(name,49,y,w,962,699,502+61*v+88*picker-115*done,764-249*v+77*picker-122*done,31);
    const pt=t<16.3?go([847,364],[647,566],rise):t<18?[647,566]:t<18.91?go([647,566],'track',(t-18)/.77):
      t<20.56?go('track','color',(t-19)/.85):null;
    if(pt&&!(t>=16.53&&t<18.04))cursor(...map(...pt),ink,t<18?t-16.3:t<19.6?t-18.91:t-20,1.06);
    const phoneImage=t<17.71?'typebefore':t<20?'typedone':'trackdone';
    const phone=imgs[phoneImage];
    const k=phone.width/1440;
    group(1638,536+(1-rise)*90,1+.026*Math.cos(t*2),.07-.035*picker,()=>{
      shadow(-199,-429,398,858,51,'#1b0d18',54);
      frame(-190,-420,380,840,42,()=>ctx.drawImage(phone,553*k,141*k,333*k,721*k,-190,-420,380,840));
      box(-196,-426,392,852,47,null,'#ffe7f03c',2.5);
    });
    if(t>19.7){
      const f=out((t-19.7)/.5);
      group(1110,208-66*f,.85+.15*f,0,()=>{
        glass(-160,-48,320,96,48);
        circle(-107,0,24,t<20?'#fff3f9':'#ff966a');
        text(t<20?'#FFF3F9':'#FF966A',-60,14,41,186,white,'left',570,'code');
      });
    }
  }
  function layout(t,cn){
    night(t,2);
    const z=ramp(t,21.45,22.82);
    const name=t<21.89?'group':t<22.31?'group0':t<22.78?'group1':t<23.9?'align':'aligned';
    const pt=t<21.89?go([302,247],'group0',(t-21.52)/.35):t<22.31?go('group0','group1',(t-21.93)/.35):
      t<22.78?go('group1','group2',(t-22.36)/.38):go('group2','align',(t-22.91)/.9);
    const w=mix(1900,1580,z);
    const map=lens(name,960-w/2,42,w,992,720,450,1410+30*z,30);
    cursor(...map(...pt),blue,t<22.3?t-21.89:t<22.77?t-22.31:t<23.7?t-22.78:t-23.9,.88);
    const pop=ramp(t,22.86,23.27)*(1-ramp(t,24.12,24.56));
    if(pop)group(960,897+127*(1-pop),.56+.44*pop,0,()=>{
      shadow(-500,-71,1000,142,25,white,46);
      const locate=lens(name,-497,-68,994,136,720,867,329,24);
      cursor(...locate(...go([804,868],'align',(t-23.2)/.65)),ink,t-23.9,.91);
    });
  }
  function comment(t,cn){
    const v=ramp(t,24.98,26.31),w=ramp(t,26.42,27.67);
    const name=t<25.52?'moved':t<26.12?'selection':t<27.81?'type'+Math.floor(8*clamp((t-26.13)/1.54)):
      t<28.1?'check':t<28.68?'send':'pin';
    const pos=lens(name,0,0,1920,1080,515-65*v+31*w,516+134*v+43*w,822-307*v-104*w,0);
    const pt=t<25.52?go([550,425],'pin',(t-25)/.46):t<26.13?go('pin','selection',(t-25.54)/.5):
      t<27.72?null:t<28.1?go([404,692],'check',(t-27.73)/.33):t<28.68?go('check','send',(t-28.1)/.46):null;
    if(pt)cursor(...pos(...pt),blue,t<26?t-25.52:t<28?t-26.1:t<28.5?t-28.1:t-28.6,1.15);
    if(t<26.39)floatingBadge(54,48,.67);
  }
  function task(x,y,name,clock,cn,duration=.48){
    if(clock<0)return;
    const painted=clock>=duration;
    if(painted)check(x+21,y-9,21,'#147453');
    else {
      ctx.lineWidth=5;ctx.strokeStyle=blue;ctx.beginPath();
      ctx.arc(x+21,y-9,16,clock*9,clock*9+4.74);ctx.stroke();
    }
    text(name,x+59,y,29,411,painted?'#235847':blue,'left',500,'code',-.03);
  }
  function revise(t,cn){
    night(t);
    const intro=out((t-28.86)/.73),done=out((t-31.35)/.36);
    const x=54+605*intro,width=1812-605*intro;
    group(-622+intro*677,59,1,0,()=>{
      box(0,0,566,962,34,white);
      app('codex',44,58,76);text('Codex',137,122,65,227,ink,'left',640);
      text(cn?'对话示意':'Scripted chat',526,109,26,148,'#667183','right',450);
      box(37,219,491,195,27,'#e9efff');
      text(cn?'只把按钮改成橙色，':'Make the button orange.',65,292,41,443);
      text(cn?'标题位置别动。':'Keep my title in place.',65,357,41,442);
      task(49,519,'get_canvas_feedback',t-29.48,cn,.53);
      task(49,593,'read_artboard',t-30.01,cn,.52);
      task(49,667,'update_artboard',t-30.53,cn,.82);
      alpha(done,()=>{
        text(cn?'改好了。':'Done.',49,790,47,448,ink,'left',630);
        text(cn?'标题还在你放的位置。':'Your title stayed in place.',49,857,40,463);
      });
    });
    const z=ramp(t,29.53,30.8);
    const map=lens('pin',x,59,width,962,533-58*z,467,830-149*z,34);
    if(done){
      frame(x,59,width*done,962,0,()=>lens('webafter',x,59,width,962,475,467,681,34));
      const [bx,by]=map(333,621);
      const grow=out((t-31.38)/.85);
      alpha(1-grow,()=>box(bx-155-grow*42,by-46-grow*42,310+grow*84,92+grow*84,99,null,'#ff6716',9));
    }
    if(t>32.46){
      const v=out((t-32.46)/.61);
      frame(x,59,width,962,34,()=>{
        group(x,59+982*(1-v),1,0,()=>{
          box(0,0,width,962,32,'#f9fbff');
          text(cn?'版本对比':'Compare versions',71,133,65,919);
          text('v6  →  v7',width-64,123,37,230,blue,'right',570,'code');
          lens('compare',46,191,1115,474,720,590,602,12);
          for(let i=0;i<2;i++){
            const xx=i?616:54;
            lens(i?'webafter':'pin',xx,670,533,169,333,621,248,13);
          }
          check(80,905,20,'#147453');
          text(cn?'标题位置保留':'Title position preserved',121,917,37,654,'#155947');
          if(t>33.26)cursor(...go([513,716],[919,761],(t-33.26)/1.05),blue,20,.87);
        });
      });
    }
  }
  function analytics(t,cn){
    const z=ramp(t,36.23,37.04),q=ramp(t,38.94,39.63);
    const name=t<35.68?'dashboard':t<36.3?'playmenu':t<37.25?'running':t<38.25?'month':'quarter';
    const pt=t<35.68?go([872,359],'dashboard',(t-35.02)/.59):t<36.3?go('dashboard','playmenu',(t-35.75)/.5):
      t<37.25?go('playmenu','month',(t-36.41)/.75):go('month','quarter',(t-37.51)/.62);
    const view=1302-158*z-599*q;
    const map=lens(name,0,0,1920,1080,772-52*z+254*q,392+11*z+21*q,view,0);
    const click=t<36.25?t-35.68:t<37.21?t-36.3:t<38.23?t-37.25:t-38.25;
    if(t<38.85)cursor(...map(...pt),t<36.3?ink:blue,click,1.1);
  }
  // The record turns independently of the captured phone interface.
  function record(t,x,y,r){
    group(x,y,r/500,0,()=>{
      ctx.shadowColor='#13041b99';ctx.shadowBlur=58;ctx.shadowOffsetY=29;
      circle(0,0,495,'#060713');ctx.shadowColor='transparent';
      const lacquer=ctx.createConicGradient(.44+.04*Math.sin(t*2),0,0);
      for(const [p,c] of [[0,'#0a0c12'],[.11,'#444251'],[.14,'#9893a2'],[.17,'#43424a'],[.24,'#101018'],[.45,'#100e1a'],[.59,'#394056'],[.65,'#878692'],[.72,'#262739'],[.85,'#0d101a'],[1,'#0a0c12']])lacquer.addColorStop(p,c);
      circle(0,0,493,lacquer);
      ctx.lineWidth=1.6;
      for(let j=0;j<86;j++){
        ctx.beginPath();ctx.arc(0,0,489-j*3.23,0,tau);
        ctx.strokeStyle=j%17<2?'#000000b3':j%3===0?'#ffffff1a':'#03061442';ctx.stroke();
      }
      ctx.rotate(.35+Math.max(0,t-40.25)*3.49);
      circle(0,0,206,'#ff947b');
      for(let j=0;j<5;j++){
        ctx.rotate(tau/5);
        ctx.beginPath();ctx.ellipse(0,-60,47,95,.31,0,tau);ctx.fillStyle='#b2165c';ctx.fill();
      }
      center('P E T A L',0,181,24,164,'#3b0f24',700);
      circle(0,0,27,'#fff2d9');circle(0,0,12,'#200713');
    });
  }
  function play(t,cn){
    night(t,1);
    const v=out((t-39.45)/.69),beat=clamp((t-40.25)/.4);
    const f=Math.min(75,Math.max(0,Math.round((t-39.75)*30)));
    record(t,1330+116*v,520,449+14*beat*Math.sin((t-40.25)*Math.PI*4));
    const tag=cn?'交互原型':'Interactive prototype';
    group(116,286,1,0,()=>{
      brand(0,-116,.78);
      text(tag,4,57,41,578,'#ffb2ce','left',500);
      text('Soft',-10,241,179,790,white,'left',640,'sans',-.065);
      text('Collision',-9,407,172,755,'#ffaf94','left',650,'sans',-.075);
      for(let i=0;i<85;i++){
        const h=(7+24*(1+Math.sin(i*.219))*(1+.3*Math.sin(i*1.78)))*(1+.35*Math.sin(i*.38+t*8)*beat);
        box(6+i*8,561-h*.5,5,h,3,i<19+beat*19?'#ff9d91':'#fbbad47c');
      }
    });
    const phoneX=1051+(1-v)*264,phoneY=547,scale=1.111+.019*Math.cos(t*3);
    group(phoneX,phoneY,scale,-.122+.125*ramp(t,39.5,41.42),()=>{
      const chrome=ctx.createLinearGradient(-219,0,219,0);
      for(const [n,c] of [[0,'#525163'],[.03,'#edcdbb'],[.1,'#525163'],[.6,'#908295'],[.98,'#ffefef'],[1,'#634853']])chrome.addColorStop(n,c);
      shadow(-209,-437,418,874,56,chrome,61);
      box(-206,-434,412,868,54,'#100c13');
      frame(-195,-422,390,844,45,()=>ctx.drawImage(imgs['player'+f],-195,-422,390,844));
      box(-52,-409,104,23,15,'#09070c');
      const [u,w]=go([139,381],[0,252],(t-39.59)/.63);
      alpha(1-ramp(t,40.62,41.04),()=>cursor(u,w,blue,t-40.25,.98));
    });
  }
  function inspect(t,cn){
    const z=ramp(t,42.22,43.57),on=t>43.58;
    const map=lens(on?'distance':'measure',0,0,1920,1080,506-67*z,568-20*z,1038-297*z,0);
    if(on){
      const [x,y]=map(396,545),[,b]=map(396,571);
      const phase=out((t-43.58)/.28);
      const c='#2651dc';
      line(x,y,x,b,c,3);
      line(x-10,y,x+10,y,c,3);line(x-10,b,x+10,b,c,3);
      group(x+166,(y+b)/2,phase+.001,0,()=>{
        line(-166,0,-111,0,c,3);
        box(-112,-44,224,88,20,c);
        center('29 px',0,18,53,177,white,620,'code');
      });
      alpha(phase,()=>{
        const im=imgs.distance,k=im.width/1440;
        shadow(387,906,1146,115,29,'#201f21',48);
        frame(387,906,1146,115,29,()=>ctx.drawImage(im,540*k,860*k,360*k,31*k,387,911,1146,102));
      });
    }
    const [a,b]=go('measure','distance',(t-42.87)/.69);
    cursor(...map(a,b),ink,t-42.63,1.08);
    glass(69,64,cn?331:424,89,44);
    text(cn?'只读评审 · 测距':'Read-only inspection',112,122,40,cn?251:340,white,'left',510);
  }
  function code(t,cn){
    night(t);
    const v=out((t-45)/.45),r=out((t-46.5)/.42);
    group(960,540+85*(1-v),.92+.08*v,0,()=>{
      brand(-398,-387,1.26);
      shadow(-767,-191,1534,407,45,white,56);
      const a=cn?'把定稿写成网页。':'Build the page from this design.';
      const b=cn?'点击按钮，展开六天的行程。':'A click should open the six-day trip.';
      text(a,-687,-65,cn?74:70,1271);
      text(type(b,clamp((t-45.15)*1.31)),-687,38,cn?74:70,1252);
      text(cn?'对话示意':'Scripted chat',-684,166,31,470,'#667381','left',490);
      send(649,111,t-46.5);cursor(...go([359,103],[648,115],(t-45.67)/.75),blue,t-46.5);
      alpha(r,()=>{
        glass(-512,267+22*(1-r),1024,113,26);
        const y=337+22*(1-r);
        task(-455,y,'',t-46.5,cn,.54);
        text('read_artboard',-393,y,38,367,frost,'left',500,'code');
        center('→',-15,y,53,81,ice);
        text('daymark.html',59,y,38,371,jade,'left',500,'code');
      });
    });
  }
  function site(t,cn){
    night(t);
    const u=t-48,v=ramp(t,48.7,49.94);
    const k=1.183+.298*v;
    const x=960-640*k,y=550-404*k;
    shadow(x,74,1280*k,958,31,ink,42);
    frame(x,74,1280*k,958,31,()=>{
      ctx.drawImage(imgs.site,x,y,k*1280,k*820);
      if(u>=.65){
        const name=u<2?'unfold'+Math.min(13,Math.floor(30*(u-.65))):'sail'+Math.min(15,Math.floor(30*(u-2)));
        ctx.drawImage(imgs[name],x+k*704,y,k*576,k*820);
      }
      const [px,py]=u<.65?go([491,414],'site',u/.57):go('site','route',(u-.92)/1.04);
      cursor(x+px*k,y+py*k,blue,u<2?u-.65:u-2,1.09);
    });
    center(cn?'daymark.html   /   本地交互示例':'daymark.html   /   Local interactive demo',960,49,31,1190,frost,480,'code',-.02);
  }
  function finale(t,cn){
    const u=t-51,v=out(u/.8);
    night(t,2);
    const a=out((u-.22)/.68),b=out((u-.63)/.63);
    light(934,459,813,'#345bfc',.31);
    group(960,434,1+.09*(1-v),0,()=>{
      app('codex',-304,-234,118);
      text('Codex',-163,-138,117,313,white,'left',640,'sans',-.062);
      text('+',163,-151,93,67,ice,'left',420);
      group(303,-173,1,(1-v)*1.5,()=>{
        for(let j=0;j<3;j++){
          const off=(1-v)*154;
          box(-57+j*(23+off)-off,-7-j*(23+off)+off,67,67,12,null,white,9);
        }
      });
      alpha(v,()=>center('Open Design',0,135+65*(1-v),226,1603,white,660,'sans',-.077));
      alpha(a,()=>center(cn?'为 Codex 打造的开源设计画布':'The open-source design canvas for Codex',0,284+(1-a)*54,cn?65:68,1580,frost,510,'sans',-.029));
      alpha(b,()=>{
        const y=440+40*(1-b);
        glass(-454,y-65,908,123,62,u<2.74?white:jade);
        center('github.com/ltsg123/open-design',0,y+10,42,804,ink,570,'code',-.038);
        cursor(...go([621,y+122],[396,y+12],(u-1.61)/1.03),blue,u-2.74,1.12);
      });
    });
  }
  // During a cut the next take is already running. Mask it into the frame
  // on the music cue, using a shape from the incoming or outgoing artwork.
  const takes=[
    [0,open],[5.98,command],[10.41,boards],[13,drag],[15.85,typography,'sun'],
    [21.5,layout,'right'],[25,comment,'left'],[28.94,revise],
    [35,analytics,'right'],[39.5,play,'disc'],[42.23,inspect,'sun'],
    [45,code,'up'],[48,site,'file'],[51,finale,'close']
  ];
  function paint(fn,t,cn){
    layer(()=>fn(t,cn));
  }
  function cut(t,cn,at,fn,coming,kind){
    const p=ramp(t,at-.21,at+.21);
    const slide=kind==='right'||kind==='left'||kind==='up';
    const sign=kind==='left'?-1:1;
    layer(()=>{
      if(slide)ctx.translate(kind==='up'?0:-sign*p*156,kind==='up'?-p*116:0);
      paint(fn,Math.min(t,at-.001),cn);
    });
    layer(()=>{
      if(slide){
        const vertical=kind==='up';
        const edge=(vertical?1080:1920)*(1-p);
        const x=sign<0?edge-1920:edge;
        const y=vertical?edge:0;
        ctx.beginPath();ctx.rect(vertical?0:x,y,1920,1080);ctx.clip();
        ctx.translate(vertical?0:sign*145*(1-p),vertical?94*(1-p):0);
        paint(coming,Math.max(t,at),cn);
        ctx.setTransform(1,0,0,1,0,0);
        if(vertical)line(0,y,1920,y,ice,11);
        else line(sign<0?x+1920:x,0,sign<0?x+1920:x,1080,sign<0?'#fdd1b7':ice,13);
      }else{
        const disc=kind==='disc',close=kind==='close',file=kind==='file';
        const x=file?937:disc?1391:close?1444:1501,y=file?847:disc?532:close?608:436;
        const r=1840*p;
        if(file)box(x-r,y-r*.67,r*2,r*1.34,30);
        else {ctx.beginPath();ctx.arc(x,y,Math.max(.1,r),0,tau)}
        ctx.clip();paint(coming,Math.max(t,at),cn);
        if(!file){
          ctx.strokeStyle=close?ice:'#ffab8c';ctx.lineWidth=9;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.stroke();
        }
      }
    });
  }
  window.draw=(t,cn)=>{
    const i=takes.findLastIndex(([at])=>t>=at);
    const trans=takes.findIndex(([at,,kind])=>kind&&Math.abs(t-at)<.21);
    if(trans<0)paint(takes[i][1],t,cn);
    else cut(t,cn,takes[trans][0],takes[trans-1][1],takes[trans][1],takes[trans][2]);
    return canvas.toDataURL('image/jpeg',.956).split(',')[1];
  };
};
