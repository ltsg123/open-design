import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = dirname(fileURLToPath(import.meta.url));
const [mode, target] = process.argv.slice(2);
const offline = mode === '--offline';
if ((mode && !offline) || (offline && !target)) throw new Error('Run node website/build.mjs [--offline output.html]');
const output = offline ? resolve(target) : join(source, '..', 'dist-release', 'site', 'index.html');
const assetDir = join(dirname(output), 'assets');
await mkdir(offline ? dirname(output) : assetDir, { recursive: true });

const read = path => readFile(join(source, path), 'utf8');
let html = await read('index.html');
for (const [file, mime] of [
  ['../plugin/assets/logo.svg', 'image/svg+xml'],
  ['assets/flux.webp', 'image/webp'],
  ['assets/pass.webp', 'image/webp'],
  ['../docs/open-design.mp4', 'video/mp4'],
]) {
  const path = join(source, file);
  let url = 'assets/' + file.split('/').at(-1);
  if (offline) url = 'data:' + mime + ';base64,' + (await readFile(path)).toString('base64');
  else await copyFile(path, join(dirname(output), url));
  html = html.replaceAll(file, url);
}
if (offline) {
  const css = await read('site.css');
  const script = await read('site.js');
  html = html.replace('<link rel="stylesheet" href="site.css">', () => '<style>' + css + '</style>')
    .replace('<script src="site.js" defer></script>', '')
    .replace('</body>', () => '<script>' + script + '</script>\n</body>');
} else {
  html = html.replace(/<p class="version-note">[^<]*<\/p>/, '');
  for (const file of ['site.js', 'site.css']) await copyFile(join(source, file), join(dirname(output), file));
}
await writeFile(output, html);
console.log(output);
