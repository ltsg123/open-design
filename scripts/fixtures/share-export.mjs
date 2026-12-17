import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';

const endpoint = 'https://preview.example.com/client/share';
const expectedLink = endpoint + '/b1b0f057-6e68-4695-87df-a76cbe140995';
const fill = (browser, selector, value) => browser.evaluate(`(input => {
  const frame = input.ownerDocument.defaultView;
  Object.getOwnPropertyDescriptor(frame.HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});
  input.dispatchEvent(new frame.Event('input',{bubbles:true}));
})(${selector})`);

/** Check the actual files Chrome downloads from each export surface. */
export async function testShareExport(browser, url, folder, title, source, dest) {
  const { send, waitFor, evaluate } = browser;
  await fs.mkdir(folder, { recursive: true });
  await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
  await send('Page.navigate', { url });
  const find = (selector, label) => `Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(e => e.textContent.trim() === ${JSON.stringify(label)})`;
  const page = sel => `document.querySelector(${JSON.stringify(sel)})`;
  async function click(expr) {
    await waitFor(`Boolean(${expr}) && !(${expr}).disabled`);
    const { x, y } = await evaluate(`(r=>({x:r.left+r.width/2,y:r.top+r.height/2}))((${expr}).getBoundingClientRect())`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    }
  }
  async function file(name) {
    const full = path.join(folder, name);
    for (let i = 0; i < 150; i++) {
      try { const data = await fs.readFile(full); if (data.length) return data; } catch {}
      await new Promise(resolve => setTimeout(resolve, 80));
    }
    throw Error('Browser did not download ' + name);
  }
  const share = page('button[title="Share and export"]');
  const dialog = '[role="dialog"][aria-label="Share and export"]';
  const choice = label => find(dialog + ' button', label);
  const exportTab = async label => {
    await click(share);
    await click(choice('Export'));
    await click(choice(label));
  };
  await waitFor(`Boolean(${share}) && document.querySelectorAll('iframe[title="Artboard"]').length === 2 && document.body.innerText.includes(${JSON.stringify(title)})`);
  // Install the test clipboard and download behavior in the loaded editor itself.
  await evaluate(`window.showSaveFilePicker = undefined;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.previewLink = text; } } });`);
  await click(share);
  await waitFor('document.querySelector(\'[role="tab"][aria-selected="true"]\')?.textContent === "Export"');
  assert.equal(await evaluate('!!document.querySelector("#publish-endpoint")'), false);
  await click(choice('Publish'));
  const publish = choice('Publish and copy public link');
  const address = page('input[aria-label="Publishing endpoint"]');
  const token = page('input[aria-label="Publishing token"]');
  const close = page('button[aria-label="Close sharing"]');
  assert.equal(await evaluate(`${address}.value`), '');
  assert.ok(await evaluate(`(${publish}).disabled`));
  for (const value of ['http://example.com/share', 'https://localhost/', 'https://user:password@example.com/', endpoint + '?key=test']) {
    await fill(browser, address, value);
    assert.ok(await evaluate(`(${publish}).disabled`));
  }
  await fill(browser, address, endpoint);
  await click(close);
  await click(share);
  await click(choice('Publish'));
  assert.equal(await evaluate(`${address}.value`), '');
  await fill(browser, address, endpoint);
  await click(choice('Save endpoint'));
  await click(close);
  await click(share);
  await click(choice('Publish'));
  assert.equal(await evaluate(`${address}.value`), endpoint);
  await evaluate(`window.origStorageWrite=Storage.prototype.setItem; Storage.prototype.setItem=()=>{throw new DOMException('Full','QuotaExceededError')}`);
  await fill(browser, address, endpoint + '/temporary');
  await click(choice('Save endpoint'));
  await evaluate('Storage.prototype.setItem=window.origStorageWrite');
  await click(close);
  await click(share);
  await click(choice('Publish'));
  assert.equal(await evaluate(`${address}.value`), endpoint + '/temporary');
  await fill(browser, token, 'bad token');
  assert.ok(await evaluate(`(${publish}).disabled`));
  await fill(browser, address, endpoint);
  assert.equal(await evaluate(`${token}.value`), '');
  await fill(browser, token, 'fixture-credential');
  await click(choice('Clear endpoint'));
  assert.equal(await evaluate(`${token}.value`), '');
  await click(close);
  await click(share);
  await click(choice('Publish'));
  assert.equal(await evaluate(`${address}.value`), '');
  assert.ok(await evaluate('!window.previewLink'));
  await fill(browser, address, endpoint);
  await fill(browser, token, 'fixture-credential');
  await click(publish);
  const preview = await waitFor('window.previewLink');
  assert.equal(preview, expectedLink);
  assert.equal(await evaluate(`${token}.value`), '');
  assert.ok(await evaluate(`!JSON.stringify(localStorage).includes("fixture-credential")`));
  await click(choice('Export'));
  await click(choice('HTMLStandalone page'));
  const markup = (await file(title + '.html')).toString();
  assert.ok(!markup.includes(endpoint) && !markup.includes('fixture-credential'));
  assert.ok(markup.includes('sandbox="allow-scripts"') && !markup.includes('__DC_BRIDGE__') && !markup.includes(new URL(url).searchParams.get('t')));

  await exportTab('PNGImage');
  const picker = '[data-export-picker]';
  const checkbox = b => page(picker + ' button[role="checkbox"][aria-label="' + b + '"]');
  const currently = await evaluate(`Array.from(document.querySelectorAll('${picker} [role="checkbox"][aria-checked="true"]')).map(e=>e.ariaLabel)`);
  if (currently.includes(source)) await click(checkbox(source));
  if (!currently.includes(dest)) await click(checkbox(dest));
  await click(find(picker + ' button', '1×'));
  await click(find(picker + ' button', 'Export 1 of 2 as PNG'));
  const png = await file(dest + '.png');
  assert.equal(png.readUInt32BE(16), 360);

  await exportTab('PNGImage');
  if (!await evaluate(`(${find(picker + ' button', 'Select all')})?.disabled`)) await click(find(picker + ' button', 'Select all'));
  await click(find(picker + ' button', 'Export 2 of 2 as PNG'));
  const archive = unzipSync(await file(title + '.zip'));
  assert.deepEqual(Object.keys(archive), ['01-source.png', '02-destination.png']);
  assert.equal(Buffer.from(archive['02-destination.png']).readUInt32BE(16), 720);

  await exportTab('PDFDocument for printing and sharing');
  if (!await evaluate(`(${find(picker + ' button', 'Select all')})?.disabled`)) await click(find(picker + ' button', 'Select all'));
  await click(find(picker + ' button', 'Export 2 as PDF'));
  assert.equal((await PDFDocument.load(await file(title + '.pdf'))).getPageCount(), 2);

  await click(page('button[title="Export artboard · ' + source + '"]'));
  const boardMenu = '[role="menu"][aria-label="Export artboard"]';
  await waitFor(`document.querySelectorAll('${boardMenu} button').length === 4`);
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${boardMenu} button > span:first-child'), e => e.firstChild.textContent)`), ['PNG 1×', 'PNG 2×', 'PDF', 'HTML']);
  await click(find(boardMenu + ' button', 'HTMLHTML with embedded assets (.zip)'));
  const boardFiles = unzipSync(await file('source.zip'));
  assert.ok(new TextDecoder().decode(boardFiles['source.html']).includes('Source title'));

  await click(page('button[title="Export artboard · ' + dest + '"]'));
  await waitFor(`Boolean(${find(boardMenu + ' button', 'HTML1 linked assets excluded')})`);
  await click(page('button[title="Export artboard · ' + dest + '"]'));
  await exportTab('Delivery ZIPChoose visible HTML artboards on this page');
  if (!await evaluate(`(${find(picker + ' button', 'Select all')})?.disabled`)) await click(find(picker + ' button', 'Select all'));
  await waitFor(`${page(picker)}.innerText.includes("Check Destination.")`);
  await click(checkbox(dest));
  await waitFor(`!${page(picker)}.innerText.includes("Check Destination.")`);
  await click(find(picker + ' button', 'Export 1 of 2 as HTML'));
  const delivery = unzipSync(await file(title + '-delivery.zip'));
  assert.deepEqual(Object.keys(delivery), ['01-source.html']);
  assert.match(new TextDecoder().decode(delivery['01-source.html']), /Source title/);

  const projectFolder = path.join(folder, 'project');
  await fs.mkdir(projectFolder);
  await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: projectFolder });
  await exportTab('Backup');
  await click(choice('Project backup (ZIP)All pages, hidden artboards, originals and comments'));
  const projectFiles = unzipSync(await file(path.join('project', title + '-backup.zip')));
  assert.equal(JSON.parse(new TextDecoder().decode(projectFiles['project.json'])).canvasTitle, title);

  await send('Page.navigate', { url: pathToFileURL(path.join(folder, title + '.html')).href });
  await waitFor(`document.querySelector('iframe')?.srcdoc.includes('Source title')`);
  assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("option"), el=>el.textContent)'), [source, dest]);
  await evaluate('document.querySelector("select").selectedIndex=1; document.querySelector("select").dispatchEvent(new Event("change"));');
  await waitFor('document.querySelector("iframe")?.srcdoc.includes("Destination</section>")');
  console.log('PASS share/export: browser bridge publication, HTML, selected PNG 1×, PNG ZIP 2×, combined PDF, artboard and project ZIPs');
}

