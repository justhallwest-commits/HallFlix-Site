// Which pre-roll tags a movie, show or episode carries, seen and changed on the title itself (admins). These are the
// title's ordinary tags that some clip also has: the "shared tags" rule plays that clip before the title.
import { q, q1 } from './db.js';
import { HttpError, readJson } from './http.js';
import { setField } from './meta.js';
import * as prerolls from './prerolls.js';

const admin = { admin: true };
const low = (t) => String(t).trim().toLowerCase();
const KINDS = ['movie', 'show', 'episode'];

async function known() {
  const clips = await prerolls.loadClips('order by i.sort_title');
  return { clips, set: new Set(clips.flatMap((c) => c.tags)) };
}
const mine = (tags, set) => [...new Set((tags || []).map(low))].filter((t) => set.has(t)).sort();

async function describe(id) {
  const it = await q1(`select i.id, i.kind, i.title, i.tags, i.season_no, i.episode_no, i.show_id, s.title as show_title, s.tags as show_tags from items i left join items s on s.id = i.show_id where i.id = $1`, [id]);
  if (!it || !KINDS.includes(it.kind)) throw new HttpError(404, 'Pre-roll tags go on movies, shows and episodes');
  const { clips, set } = await known(), s = await prerolls.settings();
  const clip = (c) => ({ id: c.id, title: c.title, seconds: Math.round(c.runtime_s || 0), off: !!c.extra?.off || undefined });
  const out = {
    id: it.id, kind: it.kind, title: it.kind === 'episode' ? `${it.show_title} · S${it.season_no} E${it.episode_no} · ${it.title}` : it.title,
    tags: mine(it.tags, set), inherited: it.kind === 'episode' ? mine(it.show_tags, set) : [],
    groups: [...set].sort().map((tag) => ({ tag, clips: clips.filter((c) => c.tags.includes(tag)).map(clip) })),
    untagged: clips.filter((c) => !c.tags.length).map(clip),
    on: s.enabled !== false && s.tagMatch !== false, plays: Math.min(s.max ?? 2, s.tagMatchCount || 1),
  };
  if (it.kind === 'show') out.episodes = Object.fromEntries((await q(`select id, tags from items where show_id = $1 and kind = 'episode' and cardinality(tags) > 0`, [it.id])).map((e) => [e.id, mine(e.tags, set)]).filter(([, t]) => t.length));
  return out;
}

export function routes(r) {
  // Every movie and show that has one, for the labels on the library pages.
  r.get('/api/studio/prerolls/title-tags', async () => {
    const { set } = await known();
    const rows = set.size ? await q(`select id, tags from items where kind in ('movie','show') and exists (select 1 from unnest(tags) t where lower(trim(t)) = any($1::text[]))`, [[...set]]) : [];
    return { known: [...set].sort(), tags: Object.fromEntries(rows.map((x) => [x.id, mine(x.tags, set)])) };
  }, admin);
  r.get('/api/studio/prerolls/title/:id', async ({ params }) => describe(params.id), admin);
  // Choose its pre-rolls: `tags` is the full list wanted, `clips` are clips with no tag yet (each gets one of its own,
  // named after the clip, so it can be matched). Other tags on the title stay. Saved as an undoable metadata edit.
  r.put('/api/studio/prerolls/title/:id', async ({ req, params }) => {
    const b = await readJson(req);
    const it = await q1('select id, kind, title, tags from items where id = $1', [params.id]);
    if (!it || !KINDS.includes(it.kind)) throw new HttpError(404, 'Pre-roll tags go on movies, shows and episodes');
    const { clips, set } = await known();
    const want = new Set((b.tags || []).map(low).filter((t) => set.has(t)));
    for (const c of clips.filter((x) => !x.tags.length && (b.clips || []).map(Number).includes(x.id))) {
      const tag = prerolls.cleanTag(c.title);
      await q('insert into preroll_tags (clip_id, tag) values ($1,$2) on conflict do nothing', [c.id, tag]);
      want.add(tag);
    }
    const kept = (it.tags || []).filter((t) => !set.has(low(t)) || want.has(low(t))), have = new Set(kept.map(low));
    const next = [...kept, ...[...want].filter((t) => !have.has(t))];
    const same = next.length === (it.tags || []).length && next.every((t, i) => t === it.tags[i]);
    const saved = same ? null : await setField([it.id], 'tags', next, `Changed the pre-rolls for ${it.title}`);
    return { ...(await describe(it.id)), saved: saved?.id || null };
  }, admin);
}
