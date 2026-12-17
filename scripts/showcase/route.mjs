// The last scene turns the approved Daymark artboard into a standalone page.
// The existing illustration, hand-positioned heading and button stay in the HTML.
export function implementRoute(html, cn = false) {
  const stops = cn ? [
    ['尾道', '在山城的石阶上看晨光。沿着小巷下到码头，和船长一起扬帆。'],
    ['鞆之浦', '沿着防波堤走到老灯塔，在木屋之间找一间小店吃午饭。'],
    ['真锅岛', '在渔港靠岸，沿小径登上山脊，看松林间的岛屿在海面上延伸。'],
    ['白石岛', '从花岗岩小径走到白沙滩，傍晚回到甲板上看夕阳。'],
    ['直岛', '穿过海边的雕塑和美术馆，到港口边的小咖啡馆歇脚。'],
    ['高松', '晨雾散去，驶入高松港。上岸后用一碗热乌冬结束这趟航程。'],
  ] : [
    ['Onomichi', 'Follow the hillside lanes down to the quay and meet the crew for a morning departure.'],
    ['Tomonoura', 'Walk the old stone pier to the lantern and stop for lunch among the timber houses.'],
    ['Manabe Island', 'Moor in the fishing village, then climb through the pines for a view across the islands.'],
    ['Shiraishi Island', 'Trace the granite trail to a white sand beach. Watch the sunset from the deck.'],
    ['Naoshima', 'Explore the island galleries and seaside sculptures before a quiet coffee by the pier.'],
    ['Takamatsu', 'Sail into port as the morning mist lifts. Finish the voyage with a hot bowl of udon.'],
  ];
  const points = [[35,53],[100,87],[166,138],[224,77],[302,92],[359,154]];
  const style = `<style>
#itinerary{cursor:pointer}
#route-panel{position:absolute;z-index:5;top:118px;right:32px;width:448px;padding:20px 24px 22px;
  border:1px solid #fff9e6;border-radius:22px;background:#fcf5e4;color:#14352e;
  box-shadow:0 20px 64px #13382d3d,0 3px 10px #13382d1c;animation:dm-arrive .42s cubic-bezier(.18,.82,.2,1)}
#route-panel button{border:none;cursor:pointer;display:grid;place-items:center;font:600 17px "Helvetica Neue",Arial,sans-serif;color:inherit;background:transparent}
#route-panel button:focus-visible,#itinerary:focus-visible{outline:3px solid #ee6f37;outline-offset:2px}
.dm-head,.dm-days,.dm-caption{display:flex;justify-content:space-between;align-items:center}
#route-panel .dm-close{background:#153b3610;border-radius:50%;width:34px;height:34px}
#route-panel h2,#route-stop{font:400 40px/1.08 "Times New Roman",serif;letter-spacing:-1.6px;margin:5px 0 18px}
#route-panel:lang(zh) h2,#route-stop:lang(zh){font:600 32px/1.35 "Songti SC",serif;letter-spacing:0}
.dm-map{display:block;background:#164741;border-radius:14px;width:100%}
#dm-boat{transition:transform .48s cubic-bezier(.2,.7,.16,1)}
.dm-days{padding:14px 0;border-bottom:1px solid #14352e33}
#route-panel button[data-day]{width:58px;height:40px;border:1px solid #14352e44;border-radius:25px}
#route-panel button:hover{background:#14352e12}
#route-panel button[aria-pressed=true]{background:#14352e;color:#fcf5e4;border-color:#14352e}
.dm-caption{margin-top:18px;color:#b7401a}
#route-stop{font-size:36px;margin:4px 0 6px;display:block}
#route-stop:lang(zh){font-size:29px}
#route-description{font-size:17px;line-height:1.4;letter-spacing:-.2px;height:72px}
@keyframes dm-arrive{from{opacity:0;transform:translateX(40px)}}
@media(prefers-reduced-motion:reduce){#route-panel,#dm-boat{animation:none;transition:none}}
</style>`;
  const panel = `<aside hidden id="route-panel" lang="${cn ? 'zh-CN' : 'en'}" aria-labelledby="route-title" data-current="1">
  <div class="dm-head">
    <small>${cn ? '航程手记　/　62 海里' : 'SETO INLAND SEA　/　62 NM'}</small>
    <button class="dm-close" type="button" aria-label="${cn ? '关闭' : 'Close'}"><svg width="16" height="16" aria-hidden="true">
      <path d="M3 3L13 13M3 13L13 3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    </svg></button>
  </div>
  <h2 id="route-title">${cn ? '濑户内海六日航线' : 'Six days under sail'}</h2>
  <svg class="dm-map" viewBox="0 0 400 196" role="img" aria-label="${cn ? '尾道到高松航线示意图' : 'Illustrated route from Onomichi to Takamatsu'}">
    <defs>
      <pattern id="dm-grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M40 0H0V40" fill="none" stroke="#d4ebc3" opacity=".24"/>
      </pattern>
      <path id="dm-land" fill-rule="evenodd" d="M0 0H326L310 12L284 10L265 23L245 16L215 32L186 29L177 44L154 45L143 62L133 71L119 57L98 51L99 35L78 27L69 38L43 28L21 44L0 42Z
      M0 110L24 107L41 91L68 94L85 110L70 128L62 153L37 154L17 174L0 175Z
      M80 196L97 172L119 160L142 173L168 168L193 196Z
      M202 196L214 180L236 180L255 154L275 154L300 146L314 158L345 172L355 168L368 172L386 149L400 139V196Z
      M346 61L371 52L394 65L391 84L368 97L357 90L342 82Z
      M198 120L221 111L236 119L248 132L223 149L201 146L195 133Z
      M139 94L158 77L171 82L176 93L163 109L144 114Z
      M246 49L263 40L282 48L272 61L253 66Z
      M84 146L105 124L117 135L114 144L102 153Z
      M286 125L302 112L319 124L303 133Z
      M27 74L44 65L49 72L42 83Z M255 98L263 89L271 93L268 101Z M332 28L341 21L347 30L338 34Z M361 124L369 111L381 120L377 129Z"/>
    </defs>
    <rect width="400" height="196" fill="url(#dm-grid)"/>
    <use href="#dm-land" fill="#96b998" stroke="#6f9d86" stroke-width="17" stroke-linejoin="round" opacity=".32"/>
    <use href="#dm-land" fill="#b7cda4" stroke="#82a88e" stroke-width="5" stroke-linejoin="round"/>
    <g fill="#164741" font-family="Menlo,monospace" font-size="10.8" font-weight="600" letter-spacing="1">
      <text x="15" y="20">ONOMICHI</text><text x="292" y="188">TAKAMATSU</text>
    </g>
    <g fill="#fff2d9" transform="translate(372 30)"><text y="-12" text-anchor="middle" font-family="Menlo,monospace" font-size="11">N</text>
      <path d="M0 -8L-5 9L0 5Z"/><path d="M0 -8L5 9L0 5Z" opacity=".55"/></g>
    <path d="M35 53C65 50 80 72 100 87S126 151 166 138S194 81 224 77S279 92 302 92S343 148 359 154"
      fill="none" stroke="#ffebbe" stroke-linecap="round" stroke-dasharray="4 6" stroke-width="2.4"/>
    ${points.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="5.5" fill="#fcf5e4" stroke="#164741" stroke-width="2"/>`).join('')}
    <g id="dm-boat"><circle r="23" fill="#fa6736" opacity=".33"/><circle r="15" fill="#fb6733" stroke="#fff2d9" stroke-width="2"/>
      <path fill="#fff2d9" d="M-9 4H9L5 8H-5ZM-1 -10V2H-8ZM1 -7L7 2H1Z"/></g>
  </svg>
  <div class="dm-days" role="group" aria-label="${cn?'选择日期':'Choose a day'}">
    ${stops.map((stop,i)=>`<button type="button" data-day="${i+1}" aria-label="${cn?'第 '+(i+1)+' 天':'Day '+(i+1)}">0${i+1}</button>`).join('')}
  </div>
  <div aria-live="polite">
    <small class="dm-caption"><span id="dm-day"></span><span>ONOMICHI → TAKAMATSU</span></small>
    <h3 id="route-stop"></h3>
    <p id="route-description"></p>
  </div>
