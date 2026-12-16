// HallFlix's own designs, each switched on in Studio → Look and feel → HallFlix designs:
// the Lobby's doors and the rooms behind them, the marquee banner's label and film strip, the ticket stub and single
// score on title pages, the cast as a character-select roster, seasons as VHS tapes, and the phone tab bar.
// (Halls are a body class from core.js applyLook; titles under posters and the framed previews are CSS and more.js.)
import { $, $$, api, html, raw, icons, state, themeNow, fmtRuntime, toast, pic } from './core.js';

export const designs = () => themeNow()?.designs || {};
export const isOn = (k) => designs()[k] === true;

// ---------- the Lobby's doors ----------
const GLOW = { nextup: '#00f3ff', new: '#ffd98a' };
const PALETTE = ['#ff2e6e', '#ffb547', '#5cf2a0', '#c04bff', '#5a8cff', '#ff5fd2'];
const SHORT = { 'Science Fiction': 'Sci-Fi', Documentary: 'Docs', 'TV Movie': 'TV Movie', 'Action & Adventure': 'Action', 'Sci-Fi & Fantasy': 'Sci-Fi' };
let doorCache = null; // { keys, doors }

/** Each door's colour: Next Up cyan, New gold, genres round the HallFlix neon palette. */
export function doorGlow(key, i) {
  if (GLOW[key]) return GLOW[key];
  const genres = (doorCache?.doors || []).filter((d) => d.key.startsWith('genre:'));
  const n = Math.max(0, genres.findIndex((d) => d.key === key));
  return PALETTE[(n >= 0 ? n : i) % PALETTE.length];
}
const signOf = (d) => (d.key === 'nextup' ? 'Next up' : d.key === 'new' ? 'New' : SHORT[d.name] || d.name);
// Neon tubes for short words, a wide tech face for longer ones, so every sign fits its door.
const signFace = (d) => (signOf(d).length <= 7 && d.key !== 'nextup' ? 'tube' : 'tech');

/** The doors this look asks for, with counts (cached until the look changes). */
export async function loadDoors() {
  const keys = (designs().doorKeys || []).join(',');
  if (doorCache && doorCache.keys === keys) return doorCache.doors;
  const r = await api('GET', `/api/rooms${keys ? `?keys=${encodeURIComponent(keys)}` : ''}`);
  doorCache = { keys, doors: r.doors || [] };
  return doorCache.doors;
}
export const forgetDoors = () => { doorCache = null; };

export function doorsHtml(doors) {
  if (!doors?.length) return '';
  return html`<section class="doors-wrap" aria-labelledby="doors-h"><h2 id="doors-h" class="doors-h">Step through a door</h2>
    <div class="doors">${doors.map((d, i) => html`<a class="door" href="#/room/${encodeURIComponent(d.key)}" style="--door:${doorGlow(d.key, i)}" aria-label="${d.name}: ${d.note}">
      <span class="door-sign ${signFace(d)}">${signOf(d)}</span>
      <span class="door-room" aria-hidden="true"><span class="door-leaf"><i></i></span></span>
      <span class="door-cap"><b>${d.name}</b><small>${d.note}</small></span></a>`)}</div></section>`;
}

/** A marquee sign: a row of bulbs above and below a neon word. */
export const marqueeSign = (word, sub = '', glow = 'var(--accent)', face = 'tube') => html`<div class="msign" style="--door:${glow}">
  <i class="bulbs" aria-hidden="true"></i><div class="msign-in"><b class="${face}">${word}</b>${sub ? html`<small>${sub}</small>` : ''}</div><i class="bulbs" aria-hidden="true"></i></div>`;

