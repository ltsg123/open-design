import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Render the same document with and without the editor runtime in the same Chromium
// viewport. The reference is generated per run so platform font differences do not matter.
export async function testVisualFidelity(browser, dir) {
  await build({
    entryPoints: [fileURLToPath(new URL('../../src/utils/artboardFrame.ts', import.meta.url))],
    bundle: true, format: 'iife', globalName: 'frame', outfile: path.join(dir, 'artboard.js'),
  });
  const page = path.join(dir, 'visual.html');
  const width = 384, height = 270;
  await writeFile(page, `<!doctype html><style>
    body { margin:0; background:magenta; font:66px monospace; color:yellow }
    iframe { display:block; border:0; width:${width}px; height:${height}px }
  </style><script src="artboard.js"></script><body><script>
    function show(html, mode) {
      window.painted = false;
      const board = document.createElement('iframe');
      board.setAttribute('sandbox', frame.FRAME_SANDBOX);
      board.onload = () => requestAnimationFrame(() => requestAnimationFrame(() => window.painted = true));
      board.srcdoc = mode ? frame.buildArtboardSrcdoc(html, 'visual', mode) : html;
      document.body.replaceChildren(board);
    }
  </script>`);
  const { send, waitFor, evaluate } = browser;
  await send('Page.navigate', { url: pathToFileURL(page).href });
  await waitFor("typeof window.show === 'function'");
  async function render(html, mode = '') {
    await evaluate(`show(${JSON.stringify(html)}, ${JSON.stringify(mode)})`);
    await waitFor('window.painted');
    const { data } = await send('Page.captureScreenshot', {
      format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 },
    });
    return data;
  }
  const examples = [
    `body{margin:19px;background:linear-gradient(110deg,#f0b2c1,#ffeb99);font:italic 32px/1.2 Georgia}
     main{border-left:8px solid tomato;border-radius:26px;padding:16px;transform:rotate(-2deg)}
     main::before{content:'01 / ';font-size:.5em}`,
    `:root{--accent:#adff00}body[data-surface="custom"]{margin:0;background:#151521;color:var(--accent);font:700 23px/1 monospace}
     main{display:grid;grid-template-columns:1fr 76px;gap:11px;padding:8vw;letter-spacing:-1px}
     @media(max-width:390px){main{border-bottom:2px dashed currentColor}}`,
  ];
  const blank = await render('<!doctype html><body></body>');
  for (const [index, css] of examples.entries()) {
    const html = `<!doctype html><html><head><style>${css}</style></head><body data-surface="custom">
      <main>Sunday 12:30<svg width="65" height="65"><circle cx="32" cy="32" r="28" fill="currentColor"/></svg></main>
    </body></html>`;
    const raw = await render(html);
    assert.ok(raw !== blank, 'Reference must contain artwork');
    for (const mode of ['thumbnail', 'inspect', 'play']) {
      assert.ok(await render(html, mode) === raw, `Artwork ${index + 1} changed in ${mode} mode`);
    }
  }
  console.log('PASS visual fidelity: two original HTML designs match thumbnail, edit and play screenshots');
}
