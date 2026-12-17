import { importExternalClipboard } from '../../src/utils/importClipboard';

export function verifyClipboardImports() {
  const check = (ok, message) => { if (!ok) throw new Error('Clipboard import: ' + message); };
  const text = importExternalClipboard({ text: 'Editable\nTwo < three' });
  check(text.source === 'external:text' && text.items[0].html.includes('Two &lt; three'), 'plain text remains literal');

  const svg = '<svg viewBox="0 0 120 50"><defs><linearGradient id="paint"><stop stop-color="red"/></linearGradient></defs>' +
    '<rect fill="url(#paint)" width="120" height="50"/><image href="https://invalid.test/remote"/><script>danger()</script></svg>';
  const image = importExternalClipboard({ svg }).items[0];
  check(image.rect.width === 120 && image.rect.height === 50 && image.html.includes('url(#paint)'), 'SVG geometry and gradient');
  check(!/invalid\.test|danger/.test(image.html), 'SVG active and external content removed');
  const richText = importExternalClipboard({ text: '<h1 style="font-size:28px"><em>标题</em></h1>' }).items[0];
  check(richText.html.startsWith('<h1') && richText.html.includes('28px') && richText.html.includes('<em>标题</em>'), 'Claude HTML carried as plain text');
  const fragment = importExternalClipboard({html:'<x-dc><strong>Fragment</strong><input placeholder="omit"></x-dc>'});
  check(fragment.items[0].html === '<div><strong>Fragment</strong></div>', 'retain x-dc fragments without importing form controls into existing boards');
  const sanitized = importExternalClipboard({ html: '<div onclick="danger()" style="color:red;background:url(https://invalid.test/x);' +
    'list-style-image:url(https://invalid.test/list)"><b>text</b><img src="https://invalid.test/image">' +
    '<style>body{color:red}</style><iframe srcdoc="bad"></iframe><svg><use href="#external"/></svg></div>' }).items[0].html;
  check(sanitized.includes('color: red') && !/invalid\.test|onclick|iframe|srcdoc|<style|external/.test(sanitized), 'HTML permits only static styles and local references');
  const crossOrigin = importExternalClipboard({ html: '<span data-design-canvas-copy="ab12"><h1>Still editable</h1></span>', svg });
  check(crossOrigin.items[0].html.startsWith('<h1'), 'prefer editable fragment when the original copy is absent from local storage');
  const layers = '<meta charset="utf-8"><span data-metadata="(figmeta)x(/figmeta)"></span><span data-buffer="(figma)x(/figma)"></span>';
  check(!importExternalClipboard({ html: layers, text: 'Opaque Figma layers' }), 'opaque layers do not paste as a label');
  check(importExternalClipboard({ html: layers, text: svg }).items[0].html.startsWith('<svg'), 'accept a vector representation of opaque layers');

  const shape = { appifact: 1, kind: 'design-artboards', data: { v: 1,
    artboards: [{ title: 'Draft', dx: 0, dy: 0, w: 400, h: 300, src: '<!doctype html><head><style>.title{color:red;background:url(https://invalid.test/i)}#main>h1{font-size:23px}</style></head><body class="page" style="color:blue"><x-dc id="main"><h1 class="title">你好</h1><script>bad()</script></x-dc></body>' },
      { title: 'Empty app', src: '<div id="root" class="application"></div><script>render()</script>' }],
    annotations: [{ dx: 440, dy: 0, spec: { kind: 'title1', w: 120, text: '跨应用', size: 18 } },
      { dx: 20, dy: 320, spec: { w: 140, text: 'Memo', fill: 'orange' } },
      { dx: 80, dy: 360, spec: { kind: 'rect', w: 180, h: 44 } }] } };
  const encoded = btoa(Array.from(new TextEncoder().encode(JSON.stringify(shape)), n => String.fromCharCode(n)).join(''));
  const native = importExternalClipboard({ html: '<meta charset="utf-8"><span data-appifact-object="' + encoded + '"></span>', text: 'Draft' });
  check(native.kind === 'objects' && native.items.map(i=>i.kind).join() === 'artboard,heading,sticky,shape', 'native artboard, canvas text, note, rectangle; omit empty apps');
  const board = native.items[0].data;
  const parsed = new DOMParser().parseFromString(board.html, 'text/html');
  check(board.width === 400 && parsed.querySelector('#main > h1.title')?.textContent === '你好' && parsed.body.style.color === 'blue' &&
    board.html.includes('.title{color: red;') && board.html.includes('23px') && !/<script>|invalid\.test/.test(board.html), 'preserve safe document CSS, class and body styling');
  check(native.items[1].data.x === 440 && native.items[1].data.text === '跨应用' && native.items[2].data.color === 'orange', 'preserve relative geometry, UTF-8 and color');
  check(native.items[3].data.kind === 'rectangle' && native.items[3].data.height === 44, 'geometry remains editable');

  // Six independent documents, with styles that CSSOM exposes as empty longhands.
  const src = `<head><style>
    .sample{--accent:#1f5eea;--line:#e3e6eb;background:var(--accent)!important;border:1px solid var(--line)}
    .art::before{content:"";display:block;width:16px;aspect-ratio:1 / 1}
    .bad{--evil:url(https://invalid.test/x);background:var(--evil,url(https://invalid.test/y))}
    .bad::after{content:url(https://invalid.test/z)}
    </style></head><body><x-dc><div class="sample {{state}}"><div class="art"></div>
    <span style="background:var(--accent);border-bottom:2px dashed var(--line)">Static</span>
    <sc-for><div sc-if="active">Member {{name}}</div></sc-for><form action="https://invalid.test/form">
    <input placeholder="Message" oninput="bad()"><textarea>Text</textarea><select><option>One</option></select>
    <input type="password" value="secret"></form></div></x-dc>
    <script src="./support.js"></script><script type="text/x-dc">bad()</script></body>`;
  const multi = { appifact:1, kind:'design-artboards',data:{artboards:Array.from({length:6},(_,i)=>({src,dx:i*400,w:400,h:300}))} };
  const transferred = '<span data-appifact-object="'+btoa(JSON.stringify(multi))+'"></span>';
  const imported = importExternalClipboard({html:transferred});
  check(imported?.items.length===6,'all six boards imported');
  for (const {data} of imported.items) {
    check(data.html.includes('background: var(--accent) !important') && data.html.includes('border: 1px solid var(--line)'),
      'retain variable background and border with priority');
    check(data.html.includes('border-bottom: 2px dashed var(--line)') && data.html.includes('content: ""') &&
      data.html.includes('aspect-ratio: 1 / 1'), 'retain inline shorthand and generated art');
    check(!/invalid\.test|secret|<script|oninput|bad\(\)|\{\{|support\.js|<form/.test(data.html),'dynamic and unsafe content removed');
  }
  const preview = document.createElement('iframe');
  document.body.append(preview);
  try {
    const d = preview.contentDocument;
    d.documentElement.innerHTML = imported.items[0].data.html;
    const sample = d.querySelector('.sample');
    const style = preview.contentWindow.getComputedStyle(sample);
    const pseudo = preview.contentWindow.getComputedStyle(d.querySelector('.art'),'::before');
    check(style.backgroundColor==='rgb(31, 94, 234)' && style.borderTopColor==='rgb(227, 230, 235)' &&
      style.borderTopWidth==='1px' && pseudo.content==='""' && pseudo.height==='16px','rendered background, border and pseudo dimensions');
    check(sample.textContent.includes('Member') && sample.querySelector('input[placeholder="Message"]') &&
      sample.querySelectorAll('input:disabled,select:disabled,textarea:disabled').length===3,'inert controls and static template content');
  } finally { preview.remove(); }
  check(['templates','controls','Scripts'].every(word=>imported.importNotice?.includes(word)), 'explain the unsupported runtime');
  check(native.importNotice?.includes('Skipped 1 artboard'),'explain omitted boards');

  // A 320 px board must retain its narrow styles. External dependencies stay
  // inert and each affected board is named in the import summary.
  const artboards = [
    { title: 'Photo', src: '<h2>Photo</h2><img src="./hero.jpg?secret" width="120" height="70" alt="Hero">' },
    { title: 'Mobile', w:320, src: '<style>.card{color:red}@media (max-width:480px){.card{color:blue}}</style>' +
        '<style media="(min-width: 600px)">.card{font-size:36px}</style><h2 class="card">Hello</h2>' },
    { title: 'Other', src: '<style>@font-face{font-family:Test;src:url(./test.woff)}' +
        '@media screen and (min-width: 200px){h1{color:green;background-image:url(./x.png)}}' +
        '@supports(display:grid){h1{display:grid}}</style><link rel="stylesheet" href="./base.css"><h1>Sample</h1>' },
  ];
  const payload = btoa(JSON.stringify({ appifact:1,kind:'design-artboards',data:{artboards} }));
  const result = importExternalClipboard({ html:'<span data-appifact-object="' + payload + '"></span>' });
  const [photo, mobile, other] = result.items.map(item => item.data.html);
  const placeholder = new DOMParser().parseFromString(photo,'text/html').querySelector('img');
  check(placeholder?.dataset.dcMissingImage === 'true' && placeholder.alt === 'Hero' &&
    placeholder.width === 120 && placeholder.height === 70 && !placeholder.hasAttribute('src'),
    'unavailable images retain their size and alt but no fetchable address');
  const lone = importExternalClipboard({ html: '<img src="./missing.jpg">' });
  check(lone.importNotice?.includes('Linked images') && lone.items[0].html.includes('data-dc-missing-image="true"') &&
    !lone.items[0].html.includes('missing.jpg'), 'missing images in ordinary HTML fragments are also flagged');
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const available = importExternalClipboard({ html: '<img src="./missing.jpg">', png });
  check(!available.importNotice && available.items[0].html.includes(png), 'use the actual clipboard PNG when available');
  const snippet = importExternalClipboard({ html: '<style>@media screen{body{display:none}}</style><p>Local</p>' });
  check(snippet.importNotice?.includes('Media queries') && snippet.items[0].html === '<p>Local</p>',
    'warn about unsupported fragment media queries without injecting global styles into existing boards');
  check(/Photo — Linked images/.test(result.importNotice) && !result.importNotice.includes('Mobile') &&
    ['Other', 'Custom fonts', 'Linked stylesheets', 'Some styles'].every(part => result.importNotice.includes(part)),
    'missing resources and unsupported styles are reported on the affected boards');
  check(!/hero\.jpg|secret|base\.css|test\.woff|x\.png/.test(photo + other + result.importNotice) &&
    other.includes('color: green'), 'filter declarations inside media rules and omit resource addresses from notices');
  const responsive = document.createElement('iframe');
  responsive.width = '320';
  document.body.append(responsive);
  try {
    const d = responsive.contentDocument;
    d.documentElement.innerHTML = mobile;
    const style = responsive.contentWindow.getComputedStyle(d.querySelector('.card'));
    check(style.color === 'rgb(0, 0, 255)' && style.fontSize !== '36px', 'narrow media query is active');
    responsive.width = '660';
    void responsive.offsetWidth;
    check(style.color === 'rgb(255, 0, 0)' && style.fontSize === '36px', 'wide stylesheet now applies');
  } finally { responsive.remove(); }
}