/** A room behind a door: every library mixed together, each card saying which library it came from. */
export async function room(view, key, { cardHtml }) {
  let d, doors = [];
  try { [d, doors] = await Promise.all([api('GET', `/api/room?key=${encodeURIComponent(key)}`), loadDoors().catch(() => [])]); }
  catch (e) { view.innerHTML = String(html`<div class="page"><div class="empty"><h2>That door is locked</h2><p>${e.message}</p><p><a class="btn" href="#/">Back to the Lobby</a></p></div></div>`); return; }
  const glow = doorGlow(d.key, Math.max(0, doors.findIndex((x) => x.key === d.key)));
  const libName = (id) => state.libraries.find((l) => l.id === +id)?.name || '';
  const wide = d.shape === 'wide';
  view.innerHTML = String(html`<div class="page room" style="--door:${glow}">
    <a class="room-back" href="#/">${raw('<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>')} Back to the Lobby</a>
    ${doors.length > 1 ? html`<nav class="room-doors" aria-label="Other doors">${doors.map((x, i) => html`<a href="#/room/${encodeURIComponent(x.key)}" class="${x.key === d.key ? 'on' : ''}" style="--door:${doorGlow(x.key, i)}" ${x.key === d.key ? raw('aria-current="page"') : ''}>${x.name}</a>`)}</nav>` : ''}
    ${marqueeSign(signOf(d), d.note, glow, signFace(d))}
    <div class="room-head"><h1>${d.heading}</h1><span class="muted">${d.about || ''}</span></div>
    ${d.items.length ? html`<div class="grid room-grid ${wide ? 'wide' : ''}">${d.items.map((it) => html`<div class="room-item">${libName(it.library) ? html`<span class="lib-tag">${libName(it.library)}</span>` : ''}${cardHtml(it, { wide })}</div>`)}</div>`
    : html`<div class="empty"><p>${d.key === 'nextup' ? 'Start a show or film and its next part waits here.' : 'Nothing here yet.'}</p></div>`}</div>`);
}

// ---------- the marquee banner ----------
/** "Now showing · Film Hall" above the banner title. */
export const nowShowing = (it) => {
  const lib = state.libraries.find((l) => l.id === +it.library)?.name;
  return html`<div class="now-showing"><i aria-hidden="true"></i>Now showing${lib ? ` · ${lib}` : ''}</div>`;
};
/** The film strip under the marquee: a small frame of each title, in place of the dots. */
export const filmStrip = (list, wideFn) => html`<div class="filmstrip" role="tablist" aria-label="What's showing">${list.map((it, i) => html`<button data-dot="${i}" role="tab" aria-label="${it.title}" tabindex="-1" style="${it.backdrop ? `background-image:url('${wideFn(it.backdrop)}')` : ''}"><span>${it.title}</span></button>`)}</div>`;

// ---------- title pages ----------
const clock = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** The ticket stub: run time, when it would end if started now, and where you left off. */
export function ticketHtml(d, resume, libName) {
  const resuming = resume && !resume.watched && resume.position > 20;
  const total = resume?.duration || (d.kind === 'movie' ? d.runtime : 0) || 0; // the file's own length when it's been played
  const left = resuming && resume.duration ? Math.max(0, resume.duration - resume.position) : total;
  const ends = left ? clock(new Date(Date.now() + left * 1000)) : '';
  const at = resuming ? fmtRuntime(resume.position) : '';
  return html`<aside class="ticket" aria-label="Ticket">
    <div class="tk-top"><span>Admit one</span><span>${libName || 'HallFlix'}</span></div>
    <b class="tk-title">${d.title}</b>
    <dl>
      ${d.kind === 'show' && d.playLabel ? html`<dt>Showing</dt><dd>${d.playLabel}</dd>` : ''}
      ${total ? html`<dt>Run time</dt><dd>${fmtRuntime(total)}</dd>` : d.seasons ? html`<dt>Seasons</dt><dd>${d.seasons.filter((s) => s.number > 0).length || d.seasons.length}</dd>` : ''}
      ${ends ? html`<dt>Ends at</dt><dd class="tk-ends" data-left="${left}">${ends}</dd>` : ''}
      <dt>Your seat</dt><dd>${resuming ? html`Left off at ${at}<small>${fmtRuntime(left)} to go</small>` : resume?.watched ? 'Seen it' : 'Not started'}</dd>
    </dl>
    <div class="tk-stub" aria-hidden="true"><span>${d.year || ''}</span><span>${d.rating || ''}</span><span>No. ${String(d.id).padStart(6, '0')}</span></div></aside>`;
}
/** Keep "Ends at" right while the page stays open. */
export function tickTicket(o) {
  const el = $('.tk-ends', o);
  if (!el) return;
  const t = setInterval(() => { if (!el.isConnected) return clearInterval(t); el.textContent = clock(new Date(Date.now() + +el.dataset.left * 1000)); }, 30e3);
}

