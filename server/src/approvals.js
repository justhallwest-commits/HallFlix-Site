// Approvals: new titles wait in Studio → Approvals until an admin approves them, so nothing that a scan picks up reaches
// members by accident. The gate itself lives in guard.js (pending items are hidden like a parental-control block, for every
// profile except admins). This file holds the admin queue, the approve actions and the on/off switch.
import { q, getSetting, setSetting } from './db.js';
import { readJson, HttpError } from './http.js';
import { img } from './catalog.js';
import * as guard from './guard.js';

/** Kinds that wait for approval. Books, comics, pre-rolls and playlists are not gated. */
export const GATED = ['movie', 'show', 'season', 'episode', 'album', 'track'];
/** Kinds the queue lists: the things an admin decides on. Seasons follow their show; a new episode or track of an approved show or album appears here on its own. */
const QUEUE = ['movie', 'show', 'album', 'episode', 'track'];

export async function required() {
  const s = await getSetting('approvals', null);
  return s?.required !== false; // on unless an admin has switched it off
}

export async function status() {
  const rows = await q(`select i.id, i.kind, i.title, i.year, i.poster, i.season_no, i.episode_no, i.added_at, i.show_id,
      l.name as library, s.title as show_title, s.kind as show_kind, s.approved as show_approved,
      (select count(*)::int from items c where c.show_id = i.id and c.kind = 'episode') as episodes,
      (select count(*)::int from items c where c.parent_id = i.id and c.kind = 'track') as tracks
    from items i join libraries l on l.id = i.library_id left join items s on s.id = i.show_id
    where i.approved = false and i.kind = any($1::text[])
      and (s.id is null or s.kind <> all($2::text[]) or s.approved = true)
    order by i.added_at desc, i.id desc limit 2000`, [QUEUE, ['show', 'album']]);
  const counts = await q(`select i.kind, count(*)::int as n from items i left join items s on s.id = i.show_id
    where i.approved = false and i.kind = any($1::text[])
      and (s.id is null or s.kind <> all($2::text[]) or s.approved = true) group by i.kind`, [QUEUE, ['show', 'album']]);
  return {
    required: await required(),
    total: counts.reduce((n, c) => n + c.n, 0),
    counts: Object.fromEntries(counts.map((c) => [c.kind, c.n])),
    pending: rows.map((r) => ({
      id: r.id, kind: r.kind, title: r.title, year: r.year, library: r.library, added_at: r.added_at,
      season_no: r.season_no, episode_no: r.episode_no, show_title: r.show_title,
      episodes: r.episodes, tracks: r.tracks, poster: img(r.poster, 'w154'),
    })),
  };
}

/** Approve items and everything under them (a show's seasons and episodes, an album's tracks). Returns how many changed. */
export async function approve(ids) {
  const list = [...new Set((ids || []).map(Number).filter((x) => Number.isInteger(x) && x > 0))];
  if (!list.length) return 0;
  const n = await q(`with changed as (
      update items set approved = true
      where approved = false and kind = any($2::text[]) and (id = any($1::bigint[]) or show_id = any($1::bigint[]) or parent_id = any($1::bigint[]))
      returning id)
    select count(*)::int as n from changed`, [list, GATED]);
  // An episode's season comes with it, so the season isn't left behind.
  await q(`update items set approved = true where approved = false and kind = 'season'
    and id in (select parent_id from items where id = any($1::bigint[]) and kind = 'episode')`, [list]);
  guard.changed();
  return n[0]?.n || 0;
}

export function routes(r) {
  const admin = { admin: true };
  r.get('/api/studio/approvals', async () => status(), admin);
  // Turn the gate on or off. Switching it off approves everything still waiting, so nothing vanishes from the site.
  r.put('/api/studio/approvals/required', async ({ req }) => {
    const b = await readJson(req);
    const on = b.required !== false;
    let released = 0;
    if (!on) {
      released = (await q(`with changed as (update items set approved = true where approved = false and kind = any($1::text[]) returning id) select count(*)::int as n from changed`, [GATED]))[0].n;
    }
    await setSetting('approvals', { required: on });
    guard.changed();
    return { ok: true, required: on, released };
  }, admin);
  // Approve the chosen ids (rows from the queue), or everything waiting when all is true, optionally limited to one kind or library.
  r.post('/api/studio/approvals/approve', async ({ req }) => {
    const b = await readJson(req);
    if (b.all) {
      const kind = b.kind && QUEUE.includes(b.kind) ? b.kind : null;
      const library = Number.isInteger(+b.library) && +b.library > 0 ? +b.library : null;
      const ids = (await q(`select i.id from items i left join items s on s.id = i.show_id
        where i.approved = false and i.kind = any($1::text[]) and ($2::text is null or i.kind = $2) and ($3::int is null or i.library_id = $3)
          and (s.id is null or s.kind <> all($4::text[]) or s.approved = true)`, [QUEUE, kind, library, ['show', 'album']])).map((x) => x.id);
      return { ok: true, approved: await approve(ids) };
    }
    if (!Array.isArray(b.ids) || !b.ids.length) throw new HttpError(400, 'Choose something to approve first');
    return { ok: true, approved: await approve(b.ids) };
  }, admin);
}
