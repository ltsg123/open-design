import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  PanelLeft, Monitor, Smartphone, Settings2, Shapes, FilePlus2, Files, MousePointer2,
  Check, Plus, MessageSquarePlus, ClipboardList, RotateCcw, ArrowUpRight,
  Maximize, Minimize, CircleCheck, LoaderCircle, LifeBuoy,
} from 'lucide-react';
import { Reports } from './reports.jsx';

const token=document.querySelector('meta[name=lab-token]').content;
async function api(route,body={}) {
  const res=await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-DC-Token':token},body:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok) throw new Error(data.error || '请求失败');
  return data;
}

const cases={
  first:{name:'首次创建',icon:MousePointer2,steps:['直接拖动海报上的文字','按 ⌘Z 撤销，再按 ⇧⌘Z 重做，观察是否闪白','右击移动过的文字或插画，选 Copy as SVG，粘贴到文本编辑器','拖标题栏移动整张画板','按住空格拖动画布']},
  join:{name:'中途加入',icon:Files,steps:['在新窗口加入同一项目','拖动一个元素，检查另一个窗口是否同步','追加一张画板，检查两个窗口']},
  shapes:{name:'图形与组合',icon:Shapes,steps:['拖动色块，文字应跟随移动','拖动边缘和四角改变尺寸','右击取消组合，再单独移动文字']},
  elements:{name:'组件编辑',icon:Settings2,steps:['双击电台标题修改文字','打开 Tweaks，调整颜色和圆角','点 PLAY，再点播放器里的播放按钮']},
  blank:{name:'空白画布',icon:FilePlus2,steps:['用画板工具拖出一个画板','添加文字、箭头或便签','试试右键菜单和导出']},
};
const urlParams=new URLSearchParams(location.search);
function fitFrame(win){
  if(!win?.labContext)return;
  // Use the editor's view commands. Avoid a tiny two-board overview on a phone.
  const selected=win.innerWidth<=440 && win.document.querySelector('[data-canvas-object] > [data-resize-handle]');
  win.dispatchEvent(new win.KeyboardEvent('keydown',{key:selected?'@':'!',code:selected?'Digit2':'Digit1',shiftKey:true}));
}
function setAddress(scene,id) {
  const url=new URL(location.href);
  if(url.searchParams.get('project')!==id){
    url.searchParams.delete('page'); url.searchParams.delete('artboard');
  }
  url.searchParams.set('scene',scene);url.searchParams.set('project',id);
  history.replaceState({},'',url);
}

