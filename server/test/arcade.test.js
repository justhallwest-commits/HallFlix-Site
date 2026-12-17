// Arcade mode (HallFlix Modes → Arcade): the theme contract, the player card's numbers, the new-challenger check,
// Training Mode, and the main genre and streak on the sign-in screen.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { boot, makeMedia, media } from './helpers.js';

let hf, q, arcade;

before(async () => {
  makeMedia();
  hf = await boot();
  ({ q } = await import('../src/db.js'));
  arcade = await import('../src/arcade.js');
  await hf.api('POST', '/api/setup', { name: 'Jus', password: 'reel-2026', tmdbKey: 'test-key' });
  for (const [name, kind] of [['Movies', 'movies'], ['Shows', 'shows']]) await hf.api('POST', '/api/studio/libraries', { name, kind, path: path.join(media, name) });
  await hf.scan.idle();
}, { timeout: 180e3 });
after(async () => { await hf?.close(); });

test('arcade: levels, ranks, streaks and combos', () => {
  assert.equal(arcade.levelFor(0), 1);
  assert.equal(arcade.levelFor(25), 2);
  assert.equal(arcade.levelFor(24), 1);
  assert.equal(arcade.xpFor(3), 100);
  assert.equal(arcade.rankFor(1).rank, 'Bronze');
  assert.equal(arcade.rankFor(12).rank, 'Gold');
  assert.equal(arcade.rankFor(40).rank, 'Champion');
  assert.deepEqual(['I', 'II', 'III'].includes(arcade.rankFor(7).division), true);
  const now = Date.parse('2026-12-16T15:00:00Z'), day = 86400e3;
  assert.equal(arcade.streakOf([now, now - day, now - 2 * day, now - 4 * day], 0, now), 3, 'three days in a row, then a gap');
  assert.equal(arcade.streakOf([now - day, now - 2 * day], 0, now), 2, 'nothing yet today still counts from yesterday');
  assert.equal(arcade.streakOf([now - 3 * day], 0, now), 0);
  const t = (m) => new Date(now + m * 60e3).toISOString();
  assert.equal(arcade.bestCombo([{ show: 1, at: t(0) }, { show: 1, at: t(50) }, { show: 1, at: t(100) }, { show: 1, at: t(400) }, { show: 2, at: t(410) }]), 3, 'gaps over 90 minutes and another show break a combo');
});

test('arcade: theme contract keeps sound links for known calls only', async () => {
  const { checkTheme } = await import('../src/themespec.js');
  const { theme, problems } = checkTheme({ modes: { arcade: { enabled: true, continueSeconds: 99, voice: { volume: 2, clips: {
    ko: { url: '/uploads/ko.mp3', name: 'KO' }, nope: { url: '/uploads/x.mp3' }, fight: { url: 'javascript:alert(1)' } } } } } });
  assert.equal(theme.modes.arcade.enabled, true);
  assert.equal(theme.modes.arcade.continueSeconds, 30, 'clamped');
  assert.equal(theme.modes.arcade.voice.volume, 1);
  assert.deepEqual(theme.modes.arcade.voice.clips, { ko: { url: '/uploads/ko.mp3', name: 'KO' } });
  assert.ok(problems.some((p) => p.includes('voice.clips.nope')) && problems.some((p) => p.includes('voice.clips.fight')));
  const { DEFAULT_THEME } = await import('../src/look.js');
  assert.equal(DEFAULT_THEME.modes.arcade.enabled, false, 'off until it is switched on');
  assert.equal(DEFAULT_THEME.ink.stageLook, 'list', 'Stage Select keeps the original list until another look is chosen');
  for (const look of ['map', 'arena', 'grid', 'slices', 'ring', 'hex', 'comic', 'pixel']) assert.equal(checkTheme({ ink: { stageLook: look } }).theme.ink.stageLook, look);
  const bad = checkTheme({ ink: { stageLook: 'cabinet' } });
  assert.equal(bad.theme.ink?.stageLook, undefined);
  assert.ok(bad.problems.some((x) => x.includes('ink.stageLook')));
});

test('arcade: the player card counts K.O.s, combos and a perfect season', async () => {
  const fresh = await hf.api('GET', '/api/arcade/card?tz=300');
  assert.equal(fresh.kos, 0);
  assert.equal(fresh.level, 1);
  assert.equal(fresh.rank, 'Bronze');
  assert.equal(fresh.unlocks.length, fresh.total);
  assert.ok(fresh.unlocks.find((u) => u.id === 'century').name === 'Secret', 'a secret unlock keeps its name hidden until earned');
  const [show] = await q(`select id from items where kind = 'show' limit 1`);
  const [movie] = await q(`select id from items where kind = 'movie' order by id limit 1`);
  await hf.api('POST', '/api/watched', { itemId: show.id, watched: true });
  await hf.api('POST', '/api/watched', { itemId: movie.id, watched: true });
  const c = await hf.api('GET', '/api/arcade/card?tz=300');
  assert.equal(c.$status, 200);
  assert.equal(c.kos, 4, 'three episodes and a movie');
  assert.equal(c.movies, 1);
  assert.equal(c.seasons, 2, 'both seasons cleared');
  assert.equal(c.bestCombo, 3);
  assert.ok(c.unlocks.find((u) => u.id === 'perfect').earned);
  assert.ok(c.xp > fresh.xp && c.level > 1);
  assert.ok(c.streak >= 1);
  assert.ok(c.nextXp > c.levelXp);
});

