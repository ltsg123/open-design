import assert from 'node:assert/strict';
import { saved } from './canvas-driver.mjs';

export async function testArrangement({ ui, open, data, size }) {
  await size(1320, 920);
  const project = await open();
  const boards = await project.add('One', 'Two', 'Three', 'Locked', 'Outside');
  const initial = await project.read();
  const left = [60, 370, 800, 1020, 1030], top = [0, 230, 500, 250, 490];
  const artboards = initial.artboards.map((board, i) => ({
    ...board, x:left[i], y:top[i], width:200, height:140, locked:i===3,
  }));
  await data('app_save_board', {project:{...initial,artboards}});
  const { waitFor, q, click, key, send, press, point, replace, evaluate } = ui;
  await send('Page.navigate', {url:project.url});
  const header = i => q(`[data-canvas-object="${boards[i].id}"] button[title="Double-click to rename artboard"]`);
  const cmd = label => q(`[aria-label="Arrange selection"] button[aria-label="${label}"]`);
  await ui.frameBounds(ui.frame(boards[2].id));
  for (const i of [0,1,2,3]) {
    await press(await point(header(i)), 'left', i ? 8 : 0);
    if (i) await waitFor(`document.querySelectorAll('[data-selection-member]').length === ${i+1}`);
  }
  const position = (axis, values) => saved(project.read, p =>
    p.artboards.every((board,i) => Math.abs(board[axis]-values[i]) < .01));
  for (const [name, axis, target] of [
    ['Align left','x',60], ['Center horizontally','x',430], ['Align right','x',800],
    ['Align top','y',0], ['Center vertically','y',250], ['Align bottom','y',500],
    ['Space horizontally','x', [60,430,800]], ['Space vertically','y',[0,250,500]],
  ]) {
    await click(cmd(name));
    const original = axis === 'x' ? left : top;
    await position(axis, [...(Array.isArray(target) ? target : Array(3).fill(target)),...original.slice(3)]);
    await key('z','KeyZ',2);
    await position(axis, original);
  }
  await replace(q('[aria-label="Selection gap (px)"]'), '24');
  await click(cmd('Space horizontally'));
  await position('x',[60,284,508,1020,1030]);
  await size(350,740);
  await waitFor(`${cmd('Space vertically')}.getBoundingClientRect().right < innerWidth`);
  assert.equal(await evaluate('document.querySelectorAll("[data-selection-member]").length'), 4);
  await evaluate('window.beforeReload=true');
  await send('Page.reload');
  await waitFor(`!window.beforeReload && !!${header(2)}`);
  assert.equal(await evaluate(`parseFloat(${ui.board(boards[2].id)}.style.left)`), 508);
  console.log('PASS six alignments, two distributions, custom gap, locked and unselected boards, undo and reload');
}
