// The Studio tools: Content Guard, the metadata editor, Artwork Studio and the pre-roll tools.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { boot, makeMedia, media, tinyJpeg } from './helpers.js';
// The server modules read their settings when first loaded, so they are imported after boot() sets the test folders.
let compile, scrub, wild, runOp, tokens, recase, parseCsv, plan, pickPrerolls, inSchedule, shareLink;

let hf, lib = {}, it = {}, adminCookie, kid, kidCookie;
const browser = { containers: ['mp4', 'webm'], video: ['h264', 'vp9'], audio: ['aac', 'mp3', 'opus'] };

before(async () => {
  makeMedia();
  hf = await boot();
  ({ compile, scrub, wild } = await import('../src/guard.js'));
  ({ runOp, tokens, recase, parseCsv, plan } = await import('../src/meta.js'));
  ({ pickPrerolls, inSchedule } = await import('../src/prerolls.js'));
  ({ shareLink } = await import('../src/art.js'));
  await hf.api('POST', '/api/setup', { name: 'Jus', password: 'reel-2026', tmdbKey: 'test-key' });
  await hf.api('PUT', '/api/studio/approvals/required', { required: true }); // new titles wait for the admin, as in real use
  for (const [name, kind] of [['Movies', 'movies'], ['Shows', 'shows'], ['Prerolls', 'prerolls']]) { lib[kind] = await hf.api('POST', '/api/studio/libraries', { name, kind, path: path.join(media, name) }); if (!lib[kind].id) throw new Error(JSON.stringify(lib[kind])); }
  await hf.scan.idle();
  for (const m of (await hf.api('GET', `/api/library/${lib.movies.id}`)).items) it[m.title] = m;
  const show = (await hf.api('GET', `/api/library/${lib.shows.id}`)).items[0];
  it.show = await hf.api('GET', `/api/items/${show.id}`);
  it.ep = it.show.seasons[0].episodes[0];
  adminCookie = hf.getCookie();
  kid = await hf.api('POST', '/api/studio/profiles', { name: 'Kid', password: '1234' });
  hf.setCookie(''); await hf.api('POST', '/api/login', { profileId: kid.id, password: '1234' }); kidCookie = hf.getCookie();
  hf.setCookie(adminCookie);
}, { timeout: 180e3 });
after(async () => { await hf?.close(); });
const as = async (cookie, fn) => { const keep = hf.getCookie(); hf.setCookie(cookie); try { return await fn(); } finally { hf.setCookie(keep); } };

test('guard rules: wildcards, inheritance-ready facts, allow-only and scrubbing', () => {
  assert.ok(wild('Horror*')('horror comedy')); assert.ok(!wild('Horror')('Horror Comedy')); assert.ok(wild('tv-ma')('TV-MA'));
  const t = compile({ name: 'Kids', blockTags: ['Scary*'], blockGenres: ['Horror'], blockRatings: ['R', 'TV-MA'], hideUnrated: true });
  assert.match(t({ kind: 'movie', tags: [], genres: ['Horror'], rating: 'PG' }), /genre/);
  assert.match(t({ kind: 'episode', tags: ['scary stuff'], genres: [], rating: 'TV-14' }), /tag/);
  assert.match(t({ kind: 'movie', tags: [], genres: [], rating: 'r' }), /rated/);
  assert.match(t({ kind: 'movie', tags: [], genres: [], rating: null }), /no rating/);
  assert.equal(t({ kind: 'book', tags: [], genres: [], rating: null }), null, 'books are never hidden just for having no rating');
  assert.equal(t({ kind: 'movie', tags: [], genres: ['Comedy'], rating: 'PG' }), null);
  const only = compile({ allowTags: ['kids'] });
  assert.match(only({ kind: 'movie', tags: [], genres: [], rating: 'G' }), /allow-only/); assert.equal(only({ kind: 'movie', tags: ['Kids'], genres: [], rating: 'G' }), null);
  const hidden = new Map([[2, 'x'], [5, 'y']]);
  const out = scrub({ rows: [{ id: 'a', title: 'Row', items: [{ id: 2, kind: 'movie' }] }, { id: 'b', items: [{ id: 3, kind: 'movie' }, { id: 5, kind: 'show' }] }], library: { id: 2, kind: 'movies' }, next: { id: 5, kind: 'episode' } }, hidden);
  assert.deepEqual(out.rows.map((r) => [r.id, r.items.map((x) => x.id)]), [['b', [3]]], 'a row left empty disappears');
  assert.equal(out.library.id, 2, 'libraries are not titles'); assert.equal(out.next, null);
});