test('arcade: a new challenger only after something new arrives', async () => {
  const first = await hf.api('GET', '/api/arcade/challenger');
  assert.ok(first.latest > 0);
  assert.equal(first.item, null, 'a device that has never looked sees nothing (and remembers the newest)');
  const later = await hf.api('GET', `/api/arcade/challenger?after=${first.latest}`);
  assert.equal(later.item, null, 'nothing newer');
  const [newest] = await q(`select id, kind from items where kind in ('movie','show') and matched order by added_at desc, id desc limit 1`);
  await q(`delete from progress where item_id in (select id from items where id = $1 or show_id = $1)`, [newest.id]);
  const fresh = await hf.api('GET', `/api/arcade/challenger?after=${first.latest - 1000}`);
  assert.equal(fresh.item?.id, newest.id);
  assert.ok(fresh.item.title);
  await hf.api('POST', '/api/watched', { itemId: newest.id, watched: true });
  assert.equal((await hf.api('GET', `/api/arcade/challenger?after=${first.latest - 1000}`)).item, null, 'not for someone who has already watched it');
});

test('arcade: training mode lists unwatched titles with a trailer', async () => {
  const [m] = await q(`select id from items where kind = 'movie' and not exists (select 1 from progress p where p.item_id = items.id and p.watched) order by id limit 1`);
  await q(`update items set trailer = 'dQw4w9WgXcQ' where id = $1`, [m.id]);
  const d = await hf.api('GET', '/api/arcade/training');
  assert.ok(d.items.some((x) => x.id === m.id && x.trailer === 'dQw4w9WgXcQ'));
  assert.ok(d.items.every((x) => x.trailer));
});

test('arcade: sign-in cards get a main genre and streak only when the mode is on', async () => {
  const signedOut = async () => (await fetch(`${hf.base}/api/boot`)).json();
  assert.ok(!(await signedOut()).profiles?.[0]?.arcade, 'off by default');
  const r = await hf.api('PUT', '/api/studio/theme', { theme: { modes: { arcade: { enabled: true } } }, label: 'arcade on' });
  assert.equal(r.ok, true);
  const b = await signedOut();
  const me = b.profiles.find((p) => p.name === 'Jus');
  assert.ok(me.arcade, 'stats on the card');
  assert.ok(me.arcade.streak >= 1);
  await hf.api('PUT', '/api/studio/theme', { theme: { modes: { arcade: { enabled: true, signinStats: false } } }, label: 'no stats' });
  assert.ok(!(await signedOut()).profiles.find((p) => p.name === 'Jus').arcade, 'its own switch turns it off');
  await hf.api('PUT', '/api/studio/theme', { theme: {}, label: 'reset' });
});

test('arcade: weeks run Monday to Sunday on the viewer’s clock, and initials', () => {
  const wed = Date.parse('2026-12-16T12:00:00Z'), w = arcade.weekOf(wed, 0);
  assert.equal(new Date(w.start).toISOString(), '2026-12-14T00:00:00.000Z', 'Monday');
  assert.equal(new Date(w.end).toISOString(), '2026-12-21T00:00:00.000Z');
  assert.equal(arcade.weekOf(Date.parse('2026-12-20T23:00:00Z'), 0).n, w.n, 'Sunday night is the same week');
  assert.equal(arcade.weekOf(Date.parse('2026-12-21T01:00:00Z'), 300).n, w.n, 'still Sunday in New York');
  assert.equal(arcade.initialsOf('Jus'), 'JUS');
  assert.equal(arcade.initialsOf('Mary Jane Watson'), 'MJW');
});

