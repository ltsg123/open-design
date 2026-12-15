import assert from 'node:assert/strict';

/** Exercise the built application served by the test MCP bridge with real pointer and keyboard events. */
export async function testCanvasText(browser, url) {
  const { evaluate, waitFor, send } = browser;
  const element = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const heading = element('[data-canvas-heading]');
  const editor = element('textarea[aria-label="Canvas text"]');
  const toolbar = element('[role="toolbar"][aria-label="Selection actions"]');
  const textTool = element('button[title="Add text (T)"]');
  const bounds = element => evaluate(`${element}.getBoundingClientRect().toJSON()`);
  const center = rect => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
  const mouse = (type, point, clickCount = 1) => send('Input.dispatchMouseEvent', {
    type, ...point, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount,
  });
  async function click(point, count = 1) {
    await mouse('mousePressed', point, count);
    await mouse('mouseReleased', point, count);
  }
  async function key(key, code, virtualKey, modifiers = 0, text = '') {
    const params = { key, code, windowsVirtualKeyCode: virtualKey, modifiers };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...params, text });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
  }
  const type = text => send('Input.insertText', { text });

  await send('Page.navigate', { url });
  await waitFor('document.querySelector("header")?.textContent.includes("Canvas text fixture")');
  await waitFor(`Boolean(${element('button[aria-label="Zoom, 50%"]')})`);
  const viewport = await bounds('document.querySelector(".canvas-viewport")');
  const origin = center(viewport);
  const outside = { x: origin.x + 120, y: origin.y + 64 };
  async function newText(point) {
    await click(center(await bounds(textTool)));
    await waitFor(`${textTool}.getAttribute("aria-pressed") === "true"`);
    await click(point);
    await waitFor(`${editor} && document.activeElement === ${editor}`);
  }

  await newText(origin);
  assert.equal(await evaluate(`${textTool}.getAttribute('aria-pressed')`), 'false');
  assert.equal(await evaluate(`${editor}.placeholder || ${editor}.value`), '');
  assert.ok((await bounds(heading)).width <= 5, 'Empty text should start at caret width');
  await type('春日');
  const short = await bounds(heading);
  assert.ok(short.width > 5 && short.width < 3 * short.height, 'Two characters must have a tight text box');
  await type('慢游');
  const firstLine = await bounds(heading);
  assert.ok(firstLine.width > short.width * 1.7, 'Input must grow horizontally');
  await key('Enter', 'Enter', 13, 0, '\r');
  await type('山');
  assert.equal(await evaluate(`${editor}.value`), '春日慢游\n山');
  const multiline = await bounds(heading);
  assert.ok(Math.abs(multiline.width - firstLine.width) <= 1, 'The longest line sets the width');
  assert.ok(multiline.height >= firstLine.height * 1.9, 'Enter must grow the box by a line');
  await key('Escape', 'Escape', 27);
  await waitFor(`!${editor} && Boolean(${toolbar})`);

  // Independent clicks on a selected object are not the second click of a double click.
  await click(outside);
  const atText = center(await bounds(heading));
  await click(atText);
  await waitFor(`Boolean(${toolbar})`);
  await click(atText);
  assert.equal(await evaluate(`Boolean(${editor})`), false, 'Repeated single clicks should keep text selected');
  const moved = { x: atText.x + 36, y: atText.y + 24 };
  await mouse('mousePressed', atText);
  await mouse('mouseMoved', moved);
  await mouse('mouseReleased', moved);
  await waitFor(`Math.abs(${heading}.getBoundingClientRect().left - ${multiline.left + 36}) < 1`);

  await click(moved);
  await click(moved, 2);
  await waitFor(`${editor} && document.activeElement === ${editor} && !${toolbar}`);
  assert.equal(await evaluate(`${editor}.value`), '春日慢游\n山');
  assert.equal(await evaluate(`${editor}.selectionStart === ${editor}.value.length && ${editor}.selectionEnd === ${editor}.value.length`), true, 'Double click puts the caret at the end');
  await type('林');
  await click(outside);
  await waitFor(`!${editor} && ${heading}.textContent.includes('山林')`);

  // Empty canvas text becomes a compact placeholder, and can be reopened or undone.
  await newText(outside);
  await click(origin);
  const empty = "Array.from(document.querySelectorAll('[data-canvas-heading]')).at(-1)";
  await waitFor(`!${editor} && document.querySelectorAll('[data-canvas-heading]').length === 2 && ${empty}?.textContent.includes('Double-click to type')`);
  const placeholder = center(await bounds(empty));
  await click(placeholder);
  await click(placeholder, 2);
  await waitFor(`${editor} && document.activeElement === ${editor}`);
  assert.equal(await evaluate(`${editor}.value || ${editor}.placeholder`), '');
  await key('Escape', 'Escape', 27);
  await waitFor(`!${editor}`);
  await key('z', 'KeyZ', 90, 2);
  await waitFor(`document.querySelectorAll('[data-canvas-heading]').length === 1`);
  await key('z', 'KeyZ', 90, 2);
  await waitFor(`${heading}.textContent.includes('春日慢游') && !${heading}.textContent.includes('林')`);
  await key('z', 'KeyZ', 90, 2);
  await waitFor(`Math.abs(${heading}.getBoundingClientRect().left - ${multiline.left}) < 1`);
  await key('z', 'KeyZ', 90, 2);
  await waitFor(`!${heading}`);
  console.log('PASS canvas text: click, drag, inline editing, content sizing, empty drafts and undo');

  const seeded = element('[data-canvas-object="sticky-fixture"]');
  const body = seeded + '.querySelector("[data-sticky-field=body]")';
  const title = seeded + '.querySelector("[data-sticky-field=title]")';
  const geometry = () => evaluate(`(() => {
    const rect = node => node.getBoundingClientRect().toJSON();
    const glyphs = node => { const r = document.createRange(); r.selectNodeContents(node); return rect(r); };
    return [rect(${seeded}), rect(${title}), rect(${body}), ...Array.from(${body}.children, glyphs)];
  })()`);
  const sameGeometry = async (expected, message) => assert.deepEqual(await geometry(), expected, message);
  const before = await geometry();
  const atBody = center(await bounds(body));
  await click(atBody);
  await click(atBody);
  assert.equal(await evaluate(`${body}.isContentEditable`), false);
  await click(atBody, 2);
  await waitFor(`document.activeElement === ${body} && ${body}.isContentEditable`);
  await sameGeometry(before, 'Sticky bounds, title, list markers and text stay in place on edit');
  assert.equal(await evaluate(`getComputedStyle(${body}.firstChild).listStyleType`), 'disc');
  await type(' · 草稿');
  const edited = await geometry();
  await key('Escape', 'Escape', 27);
  await waitFor(`!${body}.isContentEditable`);
  await sameGeometry(edited, 'Saving sticky content keeps identical line layout');
  const atTitle = center(await bounds(title));
  await click(atTitle);
  await click(atTitle, 2);
  await waitFor(`document.activeElement === ${title}`);
  await sameGeometry(edited, 'Editing a title preserves body layout');
  await type('v2');
  await key('Escape', 'Escape', 27);
  await waitFor(`!${title}.isContentEditable && ${title}.textContent.includes('v2')`);
  await click(center(await bounds(element('button[title="Fill color"]'))));
  const fill = element('[role="dialog"][aria-label="Fill color"]');
  assert.deepEqual(await evaluate(`Array.from(${fill}.querySelectorAll('button'), b => b.title)`),
    ['Default yellow', 'Gray', 'Red', 'Orange', 'Green', 'Teal', 'Blue', 'Purple', 'Pink']);
  const purple = fill + '.querySelector("button[title=Purple]")';
  const purpleBg = await evaluate(`getComputedStyle(${purple}).backgroundColor`);
  await click(center(await bounds(purple)));
  await waitFor(`getComputedStyle(${seeded}).backgroundColor === ${JSON.stringify(purpleBg)}`);

  const listButton = element('button[title="List: Bulleted list"]');
  await click(center(await bounds(listButton)));
  await click(center(await bounds(element('button[aria-label="Numbered list"]'))));
  await waitFor(`${body}.tagName === 'OL'`);
  const numbered = await geometry();
  await click(atBody);
  await click(atBody, 2);
  await waitFor(`document.activeElement === ${body}`);
  await sameGeometry(numbered, 'Numbered lists keep indentation and markers while typing');
  await key('Enter', 'Enter', 13, 0, '\r');
  await type('第三项');
  await waitFor(`${body}.children.length === 3`);
  await key('Escape', 'Escape', 27);

  await click(center(await bounds(element('button[title="Add sticky note (S)"]'))));
  await click(origin);
  const newBody = element('[data-sticky-field="body"][contenteditable="true"]');
  await waitFor(`${newBody} && document.activeElement === ${newBody}`);
  const createdRect = await bounds(newBody + '.parentElement');
  assert.ok(Math.abs(createdRect.x - origin.x) < 1 && Math.abs(createdRect.y - origin.y) < 1, 'Sticky starts at click point');
  assert.equal(await evaluate(`getComputedStyle(${newBody}).fontSize`), '14px');
  assert.equal(await evaluate(`${newBody}.parentElement.offsetWidth`), 240);
  await type('行一\n行二');
  const multilineNote = await bounds(newBody + '.parentElement');
  await key('Escape', 'Escape', 27);
  const added = 'Array.from(document.querySelectorAll("[data-sticky-field=body]")).at(-1)';
  await waitFor(`!${newBody} && ${added}.textContent === '行一行二'`);
  assert.deepEqual(await bounds(added + '.parentElement'), multilineNote);
  console.log('PASS sticky notes: stable title, bulleted/numbered/multiline geometry, edit gestures and insertion');
}
