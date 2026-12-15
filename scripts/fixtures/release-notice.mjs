import assert from 'node:assert/strict';
import { withEmbeddedHost } from './embedded-host.mjs';

const selector = 'a[aria-label^="View update"]';
const releaseHome = 'https://github.com/ltsg123/open-design/releases/latest';
const narrow = { width: 360, height: 640, deviceScaleFactor: 1, mobile: false };

async function clickNotice(browser, doc) {
  // The host iframe occupies the whole viewport. Hit-testing also catches buttons
  // hidden behind the empty-project overlay or clipped by the narrow toolbar.
  const { x, y } = await browser.waitFor(`(() => {
    const d = ${doc};
    const link = [...d.querySelectorAll('${selector}')].find(a => {
      const r = a.getBoundingClientRect();
      return a.contains(d.elementFromPoint(r.left + r.width/2, r.top + r.height/2));
    });
    if (!link) return false;
    const r = link.getBoundingClientRect();
    return { x:r.left + r.width/2, y:r.top + r.height/2 };
  })()`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await browser.send('Input.dispatchMouseEvent', {
      type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1,
    });
  }
}

export async function testReleaseNoticeBrowser(browser, url) {
  await browser.send('Emulation.setDeviceMetricsOverride', narrow);
  try {
    await browser.send('Page.navigate', { url });
    await browser.waitFor(`document.querySelector('${selector}')?.getAttribute('aria-label').includes('99.0.0')`);
    // Observe a real click without opening the public site from an offline test.
    await browser.evaluate(`document.addEventListener('click', e => {
      const link = e.target.closest('${selector}');
      if (!link) return;
      e.preventDefault();
      window.releaseClick = { href:link.href, target:link.target, trusted:e.isTrusted, noreferrer:link.relList.contains('noreferrer') };
    }, {capture:true,once:true})`);
    await clickNotice(browser, 'document');
    assert.deepEqual(await browser.waitFor('window.releaseClick'), {
      href: releaseHome, target: '_blank', trusted: true, noreferrer: true,
    });
  } finally {
    await browser.send('Emulation.clearDeviceMetricsOverride');
  }
  console.log('PASS standalone update notice: numeric version, narrow toolbar and safe download link');
}

export async function testReleaseNoticeHost(browser) {
  await withEmbeddedHost(async host => {
    const doc = "document.querySelector('iframe').contentDocument";
    const link = `${doc}.querySelector('${selector}')`;
    async function open(query) {
      await browser.send('Page.navigate', { url: host + '/?' + query });
      await browser.waitFor('window.fixture?.ready');
      await browser.evaluate("window.fixture.open('default-board')");
      await browser.waitFor('window.fixture.updateChecks > 0');
      await browser.waitFor(query.includes('empty')
        ? `${doc}.body.innerText.includes('No canvas yet')`
        : `${doc}.title === 'default-board · Open Design'`);
    }
    async function returnLater(status, minutes) {
      await browser.evaluate(`(() => {
        window.fixture.release = ${JSON.stringify(status)};
        const frame = document.querySelector('iframe').contentWindow;
        frame.Date.now = () => Date.now() + ${minutes} * 60 * 1000 + 1000;
        frame.dispatchEvent(new Event('focus'));
      })()`);
      await browser.waitFor('window.fixture.updateChecks === 2');
    }
    await browser.send('Emulation.setDeviceMetricsOverride', narrow);
    try {
      for (const status of ['current', 'rpc-error', 'offline']) {
        await open('release=' + status);
        assert.equal(await browser.evaluate(`Boolean(${link})`), false);
        // The editor stays usable when checking the feed fails.
        await browser.evaluate(`${doc}.querySelector('button[title="Send feedback"]').click()`);
        await browser.waitFor(`Boolean(${doc}.querySelector('dialog[open]'))`);
        if (status === 'offline') {
          await returnLater('new', 5);
          await browser.waitFor(`${link}?.getAttribute('aria-label').includes('99.0.0')`);
          assert.equal(await browser.evaluate(`Boolean(${doc}.querySelector('dialog[open]'))`), true);
        }
      }
      await open('release=new&openLinks');
      await browser.waitFor(`${link}?.getAttribute('aria-label').includes('99.0.0')`);
      await browser.evaluate(`for (let i=0;i<3;i++) document.querySelector('iframe').contentWindow.dispatchEvent(new Event('focus'))`);
      await clickNotice(browser, doc);
      await browser.waitFor('window.fixture.links.length === 1');
      assert.deepEqual(await browser.evaluate('window.fixture.links'), [releaseHome]);
      assert.equal(await browser.evaluate('window.fixture.updateChecks'), 1);
      // Returning to an hours-old canvas must refresh a changed release feed.
      await returnLater('current', 6 * 60);
      await browser.waitFor(`!${link}`);
      await open('release=current&plugin');
      const pluginNotice = `Array.from(${doc}.querySelectorAll('button')).find(b => b.textContent.includes('New version'))`;
      assert.equal(await browser.evaluate(`Boolean(${pluginNotice})`), false);
      await returnLater('new', 6 * 60);
      await browser.waitFor(`${pluginNotice}?.textContent.includes('99.0.0')`);
      await browser.evaluate(`(${pluginNotice}).click()`);
      await browser.waitFor(`${doc}.querySelector('dialog[open]')?.textContent.includes('Update the Open Design plugin marketplace')`);
      assert.deepEqual(await browser.evaluate('window.fixture.installRequests'), []);
      await browser.send('Emulation.setDeviceMetricsOverride', { ...narrow, width: 320 });
      await open('release=new&managed&retry');
      const update = `Array.from(${doc}.querySelectorAll('button')).find(button => button.title === 'Update to Open Design 99.0.0')`;
      await browser.waitFor(`Boolean(${update})`);
      await browser.evaluate(`(${update}).click()`);
      await browser.waitFor(`${doc}.querySelector('dialog[open] [role="alert"]')?.textContent === 'Update signature verification failed.'`);
      await browser.evaluate(`Array.from(${doc}.querySelectorAll('dialog[open] button')).find(b => b.textContent === 'Retry update').click()`);
      await browser.waitFor(`Array.from(${doc}.querySelectorAll('button:disabled')).some(b => b.textContent === 'Restart Codex')`);
      assert.ok(await browser.evaluate(`${doc}.querySelector('header button span').getBoundingClientRect().width > 16`),
        'project name stays visible next to the restart notice at 320px');
      assert.deepEqual(await browser.evaluate('window.fixture.installRequests'), [{ version: '99.0.0' }, { version: '99.0.0' }]);
      assert.deepEqual(await browser.evaluate('window.fixture.links'), []);
      await open('release=new&empty');
      await clickNotice(browser, doc);
      await browser.waitFor(`${doc}.querySelector('dialog[open] input[readonly]')?.value === ${JSON.stringify(releaseHome)}`);
    } finally {
      await browser.send('Emulation.clearDeviceMetricsOverride');
    }
  });
  console.log('PASS embedded update notice: current, offline, focus throttling, host link and empty-board fallback');
}