test('arcade: high scores, weekly challenges and the Weekly champion badge', async () => {
  const s = await hf.api('GET', '/api/arcade/scores?tz=300');
  assert.equal(s.$status, 200);
  const me = s.scores.find((x) => x.name === 'Jus');
  assert.equal(me.initials, 'JUS');
  assert.ok(me.month >= 4 && me.combo >= 3, 'this month’s K.O.s and best combo');
  const c = await hf.api('GET', '/api/arcade/challenges?tz=300');
  assert.equal(c.challenges.length >= 2, true);
  const eps = c.challenges.find((x) => x.id === 'episodes');
  assert.equal(eps.target, 5);
  assert.ok(eps.have >= 1 && eps.have <= 5);
  // Finish five episodes this week: the challenge clears and the badge unlocks.
  const { q } = await import('../src/db.js');
  const [show] = await q(`select id from items where kind = 'show' limit 1`);
  const extra = [];
  for (let k = 0; k < 5; k++) extra.push((await q(`insert into items (library_id, kind, parent_id, show_id, title, season_no, episode_no, matched) select library_id, 'episode', id, id, 'Bonus ' || $2::text, 9, $2::int, true from items where id = $1 returning id`, [show.id, k + 1]))[0].id);
  for (const id of extra) await hf.api('POST', '/api/watched', { itemId: id, watched: true });
  const c2 = await hf.api('GET', '/api/arcade/challenges?tz=300');
  assert.ok(c2.challenges.find((x) => x.id === 'episodes').done);
  const card = await hf.api('GET', '/api/arcade/card?tz=300');
  assert.ok(card.unlocks.find((u) => u.id === 'weekly').earned, 'Weekly champion');
  await q(`delete from items where id = any($1::bigint[])`, [extra]);
});

test('arcade: change character roster and new moves on shows you follow', async () => {
  const r = await hf.api('GET', '/api/arcade/roster');
  assert.ok(r.profiles.find((p) => p.name === 'Jus' && p.me));
  const { q } = await import('../src/db.js');
  const first = await hf.api('GET', '/api/arcade/unlocked');
  assert.deepEqual(first.items, [], 'nothing before the device has looked');
  const [show] = await q(`select id from items where kind = 'show' limit 1`);
  await hf.api('POST', '/api/mylist', { itemId: show.id, on: true });
  const [ep] = await q(`insert into items (library_id, kind, parent_id, show_id, title, season_no, episode_no, matched) select library_id, 'episode', id, id, 'Brand new', 3, 1, true from items where id = $1 returning id`, [show.id]);
  const d = await hf.api('GET', `/api/arcade/unlocked?after=${Date.now() - 60e3}`);
  assert.equal(d.items[0]?.id, ep.id);
  assert.equal(d.items[0].season, 3);
  await hf.api('POST', '/api/watched', { itemId: ep.id, watched: true });
  assert.equal((await hf.api('GET', `/api/arcade/unlocked?after=${Date.now() - 60e3}`)).items.length, 0, 'not once it has been watched');
  await q(`delete from items where id = $1`, [ep.id]);
});

test('arcade: the character select’s fighter stats, with history only for profiles without a password', async () => {
  const { q } = await import('../src/db.js');
  const { hashPassword } = await import('../src/auth.js');
  const [open] = await q(`insert into profiles (name, pass) values ('Open', $1) returning id`, [hashPassword('')]);
  const [movie] = await q(`select id from items where kind = 'movie' limit 1`);
  await q(`insert into progress (profile_id, item_id, position_s, duration_s, watched, updated_at) values ($1, $2, 100, 1000, true, now())`, [open.id, movie.id]);
  const jus = (await q(`select id from profiles where name = 'Jus'`))[0].id;
  const f = await arcade.fighterCards([jus, open.id]);
  assert.match(f[jus].rank, /^(Bronze|Silver|Gold|Platinum|Champion) (I|II|III)$/);
  assert.equal(f[jus].open, false);
  assert.equal(f[jus].last, undefined, 'a protected profile’s history stays hidden');
  assert.equal(f[open.id].open, true);
  assert.equal(f[open.id].last.id, movie.id, 'an open profile shows what it watched last');
  assert.ok(f[open.id].signature, 'and its signature move');
  assert.equal(f[open.id].month, 1);
  assert.ok(f[open.id].stage, 'its home stage (most-watched library)');
  // The sign-in page gets them only with a newer layout chosen.
  await hf.api('PUT', '/api/studio/theme', { theme: { login: { style: 'arena', arena: { layout: 'dossier' } } }, label: 'x' });
  const anon = await (await fetch(`${hf.base}/api/boot`)).json();
  assert.ok(anon.profiles.find((p) => p.id === open.id)?.fighter?.rank, 'the sign-in page has the stats');
  await hf.api('PUT', '/api/studio/theme', { theme: { login: { style: 'arena', arena: { layout: 'versus' } } }, label: 'x' });
  assert.equal((await (await fetch(`${hf.base}/api/boot`)).json()).profiles.find((p) => p.id === open.id)?.fighter, undefined, 'not for Versus');
  assert.equal((await hf.api('GET', '/api/arcade/nextfight')).$status, 200);
  await q(`delete from progress where profile_id = $1`, [open.id]);
  await q(`delete from profiles where id = $1`, [open.id]);
});
