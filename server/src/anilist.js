// AniList lookups for anime metadata. Public data needs no key. Everything goes through one throttle and one cache, so a
// burst of admin searches can't use up AniList's limit (about 30–90 requests a minute, depending on its load).
import { cfg } from './config.js';
import { HttpError, readJson } from './http.js';
import { q, q1 } from './db.js';
import * as meta from './meta.js';
import { norm } from './tmdb.js';

const WINDOW_MS = 60e3, MAX_PER_WINDOW = 25; // kept under AniList's lowest published limit
const times = []; // timestamps of recent requests
const cache = new Map(); // key -> { at, ttl, value }
const SEARCH_TTL = 7 * 864e5, ITEM_TTL = 30 * 864e5, CACHE_MAX = 500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function throttle() {
  for (;;) {
    const now = Date.now();
    while (times.length && now - times[0] > WINDOW_MS) times.shift();
    if (times.length < MAX_PER_WINDOW) { times.push(now); return; }
    await sleep(times[0] + WINDOW_MS - now + 50);
  }
}

function remember(key, value, ttl) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), ttl, value });
  return value;
}

async function gql(query, variables, ttl = ITEM_TTL) {
  const key = JSON.stringify([query, variables]);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value;
  for (let attempt = 0; attempt < 3; attempt++) {
    await throttle();
    let res;
    try {
      res = await fetch(cfg.anilistBase, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(15e3),
      });
    } catch (e) {
      if (attempt === 2) throw new HttpError(502, `AniList is unreachable (${e.message})`);
      await sleep(1000 * (attempt + 1)); continue;
    }
    if (res.status === 429) { await sleep((+res.headers.get('retry-after') || 60) * 1000); continue; }
    const body = await res.json().catch(() => null);
    if (res.status === 404) return remember(key, null, ITEM_TTL);
    if (!res.ok || body?.errors?.length) {
      if (attempt === 2 || res.status < 500) throw new HttpError(502, `AniList error ${res.status}: ${body?.errors?.[0]?.message || 'no details'}`);
      await sleep(1000 * (attempt + 1)); continue;
    }
    return remember(key, body.data, ttl);
  }
  throw new HttpError(502, 'AniList is rate-limiting us; try again in a minute');
}

/** AniList text is plain-ish: <br> becomes a line break, other tags go, entities are decoded. */
export function plainText(s) {
  return String(s || '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .trim();
}

const FIELDS = `id title { romaji english native } description(asHtml: false) episodes seasonYear averageScore genres format coverImage { large }`;

function shape(m) {
  return {
    anilist_id: m.id,
    title: m.title?.english || m.title?.romaji || m.title?.native || '',
    original: m.title?.romaji || m.title?.native || null,
    year: m.seasonYear ?? null,
    overview: plainText(m.description),
    episodes: m.episodes ?? null,
    score: m.averageScore != null ? Math.round(m.averageScore) / 10 : null,
    genres: m.genres || [],
    format: m.format || null,
    poster: m.coverImage?.large || null,
  };
}

/** Anime matching `text`, newest-relevance first. Adult titles are left out. */
export async function search(text, year = null) {
  const s = String(text || '').trim();
  if (!s) return [];
  const data = await gql(`query ($search: String, $year: Int) {
      Page(perPage: 10) { media(search: $search, type: ANIME, seasonYear: $year, isAdult: false, sort: SEARCH_MATCH) { ${FIELDS} } } }`,
  { search: s, year: year ? +year : null }, SEARCH_TTL);
  return (data?.Page?.media || []).map(shape);
}

/** One anime by its AniList id, or null when there isn't one. */
export async function byId(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'That is not an AniList id');
  const data = await gql(`query ($id: Int) { Media(id: $id, type: ANIME, isAdult: false) { ${FIELDS} } }`, { id: n });
  return data?.Media ? shape(data.Media) : null;
}

/** Studio routes (admin only). Search is free text; fill copies what is known about an anime onto one of your titles. */
const admin = { admin: true };
export function routes(r) {
  r.get('/api/studio/anilist/search', async ({ query }) => {
    return { results: await search(query?.q || '', query?.year || null) };
  }, admin);
  // Only the empty fields of the title are filled (overview, year, score, genres). Anything already there or locked stays.
  r.post('/api/studio/anilist/fill', async ({ req }) => {
    const b = await readJson(req);
    const it = await q(`select id, kind, title, tmdb_id from items where id = $1`, [Number(b.itemId)]).then((x) => x[0]);
    if (!it) throw new HttpError(404, 'No such title');
    if (!['movie', 'show'].includes(it.kind)) throw new HttpError(400, 'AniList fills movies and TV shows only');
    const a = await byId(b.anilistId);
    if (!a) throw new HttpError(404, 'AniList has no anime with that id');
    const entry = await linkTitle(it, a);
    return { ok: true, anilist_id: a.anilist_id, title: a.title, changed: !!entry }; // only empty fields were filled; the history entry says which
  }, admin);
}

/** Link a movie or show to an AniList entry: fill its empty details and keep it apart from its siblings. */
export async function linkTitle(it, a) {
  // One AniList entry is one title: a second folder can't claim the same season, which is what made duplicates.
  const taken = await q(`select id, title from items where anilist_id = $1 and id <> $2 limit 1`, [a.anilist_id, it.id]).then((x) => x[0]);
  if (taken) throw new HttpError(409, `AniList’s “${a.title}” is already linked to “${taken.title}”`);
  const values = { overview: a.overview, year: a.year, score: a.score, genres: a.genres };
  const entry = await meta.fillEmpty(it.id, values, `Filled from AniList: ${a.title}`);
  // Linked on its own: the TMDb match is dropped and the scanner leaves the title alone, so siblings stay separate.
  await q(`update items set anilist_id = $2, matched = true, tmdb_id = null,
    extra = coalesce(extra, '{}'::jsonb) || '{"noLink": true}'::jsonb where id = $1`, [it.id, a.anilist_id]);
  if (it.tmdb_id) await q('delete from ratings where item_id = $1', [it.id]);
  return entry;
}

/** The single AniList entry whose title (and year, when both sides have one) matches; null when none or several match. */
export async function autoMatch(title, year) {
  const want = norm(title);
  if (!want) return null;
  const hits = (await search(title)).filter((a) => [a.title, a.original].some((t) => norm(t) === want) && (!year || !a.year || +a.year === +year));
  return hits.length === 1 ? hits[0] : null;
}

/** Scanner hook: for a library set to AniList, link a new title when it matches. True when AniList now supplies it. */
export async function autoLink(lib, id, parsed) {
  if (!lib || !lib.metadata_source || lib.metadata_source === 'tmdb') return false;
  const it = await q1('select id, kind, title, tmdb_id, anilist_id from items where id = $1', [id]);
  if (!it) return false;
  if (it.anilist_id) return true;
  const a = await autoMatch(parsed.title, parsed.year);
  if (!a) return false;
  if (await q1('select 1 as x from items where anilist_id = $1 and id <> $2 limit 1', [a.anilist_id, id])) return false;
  await linkTitle(it, a);
  return true;
}
