// Linking movies and shows to TMDb: look a title up again, search for the right one by hand, leave one unlinked, and
// list the ones that aren't linked or look wrong. Whatever an admin changed is locked and stays; the rest follows TMDb.
import path from 'node:path';
import { q, q1 } from './db.js';
import { HttpError, readJson } from './http.js';
import { img } from './catalog.js';
import * as names from './names.js';
import * as tmdb from './tmdb.js';
import * as scan from './scan.js';
import * as guard from './guard.js';

const admin = { admin: true };
const LINKS = ['movie', 'show'];
const libPath = async (it) => (await q1('select path from libraries where id=$1', [it.library_id]))?.path || '';
/** What the file or folder is called: { title, year, tmdbId }. */
export const fromFile = (it, root) => (it.kind === 'movie' ? names.parseMovie(it.path, root) : names.parseTitleYear(path.basename(it.path)));

/** Does this link look wrong? A reason, or null. Pure. `file` is what the file name says. */
export function doubt(it, file) {
  if (!it.tmdb_id || it.extra?.linkOk || file.tmdbId === it.tmdb_id) return null;
  if (!it.locked?.year && file.year && it.year && Math.abs(file.year - it.year) > 1) return `The file says ${file.year}, this is from ${it.year}`;
  if (it.locked?.title) return null;
  const a = tmdb.norm(file.title), b = tmdb.norm(it.title);
  if (!a || !b || a === b || (Math.min(a.length, b.length) > 2 && (a.includes(b) || b.includes(a)))) return null;
  return `The file is called “${file.title}”`;
}

/** Take a new link's details, or refresh the ones it has. Returns the item's TMDb details, or null when nothing was found. */
export async function link(id, { tmdbId = null, byHand = false } = {}) {
  const it = await q1('select * from items where id=$1', [id]);
  if (!it || !LINKS.includes(it.kind)) throw new HttpError(400, 'Only movies and shows link to TMDb');
  const root = await libPath(it), file = fromFile(it, root);
  const meta = tmdbId ? await (it.kind === 'movie' ? tmdb.matchMovie : tmdb.matchShow)({ title: file.title, year: null, tmdbId }) : await tmdb.lookup(it.kind, it, file);
  if (!meta) return null;
  const changed = it.tmdb_id !== meta.tmdb_id;
  const { tmdb_id: num, ...rest } = meta;
  await scan.applyMeta(id, rest, { matched: true });
  // The link itself always moves, even when its number was typed by hand before.
  await q(`update items set tmdb_id=$2, extra = (coalesce(extra,'{}'::jsonb) - 'noLink' - 'linkOk'${changed ? ` - 'ratings'` : ''}) || $3::jsonb,
    edits = case when edits ? 'tmdb_id' then jsonb_set(edits, '{tmdb_id}', to_jsonb($2::int)) else edits end where id=$1`, [id, num, JSON.stringify(byHand ? { linkOk: true } : it.extra?.linkOk && !changed ? { linkOk: true } : {})]);
  if (changed) { await q('delete from ratings where item_id=$1', [id]); await dropOldPictures(it); }
  if (it.kind === 'show') await episodes(it, meta, changed);
  guard.changed();
  return meta;
}
/** The wide picture and extra backdrops of the title it used to be linked to go, unless they were chosen by hand or are files. */
async function dropOldPictures(it) {
  const own = (p) => /^(local:|\/uploads\/)/.test(String(p || '')), x = it.extra || {};
  if (x.thumb && !it.locked?.thumb && !own(x.thumb)) await q(`update items set extra = extra - 'thumb' where id=$1`, [it.id]);
  if (x.backdrops?.length && !it.locked?.backdrop) await q(`update items set extra = jsonb_set(extra, '{backdrops}', $2::jsonb) where id=$1`, [it.id, JSON.stringify(x.backdrops.filter(own))]);
}
/** A show's seasons and episodes follow its link. */
async function episodes(show, meta, changed) {
  for (const s of await q(`select id, season_no from items where parent_id=$1 and kind='season'`, [show.id])) {
    const m = meta.seasons?.find((x) => x.season === s.season_no);
    if (m) await scan.applyMeta(s.id, { title: m.title, overview: m.overview, poster: m.poster });
    else if (changed) await scan.applyMeta(s.id, { title: s.season_no === 0 ? 'Specials' : `Season ${s.season_no}`, overview: null, poster: null });
  }
  const bySeason = new Map();
  for (const e of await q(`select id, path, season_no, episode_no from items where show_id=$1 and kind='episode' order by season_no, episode_no`, [show.id])) {
    const own = e.path && names.parseEpisode(e.path);
    if (!own || own.special) continue; // numbered by HallFlix, not by the show: TMDb's episode would be another one
    if (!bySeason.has(e.season_no)) bySeason.set(e.season_no, await tmdb.seasonEpisodes(meta.tmdb_id, e.season_no));
    const m = bySeason.get(e.season_no)?.find((x) => x.episode === e.episode_no);
    if (m) await scan.applyMeta(e.id, { title: m.title, overview: m.overview, backdrop: m.still, premiered: m.premiered, score: m.score }, { matched: true });
    else if (changed) await scan.applyMeta(e.id, { title: own.title || `Episode ${e.episode_no}`, overview: null, backdrop: null, premiered: null, score: null });
  }
}

