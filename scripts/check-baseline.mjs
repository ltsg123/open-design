// Explicit online check for a latest-release review. Historical and offline
// checkouts can still run npm test without accessing a remote repository.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const git = (...args) => execFileSync('git', args, {
  encoding: 'utf8', timeout: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
}).trim();
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const head = git('rev-parse', 'HEAD');
const tags = new Map();
for (const line of git('ls-remote', '--tags', 'origin', 'refs/tags/v*').split('\n')) {
  const match = line.match(/^([0-9a-f]+)\s+refs\/tags\/v(\d+\.\d+\.\d+)(\^\{\})?$/);
  if (!match) continue;
  const [, hash, release, peeled] = match;
  if (peeled || !tags.has(release)) tags.set(release,hash);
}
const compare = (a,b) => a.localeCompare(b,'en',{numeric:true});
const latest = [...tags.keys()].sort(compare).at(-1);
assert.ok(latest, 'No release tags found on origin.');
const commit = tags.get(latest);
console.log(`Workspace v${version} (${head.slice(0,10)}) · origin v${latest} (${commit.slice(0,10)})`);
const included = spawnSync('git', ['merge-base', '--is-ancestor', commit, head]);
assert.ok(included.status === 0 && compare(version,latest) >= 0,
  `This checkout does not include v${latest}. Fetch origin and check the release branch before running the latest-version suite.`);
