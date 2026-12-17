// An original, animated landing-page sketch for the illustrated workflow.
window.paintSail = function paintSail(ctx, t, dx=0, dy=0, orange=false) {
  ctx.save();
  ctx.beginPath();ctx.rect(0,0,1280,820);ctx.clip();
  const ink='#103745', red='#da3e24', paper='#fdf0d5', white='#fff9df';
  const range=(a,b,...colors)=>{
    const g=ctx.createLinearGradient(0,a,0,b);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  };
  function box(x,y,w,h,c,r=0){
    ctx.fillStyle=c;
    if(!r)ctx.fillRect(x,y,w,h);
    else {ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}
  }
  function draw(path,c,width=0){
    const p=new Path2D(path);
    if(width){ctx.strokeStyle=c;ctx.lineWidth=width;ctx.stroke(p)}
    else {ctx.fillStyle=c;ctx.fill(p)}
  }
  function disc(x,y,r,c){
    ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  }
  function label(txt,x,y,font,c=ink,ls=0){
    ctx.font=font;ctx.fillStyle=c;ctx.letterSpacing=ls+'px';ctx.fillText(txt,x,y);
  }
  function at(x,y,s,fn){
    ctx.save();ctx.translate(x,y);ctx.scale(s,s);fn();ctx.restore();
  }
  let seed=325;
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296);
  const serif='"Times New Roman",serif',sans='"Helvetica Neue",Arial,sans-serif';
  ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.globalCompositeOperation='source-over';
  // Sky and sun
  box(0,0,1280,820,paper);
  ctx.save();ctx.beginPath();ctx.rect(0,0,1280,713);ctx.clip();
  box(0,0,1280,460,range(83,457,'#faebd0','#f6bd89','#ffc382'));
  disc(853,309,146,range(163,440,'#ff7851','#f64921'));
  draw('M608 253h89q40-28 84-5l67 4-113 3zM827 230h120l117-5-34 6zM885 269h110l110-4-55 6zM617 286h128l58-4 55 5z', '#fff6da82');
  // Receding headlands
  draw('M310 385Q446 272 581 336L654 347Q676 349 748 378Q781 383 815 397Q866 399 914 436H310Z','#dfa16f');
  draw('M600 440L793 420Q811 405 878 395Q946 360 963 365L994 366L1027 348L1052 341L1091 310L1149 304L1280 211V450Z','#b77656');
  draw('M346 329L445 316Q556 335 582 363L633 368L671 389Q701 389 760 419L815 435H346Z','#649b9b');
  draw('M308 385L527 364L568 382L603 392L624 403L665 410L702 431L732 439H308Z','#297178');
  box(0,432,1280,315,range(432,711,'#309fa5','#1e8592','#005775'));
  for(let i=0;i<390;i++){
    const y=rand()*281, x=rand()*870+445;
    const k=y/281;
    const l=rand()*(60+k*60)+5;
    const drift=5*Math.sin(t*1.5+y/13+x)*k;
    box(x+drift,432+y,l,rand()*(1+k*3)+.5,i%3===1?'#a1e1cd47':'#09456549');
  }
  for(let i=0;i<108;i++){
    const h=rand()*278, k=h/278;
    const dim=rand()*(82+k*99), x=850+(rand()-.5)*(231+90*k)-dim*.5;
    box(x+Math.sin(t*2.5+h)*12,433+h,dim,1+rand()*3,i%3===1?'#ffb066ac':'#ffdd9dbd');
  }
  draw('M900 442L953 409L993 405L1019 385L1074 342L1143 304L1201 292L1280 283V447Z','#357a7f');
  // Coastal village
  function cypress(x,y,h){
    at(x,y,h/50,()=>{
      draw('M-1 0Q-10-13 0-50Q7-19 2 0Z',ink);
      draw('M-4-14Q-4-29 0-46L-1-14Z','#216858');
    });
  }
  function cottage(x,y,s){
    at(x,y,s,()=>{
      box(0,-20,28,21,white);box(19,-20,9,21,'#e9a361');
      draw('M-4-20L3-28H23L31-20Z',red);
      box(4,-13,4,6,ink);box(12,-12,4,12,ink);
    });
  }
  for(let i=0;i<9;i++){
    const x=998+i*26,y=422-i*9;
    cypress(x+12,y,27+rand()*48);
    cottage(x,y,rand()*.45+.55);
  }
  // Lighthouse and the foreground point
  at(1153,357,1,()=>{
    draw('M-28 0L-15-129H15L28 0Z',white);
    draw('M-3 0L2-129H15L28 0Z','#eaa15f');
    draw('M-22-63L-19-93H19L22-63Z',red);
    box(-8,-55,6,13,ink);box(-6,-117,5,11,ink);
    box(-24,-133,48,8,ink);box(-15,-157,30,25,ink);
    box(-11,-154,9,16,'#ffbd60');box(1,-154,9,16,'#fb7d40');
    draw('M-20-157L0-175L20-157Z',red);
    draw('M0-182v14M-24-132v-11h48v11M-18-132v-11M18-132v-11',ink,2);
  });
  cottage(1094,361,1.39);cypress(1220,364,98);cypress(1246,379,113);
  draw('M923 468L949 452L979 447L992 424L1049 405L1087 370L1111 353L1149 348L1160 343L1208 346L1220 337L1280 314V503L1188 498L1074 476Z','#164859');
  draw('M984 437L1015 411L1051 397L1101 358L1150 341L1219 340L1280 312V369L1170 386L1092 415Z','#2b645f');
  draw('M926 466L970 450L992 424L1027 420L1058 392L1111 367L1061 415L1044 419L1019 448L989 454L971 466ZM1127 393L1150 365L1192 351L1158 373L1149 390Z','#e7975d');
  draw('M897 469L998 464L1068 477L1024 490L1051 481ZM1104 492l118-10 58 22-66-15Z',white);
  draw('M1126 512L1178 503L1218 511L1279 503V523ZM971 457L1016 460L1110 488L1014 469Z','#0a4356');
  // A little sloop in the distance.
  at(688,470,.8,()=>{
    draw('M0 0L22-53V-2ZM26-1V-48L42-3Z',white);
    draw('M-4 2L47 1L40 6H4Z',ink);
  });
  const sin=Math.sin;
  for(let i=0;i<5;i++){
    at(682+i*36+Math.sin(t*.2)*24,239-i*16+sin(t+i*1.75)*6,i%2?.74:1,()=>{
      ctx.rotate(-.15+sin(t*.68+i*5)*.2);
      const f=7+sin(t*2.4+i*4)*4;
      draw('M-18 -'+f+'Q-6 -3 0 0Q5 -7 18 -7Q6 -4 0 4Q-9 -3 -18 -'+f,ink);
    });
  }
  // Flag, cream jib and lacquered orange mainsail
  at(837+sin(t*.85)*6,587+sin(t*1.31)*2,1,()=>{
    ctx.rotate(sin(t*1.27)*.025);
    draw('M-91-7L0-217L83-6M0-223V-5',ink,2);
    draw('M2-211Q39-104 83-27L4-30Z',white);
    draw('M1-204L26-53L80-29L5-30Z','#f8c074');
    draw('M-5-209Q-55-135-102-29Q-61-37-6-31Z','#d73820');
    draw('M-9-191L-75-43L-97-35Q-58-115-9-191Z','#ff6531');
    draw('M-6-62Q-44-67-86-60L-91-49Q-52-57-6-51ZM-6-81Q-35-84-77-79L-79-75Q-40-79-6-77Z',paper);
    draw('M-6-198L-14-33M-8-33L-100-30','#ffab65',1.5);
    draw('M-1-222L-44-216L-1-210Z',red);
    draw('M-50-10L-34-23L13-22L39-9Z',white);
    box(-30,-19,23,6,ink);box(3,-19,8,6,ink);
    draw('M-97-13Q-2-6 101-19L80 0H-81Z',ink);
    draw('M-96-13Q16-8 104-21L101-17Q10-4-96-9Z',white);
    draw('M-81-1H80L73 3H-76Z',red);
    draw('M-130 0Q-89 6-37 5L-112 8L-97 5ZM31 6Q91 3 156-9Q123-3 121 0L153-2L126 3Z',white);
  });
  for(let i=0;i<32;i++){
    const y=rand()*96;
    box(820+rand()*85-56+sin(t*2.4+y)*11,594+y,rand()*40+6,rand()*3+.6,i%4===0?'#ffdaa5c6':'#e6593196');
  }
  const fog=ctx.createLinearGradient(382,0,700,0);
  fog.addColorStop(0,paper);fog.addColorStop(.54,'#fdf0d5ce');fog.addColorStop(1,'#fdf0d500');
  box(0,0,1280,713,fog);
  // Sea foam and rocks
  draw('M0 637L89 607L131 611L166 596L218 601L277 631L356 642L382 655L519 664L649 689L755 697L406 718H0Z','#37807e');
  for(let i=0;i<14;i++)cypress(3+i*37,649+i*4,48+rand()*46);
  draw('M0 604L86 614L189 623L333 655L427 682L568 688L684 703L930 721H0Z','#185365');
  draw('M0 634L81 629L164 637L326 678L375 677L423 697L509 706L551 724H0ZM1003 715L1066 695L1092 693L1123 672L1150 677L1217 633L1250 606L1280 605V723Z',ink);
  draw('M951 695L1094 674L1007 694L1048 697L1017 700ZM1084 649L1202 632L1168 643L1111 650Z',white);
  ctx.restore();
  // A tiny cached grain tile keeps the ink texture steady as the scene moves.
  if(!paintSail.grain){
    const tile=document.createElement('canvas');tile.width=tile.height=167;
    const c=tile.getContext('2d'),px=c.createImageData(167,167);
    for(let i=0;i<px.data.length;i+=4){
      const v=rand()>.5?255:0;
      px.data[i]=px.data[i+1]=px.data[i+2]=v;
      px.data[i+3]=rand()*13;
    }
    c.putImageData(px,0,0);paintSail.grain=tile;
  }
  box(0,0,1280,820,ctx.createPattern(paintSail.grain,'repeat'));
  at(84,52,1,()=>{
    disc(0,0,17,red);
    draw('M-21 4H20L14 10H-16Z',ink);draw('M-12 1L1-20V1ZM4-14L15 1H4Z',white);
  });
  label('Marea',113,64,'600 36px '+serif,ink,-1.9);
  label('The voyage',698,58,'500 17px '+sans);
  label('Our boats',848,58,'500 17px '+sans);
  box(1046,29,168,46,ink,25);label('Plan your trip  ↗',1069,58,'500 17px '+sans,white);
  box(66,100,1148,1,ink+'70');
  label('JAPAN    /    SETO INLAND SEA',66,156,'bold 13px Menlo, monospace',ink,1.05);
  label('Six days',61+dx,277+dy,'134px '+serif,ink,-4.2);
  label('at sea.',63+dx,383+dy,'italic 139px '+serif,ink,-7.2);
  label('Follow the wind from island to island.',67,436,'21px '+sans,ink,-.52);
  label('A slow voyage across the inland sea.',67,464,'21px '+sans,ink,-.52);
  box(66,505,211,56,orange?'#ce441b':ink,28);
  label('View the route',90,539,'600 17px '+sans,white,-.45);
  draw('M233 540L246 527M233 527H246V540',white,2);
  box(66,752,25,25,'#ef6d40',30);disc(78.5,764.5,4,paper);
  label('Onomichi',112,776,'32px '+serif,ink,-1.4);
  draw('M254 766H361M349 757L361 766L349 775',ink,1.7);
  label('Takamatsu',387,776,'32px '+serif,ink,-1.4);
  label('06 DAYS      /      62 NM',954,771,'bold 15px Menlo, monospace',ink,1.62);
  ctx.restore();
};