test('metadata edits: every operation, tokens, capitalization and CSV', () => {
  const item = { title: 'the long signal', year: 2021, kind: 'movie', library_name: 'Movies', path: '/m/The Long Signal (2021)/x.mkv', season_no: 2, episode_no: 3, show_title: 'Harbor' };
  const cur = { title: 'the long signal', genres: ['Sci-Fi', 'Thriller', 'thriller '], tags: ['A'], overview: '  two  spaces ', rating: null, year: 2021, score: null, studios: [], sort_title: null, tagline: null, premiered: null, author: null, tmdb_id: null };
  assert.equal(runOp({ op: 'case', field: 'title' }, item, cur), 'The Long Signal');
  assert.equal(recase('a tale OF two cities', 'sentence'), 'A tale of two cities');
  assert.deepEqual(runOp({ op: 'replace', field: 'genres', find: 'Sci-Fi', replace: 'Science Fiction' }, item, cur), ['Science Fiction', 'Thriller', 'thriller']);
  assert.equal(runOp({ op: 'replace', field: 'title', find: '^the (.*)$', replace: '$1, The', regex: true }, item, cur), 'long signal, The');
  assert.deepEqual(runOp({ op: 'trim', field: 'genres' }, item, cur), ['Sci-Fi', 'Thriller']);
  assert.deepEqual(runOp({ op: 'add', field: 'tags', value: '4K | a | HDR' }, item, cur), ['A', '4K', 'HDR']);
  assert.deepEqual(runOp({ op: 'remove', field: 'genres', value: 'thriller' }, item, cur), ['Sci-Fi']);
  assert.equal(runOp({ op: 'set', field: 'tagline', value: '{Name} ({Year}) S{SeasonNumber:00}E{EpisodeNumber:00} in {Library} from {Folder}' }, item, cur), 'the long signal (2021) S02E03 in Movies from The Long Signal (2021)');
  assert.equal(runOp({ op: 'append', field: 'title', value: " (Director's Cut)" }, item, cur), "the long signal (Director's Cut)");
  assert.equal(runOp({ op: 'trim', field: 'overview' }, item, cur), 'two spaces');
  assert.equal(runOp({ op: 'copy', field: 'tagline', from: 'genres' }, item, cur), 'Sci-Fi | Thriller | thriller ');
  assert.throws(() => runOp({ op: 'set', field: 'score', value: '11' }, item, cur), /score/);
  assert.throws(() => runOp({ op: 'add', field: 'title', value: 'x' }, item, cur), /lists/);
  assert.equal(tokens('{Type}: {Show}', { kind: 'episode', show_title: 'Harbor' }), 'Episodes: Harbor');
  // only-empty and planning
  const p = plan([{ id: 1, ...item, ...cur, locked: {} }], [{ op: 'set', field: 'rating', value: 'PG' }, { op: 'set', field: 'year', value: '1999' }], { onlyEmpty: true });
  assert.deepEqual(p[0].changes.map((c) => [c.field, c.after]), [['rating', 'PG']]);
  assert.deepEqual(parseCsv('id,title\r\n1,"Hello, ""world"""\n2,Plain\n'), [['id', 'title'], ['1', 'Hello, "world"'], ['2', 'Plain']]);
});

test('pre-roll engine: schedules, shuffle deck, matching by genre and replacing rules', () => {
  const sat1am = new Date(2026, 10, 14, 1, 0), fri8pm = new Date(2026, 10, 13, 20, 0), tue8pm = new Date(2026, 10, 10, 20, 0);
  const weekend = { days: [5, 6], timeFrom: '18:00', timeTo: '02:00' };
  assert.ok(inSchedule(weekend, fri8pm)); assert.ok(inSchedule(weekend, sat1am), 'early Saturday counts as Friday night'); assert.ok(!inSchedule(weekend, tue8pm));
  const clips = [1, 2, 3].map((id) => ({ id, title: `c${id}`, tags: [], runtime_s: 5 }));
  const rule = { id: 9, name: 'All', enabled: true, position: 0, count: 1, clips: { mode: 'all' }, match: {} };
  const deck = {};
  const seen = [];
  for (let i = 0; i < 3; i++) seen.push(pickPrerolls([rule], clips, { kind: 'movie' }, { max: 1 }, new Date(), Math.random, deck)[0].id);
  assert.deepEqual([...seen].sort(), [1, 2, 3], 'every clip once per round');
  const fourth = pickPrerolls([rule], clips, { kind: 'movie' }, { max: 1 }, new Date(), Math.random, deck)[0].id;
  assert.notEqual(fourth, seen[2], 'the last clip never opens the next round');
  const tagged = [{ id: 1, title: 'scary', tags: ['horror'] }, { id: 2, title: 'plain', tags: [] }, { id: 3, title: 'off', tags: ['horror'], extra: { off: true } }];
  const match = { id: 1, name: 'Fits', enabled: true, position: 0, count: 2, clips: { mode: 'match', on: ['genres'] }, match: {} };
  assert.deepEqual(pickPrerolls([match], tagged, { kind: 'movie', genres: ['Horror'] }, { max: 2 }).map((c) => c.id), [1], 'switched-off clips never play');
  const seasonal = { id: 1, name: 'Halloween', enabled: true, position: 0, count: 1, clips: { mode: 'tag', tag: 'horror' }, match: { from: '10-01', to: '10-31', stop: true } };
  const general = { id: 2, name: 'General', enabled: true, position: 1, count: 1, clips: { mode: 'all', untaggedOnly: true }, match: {} };
  const log = [];
  assert.deepEqual(pickPrerolls([seasonal, general], tagged, { kind: 'movie' }, { max: 2 }, new Date(2026, 9, 5), () => 0, null, log).map((c) => c.id), [1]);
  assert.match(log.at(-1).note, /replaces/);
  assert.deepEqual(pickPrerolls([seasonal, general], tagged, { kind: 'movie' }, { max: 2 }, new Date(2026, 5, 5), () => 0).map((c) => c.id), [2], 'out of season: the general clip, untagged only');
  assert.equal(pickPrerolls([general], [{ id: 4, title: 'long', tags: [], runtime_s: 400 }], { kind: 'movie' }, { max: 1, maxSeconds: 120 }).length, 0);
  assert.equal(shareLink('https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view?usp=sharing'), 'https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMn');
  assert.equal(shareLink('https://www.dropbox.com/s/xyz/pic.jpg?dl=0'), 'https://www.dropbox.com/s/xyz/pic.jpg?raw=1');
  assert.equal(shareLink('https://imgur.com/AbC123x'), 'https://i.imgur.com/AbC123x.jpg');
});

