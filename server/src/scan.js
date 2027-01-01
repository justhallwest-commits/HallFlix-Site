// Library scanner: walks folders, probes files, and fills in details from TMDb.
import fs from 'node:fs';
import path from 'node:path';
import { q, q1 } from './db.js';
import { probe } from './probe.js';
import * as names from './names.js';
import * as tmdb from './tmdb.js';
import { scanBooks, scanComics, scanMusic } from './shelf.js';
import { reapplyEdits, withNames } from './meta.js';
import * as guard from './guard.js';
import * as anilist from './anilist.js';
import { cfg } from './config.js';

export const status = { running: false, library: null, phase: '', done: 0, total: 0, errors: [], finishedAt: null, skipped: [], skippedTotals: {} };
const queue = [];

// ---------- skipped-file report ----------
// Every file or folder a scan leaves out, with the reason, so Studio can say why a title is missing. Kept per library:
// scanning one library replaces only that library's part of the report.
const SKIP_LIST_LIMIT = 300; // entries kept per library; the total still counts every one
export function note(lib, p, reason) {
  status.skippedTotals[lib.id] = (status.skippedTotals[lib.id] || 0) + 1;
  if (status.skippedTotals[lib.id] > SKIP_LIST_LIMIT) return;
  const rel = path.relative(lib.path, p);
  status.skipped.push({ libraryId: lib.id, library: lib.name, path: rel && !rel.startsWith('..') ? rel : p, reason });
}
function clearNotes(libraryId) {
  status.skipped = status.skipped.filter((s) => s.libraryId !== libraryId);
  delete status.skippedTotals[libraryId];
}
/** A short, plain reason ffprobe could not read a file. */
export function readError(e) {
  if (e.killed || e.signal === 'SIGTERM') return 'reading it took longer than a minute (a very large file, a slow disk, or a file still copying)';
  const line = String(e.stderr || '').split('\n').map((x) => x.trim()).find(Boolean);
  return line ? `ffprobe said "${line.slice(0, 200)}"` : String(e.message || e).split('\n')[0];
}
const NOT_READABLE = (e) => `HallFlix couldn't read this file: ${readError(e)}`;
/** Files this library found that another library already holds. A path can be in only one library. */
async function ownedElsewhere(lib, files) {
  if (!files.length) return files;
  const rows = await q(`select i.path, l.name from items i join libraries l on l.id = i.library_id where i.path = any($1) and i.library_id <> $2`, [files.map((f) => f.path), lib.id]);
  if (!rows.length) return files;
  const owner = new Map(rows.map((r) => [r.path, r.name]));
  return files.filter((f) => {
    const o = owner.get(f.path);
    if (o) note(lib, f.path, `Already in the "${o}" library. A file can only be in one library, so check for library folders that overlap`);
    return !o;
  });
}
const HIDDEN = 'Removed from HallFlix by an admin. Studio → Libraries → Removed titles brings it back';

export function startScan(libraryId) {
  if (!queue.includes(libraryId) && status.libraryId !== libraryId) queue.push(libraryId);
  if (!status.running) drain();
}
export async function scanAll() {
  for (const l of await q('select id from libraries order by position, id')) startScan(l.id);
}
async function drain() {
  status.running = true;
  status.errors = [];
  const libIds = new Set((await q('select id from libraries')).map((r) => r.id));
  for (const id of Object.keys(status.skippedTotals).map(Number)) if (!libIds.has(id)) clearNotes(id); // deleted libraries
  while (queue.length) {
    const id = queue.shift();
    const lib = await q1('select * from libraries where id=$1', [id]);
    if (!lib) continue;
    clearNotes(id);
    Object.assign(status, { library: lib.name, libraryId: id, phase: 'Reading folders', done: 0, total: 0 });
    try {
      if (lib.kind === 'movies') await scanMovies(lib);
      else if (lib.kind === 'shows') await scanShows(lib);
      else if (lib.kind === 'books') await scanBooks(lib);
      else if (lib.kind === 'comics') await scanComics(lib);
      else if (lib.kind === 'music') await scanMusic(lib);
      else await scanClips(lib);
    } catch (e) {
      console.error('[scan]', e);
      status.errors.push(String(e.message || e));
    }
    try { await reapplyEdits(id); } catch (e) { console.error('[scan] hand edits', e); } // locked edits win over what the files say
  }
  guard.changed();
  Object.assign(status, { running: false, libraryId: null, phase: '', finishedAt: new Date().toISOString() });
}
export const idle = () => new Promise((resolve) => { const t = setInterval(() => { if (!status.running) { clearInterval(t); resolve(); } }, 50); });

