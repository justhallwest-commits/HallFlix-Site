// Linking titles to TMDb: by hand, again, not at all, and an admin's own changes always win.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { boot, makeMedia, media } from './helpers.js';

let hf, tmdb, match, movies, shows, ids = {};
const get = (id) => hf.api('GET', `/api/studio/meta/item/${id}`);
const lists = () => hf.api('GET', '/api/studio/match');
const rescan = async (id) => { await hf.api('POST', '/api/studio/scan', { libraryId: id }); await hf.scan.idle(); };
const find = async (kinds) => (await hf.api('POST', '/api/studio/meta/search', { kinds })).items;
const row = async (id) => (await (await import('../src/db.js')).q1('select * from items where id=$1', [id]));
before(async () => {
  makeMedia(); hf = await boot(); tmdb = await import('../src/tmdb.js'); match = await import('../src/match.js');
  await hf.api('POST', '/api/setup', { name: 'Jus', password: 'reel-2026', tmdbKey: 'test-key' });
  movies = (await hf.api('POST', '/api/studio/libraries', { name: 'Movies', kind: 'movies', path: path.join(media, 'Movies') })).id;
  shows = (await hf.api('POST', '/api/studio/libraries', { name: 'Shows', kind: 'shows', path: path.join(media, 'Shows') })).id;
  await hf.scan.idle();
  for (const x of await find('movie')) ids[x.title] = x.id;
  ids.show = (await find('show')).find((x) => x.title === 'Harbor Lights').id;
}, { timeout: 180e3 });
after(async () => { await hf?.close(); });

test('names compare without accents, and other spellings are tried', () => {
  assert.equal(tmdb.norm('Amélie & Co.'), tmdb.norm('Amelie and Co'));
  assert.ok(tmdb.variants('Deep Field Extended Edition').includes('Deep Field'));
  assert.ok(tmdb.variants('Deep Field - Special').includes('Deep Field'));
  const it = { tmdb_id: 5, title: 'Heat Wave Returns', year: 1999 };
  assert.match(match.doubt(it, { title: 'Night Drive', year: 1999 }), /Night Drive/);
  assert.match(match.doubt(it, { title: 'Heat Wave Returns', year: 2019 }), /2019/);
  assert.equal(match.doubt({ ...it, extra: { linkOk: true } }, { title: 'Night Drive', year: 1950 }), null);
  assert.equal(match.doubt({ ...it, locked: { title: true } }, { title: 'Night Drive', year: 1999 }), null);
});

test('an unlinked movie: search, link, and everything changed by hand stays', async () => {
  const id = ids['Quiet Orbit'];
  assert.deepEqual((await lists()).unlinked.map((x) => x.id), [id]);
  assert.equal((await hf.api('GET', `/api/items/${id}`)).unlinked, true);
  assert.ok((await hf.api('GET', `/api/studio/match/${id}?q=deep%20field&year=`)).results.some((x) => x.tmdb_id === 777));
  assert.ok((await hf.api('GET', `/api/studio/match/${id}?q=777`)).results.some((x) => x.tmdb_id === 777));
  assert.equal((await hf.api('GET', `/api/studio/match/${id}?q=https://www.themoviedb.org/movie/777-deep-field`)).results[0].tmdb_id, 777);
  assert.equal((await hf.api('GET', `/api/studio/match/${id}?q=tt0000102`)).results[0].tmdb_id, 102);
  await hf.api('POST', `/api/studio/meta/item/${id}`, { values: { title: 'My Orbit', tags: ['mine'] } });
  await hf.api('POST', `/api/studio/match/${id}`, { tmdb_id: 102 });
  await hf.api('POST', `/api/studio/match/${id}/pictures`, { poster: true });
  const poster = (await row(id)).poster;
  const r = await hf.api('POST', `/api/studio/match/${id}`, { tmdb_id: 777 });
  assert.equal(r.to, 'Deep Field (2020)'); assert.ok(r.kept.includes('title') && r.kept.includes('poster'));
  let x = await row(id);
  assert.deepEqual([x.title, x.tags, x.overview, x.poster, x.tmdb_id], ['My Orbit', ['mine'], 'Looking further than ever.', poster, 777]);
  assert.match(x.backdrop, /df-back/);
  await rescan(movies); x = await row(id);
  assert.deepEqual([x.title, x.poster, x.tmdb_id], ['My Orbit', poster, 777]);
  assert.equal((await lists()).unlinked.length, 0);
  assert.equal((await hf.api('POST', `/api/studio/match/${id}`, { tmdb_id: 424242 })).$status, 404);
  assert.equal((await row(id)).tmdb_id, 777, 'a number that finds nothing changes nothing');
});

