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
