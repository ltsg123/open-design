import assert from 'node:assert/strict';
import { PDFDocument, decodePDFRawStream } from 'pdf-lib';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export async function testOutput({ui,open,data,size}) {
  const { send, waitFor, q, click, button, title, press, point, frame, evaluate, choose, key } = ui;
  await size(1240,900);
  const p = await open();
  const html = '<!doctype html><style>body{margin:0;background:#6200aa}h1,p{margin:0;height:60px;width:200px;color:rgb(10,30,90);font:22px/60px Arial}p{margin-top:20px}</style><h1>Heading</h1><p>Second</p><section><h1>Outside selection</h1></section>';
  const {created:[a]} = await data('create_artboards',{projectId:p.projectId,artboards:[
    {title:'Card',width:400,height:300,kind:'fixed',html},
    {title:'Scroll',width:480,height:368,kind:'fixed',html:'<body style="margin:0"><article style="height:1740px">Top</article>Bottom'}
  ]});
  const url = new URL(p.url);
  url.searchParams.set('panel','codex');
  await send('Page.navigate',{url:url.href});
  const art = frame(a.id);
  await ui.frameBounds(art);
  const exported = ext => waitFor(`${q('span[title^="Saved to "]')}?.title.endsWith('.${ext}') && ${q('span[title^="Saved to "]')}.title.slice(9)`,20000);
  const share=()=>click(title('Share and export'));
  const pdf=async()=>{ await share();await click(button('PDFDocument for printing and sharing')); const all=button('Select all','[data-export-picker]'); if(!await evaluate(`(${all}).disabled`))await click(all); };
  await pdf();
  const paper=q('[aria-label="Paper size"]');
  await choose(paper,'letter');
  await click(button('Check page count'));
  await waitFor("document.querySelector('[data-export-picker] output')?.innerText==='3 PDF pages'",20000);
  await click(button('Export 2 as PDF'));
  const letter=await PDFDocument.load(await readFile(await exported('pdf')));
  assert.equal(letter.getPageCount(),3);
  assert.ok(letter.getPages().every(page=>Math.abs(page.getWidth()-612)<1 && Math.abs(page.getHeight()-792)<1));
  const content = docPage => {
    const streams = docPage.node.Contents();
    return (streams.asArray?.() ?? [streams]).map(ref =>
      Buffer.from(decodePDFRawStream(docPage.doc.context.lookup(ref)).decode()).toString('latin1')).join('\n');
  };
  assert.match(content(letter.getPage(2)), /\bT[Jj]\b/, 'The final page should contain the closing line');
  await pdf();
  await choose(paper,'artboard');
  await waitFor("document.querySelector('[data-export-picker] output')?.innerText==='2 PDF pages'");
  await click(button('Export 2 as PDF'));
  const actual=await PDFDocument.load(await readFile(await exported('pdf')));
  assert.deepEqual(actual.getPages().map(page=>page.getSize()),[{width:300,height:225},{width:360,height:276}]);
  const forcedBreak = await data('app_export_artboard', {
    format:'pdf', paper:'artboard', width:400, height:300, fileName:'break.html', destination:'clipboard',
    html:'<div style="height:60px"></div><p style="break-before:page!important">Visible text</p>',
  });
  const fixed = await PDFDocument.load(Buffer.from(forcedBreak.data, 'base64'));
  assert.equal(fixed.getPageCount(),1);
  assert.match(content(fixed.getPage(0)), /\bT[Jj]\b/, 'Print breaks must not discard text within the frame');
  await ui.frameBounds(art);
  await press(await point(art,.2,.1));
  await click(q('[role=toolbar] button[title="Properties"]'));
  const crop=button('Export selection','aside');
  await click(crop);
  const modal='dialog[open][aria-label="Export selection"]';
  const ready=w=>waitFor(`document.querySelector('${modal} img')?.naturalWidth===${w}`,15000);
  await ready(400);
  await click(q('[aria-label="Close crop preview"]'));
  await click(crop);
  await choose(q(modal+' select[aria-label="Image scale"]'),'0.5');
  await ready(100);
  await click(button('Save image',modal));
  const png=await readFile(await exported('png'));
  assert.equal(png.readUInt32BE(16),100);assert.equal(png.readUInt32BE(20),30);
  await click(crop);
  await choose(q(modal+' select[aria-label="File format"]'),'jpeg');
  await evaluate(`{const el=document.querySelector('${modal} input[type=color]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'#ff3300');el.dispatchEvent(new Event('input',{bubbles:true}));}`);
  await choose(q(modal+' select[aria-label="Image scale"]'),'4');
  await ready(800);
  const pixel = await evaluate(`(()=>{const c=document.createElement('canvas').getContext('2d');c.drawImage(document.querySelector('${modal} img'),-700,-120);return [...c.getImageData(0,0,1,1).data]})()`);
  assert.ok(pixel[0]>245 && Math.abs(pixel[1]-51)<5 && pixel[2]<5, 'JPEG matte '+pixel);
  await click(button('Save image',modal));
  const jpegPath=await exported('jpeg');
  assert.match(jpegPath, /-selection\.jpeg$/);
  const jpg=await readFile(jpegPath);
  assert.equal(jpg.readUInt16BE(0),0xffd8);
  console.log('PASS PDF page counts, final line, Letter, original mixed CSS dimensions, explicit breaks, isolated nested names, PNG 0.5× and JPEG 4× crop, matte, downloads');
  await share();
  await click(q('[data-share-tab=share]'));
  await click(button('Save HTML copy'));
  const path=await exported('html');
  await send('Page.navigate',{url:pathToFileURL(path).href});
  const doc=q('iframe');
  // The iframe keeps its bounds while the sandbox switches from play to inspect.
  // Wait for the new document to receive pointer events, not just a srcdoc update.
  await waitFor(`document.readyState === 'complete' && !!${doc}`);
  await evaluate(`${doc}.addEventListener('load', () => { window.inspectLoaded = true; }, {once:true})`);
  await click(button('Inspect design'));
  await waitFor(`window.inspectLoaded && ${doc}.srcdoc.includes('inspection')`);
  await ui.frameBounds(doc);
  await press(await point(doc,.15,.1));
  await waitFor("document.querySelector('output').textContent.includes('h1   200 × 60 px') && document.querySelector('output').textContent.includes('Δy 0 px')");
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...await point(doc,.15,.36)});
  const stats=await waitFor("document.querySelector('output').textContent.includes('Δy 20 px') && document.querySelector('output').textContent");
  assert.ok(stats.includes('200 × 60 px') && stats.includes('rgb(10, 30, 90)'));
  await click(button('Play prototype'));
  await waitFor("document.querySelector('output').hidden && !document.querySelector('iframe').srcdoc.includes('inspection')");
  console.log('PASS portable HTML review dimensions, colors, reference gap and return to prototype');

  const review=await open();
  await review.add('Static', 'Hidden start', 'Entrance');
  const source=await review.read();
  const icon='<body style="margin:0"><svg width="90" height="40" xmlns:xlink="http://www.w3.org/1999/xlink">'+
    '<defs><rect id="tile" width="38" height="32" fill="#347d40"/></defs>'+
    '<use href="#tile"/><use x="44" xlink:href="#tile"/></svg>';
  const run=name=>'<script>parent.postMessage({reviewRun:"'+name+'"},"*")</script>';
  const [still,secret,start]=source.artboards;
  const artboards=[
    {...still,previewMode:'static',html:icon+'<button onclick="alert(1)">Not interactive</button>'+run('Static')},
    {...secret,hidden:true,prototypeStart:true},
  ];
  const page={id:'one',name:'First',artboards,comments:[],headings:[],stickyNotes:[],shapes:[],strokes:[]};
  const other={...page,id:'two',name:'Second',artboards:[{
    ...start,prototypeStart:true,height:1060,html:icon+run('Entrance')+'<button data-dc-link="'+still.id+'">Static</button>',
  }]};
  assert.ok((await data('app_save_board',{project:{...source,artboards,activePageId:page.id,pages:[page,other]}})).ok);
  const editor=new URL(review.url);
  editor.searchParams.set('panel','codex');
  await send('Page.navigate',{url:editor.href});
  const openReview=async()=>{
    await ui.frameBounds(frame(still.id));
    await share();
    await click(q('[data-share-tab=review]'));
    return waitFor(`${q('iframe[title="Read-only review"]')}?.srcdoc`);
  };
  const preview=await openReview();
  await click(button('Save HTML copy'));
  const reviewFile=await exported('html');
  const saved=await readFile(reviewFile,'utf8');
  assert.equal(saved,preview);
  assert.ok(!saved.includes('Hidden start'));
  const {identifier}=await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.reviewRuns=[];
    addEventListener('message', e=>{ if(e.data?.reviewRun)window.reviewRuns.push(e.data.reviewRun) });
  `});
  await send('Page.navigate',{url:pathToFileURL(reviewFile).href});
  await waitFor(`document.readyState === 'complete' && ${doc}?.title==='Entrance' && ${doc}.srcdoc.includes('inspection')`);
  await ui.frameBounds(doc);
  assert.deepEqual(await evaluate('window.reviewRuns'),[]);
  assert.ok(await evaluate(`(() => {
    const bar=document.querySelector('output'), r=bar.getBoundingClientRect();
    bar.style.pointerEvents='auto';
    const stack=document.elementsFromPoint(r.x+r.width/2, r.y+r.height/2);
    bar.style.pointerEvents='';
    return stack[0]===bar && stack.includes(document.querySelector('iframe'));
  })()`),'Measurements must be visible above a tall transformed frame');
  await press(await point(doc,10/400,10/1060));
  await waitFor("document.querySelector('output').textContent.includes('use   38 × 32 px')");
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...await point(doc,54/400,10/1060)});
  await waitFor("document.querySelector('output').textContent.includes('Δx 6')");
  await click(button('Play prototype'));
  await waitFor("window.reviewRuns.includes('Entrance')");
  await choose(q('select'),'0');
  await waitFor(`${doc}.title==='Static' && ${doc}.srcdoc.includes('Not interactive')`);
  await ui.frameBounds(doc);
  assert.doesNotMatch(await evaluate(`${doc}.srcdoc`), /reviewRun|onclick|<script/i);
  await click(button('Inspect design'));
  await click(button('View static designs'));
  await ui.frameBounds(doc);
  assert.deepEqual(await evaluate('window.reviewRuns'),['Entrance']);
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier});

  editor.searchParams.delete('panel');
  await send('Page.navigate',{url:editor.href});
  await openReview();
  await evaluate(`window.showSaveFilePicker=async()=>({createWritable:async()=>({
    async write(blob){window.reviewCopy=await blob.text()},async close(){}
  })})`);
  await click(button('Save HTML copy'));
  assert.equal(await waitFor('window.reviewCopy'),saved);
  console.log('PASS read-only HTML saves in browser and panel, cross-page start, SVG, visible overlay and explicit script playback');
}
