import fs from 'node:fs/promises';
import path from 'node:path';

export async function thirdPartyNotices(root) {
  const packages = JSON.parse(await fs.readFile(path.join(root, 'package-lock.json'), 'utf8')).packages;
  const notices = [];
  for (const dir of Object.keys(packages).sort()) {
    const dep = packages[dir];
    if (!dir || (dep.dev && dir !== 'node_modules/smol-toml')) continue;
    const names = await fs.readdir(path.join(root, dir)).catch(() => []);
    for (const name of names.filter(name => /^(?:licen[cs]e|copying|notice)(?:[.-].*)?$/i.test(name)).sort()) {
      const data = await fs.readFile(path.join(root, dir, name), 'utf8').catch(() => '');
      if (data) notices.push(dir.split('node_modules/').pop() + ' ' + dep.version + ' — ' + name + '\n' + data);
    }
  }
  return notices.join('\n\n');
}
