// "Edit details" on the site itself (admins): change a title, genres, tags and the rest from the movie, show, episode,
// song, album, book or comic, without opening the Studio. Saves through the Studio's metadata editor, so changes are
// kept through rescans and appear in its History, where they can be undone.
import { $, $$, api, html, raw, state, toast, emit, on, isTV } from './core.js';
import * as prerollTags from './prerolltags.js';
import { findMatch } from './matchbox.js';

export const canEdit = () => !!state.profile?.admin && !state.preview && !isTV();
export const PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/><path d="M14.5 7.5l3 3"/></svg>';
/** A round Edit button for a title's row of buttons. */
export const button = (id, label = 'Edit details') => (canEdit() ? html`<button class="btn round edit-btn" data-edit="${id}" aria-label="${label}" title="${label}">${raw(PENCIL)}</button>` : '');

/** The pencil in the corner of a card, for a mouse (on a phone, open the title and press Edit). */
export const onCard = (it) => html`<button class="card-edit" data-edit="${it.id}" tabindex="-1" aria-label="Edit ${it.title}" title="Edit details">${raw(PENCIL)}</button>`;

// What each kind shows: the everyday fields, then the ones behind "More details". Names follow the kind.
const VIDEO = [['title', 'year', 'rating', 'score', 'genres', 'tags', 'studios', 'overview', 'tagline'], ['sort_title', 'premiered', 'tmdb_id']];
const PRINT = [['title', 'author', 'year', 'genres', 'tags', 'studios', 'overview'], ['sort_title', 'rating', 'score', 'premiered']];
const LAYOUT = {
  movie: VIDEO, show: VIDEO,
  season: [['title', 'overview', 'tags'], ['sort_title', 'premiered', 'rating']],
  episode: [['title', 'overview', 'premiered', 'score', 'tags'], ['sort_title', 'rating', 'genres']],
  book: PRINT, series: PRINT, comic: PRINT,
  album: [['title', 'author', 'year', 'genres', 'tags'], ['sort_title', 'studios', 'premiered', 'rating']],
  artist: [['title', 'genres', 'tags'], ['sort_title']],
  track: [['title', 'author', 'year', 'genres', 'tags'], ['sort_title', 'rating']],
};
const NAMES = { movie: 'movie', show: 'show', season: 'season', episode: 'episode', book: 'book', series: 'comic series', comic: 'issue', album: 'album', artist: 'artist', track: 'song' };
const LABEL = { title: 'Name', year: 'Year', rating: 'Parental rating', score: 'Score (0 to 10)', genres: 'Genres', tags: 'Tags', overview: 'Description', tagline: 'Tagline', sort_title: 'Name for sorting', premiered: 'Release date', tmdb_id: 'TMDb number' };
const labelFor = (f, kind) => (f === 'studios' ? { show: 'Networks', book: 'Publisher', series: 'Publisher', comic: 'Publisher', album: 'Label' }[kind] || 'Studios'
  : f === 'author' ? { series: 'Writer', comic: 'Writer', book: 'Author' }[kind] || 'Artist' : LABEL[f]);
const LISTS = new Set(['genres', 'tags', 'studios']);
const NUMBERS = { year: 'inputmode="numeric" maxlength="4"', score: 'inputmode="decimal" maxlength="4"', tmdb_id: 'inputmode="numeric" maxlength="9"' };
const plain = (v) => (v == null ? '' : String(v));
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

let words = null; // genres, tags, studios and ratings in use, offered while typing
const loadWords = () => (words ||= api('GET', '/api/studio/meta/catalog').catch(() => { words = null; return {}; }));

