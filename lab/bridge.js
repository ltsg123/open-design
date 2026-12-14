// Added to the local sandbox only. Never collect keystrokes, clipboard data
// or user-entered text. Only the last few named actions stay in this frame.
(() => {
  if (parent === window) {
    location.replace('/'+location.search);
    return;
  }
  const actions=[];
  const send = (type,info={}) => parent.postMessage({from:'canvas-lab',type,...info},location.origin);
  let project = new URL(location.href).searchParams.get('project');
  let page='',selection='',ready=false;
  function log(name) {
    if (!name || actions.at(-1)===name) return;
    actions.push(name.slice(0,90));
    if(actions.length>12) actions.shift();
  }
  window.labContext=()=>({
    actions:actions.slice(),page,selection,project,
    zoom:document.querySelector('button[aria-label^="Zoom,"]')?.textContent || '',
    viewport:innerWidth+' × '+innerHeight+' px',
  });
  addEventListener('error',e=>log('页面异常 · '+e.message));
  addEventListener('unhandledrejection',()=>log('画布操作出现异常'));
  addEventListener('click',e=>{
    const b=e.target.closest?.('button, [role="menuitem"], [role="tab"]');
    if (!b) return;
    if(b.title==='反馈问题' || b.textContent.trim()==='反馈问题') {
      e.preventDefault(); e.stopImmediatePropagation(); send('feedback'); return;
    }
    const label=b.title || b.ariaLabel || (b.closest('[role=menu]') ? b.textContent.trim() : '');
    if(label) log(label);
  },true);
  addEventListener('contextmenu',()=>log('右键菜单'),true);
  addEventListener('pointerdown',e=>{
    if(e.target.closest?.('[data-resize-handle]')) log('拖动缩放点');
    else if(e.target.closest?.('[data-canvas-object]')) log('操作画布对象');
  },true);
  addEventListener('message',e=>{
    if(!e.data || e.source===parent || e.source===window) return;
    if(e.data.type==='edited') log('修改画板元素');
    if(e.data.type==='elementDrag' && e.data.phase==='start') log('选中画板内元素');
  });
  const original=window.fetch;
  let saving;
  window.labFlush=async ()=>{
    // Trigger the canvas's normal save-on-exit handler before removing the frame.
    dispatchEvent(new Event('beforeunload'));
    await new Promise(resolve=>setTimeout(resolve,0));
    await saving;
  };
  window.fetch=async (url,config)=>{
    if(url!=='/__dc/tool') return original(url,config);
    const {name,arguments:args}=JSON.parse(config.body);
    if(name==='app_poll' && args.view){
      page=args.view.pageName || '';
      selection=args.view.selectedElement?.selector || args.view.selectedArtboardIds?.join(', ') || '';
    }
    if(name==='app_save_board') log('保存画布修改');
    const request=original(url,config);
    if(name==='app_save_board')saving=request;
    const res=await request;
    if(!res.ok) {log('请求失败 · '+name);send('error',{status:res.status});}
    return res;
  };
  const timer = setInterval(()=>{
    const id=new URL(location.href).searchParams.get('project');
    if (id && id!==project) {
      project=id; actions.length=0; send('project',{project}); page='';selection='';
    }
    if(!ready && document.querySelector('.canvas-viewport')) {ready=true;send('ready',{project});}
  },100);
  addEventListener('pagehide',()=>clearInterval(timer));
})();
