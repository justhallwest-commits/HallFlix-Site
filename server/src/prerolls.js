// Pre-rolls: which clips play before a title, and the Studio tools around them (clips, schedules, test, health, activity, backup).
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cfg } from './config.js';
import { q, q1, getSetting, setSetting } from './db.js';
import { HttpError, readJson, sendFile } from './http.js';
import { inRange, currentLook } from './look.js';
import * as loudness from './loudness.js';
import { img } from './catalog.js';
import { setField } from './meta.js';
import * as people from './prerollpeople.js';
import * as upload from './prerollupload.js';

const exec = promisify(execFile);
const admin = { admin: true };
export const DEFAULTS = { enabled: true, max: 2, onResume: false, order: 'shuffle', everyMinutes: 0, skipProfiles: [], maxSeconds: 0, tz: '', evenVolume: false, volumeOffset: 0,
  tagMatch: true, tagMatchOnly: true, tagMatchCount: 1, creditPlace: 'br', creditSeconds: 0, creditSize: 'm',
  profileAges: {}, unratedClips: 'show', ageTitle: false };
/** Who made a clip, shown in a corner while it plays: up to two short lines, or '' for none. */
export const cleanCredit = (t) => String(t ?? '').split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 2).join('\n').slice(0, 160);
/** A clip's credit as the players get it: { text, place, seconds (0 = the whole clip), size }. */
export const creditFor = (clip, s) => (clip.extra?.credit ? { text: clip.extra.credit, place: s.creditPlace || 'br', seconds: +s.creditSeconds || 0, size: s.creditSize || 'm' } : undefined);
/** The built-in "shared tags" rule: before a title, play a clip that shares one of its tags. It runs first, and by default
 *  replaces the other rules whenever a clip matches. Not stored with the rules; switched on and off in General. */
export const SHARED = 'tags';
export function sharedRule(s) {
  return { id: SHARED, name: 'Shared tags', enabled: true, position: -1e9, count: Math.max(1, Math.min(6, +s.tagMatchCount || 1)), builtIn: true,
    clips: { mode: 'match', on: ['tags'] }, match: { stop: s.tagMatchOnly !== false } };
}
export async function allRules(s) {
  const rows = await q('select * from preroll_rules order by position, id');
  return s.tagMatch === false ? rows : [sharedRule(s), ...rows];
}
export async function settings() { return { ...DEFAULTS, ...((await getSetting('prerolls', {})) || {}) }; }

const lower = (list) => (list || []).map((x) => String(x).toLowerCase());
const plural2 = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------- Pre-roll tags: only the pre-roll tool uses them (not the metadata tags) ----------
/** Clips with their pre-roll tags: the sub-folders they sit in ("halloween/bump.mp4" → "halloween") plus tags typed in the Studio. */
const CLIPS = `select i.*, l.path as lib_path, coalesce((select array_agg(t.tag order by t.tag) from preroll_tags t where t.clip_id = i.id), '{}') as own_tags
  from items i left join libraries l on l.id = i.library_id where i.kind = 'clip'`;
export function folderTags(clip) {
  if (!clip.lib_path || !clip.path) return [];
  const rel = path.relative(clip.lib_path, path.dirname(clip.path));
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(path.sep).filter(Boolean).map((t) => t.toLowerCase()) : [];
}
/** A clip's tags come from three places: its sub-folders, tags typed on the Pre-rolls → Clips tab, and tags given to it in
 *  Metadata (the same tool used for movies and shows), so a clip and a movie tagged alike in Metadata match. */
