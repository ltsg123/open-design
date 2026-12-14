import { useEffect, useRef, useState } from 'react';
import { X, Bug, Lightbulb, Heart, ImagePlus, Check, ClipboardList, Copy, ArrowLeft, ChevronRight,
  ArrowUpRight, FileDown, CheckCircle2, Undo2, HardDrive, Inbox, CircleAlert } from 'lucide-react';

const types={'问题':Bug,'建议':Lightbulb,'好评':Heart};
const when=value=>new Date(value).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const context=r=>[r.sceneName,r.viewport,r.zoom].filter(Boolean).join('   /   ');
function markdown(r){
  return ['## '+r.type+' #'+r.id+(r.blocking?' · 阻塞操作':''),r.summary,r.expected&&'预期\n'+r.expected,
    'v'+r.version+' · '+r.buildId+' · '+r.created,context(r),
    [r.projectName,r.page,r.selection].filter(Boolean).join(' · '),
    '项目 '+r.project+' · 修订 '+r.revision,
    r.attempted.length && '已尝试\n'+r.attempted.join('\n'),
    r.actions.length && '最近操作\n'+r.actions.join(' → '),
    r.image&&'本机截图 '+r.image,r.browser].filter(Boolean).join('\n\n');
}
function download(list){
  const url=URL.createObjectURL(new Blob([list.map(markdown).join('\n\n---\n\n')],{type:'text/markdown;charset=utf-8'}));
  const a=document.createElement('a');
  a.download='Canvas-Lab-反馈-'+Date.now()+'.md'; a.href=url; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
function Form({ctx,api,refresh,navigate}){
  const key='lab.draft.'+ctx.scene+'.'+ctx.project;
  const [draft,setDraft]=useState(()=>{
    try{return JSON.parse(sessionStorage.getItem(key)) || {type:'问题'};}catch{return {type:'问题'};}
  });
  const [image,setImage]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  function change(patch){
    const next={...draft,...patch};
    setDraft(next);
    try{sessionStorage.setItem(key,JSON.stringify(next));}catch{}
  }
  function attach(file){
    if(!file || busy)return;
    if(!['image/png','image/webp','image/jpeg'].includes(file.type))return setError('请选择 PNG、JPEG 或 WebP 图片');
    if(file.size>6*1024*1024)return setError('图片请控制在 6 MB 以内');
    setError('');setBusy(true);
    const reader=new FileReader();
    reader.onload=()=>setImage(reader.result);
    reader.onerror=()=>setError('图片读取失败，请重试');
    reader.onloadend=()=>setBusy(false);
    reader.readAsDataURL(file);
  }
  async function save(e){
    e.preventDefault();
    if(!draft.summary?.trim() || busy)return;
    setBusy(true);setError('');
    try{
      const record=await api('feedback',{...ctx,...draft,image,expected:draft.type==='问题'?draft.expected:''});
      try{sessionStorage.removeItem(key);}catch{}
      navigate({kind:'saved',record});
      refresh().catch(()=>{});
    }catch(err){setError(err.message);setBusy(false);}
  }
  return <form className="reportForm" onSubmit={save} onPaste={e=>{
    const file=e.clipboardData.files[0];
    if(file){e.preventDefault();attach(file);}
  }}>
    <div className="drawerBody">
      <div className="context"><span>当前场景</span><b>{context(ctx)}</b></div>
      <div className="choices">{Object.entries(types).map(([type,Icon])=>
        <button type="button" key={type} aria-pressed={type===draft.type} onClick={()=>change({type})}><Icon/>{type}</button>)}</div>
      <label className="formLabel" htmlFor="summary">{draft.type==='问题'?'遇到了什么问题？':draft.type==='建议'?'希望怎么改进？':'哪里让你觉得好用？'}</label>
      <textarea autoFocus id="summary" required maxLength={3000} rows="5" value={draft.summary||''} placeholder={draft.type==='问题'?'例如，第一次拖动海报标题时，整张画板都跟着动了。':'写下你的体验…'} onChange={e=>change({summary:e.target.value})}/>
      {draft.type==='问题'&&<>
        <label className="formLabel" htmlFor="expect">预期效果 <span>选填</span></label>
        <textarea id="expect" rows="2" maxLength={1600} placeholder="你希望看到什么结果？" value={draft.expected||''} onChange={e=>change({expected:e.target.value})}/>
        <label className="flag"><input type="checkbox" checked={!!draft.blocking} onChange={e=>change({blocking:e.target.checked})}/>这个问题导致我无法继续操作</label>
      </>}
      {image?<div className="attachment"><img src={image} alt="反馈截图预览"/><button type="button" onClick={()=>setImage('')} aria-label="移除截图"><X/></button></div>
        :<label className="drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();attach(e.dataTransfer.files[0]);}}>
          <ImagePlus/><b>添加截图</b><span>点击选择、拖入或粘贴图片 · 6 MB 以内</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>attach(e.target.files[0])}/>
        </label>}
      <details><summary>随反馈保存的操作信息</summary>
        <p>{ctx.actions?.join(' → ') || '尚未记录操作'}</p>
        <p>含版本、画面尺寸、项目、选区和最近操作。不会自动截屏。</p>
      </details>
      {error&&<p role="alert" className="failure">{error}</p>}
    </div>
    <footer><small><HardDrive/>仅保存在本机</small><button type="submit" className="primary" disabled={!draft.summary?.trim()||busy}><Check/>{busy?'处理中…':'保存反馈'}</button></footer>
  </form>;
}
export function Reports({panel,info,api,close,refresh,navigate,reopen}){
  const dialog=useRef();
  const [error,setError]=useState('');
  const [copied,setCopied]=useState(false);
  const {kind,record:r}=panel;
  const [filter,setFilter]=useState('全部');
  const list=info.feedback.filter(item=>filter==='全部'||(filter==='已解决'?item.resolved:!item.resolved));
  const back=()=>navigate({kind:'list'});
  useEffect(()=>{
    dialog.current.showModal();
    dialog.current.querySelector('#summary')?.focus();
    return ()=>dialog.current?.close();
  },[]);
  useEffect(()=>{setCopied(false);setError('');},[kind]);
  const titles={new:'写反馈',saved:'保存成功',list:'反馈记录',detail:'反馈详情'};
  async function resolve(){
    try{
      const record=await api('resolve',{id:r.id,resolved:!r.resolved});
      navigate({kind:'detail',record});await refresh();
    }catch(err){setError(err.message);}
  }
  return <dialog ref={dialog} aria-label={titles[kind]} onCancel={close} onClick={e=>{if(e.target===dialog.current)close();}}>
    <div className="drawer">
      <header>{kind==='detail'&&<button className="icon" onClick={back} aria-label="返回列表"><ArrowLeft/></button>}
        <h3>{titles[kind]}</h3>
        <button className="icon" onClick={close} aria-label="关闭反馈面板"><X/></button>
      </header>
      {kind==='new'&&<Form {...{api,refresh,navigate}} ctx={panel.ctx}/>}
      {kind==='saved'&&<div className="saved">
        <CheckCircle2 size={44}/><h3>反馈已保存到本机</h3><code>#{r.id}</code>
        <p>回到对话告诉我「查看本地反馈」，我就能读取这条记录。{r.image?'截图已附上。':''}</p>
        <button className="primary" onClick={close}>继续体验</button>
        <button className="subtle" onClick={back}><ClipboardList/>查看反馈记录</button>
      </div>}
      {kind==='list'&&<>
        <div className="filters">{['全部','待处理','已解决'].map(f=><button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f}</button>)}</div>
        <div className="drawerBody">
          {!list.length&&<div className="empty"><Inbox size={36}/><b>还没有{filter==='全部'?'':filter}反馈</b><p>体验时点击「写反馈」，记录会留在这里。</p></div>}
          {list.map(item=><button className="record" key={item.id} onClick={()=>navigate({kind:'detail',record:item})}>
            <div><span className={'badge '+(item.resolved?'fixed':'')}>{item.resolved?'已解决':item.type}</span>
              {item.blocking&&!item.resolved&&<CircleAlert size={14}/>} {item.sceneName}<time>{when(item.created)}</time></div>
            <p>{item.summary}</p><small>#{item.id} · v{item.version}<ChevronRight/></small>
          </button>)}
        </div>
        <footer><small>共 {list.length} 条</small><button className="subtle" disabled={!list.length} onClick={()=>download(list)}><FileDown/>导出 Markdown</button></footer>
      </>}
      {kind==='detail'&&<>
        <div className="drawerBody detail">
          <div className="context"><span>#{r.id} · {when(r.created)}</span><b>{context(r)}</b></div>
          <h4>{r.type}{r.blocking?' · 阻塞操作':''}</h4><p>{r.summary}</p>
          {r.expected&&r.type==='问题'&&<><h4>预期效果</h4><p>{r.expected}</p></>}
          {r.image&&<a href={'/image/'+r.image} target="_blank" rel="noreferrer"><img alt="反馈截图" src={'/image/'+r.image}/></a>}
          <h4>最近操作</h4><p>{r.actions.join(' → ')||'无'}</p>
          <h4>测试环境</h4><p>v{r.version} · {r.buildId}<br/>{r.projectName} · 修订 {r.revision}<br/>{r.page} {r.selection}</p>
          <button className="subtle" onClick={()=>reopen(r)}><ArrowUpRight/>打开关联项目</button>
          {error&&<p role="alert" className="failure">{error}</p>}
        </div>
        <footer><button className="subtle" onClick={()=>navigator.clipboard.writeText(markdown(r)).then(()=>setCopied(true),()=>setError('无法复制，请使用导出。'))}><Copy/>{copied?'已复制':'复制记录'}</button>
        <button className="primary" onClick={resolve}>{r.resolved?<Undo2/>:<Check/>}{r.resolved?'重新打开':'标记已解决'}</button></footer>
      </>}
    </div>
  </dialog>;
}
