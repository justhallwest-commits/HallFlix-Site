// Arcade mode (Studio → Appearance → HallFlix Modes → Arcade): the numbers behind the player card and its unlocks,
// the newest arrival for "Here comes a new challenger", the Training Mode row, and the main genre and streak shown on
// the sign-in screen's profile cards. Everything is worked out from what each profile has watched; nothing new is
// recorded. Progress keeps one row per title (when it was last watched), so combos and streaks are read from those.
import { q, q1, getSetting, setSetting } from './db.js';
import { card, SEL, FROM, img } from './catalog.js';
import { checkPassword } from './auth.js';

const DAY = 86400e3;
const COMBO_GAP = 90 * 60e3; // episodes of one show finished less than 90 minutes apart keep a combo going

// Ranks by level, each split into three divisions (I, II, III).
const RANKS = [['Bronze', 1], ['Silver', 5], ['Gold', 10], ['Platinum', 20], ['Champion', 35]];
export const levelFor = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / 25)) + 1; // level n needs 25·(n−1)² XP
export const xpFor = (level) => 25 * (level - 1) ** 2;
export function rankFor(level) {
  let i = 0;
  while (i + 1 < RANKS.length && level >= RANKS[i + 1][1]) i++;
  const [name, from] = RANKS[i], to = RANKS[i + 1]?.[1] ?? from + 15;
  const div = Math.min(3, 1 + Math.floor(((level - from) / Math.max(1, to - from)) * 3));
  return { rank: name, division: ['I', 'II', 'III'][div - 1], ladder: RANKS.map(([n]) => n), step: i };
}

/** Local day number for a time, with the viewer's offset from UTC in minutes (what JavaScript's getTimezoneOffset gives). */
const dayOf = (t, tz) => Math.floor((new Date(t).getTime() - tz * 60e3) / DAY);
const hourOf = (t, tz) => new Date(new Date(t).getTime() - tz * 60e3).getUTCHours();

/** Days in a row with something watched, ending today or yesterday. */
export function streakOf(times, tz = 0, now = Date.now()) {
  const days = new Set(times.map((t) => dayOf(t, tz)));
  let d = dayOf(now, tz);
  if (!days.has(d)) d -= 1;
  let n = 0;
  while (days.has(d)) { n++; d--; }
  return n;
}

/** The longest run of episodes of one show finished back to back. `eps`: [{ show, at }]. */
export function bestCombo(eps) {
  const list = [...eps].sort((a, b) => new Date(a.at) - new Date(b.at));
  let best = 0, run = 0, last = null;
  for (const e of list) {
    run = last && last.show === e.show && new Date(e.at) - new Date(last.at) <= COMBO_GAP ? run + 1 : 1;
    best = Math.max(best, run); last = e;
  }
  return best;
}