test('approvals: new titles stay hidden from members until an admin approves them', async () => {
  // Scanned titles wait: members see none of them, and the admin's queue lists them.
  await as(kidCookie, async () => {
    assert.equal((await hf.api('GET', `/api/library/${lib.movies.id}`)).total, 0, 'waiting movies are not listed');
    assert.equal((await hf.api('GET', `/api/items/${it['Night Drive'].id}`)).$status, 404, 'waiting movie cannot be opened');
  });
  const queue = await hf.api('GET', '/api/studio/approvals');
  assert.equal(queue.required, true);
  assert.ok(queue.pending.some((p) => p.id === it['Night Drive'].id), 'queued for the admin');
  // Approving one title releases only that title
  assert.equal((await hf.api('POST', '/api/studio/approvals/approve', { ids: [it['Night Drive'].id] })).approved, 1);
  await as(kidCookie, async () => {
    assert.equal((await hf.api('GET', `/api/items/${it['Night Drive'].id}`)).title, 'Night Drive');
    assert.equal((await hf.api('GET', `/api/library/${lib.movies.id}`)).total, 1, 'only the approved movie is listed');
  });
  // The rest of the queue, all at once
  await hf.api('POST', '/api/studio/approvals/approve', { all: true });
  assert.equal((await hf.api('GET', '/api/studio/approvals')).total, 0, 'queue is empty');
});

test('Content Guard hides titles everywhere for chosen profiles, and episodes follow their show', async () => {
  // Tag the show (not its episodes) and block that tag for Kid.
  await hf.api('POST', '/api/studio/meta/apply', { ids: [it.show.id], ops: [{ op: 'add', field: 'tags', value: 'Grown-up' }] });
  const saved = await hf.api('PUT', '/api/studio/guard', { rules: [{ name: 'Kids', profiles: [kid.id], blockTags: 'grown*', blockRatings: ['R'] }] });
  assert.equal(saved.rules[0].blockTags[0], 'grown*');
  const prev = await hf.api('POST', '/api/studio/guard/preview', { rule: saved.rules[0] });
  assert.deepEqual(prev.items.map((x) => x.title).sort(), ['Harbor Lights', 'Night Drive']);
  assert.equal(prev.counts.episode, 3);
  const tst = await hf.api('GET', `/api/studio/guard/test?profile=${kid.id}&q=chapter`);
  assert.ok(tst.items.every((x) => !x.visible && /grown-up/i.test(x.why)), 'episodes are hidden because of the show tag');
  await as(kidCookie, async () => {
    const cards = (v, out = []) => { if (Array.isArray(v)) v.forEach((x) => cards(x, out)); else if (v && typeof v === 'object') { if (typeof v.id === 'number' && /^(movie|show|episode)$/.test(v.kind)) out.push(v.id); Object.values(v).forEach((x) => cards(x, out)); } return out; };
    const shown = cards(await hf.api('GET', '/api/home'));
    assert.ok(shown.length && !shown.includes(it['Night Drive'].id) && !shown.includes(it.show.id) && !shown.includes(it.ep.id), 'home never lists a hidden title');
    assert.equal((await hf.api('GET', `/api/library/${lib.movies.id}`)).total, 3, 'grids page and count without them');
    assert.equal((await hf.api('GET', `/api/library/${lib.shows.id}`)).total, 0);
    assert.equal((await hf.api('GET', `/api/items/${it.show.id}`)).$status, 404);
    assert.equal((await hf.api('GET', `/api/items/${it.ep.id}`)).$status, 404);
    assert.equal((await hf.api('POST', '/api/play', { itemId: it.ep.id, caps: browser })).$status, 404);
    assert.equal((await hf.api('GET', `/api/file/${it['Night Drive'].id}`, null, { raw: true })).status, 404);
    assert.equal((await hf.api('GET', '/api/search?q=night')).items.length, 0);
    assert.equal((await hf.api('GET', `/api/items/${it['Deep Field'].id}`)).title, 'Deep Field');
  });
  // The admin is untouched, and switching the rule off lifts it at once.
  assert.equal((await hf.api('GET', `/api/items/${it.show.id}`)).title, 'Harbor Lights');
  await hf.api('PUT', '/api/studio/guard', { rules: [{ ...saved.rules[0], enabled: false }] });
  await as(kidCookie, async () => assert.equal((await hf.api('GET', `/api/items/${it.show.id}`)).title, 'Harbor Lights'));
  await hf.api('PUT', '/api/studio/guard', { rules: [] });
});