/** Every video under a folder. With a library, whatever is left out goes into the skipped-file report. */
async function walk(dir, out = [], lib = null) {
  let entries;
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (err) {
    if (lib && dir !== lib.path) note(lib, dir, `HallFlix couldn't open this folder (${err.code || err.message})`);
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!names.skipDir(e.name)) await walk(full, out, lib);
      else if (lib && !names.systemDir(e.name)) note(lib, full, `Folders named "${e.name}" are skipped, along with everything in them (HallFlix treats them as extras or samples)`);
    } else if (e.isSymbolicLink() && !names.isVideo(e.name)) {
      if (!lib) continue;
      const st = await fs.promises.stat(full).catch(() => null);
      if (!st) note(lib, full, 'A shortcut (symlink) that points somewhere HallFlix can\'t reach. Its target is probably outside the folder mounted into the container');
      else if (st.isDirectory()) note(lib, full, 'A shortcut (symlink) to a folder. HallFlix doesn\'t follow these; move the files here or mount their folder into the container');
    } else if (names.isVideo(e.name)) {
      if (names.skipFile(e.name)) { if (lib) note(lib, full, 'The name ends like bonus content (-trailer, -sample, -featurette, -scene, -short…), so it is skipped'); continue; }
      try { const st = await fs.promises.stat(full); out.push({ path: full, size: st.size, mtime: Math.floor(st.mtimeMs) }); }
      catch (err) { if (lib) note(lib, full, err.code === 'ENOENT' ? 'A shortcut (symlink) that points somewhere HallFlix can\'t reach' : `HallFlix couldn't read this file (${err.code || err.message})`); }
    } else if (lib) {
      const why = names.unsupportedReason(e.name);
      if (why) note(lib, full, why);
    }
  }
  return out;
}

/** Paths an admin hid. A hidden folder hides everything inside it. */
export async function hiddenFor(lib) {
  const set = new Set((await q('select path from hidden where library_id=$1', [lib.id])).map((r) => r.path));
  return (p) => { if (!set.size) return false; for (let x = p; ; x = path.dirname(x)) { if (set.has(x)) return true; if (x === path.dirname(x) || x === lib.path) return false; } };
}

export async function pool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (i < list.length) {
      const item = list[i++];
      try { await fn(item); } catch (e) { if (status.errors.length < 50) status.errors.push(`${path.basename(item.path || item.title || '')}: ${e.message}`); }
      status.done++;
    }
  }));
}

/** Artwork sitting beside the media: poster.jpg, fanart.jpg, logo.png, "<file>-poster.jpg"… */
async function localArt(dir, base) {
  const found = {};
  let entries;
  try { entries = await fs.promises.readdir(dir); } catch { return found; }
  const lower = new Map(entries.map((e) => [e.toLowerCase(), e]));
  const pick = (stems) => {
    for (const s of stems) for (const x of names.IMAGE_EXT) {
      const hit = lower.get(`${s}.${x}`.toLowerCase());
      if (hit) return `local:${path.join(dir, hit)}`;
    }
    return null;
  };
  const b = base ? [`${base}-poster`, `${base}-fanart`, `${base}-logo`] : [null, null, null];
  found.poster = pick([b[0], 'poster', 'folder', 'cover'].filter(Boolean));
  found.backdrop = pick([b[1], 'fanart', 'backdrop', 'background'].filter(Boolean));
  found.logo = pick([b[2], 'logo', 'clearlogo'].filter(Boolean));
  return found;
}

