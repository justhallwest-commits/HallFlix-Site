// The skipped-file report: every file or folder a scan leaves out is listed in Studio with the reason.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { boot, media } from './helpers.js';

let hf;
const mk = (...p) => { const f = path.join(media, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
const video = (file) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24:duration=2',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file]);
const junk = (file) => fs.writeFileSync(file, 'this is not a video');
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-outside-'));

before(async () => {
  video(mk('Movies', 'Good (2020)', 'Good (2020).mp4'));
  video(mk('Movies', 'Good (2020)', 'Extras', 'Making of.mp4'));
  junk(mk('Movies', 'Broken (2021)', 'Broken (2021).mkv'));
  junk(mk('Movies', 'Thing (2019)-trailer.mp4'));
  junk(mk('Movies', 'Old (1999).iso'));
  junk(mk('Movies', 'New (2024).mkv.part'));
  junk(mk('Movies', 'Good (2020)', 'poster.jpg'));
  junk(mk('Movies', '@eaDir', 'thumb.mkv'));
  fs.symlinkSync(outside, mk('Movies', 'Linked folder'));
  fs.symlinkSync(path.join(outside, 'gone.mkv'), mk('Movies', 'Dead link (2018).mkv'));
  video(mk('Shows', 'Loose.S01E01.mp4'));
  video(mk('Shows', 'Harbor (2018)', 'Season 01', 'Harbor.S01E01.mp4'));
  junk(mk('Shows', 'Harbor (2018)', 'Season 01', 'Harbor.S01E02.mkv'));
  video(mk('Shows', 'Harbor (2018)', 'Season 01', 'Harbor.S01E03.mp4'));
  video(mk('Shows', 'Harbor (2018)', 'Season 01', 'Harbor bonus clip.mp4'));
  hf = await boot();
  await hf.api('POST', '/api/setup', { name: 'Jus', password: 'reel-2026' });
}, { timeout: 120e3 });
after(async () => { await hf?.close(); fs.rmSync(outside, { recursive: true, force: true }); });

const reasons = (libId) => Object.fromEntries(hf.scan.status.skipped.filter((s) => s.libraryId === libId).map((s) => [s.path, s.reason]));

test('a scan lists what it left out, and why', async () => {
  const movies = await hf.api('POST', '/api/studio/libraries', { name: 'Film Hall', kind: 'movies', path: path.join(media, 'Movies') });
  const shows = await hf.api('POST', '/api/studio/libraries', { name: 'TV Hall', kind: 'shows', path: path.join(media, 'Shows') });
  await hf.scan.idle();

  const m = reasons(movies.id);
  assert.match(m['Broken (2021)/Broken (2021).mkv'], /couldn't read this file: ffprobe said/);
  assert.match(m['Good (2020)/Extras'], /Folders named "Extras" are skipped/);
  assert.match(m['Thing (2019)-trailer.mp4'], /bonus content/);
  assert.match(m['Old (1999).iso'], /\.iso files aren't supported/);
  assert.match(m['New (2024).mkv.part'], /hasn't finished/);
  assert.match(m['Linked folder'], /shortcut \(symlink\) to a folder/);
  assert.match(m['Dead link (2018).mkv'], /can't reach/);
  // artwork, the NAS's own folders and files inside a skipped folder are not noise in the report
  assert.deepEqual(Object.keys(m).sort(), ['Broken (2021)/Broken (2021).mkv', 'Dead link (2018).mkv', 'Good (2020)/Extras', 'Linked folder', 'New (2024).mkv.part', 'Old (1999).iso', 'Thing (2019)-trailer.mp4']);
  assert.equal(hf.scan.status.skippedTotals[movies.id], 7);

  const s = reasons(shows.id);
  assert.match(s['Loose.S01E01.mp4'], /directly in the library folder/);
  assert.match(s['Harbor (2018)/Season 01/Harbor.S01E02.mkv'], /couldn't read this file/);
  assert.equal(s['Harbor (2018)/Season 01/Harbor bonus clip.mp4'], undefined, 'an episode with no number is added as a special');
  // one unreadable episode no longer stops the rest of the show; the unnumbered clip lands in Specials
  const list = await hf.api('GET', `/api/library/${shows.id}`);
  const show = await hf.api('GET', `/api/items/${list.items[0].id}`);
  assert.deepEqual(show.seasons.map((x) => [x.title, x.episodes.length]).sort(), [['Season 1', 2], ['Specials', 1]]);
  assert.equal(show.seasons.find((x) => x.title === 'Specials').episodes[0].title, 'bonus clip');

  // Studio: the overview carries the count, the health page the list
  const ov = await hf.api('GET', '/api/studio/overview');
  assert.equal(ov.scan.skippedTotal, 9);
  assert.equal(ov.scan.skipped, undefined);
  const health = await hf.api('GET', '/api/studio/health');
  assert.equal(health.scan.skipped.length, 9);
});

test('a file another library already holds is reported, and rescanning one library keeps the others in the report', async () => {
  const again = await hf.api('POST', '/api/studio/libraries', { name: 'Good only', kind: 'movies', path: path.join(media, 'Movies', 'Good (2020)') });
  await hf.scan.idle();
  assert.match(reasons(again.id)['Good (2020).mp4'], /Already in the "Film Hall" library/);
  assert.equal((await hf.api('GET', '/api/studio/overview')).libraries.find((l) => l.name === 'Good only').titles, 0);
  assert.match(reasons(again.id).Extras, /Folders named "Extras"/);
  const before = structuredClone(hf.scan.status.skippedTotals);
  await hf.api('POST', '/api/studio/scan', { libraryId: again.id }); await hf.scan.idle();
  assert.deepEqual(hf.scan.status.skippedTotals, before, 'a rescan replaces that library\'s entries instead of adding to them, and keeps the others');
  assert.equal(hf.scan.status.skipped.filter((x) => x.libraryId === again.id).length, 2);

  // fixing the cause clears the entry on the next scan
  fs.renameSync(path.join(media, 'Movies', 'Old (1999).iso'), path.join(outside, 'Old (1999).iso'));
  const film = (await hf.api('GET', '/api/studio/overview')).libraries.find((l) => l.name === 'Film Hall');
  await hf.api('POST', '/api/studio/scan', { libraryId: film.id }); await hf.scan.idle();
  assert.equal(reasons(film.id)['Old (1999).iso'], undefined);
});
