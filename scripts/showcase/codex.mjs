// Isolated Codex transport. No credentials, live model turn or personal threads.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function connectCodex(home, chrome) {
  const codexHome=path.join(home,'.codex');
  await mkdir(codexHome,{recursive:true});
  const app=path.resolve(process.env.SHOWCASE_APP || 'dist-mcp-app/mcp-app.html');
  const serverFile=path.resolve(process.env.SHOWCASE_SERVER || 'dist-mcp/design-canvas-mcp.mjs');
  const args=[serverFile, '--data_dir='+path.join(home,'projects'), '--html='+app];
  const settings=[
    '[mcp_servers.design_canvas]',
    'command = '+JSON.stringify(process.execPath),
    'args = '+JSON.stringify(args),
    'startup_timeout_sec = 30',
    '[mcp_servers.design_canvas.env]',
    'DESIGN_CANVAS_PORT = "0"',
    'DESIGN_CANVAS_DISABLE_UPDATE_CHECK = "1"',
    'DESIGN_CANVAS_EXPORT_DIR = '+JSON.stringify(path.join(home,'exports')),
    'CHROME_PATH = '+JSON.stringify(chrome),
  ];
  await writeFile(path.join(codexHome,'config.toml'),settings.join('\n')+'\n',{flag:'wx'});
  const child=spawn(process.env.CODEX_CLI || 'codex',['app-server','--listen','stdio://'],{
    cwd:home, stdio:['pipe','pipe','ignore'],
    env:{HOME:home,PATH:process.env.PATH,USERPROFILE:home,CODEX_HOME:codexHome,LANG:'en_US.UTF-8',XDG_CACHE_HOME:path.join(home,'cache')},
  });
  const pending=new Map();
  const send=x=>child.stdin.write(JSON.stringify(x)+'\n');
  let seq=0;
  const stop=error=>{for(const fn of pending.values())fn({error});};
  child.on('error',stop);
  child.on('exit',()=>stop(Error('Codex app-server closed')));
  createInterface({input:child.stdout}).on('line',line=>{
    const x=JSON.parse(line);
    if(!x.method)pending.get(x.id)?.(x);
    else if(x.id!=null)send({id:x.id,error:{code:-32601,message:'Not supported'}});
  });
  const rpc=(method,params)=>new Promise((resolve,reject)=>{
    const id=++seq;
    const timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timed out'))},30000);
    pending.set(id,({result,error})=>{
      pending.delete(id);
      clearTimeout(timer);
      if(error)reject(Error(method+' '+error.message));
      else resolve(result);
    });
    send({id,method,params});
  });
  const close=()=>{child.stdin.end();child.kill('SIGTERM')};
  try{
    const init=await rpc('initialize',{clientInfo:{name:'open_design_showcase',title:'Open Design',version:'1.0.0'},capabilities:{experimentalApi:true}});
    send({method:'initialized'});
    const {thread}=await rpc('thread/start',{cwd:home,ephemeral:true,approvalPolicy:'never',sandbox:'read-only'});
    const threadId=thread.id, server='design_canvas';
    const entry=(await rpc('mcpServerStatus/list',{})).data.find(s=>s.name===server);
    assert.ok(entry?.tools?.open_design_canvas,'Missing Open Design in the isolated Codex session');
    const uri=entry.resources.find(r=>r.uri.startsWith('ui://'))?.uri;
    assert.ok(uri,'Missing canvas resource');
    const response=await rpc('mcpServer/resource/read',{threadId,server,uri});
    const html=response.contents[0].text;
    assert.ok(html===await readFile(app,'utf8'),'Codex returned a different build');
    const bundle=path.join(home,'codex-resource.html');
    await writeFile(bundle,html);
    console.log('Codex app-server · '+init.userAgent.split(' ')[0]+' · verified bundled canvas · '+Buffer.byteLength(html)+' bytes');
    const tools=async(name,args={})=>{
      const result=await rpc('mcpServer/tool/call',{threadId,server,tool:name,arguments:args});
      if(result.isError)throw Error(name+': '+String(result.content[0]?.text).slice(0,160));
      if(!name.startsWith('app_'))console.log('Codex → Open Design · '+name);
      return result;
    };
    return {close,tools,bundle};
  }catch(e){close();throw e}
}