const media = (p) => [p.container, JSON.stringify(p.streams), p.bitrate || null, p.duration || null];

/** Apply TMDb (or other) fields to an item, leaving anything the admin locked by hand. */
export async function applyMeta(id, meta, extra = {}) {
  const row = await q1('select locked, poster, backdrop, logo from items where id=$1', [id]);
  if (!row) return;
  const fields = await withNames({ ...meta, ...extra });
  delete fields.seasons;
  for (const k of ['poster', 'backdrop', 'logo']) if (String(row[k] || '').startsWith('local:') || String(row[k] || '').startsWith('/uploads/')) delete fields[k];
  const sets = [], vals = [];
  for (const [k, v] of Object.entries(fields)) {
    if (row.locked?.[k] || v === undefined) continue;
    vals.push(k === 'people' ? JSON.stringify(v) : v);
    sets.push(`${k}=$${vals.length}${k === 'people' ? '::jsonb' : ''}`);
  }
  if (fields.title && !row.locked?.title) { vals.push(names.sortTitle(fields.title)); sets.push(`sort_title=$${vals.length}`); }
  if (!sets.length) return;
  vals.push(id);
  await q(`update items set ${sets.join(', ')} where id=$${vals.length}`, vals);
}

/** The one path in `list` with the same name (and year, when both have one), or null when there is none or more than one. */
function onlyMatch(want, list, parse) {
  const hits = list.filter((p) => { const x = parse(p); return (want.tmdbId && x.tmdbId === want.tmdbId) || (tmdb.norm(x.title) === tmdb.norm(want.title) && (!x.year || !want.year || x.year === want.year)); });
  return hits.length === 1 ? hits[0] : null;
}
/** A movie's file renamed, moved or replaced by a better one keeps its row: its edits, pictures and what people watched. */
async function followMoved(existing, files, parse) {
  const here = new Set(files.map((f) => f.path)), fresh = files.filter((f) => !existing.has(f.path));
  const lost = [...existing.values()].filter((r) => !here.has(r.path));
  for (const r of lost) {
    const same = fresh.filter((f) => f.size === r.size && f.mtime === r.mtime);
    const want = parse(r.path);
    // Two copies of one movie going at once: which one the new file replaces isn't known, so nothing is guessed.
    const to = same.length === 1 ? same[0].path : lost.filter((x) => tmdb.norm(parse(x.path).title) === tmdb.norm(want.title)).length > 1 ? null : onlyMatch(want, fresh.map((f) => f.path), parse);
    if (!to) continue;
    await q('update items set path=$2 where id=$1', [r.id, to]);
    existing.delete(r.path); existing.set(to, { ...r, path: to }); fresh.splice(fresh.findIndex((f) => f.path === to), 1);
  }
}