function App(){
  const [session,setSession]=useState(null);
  const [info,setInfo]=useState({feedback:[]});
  const [panel,setPanel]=useState(null);
  const [narrow,setNarrow]=useState(false);
  const [collapsed,setCollapsed]=useState(()=>innerWidth<900);
  const [focus,setFocus]=useState(false);
  const [error,setError]=useState('');
  const [pending,setPending]=useState('');
  const [note,setNote]=useState('');
  const [done,setDone]=useState([]);
  const [online,setOnline]=useState(true);
  const frame=useRef(null);
  const toastTimer=useRef(null);
  const run=useRef(0);
  const scene=session?.scene || 'first';
  const spec=cases[scene];
  const checkKey='steps.'+info.version+'.'+scene+'.'+session?.id;
  const notify=msg=>{
    setNote(msg);clearTimeout(toastTimer.current);
    toastTimer.current=setTimeout(()=>setNote(''),3600);
  };
  async function refresh(){
    try{const data=await api('info');setInfo(data);setOnline(true);return data;}
    catch(err){setOnline(false);throw err;}
  }
  async function load(key,options={}){
    const seq=++run.current;
    setError('');setPending('正在打开画布');
    try {
      const current=frame.current?.contentWindow;
      if(current?.labFlush) await current.labFlush();
      const next=await api('session',{scene:key,...options});
      if(seq!==run.current) return;
      setAddress(key,next.id);
      const params = new URLSearchParams(location.search);
      params.delete('scene');params.set('panel','codex');
      setSession({...next,seq,src:'/canvas?'+params});
      if(next.seed)setPending('正在生成首批画板');
      if(innerWidth<900)setCollapsed(true);
    } catch(err){setError(err.message);setPending('');}
  }
  useEffect(()=>{
    const timer=setTimeout(()=>{
      fitFrame(frame.current?.contentWindow);
    },100);
    return ()=>clearTimeout(timer);
  },[narrow,collapsed,focus]);
  useEffect(()=>{
    const initial=urlParams.get('scene');
    refresh().then(()=>load(Object.hasOwn(cases,initial)?initial:'first',{project:urlParams.get('project')})).catch(err=>setError(err.message));
    const onFocus=()=>refresh().catch(()=>{});
    window.addEventListener('focus',onFocus);
    return ()=>window.removeEventListener('focus',onFocus);
  },[]);
  useEffect(()=>{
    try{setDone(JSON.parse(localStorage.getItem(checkKey) || '[]'));}catch{setDone([]);}
  },[checkKey]);
  function toggle(i){
    const next=done.includes(i)?done.filter(n=>n!==i):[...done,i];
    setDone(next);
    try{localStorage.setItem(checkKey,JSON.stringify(next));}catch{}
  }
  function report(){
    if(!session)return;
    const ctx=frame.current?.contentWindow?.labContext?.() || {};
    setPanel({kind:'new',ctx:{...ctx,scene,sceneName:spec.name,project:session.id,
      browser:navigator.userAgent,attempted:done.map(i=>spec.steps[i])}});
  }
  useEffect(()=>{
    if(!session)return;
    let busy=false;
    let fitTimer;
    const handle=async e=>{
      if(e.origin!==location.origin || e.source!==frame.current?.contentWindow || e.data?.from!=='canvas-lab')return;
      const {type,project}=e.data;
      if(type==='feedback')report();
      if(type==='project' && project && session.id!==project){
        setAddress(scene,project);
        setSession(s=>({...s,id:project,seed:false}));
      }
      if(type==='error'){
        if(e.data.status===403)setError('测试台已重启，请刷新页面');
        else setOnline(false);
      }
      if(type==='ready' && session.id===project && !busy){
        busy=true;
        if(session.seed){
          try{await api('add',{project,seed:true});}
          catch(err){setError(err.message);}
        }else if(e.source.innerWidth<=440){
          fitTimer=setTimeout(()=>fitFrame(e.source),130);
        }
        if(session.seq===run.current)setPending('');
      }
    };
    window.addEventListener('message',handle);
    const timer=window.setTimeout(()=>{if(!busy && session.seq===run.current)setPending('');},12000);
    return ()=>{window.removeEventListener('message',handle);window.clearTimeout(timer);window.clearTimeout(fitTimer);};
  },[session,done]);
  useEffect(()=>{
    const exit=e=>{if(e.key==='Escape'&&!panel)setFocus(false);};
    window.addEventListener('keydown',exit);
    return ()=>window.removeEventListener('keydown',exit);
  },[panel]);
  async function add(){
    setPending('正在追加画板');
    try{
      await frame.current.contentWindow.labFlush?.();
      await api('add',{project:session.id});
      notify('已追加画板，其他窗口会同步显示');
    }catch(err){notify(err.message);}
    finally{setPending('');}
  }
  const openList=()=>{
    setPanel({kind:'list'});
    refresh().catch(()=>notify('暂时无法连接测试台'));
  };
  const enterJoin=()=>load('join',session?.scene==='first'?{project:session.id}:{});
  return <div className={'lab'+(collapsed?' collapsed':'')+(focus?' focus':'')}>
    <header className="bar">
      <div className="brand"><svg viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
        <rect width="36" height="36" rx="10" fill="#5945e8"/><path d="M8 13 18 7 28 13 18 19Z" fill="#fff"/><path d="m8 18 10 6 10-6M8 23l10 6 10-6" stroke="white" fill="none" strokeWidth="2.3" strokeLinejoin="round"/>
      </svg><strong>Open Design</strong><span className="tag">{info.version?'v'+info.version:'本地'}</span></div>
      <button className="icon sideToggle" title={collapsed?'展开场景':'收起场景'} aria-label="切换场景栏" onClick={()=>setCollapsed(v=>!v)}><PanelLeft/></button>
      <div className="modes" role="group" aria-label="画布宽度">
        <button aria-pressed={!narrow} title="桌面宽度" onClick={()=>setNarrow(false)}><Monitor/><span>桌面</span></button>
        <button aria-pressed={narrow} title="390 像素窄屏" onClick={()=>setNarrow(true)}><Smartphone/><span>窄屏</span></button>
      </div>
      <button className="icon expand" title="专注画布" aria-label="专注画布" onClick={()=>setFocus(true)}><Maximize/></button>
      <div className="right"><button className="history" title="反馈记录" onClick={openList}><ClipboardList/><span>反馈记录</span><b>{info.feedback.length}</b></button>
      <button className="primary" disabled={!session} onClick={report}><MessageSquarePlus/>写反馈</button></div>
    </header>
    <div className="workspace">
      {!collapsed && <button className="shade" onClick={()=>setCollapsed(true)} aria-label="收起场景栏"/>}
      <aside>
        <div className="scroll">
          <h2>测试场景</h2>
          <nav>{Object.entries(cases).map(([key,c])=>
            <button key={key} disabled={!!pending} aria-current={key===scene?'page':undefined} onClick={()=>key===scene?setCollapsed(innerWidth<900):key==='join'?enterJoin():load(key)}>
              <c.icon/>{c.name}{key===scene&&<i/>}
            </button>)}</nav>
          <div className="rule"/>
          <h2 className="tasksTitle">试一试 <span>{done.length} / {spec.steps.length}</span></h2>
          <div className="tasks">{spec.steps.map((step,i)=><label key={step}>
            <input type="checkbox" checked={done.includes(i)} onChange={()=>toggle(i)}/><span className="box"><Check size={12}/></span>
            <span>{step}</span></label>)}</div>
          <div className="sceneActions">
            {scene==='join'&&<><a className="subtle" href={'/?scene=join&project='+session?.id} target="_blank" rel="noopener noreferrer"><ArrowUpRight/>新窗口加入</a>
            <button className="subtle" disabled={!!pending} onClick={add}><Plus/>追加一张画板</button></>}
            <button className="subtle" title={scene==='join'?'重新打开当前项目':'创建新的测试副本，保留旧稿'} disabled={!!pending} onClick={()=>scene==='join'?load(scene,{project:session.id}):load(scene,{fresh:true})}>
              <RotateCcw/>{scene==='join'?'重新进入':scene==='first'?'从空画布重试':'重新体验'}</button>
          </div>
        </div>
        <div className="local"><span><i className={online?'active':''}/>{online?'本地运行中':'连接已断开'}</span>
          <p>{online?'测试数据与正式画稿分开保存':'请重新启动本地测试台'}</p></div>
      </aside>
      <main className={narrow?'narrow':''} aria-label="画布体验区">
        {session && <iframe title="Open Design 测试画布" key={session.seq} ref={frame} src={session.src} allow="clipboard-read; clipboard-write" />}
        {focus&&<div className="focusBar"><button onClick={report} title="写反馈"><MessageSquarePlus/></button><button onClick={()=>setFocus(false)} title="退出专注"><Minimize/></button></div>}
        {pending&&<div className="loading"><LoaderCircle className="spin"/>{pending}…</div>}
        {error&&<div className="alert"><LifeBuoy/><p>{error}</p><button className="primary" onClick={()=>location.assign('/')}>返回测试台</button></div>}
      </main>
    </div>
    {panel && <Reports {...{panel,info,api,notify}} close={()=>setPanel(null)} refresh={refresh}
      navigate={setPanel} reopen={r=>{setPanel(null);load(r.scene,{project:r.project});}}/>}
    {note&&<div className="toast" role="status"><CircleCheck/>{note}</div>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
