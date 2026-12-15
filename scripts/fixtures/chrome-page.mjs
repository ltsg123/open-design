import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';

export const coverage = { app: null, hits: new Set() };
export const chromeExecutable = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(existsSync);

/** Drive local fixtures in an isolated browser over its private DevTools pipe. */
export async function openChromePage(chrome, profile) {
  const child = spawn(chrome, ['--headless', '--lang=en-US', '--accept-lang=en-US', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    '--disable-dev-shm-usage', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--no-default-browser-check', '--disable-component-update',
    '--use-mock-keychain', '--password-store=basic', '--remote-debugging-pipe', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const exited = once(child, 'exit');
  let nextId = 0;
  let buffer = '';
  const pending = new Map();
  child.stdio[4].setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.method === 'Runtime.bindingCalled' && message.params.name === '__dcHit') {
        coverage.hits.add(message.params.payload);
      }
      pending.get(message.id)?.(message);
    }
  });
  function call(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        const phase = params.awaitPromise ? ' (waiting for page promise)' : '';
        reject(new Error(`Timed out calling ${method}${phase}`));
      }, method === 'Target.createTarget' ? 30000 : 10000);
      pending.set(id, ({ error, result }) => {
        clearTimeout(timer);
        pending.delete(id);
        if (error) reject(new Error(error.message));
        else resolve(result);
      });
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  }
  async function close() {
    if (child.exitCode !== null || child.signalCode !== null) return;
    // Let Chrome drain profile writes and shut down its children before the
    // fixture removes the directory. Bound the wait for a hung browser.
    const fallback = setTimeout(() => child.kill('SIGKILL'), 5000);
    try {
      if (child.stdio[3].writable) {
        child.stdio[3].write(JSON.stringify({ id: ++nextId, method: 'Browser.close' }) + '\0');
      }
      await exited;
    } finally {
      clearTimeout(fallback);
    }
  }
  try {
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => call(method, params, sessionId);
    if (coverage.app) {
      await send('Runtime.enable');
      await send('Runtime.addBinding', { name: '__dcHit' });
    }
    const evaluate = async expression => {
      const { exceptionDetails, result } = await send('Runtime.evaluate', { expression, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    };
    async function waitFor(expression, timeoutMs = 6000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = await evaluate(expression);
        if (value) return value;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      throw new Error(`Fixture did not reach ${expression}`);
    }
    async function frameBounds(selector) {
      // The canvas fits the project shortly after the first frame is ready.
      // Hit-test the presented surface only after its position has settled.
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression: `new Promise((resolve, reject) => {
          let previous = '', stableSince = performance.now();
          const deadline = stableSince + 6000;
          const check = now => {
            if (now >= deadline) return reject(Error('Element not stable'));
            // An iframe or handle may be replaced between the wait and the next paint.
            let element;
            try { element = (${selector}); } catch (error) { return reject(error); }
            if (!element?.isConnected) {
              previous = '';
              return requestAnimationFrame(check);
            }
            const rect = element.getBoundingClientRect().toJSON();
            const key = JSON.stringify(rect);
            if (key !== previous) { previous = key; stableSince = now; }
            if (now - stableSince >= 120) resolve(rect);
            else requestAnimationFrame(check);
          };
          requestAnimationFrame(check);
        })`, awaitPromise: true, returnByValue: true,
      });
      if (exceptionDetails) throw new Error('Could not measure ' + selector + ': ' + (exceptionDetails.exception?.description || exceptionDetails.text));
      await send('Page.captureScreenshot');
      return result.value;
    }
    return { send, call, evaluate, waitFor, frameBounds, close };
  } catch (error) {
    await close();
    throw error;
  }
}
