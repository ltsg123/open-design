// Run after npm run build. Do not copy arbitrary leftovers from dist-release/ into a release.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './package-release.mjs';
import './package-marketplace.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.resolve(root, process.env.DESIGN_CANVAS_RELEASE_DIR || 'dist-release');
const dest = path.join(out, 'github');
const stage = await fs.mkdtemp(path.join(out, '.github-'));
try {
  const names = ['open-design.zip', 'marketplace.tar.gz', 'open-design.mp4', 'open-design.zh-CN.mp4'];
  await fs.copyFile(path.join(out, names[0]), path.join(stage, names[0]));
  const deterministic = process.platform === 'linux'
    ? ['--sort=name','--mtime=2000-01-01 UTC','--owner=0','--group=0','--numeric-owner'] : [];
  execFileSync('tar', [...deterministic, '-czf', path.join(stage, names[1]), '-C', path.join(out, 'marketplace'), '.'],
    {env:{...process.env, COPYFILE_DISABLE:'1'}});
  for (const name of names.slice(2)) await fs.copyFile(path.join(root, 'docs', name), path.join(stage, name));
  if (process.env.DESIGN_CANVAS_UPDATE_PRIVATE_KEY_FILE) {
    await fs.copyFile(path.join(out, 'update.json'), path.join(stage, 'update.json'));
    names.push('update.json');
  }
  const sums = [];
  for (const name of names) {
    const bytes = await fs.readFile(path.join(stage, name));
    sums.push(createHash('sha256').update(bytes).digest('hex') + '  ' + name);
  }
  await fs.writeFile(path.join(stage, 'SHA256SUMS'), sums.join('\n') + '\n');
  await fs.rm(dest, {recursive:true,force:true});
  await fs.rename(stage, dest);
  console.log('GitHub release files ready at', dest);
} finally {
  await fs.rm(stage, {recursive:true,force:true});
}