async function scanMovies(lib) {
  const isHidden = await hiddenFor(lib);
  const all = await walk(lib.path, [], lib);
  const files = await ownedElsewhere(lib, all.filter((f) => { if (isHidden(f.path)) { note(lib, f.path, HIDDEN); return false; } return true; }));
  const existing = new Map((await q(`select id, path, size, mtime, matched from items where library_id=$1 and kind='movie'`, [lib.id])).map((r) => [r.path, r]));
  if (all.length) await followMoved(existing, files, (p) => names.parseMovie(p, lib.path));
  const present = new Set(files.map((f) => f.path));
  const gone = [...existing.values()].filter((r) => !present.has(r.path)).map((r) => r.id);
  if (gone.length && (all.length || !(await rootMissing(lib.path)))) await q('delete from items where id = any($1)', [gone]);
  const hasKey = !!(await tmdb.tmdbKey());
  const todo = files.filter((f) => { const e = existing.get(f.path); return !e || e.size !== f.size || e.mtime !== f.mtime || (hasKey && !e.matched); });
  Object.assign(status, { phase: 'Adding movies', total: todo.length, done: 0 });
  await pool(todo, 4, async (f) => {
    const e = existing.get(f.path);
    let id = e?.id;
    const parsed = names.parseMovie(f.path, lib.path);
    if (!e || e.size !== f.size || e.mtime !== f.mtime) {
      let p;
      try { p = await probe(f.path); } catch (err) { note(lib, f.path, NOT_READABLE(err)); return; }
      const art = await localArt(path.dirname(f.path), path.dirname(f.path) === lib.path ? path.basename(f.path, path.extname(f.path)) : null);
      const row = await q1(
        `insert into items (library_id, kind, title, sort_title, year, path, size, mtime, container, streams, bitrate, runtime_s, poster, backdrop, logo)
         values ($1,'movie',$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14)
         on conflict (path) do update set size=excluded.size, mtime=excluded.mtime, container=excluded.container,
           streams=excluded.streams, bitrate=excluded.bitrate, runtime_s=excluded.runtime_s
         returning id, matched`,
        [lib.id, parsed.title, names.sortTitle(parsed.title), parsed.year, f.path, f.size, f.mtime, ...media(p), art.poster, art.backdrop, art.logo]);
      id = row.id;
      if (row.matched) return;
    }
    if (await anilist.autoLink(lib, id, parsed)) return;
    if (hasKey && lib.metadata_source !== 'anilist_only') {
      const meta = await tmdb.lookup('movie', await q1('select title, year, tmdb_id, locked from items where id=$1', [id]), parsed);
      if (meta) await applyMeta(id, meta, { matched: true });
    }
  });
}

// A library folder that is missing or unreadable (NAS volume not mounted) must not wipe the library.
export async function rootMissing(dir) {
  try { await fs.promises.readdir(dir); return false; } catch { return true; }
}

async function scanShows(lib) {
  if (await rootMissing(lib.path)) throw new Error(`Folder not found: ${lib.path}`);
  const top = await fs.promises.readdir(lib.path, { withFileTypes: true });
  const dirs = top.filter((d) => d.isDirectory() && !names.skipDir(d.name));
  for (const d of top) {
    const full = path.join(lib.path, d.name);
    if (d.isDirectory()) { if (names.skipDir(d.name) && !names.systemDir(d.name)) note(lib, full, `Folders named "${d.name}" are skipped, along with everything in them`); }
    else if (names.isVideo(d.name)) note(lib, full, 'Sits directly in the library folder. Each show needs its own folder, like "Show Name (2018)/Season 01/"');
    else if (d.isSymbolicLink()) {
      const st = await fs.promises.stat(full).catch(() => null);
      if (!st) note(lib, full, 'A shortcut (symlink) that points somewhere HallFlix can\'t reach');
      else if (st.isDirectory()) note(lib, full, 'A shortcut (symlink) to a folder. HallFlix doesn\'t follow these; move the show here or mount its folder into the container');
    }
  }
  const hasKey = !!(await tmdb.tmdbKey());
  const existingShows = new Map((await q(`select id, path, matched, tmdb_id from items where library_id=$1 and kind='show'`, [lib.id])).map((r) => [r.path, r]));
  // A show's folder renamed ("Harbor Lights" → "Harbor Lights (2018)") keeps the show, its edits and what people watched.
  const folders = new Set(dirs.map((d) => path.join(lib.path, d.name)));
  const newDirs = [...folders].filter((p) => !existingShows.has(p));
  for (const s of [...existingShows.values()].filter((x) => !folders.has(x.path))) {
    const to = onlyMatch(names.parseTitleYear(path.basename(s.path)), newDirs, (p) => names.parseTitleYear(path.basename(p)));
    if (!to) continue;
    await q(`update items set path = $2 || substr(path, $3) where (id = $1 or show_id = $1) and path is not null and (path = $4 or starts_with(path, $4 || '/'))`, [s.id, to, s.path.length + 1, s.path]);
    existingShows.delete(s.path); existingShows.set(to, { ...s, path: to }); newDirs.splice(newDirs.indexOf(to), 1);
  }
  const seenShows = new Set();
  const isHidden = await hiddenFor(lib);
  Object.assign(status, { phase: 'Adding shows', total: dirs.length, done: 0 });
  for (const d of dirs) {
    const showPath = path.join(lib.path, d.name);
    if (isHidden(showPath)) { note(lib, showPath, HIDDEN); status.done++; continue; }
    try { await scanShow(lib, showPath, d.name, existingShows.get(showPath), hasKey, seenShows, isHidden); }
    catch (e) { if (status.errors.length < 50) status.errors.push(`${d.name}: ${e.message}`); }
    status.done++;
  }
  const goneShows = [...existingShows.values()].filter((s) => !seenShows.has(s.path)).map((s) => s.id);
  if (goneShows.length) await q('delete from items where id = any($1)', [goneShows]);
}

