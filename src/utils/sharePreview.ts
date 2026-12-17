import { getLanguage, t } from '../i18n';
import type { DesignProject } from '../types/design';
import { getProjectPages } from './pageHelpers';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]!);

// Runs only inside the exported sandbox. No editor commands or server connection.
function inspectDocument() {
  let first: DOMRect | undefined;
  const outline = (color: string) => {
    const box = document.createElement('div');
    box.style.cssText = 'display:none;position:fixed;pointer-events:none;z-index:2147483647;box-sizing:border-box;outline:2px solid ' + color;
    document.documentElement.append(box);
    return box;
  };
  const hover = outline('#3979ff'), selected = outline('#ea6117');
  const paint = (el: HTMLDivElement, r: DOMRect) => Object.assign(el.style, {
    display:'block',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',
  });
  const pick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const el = event.target;
    const rect = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (event.type === 'click') {
      event.preventDefault();
      event.stopImmediatePropagation();
      first = rect;
      paint(selected, rect);
    }
    paint(hover, rect);
    const round = Math.round;
    const gap = first ? '   Δx ' + round(Math.max(0, first.left - rect.right, rect.left - first.right)) +
      '   Δy ' + round(Math.max(0, first.top - rect.bottom, rect.top - first.bottom)) + ' px' : '';
    parent.postMessage({ inspection: el.localName+'   '+round(rect.width)+' × '+round(rect.height)+' px   '+cs.color+'   '+cs.backgroundColor+gap }, '*');
  };
  document.addEventListener('mousemove', pick, true);
  document.addEventListener('click', pick, true);
  document.addEventListener('keydown', e=>e.preventDefault(), true);
  document.addEventListener('mousedown', e=>e.preventDefault(), true);
  document.addEventListener('beforeinput', e=>e.preventDefault(), true);
  document.addEventListener('submit', e=>e.preventDefault(), true);
  window.addEventListener('scroll', () => {first=undefined; selected.style.display=hover.style.display='none';},true);
}

/** A portable snapshot of the visible artboards. Editor URLs and project history stay out of it. */
export function buildSharePreview(project: DesignProject, inspect = false): string {
  const pages = getProjectPages(project);
  const boards = pages.flatMap(page => page.artboards.filter(board => !board.hidden).map(board => ({
    id: board.id, page: page.id, title: board.title, width: board.width, height: board.height, html: board.html,
    prototypeStart: board.prototypeStart, previewMode: board.previewMode,
  })));
  const options = pages.map(page => {
    const items = boards.filter(board => board.page === page.id);
    return items.length ? `<optgroup label="${escapeHtml(page.name)}">${items.map(board =>
      `<option value="${boards.indexOf(board)}">${escapeHtml(board.title)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  const title = escapeHtml(project.canvasTitle || project.title);
  const start = boards.findIndex(board => board.prototypeStart);
  const initial = start >= 0 ? start : Math.max(0, boards.findIndex(board => board.page === project.activePageId));
  return `<!doctype html>
<html lang="${getLanguage()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${title}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#ececea;color:#191918;font:14px system-ui,sans-serif}
header{height:52px;display:flex;align-items:center;gap:16px;padding:0 18px;background:white;border-bottom:1px solid #ddd}
h1{margin:0;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}select{margin-left:auto;max-width:52%;font:inherit;border:1px solid #ddd;border-radius:7px;background:white;padding:5px}
main{height:calc(100dvh - 52px);overflow:auto;padding:16px}article{margin:0 auto;background:white;overflow:hidden;box-shadow:0 1px 8px #0001}
iframe{display:block;transform-origin:top left;border:0;background:white}
button{border:0;border-radius:7px;background:#20201e;color:white;padding:7px 12px;cursor:pointer;white-space:nowrap}
output{position:fixed;z-index:1;bottom:8px;left:50%;transform:translateX(-50%);background:#171819ed;color:#fff;border-radius:10px;font-size:12px;padding:9px 12px;width:max-content;max-width:96%;pointer-events:none}
@media(max-width:520px){header{gap:6px;padding:0 6px}h1{display:none}select{max-width:62%}}
</style></head><body><header><h1>${title}</h1><select aria-label="${t('Artboard')}">${options}</select><button type="button"></button></header>
<output hidden></output>
<main><article><iframe title="${t('Artboard preview')}" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe></article></main>
<script type="application/json" id="artboards">${JSON.stringify(boards).replace(/</g, '\\u003c')}</script>
<script>
const boards=JSON.parse(document.getElementById('artboards').textContent);
const picker=document.querySelector('select'), frame=document.querySelector('iframe'), stage=document.querySelector('article');
let active, inspecting=${inspect};
const toggle=document.querySelector('button'), statusBar=document.querySelector('output');
const hint=${JSON.stringify(t('Click a reference, then hover to measure gaps.'))};
toggle.onclick=()=>{inspecting=!inspecting;show(Number(picker.value))};
function fit(){if(!active)return;const scale=Math.min(1,Math.max(1,document.documentElement.clientWidth-32)/active.width);stage.style.width=active.width*scale+'px';stage.style.height=active.height*scale+'px';frame.style.transform='scale('+scale+')';}
function show(index){active=boards[index];if(!active)return;picker.value=String(index);frame.title=active.title;frame.width=active.width;frame.height=active.height;
const doc=new DOMParser().parseFromString(active.html,'text/html');
const isStatic=active.previewMode==='static';
const links=doc.createElement('script');
toggle.textContent=inspecting?(isStatic?${JSON.stringify(t('View static designs'))}:${JSON.stringify(t('Play prototype'))}):${JSON.stringify(t('Inspect design'))};
statusBar.hidden=!inspecting;statusBar.textContent=hint;
if(inspecting||isStatic){
  doc.querySelectorAll('script,iframe,object,embed,base,meta[http-equiv]').forEach(el=>el.remove());
  for(const el of doc.querySelectorAll('*'))for(const a of [...el.attributes]){
    const svgRef = el.namespaceURI==='http://www.w3.org/2000/svg' && el.localName!=='a' &&
      (a.value.trim().startsWith('#') || (el.localName==='image' && /^data:image[/]/i.test(a.value)));
    if(/^on/i.test(a.name)||['action','formaction','contenteditable','autofocus'].includes(a.name)||
      (a.localName==='href' && el.localName!=='link' && !svgRef))el.removeAttributeNode(a);
  }
  doc.querySelectorAll('input,textarea,select,button').forEach(el=>el.setAttribute('tabindex','-1'));
  if(inspecting)links.textContent='('+${JSON.stringify(inspectDocument.toString())}+')()';
  else doc.body.inert=true;
}else{
  links.textContent='document.addEventListener("click",e=>{const link=e.target.closest?.("[data-dc-link]");if(link){e.preventDefault();parent.postMessage({artboard:link.dataset.dcLink},"*")}},true)';
}
if(links.textContent)doc.body.append(links);
frame.srcdoc='<!doctype html>'+doc.documentElement.outerHTML;document.querySelector('main').scrollTop=0;fit();}
picker.addEventListener('change',()=>show(Number(picker.value)));window.addEventListener('resize',fit);
window.addEventListener('message',event=>{if(event.source!==frame.contentWindow)return;
if(inspecting){if(typeof event.data?.inspection==='string')statusBar.textContent=event.data.inspection.slice(0,250);return}
if(active?.previewMode!=='static' && typeof event.data?.artboard==='string'){const i=boards.findIndex(b=>b.id===event.data.artboard);if(i>=0)show(i);}});
show(${initial});
</script></body></html>`;
}