// Drive the actual MCP App UI through a host that has server tools but no downloadFile.
export async function testHostedExports(browser, callTool, projectId, folder) {
  const { withEmbeddedHost } = await import('./embedded-host.mjs');
  const doc = "document.querySelector('iframe').contentDocument";
  const byText = (label, selector = 'button') => `Array.from(${doc}.querySelectorAll(${JSON.stringify(selector)})).find(e=>e.textContent.trim()===${JSON.stringify(label)})`;
  const click = async expression => {
    await browser.waitFor(`Boolean(${expression}) && !(${expression}).disabled`);
    await browser.evaluate(`(${expression}).click()`);
  };
  async function formats(label) {
    await click(`${doc}.querySelector('button[title="Share and export"]')`);
    await click(byText('Export', '[role=tab]'));
    await click(byText(label, '[role=dialog] button'));
  }
  async function saved(name) {
    const file = path.join(folder, name);
    await browser.waitFor(`${doc}.body.innerText.includes(${JSON.stringify('Saved to ' + file)})`);
    assert.ok(await browser.evaluate(`Boolean(${byText('Show file')})`));
    return fs.readFile(file);
  }
  async function chooseTwo() {
    const all = byText('Select all', '[data-export-picker] button');
    await browser.waitFor(`Boolean(${all})`);
    if (!await browser.evaluate(`(${all}).disabled`)) await click(all);
    await click(`${doc}.querySelector('[data-export-picker] [role=checkbox][aria-label="Omitted"]')`);
  }
  await withEmbeddedHost(async host => {
    await browser.send('Page.navigate', { url: host + '/?exportTest' });
    await browser.waitFor('window.fixture?.ready');
    await browser.evaluate(`window.fixture.open(${JSON.stringify(projectId)})`);
    await browser.waitFor(`${doc}?.body?.innerText.includes('Share fixture') && ${doc}.querySelectorAll('iframe[title="Artboard"]').length === 3`);
    await browser.evaluate("Object.defineProperty(document.querySelector('iframe').contentWindow.navigator, 'clipboard', { configurable: true, value: undefined })");
    await click(`${doc}.querySelector('button[title="Share and export"]')`);
    await click(byText('Publish','[role=tab]'));
    const address = `${doc}.querySelector('input[aria-label="Publishing endpoint"]')`;
    assert.equal(await browser.evaluate(`${address}.value`), '');
    await fill(browser, address, endpoint);
    await click(byText('Publish and copy public link', '[role=dialog] button'));
    const shareUrl = await browser.waitFor(`${doc}.querySelector('input[aria-label="Public link"]')?.value`);
    assert.equal(shareUrl, expectedLink);
    await click(`${doc}.querySelector('button[aria-label="Close sharing"]')`);
    await formats('HTMLStandalone page');
    assert.match((await saved('Share fixture.html')).toString(), /sandbox="allow-scripts"/);
    await formats('PDFDocument for printing and sharing');
    await chooseTwo();
    await click(byText('Export 2 as PDF'));
    assert.equal((await PDFDocument.load(await saved('Share fixture.pdf'))).getPageCount(), 2);
    await formats('PNGImage');
    await chooseTwo();
    await click(byText('1×', '[data-export-picker] button'));
    await click(byText('Export 2 of 3 as PNG'));
    const pngs = unzipSync(await saved('Share fixture.zip'));
    assert.deepEqual(Object.keys(pngs), ['01-source.png', '02-destination.png']);
    assert.equal(Buffer.from(pngs['01-source.png']).readUInt32BE(16), 360);
    await formats('Delivery ZIPChoose visible HTML artboards on this page');
    await chooseTwo();
    await click(byText('Export 2 of 3 as HTML'));
    const delivery = unzipSync(await saved('Share fixture-delivery.zip'));
    assert.deepEqual(Object.keys(delivery), ['01-source.html', '02-destination.html']);
    await formats('Backup');
    await click(byText('Project backup (ZIP)All pages, hidden artboards, originals and comments', '[role=dialog] button'));
    const project = unzipSync(await saved('Share fixture-backup.zip'));
    assert.equal(JSON.parse(new TextDecoder().decode(project['project.json'])).id, projectId);
  }, (name, args) => callTool(name, { ...args, projectId: args.projectId || projectId }));
  console.log('PASS embedded publishing with external fetch blocked and clipboard unavailable');
  console.log('PASS embedded host without downloadFile: actual offline HTML, 2-of-3 PDF and 1× PNG ZIP, project ZIP, saved paths and collision handling');
}