/** Episodes whose names carry no number ("Science Court_ Compass", "XM South Park Movie…", bonus clips) still get added:
 *  as Specials when the show has numbered episodes, else as Season 1 in name order. A file keeps the number it was given
 *  on earlier scans, and new ones go after the last, so numbers don't shift when files are added. */
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export function numberLoose(files, eps, showTitle) {
  const strip = (t) => {
    if (!t || !showTitle) return t;
    const m = new RegExp(`^${showTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s:._\\-]+`, 'i').exec(t);
    return m && t.length > m[0].length ? t.slice(m[0].length) : t;
  };
  for (const f of files) if (f.ep?.special) f.ep.title = strip(f.ep.title);
  const loose = files.filter((f) => !f.ep);
  if (!loose.length) return;
  const season = files.some((f) => f.ep) ? 0 : 1;
  const used = new Set(files.filter((f) => f.ep && f.ep.season === season).map((f) => f.ep.episode));
  const make = (f, n) => { f.ep = { season, episode: n, title: strip(names.episodeTitle(path.basename(f.path, path.extname(f.path)).replace(/^XM[ ._\-]+/, ''))), special: true }; used.add(n); };
  for (const f of loose) { const old = eps.get(f.path); if (old?.season_no === season && old.episode_no && !used.has(old.episode_no)) make(f, old.episode_no); }
  let next = Math.max(0, ...used) + 1;
  for (const f of loose.filter((x) => !x.ep).sort((a, b) => natural.compare(a.path, b.path))) make(f, next++);
}

