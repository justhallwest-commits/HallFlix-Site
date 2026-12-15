// Studio dashboard: the "Needs attention" list (what's wrong, and where it's fixed), and the newest-build check.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { boot, makeMedia, media } from './helpers.js';

let hf, attention, daysUntil, setLatestBuild, latestBuild, olderVersion, cfg;
const LATEST = { versionCode: 300, versionName: '1.0.300', sha: 'fffffff', built: '2026-12-12T20:00:00Z' };

before(async () => {
  makeMedia();
  hf = await boot();
  ({ attention, daysUntil } = await import('../src/attention.js'));
  ({ setLatestBuild, latestBuild, olderVersion } = await import('../src/releases.js'));
  ({ cfg } = await import('../src/config.js'));
  setLatestBuild(LATEST); // no network in tests
  await hf.api('POST', '/api/setup', { name: 'Jus', password: 'reel-2026', tmdbKey: 'test-key' });
  for (const [name, kind] of [['Movies', 'movies'], ['Shows', 'shows'], ['Prerolls', 'prerolls']]) {
    const l = await hf.api('POST', '/api/studio/libraries', { name, kind, path: path.join(media, name) });
    if (!l.id) throw new Error(JSON.stringify(l));
  }
  await hf.scan.idle();
}, { timeout: 180e3 });
after(async () => { setLatestBuild(null); await hf?.close(); });

test('season countdown and app versions', () => {
  const dec15 = new Date(2026, 11, 15, 14, 30);
  assert.equal(daysUntil('12-15', dec15), 0, 'today');
  assert.equal(daysUntil('12-20', dec15), 5);
  assert.equal(daysUntil('01-02', dec15), 18, 'into next year');
  assert.equal(daysUntil('12-01', dec15), 351, 'already passed this year: next year’s');
  assert.equal(daysUntil('11/4thu', new Date(2026, 10, 1)), 25, 'Thanksgiving 2026 is November 26');
  assert.equal(daysUntil('nonsense', dec15), null);
  assert.equal(olderVersion('1.0.99', '1.0.100'), true, 'numbers compare as numbers');
  assert.equal(olderVersion('1.0.300', '1.0.300'), false);
  assert.equal(olderVersion('', '1.0.300'), false, 'a browser has no app version');
});