/** The Codex in-app browser may expose download APIs without delivering a file. */
export async function testCodexPanelExports(browser, url, folder) {
  const panel = new URL(url);
  panel.searchParams.set('panel', 'codex');
  await browser.send('Page.navigate', { url: panel.href });
  await browser.waitFor(`document.body?.innerText.includes('Share fixture') && document.querySelectorAll('iframe[title="Artboard"]').length === 3`);
  await browser.evaluate(`const nextUrl = new URL(location.href); nextUrl.searchParams.delete('panel'); history.replaceState(null, '', nextUrl);
    window.showSaveFilePicker = () => { throw Error('unexpected browser picker'); };
    URL.createObjectURL = () => { throw Error('unexpected browser download'); };`);
  const button = label => `Array.from(document.querySelectorAll('button')).find(e=>e.textContent.trim()===${JSON.stringify(label)})`;
  const click = async expr => {
    await browser.waitFor(`Boolean(${expr}) && !(${expr}).disabled`);
    await browser.evaluate(`(${expr}).click()`);
  };
  async function saveOne(menu, board, command, filename) {
    await click(`document.querySelector('button[title="Share and export"]')`);
    await click(button('Export'));
    await click(button(menu));
    await browser.waitFor(`document.querySelectorAll('[data-export-picker] [role=checkbox]').length === 3`);
    await browser.evaluate(`for (const box of document.querySelectorAll('[data-export-picker] [role=checkbox]')) {
      if ((box.getAttribute('aria-checked') === 'true') !== (box.getAttribute('aria-label') === ${JSON.stringify(board)})) box.click();
    }`);
    await click(button(command));
    const fullPath = path.join(folder, filename);
    await browser.waitFor(`document.body.innerText.includes(${JSON.stringify('Saved to ' + fullPath)})`);
    assert.ok(await browser.evaluate(`Boolean(${button('Show file')})`));
    return fs.readFile(fullPath);
  }
  assert.equal((await saveOne('PNGImage', 'Destination', 'Export 1 of 3 as PNG', 'Destination.png')).readUInt32BE(16), 720);
  const pdf = await saveOne('PDFDocument for printing and sharing', 'Source', 'Export 1 as PDF', 'Source.pdf');
  assert.equal((await PDFDocument.load(pdf)).getPageCount(), 1);
  console.log('PASS Codex browser panel: real selected PNG and PDF saved via MCP, verified after a URL change');
}