test('metadata editor: search, preview, apply with locks that survive rescans, values, CSV and undo', async () => {
  const s = await hf.api('POST', '/api/studio/meta/search', { kinds: 'movie', missing: 'poster' });
  assert.deepEqual(s.items.map((x) => x.title), ['Quiet Orbit']);
  const all = await hf.api('POST', '/api/studio/meta/search', { kinds: 'movie', idsOnly: true });
  assert.equal(all.ids.length, 4);
  const ops = [{ op: 'replace', field: 'genres', find: 'Science Fiction', replace: 'Sci-Fi' }, { op: 'set', field: 'tagline', value: '{Name} ({Year})' }];
  const pv = await hf.api('POST', '/api/studio/meta/preview', { ids: all.ids, ops });
  assert.equal(pv.items, 4);
  const signal = pv.planned.find((p) => p.title === 'The Long Signal');
  assert.deepEqual(signal.changes.find((c) => c.field === 'genres').after, ['Sci-Fi', 'Thriller']);
  const ap = await hf.api('POST', '/api/studio/meta/apply', { ids: all.ids, ops });
  assert.equal(ap.saved.items, 4);
  // A rescan that re-reads TMDb keeps the hand edits because they are locked.
  await hf.api('POST', '/api/studio/scan', { libraryId: lib.movies.id, fresh: true }); await hf.scan.idle();
  let ls = await hf.api('GET', `/api/items/${it['The Long Signal'].id}`);
  assert.deepEqual(ls.genres, ['Sci-Fi', 'Thriller']); assert.equal(ls.tagline, 'The Long Signal (2021)');
  // Genre manager: merge two genres into one, everywhere.
  const vals = await hf.api('GET', '/api/studio/meta/values?field=genres');
  assert.ok(vals.find((v) => v.value === 'Sci-Fi').n >= 1);
  const merged = await hf.api('POST', '/api/studio/meta/values', { field: 'genres', action: 'merge', from: ['Sci-Fi', 'Documentary'], to: 'Science & Nature' });
  assert.equal(merged.items, 2);
  assert.ok((await hf.api('GET', `/api/items/${it['Deep Field'].id}`)).genres.includes('Science & Nature'));
  // Spreadsheet round trip.
  const csv = await (await hf.api('POST', '/api/studio/meta/export', { ids: [it['Quiet Orbit'].id], columns: ['title', 'year', 'rating', 'genres'] }, { raw: true })).text();
  assert.match(csv, /^﻿?id,title,genres,rating,year/);
  const edited = csv.replace(/Quiet Orbit,,,2022/, 'Quiet Orbit (Remastered),,PG-13,2022');
  const ipv = await hf.api('POST', '/api/studio/meta/import', Buffer.from(edited), { headers: { 'Content-Type': 'text/csv' } });
  assert.deepEqual(ipv.planned[0].changes.map((c) => c.field).sort(), ['rating', 'title']);
  await hf.api('POST', '/api/studio/meta/import?apply=1', Buffer.from(edited), { headers: { 'Content-Type': 'text/csv' } });
  assert.equal((await hf.api('GET', `/api/items/${it['Quiet Orbit'].id}`)).title, 'Quiet Orbit (Remastered)');
  // Episodes export with their show's name, season and episode numbers (read-only: importing ignores them).
  const epCsv = await (await hf.api('POST', '/api/studio/meta/export', { ids: [it.ep.id, it.show.id], columns: ['show', 'season', 'episode', 'title'] }, { raw: true })).text();
  const [head, epRow, showRow] = epCsv.replace(/^\uFEFF/, '').trim().split(/\r\n/);
  assert.equal(head, 'id,show,season,episode,title');
  assert.match(epRow, new RegExp(`^${it.ep.id},${it.show.title},\\d+,\\d+,`));
  assert.ok(showRow.startsWith(`${it.show.id},${it.show.title},,,`), showRow);
  const renamed = epCsv.replace(`,${it.show.title},`, ',Some Other Show,');
  assert.equal((await hf.api('POST', '/api/studio/meta/import', Buffer.from(renamed), { headers: { 'Content-Type': 'text/csv' } })).planned.length, 0);
  // History: undo the import, then undo the undo.
  const hist = await hf.api('GET', '/api/studio/meta/history');
  assert.match(hist[0].label, /Imported/);
  await hf.api('POST', `/api/studio/meta/history/${hist[0].id}/undo`);
  assert.equal((await hf.api('GET', `/api/items/${it['Quiet Orbit'].id}`)).title, 'Quiet Orbit');
  const h2 = await hf.api('GET', '/api/studio/meta/history');
  assert.match(h2[0].label, /^Undo/); assert.equal(h2[1].undone, true);
  await hf.api('POST', `/api/studio/meta/history/${h2[0].id}/undo`);
  assert.equal((await hf.api('GET', `/api/items/${it['Quiet Orbit'].id}`)).title, 'Quiet Orbit (Remastered)');
  // Edit details on the page: one title, saved and undone, and only for admins.
  const nd = it['Night Drive'].id, before = (await hf.api('GET', `/api/studio/meta/item/${nd}`)).values;
  const one = await hf.api('POST', `/api/studio/meta/item/${nd}`, { values: { title: 'Night Drive: Redux', genres: ['Thriller', 'Neo-noir'], score: '' } });
  assert.ok(one.saved.id);
  assert.deepEqual((await hf.api('GET', `/api/items/${nd}`)).genres, ['Thriller', 'Neo-noir']);
  assert.equal((await hf.api('POST', `/api/studio/meta/item/${nd}`, { values: { title: '  ' } })).$status, 400);
  await hf.api('POST', `/api/studio/meta/history/${one.saved.id}/undo`);
  assert.deepEqual((await hf.api('GET', `/api/studio/meta/item/${nd}`)).values, before);
  // Unlocking hands a field back to the scanner.
  await hf.api('POST', '/api/studio/meta/apply', { ids: [it['The Long Signal'].id], ops: [{ op: 'unlock', field: 'all' }] });
  await hf.api('POST', '/api/studio/scan', { libraryId: lib.movies.id, fresh: true }); await hf.scan.idle();
  ls = await hf.api('GET', `/api/items/${it['The Long Signal'].id}`);
  assert.deepEqual(ls.genres, ['Science Fiction', 'Thriller']);
});

