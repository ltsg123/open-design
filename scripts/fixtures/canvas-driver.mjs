import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

// The embedded host fills the viewport, so both routes use the same screen coordinates.
// Never use element.click() here: clipped, covered and disabled controls should fail.
export function canvasDriver(browser, embedded = false) {
  const { evaluate, waitFor, send } = browser;
  const doc = embedded ? "document.querySelector('iframe').contentDocument" : 'document';
  const q = selector => `${doc}.querySelector(${JSON.stringify(selector)})`;
  const all = selector => `Array.from(${doc}.querySelectorAll(${JSON.stringify(selector)}))`;
  const title = name => q(`button[title^="${name}"]`);
  const button = (name, scope = '') => `${all(scope + ' button')}.find(b => b.textContent.trim() === ${JSON.stringify(name)})`;
  const item = label => `${all('[role=menu] button')}.find(b => b.firstElementChild.firstChild.textContent === ${JSON.stringify(label)})`;
  const board = id => q(`[data-canvas-object="${id}"]`);
  const frame = id => q(`[data-canvas-object="${id}"] iframe`);
  const rect = async expr => evaluate(`(${expr}).getBoundingClientRect().toJSON()`);
  const point = async (expr, fx = .5, fy = .5) => {
    await waitFor(`Boolean(${expr})`);
    const r = await rect(expr);
    return { x: r.x + fx * r.width, y: r.y + fy * r.height };
  };
  const mouse = (type, p, button = 'left', modifiers = 0) => send('Input.dispatchMouseEvent', {
    type, ...p, modifiers, button, clickCount: type === 'mouseMoved' ? 0 : 1,
    buttons: type === 'mouseReleased' ? 0 : ({ left: 1, middle: 4, right: 2 })[button],
  });
  async function press(p, button = 'left', modifiers = 0) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p, modifiers });
    await mouse('mousePressed', p, button, modifiers);
    await mouse('mouseReleased', p, button, modifiers);
  }
  async function drag(p, dx, dy, button = 'left', lastMove = 1) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p });
    await mouse('mousePressed', p, button);
    for (const t of [.35, lastMove]) await mouse('mouseMoved', { x: p.x + t * dx, y: p.y + t * dy }, button);
    await mouse('mouseReleased', { x: p.x + dx, y: p.y + dy }, button);
  }
  async function click(expr) {
    await waitFor(`(${expr}) && !(${expr}).disabled`);
    // Scroll only intentional scrolling containers. Scrolling the hidden canvas
    // viewport or the application shell would hide actual layout regressions.
    await evaluate(`(() => {
      const el = ${expr};
      for (let n = el.parentElement; n; n = n.parentElement) {
        if (!['auto','scroll'].includes(getComputedStyle(n).overflowY)) continue;
        const r = el.getBoundingClientRect(), box = n.getBoundingClientRect();
        if (r.bottom > box.bottom || r.top < box.top) n.scrollTop += r.top - box.top - box.height / 2;
      }
    })()`);
    const hit = `(() => {
      const el = ${expr};
      if (!el) return false;
      const r = el.getBoundingClientRect(), x = r.left + r.width/2, y = r.top + r.height/2;
      return el.contains(${doc}.elementFromPoint(x,y)) && {x,y};
    })()`;
    const p = await waitFor(hit);
    await press(p);
  }
  const menu = async label => {
    await click(item(label));
    await waitFor(`!${q('[role=menu]')}`);
  };
  const key = async (key, code = key, modifiers = 0) => {
    for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent', {
      type, key, code, modifiers, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0)
        : ({ Enter: 13, Escape: 27, Delete: 46, Tab: 9, ArrowDown: 40, ArrowUp: 38 })[key],
    });
  };
  const type = text => send('Input.insertText', { text });
  const replace = async (expr, text) => {
    await click(expr);
    await evaluate(`(${expr}).select()`);
    await type(text);
  };
  const field = (label, control = 'input') =>
    `${all('aside span.truncate')}.find(s => s.textContent === ${JSON.stringify(label)})?.parentElement.parentElement.querySelector(${JSON.stringify(control)})`;
  const compact = (label, control = 'input') =>
    `${all('aside span.block')}.find(s => s.textContent === ${JSON.stringify(label)})?.parentElement.querySelector(${JSON.stringify(control)})`;
  async function choose(expr, value) {
    await waitFor(`!!(${expr})`);
    const [index, target, prefix] = await evaluate(`(() => {
      const el = ${expr};
      el.focus();
      const options = Array.from(el.options);
      const target = options.findIndex(o => o.value === ${JSON.stringify(value)});
      return [el.selectedIndex, target, options[target]?.text.at(0)];
    })()`);
    assert.ok(target >= 0 && target !== index, 'Expected a different option: ' + value);
    // Native select popups are OS-specific. Use the focused select's type-ahead.
    await send('Input.dispatchKeyEvent', { type:'char', text:prefix });
  }
  async function color(expr, value) {
    await click(expr);
    await click(button('Custom', '[role=dialog]'));
    await replace(q('input[aria-label="Hex color"]'), value);
    await key('Enter');
    await waitFor(`${q('input[aria-label="Hex color"]')}.value === '${value}'`);
    await key('Escape');
    await waitFor(`!${q('input[aria-label="Hex color"]')}`);
  }
  return { ...browser, doc, q, all, title, button, item, board, frame, rect, point, press, mouse, drag, click, menu, key, type, replace, field, compact, choose, color };
}

export async function saved(read, predicate) {
  const deadline = Date.now() + 5000;
  do {
    const project = await read();
    if (predicate(project)) return project;
    await delay(40);
  } while (Date.now() < deadline);
  assert.fail('MCP did not persist ' + predicate);
}