let openBox = null;
const LINKED = new Set(['movie', 'show', 'season', 'episode']); // the kinds TMDb fills in
/** Open the editor for one item. onChange(values) runs after a save and after an undo. */
export async function editDetails(id, onChange) {
  if (openBox || !canEdit()) return;
  const back = document.activeElement;
  const box = openBox = document.createElement('div');
  box.className = 'confirm editor';
  let d;
  try { d = await api('GET', `/api/studio/meta/item/${id}`); } catch (e) { openBox = null; toast(e.message); return; }
  const kind = d.kind, was = d.values, locked = new Set(d.locked), flip = new Map(); // flip: a lock pressed here -> what it should be
  const lockBtn = (f) => { const on = flip.get(f) ?? locked.has(f); return html`<button type="button" class="ed-lock ${on ? 'on' : ''}" data-lock="${f}" aria-pressed="${on}" title="${on ? 'Yours: HallFlix never changes it. Press to let it update again' : 'HallFlix can update this. Press to lock it as it is'}">${on ? '🔒 Locked' : 'Lock'}</button>`; };
  const lists = Object.fromEntries([...LISTS].map((f) => [f, [...(was[f] || [])]]));
  const [main, more] = LAYOUT[kind] || [['title', 'genres', 'tags', 'overview'], ['sort_title']];

  const chips = (f) => html`${lists[f].map((v, i) => html`<span class="ed-chip">${v}<button type="button" data-drop="${f}:${i}" aria-label="Remove ${v}">×</button></span>`)}`;
  const field = (f) => {
    const name = labelFor(f, kind), v = plain(was[f]);
    const input = LISTS.has(f) ? html`<div class="ed-chips" data-list="${f}"><span class="ed-vals">${chips(f)}</span><input id="ed-${f}" data-add="${f}" autocomplete="off" placeholder="Add, then press Enter" enterkeyhint="done"></div><div class="ed-sug" data-sug="${f}" hidden></div>`
      : f === 'overview' ? html`<textarea id="ed-${f}" data-f="${f}" rows="5">${v}</textarea>`
      : f === 'premiered' ? html`<input id="ed-${f}" type="date" data-f="${f}" value="${v}">`
      : html`<input id="ed-${f}" type="text" data-f="${f}" value="${v}" autocomplete="off" ${raw(NUMBERS[f] || '')}>${f === 'rating' ? html`<div class="ed-sug" data-sug="rating" hidden></div>` : ''}`;
    return html`<div class="ed-f f-${f}"><div class="ed-l"><label for="ed-${f}">${name}</label>${f === 'tmdb_id' || !LINKED.has(kind) && !locked.has(f) ? '' : lockBtn(f)}</div>${input}
      ${f === 'tags' ? html`<small>Tags can also pick pre-rolls and parental controls.</small>${['movie', 'show', 'episode'].includes(kind) ? html`<div class="ed-pre" hidden><b>Pre-rolls</b><div data-pre></div></div>` : ''}` : f === 'tmdb_id' ? html`<small>Wrong match? Type the right number, or use “Change the match” above.</small>` : ''}</div>`;
  };
  box.innerHTML = String(html`<form class="panel" role="dialog" aria-modal="true" aria-labelledby="ed-h" novalidate>
    <h2 id="ed-h">Edit ${NAMES[kind] || 'details'}<small>${[d.series, was.title, d.library].filter(Boolean).join(' · ')}</small></h2>
    <div class="ed-body">${d.link ? html`<div class="ed-link ${d.link.on || d.link.alone ? '' : 'off'}"><span>${d.link.on ? 'Linked to TMDb for its details' : d.link.alone ? 'Not linked, on purpose' : 'Not linked to anything'}</span><button type="button" class="btn sm" data-match>${d.link.on ? 'Change the match' : 'Find a match'}</button></div>` : ''}
      <div class="ed-grid">${main.map(field)}</div>
      ${LINKED.has(kind) && kind !== 'season' ? html`<div class="ed-pics">${(kind === 'episode' ? [['backdrop', 'Picture']] : [['poster', 'Poster'], ['backdrop', 'Backdrop'], ['logo', 'Logo']]).map(([f, n]) => html`<figure><span class="im">${d.pictures?.[f] ? html`<img src="${d.pictures[f]}" alt="" onerror="this.remove()">` : ''}</span><figcaption>${n}${d.pictures?.[f] ? lockBtn(f) : ''}</figcaption></figure>`)}</div>` : ''}
      <details><summary>More details</summary><div class="ed-grid">${more.map(field)}</div></details>
      <p class="ed-note">Anything you change is kept. The rest follows TMDb when HallFlix updates. Pictures you choose are kept too.${['movie', 'show', 'episode', 'book', 'series', 'album', 'artist'].includes(kind) ? html` <a href="/studio/#artwork/item=${d.id}">Change its pictures in the Studio</a>` : ''}</p></div>
    <p class="ed-err" role="alert" hidden></p>
    <div class="actions"><button type="button" class="btn" data-x>Cancel</button><button class="btn primary" data-save>Save</button></div></form>`);

  const values = () => {
    const out = {};
    for (const f of [...main, ...more]) {
      if (LISTS.has(f)) { if (!sameList(lists[f], was[f] || [])) out[f] = lists[f]; continue; }
      const v = $(`[data-f="${f}"]`, box).value.trim();
      if (v !== plain(was[f]).trim()) out[f] = v;
    }
    return out;
  };
  const err = (text) => { const p = $('.ed-err', box); p.textContent = text; p.hidden = !text; };
  const add = (f, text) => {
    for (const v of String(text).split(/[,|]/).map((x) => x.trim()).filter(Boolean)) {
      if (lists[f].some((x) => x.toLowerCase() === v.toLowerCase())) continue;
      const known = (W[f] || []).find((x) => x.toLowerCase() === v.toLowerCase()); // "comedy" joins the existing "Comedy"
      lists[f].push(known || v);
    }
    paint(f);
  };
  const paint = (f) => { $(`[data-list="${f}"] .ed-vals`, box).innerHTML = String(chips(f)); if (f === 'tags') paintPre(); };
  // The pre-roll tags as switches: on puts the tag on this title, off takes it away.
  const paintPre = () => {
    const el = $('[data-pre]', box); if (!el || !W.pre?.length) return;
    const have = new Set(lists.tags.map((t) => t.toLowerCase()));
    el.parentElement.hidden = false;
    el.innerHTML = String(html`${W.pre.map((t) => html`<button type="button" class="pr-tag ${have.has(t) ? 'on' : ''}" data-pretag="${t}" aria-pressed="${have.has(t)}">${t}</button>`)}`);
  };
  let W = {};
  loadWords().then((w) => { W = { genres: w.genres || [], tags: [...new Set([...(w.tags || []), ...(w.prerollTags || []).map((t) => t?.tag ?? t?.name ?? t).filter((t) => typeof t === 'string')])], studios: w.studios || [], rating: w.ratings || [], pre: w.prerollTags || [] }; paintPre(); });
  const suggest = (f, text) => {
    const s = $(`[data-sug="${f}"]`, box); if (!s) return;
    const t = text.trim().toLowerCase(), have = new Set((lists[f] || []).map((x) => x.toLowerCase()));
    const hits = (W[f] || []).filter((x) => !have.has(x.toLowerCase()) && x.toLowerCase() !== t && (!t || x.toLowerCase().includes(t)))
      .sort((a, b) => b.toLowerCase().startsWith(t) - a.toLowerCase().startsWith(t)).slice(0, 8);
    s.innerHTML = String(html`${hits.map((h) => html`<button type="button" data-pick="${f}" data-v="${h}">${h}</button>`)}`);
    s.hidden = !hits.length;
  };
  const hideSug = (but) => { for (const s of $$('[data-sug]', box)) if (s.dataset.sug !== but) s.hidden = true; };
  const close = () => { box.remove(); openBox = null; removeEventListener('hashchange', close); if (back?.isConnected) back.focus({ preventScroll: true }); };
  const flips = () => [...flip].filter(([f, on]) => on !== locked.has(f));
  let warned = false;
  const leave = () => { // Closing with changes asks once
    if (warned || (!Object.keys(values()).length && !flips().length)) return close();
    warned = true; err('You have changes that aren’t saved.'); $('[data-x]', box).textContent = 'Discard changes';
  };
  const tell = async () => { // the item as it now is, for the page behind and for whoever opened this
    const now = await api('GET', `/api/studio/meta/item/${id}`).catch(() => null);
    if (!now) return;
    onChange?.(now.values); emit('edited', { id: +id, kind, values: now.values });
  };
  const save = async () => {
    for (const i of $$('[data-add]', box)) if (i.value.trim()) { add(i.dataset.add, i.value); i.value = ''; } // typed but not entered
    const v = values();
    if ('title' in v && !v.title) { err('It needs a name.'); $('[data-f="title"]', box).focus(); return; }
    const PIC = ['poster', 'backdrop', 'logo'];
    const free = flips().filter(([f]) => !(f in v) && !PIC.includes(f)).map(([field, on]) => ({ op: on ? 'lock' : 'unlock', field })), pics = flips().filter(([f]) => PIC.includes(f));
    if (!Object.keys(v).length && !free.length && !pics.length) return close();
    const b = $('[data-save]', box); b.disabled = true; b.textContent = 'Saving…';
    try {
      const r = Object.keys(v).length ? await api('POST', `/api/studio/meta/item/${id}`, { values: v }) : {};
      if (free.length) await api('POST', '/api/studio/meta/apply', { ids: [+id], ops: free, options: { lock: false } });
      if (pics.length) await api('POST', `/api/studio/match/${id}/pictures`, Object.fromEntries(pics));
      words = null; close(); await tell(); saved(r.saved?.id, tell);
    } catch (e) { err(e.message); b.disabled = false; b.textContent = 'Save'; }
  };
  box.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  box.addEventListener('click', (e) => {
    e.stopPropagation();
    const t = e.target, q = (s) => t.closest(s);
    if (t === box || q('[data-x]')) return leave();
    const drop = q('[data-drop]');
    if (drop) { const [f, i] = drop.dataset.drop.split(':'); lists[f].splice(+i, 1); paint(f); $(`[data-add="${f}"]`, box).focus(); return; }
    const pick = q('[data-pick]');
    if (pick) {
      const f = pick.dataset.pick, i = $(`#ed-${f}`, box);
      if (LISTS.has(f)) { add(f, pick.dataset.v); i.value = ''; i.focus(); suggest(f, ''); } else { i.value = pick.dataset.v; hideSug(); }
      return;
    }
    const pre = q('[data-pretag]');
    if (pre) { const t = pre.dataset.pretag, i = lists.tags.findIndex((x) => x.toLowerCase() === t); if (i < 0) lists.tags.push(t); else lists.tags.splice(i, 1); paint('tags'); $(`[data-pretag="${CSS.escape(t)}"]`, box)?.focus(); return; }
    const u = q('[data-lock]');
    if (u) { const f = u.dataset.lock, had = document.activeElement === u; flip.set(f, !(flip.get(f) ?? locked.has(f))); u.outerHTML = String(lockBtn(f)); if (had) $(`[data-lock="${f}"]`, box)?.focus(); return; }
    if (q('[data-match]')) {
      if (Object.keys(values()).length || flips().length) { err('Save your changes first, then change the match.'); return; }
      close(); findMatch(id, tell); return;
    }
    if (q('.ed-chips')) $('input', q('.ed-chips')).focus();
    if (!q('.ed-f')) hideSug();
  });
  box.addEventListener('focusin', (e) => { const f = e.target.dataset?.add || (e.target.dataset?.f === 'rating' && 'rating'); if (e.target.matches('input, textarea')) hideSug(f); if (f) suggest(f, f === 'rating' ? '' : e.target.value); });
  box.addEventListener('input', (e) => { err(''); if (warned) { warned = false; $('[data-x]', box).textContent = 'Cancel'; } const f = e.target.dataset.add || (e.target.dataset.f === 'rating' && 'rating'); if (f) suggest(f, e.target.value); });
  box.addEventListener('keydown', (e) => {
    e.stopPropagation(); // the page's own keys (player, music, search) stay out of it
    const f = e.target.dataset?.add;
    if (e.key === 'Escape') { e.preventDefault(); const s = $('[data-sug]:not([hidden])', box); if (s) hideSug(); else leave(); return; }
    if (f && (e.key === 'Enter' || e.key === ',') && e.target.value.trim()) { e.preventDefault(); add(f, e.target.value); e.target.value = ''; suggest(f, ''); return; }
    if (f && e.key === 'Enter') { e.preventDefault(); return; }
    if (f && e.key === 'Backspace' && !e.target.value && lists[f].length) { lists[f].pop(); paint(f); return; }
    if (e.key === 'Tab') { // stay inside the window
      const all = $$('button, input, textarea, summary, a[href]', box).filter((x) => x.offsetParent && !x.disabled);
      const edge = e.shiftKey ? all[0] : all.at(-1);
      if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0]).focus(); }
    }
  });
  addEventListener('hashchange', close);
  document.body.append(box);
  if (matchMedia('(hover: hover)').matches) $('[data-f="title"]', box).focus(); // no keyboard popping up on a phone
}

