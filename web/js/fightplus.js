// Arcade mode, round three (Studio → HallFlix Modes → Arcade): the Main Event spotlight, difficulty moods, Random select
// roulette, arcade row names, stage intros, high scores, weekly challenges, fighter bios, Change character, the options
// screen, versus watch parties, the controller remote, the Sound Test, story mode, NOW LOADING tips, combo messages,
// GAME OVER errors, the results screen, rating tiers and "New move unlocked!". Each has its own switch; fight.js has
// the shared pieces (on(), announce, hit, shake).
import { $, api, html, raw, icons, state, avatarStyle, fmtRuntime } from './core.js';
import { on, announce, hit, shake } from './fight.js';

const bg = (u) => (u ? `background-image:url("${String(u).replace(/"/g, '%22')}")` : '');
const two = (n) => String(n).padStart(2, '0');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const local = (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const tzq = () => `tz=${new Date().getTimezoneOffset()}`;

// ---------- Main Event spotlight ----------
/** A rival for a spotlight title: another title of the same kind that shares a genre, else the next one. */
export function rivalOf(list, i) {
  const it = list[i], g = new Set(it.genres || []);
  const others = list.filter((x, k) => k !== i);
  return others.find((x) => x.kind === it.kind && (x.genres || []).some((y) => g.has(y))) || others.find((x) => x.kind === it.kind) || others[0] || null;
}
const metaBits = (it) => [it.score ? `★ ${it.score.toFixed(1)}` : '', it.year, (it.genres || [])[0], it.kind === 'movie' && it.runtime ? fmtRuntime(it.runtime) : ''].filter(Boolean).join(' · ');
const playHref = (it) => `#/watch/${it.kind === 'movie' ? it.id : ''}`;
export function mainEventHtml(it, rival, i, n) {
  if (!rival) return '';
  return html`<div class="fz-me"><div class="fz-me-tag"><span>Tonight’s main event</span><small>${i + 1} / ${n}</small></div>
    <div class="fz-me-card">
      <div class="fz-me-side a">${it.logo ? html`<img class="fz-me-logo" src="${it.logo}" alt="${it.title}">` : html`<h1 class="${it.title.length > 28 ? 'xlong' : it.title.length > 16 ? 'long' : ''}">${it.title}</h1>`}<p>${metaBits(it)}</p>
        <a class="btn primary fz-confirm" href="${playHref(it)}" data-play="${it.id}">${icons.play} Pick ${it.title}</a></div>
      <div class="fz-me-vs" aria-hidden="true">VS</div>
      <div class="fz-me-side b"><a class="fz-me-art" href="#/title/${rival.id}" style="${bg(rival.poster || rival.backdrop)}" aria-label="${rival.title}"></a>
        <b>${rival.title}</b><p>${metaBits(rival)}</p>
        <a class="btn fz-confirm" href="${playHref(rival)}" data-play="${rival.id}">${icons.play} Pick ${rival.title}</a></div>
    </div></div>`;
}

// ---------- difficulty select ----------
const DIFF = { cozy: ['Easy', 1], funny: ['Normal', 2], intense: ['Hard', 3], 'mind-bending': ['Expert', 3], dark: ['Nightmare', 4], epic: ['Boss', 4], true: ['Story', 1] };
/** A mood chip as a difficulty: the level, its skull pips, and the mood underneath. */
export function moodInner(m) {
  const [level, n] = DIFF[m.id] || ['Normal', 2];
  return html`<b class="fz-lv">${level}</b><i class="fz-pips" aria-hidden="true">${'☠'.repeat(n)}<span>${'☠'.repeat(4 - n)}</span></i><small>${m.name}</small>`;
}

// ---------- Random select roulette ----------
export function rouletteDress(box) {
  box.classList.add('fz-roulette');
  $('.s-panel', box)?.insertAdjacentHTML('afterbegin', String(html`<div class="fz-rl-head"><b>Random select</b><small>P1 · ${state.profile?.name || ''}</small></div>`));
}
export function rouletteLanded(box) {
  const p = $('.s-poster.pick', box);
  p?.classList.add('fz-flash');
  hit(1); shake(0.7); announce('random');
}

// ---------- arcade row names ----------
const ROW_NAMES = { continue: 'Unfinished fights', reading: 'Unfinished stories', mylist: 'Roster', top: 'Hall of Fame', top10: 'Top fighters this month', gems: 'Hidden challengers', finished: 'Recent K.O.s', played: 'Sound test replays', training: 'Training mode' };
export function rowTitle(r) {
  if (!r?.id || typeof r.title !== 'string') return r.title;
  if (ROW_NAMES[r.id]) return ROW_NAMES[r.id];
  if (r.id.startsWith('recent-')) return r.title.replace(/^New in /, 'New challengers in ');
  if (r.id === 'because') return r.title.replace(/^Because you watched /, 'Rematch: because you beat ');
  return r.title;
}

// ---------- stage intros on library pages ----------
export function stageIntro(lib) {
  if (!lib) return;
  const i = state.libraries.findIndex((l) => l.id === lib.id);
  $('.fz-si')?.remove();
  const el = document.createElement('div');
  el.className = 'fz-si';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = String(html`<div><small>Stage ${two(i + 1)}</small><b>${lib.name}</b></div>`);
  document.body.append(el);
  setTimeout(() => el.classList.add('out'), calm() ? 900 : 1500);
  setTimeout(() => el.remove(), calm() ? 1100 : 1900);
}

// ---------- high scores ----------
const scoresTable = (list, me) => html`<table class="fz-hs-t"><thead><tr><th>Rank</th><th>Name</th><th>K.O.s this month</th><th>Best combo</th></tr></thead>
  <tbody>${list.map((s, i) => html`<tr class="${s.id === me ? 'me' : ''}"><td>${['1ST', '2ND', '3RD'][i] || `${i + 1}TH`}</td><td><b>${s.initials}</b><small>${s.name}</small></td><td>${two(s.month)}</td><td>${s.combo}</td></tr>`)}</tbody></table>`;
export async function scoresSection(hub) {
  if (!hub || !on('scores')) return;
  let d;
  try { d = await api('GET', `/api/arcade/scores?${tzq()}`); } catch { return; }
  if (!hub.isConnected || !d.scores?.length) return;
  const at = $('.fz-card', hub) || $('.hub-head', hub);
  at?.insertAdjacentHTML('afterend', String(html`<section class="fz-hs" aria-label="High scores"><h2>High scores</h2>${scoresTable(d.scores, state.profile?.id)}</section>`));
}
/** Attract mode shows the high scores now and then, like a cabinet between demos. */
export async function attractScores(saver) {
  if (!on('scores')) return;
  let d;
  try { d = await api('GET', `/api/arcade/scores?${tzq()}`); } catch { return; }
  if (!saver.isConnected || !d.scores?.length) return;
  saver.insertAdjacentHTML('beforeend', String(html`<div class="fz-at-hs" aria-hidden="true"><h2>High scores</h2>${scoresTable(d.scores.slice(0, 6), -1)}</div>`));
  let show = false;
  const t = setInterval(() => { if (!saver.isConnected) return clearInterval(t); show = !show; saver.classList.toggle('fz-show-hs', show); }, 12000);
}

// ---------- weekly challenges ----------
export async function challengesSection(hub) {
  if (!hub || !on('challenges')) return;
  let d;
  try { d = await api('GET', `/api/arcade/challenges?${tzq()}`); } catch { return; }
  if (!hub.isConnected || !d.challenges?.length) return;
  const left = Math.max(0, Math.ceil((d.ends - Date.now()) / 86400e3));
  const at = $('.fz-hs', hub) || $('.fz-card', hub) || $('.hub-head', hub);
  at?.insertAdjacentHTML('afterend', String(html`<section class="fz-ch" aria-label="Weekly challenges"><header><h2>Weekly challenges</h2><span>${left} day${left === 1 ? '' : 's'} left</span></header>
    <div class="fz-ch-list">${d.challenges.map((c) => html`<div class="fz-ch-item ${c.done ? 'done' : ''}"><b>${c.name}</b><i><em style="width:${Math.round((c.have / c.target) * 100)}%"></em></i>
      <small>${c.done ? 'Cleared! The Weekly champion badge is yours' : `${c.have} / ${c.target}`}</small></div>`)}</div></section>`));
}

// ---------- fighter bios on cast pages ----------
export function bio(view, d) {
  const scored = d.items.filter((x) => x.score), avg = scored.length ? scored.reduce((a, x) => a + x.score, 0) / scored.length : 0;
  const years = d.items.map((x) => x.year).filter(Boolean), g = new Map();
  for (const x of d.items) for (const y of (x.genres || []).slice(0, 2)) g.set(y, (g.get(y) || 0) + 1);
  const style = [...g.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const stats = [['Titles', d.items.length, Math.min(100, d.items.length * 10)], ['Power', avg ? avg.toFixed(1) : '—', avg * 10],
    ['Career', years.length ? `${Math.min(...years)}–${Math.max(...years)}` : '—', years.length ? Math.min(100, (Math.max(...years) - Math.min(...years)) * 3) : 0]];
  view.innerHTML = String(html`<div class="page fz-bio"><div class="fz-bio-top">
      <div class="fz-bio-frame">${d.photo ? html`<img src="${d.photo}" alt="">` : html`<b>${d.name[0]}</b>`}</div>
      <div class="fz-bio-txt"><small>Fighter bio · in your library</small><h1>${d.name}</h1>${style ? html`<p class="fz-bio-style">Style: ${style}</p>` : ''}
        <div class="fz-bio-stats">${stats.map(([k, v, w]) => html`<div><span>${k}</span><i><em style="width:${Math.max(4, Math.round(w))}%"></em></i><b>${v}</b></div>`)}</div></div></div>
    <h2 class="fz-bio-h">Move list</h2>
    <ol class="fz-bio-moves">${d.items.map((it, i) => html`<li><a href="#/title/${it.id}"><span class="n">${two(i + 1)}</span><span class="still" style="${bg(it.backdrop || it.poster)}"></span>
      <span class="t"><b>${it.title}</b><small>${[it.year, it.role ? `as ${it.role}` : ''].filter(Boolean).join(' · ')}</small></span>${it.score ? html`<em>${it.score.toFixed(1)}</em>` : ''}</a></li>`)}</ol></div>`);
}

// ---------- Change character ----------
/** The profile menu's Switch profile as a quick character select: choose who, then confirm on the sign-in screen. */
export async function changeCharacter() {
  let d;
  try { d = await api('GET', '/api/arcade/roster'); } catch { d = { profiles: [] }; }
  const signOut = async (id) => { if (id) keep('hf_arena_last', String(id)); await api('POST', '/api/logout').catch(() => {}); location.hash = '#/'; location.reload(); };
  if (!d.profiles?.length) return signOut();
  const el = document.createElement('div');
  el.className = 'fz-cc';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Change character');
  el.innerHTML = String(html`<div class="fz-cc-in"><h2>Change character</h2><p>Choose who’s playing. Their PIN or password comes next if they have one.</p>
    <div class="fz-cc-grid">${d.profiles.map((p) => html`<button class="fz-cc-p ${p.me ? 'me' : ''}" data-cc="${p.id}" ${p.me ? raw('aria-current="true"') : ''}>
      <span class="fz-cc-face" style="${p.avatar ? '' : avatarStyle(p)}">${p.avatar ? html`<img src="${p.avatar}" alt="">` : p.name[0].toUpperCase()}</span><b>${p.name}</b>${p.me ? html`<small>P1 · Now playing</small>` : ''}</button>`)}</div>
    <button class="btn" data-cc-x>Back</button></div>`);
  document.body.append(el);
  const close = () => { el.remove(); removeEventListener('keydown', esc, true); document.querySelector('.nav [data-menu]')?.focus({ preventScroll: true }); };
  const esc = (e) => { if (['Escape', 'Backspace', 'BrowserBack', 'GoBack'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', esc, true);
  el.onclick = (e) => {
    if (e.target === el || e.target.closest('[data-cc-x]')) return close();
    const b = e.target.closest('[data-cc]');
    if (!b) return;
    if (b.classList.contains('me')) return close();
    hit(1); shake(0.6); signOut(+b.dataset.cc);
  };
  ($('.fz-cc-p:not(.me)', el) || $('.fz-cc-p', el))?.focus();
}

// ---------- versus watch parties ----------
export function partyJoined(root, name, count) {
  const el = document.createElement('div');
  el.className = 'fz-pj';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = String(html`<b>Player ${count} has entered the ring!</b><small>${name}</small>`);
  root.append(el);
  announce('joined'); shake(0.5);
  setTimeout(() => el.remove(), 2600);
}
export const partyWho = (people) => html`<span class="who fz-who">${people.map((n, i) => html`<span><b>P${i + 1}</b>${n}</span>`)}</span>`;

// ---------- controller remote ----------
export function controllerCard(d) {
  return html`<section class="rm-card fz-pad" data-device="${d.id}">
    <div class="fz-pad-screen" style="${bg(d.art)}"><div><small>${d.name}</small><b>${d.title || 'Starting…'}</b><span>${d.subtitle || ''}</span></div></div>
    <div class="rm-seek"><span>${fmtClock(d.position)}</span><input type="range" min="0" max="${Math.max(1, Math.round(d.duration))}" value="${Math.round(d.position)}" aria-label="Seek"><span>${fmtClock(d.duration)}</span></div>
    <div class="fz-pad-body">
      <div class="fz-dpad" role="group" aria-label="Skip">
        <button class="u" data-cmd="skip" data-v="120" aria-label="Forward 2 minutes">▲</button><button class="l" data-cmd="skip" data-v="-10" aria-label="Back 10 seconds">◀</button>
        <button class="r" data-cmd="skip" data-v="30" aria-label="Forward 30 seconds">▶</button><button class="d" data-cmd="skip" data-v="-120" aria-label="Back 2 minutes">▼</button><i></i></div>
      <div class="fz-pad-mid"><button data-cmd="next" ${d.hasNext ? '' : raw('disabled')} aria-label="Next episode">Select</button><button data-cmd="toggle" aria-label="${d.paused ? 'Play' : 'Pause'}">Start</button></div>
      <div class="fz-ab"><button class="b" data-cmd="stop" aria-label="Stop">B</button><button class="a" data-cmd="toggle" aria-label="${d.paused ? 'Play' : 'Pause'}">A</button></div>
    </div>
    <p class="fz-pad-help">◀ ▶ skip 10s / 30s · ▲ ▼ 2 minutes · A play/pause · B stop · Select next episode</p></section>`;
}
const fmtClock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}:${two(m)}:${two(x)}` : `${m}:${two(x)}`; };

// ---------- Sound Test ----------
export function soundTest(f, t, n) {
  f.classList.add('fz-st');
  $('.np-titles', f)?.insertAdjacentHTML('afterbegin', String(html`<div class="fz-st-head"><b>Sound test</b><span>BGM ${two(n)}</span></div>`));
  if (t.album) $('.np-sub', f)?.insertAdjacentHTML('beforeend', String(html`<span class="fz-st-stage">Stage: ${t.album}</span>`));
}

// ---------- story mode ----------
export function chapterClear(el, label = 'Chapter clear!') {
  if (!el) return;
  const b = document.createElement('div');
  b.className = 'fz-cc-clear';
  b.setAttribute('aria-hidden', 'true');
  b.innerHTML = String(html`<b>${label}</b>`);
  el.append(b);
  hit(0.8);
  setTimeout(() => b.remove(), 1800);
}

// ---------- NOW LOADING ----------
const TIPS = ['Press N to jump to the next episode.', 'Press M to mute, F for full screen.', 'Hold a stage in Stage Select to preview its video.',
  'Finish every episode of a season for the Perfect season badge.', 'Episodes back to back build an episode combo.', 'Surprise me picks a random title. Feeling lucky?',
  'Finish a weekly challenge to earn the Weekly champion badge.', 'Your rank goes up with every K.O. Check My HallFlix.', 'Skip intro charges your super meter.'];
export const tip = () => TIPS[Math.floor(Math.random() * TIPS.length)];
export function loadingStart(view) {
  if (!view || !on('loading')) return () => {};
  const el = document.createElement('div');
  el.className = 'fz-nowload';
  el.setAttribute('role', 'status');
  el.innerHTML = String(html`<b>Now loading</b><i aria-hidden="true"><em></em></i><small>Tip: ${tip()}</small>`);
  const t = setTimeout(() => view.append(el), 350);
  return () => { clearTimeout(t); el.remove(); };
}
export const playerLoadHtml = () => html`<div class="fz-pload" aria-hidden="true"><b>Now loading</b><small>Tip: ${tip()}</small></div>`;

// ---------- GAME OVER ----------
export function gameOver(v, message, retry) {
  v.innerHTML = String(html`<div class="page fz-go"><div><h2>Game over</h2><p>${message || 'Something went wrong.'}</p>
    <p class="fz-go-q">Continue? <b class="n">9</b></p><div class="actions"><button class="btn primary fz-confirm" data-go-retry>Continue</button><a class="btn" href="#/">Quit</a></div></div></div>`);
  announce('gameover');
  let n = 9;
  const t = setInterval(() => {
    const el = $('.fz-go .n', v);
    if (!el) return clearInterval(t);
    n -= 1; el.textContent = String(n);
    if (n <= 0) { clearInterval(t); retry(); }
  }, 1000);
  $('[data-go-retry]', v).onclick = () => { clearInterval(t); retry(); };
  $('[data-go-retry]', v).focus();
}
export const emptyTitle = (normal) => (on('gameOver') ? 'No challengers yet' : normal);

// ---------- results screen (year in review) ----------
export async function results(view, w) {
  const box = $('.wrapped', view);
  if (!box) return;
  box.classList.add('fz-results');
  const best = w.busiest ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][w.busiest - 1] : '';
  $('.w-hero', box)?.insertAdjacentHTML('beforebegin', String(html`<section class="fz-res"><small>${w.year} tournament results</small><b class="fz-res-win">You win!</b>
    <div class="fz-res-tally"><div><span>K.O.s</span><b>${w.movies + w.episodes}</b></div><div><span>Hours</span><b>${w.hours}</b></div><div><span>Movies</span><b>${w.movies}</b></div><div><span>Episodes</span><b>${w.episodes}</b></div>${best ? html`<div><span>Best month</span><b>${best}</b></div>` : ''}</div>
    <div class="fz-res-rank" hidden></div></section>`));
  announce('youwin'); shake(0.8);
  try {
    const c = await api('GET', `/api/arcade/card?${tzq()}`);
    const r = $('.fz-res-rank', box);
    if (r && c.rank) { r.hidden = false; r.innerHTML = String(html`<span>Rank</span><b>${c.rank} ${c.division}</b><small>Level ${c.level}</small>`); }
  } catch { /* the rank is a bonus */ }
}

// ---------- rating tiers ----------
/** S to F from a score out of ten (the same steps as the server's HallFlix tier). */
export function tierOf(v10) {
  if (!Number.isFinite(v10) || v10 <= 0) return '';
  return v10 >= 8.5 ? 'S' : v10 >= 7.5 ? 'A' : v10 >= 6.5 ? 'B' : v10 >= 5.5 ? 'C' : v10 >= 4.5 ? 'D' : 'F';
}
export const tierHtml = (v10, title = '') => { const t = tierOf(v10); return t ? html`<span class="fz-tier t-${t}" title="${title || `${t} tier · ${v10.toFixed(1)} / 10`}">${t}</span>` : ''; };
export { hfTitle, hfTierHtml } from './fight.js';

// ---------- New move unlocked! ----------
let checked = false;
export async function unlocked() {
  if (checked || !state.profile || state.preview || !on('unlocked')) return;
  checked = true;
  const k = `hf.fz.moves.${state.profile.id}`, after = +local(k, 0);
  let d;
  try { d = await api('GET', `/api/arcade/unlocked?after=${after}`); } catch { return; }
  if (d.latest) keep(k, String(d.latest));
  if (!after || !d.items?.length) return;
  const x = d.items[0], more = d.items.length - 1;
  const el = document.createElement('div');
  el.className = 'fz-nm';
  el.setAttribute('role', 'status');
  el.innerHTML = String(html`<div class="fz-nm-art" style="${bg(x.backdrop)}"></div><div><small>New move unlocked!</small><b>${x.show.title}</b><span>S${x.season} E${x.episode} · ${x.title}${more > 0 ? ` · and ${more} more` : ''}</span></div>
    <a class="btn primary fz-confirm" href="#/watch/${x.id}">${icons.play} Try it</a><button class="btn round" data-nm-x aria-label="Dismiss">${raw(icons.x)}</button>`);
  document.body.append(el);
  announce('unlocked');
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.onclick = (e) => { if (e.target.closest('[data-nm-x], a')) close(); };
  setTimeout(close, 12000);
}

