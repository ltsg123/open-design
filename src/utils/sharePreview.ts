import { getLanguage, t } from '../i18n';
import type { DesignProject } from '../types/design';
import { getProjectPages } from './pageHelpers';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]!);

/** A portable snapshot of the visible artboards. Editor URLs and project history stay out of it. */
export function buildSharePreview(project: DesignProject): string {
  const pages = getProjectPages(project);
  const boards = pages.flatMap(page => page.artboards.filter(board => !board.hidden).map(board => ({
    id: board.id, page: page.id, title: board.title, width: board.width, height: board.height, html: board.html,
  })));
  const options = pages.map(page => {
    const items = boards.filter(board => board.page === page.id);
    return items.length ? `<optgroup label="${escapeHtml(page.name)}">${items.map(board =>
      `<option value="${boards.indexOf(board)}">${escapeHtml(board.title)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  const title = escapeHtml(project.canvasTitle || project.title);
  const initial = Math.max(0, boards.findIndex(board => board.page === project.activePageId));
  return `<!doctype html>
<html lang="${getLanguage()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${title}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#ececea;color:#191918;font:14px system-ui,sans-serif}
header{height:52px;display:flex;align-items:center;gap:16px;padding:0 18px;background:white;border-bottom:1px solid #ddd}
h1{margin:0;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}select{margin-left:auto;max-width:52%;font:inherit;border:1px solid #ddd;border-radius:7px;background:white;padding:5px}
main{height:calc(100dvh - 52px);overflow:auto;padding:16px}article{margin:0 auto;background:white;overflow:hidden;box-shadow:0 1px 8px #0001}
iframe{display:block;transform-origin:top left;border:0;background:white}
</style></head><body><header><h1>${title}</h1><select aria-label="${t('Artboard')}">${options}</select></header>
<main><article><iframe title="${t('Artboard preview')}" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe></article></main>
<script type="application/json" id="artboards">${JSON.stringify(boards).replace(/</g, '\\u003c')}</script>
<script>
const boards=JSON.parse(document.getElementById('artboards').textContent);
const picker=document.querySelector('select'), frame=document.querySelector('iframe'), stage=document.querySelector('article');
let active;
function fit(){if(!active)return;const scale=Math.min(1,Math.max(1,document.documentElement.clientWidth-32)/active.width);stage.style.width=active.width*scale+'px';stage.style.height=active.height*scale+'px';frame.style.transform='scale('+scale+')';}
function show(index){active=boards[index];if(!active)return;picker.value=String(index);frame.title=active.title;frame.width=active.width;frame.height=active.height;
const doc=new DOMParser().parseFromString(active.html,'text/html');
const links=doc.createElement('script');links.textContent='document.addEventListener("click",e=>{const link=e.target.closest?.("[data-dc-link]");if(link){e.preventDefault();parent.postMessage({artboard:link.dataset.dcLink},"*")}},true)';
doc.body.append(links);frame.srcdoc='<!doctype html>'+doc.documentElement.outerHTML;document.querySelector('main').scrollTop=0;fit();}
picker.addEventListener('change',()=>show(Number(picker.value)));window.addEventListener('resize',fit);
window.addEventListener('message',event=>{if(event.source===frame.contentWindow&&typeof event.data?.artboard==='string'){const i=boards.findIndex(b=>b.id===event.data.artboard);if(i>=0)show(i);}});
show(${initial});
</script></body></html>`;
}