test('needs attention: problems first, each with where to fix it', async () => {
  const r = await hf.api('GET', '/api/studio/attention');
  assert.ok(Array.isArray(r.items));
  const order = { bad: 0, warn: 1, info: 2 };
  for (let i = 1; i < r.items.length; i++) assert.ok(order[r.items[i - 1].level] <= order[r.items[i].level], 'worst first');
  for (const x of r.items) {
    assert.ok(x.id && x.title && x.text, `${x.id} says what and why`);
    assert.match(x.href, /^#[a-z]+(\/.*)?$/, `${x.id} links to a Studio page`);
  }
  assert.ok(!r.items.some((x) => x.id === 'tmdb'), 'a key is set');
  assert.ok(!r.items.some((x) => x.id === 'transcoder'), 'the converter answers');
  // The sample shows have no artwork from the fake TMDb, so they're listed with a filtered Artwork link.
  const posters = r.items.find((x) => x.id === 'posters');
  if (posters) assert.equal(posters.href, '#artwork/missing=poster');
  // Pre-rolls: clips but no rule fits every title yet.
  assert.ok(r.items.some((x) => x.id.startsWith('preroll')), 'pre-roll gaps or settings are reported');
  // Needs admin.
  const keep = hf.getCookie(); hf.setCookie('');
  const res = await fetch(`${hf.base}/api/studio/attention`);
  assert.equal(res.status, 401);
  hf.setCookie(keep);
});

test('needs attention: a missing library folder, and a season coming up', async () => {
  const gone = await hf.api('POST', '/api/studio/libraries', { name: 'Gone', kind: 'movies', path: path.join(media, 'Gone') }).catch((e) => e);
  // The Studio won't add a folder that isn't there, so make it, add it, then take it away.
  let lib = gone;
  if (!lib?.id) { fs.mkdirSync(path.join(media, 'Gone'), { recursive: true }); lib = await hf.api('POST', '/api/studio/libraries', { name: 'Gone', kind: 'movies', path: path.join(media, 'Gone') }); }
  fs.rmSync(path.join(media, 'Gone'), { recursive: true, force: true });
  await hf.api('POST', '/api/studio/seasons', { name: 'Test Fest', starts: '12-20', ends: '12-24', enabled: true, look: { theme: {}, libraries: {} } });
  const r = await attention({ now: new Date(2026, 11, 15, 12), latest: LATEST });
  const missing = r.items.find((x) => x.id === `lib-missing-${lib.id}`);
  assert.ok(missing, 'the missing folder is reported');
  assert.equal(missing.level, 'bad');
  assert.equal(r.items[0].level, 'bad', 'and it comes first');
  const fest = r.items.find((x) => x.id === 'season-Test Fest');
  assert.ok(fest, 'a season five days away is mentioned');
  assert.match(fest.title, /in 5 days/);
  assert.equal(fest.href, '#seasons');
  const far = await attention({ now: new Date(2026, 9, 1, 12), latest: LATEST });
  assert.ok(!far.items.some((x) => x.id === 'season-Test Fest'), 'not when it is months away');
  await hf.api('DELETE', `/api/studio/libraries/${lib.id}`).catch(() => {});
});

test('needs attention: a newer build, and devices on an older app', async () => {
  const keep = cfg.sha;
  try {
    cfg.sha = 'abc1234';
    let r = await attention({ latest: LATEST });
    const up = r.items.find((x) => x.id === 'update');
    assert.ok(up, 'a newer build is reported');
    assert.match(up.text, /abc1234.*fffffff/);
    assert.match(up.text, /Redeploy/);
    cfg.sha = 'fffffff';
    r = await attention({ latest: LATEST });
    assert.ok(!r.items.some((x) => x.id === 'update'), 'up to date');
    cfg.sha = '';
    r = await attention({ latest: LATEST });
    assert.ok(!r.items.some((x) => x.id === 'update'), 'a local build without a commit can’t tell, so says nothing');
  } finally { cfg.sha = keep; }
  // A Fire TV still on an old app.
  const ua = 'Mozilla/5.0 (Linux; Android 9; AFTMM) Chrome/120 HallFlixApp/1.0.120 Android TV';
  const res = await fetch(`${hf.base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': ua }, body: JSON.stringify({ name: 'Jus', password: 'reel-2026' }) });
  const tok = /hf_token=([^;]+)/.exec(res.headers.get('set-cookie') || '')?.[1];
  await fetch(`${hf.base}/api/boot`, { headers: { authorization: `Bearer ${tok}`, 'user-agent': ua } });
  const r = await attention({ latest: LATEST });
  const apps = r.items.find((x) => x.id === 'apps-behind');
  assert.ok(apps, 'the old app is noticed');
  assert.match(apps.text, /1\.0\.300/);
  assert.match(apps.text, /Fire TV/);
});

test('newest build: cached, and an unreachable check is answered, not thrown', async () => {
  setLatestBuild(null);
  let calls = 0;
  const failing = async () => { calls++; throw new Error('offline'); };
  const a = await latestBuild({ fetcher: failing });
  assert.equal(a.versionCode, 0);
  assert.ok(a.error);
  await latestBuild({ fetcher: failing });
  assert.equal(calls, 1, 'a failed check isn’t retried on every request');
  setLatestBuild(null);
  const ok = async () => ({ json: async () => ({ versionCode: 301, versionName: '1.0.301', sha: '1234567abcdef', signer: 'ab' }) });
  const b = await latestBuild({ fetcher: ok });
  assert.equal(b.versionCode, 301);
  assert.equal(b.sha, '1234567', 'short commit');
  assert.equal((await hf.api('GET', '/api/app/latest')).versionCode, 301, 'the app’s update check uses the same answer');
  setLatestBuild(LATEST);
});