test('Artwork Studio: slots, every source, backdrop order, fill from online, bulk and the screensaver', async () => {
  const qo = it['Quiet Orbit'].id;
  const list = await hf.api('GET', `/api/studio/art/items?library=${lib.movies.id}&missing=poster`);
  assert.deepEqual(list.items.map((x) => x.title), ['Quiet Orbit (Remastered)']);
  let ed = await hf.api('GET', `/api/studio/art/item/${qo}`);
  assert.deepEqual(ed.slots.map((s) => s.key), ['poster', 'backdrops', 'logo', 'thumb']);
  // Upload, then NAS link and NAS copy.
  const up = await hf.api('POST', '/api/studio/upload?name=p.jpg', tinyJpeg());
  await hf.api('POST', `/api/studio/art/item/${qo}/set`, { slot: 'poster', source: { type: 'ref', ref: up.url } });
  const nas = path.join(media, 'Movies', 'Night Drive (2019)', 'poster.jpg');
  const browse = await hf.api('GET', `/api/studio/art/browse?path=${encodeURIComponent(path.dirname(nas))}`);
  assert.deepEqual(browse.images.map((x) => x.name), ['poster.jpg']);
  assert.equal((await hf.api('GET', `/api/studio/art/search?q=poster`)).images.length, 1);
  await hf.api('POST', `/api/studio/art/item/${qo}/set`, { slot: 'backdrops', source: { type: 'nas', path: nas, mode: 'link' } });
  await hf.api('POST', `/api/studio/art/item/${qo}/set`, { slot: 'backdrops', source: { type: 'nas', path: nas, mode: 'copy' } });
  await hf.api('POST', `/api/studio/art/item/${qo}/set`, { slot: 'thumb', source: { type: 'ref', ref: up.url } });
  assert.equal((await hf.api('POST', `/api/studio/art/item/${qo}/set`, { slot: 'poster', source: { type: 'nas', path: '/etc/passwd' } })).$status, 400);
  ed = await hf.api('GET', `/api/studio/art/item/${qo}`);
  const bd = ed.slots.find((s) => s.key === 'backdrops');
  assert.deepEqual(bd.images.map((x) => x.source), ['NAS', 'Saved in HallFlix']);
  await hf.api('POST', `/api/studio/art/item/${qo}/order`, { order: [1, 0] });
  ed = await hf.api('GET', `/api/studio/art/item/${qo}`);
  assert.equal(ed.slots.find((s) => s.key === 'backdrops').images[0].source, 'Saved in HallFlix');
  assert.ok((await hf.api('GET', `/api/library/${lib.movies.id}`)).items.find((x) => x.id === qo).thumb, 'cards get the thumb');
  // The pictures survive a rescan.
  await hf.api('POST', '/api/studio/scan', { libraryId: lib.movies.id }); await hf.scan.idle();
  assert.equal((await hf.api('GET', `/api/studio/art/item/${qo}`)).slots[0].images[0].ref, up.url);
  // Online: sorted by rating, and Fill missing takes the best.
  const nd = it['Night Drive'].id;
  const online = await hf.api('GET', `/api/studio/art/item/${nd}/online?slot=poster`);
  assert.deepEqual(online.map((x) => x.path), ['/alt-poster-b.jpg', '/alt-poster-a.jpg']);
  await hf.api('POST', `/api/studio/art/item/${nd}/remove`, { slot: 'logo' });
  const fill = await hf.api('POST', '/api/studio/art/fill', { ids: [nd], slots: ['logo'] });
  assert.equal(fill.filled, 1);
  assert.equal((await hf.api('GET', `/api/studio/art/item/${nd}`)).slots.find((s) => s.key === 'logo').images[0].ref, 'tmdb:/alt-logo.png');
  const bulk = await hf.api('POST', '/api/studio/art/bulk', { ids: [nd, it['Deep Field'].id, qo], slot: 'thumb', source: { type: 'ref', ref: up.url }, skipExisting: true });
  assert.deepEqual([bulk.done, bulk.skipped], [2, 1]);
  // Screensaver gallery: only my pictures.
  await hf.api('POST', '/api/studio/art/screensaver', { sources: [{ type: 'ref', ref: up.url }], caption: 'Family trip' });
  await hf.api('PUT', '/api/studio/art/screensaver', { mode: 'mine', share: 100 });
  const saver = await hf.api('GET', '/api/screensaver');
  assert.deepEqual(saver.map((x) => x.title), ['Family trip']);
  await hf.api('PUT', '/api/studio/art/screensaver', { mode: 'mixed', share: 20 });
  assert.ok((await hf.api('GET', '/api/screensaver')).length > 1);
});