</aside>
<script>
(() => {
  const panel = document.getElementById('route-panel');
  const trigger = document.getElementById('itinerary');
  const days = panel.querySelectorAll('button[data-day]');
  const points = ${JSON.stringify(points)};
  const stops = ${JSON.stringify(stops)};
  function choose(index) {
    const [x,y] = points[index];
    panel.dataset.current = String(index + 1);
    days.forEach((button,i) => button.setAttribute('aria-pressed', String(i===index)));
    panel.querySelector('#dm-day').textContent = ${cn ? "'第 0' + (index+1) + ' 天'" : "'DAY 0' + (index+1) + ' / 06'"};
    panel.querySelector('#dm-boat').style.transform = 'translate(' + x + 'px,' + y + 'px)';
    panel.querySelector('#route-stop').textContent = stops[index][0];
    panel.querySelector('#route-description').textContent = stops[index][1];
  }
  function open(show) {
    panel.hidden = !show;
    trigger.setAttribute('aria-expanded', String(show));
    if(show) days[Number(panel.dataset.current)-1].focus({preventScroll:true});
    else trigger.focus({preventScroll:true});
  }
  days.forEach((button,i) => button.addEventListener('click', () => choose(i)));
  panel.querySelector('.dm-close').addEventListener('click', () => open(false));
  document.addEventListener('keydown', e => { if(e.key==='Escape' && !panel.hidden) open(false); });
  trigger.tabIndex = 0;
  trigger.setAttribute('role','button');
  trigger.setAttribute('aria-controls',panel.id);
  trigger.setAttribute('aria-expanded','false');
  trigger.addEventListener('click', () => open(panel.hidden));
  trigger.addEventListener('keydown', e => {
    if(e.key==='Enter' || e.key===' '){ e.preventDefault(); open(panel.hidden); }
  });
  choose(0);
})();
</script>`;
  return html.replace(/<\/head>/i, () => style + '</head>').replace(/<\/body>/i, () => panel + '</body>');
}