async function scanShow(lib, showPath, dirName, existing, hasKey, seenShows, isHidden = () => false) {
  const found = (await walk(showPath, [], lib)).filter((f) => { if (isHidden(f.path)) { note(lib, f.path, HIDDEN); return false; } return true; });
  const files = (await ownedElsewhere(lib, found)).map((f) => ({ ...f, ep: names.parseEpisode(f.path) }));
  if (!files.length) return;
  seenShows.add(showPath);
  const parsed = names.parseTitleYear(dirName);
  let show = existing;
  if (!show) {
    const art = await localArt(showPath, null);
    show = await q1(
      `insert into items (library_id, kind, title, sort_title, year, path, poster, backdrop, logo)
       values ($1,'show',$2,$3,$4,$5,$6,$7,$8) on conflict (path) do update set title=items.title returning id, matched, tmdb_id`,
      [lib.id, parsed.title, names.sortTitle(parsed.title), parsed.year, showPath, art.poster, art.backdrop, art.logo]);
  }
  let seasonsMeta = null;
  if (!show.matched && await anilist.autoLink(lib, show.id, parsed)) show.matched = true;
  if (hasKey && !show.matched && lib.metadata_source !== 'anilist_only') {
    const meta = await tmdb.lookup('show', await q1('select title, year, tmdb_id, locked from items where id=$1', [show.id]), parsed);
    if (meta) { await applyMeta(show.id, meta, { matched: true }); show.tmdb_id = meta.tmdb_id; show.matched = true; seasonsMeta = meta.seasons; }
  }
  const eps = new Map((await q(`select id, path, size, mtime, matched, parent_id, season_no, episode_no from items where show_id=$1 and kind='episode'`, [show.id])).map((r) => [r.path, r]));
  // An episode's file replaced or renamed is still that episode: it keeps its edits and what people watched.
  const here = new Set(files.map((f) => f.path));
  for (const f of files) {
    if (!f.ep || eps.has(f.path)) continue;
    const olds = [...eps.values()].filter((r) => !here.has(r.path) && r.season_no === f.ep.season && r.episode_no === f.ep.episode);
    if (olds.length !== 1 || files.some((x) => x !== f && !eps.has(x.path) && x.ep?.season === f.ep.season && x.ep?.episode === f.ep.episode)) continue;
    await q('update items set path=$2 where id=$1', [olds[0].id, f.path]);
    eps.delete(olds[0].path); eps.set(f.path, { ...olds[0], path: f.path });
  }
  numberLoose(files, eps, parsed.title);
  const present = new Set(files.map((f) => f.path));
  const gone = [...eps.values()].filter((r) => !present.has(r.path)).map((r) => r.id);
  if (gone.length) await q('delete from items where id = any($1)', [gone]);
  const seasons = new Map((await q(`select id, season_no from items where parent_id=$1 and kind='season'`, [show.id])).map((r) => [r.season_no, r.id]));
  const tmdbSeasons = new Map();
  let added = false;
  for (const f of files.sort((a, b) => a.ep.season - b.ep.season || a.ep.episode - b.ep.episode)) {
    const e = eps.get(f.path);
    if (e && e.size === f.size && e.mtime === f.mtime && (e.matched || !show.tmdb_id)) continue;
    let p = null;
    if (!e || e.size !== f.size || e.mtime !== f.mtime) {
      // read the file first: one unreadable episode is reported and skipped instead of stopping the rest of the show
      try { p = await probe(f.path); } catch (err) { note(lib, f.path, NOT_READABLE(err)); continue; }
    }
    let seasonId = seasons.get(f.ep.season);
    if (!seasonId) {
      const sm = seasonsMeta?.find((s) => s.season === f.ep.season);
      const title = sm?.title || (f.ep.season === 0 ? 'Specials' : `Season ${f.ep.season}`);
      seasonId = (await q1(
        `insert into items (library_id, kind, parent_id, show_id, title, season_no, overview, poster) values ($1,'season',$2,$2,$3,$4,$5,$6) returning id`,
        [lib.id, show.id, title, f.ep.season, sm?.overview || null, sm?.poster || null])).id;
      seasons.set(f.ep.season, seasonId);
    }
    let id = e?.id;
    if (p) {
      const title = f.ep.title || `Episode ${f.ep.episode}`;
      id = (await q1(
        `insert into items (library_id, kind, parent_id, show_id, title, season_no, episode_no, path, size, mtime, container, streams, bitrate, runtime_s)
         values ($1,'episode',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)
         on conflict (path) do update set size=excluded.size, mtime=excluded.mtime, container=excluded.container,
           streams=excluded.streams, bitrate=excluded.bitrate, runtime_s=excluded.runtime_s, parent_id=excluded.parent_id,
           season_no=excluded.season_no, episode_no=excluded.episode_no
         returning id`,
        [lib.id, seasonId, show.id, title, f.ep.season, f.ep.episode, f.path, f.size, f.mtime, ...media(p)])).id;
      if (!e) added = true;
    }
    if (show.tmdb_id) {
      if (!f.ep.special && !tmdbSeasons.has(f.ep.season)) tmdbSeasons.set(f.ep.season, await tmdb.seasonEpisodes(show.tmdb_id, f.ep.season).catch(() => null));
      const em = tmdbSeasons.get(f.ep.season)?.find((x) => x.episode === f.ep.episode);
      if (f.ep.special) { if (!e?.matched) await q('update items set matched=true where id=$1', [id]); } // made-up numbers: TMDb's would be wrong
      else if (em) await applyMeta(id, { title: em.title, overview: em.overview, backdrop: em.still, premiered: em.premiered, score: em.score }, { matched: true });
    }
  }
  if (added) await q('update items set added_at=now() where id=$1', [show.id]);
  await q(`delete from items s where s.parent_id=$1 and s.kind='season' and not exists (select 1 from items e where e.parent_id=s.id)`, [show.id]);
}