test('pre-roll tools: clips, presets, test, frequency, skipped profiles, health, activity and backup', async () => {
  let pr = await hf.api('GET', '/api/studio/prerolls');
  const ident = pr.clips.find((c) => c.title === 'hallflix ident'), spooky = pr.clips.find((c) => c.title === 'spooky bump');
  // The Test tab's search finds a title again from the label it suggested (picking a suggestion fills the box with it).
  for (const hit of (await hf.api('GET', '/api/studio/prerolls/find?q=a')).slice(0, 6)) {
    const again = await hf.api('GET', `/api/studio/prerolls/find?q=${encodeURIComponent(hit.label)}`);
    assert.ok(again.some((x) => x.id === hit.id), `"${hit.label}" finds itself`);
  }
  // The metadata editor finds pre-roll clips by their library, by name, or by type (not in the default list of everything).
  const titles = async (f) => (await hf.api('POST', '/api/studio/meta/search', f)).items.map((x) => x.title).sort();
  assert.deepEqual(await titles({ library: lib.prerolls.id }), ['hallflix ident', 'spooky bump']);
  assert.deepEqual(await titles({ q: 'bump' }), ['spooky bump']);
  assert.deepEqual(await titles({ kinds: 'clip' }), ['hallflix ident', 'spooky bump']);
  assert.ok(!(await titles({})).includes('spooky bump'));
  assert.ok(pr.health.some((h) => /no rules/.test(h.text)));
  // Tag the ident as a logo, and use the cinema line-up.
  await hf.api('PUT', `/api/studio/prerolls/clips/${ident.id}`, { tags: ['Logo'] });
  await hf.api('PUT', `/api/studio/prerolls/clips/${spooky.id}`, { tags: ['thriller'] });
  const cinema = await hf.api('POST', '/api/studio/prerolls/presets', { preset: 'cinema' });
  assert.equal(cinema.created, 3);
  pr = await hf.api('GET', '/api/studio/prerolls');
  assert.ok(pr.health.some((h) => /feature/.test(h.text)), 'the missing “feature” tag is pointed out');
  const t1 = await hf.api('POST', '/api/studio/prerolls/test', { itemId: it['Night Drive'].id });
  assert.deepEqual(t1.clips.map((c) => [c.title, c.rule]), [['hallflix ident', 'Studio logo'], ['spooky bump', 'A clip that fits the title']]);
  // Tags typed in the Studio stick through a rescan.
  await hf.api('POST', '/api/studio/scan', { libraryId: lib.prerolls.id }); await hf.scan.idle();
  assert.deepEqual((await hf.api('GET', '/api/studio/prerolls')).clips.find((c) => c.id === ident.id).tags, ['logo']);
  // Seasonal preset: replaces everything below it in season.
  await hf.api('PUT', `/api/studio/prerolls/clips/${spooky.id}`, { tags: ['thriller', 'halloween'] });
  await hf.api('POST', '/api/studio/prerolls/presets', { preset: 'halloween' });
  const oct = await hf.api('POST', '/api/studio/prerolls/test', { itemId: it['Night Drive'].id, at: '2026-10-15T20:00:00' });
  assert.deepEqual(oct.clips.map((c) => c.rule), ['Halloween']);
  // Plays are recorded, and the frequency limit holds back the next one.
  await hf.api('PUT', '/api/studio/prerolls/settings', { everyMinutes: 30 });
  assert.equal((await hf.api('POST', '/api/play', { itemId: it['Deep Field'].id, caps: browser })).queue.filter((e) => e.kind === 'preroll').length, 1);
  assert.equal((await hf.api('POST', '/api/play', { itemId: it['Deep Field'].id, caps: browser })).queue.filter((e) => e.kind === 'preroll').length, 0);
  const why = await hf.api('POST', '/api/studio/prerolls/test', { itemId: it['Deep Field'].id, profileId: 1 });
  assert.match(why.log[0].note, /limit is one every 30 min/);
  await hf.api('PUT', '/api/studio/prerolls/settings', { everyMinutes: 0, skipProfiles: [kid.id] });
  assert.match((await hf.api('POST', '/api/studio/prerolls/test', { itemId: it['Deep Field'].id, profileId: kid.id })).log[0].note, /skip pre-rolls/);
  // A switched-off clip never plays.
  await hf.api('PUT', `/api/studio/prerolls/clips/${ident.id}`, { off: true });
  assert.ok(!(await hf.api('POST', '/api/studio/prerolls/test', { itemId: it['Deep Field'].id })).clips.some((c) => c.id === ident.id));
  const act = await hf.api('GET', '/api/studio/prerolls/activity');
  assert.ok(act.length >= 1 && act[0].profile === 'Jus');
  pr = await hf.api('GET', '/api/studio/prerolls');
  assert.equal(pr.clips.find((c) => c.id === spooky.id).plays >= 0, true);
  // Backup and restore.
  const backup = await (await hf.api('GET', '/api/studio/prerolls/backup', null, { raw: true })).json();
  assert.equal(backup.rules.length, 4); assert.deepEqual(backup.settings.skipProfiles, ['Kid']);
  await hf.api('DELETE', `/api/studio/prerolls/rules/${pr.rules[0].id}`);
  await hf.api('POST', '/api/studio/prerolls/backup', backup);
  pr = await hf.api('GET', '/api/studio/prerolls');
  assert.equal(pr.rules.length, 4); assert.deepEqual(pr.settings.skipProfiles, [kid.id]);
});

