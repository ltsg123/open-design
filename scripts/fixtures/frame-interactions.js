import { verifyClipboardImports } from './import-clipboard.js';
import { artboardRuntime } from '../../src/utils/artboardFrame';

const loadId = 'fixture';

function response(type, action) {
  return new Promise((resolve) => {
    function receive({ data }) {
      if (data?.dc !== loadId || data.type !== type) return;
      window.removeEventListener('message', receive);
      resolve(data);
    }
    window.addEventListener('message', receive);
    action();
  });
}

const send = (name, ...args) => window.postMessage({ type: 'cmd', dc: loadId, name, args }, '*');
const command = (type, name, ...args) => response(type, () => send(name, ...args));
const click = (node, shiftKey = false) => response('select', () =>
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey })));
function check(value, message) {
  if (!value) throw new Error(message);
}
function near(actual, expected, label) {
  check(Math.abs(actual - expected) < 0.02, `${label}: expected ${expected}, received ${actual}`);
}
function sameBounds(node, expected) {
  const actual = node.getBoundingClientRect();
  for (const key of ['left', 'top', 'width', 'height']) near(actual[key], expected[key], `${node.id}.${key}`);
}

async function verify() {
  // A host can mount a document before its canvas pane becomes visible.
  document.body.hidden = true;
  const firstLoad = await response('ready', () => artboardRuntime({ loadId, mode: 'inspect', hasScripts: false }));
  check(firstLoad.theme.textStyles.length === 0, 'No rendered text styles while hidden');
  const visible = await response('theme', () => { document.body.hidden = false; });
  check(visible.theme.textStyles.some(style => style.styles.fontSize === '19px'), 'Read theme when visible');
  verifyClipboardImports();
  const first = document.querySelector('#first');
  const second = document.querySelector('#second');
  const following = document.querySelector('#following');
  const nodes = [first, second];
  const parents = nodes.map((node) => node.parentElement);
  const initial = nodes.map((node) => node.getBoundingClientRect());
  const initialStyles = nodes.map((node) => node.getAttribute('style'));
  const followingRect = following.getBoundingClientRect();

  // Exercise the compositor path where Chrome hits the iframe host itself.
  // Pick bare paper explicitly so hitting a child element cannot pass this test.
  const paperX = 2, paperY = 2;
  check([document.body, document.documentElement].includes(document.elementFromPoint(paperX,paperY)), 'bare paper fixture');
  const hostDrag = (phase, dx = 0) => response('event', () =>
    window.postMessage({ dc:loadId, type:'inspectDrag', phase, pointer:7, x:paperX+dx, y:paperY }, '*'));
  window.postMessage({ dc:loadId, type:'boardDrag', enabled:true }, '*');
  for (const end of ['commit', 'cancel']) {
    const down = await hostDrag('start');
    const move = await hostDrag('move', 60);
    const up = await hostDrag(end, 60);
    check(down.kind === 'pointerdown' && move.kind === 'pointermove' &&
      up.kind === (end === 'commit' ? 'pointerup' : 'pointercancel'), 'host press on blank paper routes to the board');
    check(down.pointerId !== 7 && up.pointerId === down.pointerId && move.pointerId === down.pointerId,
      'native and relayed pointer streams stay distinct');
    check(move.clientX - down.clientX === 60 && move.buttons === 1 && up.buttons === 0, 'drag distance and release state');
  }
  window.postMessage({ dc:loadId, type:'boardDrag', enabled:false }, '*');

  for (let i = 0; i < 2; i++) {
    const { info } = await click(first);
    check(!first.isContentEditable && !info.editingText, 'single and repeated clicks select the text element');
  }
  const edge = document.createElement('div');
  edge.innerHTML = '<span>A</span> <span>B</span> <span>C</span>';
  document.body.append(edge);
  const [a,b,c] = edge.children;
  const key = (node, value, shiftKey = false) =>
    node.dispatchEvent(new KeyboardEvent('keydown', { key: value, shiftKey, bubbles: true, cancelable: true }));
  await click(a);
  await response('select', () => key(a, 'Tab', true));
  check(c.hasAttribute('data-dc-sel'), 'Shift+Tab from the first child selects the last sibling');
  await response('select', () => key(c, 'Tab'));
  check(a.hasAttribute('data-dc-sel'), 'Tab from the last sibling selects the first');
  await response('select', () => key(a, 'Enter'));
  check(a.isContentEditable && document.activeElement === a, 'Enter focuses the selected text editor');
  await response('select', () => key(a, 'Escape'));
  await click(first.parentElement);
  const drilled = await response('select', () => key(first.parentElement, 'Enter'));
  check(drilled.info.selectors.length === first.parentElement.children.length, 'Enter selects the direct children of a container');
  await click(a);
  const prefix = await click(b,true);
  check(!prefix.info.canMoveFirst && prefix.info.canMoveLast, 'a contiguous selection at the start can only move to the end');
  await click(b);
  const suffix = await click(c,true);
  check(suffix.info.canMoveFirst && !suffix.info.canMoveLast, 'a contiguous selection at the end can only move to the start');
  edge.replaceChildren(a);
  const only = await click(a);
  check(!only.info.canMoveFirst && !only.info.canMoveLast, 'an only child has no reorder commands');
  edge.append(' bare text');
  check((await click(a)).info.canMoveLast, 'visible bare text is a sibling for source ordering');
  edge.remove();
  await click(first);
  first.setAttribute('aria-label', 'Original label');
  const edit = await response('select', () => first.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })));
  check(edit.info.editingText && getSelection().toString() === 'First', 'double click selects the entire existing text');
  const textMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  first.dispatchEvent(textMenu);
  check(!textMenu.defaultPrevented, 'editing text keeps the native text menu and external clipboard');
  check(first.getAttribute('role') === 'textbox' && first.getAttribute('aria-label') === 'Edit text', 'announce the inline editor');
  const escape = (node) => node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  const closed = await response('select', () => escape(first));
  check(!closed.info.editingText && closed.info.selector === '#first', 'Escape keeps the element selected');

  check(!first.hasAttribute('role') && first.getAttribute('aria-label') === 'Original label', 'restore the author’s accessibility attributes');
  first.removeAttribute('aria-label');

  const destination = parents[0].querySelector('p:nth-child(2)');
  const point = destination.getBoundingClientRect();
  const x = Math.round(point.left + 12);
  const y = Math.round(point.top + 3);
  window.postMessage({ dc: loadId, type: 'mode', mode: 'text' }, '*');
  // Barrier for the async mode message before simulating the click into a transformed parent.
  await response('editsSettled', () => window.postMessage({ dc: loadId, type: 'settleEdits', request: 1 }, '*'));
  const insertion = await response('edited', () =>
    destination.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true, cancelable: true })));
  const inserted = destination.lastElementChild;
  check(destination.style.position === 'relative' && inserted.style.position === 'absolute', 'new text is anchored to the clicked parent');
  check(!inserted.style.width && !inserted.style.height && inserted.style.fontFamily === getComputedStyle(destination).fontFamily, 'new text keeps the local typeface and sizes to its content');
  check(!insertion.bodyHtml.includes('data-dc-editing') && insertion.bodyHtml.includes('Your text here'), 'first history entry saves just the placeholder');
  check(inserted.isContentEditable && getSelection().toString() === 'Your text here', 'inserted text has focus with placeholder selected');
  const placed = inserted.getBoundingClientRect();
  near(placed.left, x, 'inserted x');
  near(placed.top, y, 'inserted y');
  check(insertion.info.rect.width < 130 && insertion.info.rect.height < 35, 'inserted selection hugs the placeholder');
  const updated = await response('select', () => document.execCommand('insertText', false, 'Hi'));
  check(updated.info.editingText && updated.info.rect.width < placed.width / 2, 'typing replaces the placeholder and remeasures');
  const savedText = await response('edited', () => escape(inserted));
  check(!savedText.info.editingText && savedText.info.text === 'Hi' && !savedText.bodyHtml.includes('Your text here'), 'second history entry saves edits on Escape');
  await command('edited', 'delete');
  check(!destination.children.length, 'remove the fixture text without affecting the parent');

  await click(first);
  const { info } = await click(second, true);
  check(info.selectors.join() === '#first,#second' && info.mixedStyles.includes('fontSize'), 'mixed selection');
  check((await click(first, true)).info.selectors.join() === '#second', 'Shift-click removes one member');
  await click(first, true);
  await command('edited', 'wrap', 'group');
  nodes.forEach((node, i) => sameBounds(node, initial[i]));
  await command('select', 'select', '', true);
  check((await click(first)).info.isGroup, 'click reselects the group across parents');
  await command('edited', 'ungroup');
  check((await click(first)).info.selectors.length === 1, 'ungroup releases the members');
  await click(second, true);

  for (const layout of ['flex', 'grid']) {
    await command('edited', 'wrap', layout);
    check(first.parentNode === second.parentNode && getComputedStyle(first.parentElement).display === layout, 'shared ' + layout);
    sameBounds(following, followingRect);
    await command('edited', 'ungroup');
    nodes.forEach((node, i) => {
      check(node.parentElement === parents[i] && node === parents[i].firstElementChild, 'restore original order');
      sameBounds(node, initial[i]);
    });
    check(!document.querySelector('[data-dc-slot],[data-dc-origin]'), 'remove layout placeholders');
  }

  // Two rotated, scaled parents exercise the frame's mapping from canvas to each element.
  const scale = (phase) => command(phase === 'commit' ? 'edited' : 'select', 'scale', 150, phase, { x: -.5, y: -.5 });
  function checkScaled() {
    const right = Math.max(...initial.map((r) => r.right));
    const bottom = Math.max(...initial.map((r) => r.bottom));
    nodes.forEach((node, i) => {
      const r = node.getBoundingClientRect();
      near(r.left, right + (initial[i].left - right) * 1.5, 'anchored x');
      near(r.top, bottom + (initial[i].top - bottom) * 1.5, 'anchored y');
      near(r.width, initial[i].width * 1.5, 'scaled width');
      near(r.height, initial[i].height * 1.5, 'scaled height');
    });
  }
  await scale('preview');
  checkScaled();
  await scale('cancel');
  nodes.forEach((node, i) => {
    sameBounds(node, initial[i]);
    check(node.getAttribute('style') === initialStyles[i], 'cancel restores inline styles');
  });
  const committed = await scale('commit');
  checkScaled();
  const saved = new DOMParser().parseFromString(committed.bodyHtml, 'text/html');
  check(saved.querySelector('#first').style.transform && saved.querySelector('#second').style.transform, 'persist both transforms');
  check(!saved.querySelector('[data-dc-sel],[data-dc-hover],[data-dc-scaling]'), 'omit transient editing markers');
  await command('edited', 'updateAttribute', 'data-dc-locked', 'true');
  send('updateStyle', { opacity: '0.2' });
  await command('select', 'select', '#first', true);
  check(nodes.every((node) => !node.style.opacity), 'lock protects every selected member');
}

verify().then(() => { document.querySelector('#result').textContent = 'passed'; })
  .catch((error) => { document.querySelector('#result').textContent = error.stack; });