/** "Saved", with Undo for a few seconds. */
export function saved(historyId, after) {
  if (!historyId) { toast('Saved', 1600); return; }
  const el = document.createElement('div');
  el.className = 'toast ed-toast'; el.setAttribute('role', 'status');
  el.innerHTML = '<span>Saved</span><button type="button">Undo</button>';
  const gone = setTimeout(() => el.remove(), 8000);
  $('button', el).onclick = async () => {
    clearTimeout(gone); el.remove();
    try { await api('POST', `/api/studio/meta/history/${historyId}/undo`, {}); await after(); toast('Put back as it was', 1800); } catch (e) { toast(e.message); }
  };
  $('#toasts').append(el);
}

/** Cards and song rows already on the page show the new name without reloading (and losing your place). */
function patch({ id, kind, values: v }) {
  if (kind === 'episode' || kind === 'season') return; // their cards lead with the show's name
  for (const c of $$(`.card[data-id="${id}"]`)) {
    c.title = v.title;
    const l = $('.label', c), n = [...(l?.childNodes || [])].find((x) => x.nodeType === 3 && x.data.trim());
    if (n) n.data = v.title;
    const s = l && $('small', l);
    if (s && !c.classList.contains('wide') && (kind === 'movie' || kind === 'show')) s.textContent = [v.year, v.rating].filter(Boolean).join(' · ');
    if (s && kind === 'album') s.textContent = [v.author, v.year].filter(Boolean).join(' · ');
  }
  if (kind === 'track') for (const li of $$(`li[data-tid="${id}"]`)) { const b = $('.tt b', li); if (b) b.textContent = v.title; }
}

export function initEdit() {
  // Before the card's own link and the page's other clicks.
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-edit]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation(); for (const m of $$('.mmenu, .cx-menu')) m.remove();
    editDetails(+b.dataset.edit);
  }, true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-find-match]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const id = +b.dataset.findMatch;
    findMatch(id, async () => { const d = await api('GET', `/api/studio/meta/item/${id}`).catch(() => null); if (d) emit('edited', { id, kind: d.kind, values: d.values }); });
  }, true);
  // Esc closes an open Edit or Remove menu before it closes the title.
  document.addEventListener('keydown', (e) => { const m = e.key === 'Escape' && $('#overlay .mmenu'); if (m) { e.stopPropagation(); e.preventDefault(); const b = $('.btn', m.parentElement); m.remove(); b?.focus(); } }, true);
  on('edited', patch);
  prerollTags.init();
}