test('a renamed genre stays renamed when details come in again, until it is undone', async () => {
  const id = ids['Quiet Orbit'];
  await hf.api('POST', '/api/studio/meta/values', { field: 'genres', from: ['Documentary'], to: 'Docs' });
  await hf.api('POST', '/api/studio/meta/apply', { ids: [id], ops: [{ op: 'unlock', field: 'genres' }] });
  await hf.api('POST', '/api/studio/meta/refresh', { ids: [id] }); await match.idle();
  assert.deepEqual((await row(id)).genres, ['Docs']);
  const hist = (await hf.api('GET', '/api/studio/meta/history')); const h = Object.values(hist).find((e) => /Docs/.test(e?.label));
  await hf.api('POST', `/api/studio/meta/history/${h.id}/undo`);
  await hf.api('POST', '/api/studio/meta/apply', { ids: [id], ops: [{ op: 'unlock', field: 'genres' }] });
  await hf.api('POST', '/api/studio/meta/refresh', { ids: [id] }); await match.idle();
  assert.deepEqual((await row(id)).genres, ['Documentary']);
});

test('a TMDb number typed in the editor links it, a wrong link is listed, and the right one fixes it', async () => {
  const id = ids['Night Drive'];
  await hf.api('POST', `/api/studio/meta/item/${id}`, { values: { tmdb_id: 102 } }); await match.idle();
  assert.equal((await row(id)).title, 'The Long Signal');
  assert.deepEqual((await lists()).doubtful.map((x) => x.id), [id]);
  await rescan(movies); assert.equal((await row(id)).tmdb_id, 102, 'the choice survives a scan');
  await hf.api('POST', `/api/studio/match/${id}`, { tmdb_id: 101 });
  const x = await row(id); assert.deepEqual([x.title, x.tmdb_id, x.edits.tmdb_id], ['Night Drive', 101, 101]);
  assert.equal((await lists()).doubtful.length, 0);
  await rescan(movies); assert.equal((await row(id)).tmdb_id, 101);
});

test('left unlinked on purpose: back to the file, scans leave it alone, edits stay', async () => {
  const id = ids['Quiet Orbit'];
  await hf.api('POST', `/api/studio/match/${id}`, { none: true });
  let x = await row(id); assert.deepEqual([x.title, x.tmdb_id, x.overview, x.backdrop], ['My Orbit', null, null, null]); assert.ok(x.poster, 'a locked picture stays');
  await hf.api('POST', '/api/studio/match/run', {}); await match.idle(); await rescan(movies);
  const L = await lists(); assert.equal(L.unlinked.length, 0); assert.deepEqual(L.alone.map((a) => a.id), [id]);
  await hf.api('POST', `/api/studio/match/${id}`, { tmdb_id: 777 }); assert.equal((await lists()).alone.length, 0);
});

