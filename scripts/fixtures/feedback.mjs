import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

/** Exercise a narrow editor, actual browser downloads and the Codex local-file path. */
export async function testFeedback(browser, url, tempDir, exportDir) {
  const { version } = JSON.parse(await fs.readFile(new URL('../../package.json', import.meta.url), 'utf8'));
  const browserDownloads = path.join(tempDir, 'feedback-downloads');
  await fs.mkdir(browserDownloads);
  await browser.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: browserDownloads });
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 560, deviceScaleFactor: 1, mobile: false });
  const selector = s => `document.querySelector(${JSON.stringify(s)})`;
  const button = selector('button[title="Send feedback"]');
  const dialog = selector('dialog[open]');
  const input = selector('dialog textarea');
  const save = selector('#offline-feedback button');
  async function click(expr) {
    await browser.waitFor(`Boolean(${expr}) && !(${expr}).disabled`);
    await browser.evaluate(`(${expr}).scrollIntoView({block:"nearest"})`);
    const { x, y } = await browser.evaluate(`(r=>({x:r.left+r.width/2,y:r.top+r.height/2}))((${expr}).getBoundingClientRect())`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await browser.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    }
  }
  try {
    for (const panel of [false, true]) {
      const editor = new URL(url);
      const token = editor.searchParams.get('t');
      assert.ok(token);
      if (panel) editor.searchParams.set('panel', 'codex');
      await browser.send('Page.navigate', { url: editor.href });
      await browser.waitFor('document.querySelector("header")?.innerText.includes("Canvas text fixture")');
      await browser.evaluate('window.showSaveFilePicker = undefined');
      await click(button);
      await browser.waitFor(`Boolean(${dialog})`);
      assert.ok(await browser.evaluate(`${dialog}.innerText.includes('Open Design v${version}')`));
      assert.ok(await browser.evaluate(`${dialog}.innerText.includes('Local build')`));
      const online = await browser.evaluate(`(a=>({url:a.href,target:a.target,referrer:a.referrerPolicy}))(${selector('dialog a[href*="/issues/new"]')})`);
      const entry = new URL(online.url);
      assert.ok(!entry.href.includes(token), 'The issue template must not include local editor credentials');
      assert.equal(entry.protocol, 'https:');
      assert.equal(entry.origin + entry.pathname, 'https://github.com/ltsg123/open-design/issues/new');
      assert.deepEqual([...entry.searchParams], [['title', '[v' + version + '] ']]);
      assert.equal(online.target, '_blank');
      assert.equal(online.referrer, 'no-referrer');
      await click(selector('button[aria-controls="offline-feedback"]'));
      assert.equal(await browser.evaluate(`(${save}).disabled`), true);
      await click(selector('#offline-feedback button + button'));
      assert.ok(await browser.evaluate(`${input}.value.includes('Remove links')`));
      await click(input);
      await browser.evaluate(`${input}.select()`);
      const details = '拖动便签时，文字会移动。';
      await browser.send('Input.insertText', { text: details });
      await click(save);
      await browser.waitFor('document.querySelector("dialog [role=status]")?.textContent.includes("Exported")');
      const folder = panel ? exportDir : browserDownloads;
      let name;
      for (let i = 0; i < 100 && !name; i++) {
        name = (await fs.readdir(folder)).find(file => /^open-design-feedback-.*\.md$/.test(file));
        if (!name) await new Promise(resolve => setTimeout(resolve, 40));
      }
      assert.ok(name, 'Expected a Markdown feedback file');
      const report = await fs.readFile(path.join(folder, name), 'utf8');
      assert.ok(!report.includes(token), 'The feedback template must not include local editor credentials');
      assert.equal(report, `# Open Design feedback\n\nPlugin version ${version}\n\n${details}\n`);
      await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await browser.waitFor(`!${dialog}`);
      await click(button);
      await browser.waitFor(`Boolean(${input})`);
      assert.equal(await browser.evaluate(`(${input}).value`), details);
    }
  } finally {
    await browser.send('Emulation.clearDeviceMetricsOverride');
  }
  console.log('PASS feedback: narrow toolbar, version-only HTTPS link, browser and Codex Markdown exports, retained draft');
}
