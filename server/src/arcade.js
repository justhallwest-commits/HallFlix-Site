// Arcade mode (Studio → Appearance → HallFlix Modes → Arcade): the numbers behind the player card and its unlocks,
// the newest arrival for "Here comes a new challenger", the Training Mode row, and the main genre and streak shown on
// the sign-in screen's profile cards. Everything is worked out from what each profile has watched; nothing new is
// recorded. Progress keeps one row per title (when it was last watched), so combos and streaks are read from those.
import { q, q1 } from './db.js';
import { card, SEL, FROM, img } from './catalog.js';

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

  // Training Mode: titles not watched yet that have a trailer, a fresh handful each time.
  r.get('/api/arcade/training', async ({ profile }) => {
    const rows = await q(`select ${SEL} ${FROM} where i.kind in ('movie','show') and i.trailer is not null and i.trailer <> '' and not coalesce(p.watched, false)
        order by random() limit 20`, [profile.id]);
    return { items: rows.map((x) => ({ ...card(x), trailer: x.trailer })) };
  });
}
