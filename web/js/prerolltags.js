// The pre-roll tags of a movie, show or episode, shown on it (admins): a label on library posters, a line on the title's
// page and one on each episode. Pressing any of them opens a box to pick from every pre-roll there is.
import { $, $$, api, html, raw, icons, toast, emit, on, fmtTime } from './core.js';
import { canEdit, saved } from './edit.js';

const CLAP = raw('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 10l-.7-3.2L18.8 3.5l.7 3.2z"/><path d="M8.5 5.7l2 3M13.5 4.6l2 3"/></svg>');
const VIDEO = new Set(['movie', 'show']);
const shown = () => { try { return localStorage.getItem('hf_prtags') !== 'off'; } catch { return true; } };

let map = null, known = new Set(), loading = null; // title id -> its pre-roll tags
const load = () => (loading ||= api('GET', '/api/studio/prerolls/title-tags').then((r) => { map = new Map(Object.entries(r.tags).map(([id, t]) => [+id, t])); known = new Set(r.known); paint(); }).catch(() => { loading = null; }));
const label = (tags) => (tags?.length ? `${tags[0]}${tags.length > 1 ? ` +${tags.length - 1}` : ''}` : 'None');
const inner = (tags) => html`${CLAP}<span>${label(tags)}</span>`;

/** On a poster. Only shown on library pages (and the hover preview), and only while the switch there is on. */
export function chip(it) {
  if (!VIDEO.has(it.kind) || !canEdit()) return '';
  load();
  const t = map?.get(+it.id);
  return html`<button class="pr-chip ${t?.length ? 'has' : ''} ${map ? '' : 'wait'}" data-pr="${it.id}" tabindex="-1" title="${t?.length ? `Pre-rolls: ${t.join(', ')}` : 'No pre-roll. Click to choose'}">${inner(t)}</button>`;
}
function paint(only) {
  if (!map) return;
  for (const b of $$(only ? `.pr-chip[data-pr="${only}"]` : '.pr-chip')) {
    const t = map.get(+b.dataset.pr);
    b.classList.toggle('has', !!t?.length); b.classList.remove('wait');
    b.title = t?.length ? `Pre-rolls: ${t.join(', ')}` : 'No pre-roll. Click to choose'; b.innerHTML = String(inner(t));
  }
}
/** The switch beside a video library's name. */
export const toggle = (lib) => (canEdit() && ['movies', 'shows'].includes(lib?.kind) ? html`<button class="btn round pr-toggle ${shown() ? 'on' : ''}" data-prtoggle aria-pressed="${shown()}" aria-label="Show pre-roll tags on posters" title="Show pre-roll tags on posters">${CLAP}</button>` : '');

/** The line on a title's page. */
export const line = (d) => (VIDEO.has(d.kind) && canEdit() ? html`<div class="pr-line" data-prline><b>${CLAP} Pre-rolls</b><span class="pr-vals muted">…</span><button class="btn sm" data-pr="${d.id}">Choose</button></div>` : '');
let cur = null; // the title that is open
export async function fill(o, d) {
  cur = d;
  const el = $('[data-prline]', o); if (!el) return;
  let r; try { r = await api('GET', `/api/studio/prerolls/title/${d.id}`); } catch { el.remove(); return; }
  if (!el.isConnected) return;
  const clips = (t) => r.groups.find((g) => g.tag === t)?.clips.map((c) => c.title).join(', ');
  $('.pr-vals', el).classList.toggle('muted', !r.tags.length);
  $('.pr-vals', el).innerHTML = String(html`${r.tags.length ? r.tags.map((t) => html`<button class="pr-tag on" data-pr="${d.id}" title="Plays: ${clips(t)}">${t}</button>`) : 'None'}${r.on ? '' : html` <small>Shared tags are off in Studio → Pre-rolls</small>`}`);
  $('.btn', el).textContent = r.tags.length ? 'Change' : 'Choose';
  if (r.episodes) { d.prEpisodes = r.episodes; d.prShow = r.tags; fillEpisodes(o, d); }
}
/** On an episode: its own, else what it gets from the show. */
export const episode = (e) => (canEdit() ? html`<button class="pr-ep" data-pr="${e.id}" hidden></button>` : '');
export function fillEpisodes(o, d) {
  if (!d.prEpisodes) return;
  for (const b of $$('.pr-ep', o)) {
    const own = (d.prEpisodes[b.dataset.pr] || []).filter((t) => !d.prShow.includes(t));
    b.hidden = false; b.classList.toggle('has', !!own.length);
    b.innerHTML = String(html`${CLAP}<span>${own.length ? own.join(', ') : ''}${d.prShow.length ? html`${own.length ? ' · ' : ''}<small>From the show: ${d.prShow.join(', ')}</small>` : own.length ? '' : 'None'}</span>`);
    b.title = 'Choose this episode’s pre-rolls';
  }
}

