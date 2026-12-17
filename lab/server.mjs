import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { build } from 'esbuild';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { scenes, nativeLayers, extraBoard } from './samples.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const data = resolve(process.env.CANVAS_LAB_DATA || join(root,'data/canvas-lab'));
const feedbackDir = join(data,'feedback');
const boards = join(data,'projects');
const snapshots = join(data,'previews');
const port = Number(process.env.CANVAS_LAB_PORT ?? 7458);
const uid = (bytes=8) => randomBytes(bytes).toString('hex');
const token = uid(32);
const read = file => readFileSync(file,'utf8');
const json = file => JSON.parse(read(file));
const write = (file, obj) => {
  const tmp = file + '.' + uid() + '.tmp';
  writeFileSync(tmp, JSON.stringify(obj,null,2)+'\n', { mode:0o600 });
  renameSync(tmp, file);
};
const short = (s,max=160) => typeof s === 'string' ? s.trim().slice(0,max) : '';
const fail = (message,status=400) => {throw Object.assign(new Error(message),{status});};
for (const dir of [data,feedbackDir,boards,snapshots,join(data,'exports')]) mkdirSync(dir,{recursive:true,mode:0o700});
const version = json(join(root,'package.json')).version;
const appFile = join(root,'dist-mcp-app/mcp-app.html');
const serverFile = join(root,'dist-mcp/design-canvas-mcp.mjs');
if (!existsSync(appFile) || !existsSync(serverFile)) throw new Error('请先运行 npm run build');
const appHtml = read(appFile);
const buildId = createHash('sha256').update(appHtml).update(readFileSync(serverFile)).digest('hex').slice(0,10);
const bundle = await build({entryPoints:[join(root,'lab/ui.jsx')],bundle:true,platform:'browser',
  minify:true,write:false,define:{'process.env.NODE_ENV':'"production"'},jsx:'automatic'});
const index = read(join(root,'lab/index.html')).replace('{{token}}',token);
const css = read(join(root,'lab/style.css'));
const bridge = read(join(root,'lab/bridge.js'));
const canvas = appHtml
  .replace('<head>',()=>`<head><script>window.__DC_BRIDGE__={token:"${token}",localPreview:true};${bridge}</script>`);

const client = new Client({name:'Codex Open Design Lab',version},{capabilities:{
  extensions:{'io.modelcontextprotocol/ui':{mimeTypes:['text/html;profile=mcp-app']}},
}});
await client.connect(new StdioClientTransport({
  command:process.execPath, args:[serverFile,'--data_dir='+boards,'--html='+appFile], cwd:root,
  env:{PATH:process.env.PATH, HOME:data, USERPROFILE:data, DESIGN_CANVAS_PORT:'0',
    DESIGN_CANVAS_EXPORT_DIR:join(data,'exports'), ...(process.env.CHROME_PATH && {CHROME_PATH:process.env.CHROME_PATH})},
}));
if (client.getServerVersion()?.version !== version) {
  await client.close();
  throw new Error('版本不同，请重新构建画布后再启动测试台。');
}
async function tool(name,args={}) {
  const response = await client.callTool({name,arguments:args});
  if(response.isError) fail(response.content?.[0]?.text || '画布操作失败');
  return response.structuredContent;
}
const registry = join(data,'scenes.json');
const last = existsSync(registry) ? json(registry) : {};
const projectId = id => /^design-[0-9a-f-]{36}$/.test(id) ? id : fail('项目编号无效');
const sceneOf = key => Object.hasOwn(scenes,key) ? scenes[key] : fail('没有这个测试场景');

async function session({scene, fresh, project}) {
  const spec = sceneOf(scene);
  const key = scene === 'join' ? 'first' : scene;
  const previous = project || (!fresh && last[key]);
  if (previous) {
    const {projectId:id} = await tool('open_design_canvas',{projectId:projectId(previous)});
    return {id,scene,seed:last.waiting===id};
  }
  const {projectId:id} = await tool('open_design_canvas');
  const base = (await tool('app_get_board',{projectId:id})).project;
  const title = spec.title+' · '+id.slice(7,11).toUpperCase();
  await tool('app_save_board',{project:{...base,canvasTitle:title,title,...(scene==='shapes' ? nativeLayers():{})}});
  // Show both artboards on the welcome screen. "从空画布重试" reproduces
  // streaming into a mounted empty view, including the agent's focus request.
  const seed = scene==='first' && fresh===true;
  if(seed) last.waiting=id;
  if (spec.boards && !seed) await tool('create_artboards',{projectId:id,artboards:spec.boards});
  last[key]=id;
  write(registry,last);
  return {id,scene,seed};
}

const allowed = new Set(['app_get_board','app_save_board','app_project_history','app_poll','app_create_project','app_export_artboard',
  'app_export_project','app_copy_clipboard','app_copy_png','app_reveal_file']);
async function canvasTool({name,arguments:args={}},origin) {
  if (name==='app_check_update') return {content:[],structuredContent:{latestVersion:null,recheckAfterMs:21600000}};
  if (name==='app_publish_preview') {
    if(typeof args.html!=='string' || !args.html.length) fail('预览为空');
    const id = uid(16);
    writeFileSync(join(snapshots,id+'.html'),args.html,{flag:'wx',mode:0o600});
    return {content:[],structuredContent:{url:origin+'/preview/'+id}};
  }
  if(!allowed.has(name)) fail('测试台没有开放此操作',403);
  return client.callTool({name,arguments:args});
}