test('metadata import from the Jellyfin Bulk Metadata plugin: matched by path, TMDb id, episode and title', async () => {
  const movies = (await hf.api('POST', '/api/studio/meta/search', { kinds: 'movie', limit: 50 })).items;
  const eps = (await hf.api('POST', '/api/studio/meta/search', { kinds: 'episode', sort: 'series', limit: 50 })).items;
  const [byPath, byTmdb, byTitle] = movies.filter((m) => m.tmdb_id);
  assert.ok(byPath && byTmdb && byTitle, 'three matched movies in the test library');
  const ep2 = eps.find((e) => e.season_no === 1 && e.episode_no === 2);
  const pathOf = async (id) => { const x = await hf.api('GET', `/api/studio/meta/item/${id}`); return x.path ?? x.item?.path; };
  const tail = (p) => p.split('/').slice(-2).join('/');
  byPath.path = await pathOf(byPath.id);
  const cell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const csv = [
    ['Id', 'Library', 'Type', 'SeriesName', 'Season', 'Episode', 'Name', 'ForcedSortName', 'ProductionYear', 'OfficialRating', 'CommunityRating', 'Genres', 'Tags', 'Tagline', 'Overview', 'ProviderIds.Tmdb', 'LockedFields', 'IsLocked', 'Path'],
    ['a1b2c3d4e5f60718293a4b5c6d7e8f90', 'Movies', 'Movie', '', '', '', byPath.title, '', '', 'PG-13', '7.5', 'Drama|Noir', 'From Jellyfin', "'=Not a formula", '', '', 'Genres', 'false', `/jellyfin/media/Movies/${tail(byPath.path)}`],
    ['b1b2c3d4e5f60718293a4b5c6d7e8f90', 'Movies', 'Movie', '', '', '', byTmdb.title, '', '', '', '', '', 'Jellyfin TMDb', '', '', String(byTmdb.tmdb_id), '', 'false', '/somewhere/else/entirely.mkv'],
    ['c1b2c3d4e5f60718293a4b5c6d7e8f90', 'Shows', 'Episode', ep2.series, '1', '2', ep2.title, '', '', '', '', '', '', '', 'Written in Jellyfin, "quoted", too.', '', '', 'false', ''],
    ['d1b2c3d4e5f60718293a4b5c6d7e8f90', 'Movies', 'Movie', '', '', '', byTitle.title, '', String(byTitle.year ?? ''), '', '', '', 'Jellyfin title', '', '', '', '', 'false', ''],
    ['e1b2c3d4e5f60718293a4b5c6d7e8f90', 'Movies', 'Movie', '', '', '', 'Not In HallFlix', '', '1999', '', '', '', 'x', '', '', '', '', 'false', '/x/Not In HallFlix (1999)/n.mkv'],
    ['f1b2c3d4e5f60718293a4b5c6d7e8f90', 'Collections', 'BoxSet', '', '', '', 'Some Collection', '', '', '', '', '', 'y', '', '', '', '', 'false', ''],
  ].map((r) => r.map(cell).join(',')).join('\r\n');
  const post = async (qs) => (await fetch(`${hf.base}/api/studio/meta/import${qs}`, { method: 'POST', body: '﻿' + csv, headers: { Cookie: hf.getCookie() } })).json();
  const pv = await post('?blank=0');
  assert.equal(pv.source, 'jellyfin');
  assert.deepEqual(pv.matched, { path: 1, tmdb: 1, episode: 1, title: 1 });
  assert.equal(pv.unknown, 1, 'one row matches nothing; the collection is skipped');
  assert.equal(pv.missed[0].name, 'Not In HallFlix');
  const ch = (id) => Object.fromEntries(pv.planned.find((p) => p.id === id).changes.map((c) => [c.field, c.after]));
  assert.deepEqual(ch(byPath.id).genres, ['Drama', 'Noir']);
  assert.deepEqual([ch(byPath.id).rating, ch(byPath.id).score, ch(byPath.id).tagline], ['PG-13', 7.5, '=Not a formula']);
  assert.deepEqual(ch(byTmdb.id).tags, ['Jellyfin TMDb']);
  assert.equal(ch(ep2.id).overview, 'Written in Jellyfin, "quoted", too.');
  assert.deepEqual(ch(byTitle.id).tags, ['Jellyfin title']);
  assert.ok(!('title' in ch(byTitle.id)), 'an unchanged title is not a change');
  const done = await post('?apply=1&blank=0&lock=1');
  assert.equal(done.saved.items, 4);
  const item = await hf.api('GET', `/api/studio/meta/item/${byPath.id}`);
  assert.deepEqual(item.values.genres, ["Drama", "Noir"]);
  assert.ok(item.locked.includes("genres"), "imported fields are locked so rescans keep them");
  const h = (await hf.api('GET', '/api/studio/meta/history'))[0];
  assert.match(h.label, /Imported from Jellyfin \(4 titles\)/);
  await hf.api('POST', `/api/studio/meta/history/${h.id}/undo`);
});