let open = false;
/** The box: every pre-roll tag with its clips, ticked when this title has it. */
export async function choose(id) {
  if (open || !canEdit()) return;
  open = true;
  const back = document.activeElement;
  let r; try { r = await api('GET', `/api/studio/prerolls/title/${id}`); } catch (e) { open = false; toast(e.message); return; }
  const box = document.createElement('div');
  box.className = 'confirm editor pr-box';
  const pick = new Set(r.tags), solo = new Set();
  const still = (c) => html`<span class="pr-still"><img src="/api/studio/prerolls/clips/${c.id}/still.jpg" alt="" loading="lazy" onerror="this.remove()"><button type="button" data-watch="${c.id}" aria-label="Watch ${c.title}" title="Watch ${c.title}">${icons.play}</button></span>`;
  const names = (cs) => { const t = cs.slice(0, 3).map((c) => `${c.title}${c.off ? ' (off)' : ''}`).join(', '); return cs.length > 3 ? `${t} and ${cs.length - 3} more` : t; };
  const row = (key, val, title, cs, on, locked) => html`<div class="pr-row ${on ? 'on' : ''}" data-find="${`${title} ${cs.map((c) => c.title).join(' ')}`.toLowerCase()}">${still(cs[0])}
    <label><input type="checkbox" data-${key}="${val}" ${on ? raw('checked') : ''} ${locked ? raw('disabled') : ''}><span><b>${title}</b><small>${locked ? 'From the show · ' : ''}${key === 'tag' ? names(cs) : fmtTime(cs[0].seconds)}</small></span></label></div>`;
  const total = r.groups.length + r.untagged.length;
  box.innerHTML = String(html`<form class="panel" role="dialog" aria-modal="true" aria-labelledby="pr-h">
    <h2 id="pr-h">Pre-rolls<small>${r.title}</small></h2>
    <div class="ed-body">
      ${total > 8 ? html`<input type="search" data-q placeholder="Find a pre-roll" aria-label="Find a pre-roll" autocomplete="off">` : ''}
      ${total ? '' : html`<p>There are no pre-roll clips yet. Add some in Studio → Pre-rolls → Clips.</p>`}
      <video class="pr-watch" controls playsinline hidden></video>
      ${r.groups.length ? html`<div class="pr-list">${r.groups.map((g) => row('tag', g.tag, g.tag, g.clips, pick.has(g.tag) || r.inherited.includes(g.tag), r.inherited.includes(g.tag) && !pick.has(g.tag)))}</div>` : ''}
      ${r.untagged.length ? html`<h3>Clips without a tag</h3><p class="ed-note pr-note">Picking one gives it a tag with its own name, so it stops being an everyday clip.</p><div class="pr-list">${r.untagged.map((c) => row('clip', c.id, c.title, [c], false))}</div>` : ''}
      <p class="ed-note">${r.on ? `${r.kind === 'show' ? 'These play before every episode. ' : ''}${r.plays === 1 ? 'One clip plays each time. With several ticked, the tag used on the fewest titles goes first.' : `Up to ${r.plays} clips play each time.`}` : 'Shared tags are off, so these won’t play yet. Turn them on in Studio → Pre-rolls → General.'}</p></div>
    <p class="ed-err" role="alert" hidden></p>
    <div class="actions"><button type="button" class="btn pr-clear" data-none>None</button><button type="button" class="btn" data-x>Cancel</button><button class="btn primary" data-save>Save</button></div></form>`);
  const close = () => { box.remove(); open = false; removeEventListener('hashchange', close); if (back?.isConnected) back.focus({ preventScroll: true }); };
  const apply = (x) => { map?.set(x.id, x.tags); for (const t of x.groups) known.add(t.tag); paint(x.id); emit('prerolltags', x); };
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('[data-save]', box); b.disabled = true;
    try {
      const x = await api('PUT', `/api/studio/prerolls/title/${id}`, { tags: [...pick], clips: [...solo] });
      close(); apply(x);
      if (x.saved) saved(x.saved, async () => apply(await api('GET', `/api/studio/prerolls/title/${id}`)));
    } catch (err) { const p = $('.ed-err', box); p.textContent = err.message; p.hidden = false; b.disabled = false; }
  });
  box.addEventListener('change', (e) => {
    const i = e.target; if (!i.matches('[type=checkbox]')) return;
    const set = i.dataset.tag != null ? pick : solo, v = i.dataset.tag ?? +i.dataset.clip;
    i.checked ? set.add(v) : set.delete(v); i.closest('.pr-row').classList.toggle('on', i.checked);
  });
  box.addEventListener('input', (e) => { if (e.target.matches('[data-q]')) { const q = e.target.value.trim().toLowerCase(); for (const x of $$('.pr-row', box)) x.hidden = !!q && !x.dataset.find.includes(q); } });
  box.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === box || e.target.closest('[data-x]')) return close();
    if (e.target.closest('[data-none]')) { pick.clear(); solo.clear(); for (const i of $$('[type=checkbox]:not(:disabled)', box)) { i.checked = false; i.closest('.pr-row').classList.remove('on'); } return; }
    const w = e.target.closest('[data-watch]');
    if (w) { const v = $('.pr-watch', box); v.hidden = false; v.src = `/api/file/${w.dataset.watch}`; v.play().catch(() => {}); v.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  });
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Enter' && e.target.matches('[type=search]')) e.preventDefault();
    if (e.key === 'Tab') {
      const all = $$('button, input, video:not([hidden])', box).filter((x) => x.offsetParent && !x.disabled), edge = e.shiftKey ? all[0] : all.at(-1);
      if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0]).focus(); }
    }
  });
  addEventListener('hashchange', close);
  document.body.append(box);
  $('[type=checkbox]:not(:disabled), [data-x]', box)?.focus({ preventScroll: true });
}

export function init() {
  document.body.classList.toggle('pr-hide', !shown());
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-pr]');
    if (b) { e.preventDefault(); e.stopPropagation(); choose(+b.dataset.pr); return; }
    const t = e.target.closest?.('[data-prtoggle]');
    if (t) {
      const now = !shown(); try { localStorage.setItem('hf_prtags', now ? 'on' : 'off'); } catch { /* this visit only */ }
      document.body.classList.toggle('pr-hide', !now); t.classList.toggle('on', now); t.setAttribute('aria-pressed', String(now));
      toast(now ? 'Pre-roll tags shown on posters' : 'Pre-roll tags hidden on posters', 1600);
    }
  }, true);
  // Changed for the title that's open, or one of its episodes: its line and episodes follow.
  on('prerolltags', () => { const o = $('#overlay'); if (cur && $('[data-prline]', o)) fill(o, cur); });
  on('edited', ({ id, values }) => { if (map) { const t = [...new Set((values.tags || []).map((x) => x.trim().toLowerCase()))].filter((x) => known.has(x)).sort(); map.set(id, t); paint(id); } });
}