/** One HallFlix score from every rating (each made out of 10), which opens to show them all. */
export function hallflixScore(list) {
  const ok = (list || []).filter((r) => Number.isFinite(+r.value) && +r.max > 0);
  if (!ok.length) return null;
  const v = ok.reduce((a, r) => a + (+r.value / +r.max) * 10, 0) / ok.length;
  return Math.round(v * 10) / 10;
}
export function scoreHtml(list, stripHtml) {
  const s = hallflixScore(list);
  if (s == null) return stripHtml;
  return html`<div class="hfscore"><button class="hfs-btn" data-hfscore aria-expanded="false"><span class="hfs-num">${s.toFixed(1)}</span>
    <span class="hfs-txt"><b>HallFlix score</b><small>From ${list.length} rating${list.length === 1 ? '' : 's'} · show them</small></span>
    ${raw('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>')}</button>
    <div class="hfs-all" hidden>${stripHtml}</div></div>`;
}

/** The cast as a character-select roster: the picked actor big on the left, everyone else as tiles. */
export function rosterHtml(d) {
  const people = d.people.slice(0, 24);
  if (!people.length) return '';
  const initials = (n) => n.split(' ').map((w) => w[0]).slice(0, 2).join('');
  return html`<h3 class="cast-h">Cast &amp; crew</h3><section class="roster" data-roster>
    <div class="rs-stage" aria-live="polite"></div>
    <div class="rs-grid" role="listbox" aria-label="Cast">${people.map((x, i) => html`<button class="rs-tile ${i ? '' : 'on'}" role="option" aria-selected="${!i}" data-rs="${i}" title="${x.name}${x.role ? ` as ${x.role}` : ''}">
      ${x.photo ? html`<img loading="lazy" decoding="async" src="${x.photo}"${pic(x.photo)} alt="">` : html`<span class="ph">${initials(x.name)}</span>`}<span class="rs-plate">${x.name}</span></button>`)}</div>
    <div class="rs-more"></div></section>`;
}
/** Pick an actor: show them big, and the other titles you have with them. */
export function wireRoster(o, d, cardHtml) {
  const box = $('[data-roster]', o);
  if (!box) return;
  const people = d.people.slice(0, 24);
  let ask = 0;
  const pick = async (i) => {
    const x = people[i]; if (!x) return;
    for (const t of $$('.rs-tile', box)) { const on = +t.dataset.rs === i; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); }
    $('.rs-stage', box).innerHTML = String(html`${x.photo ? html`<img src="${x.photo.replace(/\/w\d+\//, '/w500/')}" alt="">` : html`<span class="ph">${x.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>`}
      <div class="rs-name"><b>${x.name}</b>${x.role ? html`<small>as ${x.role}</small>` : ''}<a class="btn sm" href="#/person/${encodeURIComponent(x.name)}">All their titles</a></div>`);
    const mine = ++ask;
    const more = $('.rs-more', box);
    more.innerHTML = '';
    let p;
    try { p = await api('GET', `/api/person?name=${encodeURIComponent(x.name)}`); } catch { return; }
    if (mine !== ask || !box.isConnected) return;
    const others = (p.items || []).filter((it) => it.id !== d.id).slice(0, 12);
    more.innerHTML = String(others.length ? html`<h4>Also with ${x.name} in your library</h4><div class="similar">${others.map((it) => cardHtml(it))}</div>`
      : html`<p class="muted small">${x.name} isn't in anything else you have yet.</p>`);
  };
  box.addEventListener('click', (e) => { const t = e.target.closest('[data-rs]'); if (t) pick(+t.dataset.rs); });
  box.addEventListener('keydown', (e) => {
    const t = e.target.closest('[data-rs]'); if (!t || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const n = Math.max(0, Math.min(people.length - 1, +t.dataset.rs + (e.key === 'ArrowRight' ? 1 : -1)));
    $(`[data-rs="${n}"]`, box)?.focus();
  });
  pick(0);
}

/** Seasons as VHS tapes on a shelf; each spine opens its season (the same data-season the pills use). */
export const vhsShelf = (d, season) => html`<div class="vhs-shelf" role="tablist" aria-label="Seasons">${d.seasons.map((s, i) => {
  const seen = s.episodes.length && s.episodes.every((e) => e.progress?.watched);
  return html`<button class="vhs ${s === season ? 'on' : ''}" data-season="${s.id}" role="tab" aria-selected="${s === season}" style="--tape:${PALETTE[i % PALETTE.length]}">
    <span class="vhs-label"><b>${s.number > 0 ? `S${s.number}` : 'SP'}</b><span>${s.title}</span></span><small>${s.episodes.length} ep${seen ? ' · seen' : ''}</small></button>`;
})}</div>`;

// ---------- the phone tab bar ----------
const TAB_ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  libs: '<path d="M4 4h6v7H4zM14 4h6v7h-6zM4 15h6v5H4zM14 15h6v5h-6z"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
};
const svg = (p) => raw(`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`);
export const tabBarHtml = (canSearch) => html`<nav class="tabbar" aria-label="Main">
  <a href="#/" data-tb="home">${svg(TAB_ICONS.home)}<span>Lobby</span></a>
  ${canSearch ? html`<button data-tb="search">${svg(TAB_ICONS.search)}<span>Search</span></button>` : ''}
  <button data-tb="libs">${svg(TAB_ICONS.libs)}<span>Libraries</span></button>
  <a href="#/me" data-tb="me">${svg(TAB_ICONS.me)}<span>My HallFlix</span></a></nav>`;
