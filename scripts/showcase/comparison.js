// The left-hand example is a drawing, never a model output. Its four UI details
// are clean controls from the desktop app. Daymark is filmed in Open Design.
window.prepare=async(names,points)=>{
  const {imgs,canvas,ctx,ink,red,blue,white,ivory,clamp,mix,ease,out,layer,group,box,circle,line,shadow,text,center,mark,app,cursor,frame,lens,point,go,control,check,selection,background,type,letterbox,mast,openHeader,illustration}=await window.createStage(names,points);
  function hero(t,cn){
    background(t);
    const a=out(t/.86),b=ease((t-3.6)/.61);
    const u=1-a;
    group(480,189+u*18,1-u*.1,0,()=>{
      app('claude',-376,-89,105);
      text('Claude Design',-243,0,104,619,ink,'left',550,'serif',-.063);
    });
    group(1440,189+u*18,1-u*.1,0,()=>{
      mark(-377,-88,100);text('Open Design',-253,-1,99,603,ink,'left',660,'sans',-.065);
    });
    for(const i of [0,1]){
      const x=i?1440:480;
      group(x,570+u*105+Math.sin(t*1.6+i)*9-70*b,.95+.05*a+.08*b,(i?1:-1)*(.025+u*.08+.009*Math.cos(t*1.7)),()=>{
        shadow(-410,-273,820,546,23,white,53);
        if(!i){
          illustration(t,-400,-263,800,526,640,410,1247,0,0,false,true,15);
          control('line',-277,190,554,19);
          cursor(-142+68*a,-112+47*a,red,t-1.02,1.1);
        }else{
          lens('web',-400,-263,800,526,720,515,1087,15);
          shadow(-205,171,479,96,24,white,22);
          app('codex',-179,190,59);
          text(cn?'让 Codex 改这里':'Ask Codex to edit',-102,233,36,316,ink,'left',590);
          cursor(-257+14*a,43+19*a,blue,t-1.99,1.08);
        }
      });
    }
    letterbox(cn?'用惯了 Claude Design？在 Codex 里试试。':'Use Claude Design? Try this in Codex.',957+20*u,cn);
  }
  function brief(t,cn){
    background(t);
    const r=out((t-4)/.79),end=ease((t-7.55)/.49);
    const msg1=cn?'做一个海岛旅行网站。':'Design an island sailing site.';
    const msg2=cn?'点一下按钮，就能看六天航线。':'One click should show the six-day route.';
    const v=clamp((t-4.28)/1.9);
    for(let i=0;i<2;i++){
      const x=i?1440:480;
      group(x,795+140*(1-r)+200*end,1,i?.042:-.042,()=>{
        shadow(-412,-213,824,526,28);
        if(i)lens('web',-412,-213,824,526,720,520,1053,28);
        else illustration(t,-412,-213,824,526,640,410,1280);
      });
    }
    group(960,430-120*end,1-.12*(1-r),0,()=>{
      for(let i=0;i<2;i++){
        const x=i?410:-410;
        app(i?'codex':'claude',x-150,-318,91);
        text(i?'Codex':'Claude',x-37,-239,75,254,ink,'left',i?640:560,i?'sans':'serif');
        line(x,-191,x,-165,i?blue:red,3);circle(x,-191,7,i?blue:red);
      }
      shadow(-728,-161,1456,346,46,white,60);
      text(type(msg1,v*2),-653,-42,cn?77:73,1285);
      text(type(msg2,2*v-1),-653,55,cn?70:68,1188);
      const tag=cn?'需求示意':'Illustrative prompt';
      text(tag,-651,143,31,497,'#68727d','left',450);
      circle(617,86,58,ink);
      line(617,111,617,61,white,6);line(617,61,596,83,white,6);line(617,61,638,83,white,6);
      const [u,w]=go([375,192],[617,86],(t-5.92)/1.02);
      cursor(u,w,blue,t-7,1.2);
    });
  }
  function draft(t,cn){
    background(t);mast(cn);
    const first=t<16;
    const intro=out((t-8)/.77);
    const z=ease((t-10.96)/1.33);
    const zoom=ease((t-15.49)/1.37);
    const y=229+60*(1-intro)-63*z,h=558+157*z;
    const x=49,w=862;
    const a=Math.round(16*clamp((t-12.45)/1.34));
    const dx=points['move'+a].x-points.move0.x,dy=points['move'+a].y-points.move0.y;
    const focused=t>=12.24&&t<16.29;
    const picked=t>=16.29;
    shadow(x,y,w,h,24);shadow(x+960,y,w,h,24);
    const left=illustration(t,x,y,w,h,mix(640,333,z)-105*zoom,mix(410,296,z)+256*zoom,
        1280-553*z-188*zoom,dx,dy,false,focused);
    if(t<11.58){
      const v=out((t-9.13)/.48)*(1-ease((t-11.04)/.46));
      group(480,791+35*(1-v),.7+.3*v,0,()=>{ctx.globalAlpha=v;control('line',-336,-25,672,22)});
      group(672,192,1,0,()=>{ctx.globalAlpha=v;control('tools',-163,-24,326,18)});
    }
    if(focused){
      const [p,q]=left(62+dx,179+dy);
      control('bar',Math.min(190,Math.max(75,p-29)),q-84,670,17);
    }
    const step=t-16;
    const name=t<12.24?'web':t<13.95?'move'+a:t<16.29?'moved':step<1.08?'selection':
      step<2.55?'type'+Math.floor(8*clamp((step-1.08)/1.21)):step<3.55?'check':'send';
    const right=lens(name,x+960,y,w,h,720-231*z-56*zoom,476-68*z+245*zoom,1170-563*z-179*zoom);
    if(t<9.58){
      for(const [i,c] of [[0,red],[1,blue]]){
        const v=ease((t-8.22-i*.09)/1.16);
        frame(x+960*i,y,w,h,24,()=>{
          const xx=x+960*i,yy=y;
          const edge=xx+w*v;
          box(edge,yy,w*(1-v),h,0,ivory);
          if(v<1)frame(edge,yy,w*(1-v),h,0,()=>{
            box(xx+47,yy+46,135,21,9,c+'55');
            for(let j=0;j<3;j++)box(xx+470+114*j,yy+47,86,17,8,c+'26');
            for(let j=0;j<4;j++)box(xx+47,yy+[144,207,299,322][j],[257,312,205,186][j],j<2?48:13,8,c+'24');
            box(xx+47,yy+370,166,45,22,c+'48');
            circle(xx+640,yy+198,101,c+'35');
            line(xx+373,yy+298,xx+568,yy+210,c+'39',4);
            line(xx+568,yy+210,xx+842,yy+345,c+'39',4);
            line(xx+48,yy+488,xx+802,yy+488,c+'33',3);
          });
          line(edge,yy,edge,yy+h,c,6);
        });
      }
    }
    if(t<15.98){
      const p=t>=12.24?left(193+dx,250+dy):left(...go([538,368],[193,250],(t-11.22)/1));
      const q=t>=12.24?point('move'+a):go([708,448],'move0',(t-11.25)/.96);
      const [tx,ty]=left(165,528);
      const progress=ease((t-14.96)/1.22);
      cursor(mix(p[0],tx,progress),mix(p[1],ty,progress),red,t-12.25,.97);
      cursor(...right(...go(q,'pin',progress)),blue,t-12.25,.97);
    }else{
      const [l,b]=left(66,505);
      const [r,d]=left(277,561);
      if(picked){
        selection(l,b,r-l,d-b,red);
        if(step<1.08){
          control('bar',92,b-90,679);
          cursor(...go([l+151,b+23],[704,b-76],(step-.28)/.74),red,step-.29);
        }else{
          const enter=out((step-1.08)/.28);
          const xx=187,yy=611+22*(1-enter);
          circle(l+96,b+12,21,red);center('1',l+96,b+21,24,30,white);
          shadow(xx,yy,641,209,25,white,38);
          const msg=cn?['只把按钮改成橙色，','标题位置别动。']:['Make the button orange.','Keep my title in place.'];
          text(type(msg[0],(step-1.08)*1.54),xx+28,yy+54,34,585);
          text(type(msg[1],(step-1.76)*1.63),xx+28,yy+99,34,585);
          line(xx+25,yy+122,xx+610,yy+122,'#e7e8e8');
          const img=imgs['control-feedback'];
          ctx.drawImage(img,xx+24,yy+136,585,66.65);
          if(step>=3.54)check(xx+47,yy+169,20,red);
          if(step>2.48)cursor(...go([xx+387,yy+95],[xx+47,yy+169],(step-2.58)/.88),red,step-3.54,.86);
        }
      }else cursor((l+r)/2,(b+d)/2,red,step-.29);
      const pt=step<1.08?go('pin','selection',(step-.28)/.74):step<2.58?null:
        step<3.54?go('type8','check',(step-2.58)/.88):go('check','send',(step-3.57)/.69);
      if(pt)cursor(...right(...pt),blue,step<1.08?step-.29:step-3.54,.88);
    }
    const title=cn?(t<12?'说出需求，打开画布。':first?'自己上手，把标题往右拖。':'选中按钮，把批注发回对话。'):
      (t<12?'From the chat to an editable canvas.':first?'Drag the headline into place.':'Pin the change to the button.');
    letterbox(title,987,cn);
  }
  function agree(t,cn){
    background(t);mast(cn,true);
    const u=out((t-20)/.54);
    for(let i=0;i<2;i++){
      const x=480+960*i;
      group(x,450,1-.09*(1-u),0,()=>{
        shadow(-393,-194,786,343,33);
        const msg=cn?['只把按钮改成橙色，','标题位置别动。']:['Make the button orange.','Keep my title in place.'];
        text(msg[0],-349,-99,57,711);text(msg[1],-349,-25,57,711);
        line(-348,15,348,15,'#dfe0e3');
        if(!i){
          if(cn)ctx.drawImage(imgs['control-feedback'],-349,42,698,79.5);
          else text('Send to Claude',-272,101,49,565);
          check(-321,82,24,red);
        }else{
          check(-321,82,24,blue);text(cn?'发送给 AI':'Send to AI',-272,101,49,356);
          box(111,37,242,89,17,ink);
          center(cn?'留言并发给 AI':'Post and send',232,94,32,216,white);
          cursor(...go([146,130],[247,87],(t-20)/.38),blue,t-20.4,.93);
        }
      });
      const a=out((t-20.31-i*.1)/.66),color=i?blue:red;
      line(x,606,x,606+129*a,color,4);circle(x,606+129*a,11,color);
      group(x,824+47*(1-a),.94+.06*a,0,()=>{
        ctx.globalAlpha=a;
        app(i?'codex':'claude',-174,-46,84);
        text(i?'Codex':'Claude',-62,20,74,272,ink,'left',560,i?'sans':'serif');
      });
    }
    center(cn?'消息流向示意':'Illustrated message flow',960,1021,32,720,'#39485c',500);
  }
  function edit(t,cn){
    const u=t-22,apply=out((t-24.25)/.42),compare=out((t-25.87)/.63);
    openHeader(cn?(compare?'对比两版，确认标题没动。':'Codex 收到批注，只改按钮。'):
      (compare?'Check the two versions.':'Codex edits just the button.'),
      cn?'对话示意   /   画布由 Codex app-server 加载，脚本通过 MCP 读写画板。':'Scripted chat   /   The Codex app-server loads the canvas and runs the scripted MCP calls.',cn);
    box(58,161,579,810,30,white);
    app('codex',101,210,66);text('Codex',184,264,55,235);
    text(cn?'对话示意':'Scripted chat',590,256,27,207,'#55617b','right',500);
    const reveal=out(u/.62);
    group(96,342+56*(1-reveal),1,0,()=>{
      ctx.globalAlpha=reveal;
      box(0,0,501,165,28,'#e8edfc');
      text(cn?'只把按钮改成橙色，':'Make the button orange.',26,64,40,446);
      text(cn?'标题位置别动。':'Keep my title in place.',26,121,40,446);
    });
    for(const [start,done,yy,s] of [[.54,1.17,588,'get_canvas_feedback'],[1.19,1.72,661,'read_artboard'],[1.72,2.25,734,'update_artboard']]){
      if(u<start)continue;
      if(u>done)check(124,yy-12,21,'#147650');
      else {
        ctx.strokeStyle=blue;ctx.lineWidth=5;ctx.beginPath();ctx.arc(124,yy-12,17,u*9,u*9+4.75);ctx.stroke();
      }
      text(s,165,yy,33,404,u>done?'#155947':blue,'left',500,'code',-.025);
    }
    if(apply){
      group(100,835+37*(1-apply),1,0,()=>{
        ctx.globalAlpha=apply;
        text(cn?'按钮已改为橙色，':'The button is orange.',0,0,39,475);
        text(cn?'标题位置保留。':'Your title stayed in place.',0,56,39,475);
      });
    }
    const z=ease((u-.3)/1.35);
    const map=lens('pin',661,161,1200,810,530-60*z,458+14*z,875-z*174);
    const [x,y]=map(333,621);
    if(apply){
      frame(661,161,1200*apply,810,0,()=>lens('webafter',661,161,1200,810,470,472,701));
      if(apply<.99)line(661+1200*apply,161,661+1200*apply,971,white,6);
      const glow=ease((u-2.25)/.25)*(1-ease((u-3.35)/.42));
      layer(()=>{ctx.globalAlpha=glow;box(x-171,y-62,342,124,62,null,'#f77921',7)});
    }
    if(compare){
      const yy=161+(1-compare)*829;
      frame(661,161,1200,810,30,()=>{
        box(661,yy,1200,810,30,white);
        text(cn?'版本历史':'Version history',726,yy+104,52,610);
        text('v6    →    v7',1788,yy+99,32,285,blue,'right',600,'code');
        lens('compare',695,yy+155,1132,490,720,590,602,10);
        check(743,yy+737,20,'#147650');
        text(cn?'已保留手动调整的标题位置':'Your headline stayed in place.',782,yy+750,36,942,'#155947');
      });
    }
  }
  function handoff(t,cn){
    background(t);mast(cn,true);
    const u=t-28;
    for(let i=0;i<2;i++){
      const x=480+i*960;
      const color=i?blue:red;
      const v=out((u-.2-i*.08)/.61);
      const k=out((u-.91-.2*i)/.44);
      const y=336-35*v;
      group(x,y,.83+.17*v,i?.031:-.031,()=>{
        shadow(-263,-133,526,290,16);
        if(i)lens('webafter',-263,-133,526,290,720,518,1066,16);
        else illustration(t,-263,-133,526,290,640,410,1280,94,13,true, false,16);
      });
      const bottom=466+174*ease(u/.9);
      layer(()=>{
        ctx.setLineDash([5,9]);ctx.lineDashOffset=-t*25;
        line(x,466,x,bottom,color,4);
      });
      circle(x,bottom,9,color);
      group(x,529,.5+.5*v,(1-v)*.55,()=>{
        circle(0,0,44,color);center('</>',0,12,34,70,white,600,'code',-.07);
      });
      group(x,731+58*(1-k),.9+.1*k,0,()=>{
        ctx.globalAlpha=k;
        const xx=i?-195:-275;
        app(i?'codex':'claude',xx,-62,110);
        text(i?'Codex':'Claude Code',xx+134,31,i?96:86,i?298:478,ink,'left',610,i?'sans':'serif',-.06);
      });
    }
    const b=out((u-1.28)/.65);
    if(b){
      group(960,928+56*(1-b),1,0,()=>{
        ctx.globalAlpha=b;
        shadow(-748,-80,1496,152,37,white,38);
        text(cn?'按定稿写成网页，点按钮展开六天行程。':'Build the page. Make the button open the six-day trip.',-690,19,cn?57:56,1228,ink,'left',530);
        circle(649,-4,46,ink);line(649,-23,649,18,white,5);line(648,-24,631,-6,white,5);line(648,-24,665,-6,white,5);
        cursor(...go([396,42],[653,-8],(u-2.31)/.97),blue,u-3.32);
      });
    }
  }
  function demo(t,cn){
    const u=t-32,p=ease((u-1.1)/1.3);
    box(0,0,1920,1080,0,'#111827');
    app('codex',52,33,60);text('Codex',132,81,47,170,white,'left',600);
    text('+',293,78,39,32,'#c2cbed');mark(341,39,47,white);
    text('Open Design',402,79,44,304,white);
    text('daymark.html',960,78,34,446,'#e6eafb','center',460,'code');
    text(cn?'在浏览器里试用六天航线':'Try the route in the browser',1860,79,41,627,white,'right',520);
    const k=1.22+.135*p;
    const x=960-640*k,y=556-407*k;
    frame(x,127,1280*k,864,24,()=>{
      box(55,127,1810,864,0,'#202b42');
      ctx.drawImage(imgs.site,x,y,k*1280,k*820);
      if(u>=.78){
        const name=u<2.52?'unfold'+Math.min(13,Math.floor(30*(u-.78))):'sail'+Math.min(15,Math.floor(30*(u-2.52)));
        ctx.drawImage(imgs[name],x+k*704,y,k*576,k*820);
      }
      const [px,py]=u<.78?go([426,426],'site',(u-.04)/.69):go('site','route',(u-1.17)/1.29);
      cursor(x+px*k,y+py*k,ink,u<2.52?u-.78:u-2.52,1.06);
    });
    center(cn?'本地交互示例   ·   基于确认后的画板实现':'Local demo built from the approved artboard',960,1051,31,1280,'#d1daf4',470);
  }
  function outro(t,cn){
    const u=t-36,z=out(u/.81);
    const g=ctx.createLinearGradient(0,0,1920,1080);g.addColorStop(0,ivory);g.addColorStop(1,'#d9e4ff');box(0,0,1920,1080,0,g);
    for(const side of [-1,1]){
      layer(()=>{
        ctx.translate(side<0?-260:2180,1130);
        ctx.rotate(-side*(.2+.12*Math.sin(u*.9)));
        ctx.strokeStyle=side<0?'#c9573028':'#2450c025';ctx.lineWidth=1.4;
        for(let j=0;j<23;j++){
          ctx.beginPath();ctx.ellipse(0,0,590+j*17,530-j*6,side*j*.032,0,Math.PI*2);ctx.stroke();
        }
      });
    }
    group(960,383+(1-z)*98,.88+.12*z,0,()=>{
      app('codex',-319,-195,116);text('Codex',-170,-94,107,320,ink,'left',640,'sans',-.065);
      text('+',163,-105,80,69,'#6c7a99');mark(263,-190,102);
      center('Open Design',0,165,221,1598,ink,650,'sans',-.078);
      center(cn?'在 Codex 里，把设计做成能点的网页。':'From canvas to working site, inside Codex.',0,313,cn?64:70,1640,ink,510,'sans',-.032);
    });
    const v=out((u-.55)/.52);
    group(960,877+71*(1-v),1,0,()=>{
      ctx.globalAlpha=v;
      box(-442,-60,884,120,60,u>2.42?blue:ink);
      center('github.com/ltsg123/open-design',0,16,41,760,white,490,'code',-.027);
      cursor(...go([639,174],[395,7],(u-1.25)/1.12),blue,u-2.42,1.21);
    });
  }
  window.draw=(t,cn)=>{
    ctx.save();
    if(t<4)hero(t,cn);
    else if(t<8)brief(t,cn);
    else if(t<20)draft(t,cn);
    else if(t<22)agree(t,cn);
    else if(t<28)edit(t,cn);
    else if(t<32)handoff(t,cn);
    else if(t<36)demo(t,cn);
    else outro(t,cn);
    for(const [at,color] of [[4,'#f8d8b4'],[8,'#e7f0ff'],[20,ivory],[22,'#375fea'],[28,'#dce8ff'],[32,'#15213c'],[36,'#d8e4ff']]){
      const v=(t-at+.205)/.41;
      if(v>0&&v<1){
        const x=4320*ease(v)-2150;
        box(x,0,2135,1080,0,color);
      }
    }
    ctx.restore();
    return canvas.toDataURL('image/jpeg',.958).split(',')[1];
  };
};
