import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

export async function testUpdateCheck(tmpDir, currentVersion) {
  const outfile = path.join(tmpDir, 'update-check.mjs');
  await build({ entryPoints: [fileURLToPath(new URL('../../server/updateCheck.ts', import.meta.url))],
    bundle: true, platform: 'node', format: 'esm', outfile });
  const { createUpdateChecker } = await import(pathToFileURL(outfile));
  const [major, minor, patch] = currentVersion.split('.').map(Number);
  const nextVersion = [major, minor + 10, patch].join('.');
  let clock = 0;
  let calls = 0;
  let result = nextVersion;
  let offline = false;
  let requestDetails;
  const check = createUpdateChecker(async (url, init) => {
    calls++;
    requestDetails = { url, init };
    if (offline) throw new Error('Offline fixture');
    return Response.json({ tag_name: typeof result === 'string' ? 'v' + result : result, url: 'https://example.invalid/' });
  }, () => clock);

  const successTtl = 6 * 3_600_000, retryTtl = 5 * 60_000;
  const previous = process.env.DESIGN_CANVAS_DISABLE_UPDATE_CHECK;
  try {
    process.env.DESIGN_CANVAS_DISABLE_UPDATE_CHECK = '1';
    assert.deepEqual(await check(), { latestVersion: null, recheckAfterMs: successTtl });
    assert.equal(calls, 0);
  } finally {
    if (previous === undefined) delete process.env.DESIGN_CANVAS_DISABLE_UPDATE_CHECK;
    else process.env.DESIGN_CANVAS_DISABLE_UPDATE_CHECK = previous;
  }
  assert.deepEqual(await Promise.all([check(), check(), check()]), Array(3).fill({ latestVersion: nextVersion, recheckAfterMs: successTtl }));
  assert.equal(calls, 1);
  assert.equal(String(requestDetails.url), 'https://api.github.com/repos/ltsg123/open-design/releases/latest');
  assert.deepEqual(requestDetails.init.headers, { Accept: 'application/json' });
  assert.equal(requestDetails.init.credentials, 'omit');
  assert.equal(requestDetails.init.redirect, 'error');
  assert.ok(requestDetails.init.signal instanceof AbortSignal);

  clock = successTtl - 1;
  assert.deepEqual(await check(), { latestVersion: nextVersion, recheckAfterMs: 1 });
  assert.equal(calls, 1);
  clock++;
  offline = true;
  assert.deepEqual(await check(), { latestVersion: nextVersion, recheckAfterMs: retryTtl });
  clock += retryTtl - 1;
  assert.deepEqual(await check(), { latestVersion: nextVersion, recheckAfterMs: 1 });
  assert.equal(calls, 2);
  clock++;
  offline = false;
  result = currentVersion;
  assert.deepEqual(await check(), { latestVersion: null, recheckAfterMs: successTtl });
  assert.equal(calls, 3);

  clock += successTtl;
  result = '0.99.99';
  assert.deepEqual(await check(), { latestVersion: null, recheckAfterMs: successTtl });
  for (const malformed of ['1.2.3-beta', '01.2.3', '1.2', '9.0.99999999999999999999', null, {}]) {
    clock += successTtl;
    result = malformed;
    assert.deepEqual(await check(), { latestVersion: null, recheckAfterMs: retryTtl });
  }
  for (const response of [() => new Response('not JSON'), () => Response.json({ version: nextVersion }, { status: 502 })]) {
    assert.deepEqual(await createUpdateChecker(response, () => 0)(), { latestVersion: null, recheckAfterMs: retryTtl });
  }
  console.log('PASS private update checks: stable version comparison, deduplication, 6h cache and offline retries');
}