/** Pre-roll clips: every video in the folder. Sub-folder names act as pre-roll tags ("halloween/bump.mp4" → "halloween"),
 *  worked out from the path when rules run (prerolls.js), so they are not stored as metadata tags. */
/** Clips added from the Studio live in HallFlix's data folder, not the media folder, and belong to the first pre-roll library. */
export const uploadedClips = () => path.join(cfg.dataDir, 'prerolls');
const uploaded = (p) => path.dirname(p) === uploadedClips();
const INSERT_CLIP = `insert into items (library_id, kind, title, sort_title, path, size, mtime, container, streams, bitrate, runtime_s, tags)
       values ($1,'clip',$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11)
       on conflict (path) do update set size=excluded.size, mtime=excluded.mtime, container=excluded.container,
         streams=excluded.streams, bitrate=excluded.bitrate, runtime_s=excluded.runtime_s returning id`;
/** Add one clip file straight away, without a scan. Returns its id. */
export async function addClip(lib, file) {
  const st = await fs.promises.stat(file), title = names.clipTitle(file), p = await probe(file);
  return (await q1(INSERT_CLIP, [lib.id, title, names.sortTitle(title), file, st.size, Math.floor(st.mtimeMs), ...media(p), []])).id;
}
async function scanClips(lib) {
  const inLibrary = await walk(lib.path, [], lib);
  const first = (await q1(`select min(id) as id from libraries where kind='prerolls'`)).id === lib.id;
  const files = await ownedElsewhere(lib, [...inLibrary, ...(first && path.resolve(lib.path) !== uploadedClips() ? await walk(uploadedClips()) : [])]);
  const existing = new Map((await q(`select id, path, size, mtime from items where library_id=$1 and kind='clip'`, [lib.id])).map((r) => [r.path, r]));
  const present = new Set(files.map((f) => f.path));
  // A clip moved to another folder (that's how folder tags are given) or renamed is still the same clip: it keeps its
  // tags, its credit, the rules that picked it and its history.
  const lost = [...existing.values()].filter((r) => !present.has(r.path));
  for (const f of files) {
    if (existing.has(f.path)) continue;
    const same = lost.filter((r) => +r.size === +f.size && (path.basename(r.path) === path.basename(f.path) || +r.mtime === +f.mtime));
    if (same.length !== 1) continue; // none, or can't tell which
    const title = names.clipTitle(f.path);
    const renamed = path.basename(same[0].path) !== path.basename(f.path);
    if (!(await q1(`update items set path=$1 ${renamed ? ', title=$3, sort_title=$4' : ''} where id=$2 and not exists (select 1 from items x where x.path=$1) returning id`, renamed ? [f.path, same[0].id, title, names.sortTitle(title)] : [f.path, same[0].id]))) continue;
    lost.splice(lost.indexOf(same[0]), 1);
    existing.set(f.path, { ...same[0], path: f.path });
  }
  // A library folder that can't be read right now (a NAS share that is away) doesn't lose its clips.
  const readable = inLibrary.length || !(await rootMissing(lib.path));
  const gone = lost.filter((r) => readable || uploaded(r.path)).map((r) => r.id);
  if (gone.length) await q('delete from items where id = any($1)', [gone]);
  const todo = files.filter((f) => { const e = existing.get(f.path); return !e || e.size !== f.size || e.mtime !== f.mtime; });
  Object.assign(status, { phase: 'Adding pre-roll clips', total: todo.length, done: 0 });
  await pool(todo, 4, async (f) => {
    let p;
    try { p = await probe(f.path); } catch (err) { note(lib, f.path, NOT_READABLE(err)); return; }
    const title = names.clipTitle(f.path);
    await q(INSERT_CLIP, [lib.id, title, names.sortTitle(title), f.path, f.size, f.mtime, ...media(p), []]);
  });
}
