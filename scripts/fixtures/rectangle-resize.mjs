import assert from 'node:assert/strict';

export async function testRectangleResize(browser, browserUrl, tool, blank) {
  const { evaluate, waitFor, frameBounds, send } = browser;
  const shape = "document.querySelector('[data-canvas-object=rectangle]')";
  const pointer = (type, x, y, buttons) => send('Input.dispatchMouseEvent', {
    type, x, y, buttons, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1,
  });
  for (const grouped of [false, true]) {
    const groupPath = grouped ? ['rectangle-with-label'] : [];
    const id = grouped ? 'group-resize-fixture' : 'rectangle-resize-fixture';
    const initial = { id: 'rectangle', kind: 'rectangle', x: 80, y: 85, width: 194, height: 98,
      fill: '#85a3da', stroke: '#345682', strokeWidth: 1, groupPath };
    const label = { id: 'label', kind: 'text', text: 'Label', x: 130, y: 105, size: 'sm', groupPath };
    const project = { ...blank, id, shapes: [initial], headings: [
      { id: 'fixture-title', kind: 'text', text: 'Rectangles', x: 0, y: 0, size: 'sm' },
      ...(grouped ? [label] : []),
    ] };
    assert.ok((await tool('app_save_board', { project })).structuredContent.ok);
    const url = new URL(browserUrl);
    url.searchParams.set('project', id);
    await send('Page.navigate', { url: url.href });
    await waitFor('Boolean(' + shape + ')');
    const rect = await frameBounds(shape);
    const x = rect.x + rect.width * .8, y = rect.y + rect.height * .6;
    await pointer('mousePressed', x, y, 1);
    await pointer('mouseReleased', x, y, 0);
    const selection = grouped ? "document.querySelector('[data-canvas-multi-selection]')" : shape;
    await waitFor(`Boolean(${selection}?.querySelector('[data-resize-handle=se]'))`);
    const zoom = rect.width / initial.width;
    for (const dir of ['nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e']) {
      const startX = dir.includes('w') ? rect.left : dir.includes('e') ? rect.right : rect.left + rect.width / 2;
      const startY = dir.includes('n') ? rect.top : dir.includes('s') ? rect.bottom : rect.top + rect.height / 2;
      const dx = dir.includes('w') ? -18 : dir.includes('e') ? 18 : 7;
      const dy = dir.includes('n') ? -16 : dir.includes('s') ? 16 : 7;
      const cursor = await evaluate('getComputedStyle(document.elementFromPoint(' + startX + ',' + startY + ')).cursor');
      await pointer('mousePressed', startX, startY, 1);
      await pointer('mouseMoved', startX + dx, startY + dy, 1);
      if (dir === 'n') {
        await pointer('mouseMoved', startX, startY, 1);
        const returned = await frameBounds(shape);
        assert.ok(Math.abs(returned.height - rect.height) < 1, id + ' restores its height when dragged back');
        await pointer('mouseMoved', startX + dx, startY + dy, 1);
      }
      await pointer('mouseReleased', startX + dx, startY + dy, 0);
      const after = await frameBounds(shape);
      const deltas = [after.left - rect.left, after.right - rect.right, after.top - rect.top, after.bottom - rect.bottom];
      const expected = [dir.includes('w') ? dx : 0, dir.includes('e') ? dx : 0, dir.includes('n') ? dy : 0, dir.includes('s') ? dy : 0];
      assert.ok(deltas.every((value, i) => Math.abs(value - expected[i]) < 1.5),
        id + ' ' + dir + ' edges moved ' + deltas + ', expected ' + expected);
      assert.equal(cursor, ({ n: 'ns', s: 'ns', w: 'ew', e: 'ew', nw: 'nwse', se: 'nwse', ne: 'nesw', sw: 'nesw' })[dir] + '-resize');
      if (dir === 'e') {
        const deadline = Date.now() + 5000;
        let saved;
        do {
          saved = (await tool('app_get_board', { projectId: id })).structuredContent.project;
          if (Math.abs(saved.shapes[0].width - after.width / zoom) < 1) {
            break;
          }
          await new Promise(resolve => setTimeout(resolve, 50));
        } while (Date.now() < deadline);
        assert.ok(Math.abs(saved.shapes[0].width - after.width / zoom) < 1);
        assert.ok(Math.abs(saved.shapes[0].height - after.height / zoom) < 1);
        if (grouped) {
          const savedLabel = saved.headings.find(h => h.id === label.id);
          assert.ok(savedLabel.x > label.x);
          assert.equal(savedLabel.y, label.y);
        }
      } else {
        for (const type of ['keyDown', 'keyUp']) {
          await send('Input.dispatchKeyEvent', { type, key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 });
        }
        await waitFor('Math.abs(' + shape + '.getBoundingClientRect().width - ' + rect.width + ') < 1 && Math.abs(' + shape + '.getBoundingClientRect().height - ' + rect.height + ') < 1');
      }
    }
  }
  console.log('PASS rectangle resize: four edge midpoints, orthogonal drift, four corners, undo and save with and without grouped text');
}