/** Not on TMDb (a home video, say): back to what the file says, and scans leave it alone. Edits stay. */
async function unlink(id) {
  const it = await q1('select * from items where id=$1', [id]);
  if (!it || !LINKS.includes(it.kind)) throw new HttpError(400, 'Only movies and shows link to TMDb');
  if (it.tmdb_id) {
    const file = fromFile(it, await libPath(it));
    const blank = { overview: null, tagline: null, premiered: null, genres: [], studios: [], rating: null, score: null, people: [], poster: null, backdrop: null, logo: null, trailer: null };
    await scan.applyMeta(id, { title: file.title, year: file.year, ...blank });
    if (it.kind === 'show') await episodes(it, { tmdb_id: 0, seasons: [] }, true).catch(() => {});
  }
  await q(`update items set tmdb_id=null, matched=true, locked = locked - 'tmdb_id', edits = edits - 'tmdb_id', extra = (coalesce(extra,'{}'::jsonb) - 'linkOk') || '{"noLink":true}'::jsonb where id=$1`, [id]);
  await q('delete from ratings where item_id=$1', [id]);
  await dropOldPictures(it);
  guard.changed();
}

// ---------- many at once, in the background ----------
const job = { running: false, total: 0, done: 0, linked: 0, missed: 0, error: null, finishedAt: null };
const waiting = [];
export function linkAll(ids) {
  for (const id of ids) if (!waiting.includes(id)) waiting.push(id);
  if (job.running) { job.total = job.done + waiting.length; return; }
  if (!waiting.length) return;
  Object.assign(job, { running: true, total: waiting.length, done: 0, linked: 0, missed: 0, error: null });
  (async () => {
    while (waiting.length) {
      try { if (await link(waiting.shift())) job.linked++; else job.missed++; }
      catch (e) { job.missed++; job.error = String(e.message || e); if (/API key/.test(job.error)) waiting.length = 0; }
      job.done++;
    }
    Object.assign(job, { running: false, finishedAt: new Date().toISOString() });
  })();
}
export const idle = () => new Promise((r) => { const t = setInterval(() => { if (!job.running) { clearInterval(t); r(); } }, 40); });

