// The newest published build: version.json, which every build on main publishes to the "apps" release beside the APK.
// The Android app checks it to offer "Update available", and the Studio dashboard compares it with this server's own build.
export const APPS = 'https://github.com/justhallwest-commits/HallFlix-Site/releases/download/apps';

let cache = null; // { at, data, ok }
const FRESH = 15 * 60e3, RETRY = 5 * 60e3; // a failed check is tried again after five minutes, not on every request
const UNKNOWN = { versionCode: 0, versionName: '', signer: '', sha: '', apk: `${APPS}/hallflix.apk`, built: null, error: 'The newest version couldn’t be checked' };

/** { versionCode, versionName, signer, sha, apk, built } of the newest build, checked at most every 15 minutes. */
export async function latestBuild({ fetcher = fetch } = {}) {
  if (!cache || Date.now() - cache.at > (cache.ok ? FRESH : RETRY)) {
    try {
      const v = await (await fetcher(`${APPS}/version.json`, { signal: AbortSignal.timeout(8000) })).json();
      cache = { at: Date.now(), ok: true, data: { versionCode: +v.versionCode || 0, versionName: String(v.versionName || ''), signer: String(v.signer || ''),
        sha: String(v.sha || '').slice(0, 7), apk: `${APPS}/hallflix.apk`, built: v.built || null } };
    } catch {
      // Keep serving the last good answer; with none, say it couldn't be checked.
      cache = cache?.ok ? { ...cache, at: Date.now() - FRESH + RETRY } : { at: Date.now(), ok: false, data: UNKNOWN };
    }
  }
  return cache.data;
}

/** For tests: forget the cached build, or set one. */
export function setLatestBuild(data) { cache = data ? { at: Date.now(), ok: true, data: { ...UNKNOWN, error: undefined, ...data } } : null; }

/** Is app version a older than b? Versions like "1.0.209". */
export function olderVersion(a, b) {
  if (!a || !b) return false;
  return String(a).localeCompare(String(b), undefined, { numeric: true }) < 0;
}
