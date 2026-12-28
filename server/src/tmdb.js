// TMDb lookups. Accepts either the short "API Key" or the long "API Read Access Token".
import { cfg } from './config.js';
import { getSetting } from './db.js';

export async function tmdbKey() { return (await getSetting('tmdbKey', '')) || ''; }

export async function call(pathname, params = {}) {
  const key = await tmdbKey();
  if (!key) return null;
  const url = new URL(cfg.tmdbBase + pathname);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') url.searchParams.set(k, v);
  const headers = { Accept: 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; else url.searchParams.set('api_key', key);
  for (let attempt = 0; attempt < 4; attempt++) {
    let res;
    try { res = await fetch(url, { headers, signal: AbortSignal.timeout(15e3) }); }
    catch (e) { if (attempt === 3) throw new Error(`TMDb unreachable: ${e.message}`); await sleep(1000 * (attempt + 1)); continue; }
    if (res.status === 429) { await sleep((+res.headers.get('retry-after') || 2) * 1000); continue; }
    if (res.status === 404) return null;
    if (res.status === 401) throw new Error('TMDb rejected the API key');
    if (!res.ok) { if (attempt === 3) throw new Error(`TMDb error ${res.status}`); await sleep(1000); continue; }
    return res.json();
  }
  return null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function testKey() { return !!(await call('/configuration')); }

const ref = (p) => (p ? `tmdb:${p}` : null);
/** Letters and numbers only, so "Amélie & Co." and "Amelie and Co" compare as the same. */
export const norm = (s) => String(s || '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, '');
/** Other ways to write a name TMDb found nothing for: without what follows a dash or colon, or an edition. */
export function variants(title) {
  const out = [];
  const t = String(title || '');
  const add = (x) => { const v = x.replace(/\s+/g, ' ').trim(); if (norm(v).length > 1 && norm(v) !== norm(t) && !out.some((o) => norm(o) === norm(v))) out.push(v); };
  add(t.replace(/\b(?:the )?(?:complete|full|entire) (?:series|collection|show)\b|\b(?:extended|unrated|uncut|theatrical|remastered|special|collector'?s|anniversary|ultimate|final|director'?s) (?:cut|edition|version)\b|\b(?:remastered|unrated|uncut|extended)\b/gi, ' '));
  add(t.replace(/(?:\s+[-–]|\s*:)\s+.*$/, ''));
  add(t.replace(/^(?:the|a|an)\s+/i, ''));
  return out.slice(0, 3);
}

function best(results, title, year, titleKeys, dateKey, sure = false) {
  if (!results?.length) return null;
  const want = norm(title);
  let top = null, topScore = -1;
  results.slice(0, 10).forEach((r, i) => {
    // `sure`: only a result with this very name, from about that year.
    if (sure) { const ry = +String(r[dateKey] || '').slice(0, 4); if (!titleKeys.some((k) => norm(r[k]) === want) || (year && ry && Math.abs(ry - year) > 1)) return; }
    let score = 10 - i;
    if (titleKeys.some((k) => norm(r[k]) === want)) score += 20;
    const y = +String(r[dateKey] || '').slice(0, 4);
    if (year && y) score += y === year ? 15 : Math.abs(y - year) === 1 ? 6 : -8;
    if (score > topScore) { top = r; topScore = score; }
  });
  return top;
}

function pickLogo(images) {
  const logos = images?.logos || [];
  const en = logos.filter((l) => l.iso_639_1 === 'en');
  const pool = en.length ? en : logos.filter((l) => !l.iso_639_1);
  const png = pool.filter((l) => /\.png$/.test(l.file_path));
  return ref((png[0] || pool[0])?.file_path);
}
function pickTrailer(videos) {
  const list = (videos?.results || []).filter((v) => v.site === 'YouTube' && v.type === 'Trailer');
  return (list.find((v) => v.official) || list[0])?.key || null;
}
const people = (credits) => (credits?.cast || []).slice(0, 14).map((c) => ({ name: c.name, role: c.character || '', photo: ref(c.profile_path) }));

export async function matchMovie({ title, year, tmdbId, sure = false }) {
  let id = tmdbId;
  if (!id) {
    let s = await call('/search/movie', { query: title, year, include_adult: 'false' });
    if (year && !s?.results?.length) s = await call('/search/movie', { query: title, include_adult: 'false' });
    id = best(s?.results, title, year, ['title', 'original_title'], 'release_date', sure)?.id;
    if (!id && !sure) for (const v of variants(title)) {
      const t = await call('/search/movie', { query: v, year: year, include_adult: 'false' });
      id = best(t?.results, v, year, ['title', 'original_title'], 'release_date', true)?.id;
      if (id) break;
    }
  }
  if (!id) return null;
  const d = await call(`/movie/${id}`, { append_to_response: 'credits,release_dates,images,videos', include_image_language: 'en,null' });
  if (!d) return null;
  const us = (d.release_dates?.results || []).find((r) => r.iso_3166_1 === 'US');
  return {
    tmdb_id: d.id, title: d.title, year: +String(d.release_date || '').slice(0, 4) || year || null,
    overview: d.overview || null, tagline: d.tagline || null, premiered: d.release_date || null,
    genres: (d.genres || []).map((g) => g.name), studios: (d.production_companies || []).slice(0, 3).map((c) => c.name),
    rating: us?.release_dates?.map((x) => x.certification).find(Boolean) || null, score: d.vote_average || null,
    people: people(d.credits), poster: ref(d.poster_path), backdrop: ref(d.backdrop_path),
    logo: pickLogo(d.images), trailer: pickTrailer(d.videos),
  };
}

export async function matchShow({ title, year, tmdbId, sure = false }) {
  let id = tmdbId;
  if (!id) {
    let s = await call('/search/tv', { query: title, first_air_date_year: year, include_adult: 'false' });
    if (year && !s?.results?.length) s = await call('/search/tv', { query: title, include_adult: 'false' });
    id = best(s?.results, title, year, ['name', 'original_name'], 'first_air_date', sure)?.id;
    if (!id && !sure) for (const v of variants(title)) {
      const t = await call('/search/tv', { query: v, first_air_date_year: year, include_adult: 'false' });
      id = best(t?.results, v, year, ['name', 'original_name'], 'first_air_date', true)?.id;
      if (id) break;
    }
  }
  if (!id) return null;
  const d = await call(`/tv/${id}`, { append_to_response: 'content_ratings,credits,images,videos', include_image_language: 'en,null' });
  if (!d) return null;
  const us = (d.content_ratings?.results || []).find((r) => r.iso_3166_1 === 'US');
  return {
    tmdb_id: d.id, title: d.name, year: +String(d.first_air_date || '').slice(0, 4) || year || null,
    overview: d.overview || null, tagline: d.tagline || null, premiered: d.first_air_date || null,
    genres: (d.genres || []).map((g) => g.name), studios: (d.networks || []).slice(0, 3).map((c) => c.name),
    rating: us?.rating || null, score: d.vote_average || null,
    people: people(d.credits), poster: ref(d.poster_path), backdrop: ref(d.backdrop_path),
    logo: pickLogo(d.images), trailer: pickTrailer(d.videos),
    seasons: (d.seasons || []).map((s) => ({ season: s.season_number, title: s.name, overview: s.overview || null, poster: ref(s.poster_path) })),
  };
}

export async function seasonEpisodes(showTmdbId, season) {
  const d = await call(`/tv/${showTmdbId}/season/${season}`);
  if (!d) return null;
  return (d.episodes || []).map((e) => ({
    episode: e.episode_number, title: e.name, overview: e.overview || null,
    still: ref(e.still_path), premiered: e.air_date || null, score: e.vote_average || null,
  }));
}

/** Find a title's details: by its number when it has one, else by a name or year an admin typed, else by its file name. */
export async function lookup(kind, row, file) {
  const match = kind === 'movie' ? matchMovie : matchShow;
  if (row?.tmdb_id) { const m = await match({ ...file, tmdbId: row.tmdb_id }); if (m || row.locked?.tmdb_id) return m; } // a number an admin typed is never swapped for a guess
  const title = row?.locked?.title ? row.title : file.title, year = row?.locked?.year ? row.year : file.year;
  if (!file.tmdbId && (title !== file.title || year !== file.year)) { const m = await match({ title, year, sure: true }); if (m) return m; }
  return match(file);
}

/** Search by hand: words and a year, a TMDb number or link, or an IMDb number or link. */
export async function search(kind, text, year) {
  const type = kind === 'movie' ? 'movie' : 'tv', s = String(text || '').trim();
  const row = (d) => ({ tmdb_id: d.id, title: d.title || d.name, original: (d.original_title || d.original_name) !== (d.title || d.name) ? d.original_title || d.original_name : undefined,
    year: +String(d.release_date || d.first_air_date || '').slice(0, 4) || null, overview: d.overview || '', poster: ref(d.poster_path) });
  const imdb = /\btt\d{6,}\b/.exec(s)?.[0];
  if (imdb) return ((await call(`/find/${imdb}`, { external_source: 'imdb_id' }))?.[`${type}_results`] || []).map(row);
  const num = new RegExp(`themoviedb\\.org/${type}/(\\d+)`).exec(s)?.[1];
  if (num) { const d = await call(`/${type}/${num}`); return d ? [row(d)] : []; }
  if (!s) return [];
  const ask = (query, y) => call(`/search/${type}`, { query, [type === 'movie' ? 'year' : 'first_air_date_year']: y, include_adult: 'false' }).then((r) => r?.results || []);
  let found = await ask(s, year);
  if (year) { const more = await ask(s); found = [...found, ...more.filter((m) => !found.some((f) => f.id === m.id))]; }
  if (!found.length) for (const v of variants(s)) { found = await ask(v); if (found.length) break; }
  if (/^\d{2,8}$/.test(s)) { const d = await call(`/${type}/${s}`); if (d) found = [...found.filter((f) => f.id !== d.id), d]; } // "1917" is a name first, a number second
  return found.slice(0, 20).map(row);
}