const topGenre = (rows) => {
  const n = new Map();
  for (const r of rows) for (const g of (r.genres || []).slice(0, 2)) n.set(g, (n.get(g) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0] || null;
};

async function watchedRows(pid) {
  return q(`select i.id, i.kind, i.show_id, i.library_id, i.added_at, i.runtime_s, coalesce(nullif(i.genres, '{}'), s.genres, '{}') as genres,
      p.updated_at, p.duration_s, p.position_s, p.watched
    from progress p join items i on i.id = p.item_id left join items s on s.id = i.show_id
    where p.profile_id = $1 and i.kind in ('movie','episode')`, [pid]);
}

/** Everything on the player card: rank, level, stats and unlocks. */
export async function playerCard(profile, tz = 0) {
  const pid = profile.id;
  const rows = await watchedRows(pid);
  const done = rows.filter((r) => r.watched);
  const movies = done.filter((r) => r.kind === 'movie').length, episodes = done.length - movies;
  const secs = rows.reduce((a, r) => a + (r.watched ? r.duration_s || r.runtime_s || 0 : r.position_s || 0), 0);
  const combo = bestCombo(done.filter((r) => r.kind === 'episode').map((r) => ({ show: r.show_id, at: r.updated_at })));
  const genre = topGenre(done);
  const genreCounts = new Map();
  for (const r of done) for (const g of r.genres || []) genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
  const master = [...genreCounts.entries()].filter(([, n]) => n >= 25).sort((a, b) => b[1] - a[1])[0];
  const seasons = (await q1(`select count(*)::int as n from (select i.show_id, i.season_no from items i left join progress p on p.item_id = i.id and p.profile_id = $1
      where i.kind = 'episode' and coalesce(i.season_no, 0) > 0 group by 1, 2 having count(*) = count(*) filter (where p.watched)) x`, [pid]))?.n || 0;
  const firstAdded = (await q1(`select min(added_at) as t from items where kind in ('movie','episode')`))?.t;
  const strike = done.some((r) => firstAdded && new Date(r.added_at) - new Date(firstAdded) > DAY && new Date(r.updated_at) - new Date(r.added_at) < DAY);
  const owl = done.some((r) => { const h = hourOf(r.updated_at, tz); return h >= 2 && h < 5; });
  const collection = !!(await q1(`select c.id from collections c join collection_items ci on ci.collection_id = c.id join items i on i.id = ci.item_id
      left join progress p on p.item_id = i.id and p.profile_id = $1 where i.kind = 'movie'
      group by c.id having count(*) >= 2 and count(*) = count(*) filter (where p.watched) limit 1`, [pid]));
  const libs = await q(`select l.id, exists (select 1 from progress p join items i on i.id = p.item_id where p.profile_id = $1 and i.library_id = l.id) as tried
      from libraries l where l.kind <> 'prerolls'`, [pid]);
  const explorer = libs.length > 1 && libs.every((l) => l.tried);
  const kos = done.length;
  const unlocks = [
    { id: 'perfect', name: 'Perfect season', desc: 'Every episode of a season', badge: 'S', earned: seasons > 0 },
    { id: 'owl', name: 'Night owl', desc: 'Finished a title after 2 AM', badge: '3AM', earned: owl },
    { id: 'marathon', name: 'Marathon', desc: '5-episode combo', badge: 'x5', earned: combo >= 5 },
    { id: 'master', name: master ? `${master[0]} master` : 'Genre master', desc: master ? `${master[1]} ${master[0].toLowerCase()} K.O.s` : '25 K.O.s in one genre', badge: (master?.[0] || 'G')[0].toUpperCase(), earned: !!master },
    { id: 'strike', name: 'First strike', desc: 'Watched a new arrival on day one', badge: '1st', earned: strike },
    { id: 'collector', name: 'Collector', desc: 'Finish a whole collection', badge: 'C', earned: collection },
    { id: 'explorer', name: 'Explorer', desc: 'Try every library', badge: 'E', earned: explorer },
    { id: 'century', name: 'Century', desc: '100 K.O.s', badge: '100', earned: kos >= 100, secret: true },
  ];
  const trophies = (await getSetting('arcadeTrophies', {}))?.[pid] || [];
  unlocks.splice(unlocks.length - 1, 0, { id: 'weekly', name: trophies.length > 1 ? `Weekly champion ×${trophies.length}` : 'Weekly champion', desc: 'Complete a weekly challenge', badge: 'W', earned: trophies.length > 0 });
  const earned = unlocks.filter((u) => u.earned).length;
  const xp = movies * 30 + episodes * 10 + seasons * 50 + earned * 100;
  const level = levelFor(xp);
  const times = rows.map((r) => r.updated_at);
  return {
    name: profile.name, kos, movies, episodes, seasons, bestCombo: combo, hours: Math.round(secs / 360) / 10, mainGenre: genre?.[0] || null,
    streak: streakOf(times, tz), xp, level, levelXp: xpFor(level), nextXp: xpFor(level + 1), ...rankFor(level),
    unlocks: unlocks.map((u) => (u.secret && !u.earned ? { id: u.id, name: 'Secret', desc: '???', badge: '?', earned: false, secret: true } : u)),
    earned, total: unlocks.length,
  };
}

/** Main genre and streak for each profile on the sign-in screen. */
export async function signinStats(ids, tz = 0) {
  if (!ids.length) return {};
  const rows = await q(`select p.profile_id, p.updated_at, p.watched, coalesce(nullif(i.genres, '{}'), s.genres, '{}') as genres
      from progress p join items i on i.id = p.item_id left join items s on s.id = i.show_id
      where p.profile_id = any($1::int[]) and i.kind in ('movie','episode') and p.updated_at > now() - interval '400 days'`, [ids]);
  const out = {};
  for (const id of ids) {
    const mine = rows.filter((r) => r.profile_id === id);
    out[id] = { genre: topGenre(mine.filter((r) => r.watched))?.[0] || null, streak: streakOf(mine.map((r) => r.updated_at), tz) };
  }
  return out;
}

// ---------- the character select's fighter stats ----------
// The newer character select layouts show each profile's rank, K.O.s, best combo, main genre and home stage (the library
// it watches most). What a profile watched last and its signature move (its most-watched show) are shown before
// sign-in only for profiles without a password: anyone can open those profiles and see their history anyway.
const openCache = new Map(); // password hash -> whether it is the empty password (scrypt is slow, so remember)
function isOpen(pass) {
  if (!pass) return false;
  if (!openCache.has(pass)) { if (openCache.size > 200) openCache.clear(); openCache.set(pass, checkPassword('', pass)); }
  return openCache.get(pass);
}
let fighterCache = { at: 0, key: '', data: {} };
/** The fight that's next for a profile: what it was watching last (with the show's poster for an episode). */
// What a profile is in the middle of (started, not finished) comes first; failing that, what it watched last.
export async function nextFight(pid) {
  const r = await q1(`select i.id, i.kind, i.title, i.season_no, i.episode_no, coalesce(s.poster, i.poster) as poster, coalesce(s.backdrop, i.backdrop) as backdrop, s.title as show_title,
        (not p.watched and p.position_s > 0) as resume
      from progress p join items i on i.id = p.item_id left join items s on s.id = i.show_id
      where p.profile_id = $1 and i.kind in ('movie','episode') order by (not p.watched and p.position_s > 0) desc, p.updated_at desc limit 1`, [pid]);
  if (!r) return null;
  return { id: r.id, title: r.show_title || r.title, sub: r.kind === 'episode' ? `S${r.season_no || 0} E${r.episode_no || 0}` : '', resume: !!r.resume, poster: img(r.poster, 'w342'), backdrop: img(r.backdrop, 'w780') };
}
export async function fighterCards(ids, { revealAll = false } = {}) {
  const key = `${ids.join(',')}${revealAll ? ':all' : ''}`;
  if (fighterCache.key === key && Date.now() - fighterCache.at < 5 * 60e3) return fighterCache.data;
  const people = await q('select id, pass from profiles where id = any($1::int[])', [ids]);
  const out = {};
  for (const pr of people) {
    const c = await playerCard({ id: pr.id });
    const stage = (await q1(`select l.name from progress p join items i on i.id = p.item_id join libraries l on l.id = i.library_id
        where p.profile_id = $1 group by l.name order by count(*) desc limit 1`, [pr.id]))?.name || null;
    const month = (await q1(`select count(*)::int as n from progress p join items i on i.id = p.item_id
        where p.profile_id = $1 and p.watched and i.kind in ('movie','episode') and p.updated_at >= date_trunc('month', now())`, [pr.id]))?.n || 0;
    const f = { rank: `${c.rank} ${c.division}`, level: c.level, kos: c.kos || 0, month, combo: c.bestCombo || 0, genre: c.mainGenre || null, stage, open: isOpen(pr.pass) };
    // P1 vs CPU's poster can be shown for every profile when the Studio says so (login.arena.cpuReveal = 'all').
    if (f.open || revealAll) f.last = await nextFight(pr.id);
    if (f.open) {
      f.signature = (await q1(`select s.title from progress p join items i on i.id = p.item_id join items s on s.id = i.show_id
          where p.profile_id = $1 and p.watched group by s.title order by count(*) desc limit 1`, [pr.id]))?.title
        || (await q1(`select i.title from progress p join items i on i.id = p.item_id where p.profile_id = $1 and p.watched and i.kind = 'movie' order by p.updated_at desc limit 1`, [pr.id]))?.title || null;
    }
    out[pr.id] = f;
  }
  fighterCache = { at: Date.now(), key, data: out };
  return out;
}

// ---------- high scores ----------
/** The household's arcade leaderboard: each profile's initials, K.O.s this month and best combo. */
export async function highScores(tz = 0, now = Date.now()) {
  const d = new Date(now - tz * 60e3), monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) + tz * 60e3;
  const people = await q('select id, name, avatar, color from profiles order by id');
  const rows = await q(`select p.profile_id, p.updated_at, i.kind, i.show_id from progress p join items i on i.id = p.item_id
      where p.watched and i.kind in ('movie','episode')`);
  return people.map((pr) => {
    const mine = rows.filter((r) => r.profile_id === pr.id);
    return { id: pr.id, name: pr.name, initials: initialsOf(pr.name), avatar: pr.avatar, color: pr.color,
      month: mine.filter((r) => new Date(r.updated_at).getTime() >= monthStart).length, kos: mine.length,
      combo: bestCombo(mine.filter((r) => r.kind === 'episode').map((r) => ({ show: r.show_id, at: r.updated_at }))) };
  }).sort((a, b) => b.month - a.month || b.combo - a.combo || b.kos - a.kos);
}
export const initialsOf = (name) => {
  const w = String(name || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w.map((x) => x[0]).join('') : w[0] || '???').slice(0, 3).padEnd(3, w.length > 1 ? '' : '.').slice(0, 3);
};

