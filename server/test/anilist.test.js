// AniList metadata: the admin search and fill routes, with AniList itself stubbed out (no network in tests).
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './helpers.js';

const media = { id: 1535, title: { romaji: 'Death Note', english: 'Death Note', native: null }, description: 'A notebook.<br>It kills.', episodes: 37,
  seasonYear: 2006, averageScore: 84, genres: ['Mystery'], format: 'TV', coverImage: { large: 'https://example.test/c.jpg' } };

test('AniList: admins search and fill empty fields; members and bad requests are refused', async () => {
  const real = globalThis.fetch;
  let upstream = 0;
  globalThis.fetch = (url, opts) => {
    if (!String(url).startsWith(cfg.anilistBase)) return real(url, opts);
    upstream++;
    const body = JSON.parse(opts.body);
    if (body.query.includes('Page(')) return Response.json({ data: { Page: { media: [media] } } });
    return Response.json({ data: { Media: body.variables.id === 1535 ? media : null } });
  };
  const hf = await boot();
  // Load config only after boot() has pointed the test data directories at temp folders.
  const { cfg } = await import('../src/config.js');
  try {
    await hf.api('POST', '/api/setup', { name: 'Jus', password: 'reel-2026', tmdbKey: 'test-key' });
    const admin = hf.getCookie();
    const dbm = await import('../src/db.js');
    const lib = (await dbm.q1(`insert into libraries (name, kind, path) values ('Anime','shows','/a') returning id`)).id;
    const id = (await dbm.q1(`insert into items (library_id, kind, title, path) values ($1,'movie','Death Note','/a/dn.mkv') returning id`, [lib])).id;
    const ep = (await dbm.q1(`insert into items (library_id, kind, title, path) values ($1,'episode','Pilot','/a/p.mkv') returning id`, [lib])).id;

    // members can't use it
    hf.setCookie('');
    assert.ok((await hf.api('GET', '/api/studio/anilist/search?q=Death')).$status >= 400);
    hf.setCookie(admin);

    const s = await hf.api('GET', '/api/studio/anilist/search?q=Death%20Note&year=2006');
    assert.equal(s.results[0].anilist_id, 1535);
    assert.equal(s.results[0].overview, 'A notebook.\nIt kills.');

    const fill = await hf.api('POST', '/api/studio/anilist/fill', { itemId: id, anilistId: 1535 });
    assert.equal(fill.ok, true);
    const row = await dbm.q1('select overview, year, genres, anilist_id from items where id=$1', [id]);
    assert.equal(row.overview, 'A notebook.\nIt kills.');
    assert.equal(row.year, 2006);
    assert.deepEqual(row.genres, ['Mystery']);
    assert.equal(row.anilist_id, 1535);

    assert.equal((await hf.api('POST', '/api/studio/anilist/fill', { itemId: ep, anilistId: 1535 })).$status, 400, 'episodes are not filled');
    assert.equal((await hf.api('POST', '/api/studio/anilist/fill', { itemId: id, anilistId: 'x' })).$status, 400);
    assert.equal((await hf.api('POST', '/api/studio/anilist/fill', { itemId: id, anilistId: 4242 })).$status, 404);
    // linked on its own: no TMDb match, kept standalone; and a second folder can't claim the same AniList entry
    const link = await dbm.q1('select tmdb_id, matched, extra from items where id=$1', [id]);
    assert.equal(link.tmdb_id, null);
    assert.equal(link.matched, true);
    assert.equal(link.extra.noLink, true);
    const twin = (await dbm.q1(`insert into items (library_id, kind, title, path) values ($1,'movie','Death Note 2','/a/dn2.mkv') returning id`, [lib])).id;
    assert.equal((await hf.api('POST', '/api/studio/anilist/fill', { itemId: twin, anilistId: 1535 })).$status, 409);
    assert.ok(upstream > 0);
  } finally {
    globalThis.fetch = real;
    await hf.close();
  }
});
