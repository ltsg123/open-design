import { RELEASE_API, RELEASE_VERSION } from '../src/utils/releaseInfo';

const sixHours = 6 * 60 * 60 * 1000;
const fiveMinutes = 5 * 60 * 1000;

function stableVersion(value: unknown): number[] {
  if (typeof value !== 'string' || value.length > 32 || !/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(value)) {
    throw new Error('Invalid release version');
  }
  const parts = value.split('.').map(Number);
  if (!parts.every(Number.isSafeInteger)) throw new Error('Invalid release version');
  return parts;
}

export function createUpdateChecker(request = fetch, now = Date.now) {
  const releaseManifest = new URL(RELEASE_API);
  let signedUpdate = false;
  let latestVersion: string | null = null;
  let nextCheck = 0;
  let pending: Promise<void> | undefined;

  async function refresh() {
    try {
      const response = await request(releaseManifest, {
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new Error('Release manifest unavailable');
      const { tag_name, draft, prerelease, assets } = await response.json();
      if (draft || prerelease || typeof tag_name !== 'string' || !tag_name.startsWith('v')) throw Error('Invalid release');
      const version = tag_name.slice(1);
      const remote = stableVersion(version);
      const installed = stableVersion(RELEASE_VERSION);
      const difference = remote.findIndex((part, i) => part !== installed[i]);
      latestVersion = difference !== -1 && remote[difference] > installed[difference] ? version : null;
      const names = Array.isArray(assets) ? assets.map(asset => asset?.name) : [];
      signedUpdate = !!latestVersion && names.includes('update.json') && names.includes('open-design.zip');
      nextCheck = now() + sixHours;
    } catch {
      // Keep a previously confirmed update available when the portal is temporarily offline.
      nextCheck = now() + fiveMinutes;
    }
  }

  return async function checkForUpdate() {
    if (process.env.DESIGN_CANVAS_DISABLE_UPDATE_CHECK === '1') {
      return { latestVersion: null, recheckAfterMs: sixHours };
    }
    if (now() >= nextCheck) {
      pending ??= refresh().finally(() => { pending = undefined; });
      await pending;
    }
    return { latestVersion, recheckAfterMs: Math.max(0, nextCheck - now()), ...(signedUpdate && { signedUpdate }) };
  };
}