function feedbackFile(id) {
  if(!/^[a-f0-9]{10}$/.test(id)) fail('反馈编号无效');
  return join(feedbackDir,id+'.json');
}
function feedbackList() {
  return readdirSync(feedbackDir).filter(f=>/^[a-f0-9]{10}\.json$/.test(f))
    .map(f=>json(join(feedbackDir,f))).sort((a,b)=>b.created.localeCompare(a.created));
}
async function saveFeedback(input) {
  const {scene,type,project}=input;
  const summary = short(input.summary,3000);
  if (!summary || !['问题','建议','好评'].includes(type)) fail('请选择类型并填写反馈');
  const id = uid(5);
  const {project:p} = await tool('app_get_board',{projectId:projectId(project)});
  const entry = {
    id,created:new Date().toISOString(),type,summary,expected:short(input.expected,1600),
    blocking:type==='问题' && input.blocking===true,resolved:false,
    version,buildId,scene,sceneName:sceneOf(scene).name,project,projectName:p.canvasTitle,revision:p.revision,
    viewport:short(input.viewport),zoom:short(input.zoom,16),selection:short(input.selection),
    page:short(input.page),browser:short(input.browser,350),
    actions:Array.isArray(input.actions) ? input.actions.slice(-12).map(a=>short(a)) : [],
    attempted:Array.isArray(input.attempted) ? input.attempted.slice(0,8).map(a=>short(a)) : [],
  };
  if (input.image) {
    const dataUrl = /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/=]+)$/.exec(input.image);
    if (!dataUrl) fail('请上传 PNG、JPEG 或 WebP 截图');
    const bytes=Buffer.from(dataUrl[2],'base64');
    if (bytes.length > 6*1024*1024) fail('截图请控制在 6 MB 以内');
    entry.image = id+'.'+dataUrl[1];
    writeFileSync(join(feedbackDir,entry.image),bytes,{flag:'wx',mode:0o600});
  }
  write(feedbackFile(id),entry);
  return entry;
}
async function post(route,input,origin) {
  switch(route) {
    case '/__dc/tool': return canvasTool(input,origin);
    case '/api/session': return session(input);
    case '/api/add': {
      const id = projectId(input.project);
      const {project} = await tool('app_get_board',{projectId:id});
      if(input.seed && (project.artboards.length || project.revision>2)) return {skipped:true};
      const result=await tool('create_artboards',{projectId:id,artboards:input.seed ? scenes.first.boards : [extraBoard]});
      if(input.seed && last.waiting===id){delete last.waiting;write(registry,last);}
      return result;
    }
    case '/api/info': return {version,buildId,feedback:feedbackList()};
    case '/api/feedback': return saveFeedback(input);
    case '/api/resolve': {
      const file = feedbackFile(input.id);
      if(!existsSync(file)) fail('没有这条反馈',404);
      const rec=json(file);
      rec.resolved=input.resolved===true;
      write(file,rec);
      return rec;
    }
    default: fail('没有这个操作',404);
  }
}

const appPolicy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
const shellPolicy = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const server = http.createServer(async (req,res)=>{
  const origin = 'http://127.0.0.1:'+server.address().port;
  const send = (mime,body,code=200,policy=shellPolicy) => {
    res.writeHead(code,{'Content-Type':mime,'Content-Security-Policy':policy,'Cache-Control':'no-store',
      'Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'});
    res.end(body);
  };
  const respond = (body,status=200)=>send('application/json; charset=utf-8',JSON.stringify(body),status);
  try {
    if ('http://'+req.headers.host!==origin) fail('仅限本机访问',421);
    const url=new URL(req.url,origin);
    const route=url.pathname;
    if (req.method==='GET') {
      if(route==='/health') return respond({app:'design-canvas-lab',version,buildId});
      if(route==='/') return send('text/html; charset=utf-8',index);
      if(route==='/style.css') return send('text/css; charset=utf-8',css);
      if(route==='/ui.js') return send('text/javascript; charset=utf-8',bundle.outputFiles[0].contents);
      if(route==='/canvas') return send('text/html; charset=utf-8',canvas,200,appPolicy);
      if(/^\/preview\/[a-f0-9]{32}$/.test(route)) {
        const file=join(snapshots,route.slice(9)+'.html');
        if (existsSync(file)) return send('text/html; charset=utf-8',read(file),200,
          "sandbox allow-scripts; default-src 'none'; frame-src 'self' data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'");
      }
      const image=/^\/image\/([a-f0-9]{10}\.(png|jpeg|webp))$/.exec(route);
      if(image && existsSync(join(feedbackDir,image[1]))) return send('image/'+image[2],readFileSync(join(feedbackDir,image[1])));
      fail('页面不存在',404);
    }
    if(req.method!=='POST' || req.headers.origin!==origin ||
      req.headers['x-dc-token']!==token || !req.headers['content-type']?.startsWith('application/json')) fail('请刷新测试台重试',403);
    const chunks=[];
    let length=0;
    for await(const chunk of req) {
      length+=chunk.length;
      if(length>(route==='/__dc/tool'?48:9)*1024*1024) fail('数据过大',413);
      chunks.push(chunk);
    }
    const body=JSON.parse(Buffer.concat(chunks).toString());
    respond(await post(route,body,origin));
  } catch (error) {
    const status=error.status || (error instanceof SyntaxError ? 400:500);
    if(status===500) console.error(error.message);
    respond({error:status===500?'本地服务异常，请重试':error.message},status);
  }
});
server.on('error',async err=>{
  console.error(err.code==='EADDRINUSE'?'端口已占用，请检查是否已经启动测试台。':err.message);
  await client.close();
  process.exitCode=1;
});
server.listen(port,'127.0.0.1',()=>console.log(`Open Design Lab v${version} http://127.0.0.1:${server.address().port}/`));
function shutdown(){server.close();server.closeAllConnections();void client.close();}
process.once('SIGINT',shutdown);
process.once('SIGTERM',shutdown);