test('pre-roll tags: kept apart from metadata tags, folder tags, tagging many clips, rename, delete, backup and the move from old tags', async () => {
  const { q, MIGRATIONS } = await import('../src/db.js');
  let pr = await hf.api('GET', '/api/studio/prerolls');
  const ident = pr.clips.find((c) => c.title === 'hallflix ident'), spooky = pr.clips.find((c) => c.title === 'spooky bump');
  // The sub-folder is a tag that can't be typed away; typed tags are the clip's own.
  assert.deepEqual(spooky.folderTags, ['halloween']);
  await hf.api('PUT', `/api/studio/prerolls/clips/${spooky.id}`, { tags: ['Creepy'] });
  pr = await hf.api('GET', '/api/studio/prerolls');
  assert.deepEqual(pr.clips.find((c) => c.id === spooky.id).tags, ['halloween', 'creepy']);
  // Pre-roll tags are not metadata tags: not on the clip's metadata, not in the metadata editor's tag list.
  assert.deepEqual((await q('select tags from items where id = $1', [spooky.id]))[0].tags, []);
  const catalog = await hf.api('GET', '/api/studio/meta/catalog');
  assert.ok(!catalog.tags.includes('creepy') && !catalog.tags.includes('halloween'));
  // Tag several clips at once, take it off again.
  await hf.api('POST', '/api/studio/prerolls/tags', { action: 'add', tag: 'Friday Night', clips: [ident.id, spooky.id] });
  pr = await hf.api('GET', '/api/studio/prerolls');
  assert.ok(pr.clips.every((c) => c.tags.includes('friday night')));
  await hf.api('POST', '/api/studio/prerolls/tags', { action: 'remove', tag: 'friday night', clips: [ident.id] });
  pr = await hf.api('GET', '/api/studio/prerolls');
  assert.deepEqual(pr.clips.filter((c) => c.tags.includes('friday night')).map((c) => c.id), [spooky.id]);
  // Renaming a tag carries the rules that use it along; the renamed tag still picks the clip.
  const rule = await hf.api('POST', '/api/studio/prerolls/rules', { name: 'Fridays', enabled: true, count: 1, position: 0, stop: true, clips: { mode: 'tag', tag: 'friday night' }, match: { stop: true } });
  await hf.api('POST', '/api/studio/prerolls/tags', { action: 'rename', tag: 'friday night', to: 'Weekend' });
  pr = await hf.api('GET', '/api/studio/prerolls');
  assert.equal(pr.rules.find((r) => r.id === rule.id).clips.tag, 'weekend');
  assert.ok(pr.clips.find((c) => c.id === spooky.id).tags.includes('weekend'));
  const t = await hf.api('POST', '/api/studio/prerolls/test', { itemId: it['Night Drive'].id });
  assert.deepEqual(t.clips.map((c) => [c.title, c.rule]), [['spooky bump', 'Fridays']]);
  // Backups carry typed tags (by file name) and bring them back.
  const backup = await (await fetch(`${hf.base}/api/studio/prerolls/backup`, { headers: { Cookie: hf.getCookie() } })).json();
  assert.deepEqual(backup.tags['spooky_bump.mp4'].sort(), ['creepy', 'weekend']);
  await hf.api('POST', '/api/studio/prerolls/tags', { action: 'delete', tag: 'weekend' });
  assert.ok(!(await hf.api('GET', '/api/studio/prerolls')).clips.some((c) => c.tags.includes('weekend')));
  const restored = await hf.api('POST', '/api/studio/prerolls/backup', backup);
  assert.ok(restored.tagged >= 1);
  assert.ok((await hf.api('GET', '/api/studio/prerolls')).clips.find((c) => c.id === spooky.id).tags.includes('weekend'));
  await hf.api('DELETE', `/api/studio/prerolls/rules/${(await hf.api('GET', '/api/studio/prerolls')).rules.find((r) => r.name === 'Fridays').id}`);
  // The move from the old system: tags typed on clips (kept in their edits) become pre-roll tags, folder names aren't
  // copied (they come from the path), and the clips' metadata tags are cleared.
  await q('delete from preroll_tags where clip_id = $1', [spooky.id]);
  await q(`update items set tags = '{"halloween","jump scare"}', edits = jsonb_build_object('tags', '["halloween","Jump Scare"]'::jsonb), locked = '{"tags":true}' where id = $1`, [spooky.id]);
  await q(MIGRATIONS.find((m) => m.includes('create table preroll_tags')).replace(/create table preroll_tags[^;]*;/, ''));
  assert.deepEqual((await q('select tag from preroll_tags where clip_id = $1 order by tag', [spooky.id])).map((x) => x.tag), ['jump scare']);
  const after = (await q('select tags, locked, edits from items where id = $1', [spooky.id]))[0];
  assert.deepEqual([after.tags, after.locked.tags, after.edits.tags], [[], undefined, undefined]);
  assert.deepEqual((await hf.api('GET', '/api/studio/prerolls')).clips.find((c) => c.id === spooky.id).tags, ['halloween', 'jump scare']);
});

test('local artwork comes right-sized: /img/l/…?w= sends a smaller copy, made once and kept', async () => {
  const { q } = await import('../src/db.js');
  const row = (await q(`select poster from items where poster like 'local:%' limit 1`))[0];
  assert.ok(row, 'the test library has a local poster');
  const url = `/img/l/${Buffer.from(row.poster.slice(6)).toString('base64url')}`;
  const full = Buffer.from(await (await fetch(hf.base + url)).arrayBuffer());
  const small = await fetch(`${hf.base}${url}?w=200`);
  assert.equal(small.status, 200);
  assert.match(small.headers.get('content-type'), /image\/jpeg/);
  const body = Buffer.from(await small.arrayBuffer());
  assert.deepEqual([body[0], body[1]], [0xff, 0xd8]);
  // JPEG width from its SOF marker: no wider than the 240 px bucket that 200 falls in.
  let i = 2, width = 0;
  while (i < body.length) { const m = body[i + 1], len = body.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) { width = body.readUInt16BE(i + 7); break; } i += 2 + len; }
  assert.ok(width > 0 && width <= 240, `resized to ${width}px`);
  assert.ok(body.length <= full.length, 'not bigger than the original');
  const again = await fetch(`${hf.base}${url}?w=230`); // same bucket: the kept copy
  assert.equal(Buffer.from(await again.arrayBuffer()).length, body.length);
});