/** Light up the tab for this page. */
export function markTab(name) {
  const k = name === 'home' || name === 'room' ? 'home' : name === 'search' ? 'search' : name === 'library' ? 'libs' : ['me', 'list', 'wrapped'].includes(name) ? 'me' : '';
  for (const b of $$('.tabbar [data-tb]')) {
    const active = b.dataset.tb === k;
    b.classList.toggle('on', active);
    if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
}
/** Libraries: a sheet of every library (and the doors, when the Lobby has them) from the bottom of the screen. */
export async function librariesSheet() {
  $('.tb-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.className = 'tb-sheet';
  const doors = isOn('doors') ? await loadDoors().catch(() => []) : [];
  sheet.innerHTML = String(html`<div class="tb-panel" role="dialog" aria-label="Libraries"><b>Libraries</b>
    ${state.libraries.map((l) => html`<a href="#/library/${l.id}">${l.name}</a>`)}
    ${doors.length ? html`<b>Doors</b>${doors.map((d, i) => html`<a href="#/room/${encodeURIComponent(d.key)}" style="--door:${doorGlow(d.key, i)}" class="tb-door">${d.name}<small>${d.note}</small></a>`)}` : ''}</div>`);
  document.body.append(sheet);
  requestAnimationFrame(() => sheet.classList.add('on'));
  const close = () => { sheet.classList.remove('on'); setTimeout(() => sheet.remove(), 250); };
  sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('a')) close(); });
  const opener = document.activeElement;
  sheet.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); opener?.focus(); }
  });
  $('a', sheet)?.focus();
}
export function wireTabBar() {
  addEventListener('click', (e) => {
    const b = e.target.closest('.tabbar [data-tb]');
    if (!b) return;
    if (b.dataset.tb === 'search') { const i = $('.nav .search input'); if (i) { scrollTo(0, 0); i.focus(); } else toast('Search is off for this profile'); }
    if (b.dataset.tb === 'libs') librariesSheet();
  });
}