test('a renamed movie file, a replaced episode and a renamed show folder keep their edits', async () => {
  const id = ids['Night Drive']; await hf.api('POST', `/api/studio/meta/item/${id}`, { values: { tagline: 'Mine' } });
  const was = (await row(id)).path, now = path.join(path.dirname(was), 'Night Drive (2019) 2160p.mkv'); fs.renameSync(was, now);
  await rescan(movies); let x = await row(id); assert.deepEqual([x?.path, x?.tagline], [now, 'Mine']);
  const { q } = await import('../src/db.js');
  const [ep] = await q(`select * from items where show_id=$1 and kind='episode' order by season_no, episode_no limit 1`, [ids.show]);
  await hf.api('POST', `/api/studio/meta/item/${ep.id}`, { values: { title: 'My Pilot' } });
  const e2 = ep.path.replace(/(\.\w+)$/, ' WEBDL$1'); fs.renameSync(ep.path, e2);
  await rescan(shows); x = await row(ep.id); assert.deepEqual([x?.path, x?.title], [e2, 'My Pilot']);
  const s = await row(ids.show); fs.renameSync(s.path, path.join(path.dirname(s.path), 'Harbor Lights (2018)'));
  await rescan(shows); assert.ok(await row(ids.show), 'the show is the same one'); x = await row(ep.id);
  assert.equal(x.title, 'My Pilot'); assert.match(x.path, /Harbor Lights \(2018\)/);
  assert.equal((await find('show')).filter((y) => /Harbor/.test(y.title)).length, 1);
});

test('locking a field without changing it, and who may do this', async () => {
  const id = ids['Night Drive'];
  await hf.api('POST', '/api/studio/meta/apply', { ids: [id], ops: [{ op: 'lock', field: 'overview' }], options: { lock: false } });
  const x = await row(id); assert.equal(x.locked.overview, true); assert.equal(x.edits.overview, x.overview);
  await hf.api('POST', `/api/studio/match/${id}/pictures`, { poster: true }); await hf.api('POST', `/api/studio/match/${id}/pictures`, { poster: false });
  assert.ok(!(await row(id)).locked.poster);
  assert.equal((await hf.api('GET', '/api/studio/match/' + ids.show)).kind, 'show');
  const keep = hf.getCookie(); hf.setCookie(''); assert.equal((await hf.api('GET', '/api/studio/match')).$status, 401); hf.setCookie(keep);
});

test('only admins: a regular profile is refused by the server on every one of these, and is never offered them', async () => {
  const id = ids['Quiet Orbit'], keep = hf.getCookie();
  await hf.api('POST', `/api/studio/match/${id}`, { tmdb_id: 777 });
  const { q } = await import('../src/db.js');
  const kid = await hf.api('POST', '/api/studio/profiles', { name: 'Kid', password: '1234' });
  hf.setCookie(''); assert.equal((await hf.api('POST', '/api/login', { profileId: kid.id, password: '1234' })).$status, 200);
  const before = await row(id);
  try {
    for (const [m, p, b] of [['GET', '/api/studio/match'], ['GET', '/api/studio/match/job'], ['POST', '/api/studio/match/run', { all: true }], ['GET', `/api/studio/match/${id}`], ['GET', `/api/studio/match/${id}?q=deep`],
      ['POST', `/api/studio/match/${id}`, { tmdb_id: 102 }], ['POST', `/api/studio/match/${id}`, { none: true }], ['POST', `/api/studio/match/${id}`, { fine: true }], ['POST', `/api/studio/match/${id}/pictures`, { poster: true }],
      ['GET', `/api/studio/meta/item/${id}`], ['POST', `/api/studio/meta/item/${id}`, { values: { title: 'x' } }], ['POST', '/api/studio/meta/apply', { ids: [id], ops: [{ op: 'lock', field: 'title' }] }],
      ['POST', '/api/studio/meta/values', { field: 'genres', from: ['Drama'], to: 'x' }], ['POST', '/api/studio/meta/refresh', { ids: [id] }]])
      assert.equal((await hf.api(m, p, b)).$status, 403, `${m} ${p}`);
    assert.deepEqual(await row(id), before, 'nothing changed');
    await q('update items set tmdb_id=null where id=$1', [id]);
    assert.equal((await hf.api('GET', `/api/items/${id}`)).unlinked, undefined);
  } finally { hf.setCookie(keep); }
  assert.equal((await hf.api('GET', `/api/items/${id}`)).unlinked, true, 'an admin is told');
});
