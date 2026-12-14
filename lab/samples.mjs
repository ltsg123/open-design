// Offline fixtures. Visible text is editable HTML. Artwork is inline vector data.
function board(title, width, height, css, body, tweaks = []) {
  return {
    title, width, height, kind: 'fixed', tweaks,
    html: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
      *{box-sizing:border-box}body,h1,h2,h3,p{margin:0}body{background:#fff9e9;color:#143753;font-family:"Helvetica Neue","PingFang SC",sans-serif}
      body>svg{display:block}small{font-size:10px;letter-spacing:2px;font-weight:700}
      ${css}</style></head><body>${body}</body></html>`,
  };
}

const accent = {key:'accent',label:'点缀色',editor:'color',default:'#fa5529', options:['#fa5529','#ed9952','#da3664','#324ed0']};
const sail = `<path fill="#fff9da" d="M0 0L25 -50V-2ZM28 -40L43 -2L28 -3Z"/><path fill="#132e51" d="M-3 3H48L40 10H5Z"/>`;
const sea = `<svg viewBox="0 0 420 355" width="420" height="355" xmlns="http://www.w3.org/2000/svg">
  <rect width="420" height="355" fill="#97dce6"/>
  <circle cx="263" cy="102" r="56" fill="var(--accent)"/>
  <g fill="#fff7df"><path d="M0 50h21q12-22 31-7q10-8 19 4q22-7 31 6H0M303 91q14-10 27-6q22-27 47-6q23-6 43 4v10H290M58 102q7-6 24-5q14-16 29-6q11-2 17 6q16 0 22 6Z"/></g>
  <path fill="#608fb3" d="M0 164Q44 126 79 142Q95 146 128 131Q146 122 174 143L186 145Q205 150 222 138Q244 124 267 143Q281 151 323 130Q344 111 384 130L420 115V190H0Z"/>
  <path d="M0 113Q36 110 56 137Q83 137 130 161Q154 152 190 169L0 189ZM245 172Q269 163 301 157Q332 140 346 142Q386 119 420 129V190Z" fill="#197275"/>
  <rect y="171" width="420" height="184" fill="#1768ac"/>
  <path d="M0 174L200 172L101 177L186 182L35 187L320 196L96 202L0 218ZM420 182L302 183L407 188L323 192L420 196ZM22 245L288 229L105 247L366 252L86 266Z" fill="#25b8bb"/>
  <path d="M253 171L297 172L263 175L280 177L211 177L249 174L217 172ZM121 211L262 206L222 211L261 212ZM257 239L356 236L297 241ZM310 201L415 204L360 206Z" fill="#fff2bf"/>
  <path fill="#0f4e60" d="M420 128Q398 120 375 142Q349 129 324 167L287 177H420ZM0 108Q32 120 49 167Q82 157 112 179L0 197Z"/>
  <g transform="translate(370 133)"><path d="M-10 10L-6 -28H6L10 10Z" fill="#fffbea"/><path d="M-8 -10H8L7 -19H-7ZM-10 -29H10L5 -37H-5Z" fill="#f54829"/><path d="M-6 -29V-33H6V-29Z" fill="#263c55"/></g>
  <g transform="translate(219 229) scale(1.33)">${sail}</g>
  <g transform="translate(155 194) scale(.39)">${sail}</g>
  <path d="M240 249L285 250L256 253L268 256H237L251 254L235 253Z" fill="#102f73"/>
  <g fill="none" stroke="#112c51" stroke-width="2"><path d="M137 44q9-1 14 7q3-9 15-11M123 66q7-2 11 4q4-8 10-8M173 55q6-1 8 3q2-6 10-7"/></g>
  <path fill="#123b51" d="M0 241L10 226L30 233L44 226L71 242L90 247L107 261L127 264L167 304L204 309L229 327L280 337L320 321L343 311L359 290L384 283L405 260L420 259V355H0Z"/>
  <path fill="#098480" d="M0 283q25-29 52-11q28-10 33 3q21-4 36 20q32 0 47 36q30-1 52 24H0ZM344 355Q322 321 364 321Q372 297 389 311Q392 287 420 286V355Z"/>
  ${[[20,295,1],[104,330,.84],[368,336,.8],[401,291,.62],[59,254,.69],[143,349,.48]].map(([x,y,s])=>`<g transform="translate(${x} ${y})scale(${s})"><path d="M1 -19Q8 -48 42 -49Q34 -19 1 -19M2 -23Q-14 -51 -36 -38Q-25 -15 2 -23" fill="#122f45"/><circle r="23" fill="#ff8635"/><circle cx="-4" cy="3" r="19" fill="#fc592a"/><path d="M-8 -17L3 -22L10 -18L1 -14Z" fill="#376947"/></g>`).join('')}
</svg>`;
const poster = board('01 · 海岛旅行海报',420,536,`
  h1{font:italic 79px/.96 "Times New Roman",serif;letter-spacing:-4px;margin:6px 20px 15px}
  header,footer{display:flex;align-items:center;justify-content:space-between;padding:0 23px}
  header{margin-top:23px;height:25px}header b{font-size:17px;letter-spacing:4px}
  footer{font-size:11px;font-weight:650;letter-spacing:1.25px;height:36px}footer i{color:var(--accent)}
  svg{width:100%}
`,`<header><b>濑户内海</b><small>JAPAN &nbsp; / &nbsp; 01</small></header><h1>Setouchi</h1>${sea}
<footer><span>海岛漫游计划</span><i>✳</i><span>ISLAND JOURNAL</span></footer>`,[accent]);

const map = `<svg width="370" height="163" viewBox="0 0 370 163" xmlns="http://www.w3.org/2000/svg">
  <rect width="370" height="163" fill="#c1e6e7"/>
  <g fill="#68a79a"><path d="M0 0H126L115 23L87 29L80 52L48 55L44 68L24 65L19 91L0 95Z"/>
  <path d="M263 0L275 13L310 8L300 39L317 45L338 37L332 51L357 74L370 68V0Z"/>
  <path d="M88 102L121 83L124 58L139 54L164 70L159 83L135 95L150 108L134 117L107 103Z"/>
  <path d="M182 58L212 31L243 45L239 71L198 77Z"/>
  <path d="M190 163L197 143L222 134L230 113L258 119L275 89L297 85L309 102L317 128L351 132L370 112V163Z"/>
  <path d="M26 116L49 105L74 121L58 130L40 126Z M174 87l15 -7l6 10l-13 10ZM260 51l5 -8l6 9l-10 8Z"/></g>
  <g fill="#347f75"><path d="M0 0H92L61 19L55 36L21 37L0 55Z M284 163L313 138L328 144L345 132L370 140V163Z M214 163L229 139L257 129L278 143L264 163Z M191 53L214 39L226 46L211 60L194 64Z"/></g>
  <path d="M281 113Q245 124 183 116T121 87Q136 13 213 54" fill="none" stroke="#154269" stroke-width="2" stroke-dasharray="5 4"/>
  ${[[281,113],[121,87],[213,54]].map(([cx,cy])=>`<circle cx="${cx}" cy="${cy}" r="6.7" fill="var(--accent)" stroke="#fff9e9" stroke-width="3"/>`).join('')}
  <g fill="#133a55" font-size="12" font-weight="700"><text x="294" y="116">高松</text><text x="84" y="76">直岛</text><text x="227" y="40">丰岛</text></g>
  <g transform="translate(55 132)scale(.4)">${sail}</g>
</svg>`;
const ticket = board('02 · 跳岛路线',420,536,`
  header,footer,article{display:flex;align-items:center;justify-content:space-between}
  header{background:#153652;color:#fff8e9;padding:15px 24px}
  header b{color:#ff7540;font-size:17px}h2{font-size:31px;letter-spacing:1px;margin:19px 25px 4px}
  p{font:italic 18px Georgia,serif;margin:0 25px 16px}svg{margin:0 25px}
  article{height:54px;margin:0 25px;border-bottom:1px solid #d6d6c4;font-size:14px}article b{font:22px Georgia,serif;letter-spacing:.25px}
  article span{margin-left:22px;font-weight:600;flex:1}article em{color:#577181;font:11px monospace;letter-spacing:1px}
  footer{margin:17px 25px}footer i{width:103px;height:20px;background:repeating-linear-gradient(to right,#143653 0px 2px,transparent 2px 4px,#143653 4px 5px,transparent 5px 6px,#143653 6px 10px,transparent 10px 13px)}
`,`<header><small>SETOUCHI &nbsp; / &nbsp; DAY PASS</small><b>✳</b></header>
<h2>濑户内 · 一日跳岛</h2><p>Three islands, one day.</p>${map}
<article><b>08:10</b><span>高松港出发</span><em>TAKAMATSU</em></article>
<article><b>09:00</b><span>直岛美术馆</span><em>NAOSHIMA</em></article>
<article><b>14:30</b><span>丰岛骑行</span><em>TESHIMA</em></article>
<footer><small>NO. &nbsp; ST–0608</small><i></i></footer>`,[accent]);

const player = board('播放器 · PLAY 试播',480,570,`
  body{background:#151725;padding:34px;color:#fff}header,footer{display:flex;justify-content:space-between;align-items:center}
  article{border-radius:var(--radius);margin:30px 0;background:repeating-radial-gradient(circle at 50% 110%,#292935 0 7px,var(--accent) 8px 11px);height:260px;position:relative;overflow:hidden}
  article i{position:absolute;top:45px;left:50%;transform:translateX(-50%);width:72px;height:72px;background:#ffb470;border-radius:50%}
  h1{font-size:32px;margin-bottom:9px}p{color:#c2c0dd;font-size:16px}
  section{height:5px;margin:26px 0 14px;border-radius:3px;background:linear-gradient(90deg,var(--accent) 0 32%,#ffffff40 32%)}
  button{border:none;font-size:15px;background:var(--accent);font-weight:bold;color:#181922;min-width:108px;border-radius:99px;height:46px;cursor:pointer}
`,`<header><small>NOW PLAYING</small><small>01 / 12</small></header><article><i></i></article>
<h1>Moonlit Radio</h1><p>深夜电台 &nbsp; · &nbsp; Ambient Sessions</p><section></section>
<footer><small>01:26 &nbsp; / &nbsp; 04:18</small><button onclick="this.textContent=this.textContent.includes('播放')?'Ⅱ　暂停':'▶　播放'">▶　播放</button></footer>`,
[{...accent,default:'#b09bff',options:['#b09bff','#77dfd0','#ffba8b']},{key:'radius',label:'封面圆角',editor:'int',unit:'px',min:0,max:96,default:20}]);

export const scenes = {
  first: {name:'首次创建', title:'海岛漫游', boards:[poster,ticket]},
  join: {name:'中途加入', title:'海岛漫游', boards:[poster,ticket]},
  shapes: {name:'图形与组合', title:'路线草图'},
  elements: {name:'组件编辑', title:'电台播放器', boards:[player]},
  blank: {name:'空白画布', title:'自由创作'},
};

export const extraBoard = board('协作 · 补充行程',370,256,`body{padding:28px;background:#172f48;color:#fff3d8}h1{font:italic 54px Georgia,serif;margin:24px 0}p{font-size:18px;letter-spacing:2px}`,
'<small>NEW STOP &nbsp; / &nbsp; SUNSET</small><h1>17:40</h1><p>在小豆岛看日落</p>');

export function nativeLayers() {
  const stations = ['01　高松','02　直岛','03　丰岛'];
  return {
    headings:[{id:'title',text:'周末跳岛路线',x:0,y:0,size:'lg',bold:true},
      ...stations.map((text,i)=>({id:'label-'+i,text,x:i*268+40,y:150,size:'sm',bold:true,groupPath:['station-'+i],stackOrder:4}))],
    shapes:[...stations.map((_,i)=>({id:'box-'+i,kind:'rectangle',x:i*268,y:106,width:182,height:118,fill:['#badfe0','#ffd3b4','#d3d0fc'][i],stroke:'#20293b',strokeWidth:2,groupPath:['station-'+i],stackOrder:1})),
      ...[0,1].map(i=>({id:'arrow-'+i,kind:'arrow',x:i*268+190,y:165,width:68,height:0,stroke:'#364064',strokeWidth:3,stackOrder:2}))],
    stickyNotes:[{id:'memo',title:'行程备忘',bullets:['留出换船时间','带上相机'],color:'yellow',width:205,x:266,y:276}],
  };
}
