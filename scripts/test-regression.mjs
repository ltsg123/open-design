// Instrument a disposable build only. Every new button or menu branch must
// execute at least once. Assertions in the fixtures check its actual effects.
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { build } from 'vite';
import { chromeExecutable, coverage } from './fixtures/chrome-page.mjs';

assert.ok(chromeExecutable, 'Cannot skip UI regressions. Install Chrome/Chromium or set CHROME_PATH.');
const dir = await mkdtemp(path.join(os.tmpdir(), 'dc-regression-'));
const controls = new Map();

function instrument(source, filename) {
  if (!filename.endsWith('.tsx') || filename.includes('/node_modules/')) return;
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const edits = [];
  function track(node, label) {
    const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    const id = String(controls.size);
    controls.set(id, path.basename(filename) + ':' + line + ' ' + label.replace(/\s+/g, ' ').slice(0, 75));
    // Insert around the expression so nested callbacks retain their own probes.
    edits.push([node.getStart(), `(...args) => { window.__dcHit("${id}"); return (`], [node.end, ')(...args); }']);
  }
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText();
      const attr = key => node.attributes.properties.find(p => p.name?.getText() === key)?.initializer;
      if (['button', 'PillIconBtn', 'IconMicroBtn'].includes(tag)) {
        assert.ok(attr('onClick')?.expression || attr('onPointerDown')?.expression,
          'Button without an action: ' + node.getText().slice(0,100));
      }
      for (const event of ['onClick', 'onPointerDown', 'onChange']) {
        const handler = attr(event)?.expression;
        if (!handler || /=>\s*\w+\.stopPropagation\(\)$/.test(handler.getText())) continue;
        const label = attr('title') || attr('aria-label') || attr('label') || handler;
        track(handler, tag + ' ' + event + ' ' + label.getText());
      }
    }
    if (ts.isCallExpression(node) && node.expression.getText() === 'exportRow') {
      track(node.arguments[3], node.arguments[0].getText());
    }
    if (ts.isCallExpression(node) && node.expression.getText() === 'action' && node.arguments.length >= 2) {
      // Permanently disabled until instances exist. element-menu asserts disabled.
      const label = node.arguments[0];
      const key = ts.isCallExpression(label) && label.expression.getText() === 't' ? label.arguments[0] : label;
      if (!ts.isStringLiteral(key) || key.text !== 'Detach instance') track(node.arguments[1], label.getText());
    }
    if (ts.isPropertyAssignment(node) && node.name.getText() === 'onSelect') {
      const label = node.parent.properties.find(p => p.name?.getText() === 'label');
      if (label) track(node.initializer, label.initializer.getText());
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  for (const [at, value] of edits.sort((a,b) => b[0] - a[0])) {
    source = source.slice(0, at) + value + source.slice(at);
  }
  return source;
}

try {
  await build({ logLevel: 'warn', build: { outDir: dir },
    plugins: [{ name: 'canvas-control-coverage', enforce: 'pre', transform: instrument }] });
  coverage.app = path.join(dir, 'mcp-app.html');
  await import('./test-mcp.mjs');
  await import('./test-frame.mjs');
  await import('./test-canvas.mjs');
  const missing = [...controls].filter(([id]) => !coverage.hits.has(id)).map(([, label]) => label);
  console.log(`Canvas controls exercised: ${controls.size - missing.length}/${controls.size}`);
  assert.ok(controls.size && !missing.length, 'Add behavioral cases for these controls:\n' + missing.join('\n'));
} finally {
  await rm(dir, { recursive: true, force: true });
}