const PICS = ['poster', 'backdrop', 'logo'];
export function routes(r) {
  // The two lists: not linked, and linked to something that doesn't look like the file.
  r.get('/api/studio/match', async () => {
    const roots = new Map((await q('select id, name, path from libraries')).map((l) => [l.id, l]));
    const rows = await q(`select id, kind, title, year, path, library_id, tmdb_id, poster, locked, extra from items where kind in ('movie','show') order by sort_title, id`);
    const out = { key: !!(await tmdb.tmdbKey()), job, total: rows.length, unlinked: [], doubtful: [], alone: [] };
    for (const x of rows) {
      const file = fromFile(x, roots.get(x.library_id)?.path || '');
      const row = { id: x.id, kind: x.kind, title: x.title, year: x.year, library: roots.get(x.library_id)?.name, poster: img(x.poster, 'w185'), file: path.basename(x.path) };
      if (x.extra?.noLink) out.alone.push(row);
      else if (!x.tmdb_id) out.unlinked.push(row);
      else { const why = doubt(x, file); if (why) out.doubtful.push({ ...row, why }); }
    }
    return out;
  }, admin);
  r.get('/api/studio/match/job', async () => job, admin);
  // Look titles up again: the ones given, all that aren't linked, or every movie and show.
  r.post('/api/studio/match/run', async ({ req }) => {
    const b = await readJson(req);
    if (!(await tmdb.tmdbKey())) throw new HttpError(400, 'Add a TMDb key in Settings first');
    const ids = b.ids?.length ? b.ids.map(Number)
      : (await q(`select id from items where kind in ('movie','show') and coalesce(extra->>'noLink','') = '' ${b.all ? '' : 'and tmdb_id is null'} order by sort_title`)).map((x) => x.id);
    linkAll(ids);
    return { ok: true, titles: ids.length };
  }, admin);

  r.get('/api/studio/match/:id', async ({ params, query }) => {
    const it = await q1('select * from items where id=$1', [params.id]);
    if (!it || !LINKS.includes(it.kind)) throw new HttpError(404, 'Only movies and shows link to TMDb');
    if (!(await tmdb.tmdbKey())) throw new HttpError(400, 'Add a TMDb key in Studio → Settings first');
    const file = fromFile(it, await libPath(it));
    const title = query.q?.trim() || (it.locked?.title ? it.title : file.title), year = query.q === undefined ? (it.locked?.year ? it.year : file.year) : +query.year || null;
    const results = await tmdb.search(it.kind, title, year);
    return { id: it.id, kind: it.kind, title: it.title, year: it.year, tmdb_id: it.tmdb_id, noLink: !!it.extra?.noLink, file: path.basename(it.path), q: title, qyear: year, why: doubt(it, file),
      kept: Object.keys(it.locked || {}).filter((k) => k !== 'tmdb_id'), results: results.map((x) => ({ ...x, poster: img(x.poster, 'w185'), current: x.tmdb_id === it.tmdb_id })) };
  }, admin);
  r.post('/api/studio/match/:id', async ({ req, params }) => {
    const b = await readJson(req);
    if (b.none) { await unlink(params.id); return { ok: true, linked: false }; }
    if (b.fine) { await q(`update items set extra = coalesce(extra,'{}'::jsonb) || '{"linkOk":true}'::jsonb where id=$1 and kind in ('movie','show')`, [params.id]); return { ok: true }; }
    if (!(+b.tmdb_id > 0)) throw new HttpError(400, 'Choose what it should link to');
    const meta = await link(params.id, { tmdbId: +b.tmdb_id, byHand: true });
    if (!meta) throw new HttpError(404, 'TMDb has nothing with that number');
    const it = await q1('select title, year, locked from items where id=$1', [params.id]);
    return { ok: true, linked: true, to: `${meta.title}${meta.year ? ` (${meta.year})` : ''}`, title: it.title, kept: Object.keys(it.locked || {}).filter((k) => k !== 'tmdb_id') };
  }, admin);
  // Keep a picture as it is, or let it follow TMDb again (from the next update on).
  r.post('/api/studio/match/:id/pictures', async ({ req, params }) => {
    const b = await readJson(req), it = await q1('select * from items where id=$1', [params.id]);
    if (!it) throw new HttpError(404, 'Not found');
    const locked = { ...(it.locked || {}) }, edits = { ...(it.edits || {}) };
    for (const [key, on] of Object.entries(b)) {
      if (!PICS.includes(key)) continue;
      if (on) { locked[key] = true; edits[key] = it[key]; } else { delete locked[key]; delete edits[key]; }
    }
    await q('update items set locked=$2::jsonb, edits=$3::jsonb where id=$1', [it.id, JSON.stringify(locked), JSON.stringify(edits)]);
    return { ok: true, locked: Object.keys(locked) };
  }, admin);
}