// ---------- weekly challenges ----------
/** The week a time falls in (Monday to Sunday, the viewer's own clock): its number since 1970 and when it starts and ends. */
export function weekOf(now = Date.now(), tz = 0) {
  const local = now - tz * 60e3, day = Math.floor(local / DAY), monday = day - ((day + 3) % 7); // 1 Jan 1970 was a Thursday
  return { n: Math.floor((monday + 3) / 7), start: monday * DAY + tz * 60e3, end: (monday + 7) * DAY + tz * 60e3 };
}
const DECADES = [1980, 1990, 2000, 2010];
/** This week's three challenges, the same for everyone, with this profile's progress on each. */
export async function weeklyChallenges(profile, tz = 0, now = Date.now()) {
  const wk = weekOf(now, tz);
  const genres = (await q(`select g, count(*)::int as n from items, unnest(genres) g where kind = 'movie' group by g having count(*) >= 3 order by n desc, g limit 6`)).map((x) => x.g);
  const done = await q(`select i.id, i.kind, i.year, i.runtime_s, i.added_at, coalesce(nullif(i.genres, '{}'), s.genres, '{}') as genres, p.updated_at
      from progress p join items i on i.id = p.item_id left join items s on s.id = i.show_id
      where p.profile_id = $1 and p.watched and i.kind in ('movie','episode') and p.updated_at >= $2 and p.updated_at < $3`, [profile.id, new Date(wk.start), new Date(wk.end)]);
  const movies = done.filter((x) => x.kind === 'movie');
  const list = [];
  if (genres.length) {
    const g = genres[wk.n % genres.length];
    list.push({ id: `genre-${g}`, name: `Watch 3 ${g.toLowerCase()} movies`, target: 3, have: movies.filter((x) => (x.genres || []).includes(g)).length });
  }
  list.push({ id: 'episodes', name: 'Finish 5 episodes', target: 5, have: done.filter((x) => x.kind === 'episode').length });
  const third = wk.n % 3;
  if (third === 0) list.push({ id: 'long', name: 'Finish a movie over 2 hours', target: 1, have: movies.filter((x) => (x.runtime_s || 0) >= 7200).length });
  else if (third === 1) list.push({ id: 'fresh', name: 'Watch something added in the last 30 days', target: 1, have: done.filter((x) => now - new Date(x.added_at).getTime() < 30 * DAY).length });
  else { const dec = DECADES[wk.n % DECADES.length]; list.push({ id: `decade-${dec}`, name: `Watch a movie from the ${dec}s`, target: 1, have: movies.filter((x) => x.year >= dec && x.year < dec + 10).length }); }
  for (const c of list) { c.have = Math.min(c.have, c.target); c.done = c.have >= c.target; }
  // A finished challenge is kept as a trophy (once per week and challenge), which unlocks the Weekly champion badge.
  const fresh = list.filter((c) => c.done);
  if (fresh.length) {
    const all = (await getSetting('arcadeTrophies', {})) || {}, mine = all[profile.id] || [];
    const add = fresh.filter((c) => !mine.some((t) => t.week === wk.n && t.id === c.id)).map((c) => ({ week: wk.n, id: c.id, name: c.name }));
    if (add.length) { all[profile.id] = [...mine, ...add].slice(-200); await setSetting('arcadeTrophies', all); }
  }
  return { week: wk.n, ends: wk.end, challenges: list };
}

