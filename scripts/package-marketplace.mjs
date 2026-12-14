// Publishable Git snapshot. Only these files are copied from the development checkout.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { thirdPartyNotices } from './release/third-party-notices.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const releases = path.resolve(root, process.env.DESIGN_CANVAS_RELEASE_DIR || 'dist-release');
const output = path.join(releases, 'marketplace');
await fs.mkdir(releases, { recursive: true });
const stage = await fs.mkdtemp(path.join(releases, '.marketplace-'));
try {
  const plugin = path.join(stage, 'plugins/design-canvas');
  const manifestFile = '.codex-plugin/plugin.json';
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'plugin', manifestFile), 'utf8'));
  const { version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  await fs.mkdir(path.join(plugin, '.codex-plugin'), { recursive: true });
  await fs.writeFile(path.join(plugin, manifestFile), JSON.stringify({ ...manifest, version }, null, 2) + '\n');
  const marketplace = '.agents/plugins/marketplace.json';
  await fs.mkdir(path.dirname(path.join(stage, marketplace)), { recursive: true });
  await fs.copyFile(path.join(root, 'deploy/marketplace', marketplace), path.join(stage, marketplace));
  for (const asset of ['.mcp.json', 'skills/design-canvas/SKILL.md', 'bin/design-canvas-server.cmd',
    'bin/design-canvas-mcp.mjs', 'assets/mcp-app.html', 'assets/logo.svg']) {
    const dest = path.join(plugin, asset);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(path.join(root, 'plugin', asset), dest);
  }
  await fs.copyFile(path.join(root, 'deploy/marketplace/bin/design-canvas-server'), path.join(plugin, 'bin/design-canvas-server'));
  await fs.chmod(path.join(plugin, 'bin/design-canvas-server'), 0o755);
  await fs.copyFile(path.join(root, 'LICENSE'), path.join(plugin, 'LICENSE'));
  await fs.writeFile(path.join(plugin, 'THIRD-PARTY-NOTICES.txt'), await thirdPartyNotices(root));
  await fs.rm(output, { recursive: true, force: true });
  await fs.rename(stage, output);
  console.log('Packaged ' + manifest.name + ' ' + version + ' at ' + output);
} finally {
  await fs.rm(stage, { recursive: true, force: true });
}