function withTags(c) {
  const folder = folderTags(c), own = c.own_tags || [], meta = [...new Set((c.tags || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean))];
  return { ...c, folderTags: folder, ownTags: own, metaTags: meta, tags: [...new Set([...folder, ...own, ...meta])], lib_path: undefined, own_tags: undefined };
}
export async function loadClips(where = '', args = []) { return (await q(`${CLIPS} ${where}`, args)).map(withTags); }
export const cleanTag = (t) => String(t ?? '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 40);
/** The wall-clock date and time in the chosen time zone (or the server's). */
export function wallClock(date = new Date(), tz = '') {
  if (!tz) return date;
  try { return new Date(date.toLocaleString('en-US', { timeZone: tz })); } catch { return date; }
}
const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
/** Days (0 = Sunday) and a time window; a window that crosses midnight counts its early hours as the evening before. */
export function inSchedule(m, d) {
  const days = (m.days || []).map(Number);
  let day = d.getDay();
  if (m.timeFrom && m.timeTo) {
    const t = hm(d), overnight = m.timeFrom > m.timeTo;
    const inside = overnight ? t >= m.timeFrom || t < m.timeTo : t >= m.timeFrom && t < m.timeTo;
    if (!inside) return false;
    if (overnight && t < m.timeTo) day = (day + 6) % 7;
  }
  return !days.length || days.includes(day);
}

/** Why a rule doesn't fit a title, by the title alone (type, library, genre, studio, rating, words). Null means it fits. */
function titleMismatch(rule, target) {
  const m = rule.match || {};
  if (m.kinds?.length && !m.kinds.includes(target.kind)) return `only before ${m.kinds.map((k) => (k === 'movie' ? 'movies' : 'episodes')).join(' and ')}`;
  if (m.libraries?.length && !m.libraries.map(Number).includes(target.library_id)) return 'a different library';
  if (m.genres?.length && !lower(m.genres).some((g) => lower(target.genres).includes(g))) return `needs genre ${m.genres.join(' or ')}`;
  if (m.studios?.length && !lower(m.studios).some((g) => lower(target.studios).includes(g))) return `needs studio ${m.studios.join(' or ')}`;
  if (m.ratings?.length && !lower(m.ratings).includes(String(target.rating || '').toLowerCase())) return `needs rating ${m.ratings.join(' or ')}`;
  if (m.title?.trim() && !String(target.title || '').toLowerCase().includes(m.title.trim().toLowerCase()) && !String(target.show_title || '').toLowerCase().includes(m.title.trim().toLowerCase())) return `title must contain “${m.title}”`;
  return null;
}
/** Why a rule does or doesn't apply to a title right now. Null means it applies. */
function mismatch(rule, target, date) {
  const m = rule.match || {};
  const why = titleMismatch(rule, target);
  if (why) return why;
  if (m.profiles?.length && !m.profiles.map(Number).includes(target.profileId)) return 'for other people';
  if (m.from && m.to && !inRange(m.from, m.to, date)) return 'outside its dates';
  if (!inSchedule(m, date)) return 'outside its days or hours';
  return null;
}

/**
 * Choose pre-roll clips for a title. Pure, so the rules can be tested without a database.
 * `deck` (optional) holds each rule's shuffle round: every clip plays once before any repeats.
 * Returns copies of the clips with `_rule` set to the rule that chose them.
 */
export function pickPrerolls(rules, clips, target, opts = {}, date = new Date(), rnd = Math.random, deck = null, log = null) {
  if (opts.enabled === false) return [];
  const max = opts.max ?? 2;
  const out = [];
  const usable = clips.filter((c) => !c.extra?.off && !(opts.maxSeconds > 0 && (c.runtime_s || 0) > opts.maxSeconds));
  const sorted = [...rules].sort((x, y) => x.position - y.position || String(x.id).localeCompare(String(y.id), undefined, { numeric: true }));
  for (const rule of sorted) {
    if (out.length >= max) { log?.push({ rule: rule.name, note: 'skipped: the clip limit was already reached' }); continue; }
    if (!rule.enabled) { log?.push({ rule: rule.name, note: 'off' }); continue; }
    const why = mismatch(rule, target, date);
    if (why) { log?.push({ rule: rule.name, note: `doesn't apply: ${why}` }); continue; }
    const sel = rule.clips || { mode: 'all' };
    let pool = poolFor(sel, target, usable).filter((cl) => !out.some((o) => o.id === cl.id));
    if (!pool.length) { log?.push({ rule: rule.name, note: sel.mode === 'match' ? `no clip has a tag matching this title’s ${(sel.on?.length ? sel.on : ['genres']).map((x) => ({ genres: 'genre', studios: 'studio', ratings: 'rating', tags: 'tags' })[x]).join(' or ')}` : 'no usable clips for it' }); continue; }
    const before = out.length;
    for (let n = 0; n < (rule.count || 1) && pool.length && out.length < max; n++) {
      // Shared tags: the clip whose shared tag is on the fewest titles wins ("hfarcane" over a bump tag on every show).
      const { tier, tag } = rule.builtIn && target.tagCounts ? mostSpecific(pool, target) : { tier: pool, tag: null };
      if (tag && n === 0) log?.push({ rule: rule.name, note: `the most specific shared tag wins: ${specificNote(pool, target)}` });
      const pick = draw(tier, `${tag ? `rule:${rule.id}:${tag}` : `rule:${rule.id}`}${opts.deckFor ? `@${opts.deckFor}` : ''}`, opts.order, rnd, deck);
      out.push({ ...pick, _rule: rule.name, _shares: sel.mode === 'match' ? matchedTags(sel, target, pick) : undefined });
      pool = pool.filter((x) => x.id !== pick.id);
    }
    log?.push({ rule: rule.name, note: `plays ${out.slice(before).map((c) => `${c.title}${c._shares?.length ? ` (shares ${c._shares.map((t) => `“${t}”`).join(', ')})` : ''}`).join(', ')}` });
    if ((rule.stop || rule.match?.stop) && out.length > before) { for (const r of sorted.slice(sorted.indexOf(rule) + 1)) log?.push({ rule: r.name, note: `skipped: “${rule.name}” replaces the rules below it` }); break; }
  }
  return out;
}
/** The clips sharing the title's most specific tag (the one on the fewest titles). */
function mostSpecific(pool, target) {
  const spec = (c) => Math.min(...lower(c.tags).filter((t) => lower(target.tags).includes(t)).map((t) => target.tagCounts[t] ?? 1e9));
  const best = Math.min(...pool.map(spec));
  const tier = pool.filter((c) => spec(c) === best);
  const tag = lower(tier[0].tags).find((t) => lower(target.tags).includes(t) && (target.tagCounts[t] ?? 1e9) === best) || null;
  return { tier, tag };
}
function specificNote(pool, target) {
  const tags = [...new Set(pool.flatMap((c) => lower(c.tags)).filter((t) => lower(target.tags).includes(t)))].sort((a, b) => (target.tagCounts[a] ?? 1e9) - (target.tagCounts[b] ?? 1e9));
  return tags.map((t) => `“${t}” is on ${target.tagCounts[t] ?? '?'} title${target.tagCounts[t] === 1 ? '' : 's'}`).join(', ');
}
/** The title's words a clip matched on, for "plays X (shares “birthday”)". */
function matchedTags(sel, target, clip) {
  const on = sel.on?.length ? sel.on : ['genres'];
  const theirs = new Set([...(on.includes('genres') ? lower(target.genres) : []), ...(on.includes('studios') ? lower(target.studios) : []), ...(on.includes('ratings') && target.rating ? [String(target.rating).toLowerCase()] : []), ...(on.includes('tags') ? lower(target.tags) : [])]);
  return lower(clip.tags).filter((t) => theirs.has(t));
}
/** The clips a rule's choice ("tagged halloween", "tagged with the title's genre"…) allows before a title. */
function poolFor(sel, target, usable) {
  const want = new Set(sel.mode === 'match' ? [...((sel.on || ['genres']).includes('genres') ? lower(target.genres) : []), ...((sel.on || []).includes('studios') ? lower(target.studios) : []), ...((sel.on || []).includes('ratings') && target.rating ? [String(target.rating).toLowerCase()] : []), ...((sel.on || []).includes('tags') ? lower(target.tags) : [])] : []);
  return usable.filter((cl) => (
    sel.mode === 'pick' ? (sel.ids || []).map(Number).includes(cl.id)
      : sel.mode === 'tag' ? lower(cl.tags).includes(String(sel.tag || '').toLowerCase())
        : sel.mode === 'match' ? lower(cl.tags).some((t) => want.has(t))
          : !(sel.untaggedOnly && cl.tags?.length)));
}

/**
 * Who each rule and each tag group can reach: every movie and show is checked against every rule by what the title is
 * (dates and hours aside, since those change through the year). A title is "matched" when a rule chooses clips for it
 * (by tag, by its genre, picked clips, or a rule aimed at its genre, studio, rating or name), "general" when only catch-all rules
 * (all clips, everyday clips) would play, and "none" when nothing would. Pure, so it can be tested without a database.
 */
export function reachOf(rules, clips, titles) {
  const usable = clips.filter((c) => !c.extra?.off && !c.off);
  const on = [...rules].filter((r) => r.enabled).sort((x, y) => x.position - y.position || String(x.id).localeCompare(String(y.id), undefined, { numeric: true }));
  const groups = new Map(), ruleHits = new Map(on.map((r) => [r.id, []])), cls = { matched: [], general: [], none: [] }, clipHits = new Map();
  // Only conditions about what a title is make a catch-all rule "chosen for it"; "before movies" alone is still general.
  const aimed = (m = {}) => ['genres', 'studios', 'ratings'].some((k) => m[k]?.length) || !!m.title?.trim();
  for (const t of titles) {
    const target = { kind: t.kind === 'show' ? 'episode' : t.kind, library_id: t.library_id, title: t.title, show_title: t.title, genres: t.genres || [], studios: t.studios || [], rating: t.rating, tags: t.tags || [] };
    let matched = false, any = false;
    for (const r of on) {
      if (titleMismatch(r, target)) continue;
      const sel = r.clips || { mode: 'all' }, pool = poolFor(sel, target, usable);
      if (!pool.length) continue;
      any = true; ruleHits.get(r.id).push(t.id);
      if (sel.mode !== 'all' || aimed(r.match)) {
        matched = true;
        for (const c of pool) { const set = clipHits.get(c.id) || new Set(); set.add(t.id); clipHits.set(c.id, set); }
      }
      if (sel.mode === 'tag' || sel.mode === 'match') {
        for (const tag of new Set(pool.flatMap((c) => lower(c.tags)).filter((x) => sel.mode === 'match' || x === String(sel.tag).toLowerCase()))) {
          const g = groups.get(tag) || { tag, titles: new Set(), rules: new Set(), when: new Set() };
          g.titles.add(t.id); g.rules.add(r.name);
          if (r.match?.from && r.match?.to) g.when.add(`${r.match.from}|${r.match.to}`);
          groups.set(tag, g);
        }
      }
    }
    cls[matched ? 'matched' : any ? 'general' : 'none'].push(t.id);
  }
  // Genres of titles without a matched clip, most common first: where a new tagged clip would help most.
  const byId = new Map(titles.map((t) => [t.id, t]));
  const gaps = new Map();
  for (const id of [...cls.general, ...cls.none]) for (const g of byId.get(id).genres || []) gaps.set(g, (gaps.get(g) || 0) + 1);
  return {
    groups: [...groups.values()].map((g) => ({ tag: g.tag, titles: [...g.titles], rules: [...g.rules], when: [...g.when].map((w) => w.split('|')) })),
    rules: Object.fromEntries([...ruleHits].map(([id, ids]) => [id, ids])),
    clips: Object.fromEntries([...clipHits].map(([id, set]) => [id, [...set]])),
    classes: cls,
    gaps: [...gaps].sort((x, y) => y[1] - x[1]).map(([genre, count]) => ({ genre, count })),
  };
}

/** Shuffle like a deck of cards: each clip once per round, and the last one played never opens the next round. */
function draw(pool, key, order, rnd, deck) {
  if (!deck || order === 'random') return pool[Math.floor(rnd() * pool.length)];
  const d = (deck[key] ||= { played: [], last: null });
  const ids = new Set(pool.map((c) => c.id));
  d.played = d.played.filter((id) => ids.has(id));
  let fresh = pool.filter((c) => !d.played.includes(c.id));
  if (!fresh.length) { d.played = []; fresh = pool.filter((c) => c.id !== d.last); if (!fresh.length) fresh = pool; }
  const pick = fresh[Math.floor(rnd() * fresh.length)];
  d.played.push(pick.id); d.last = pick.id; d.size = pool.length;
  return pick;
}

/** The clips to queue before `item` for `profile`, recorded as played. Called by /api/play. */
export async function forPlay(profile, item, resumeAt, { record = true, at = new Date(), log = null } = {}) {
  const s = await settings();
  const note = (t) => { log?.push({ note: t }); return []; };
  if (s.enabled === false) return note('Pre-rolls are switched off');
  if (item.kind === 'clip') return [];
  if (resumeAt >= 60 && !s.onResume) return note('Resuming part-way, and pre-rolls only play from the start');
  if (profile && (s.skipProfiles || []).map(Number).includes(profile.id)) return note(`${profile.name} is set to skip pre-rolls`);
  if (profile && s.everyMinutes > 0) {
    const last = await q1(`select played_at from preroll_plays where profile_id=$1 and played_at > $2 order by played_at desc limit 1`, [profile.id, new Date(at - s.everyMinutes * 60e3)]);
    if (last) return note(`${profile.name} saw a pre-roll ${Math.max(1, Math.round((at - new Date(last.played_at)) / 60e3))} min ago; the limit is one every ${s.everyMinutes} min`);
  }
  const rules = await allRules(s);
  if (!rules.length) return note('There are no pre-roll rules yet, and shared tags are switched off');
  const all = await loadClips('order by i.id');
  // Clips that aren't for this person leave their rotation. They then shuffle through a round of their own, so what
  // plays for them doesn't use up anyone else's.
  const guardRules = await people.rulesFor(profile), limit = profile ? people.limitFor(profile.id, s, guardRules) : null;
  const held = [], clips = all.filter((c) => { const why = people.notFor(c, { profile, limit, rules: guardRules, s, titleRating: item.rating || item.show_rating }); if (why && !c.extra?.off) held.push(`${c.title} (${why})`); return !why; });
  if (held.length) log?.push({ note: `Not for ${profile ? profile.name : 'this viewing'}: ${held.slice(0, 8).join(', ')}${held.length > 8 ? ` and ${held.length - 8} more` : ''}` });
  const target = { profileId: profile?.id, kind: item.kind, library_id: item.library_id, title: item.title, show_title: item.show_title,
    genres: item.genres?.length ? item.genres : item.show_genres, studios: item.studios?.length ? item.studios : item.show_studios, rating: item.rating || item.show_rating,
    tags: [...new Set([...(item.tags || []), ...(item.show_tags || [])])] };
  if (s.tagMatch !== false && target.tags.length) {
    target.tagCounts = Object.fromEntries((await q(`select lower(t) as t, count(distinct i.id)::int as n from items i, unnest(i.tags) t
      where i.kind in ('movie','show') and lower(t) = any($1::text[]) group by 1`, [lower(target.tags)])).map((x) => [x.t, x.n]));
  }
  const deck = (await getSetting('prerollDecks', {})) || {};
  const picked = pickPrerolls(rules, clips, target, { ...s, deckFor: held.length && profile ? profile.id : null }, wallClock(at, s.tz), Math.random, record ? deck : structuredClone(deck), log);
  for (const c of picked) c._credit = creditFor(c, s);
  if (s.evenVolume && picked.length) {
    const f = await loudness.featureLevel(item);
    log?.push({ note: `Even volume: ${item.kind === 'episode' ? 'the episode' : 'the movie'} is ${f.measured ? `about ${f.lufs} LUFS${f.from === 'show' ? ' (from other episodes of the show)' : ''}` : `not measured yet, so the usual level for films (${f.lufs} LUFS) is used`}` });
    for (const c of picked) {
      c._lufs = await loudness.known(c.path);
      if (c._lufs == null) loudness.want(c.path);
      c._gain = loudness.gainFor(c._lufs, f.lufs, s.volumeOffset);
    }
  }
  if (record && picked.length) {
    await setSetting('prerollDecks', deck);
    for (const c of picked) await q('insert into preroll_plays (profile_id, clip_id, item_id, rule) values ($1,$2,$3,$4)', [profile?.id || null, c.id, item.id, c._rule]);
    await q(`delete from preroll_plays where played_at < now() - interval '180 days'`);
  }
  return picked;
}

/** The volume (0.05 to 1) for another file played before `item`, such as the uploaded ident; null when not evening out. */
export async function volumeFor(file, item) {
  const s = await settings();
  if (!s.evenVolume || !file) return null;
  const lufs = await loudness.known(file);
  if (lufs == null) { loudness.want(file); return null; }
  return loudness.gainFor(lufs, (await loudness.featureLevel(item)).lufs, s.volumeOffset);
}
const identFiles = async () => {
  const id = (await currentLook()).theme?.ident || {};
  return [...new Set([...(Array.isArray(id.videos) ? id.videos.map((v) => (typeof v === 'string' ? v : v?.url)) : []), id.video])]
    .filter((u) => typeof u === 'string' && /^\/uploads\/[\w.-]+\.(mp4|webm)$/.test(u)).map((u) => path.join(cfg.dataDir, 'uploads', u.slice(9)));
};
/** Measure every clip and ident that hasn't been measured (or has changed), in the background. */
export async function sweepLevels() {
  if (!(await settings()).evenVolume) return;
  const done = new Map((await q('select path, mtime from loudness')).map((x) => [x.path, +x.mtime]));
  for (const c of await q(`select path, mtime from items where kind = 'clip' and path is not null`)) if (done.get(c.path) !== +c.mtime) loudness.want(c.path);
  for (const f of await identFiles()) loudness.want(f);
}

// ---------- Studio ----------
const PRESETS = {
  halloween: { name: 'Halloween', tag: 'halloween', match: { from: '10-01', to: '10-31' } },
  thanksgiving: { name: 'Thanksgiving', tag: 'thanksgiving', match: { from: '11-20', to: '11-30' } },
  christmas: { name: 'Christmas', tag: 'christmas', match: { from: '12-01', to: '12-26' } },
  newyear: { name: 'New Year', tag: 'newyear', match: { from: '12-30', to: '01-02' } },
  valentines: { name: "Valentine's Day", tag: 'valentines', match: { from: '02-07', to: '02-14' } },
  july4: { name: 'Fourth of July', tag: 'july4', match: { from: '07-01', to: '07-05' } },
  weekend: { name: 'Weekend nights', tag: 'weekendnight', match: { days: [5, 6], timeFrom: '18:00', timeTo: '02:00' } },
  latenight: { name: 'Late night', tag: 'latenight', match: { timeFrom: '22:00', timeTo: '04:00' } },
};

async function overview() {
  const s = await settings();
  const rules = await q('select * from preroll_rules order by position, id');
  const plays = new Map((await q(`select clip_id, count(*)::int as plays, max(played_at) as last_played from preroll_plays group by clip_id`)).map((x) => [x.clip_id, x]));
  const clips = (await loadClips('order by i.sort_title')).map((c) => ({ id: c.id, title: c.title, tags: c.tags, folderTags: c.folderTags, ownTags: c.ownTags, metaTags: c.metaTags, runtime_s: c.runtime_s,
    library_id: c.library_id, extra: c.extra, path: c.path, plays: plays.get(c.id)?.plays || 0, last_played: plays.get(c.id)?.last_played || null }));
  const deck = (await getSetting('prerollDecks', {})) || {};
  const levels = new Map((await q('select l.path, l.lufs from loudness l join items i on i.path = l.path and i.mtime = l.mtime where i.kind = \'clip\'')).map((x) => [x.path, x.lufs]));
  return { settings: s, rules, clips: clips.map((c) => ({ ...c, lufs: levels.get(c.path) ?? null, off: !!c.extra?.off, credit: c.extra?.credit || '', age: people.cleanAge(c.extra?.age), people: c.extra?.people || [], uploaded: !!c.path && path.dirname(c.path) === upload.dir(), extra: undefined, path: undefined, folder: c.path ? path.basename(path.dirname(c.path)) : '' })), deck, presets: PRESETS };
}

export async function health() {
  const { settings: s, rules, clips } = await overview();
  const out = [];
  const add = (level, text, fix) => out.push({ level, text, fix });
  const libs = await q('select id, name, kind from libraries');
  if (!libs.some((l) => l.kind === 'prerolls')) add('bad', 'There is no pre-roll library yet, so nothing can play.', 'libraries');
  else if (!clips.length) add('bad', 'The pre-roll library is empty. Put some short videos in its folder and scan it.', 'libraries');
  if (s.enabled === false) add('warn', 'Pre-rolls are switched off in General.');
  if (clips.length && !rules.length) add('warn', s.tagMatch === false ? 'There are clips but no rules, so nothing plays yet. Add a rule or start from a preset.'
    : 'There are no rules yet, so clips only play before titles they share a tag with. Add a rule or a preset for everything else.');
  if (s.tagMatch !== false && clips.length) {
    const titleTags = new Set(lower((await q(`select distinct t from items, unnest(tags) t where kind in ('movie','show','episode')`)).map((x) => x.t)));
    const shared = [...new Set(clips.filter((c) => !c.off).flatMap((c) => lower(c.tags)))].filter((t) => titleTags.has(t));
    if (!shared.length) add('warn', 'Shared tags are on, but no clip shares a tag with any movie or show yet. Give a clip and some titles the same tag (for example “birthday”), on the Clips tab or in Metadata.');
    else add('info', `Shared tags: ${plural2(shared.length, 'tag')} link clips to titles (${shared.slice(0, 5).map((t) => `“${t}”`).join(', ')}${shared.length > 5 ? '…' : ''}).`);
  }
  const tags = new Set(clips.flatMap((c) => lower(c.tags)));
  const genres = new Set(lower((await q(`select distinct g from items, unnest(genres) g`)).map((x) => x.g)));
  for (const r of rules.filter((x) => x.enabled)) {
    if (r.clips?.mode === 'tag' && !tags.has(String(r.clips.tag || '').toLowerCase())) add('warn', `“${r.name}” plays clips tagged “${r.clips.tag}”, but no clip has that tag.`);
    if (r.clips?.mode === 'pick' && !(r.clips.ids || []).some((id) => clips.some((c) => c.id === +id && !c.off))) add('warn', `“${r.name}” picks clips that are switched off or gone.`);
    for (const lid of r.match?.libraries || []) if (!libs.some((l) => l.id === +lid)) add('warn', `“${r.name}” points at a library that was removed.`);
    for (const g of r.match?.genres || []) if (!genres.has(String(g).toLowerCase())) add('warn', `“${r.name}” needs the genre “${g}”, which no title has.`);
  }
  if (rules.some((r) => r.enabled && r.clips?.mode === 'match' && (r.clips.on || []).includes('tags'))) {
    const titleTags = new Set(lower((await q(`select distinct t from items, unnest(tags) t where kind in ('movie','show','episode')`)).map((x) => x.t)));
    if (![...tags].some((t) => titleTags.has(t))) add('warn', 'A rule plays clips whose tag matches the title’s tags, but no clip tag is used on any movie or show yet. Tag titles in Metadata with the same word as the clip (for example “birthday”).');
  }
  if (rules.some((r) => r.enabled && r.clips?.mode === 'match' && (r.clips.on?.length ? r.clips.on : ['genres']).includes('genres') && !(r.clips.on || []).includes('tags')) && ![...tags].some((t) => genres.has(t))) add('warn', 'A rule plays clips matched by genre, but no clip tag is a genre name (for example a clip tagged “horror” for horror films).');
  for (const t of tags) {
    const near = [...genres].find((g) => g !== t && g.length > 3 && (g.startsWith(t.slice(0, -1)) || t.startsWith(g.slice(0, -1))) && Math.abs(g.length - t.length) <= 2);
    if (near && !genres.has(t)) add('warn', `Clip tag “${t}” looks like the genre “${near}”. Rename the tag if it should match.`);
  }
  const long = clips.filter((c) => (c.runtime_s || 0) > Math.max(180, s.maxSeconds || 0));
  if (long.length) add('warn', `${long.length} clip${long.length > 1 ? 's are' : ' is'} over ${Math.max(3, Math.round((s.maxSeconds || 180) / 60))} minutes: ${long.slice(0, 3).map((c) => c.title).join(', ')}${long.length > 3 ? '…' : ''}.`);
  const off = clips.filter((c) => c.off).length;
  const uncredited = clips.filter((c) => !c.off && !c.credit).length;
  if (uncredited && uncredited < clips.length) add('info', `${plural2(uncredited, 'clip')} ${uncredited > 1 ? 'have' : 'has'} no credit. If someone else made ${uncredited > 1 ? 'them' : 'it'}, add a name on the Clips tab.`);
  if (off) add('info', `${off} clip${off > 1 ? 's are' : ' is'} switched off.`);
  if (s.evenVolume && clips.length) {
    const left = clips.filter((c) => c.lufs == null).length;
    if (left) add('info', `Even volume: ${left} clip${left > 1 ? 's are' : ' is'} still being measured. Until then ${left > 1 ? 'they play' : 'it plays'} at normal volume.`);
    const quiet = clips.filter((c) => c.lufs != null && c.lufs < loudness.TYPICAL + (+s.volumeOffset || 0) - 3);
    if (quiet.length) add('info', `${quiet.length} clip${quiet.length > 1 ? 's are' : ' is'} quieter than a typical movie, so ${quiet.length > 1 ? 'they play' : 'it plays'} at full volume: ${quiet.slice(0, 3).map((c) => c.title).join(', ')}${quiet.length > 3 ? '…' : ''}.`);
  }
  if (s.skipProfiles?.length) add('info', `${s.skipProfiles.length} profile${s.skipProfiles.length > 1 ? 's skip' : ' skips'} pre-rolls.`);
  if (!out.some((x) => x.level !== 'info')) add('ok', 'Everything looks right.');
  return out;
}

async function setCredit(ids, text) {
  const credit = cleanCredit(text);
  await q(`update items set extra = coalesce(extra, '{}'::jsonb) || jsonb_build_object('credit', $2::text) where id = any($1) and kind = 'clip'`, [ids, credit]);
  return credit;
}

/** Set who clips are for: `age` (an age from people.AGES, or null for not rated) and `people` (profile ids; none = everybody). */
async function setAudience(ids, b) {
  const set = {};
  if (b.age !== undefined) set.age = people.cleanAge(b.age);
  if (b.people !== undefined) set.people = [...new Set((b.people || []).map(Number).filter(Boolean))];
  if (Object.keys(set).length) await q(`update items set extra = coalesce(extra, '{}'::jsonb) || $2::jsonb where id = any($1) and kind = 'clip'`, [ids, JSON.stringify(set)]);
  return set;
}
async function setTags(c, tags) {
  const own = [...new Set(tags.map(cleanTag).filter((t) => t && !c.folderTags.includes(t) && !c.metaTags.includes(t)))];
  await q('delete from preroll_tags where clip_id = $1', [c.id]);
  if (own.length) await q('insert into preroll_tags (clip_id, tag) select $1, unnest($2::text[]) on conflict do nothing', [c.id, own]);
}

export function routes(r) {
  upload.routes(r, async (id, b) => {
    const [c] = await loadClips('and i.id = $1', [id]);
    if (Array.isArray(b.tags) && b.tags.length) await setTags(c, b.tags);
    if (b.credit) await setCredit([id], b.credit);
    await setAudience([id], b);
    sweepLevels().catch(() => {});
  });
  // Keep loudness measurements up to date: shortly after start, then every six hours (new clips, a new ident).
  setTimeout(() => sweepLevels().catch(() => {}), 90e3).unref?.();
  setInterval(() => sweepLevels().catch(() => {}), 6 * 3600e3).unref?.();
  r.get('/api/studio/prerolls', async () => {
    const o = await overview();
    return {
      ...o,
      libraries: await q(`select id, name, kind from libraries order by position, id`),
      profiles: await q('select id, name from profiles order by id'),
      genres: (await q(`select distinct g from items i, unnest(i.genres) g order by g`)).map((x) => x.g),
      studios: (await q(`select distinct g from items i, unnest(i.studios) g where i.kind in ('movie','show') order by g`)).map((x) => x.g),
      ratings: (await q(`select distinct rating from items where rating is not null and rating <> '' order by rating`)).map((x) => x.rating),
      health: await health(),
      ages: people.AGES.map(([age, label, like]) => ({ age, label, like })),
      autoAges: Object.fromEntries(await Promise.all((await q('select id from profiles')).map(async (p) => [p.id, people.limitFromRules(await people.rulesFor(p))]))),
      decks: Object.fromEntries(o.rules.map((x) => [x.id, o.deck[`rule:${x.id}`] ? { played: o.deck[`rule:${x.id}`].played.length, of: o.deck[`rule:${x.id}`].size || 0 } : null])),
    };
  }, admin);
  r.put('/api/studio/prerolls/settings', async ({ req }) => {
    const b = await readJson(req), cur = await settings();
    const next = { ...cur, ...b };
    next.max = Math.max(0, Math.min(6, +next.max || 0));
    next.everyMinutes = Math.max(0, Math.min(1440, +next.everyMinutes || 0));
    next.maxSeconds = Math.max(0, Math.min(3600, +next.maxSeconds || 0));
    next.order = next.order === 'random' ? 'random' : 'shuffle';
    next.skipProfiles = (next.skipProfiles || []).map(Number).filter(Boolean);
    next.profileAges = Object.fromEntries(Object.entries(next.profileAges || {}).filter(([id, v]) => +id && (v === 'none' || people.cleanAge(v) !== null)).map(([id, v]) => [id, v === 'none' ? v : +v]));
    next.unratedClips = next.unratedClips === 'hide' ? 'hide' : 'show'; next.ageTitle = !!next.ageTitle;
    next.tz = String(next.tz || '');
    next.evenVolume = !!next.evenVolume;
    next.tagMatch = next.tagMatch !== false; next.tagMatchOnly = next.tagMatchOnly !== false;
    next.tagMatchCount = Math.max(1, Math.min(6, Math.round(+next.tagMatchCount || 1)));
    if (!['br', 'bl', 'tr', 'tl'].includes(next.creditPlace)) next.creditPlace = 'br';
    if (!['s', 'm', 'l'].includes(next.creditSize)) next.creditSize = 'm';
    next.creditSeconds = Math.max(0, Math.min(60, Math.round(+next.creditSeconds || 0)));
    next.volumeOffset = Math.max(-9, Math.min(9, Math.round(+next.volumeOffset || 0)));
    if (next.tz) { try { new Intl.DateTimeFormat('en-US', { timeZone: next.tz }); } catch { throw new HttpError(400, `“${next.tz}” is not a time zone`); } }
    await setSetting('prerolls', next);
    if (next.evenVolume) sweepLevels().catch(() => {});
    return { ok: true, settings: next };
  }, admin);
  r.post('/api/studio/prerolls/rules', async ({ req }) => {
    const b = await readJson(req);
    if (!b.name?.trim()) throw new HttpError(400, 'Give the rule a name');
    const match = b.match || {};
    for (const k of ['timeFrom', 'timeTo']) if (match[k] && !/^\d\d:\d\d$/.test(match[k])) throw new HttpError(400, 'Times look like 18:00');
    const vals = [b.name.trim(), b.enabled !== false, +b.position || 0, JSON.stringify({ ...(b.clips || { mode: 'all' }), stop: undefined }), JSON.stringify({ ...match, stop: !!b.stop }), Math.max(1, Math.min(6, +b.count || 1))];
    const row = b.id
      ? await q1('update preroll_rules set name=$1, enabled=$2, position=$3, clips=$4::jsonb, match=$5::jsonb, count=$6 where id=$7 returning *', [...vals, b.id])
      : await q1('insert into preroll_rules (name, enabled, position, clips, match, count) values ($1,$2,$3,$4::jsonb,$5::jsonb,$6) returning *', vals);
    return row;
  }, admin);
  r.delete('/api/studio/prerolls/rules/:id', async ({ params }) => { await q('delete from preroll_rules where id=$1', [params.id]); return { ok: true }; }, admin);
  // One-click starting points: a seasonal rule, or the cinema line-up (logo → matched clip → feature card).
  r.post('/api/studio/prerolls/presets', async ({ req }) => {
    const { preset } = await readJson(req);
    const first = (await q1('select coalesce(min(position), 1) as p from preroll_rules')).p;
    if (preset === 'cinema') {
      const add = (name, pos, clips) => q1('insert into preroll_rules (name, enabled, position, clips, match, count) values ($1,true,$2,$3::jsonb,$4::jsonb,1) returning *', [name, pos, JSON.stringify(clips), '{}']);
      const top = first - 3;
      await add('Studio logo', top, { mode: 'tag', tag: 'logo' });
      await add('A clip that fits the title', top + 1, { mode: 'match', on: ['genres'] });
      await add('Feature presentation', top + 2, { mode: 'tag', tag: 'feature' });
      return { ok: true, created: 3, tags: ['logo', 'feature'] };
    }
    const p = PRESETS[preset];
    if (!p) throw new HttpError(400, 'Unknown preset');
    // Seasonal clips play first and replace the everyday ones while they're in season.
    const row = await q1('insert into preroll_rules (name, enabled, position, clips, match, count) values ($1,true,$2,$3::jsonb,$4::jsonb,1) returning *',
      [p.name, first - 1, JSON.stringify({ mode: 'tag', tag: p.tag }), JSON.stringify({ ...p.match, stop: true })]);
    return { ok: true, created: 1, rule: row, tags: [p.tag] };
  }, admin);
  // A clip's pre-roll tags and on/off switch. `tags` is the full list shown on the clip: its folder tags can't be
  // removed here (they come from where the file sits), the rest are stored as the clip's own pre-roll tags.
  r.put('/api/studio/prerolls/clips/:id', async ({ req, params }) => {
    const b = await readJson(req);
    const [c] = await loadClips('and i.id = $1', [params.id]);
    if (!c) throw new HttpError(404, 'Clip not found');
    if (b.tags) await setTags(c, b.tags);
    await setAudience([c.id], b);
    if (b.off !== undefined) {
      const extra = { ...(c.extra || {}), off: !!b.off }, edits = { ...(c.edits || {}), 'extra.off': !!b.off };
      await q('update items set extra=$1::jsonb, edits=$2::jsonb where id=$3', [JSON.stringify(extra), JSON.stringify(edits), c.id]);
    }
    if (b.credit !== undefined) await setCredit([c.id], b.credit);
    const [now] = await loadClips('and i.id = $1', [c.id]);
    return { ok: true, tags: now.tags, folderTags: now.folderTags, metaTags: now.metaTags, off: !!now.extra?.off, credit: now.extra?.credit || '', age: people.cleanAge(now.extra?.age), people: now.extra?.people || [] };
  }, admin);
  // The same credit on several clips at once (an empty one takes it off).
  r.post('/api/studio/prerolls/credits', async ({ req }) => {
    const b = await readJson(req), ids = (b.clips || []).map(Number).filter(Boolean);
    if (!ids.length) throw new HttpError(400, 'Pick some clips first');
    return { ok: true, credit: await setCredit(ids, b.credit), clips: ids.length };
  }, admin);
  // The same age or people on several clips at once.
  r.post('/api/studio/prerolls/audience', async ({ req }) => {
    const b = await readJson(req), ids = (b.clips || []).map(Number).filter(Boolean);
    if (!ids.length) throw new HttpError(400, 'Pick some clips first');
    return { ok: true, clips: ids.length, ...(await setAudience(ids, b)) };
  }, admin);
  // Tags across clips: add a tag to several clips, take it off them, rename a tag everywhere (rules follow), or delete it.
  r.post('/api/studio/prerolls/tags', async ({ req }) => {
    const b = await readJson(req);
    const tag = cleanTag(b.tag), ids = (b.clips || []).map(Number).filter(Boolean);
    if (!tag) throw new HttpError(400, 'Which tag?');
    if (b.action === 'add') {
      if (!ids.length) throw new HttpError(400, 'Pick some clips first');
      await q(`insert into preroll_tags (clip_id, tag) select id, $2 from items where id = any($1) and kind = 'clip' on conflict do nothing`, [ids, tag]);
      return { ok: true, clips: ids.length };
    }
    if (b.action === 'remove') {
      await q('delete from preroll_tags where tag = $2 and clip_id = any($1)', [ids, tag]);
      return { ok: true };
    }
    if (b.action === 'rename' || b.action === 'delete') {
      const to = b.action === 'rename' ? cleanTag(b.to) : null;
      if (b.action === 'rename' && !to) throw new HttpError(400, 'Give the new name');
      if (to) await q(`insert into preroll_tags (clip_id, tag) select clip_id, $2 from preroll_tags where tag = $1 on conflict do nothing`, [tag, to]);
      await q('delete from preroll_tags where tag = $1', [tag]);
      // Rules that played this tag follow the rename; a deleted tag leaves them for the health check to point out.
      if (to) await q(`update preroll_rules set clips = jsonb_set(clips, '{tag}', to_jsonb($2::text)) where lower(clips->>'tag') = $1`, [tag, to]);
      const folder = (await loadClips()).filter((c) => c.folderTags.includes(tag)).length;
      return { ok: true, folder };
    }
    throw new HttpError(400, 'Unknown action');
  }, admin);
  // A still frame for each clip, made once.
  r.get('/api/studio/prerolls/clips/:id/still.jpg', async ({ req, res, params }) => {
    const c = await q1(`select id, path, mtime, runtime_s from items where id=$1 and kind='clip'`, [params.id]);
    if (!c) throw new HttpError(404, 'Not found');
    const file = path.join(cfg.dataDir, 'cache', 'stills', `${c.id}-${c.mtime}.jpg`);
    if (!fs.existsSync(file)) {
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      try { await exec(cfg.ffmpeg, ['-v', 'error', '-y', '-ss', String(Math.min(2, (c.runtime_s || 2) / 3)), '-i', c.path, '-frames:v', '1', '-vf', 'scale=320:-2', file], { timeout: 30e3 }); }
      catch { throw new HttpError(404, 'No picture'); }
    }
    await sendFile(req, res, file, { cache: 'public, max-age=86400' });
  }, admin);
  // "What would play before this, for this person, at this time?"
  r.post('/api/studio/prerolls/test', async ({ req }) => {
    const b = await readJson(req);
    const item = await q1(`select i.*, s.title as show_title, s.genres as show_genres, s.studios as show_studios, s.rating as show_rating, s.tags as show_tags from items i left join items s on s.id = i.show_id where i.id=$1`, [b.itemId]);
    if (!item || !['movie', 'episode'].includes(item.kind)) throw new HttpError(400, 'Choose a movie or an episode');
    const profile = b.profileId ? await q1('select * from profiles where id=$1', [b.profileId]) : null;
    const at = b.at ? new Date(b.at) : new Date();
    if (Number.isNaN(+at)) throw new HttpError(400, 'That date and time is not valid');
    const log = [];
    const picked = await forPlay(profile, item, b.resume ? 300 : 0, { record: false, at, log });
    return {
      title: item.kind === 'episode' ? `${item.show_title} · S${item.season_no} E${item.episode_no} · ${item.title}` : `${item.title}${item.year ? ` (${item.year})` : ''}`,
      facts: { genres: item.genres?.length ? item.genres : item.show_genres || [], studios: item.studios?.length ? item.studios : item.show_studios || [], rating: item.rating || item.show_rating || null, tags: [...new Set([...(item.tags || []), ...(item.show_tags || [])])],
        ownTags: item.tags || [], showTags: item.kind === 'episode' ? item.show_tags || [] : null, showId: item.show_id || null, showTitle: item.show_title || null, kind: item.kind },
      clips: picked.map((c) => ({ id: c.id, title: c.title, rule: c._rule, seconds: c.runtime_s, credit: c._credit?.text || '', lufs: c._lufs ?? null, volume: c._gain ?? null, shares: c._shares || [] })), log,
    };
  }, admin);
  // Take an episode's own tags off (one episode, or every season and episode of its show), so it goes by its show's tags.
  // Saved as a metadata edit, so it can be undone from Metadata → History.
  r.post('/api/studio/prerolls/episode-tags/clear', async ({ req }) => {
    const b = await readJson(req);
    const ep = await q1(`select i.id, i.show_id, s.title as show_title from items i left join items s on s.id = i.show_id where i.id = $1 and i.kind = 'episode'`, [b.itemId]);
    if (!ep) throw new HttpError(400, 'Choose an episode');
    const ids = b.all ? (await q(`select id from items where show_id = $1 and kind in ('season','episode') and cardinality(tags) > 0`, [ep.show_id])).map((x) => x.id) : [ep.id];
    if (!ids.length) return { ok: true, cleared: 0 };
    const h = await setField(ids, 'tags', [], b.all ? `Cleared episode tags in ${ep.show_title}` : 'Cleared an episode’s tags');
    return { ok: true, cleared: h?.items || 0 };
  }, admin);
  r.get('/api/studio/prerolls/find', async ({ query }) => {
    // A suggestion's own label also finds it: "Title (2020)" → "Title", "Show · S1 E2 · Episode" → "Episode".
    let text = String(query.q || '').trim();
    const ep = text.split(' · '); if (ep.length === 3) text = ep[2];
    text = text.replace(/\s\((\d{4})\)$/, '');
    const like = `%${text.replace(/[%_\\]/g, '\\$&')}%`;
    return (await q(`select i.id, i.kind, i.title, i.year, i.season_no, i.episode_no, s.title as show_title from items i left join items s on s.id = i.show_id
      where i.kind in ('movie','episode') and (i.title ilike $1 or s.title ilike $1) order by (i.kind='movie') desc, coalesce(s.sort_title, i.sort_title), i.season_no, i.episode_no limit 25`, [like]))
      .map((x) => ({ id: x.id, label: x.kind === 'episode' ? `${x.show_title} · S${x.season_no} E${x.episode_no} · ${x.title}` : `${x.title}${x.year ? ` (${x.year})` : ''}` }));
  }, admin);
  r.get('/api/studio/prerolls/health', async () => health(), admin);
  // Who the rules and tag groups reach. Lists are trimmed to `limit` titles each; ask with ?list=tag:x | rule:5 | none |
  // general | matched for one whole list.
  r.get('/api/studio/prerolls/reach', async ({ query }) => {
    const rules = await allRules(await settings());
    const clips = await loadClips('order by i.id');
    const titles = await q(`select id, kind, title, year, poster, genres, studios, rating, tags, library_id from items
      where kind in ('movie','show') and (kind = 'show' or path is not null) order by coalesce(sort_title, title)`);
    const R = reachOf(rules, clips, titles);
    const byId = new Map(titles.map((t) => [t.id, t]));
    const card = (id) => { const t = byId.get(id); return { id, kind: t.kind, title: t.title, year: t.year, poster: img(t.poster, 'w185'), genres: (t.genres || []).slice(0, 3) }; };
    if (query.list) {
      const [kind, key] = String(query.list).split(/:(.*)/);
      const ids = kind === 'tag' ? R.groups.find((g) => g.tag === key)?.titles : kind === 'rule' ? R.rules[key] : kind === 'clip' ? R.clips[key] : R.classes[kind];
      return { titles: (ids || []).map(card) };
    }
    const limit = Math.max(0, Math.min(200, +query.limit || 24));
    return {
      total: titles.length,
      groups: R.groups.map((g) => ({ ...g, count: g.titles.length, titles: g.titles.slice(0, limit).map(card) })).sort((x, y) => x.tag.localeCompare(y.tag)),
      rules: Object.fromEntries(Object.entries(R.rules).map(([id, ids]) => [id, ids.length])),
      clips: Object.fromEntries(Object.entries(R.clips).map(([id, ids]) => [id, ids.length])),
      classes: Object.fromEntries(Object.entries(R.classes).map(([k2, ids]) => [k2, { count: ids.length, titles: ids.slice(0, limit).map(card) }])),
      gaps: R.gaps.slice(0, 12),
    };
  }, admin);
  r.get('/api/studio/prerolls/activity', async () => q(`select p.played_at, p.rule, c.title as clip, coalesce(s.title || ' · ' || i.title, i.title) as item, pr.name as profile
    from preroll_plays p left join items c on c.id = p.clip_id left join items i on i.id = p.item_id left join items s on s.id = i.show_id left join profiles pr on pr.id = p.profile_id
    order by p.played_at desc limit 100`), admin);
  r.post('/api/studio/prerolls/decks/reset', async () => { await setSetting('prerollDecks', {}); return { ok: true }; }, admin);
  // Backup: settings and rules as a file. Libraries are matched by name when restoring on another server.
  r.get('/api/studio/prerolls/backup', async ({ res }) => {
    const libs = await q('select id, name from libraries');
    const profiles = await q('select id, name from profiles'), nameOf = (id) => profiles.find((p) => p.id === +id)?.name;
    const rules = (await q('select * from preroll_rules order by position, id')).map((x) => ({ ...x, id: undefined, match: { ...x.match, profiles: (x.match?.profiles || []).map(nameOf).filter(Boolean), libraries: (x.match?.libraries || []).map((id) => libs.find((l) => l.id === +id)?.name).filter(Boolean) } }));
    const s = await settings();
    // Typed pre-roll tags, by clip file name (folder tags come back on their own from where the files sit).
    const tags = {};
    const credits = {}, audience = {};
    for (const c of await loadClips()) { if (c.ownTags.length) tags[path.basename(c.path)] = c.ownTags; if (c.extra?.credit) credits[path.basename(c.path)] = c.extra.credit;
      if (people.cleanAge(c.extra?.age) !== null || c.extra?.people?.length) audience[path.basename(c.path)] = { age: people.cleanAge(c.extra?.age), people: (c.extra?.people || []).map(nameOf).filter(Boolean) }; }
    const body = Buffer.from(JSON.stringify({ hallflix: 'prerolls', version: 2, saved: new Date().toISOString(), settings: { ...s, profileAges: Object.fromEntries(Object.entries(s.profileAges || {}).map(([id, v]) => [nameOf(id), v]).filter(([n]) => n)), skipProfiles: (s.skipProfiles || []).map((id) => profiles.find((p) => p.id === id)?.name).filter(Boolean) }, rules, tags, credits, audience }, null, 2));
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="hallflix-prerolls-${new Date().toISOString().slice(0, 10)}.json"`, 'Content-Length': body.length });
    res.end(body);
  }, admin);
  r.post('/api/studio/prerolls/backup', async ({ req }) => {
    const b = await readJson(req);
    if (b.hallflix !== 'prerolls' || !Array.isArray(b.rules)) throw new HttpError(400, 'That is not a HallFlix pre-roll backup');
    const libs = await q('select id, name from libraries');
    const profiles = await q('select id, name from profiles');
    const idOf = (n) => profiles.find((p) => p.name === n)?.id;
    await q('delete from preroll_rules');
    for (const x of b.rules) {
      const match = { ...(x.match || {}), libraries: (x.match?.libraries || []).map((n) => libs.find((l) => l.name === n)?.id).filter(Boolean) };
      if (x.match?.profiles?.length) { match.profiles = x.match.profiles.map(idOf).filter(Boolean); if (!match.profiles.length) match.profiles = [0]; } // nobody here by that name: the rule stays limited rather than reaching everyone
      await q('insert into preroll_rules (name, enabled, position, clips, match, count) values ($1,$2,$3,$4::jsonb,$5::jsonb,$6)', [x.name, x.enabled !== false, x.position || 0, JSON.stringify(x.clips || { mode: 'all' }), JSON.stringify(match), x.count || 1]);
    }
    if (b.settings) await setSetting('prerolls', { ...DEFAULTS, ...b.settings, profileAges: Object.fromEntries(Object.entries(b.settings.profileAges || {}).map(([n, v]) => [idOf(n), v]).filter(([id]) => id)), skipProfiles: (b.settings.skipProfiles || []).map((n) => profiles.find((p) => p.name === n)?.id).filter(Boolean) });
    let tagged = 0;
    if (b.tags && typeof b.tags === 'object') {
      const byFile = new Map((await loadClips()).map((c) => [path.basename(c.path), c]));
      for (const [file, list] of Object.entries(b.tags)) {
        const c = byFile.get(file); if (!c || !Array.isArray(list)) continue;
        const own = [...new Set(list.map(cleanTag).filter((t) => t && !c.folderTags.includes(t)))];
        await q('delete from preroll_tags where clip_id = $1', [c.id]);
        if (own.length) await q('insert into preroll_tags (clip_id, tag) select $1, unnest($2::text[]) on conflict do nothing', [c.id, own]);
        tagged++;
      }
    }
    if (b.credits && typeof b.credits === 'object') for (const c of await loadClips()) if (typeof b.credits[path.basename(c.path)] === 'string') await setCredit([c.id], b.credits[path.basename(c.path)]);
    if (b.audience && typeof b.audience === 'object') for (const c of await loadClips()) {
      const a = b.audience[path.basename(c.path)]; if (!a) continue;
      const ids = (a.people || []).map(idOf).filter(Boolean);
      await setAudience([c.id], { age: a.age, people: a.people?.length && !ids.length ? [-1] : ids });
    }
    return { ok: true, rules: b.rules.length, tagged };
  }, admin);
}