// ---------- new episodes of shows on your roster ----------
/** Episodes added after `after` (ms) to shows this profile has on My List or has started. */
export async function newMoves(profile, after) {
  if (!after) return [];
  return q(`select e.id, e.title, e.season_no, e.episode_no, e.added_at, s.id as show_id, s.title as show_title, s.backdrop, s.poster
      from items e join items s on s.id = e.show_id
      where e.kind = 'episode' and e.added_at > $2 and coalesce(e.season_no, 0) > 0
        and (exists (select 1 from mylist m where m.profile_id = $1 and m.item_id = s.id)
          or exists (select 1 from progress pp join items x on x.id = pp.item_id where pp.profile_id = $1 and x.show_id = s.id))
        and not exists (select 1 from progress pp where pp.profile_id = $1 and pp.item_id = e.id)
      order by e.added_at desc limit 5`, [profile.id, new Date(after)]);
}

export function routes(r) {
  r.get('/api/arcade/card', async ({ profile, query }) => playerCard(profile, Math.max(-840, Math.min(840, +query.tz || 0))));

  // The newest movie or show, and whether it came in after `after` (a time in ms the device last saw).
  r.get('/api/arcade/challenger', async ({ profile, query }) => {
    const row = await q1(`select ${SEL}, exists (select 1 from progress pp join items e on e.id = pp.item_id where pp.profile_id = $1 and (e.id = i.id or e.show_id = i.id)) as started
        ${FROM} where i.kind in ('movie','show') and i.matched order by i.added_at desc, i.id desc limit 1`, [profile.id]);
    if (!row) return { latest: 0, item: null };
    const latest = new Date(row.added_at).getTime(), after = +query.after || 0;
    const fresh = after > 0 && latest > after && !row.started; // someone who has started it already knows it's here
    return { latest, item: fresh ? { ...card(row), backdrop: img(row.backdrop, 'w1280') || card(row).backdrop } : null };
  });

  // The sign-in screen's moment after signing in: what this profile is about to pick up.
  // The Studio's sign-in preview: the same fighter stats the sign-in page gets.
  r.get('/api/studio/fighters', async ({ query }) => {
    const ids = (await q('select id from profiles order by id')).map((p) => p.id);
    const all = query?.all === '1'; // the preview asks for what the look being edited says
    return { fighters: ids.length ? await fighterCards(ids, { revealAll: all }) : {} };
  }, { admin: true });
  r.get('/api/arcade/nextfight', async ({ profile }) => ({ fight: await nextFight(profile.id) }));
  r.get('/api/arcade/scores', async ({ query }) => ({ scores: await highScores(Math.max(-840, Math.min(840, +query.tz || 0))) }));
  r.get('/api/arcade/challenges', async ({ profile, query }) => weeklyChallenges(profile, Math.max(-840, Math.min(840, +query.tz || 0))));
  // Change character: the profiles to choose between, when the sign-in screen lists them too.
  r.get('/api/arcade/roster', async ({ profile }) => {
    if (!(await getSetting('showProfilesOnLogin', true))) return { profiles: [] };
    return { profiles: (await q('select id, name, avatar, color from profiles order by id')).map((p) => ({ ...p, me: p.id === profile.id })) };
  });
  r.get('/api/arcade/unlocked', async ({ profile, query }) => {
    const latest = (await q1(`select max(added_at) as t from items where kind = 'episode'`))?.t;
    const items = await newMoves(profile, +query.after || 0);
    return { latest: latest ? new Date(latest).getTime() : 0, items: items.map((x) => ({ id: x.id, title: x.title, season: x.season_no, episode: x.episode_no, show: { id: x.show_id, title: x.show_title }, backdrop: img(x.backdrop, 'w780') || img(x.poster, 'w342') })) };
  });

  // Training Mode: titles not watched yet that have a trailer, a fresh handful each time.
  r.get('/api/arcade/training', async ({ profile }) => {
    const rows = await q(`select ${SEL} ${FROM} where i.kind in ('movie','show') and i.trailer is not null and i.trailer <> '' and not coalesce(p.watched, false)
        order by random() limit 20`, [profile.id]);
    return { items: rows.map((x) => ({ ...card(x), trailer: x.trailer })) };
  });
}
