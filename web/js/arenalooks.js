// The character select's newer layouts and its extras (Studio → HallFlix Modes → Arcade → Sign-in).
// arena.js draws the screen; this file adds what each layout needs and the extras that work with any of them.
// Every piece draws over the sign-in background picture without covering it: art is cut out, panels are framed,
// and nothing fills the whole screen, so the background set up for the sign-in page always shows.
//
// Layouts: carousel (a turning ring of fighters), slices (the full art at the side, close-ups in diagonal strips),
// cpu (P1 against the poster of what that profile is in the middle of), dossier (the full art, and a fighter file
// with the close-up), license (the full art, and a fighter license with the close-up as its photo), comic (a comic cover with the full art and a corner box; a dossier beside it) and magazine
// (a magazine cover with the full art; a fighter license beside it). Versus and Roster are drawn by arena.js.
// Extras: select timer, teams, costumes, a random-select tile, a locked "new challenger" slot, the home stage,
// an arcade PIN pad, and a moment after signing in (a VS loading screen or a victory pose).
import { $, $$, html, raw, api, toast } from './core.js';
import { announce } from './fight.js';
import * as feel from './feel.js';

export const LAYOUTS = new Set(['versus', 'roster', 'carousel', 'slices', 'cpu', 'dossier', 'license', 'comic', 'magazine']);
/** Layouts where each tile shows the profile's full-length art (the carousel's ring). */
export const FIGURES = new Set(['carousel']);
/** Layouts whose tiles show each profile's close-up. */
export const CLOSEUP_TILES = new Set(['slices']);
/** Layouts that show the stats line under the name. */
const STATS = new Set(['carousel', 'slices', 'cpu']);
/** Layouts whose name card is a fighter file (with the close-up). */
const FILES = new Set(['dossier', 'comic']);
/** Layouts whose name card is a fighter license (the close-up is its photo). */
const LICENSES = new Set(['license', 'magazine']);
// What the file and the license say and show (Studio → Arcade → Sign-in → Edit the file / Edit the license).
const FILE_DEFAULT = { look: 'neon', number: true, label: 'Household roster', style: true, rank: true, kos: true, combo: true, sig: true, stage: true, stamp: true, stampText: 'Cleared to fight' };
const LIC_DEFAULT = { look: 'glass', title: 'HallFlix', subtitle: 'Fighter license', badge: true, photo: true, photoSide: 'left', ghost: true, name: true, style: true, rank: true, stage: true, kos: true,
  combo: false, sig: false, signature: true, barcode: true, holo: true };
export const fileOf = (A) => ({ ...FILE_DEFAULT, ...(A.file && typeof A.file === 'object' ? A.file : {}) });
export const licOf = (A) => ({ ...LIC_DEFAULT, ...(A.lic && typeof A.lic === 'object' ? A.lic : {}) });
/** Attributes for the screen that pick the file's and the license's looks. */
export const cardLooks = (A) => raw(`data-file="${encodeURIComponent(fileOf(A).look)}" data-lic="${encodeURIComponent(licOf(A).look)}" data-lic-photo="${licOf(A).photoSide === 'right' ? 'right' : 'left'}"`);
/** Layouts built around a set piece (a comic or magazine cover) with a place for the full art. */
export const SETS = new Set(['comic', 'magazine']);
/** Layouts where the tiles are a plain grid or row, so teams can group them. */
const TEAMS = new Set(['versus', 'roster', 'cpu', 'dossier', 'license', 'comic', 'magazine']);
export const teamsOn = (A, layout, roster) => A.teams === true && TEAMS.has(layout) && !(layout === 'versus' && roster);

// A fighting style from the main genre: "Thriller assassin", "Comedy trickster".
const STYLE = { Action: 'grappler', Adventure: 'explorer', Animation: 'rushdown', Comedy: 'trickster', Crime: 'enforcer', Documentary: 'tactician',
  Drama: 'striker', Family: 'all-rounder', Fantasy: 'mystic', History: 'veteran', Horror: 'brawler', Music: 'virtuoso', Mystery: 'detective',
  Romance: 'striker', 'Science Fiction': 'bruiser', 'Sci-Fi & Fantasy': 'bruiser', Thriller: 'assassin', War: 'veteran', Western: 'gunslinger' };
export const styleOf = (f) => (f?.genre ? `${f.genre} ${STYLE[f.genre] || 'fighter'}` : 'New challenger');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Inside a tile: the full-length art and name (the carousel), or the name over a close-up (the slices). */
export function tileFigure(p, a, layout) {
  if (CLOSEUP_TILES.has(layout)) return html`<span class="ar-tile-name" aria-hidden="true">${a.name}</span>`;
  if (!FIGURES.has(layout)) return '';
  const src = a.full || a.portrait || a.tile;
  // The full art keeps the character's own adjustments (position, size, mirror) from the Studio.
  const adjust = a.full ? `--fx:${a.fullX}%;--fy:${a.fullY}%;--fs:${a.fullSize / 100};--flip:${a.flip ? -1 : 1}` : '';
  return html`<span class="ar-tile-fig" aria-hidden="true">${src ? html`<img class="${a.full ? '' : 'crop'}" src="${src}" alt="" draggable="false" style="${adjust}">` : html`<b>${(a.name[0] || '?').toUpperCase()}</b>`}</span>
    <span class="ar-tile-name" aria-hidden="true">${a.name}</span>`;
}

/** The random-select and locked tiles, after the profiles. */
export function extraTiles(A) {
  const one = (x, label, aria) => html`<button class="ar-tile ar-extra" type="button" data-x="${x}" aria-label="${aria}"><span class="ar-tile-in"><b class="ar-x">${label}</b></span><span class="hf-edge" aria-hidden="true"></span></button>`;
  return html`${A.randomTile ? one('random', '?', 'Random select') : ''}${A.lockedSlot ? one('locked', '???', 'New challenger') : ''}`;
}

/** Extra pieces inside the name card: the stats line or file, the license, the home stage, the costume switch, the stamp. */
export function cardExtras(A, layout) {
  const F = fileOf(A);
  return html`<div class="ar-meta" hidden></div>${LICENSES.has(layout) ? html`<div class="ar-lic-wrap">${license(licOf(A))}</div>` : ''}<p class="ar-stage" hidden></p>
    ${A.costumes ? html`<div class="ar-costume"><button type="button" data-costume="-1" aria-label="Previous costume">◀</button><span><small>Costume</small><b></b></span><button type="button" data-costume="1" aria-label="Next costume">▶</button></div>` : ''}
    ${FILES.has(layout) && F.stamp && F.stampText ? html`<span class="ar-stamp" aria-hidden="true">${F.stampText}</span>` : ''}<p class="ar-call" aria-live="polite"></p>`;
}

// ---------- set pieces ----------
// A set piece has a place for the full-length art (.ar-slot-full); mountSet moves the screen's own art into it, so
// every Studio adjustment still applies. Copies of the close-up or full art go where data-copy says (fillCopies),
// and text marked data-fill is filled in for the chosen profile (fillSet).
const LIC_ROWS = [['name', 'Name'], ['style', 'Style'], ['rank', 'Rank'], ['stage', 'Home stage'], ['kos', 'K.O.s this month'], ['combo', 'Best combo'], ['sig', 'Signature move']];
/** The fighter license, with only the parts switched on in the Studio (L = licOf(A)). */
function license(L) {
  return html`<div class="ar-lic ${L.photo ? '' : 'nophoto'}">${L.ghost ? raw('<div class="ar-lic-ghost" data-copy="full"></div>') : ''}
    <header><b>${L.title}</b><span>${L.subtitle}</span>${L.badge ? html`<em>Class <b data-fill="class"></b></em>` : ''}</header>
    ${L.photo ? raw('<div class="ar-lic-photo" data-copy="close"></div>') : ''}
    <dl class="ar-lic-dl">${LIC_ROWS.filter(([k]) => L[k]).map(([k, label]) => html`<dt>${label}</dt><dd data-fill="${k === 'combo' ? 'comboLine' : k}"></dd>`)}</dl>
    ${L.signature ? raw('<span class="ar-lic-sig" data-fill="name"></span>') : ''}${L.barcode ? raw('<span class="ar-lic-no" data-fill="id"></span><i class="ar-lic-bar"></i>') : ''}${L.holo ? raw('<i class="ar-lic-holo"></i>') : ''}</div>`;
}
const SET_HTML = {
  comic: () => html`<div class="ar-cv"><div class="ar-cv-art ar-slot-full"></div><div class="ar-cv-mast"><b>HallFlix</b><span>Comics</span></div><div class="ar-cv-box" data-copy="close"></div>
    <span class="ar-cv-issue">No. <b data-fill="issue"></b></span><span class="ar-cv-price">25¢</span><span class="ar-cv-burst">First appearance!</span>
    <span class="ar-cv-title" data-fill="name"></span><span class="ar-cv-tag" data-fill="style"></span></div>`,
  magazine: () => html`<div class="ar-mag"><div class="ar-mag-mast">Fighter<small>HallFlix monthly · <span data-fill="month"></span></small></div><div class="ar-mag-art ar-slot-full"></div>
    <span class="ar-mag-rank" data-fill="rank"></span>
    <ul class="ar-mag-lines"><li><b data-fill="kos"></b>K.O.s this month</li><li><b data-fill="combo"></b>Best combo</li><li><b data-fill="sig"></b>Signature move</li></ul>
    <div class="ar-mag-pom"><div class="ar-mag-face" data-copy="close"></div><p><small>Player of the month</small><b data-fill="name"></b></p></div><i class="ar-mag-bar"></i></div>`,
};
/** Move the screen's full-length art into the set piece's place for it. */
export function mountSet(el) {
  const full = $('.ar-set .ar-slot-full', el), fig = $(':scope > .ar-figure', el);
  if (full && fig) full.append(fig);
}
/** Fill the close-up and full-art copies (`pics.close`, `pics.full` are ready-made pictures). */
export function fillCopies(el, pics) {
  for (const n of $$('[data-copy]', el)) n.innerHTML = pics[n.dataset.copy] || '';
}
const CLASS = { Champion: 'S', Platinum: 'A', Gold: 'B', Silver: 'C', Bronze: 'D' };
/** Fill the set piece's and license's words for profile p (shown as `name`, the i-th profile). */
export function fillSet(el, p, name, i) {
  const f = p.fighter || {};
  const v = { name, rank: f.rank || 'Unranked', style: styleOf(p.fighter), kos: String(f.month ?? 0), combo: String(f.combo ?? 0), comboLine: `${plural(f.combo || 0, 'episode')} in a row`, level: String(f.level || 1),
    sig: f.signature || (p.fighter && !f.open ? 'Classified' : '—'), stage: f.stage || '—', issue: String(i + 1).padStart(2, '0'), id: `HF-${String(p.id).padStart(4, '0')}`,
    class: CLASS[(f.rank || '').split(' ')[0]] || 'D', month: new Date().toLocaleString(undefined, { month: 'long', year: 'numeric' }) };
  for (const n of $$('[data-fill]', el)) n.textContent = v[n.dataset.fill] ?? '';
}

/** Extra pieces on the screen: the set piece, the timer, and P1 vs CPU's health bars and opponent. */
export function shellExtras(A, layout) {
  return html`${SETS.has(layout) ? html`<div class="ar-set ar-set-${layout}">${SET_HTML[layout]()}</div>` : ''}
    ${A.timer > 0 ? html`<div class="ar-timer" role="timer" aria-label="Select timer"><small>Time</small><b>${String(A.timer).padStart(2, '0')}</b></div>` : ''}
    ${layout === 'cpu' ? html`<div class="ar-hp" aria-hidden="true"><b>P1</b><i class="l"><i></i></i><span>99</span><i class="r"><i></i></i><b>CPU</b></div>
      <div class="ar-vs" aria-hidden="true">VS</div><section class="ar-cpu" aria-live="polite"><div class="ar-cpu-art"></div><small></small><b></b></section>` : ''}`;
}

// ---------- placing tiles ----------
/** The carousel: the chosen profile at the front of the ring, the rest turned away around it. */
export function placeRing(el, cur, count) {
  const step = Math.min((2 * Math.PI) / Math.max(1, count), 1.1);
  for (const t of $$('.ar-tile[data-i]', el)) {
    const k = (+t.dataset.i - cur + count) % count, d = k > count / 2 ? k - count : k, ang = d * step;
    const x = Math.sin(ang), z = Math.cos(ang);
    t.style.setProperty('--cx', x.toFixed(3));
    t.style.setProperty('--sc', (0.58 + 0.42 * (z + 1) / 2).toFixed(3));
    t.style.setProperty('--lift', ((1 - z) * 4).toFixed(2));
    t.style.zIndex = String(Math.round(z * 10) + 20);
    t.style.opacity = z < -0.2 ? '0.45' : '1';
  }
}

// ---------- the name card ----------
/** Fill the stats line, the fighter file, the home stage and the CPU opponent for profile p. */
export function fillInfo(el, p, A, layout) {
  const f = p.fighter, meta = $('.ar-meta', el);
  if (meta) {
    if (FILES.has(layout)) {
      const bar = Math.min(100, ((f?.month || 0) / 30) * 100);
      const F = fileOf(A), n = String((+$('.ar-tile.on', el)?.dataset.i || 0) + 1).padStart(2, '0');
      const rows = [['style', 'Fighting style', f?.genre || '—'], ['rank', 'Rank', f?.rank || 'Unranked', 'gold'],
        ['kos', 'K.O.s this month', html`<i class="ar-bar-meter"><i style="width:${bar}%"></i></i>${f?.month ?? 0}`], ['combo', 'Best combo', `${plural(f?.combo || 0, 'episode')} in a row`],
        ['sig', 'Signature move', f?.signature || (f && !f.open ? 'Classified' : '—')], ['stage', 'Home stage', f?.stage || '—']].filter(([k]) => F[k]);
      const line = [F.number ? `File ${n}` : '', F.label].filter(Boolean).join(' · ');
      meta.innerHTML = String(html`${line ? html`<small class="ar-file-no">${line}</small>` : ''}${rows.length ? html`<dl>${rows.map(([, dt, dd, cls]) => html`<dt>${dt}</dt><dd class="${cls || ''}">${dd}</dd>`)}</dl>` : ''}`);
      meta.hidden = false;
    } else if (STATS.has(layout) && f) {
      meta.innerHTML = String(html`<small class="ar-style">${styleOf(f)}</small><span class="ar-line">${f.rank} · ${plural(f.month, 'K.O.')} this month · best combo ${f.combo}</span>`);
      meta.hidden = false;
    } else meta.hidden = true;
  }
  const stage = $('.ar-stage', el);
  if (stage) { stage.hidden = !(A.homeStage && f?.stage); stage.textContent = f?.stage ? `Home stage: ${f.stage}` : ''; }
  // P1 vs CPU: the CPU is the poster of what this profile is in the middle of.
  const cpu = $('.ar-cpu', el);
  if (cpu) {
    const last = f?.last, locked = f && !f.open && !last;
    $('.ar-cpu-art', cpu).innerHTML = last?.poster ? String(html`<img src="${last.poster}" alt="">`) : String(html`<b>${locked ? '?' : 'VS'}</b>`);
    $(':scope > small', cpu).textContent = locked ? 'CPU · next fight' : last ? `CPU · ${last.resume ? 'resume' : 'last fight'}${last.sub ? ` · ${last.sub}` : ''}` : 'CPU';
    $(':scope > b', cpu).textContent = locked ? 'Sign in to reveal' : last?.title || 'No fights yet';
    cpu.classList.toggle('locked', !!locked);
  }
}

// ---------- costumes ----------
export const COSTUMES = [['Default', ''], ['Ice', 'hue-rotate(170deg) saturate(1.15)'], ['Gold', 'sepia(.55) saturate(1.8) hue-rotate(-12deg)'],
  ['Rage', 'hue-rotate(-70deg) saturate(1.5)'], ['Shadow', 'grayscale(1) brightness(.78) contrast(1.25)']];
const COSTUME_COLOUR = ['', '#22d3ee', '#ffc857', '#ff3b3b', '#9ca3af'];
const COSTUME_KEY = 'hf_costume';
const costumes = () => { try { return JSON.parse(localStorage.getItem(COSTUME_KEY) || '{}') || {}; } catch { return {}; } };
export const costumeOf = (pid) => Math.abs(+costumes()[pid] || 0) % COSTUMES.length;
export function stepCostume(pid, by) {
  const all = costumes(); all[pid] = (costumeOf(pid) + by + COSTUMES.length) % COSTUMES.length;
  try { localStorage.setItem(COSTUME_KEY, JSON.stringify(all)); } catch { /* private mode */ }
}
/** Colour the chosen profile's art and frame in its costume (remembered on this device). */
export function applyCostume(el, pid, A) {
  if (!A.costumes) { delete el.dataset.costume; return; }
  const n = costumeOf(pid);
  el.dataset.costume = String(n);
  el.style.setProperty('--ar-costume', COSTUMES[n][1] || 'none');
  if (COSTUME_COLOUR[n]) el.style.setProperty('--ar-own', COSTUME_COLOUR[n]);
  const b = $('.ar-costume b', el); if (b) b.textContent = `${n + 1} / ${COSTUMES.length} · ${COSTUMES[n][0]}`;
}

/** Flash a short call in the name card ("Random select!"). */
export function call(el, text) {
  const c = $('.ar-call', el); if (!c) return;
  c.textContent = text; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on');
  clearTimeout(c._t); c._t = setTimeout(() => c.classList.remove('on'), 1800);
}

// ---------- extras ----------
/** The select timer: counts down while nobody touches anything; at zero it picks the profile last used here. */
export function selectTimer(el, secs, { alive, zero }) {
  const box = $('.ar-timer', el); if (!box) return null;
  let left = secs;
  const paint = () => { $('b', box).textContent = String(left).padStart(2, '0'); box.classList.toggle('low', left <= 5); };
  const reset = () => { left = secs; paint(); };
  const evs = ['keydown', 'pointerdown', 'wheel', 'touchstart'];
  const stop = () => { clearInterval(t); for (const e of evs) removeEventListener(e, reset, true); };
  const t = setInterval(() => {
    if (!alive()) { stop(); return; }
    if (left > 0) { left -= 1; paint(); if (!left) zero(); }
  }, 1000);
  for (const e of evs) addEventListener(e, reset, true);
  paint();
  return { reset, stop };
}

/** Random select: run along the profiles, slowing down, and land on one. */
export function spin(count, from, select, done) {
  if (!count) return;
  const steps = Math.max(8, count * 2) + Math.floor(Math.random() * count); // about a second and a half in all
  let i = from, n = 0;
  const go = () => {
    i = (i + 1) % count; n += 1;
    select(i);
    if (n < steps) setTimeout(go, 40 + n * n * 0.6);
    else { feel.sound('select'); announce('random'); done(i); }
  };
  go();
}

/** The locked slot: a new challenger, not here yet. */
export function lockedSlot(el) {
  call(el, 'Here comes a new challenger!');
  toast('Here comes a new challenger! An admin can add a profile in Studio → Profiles.');
  feel.sound('back');
}

/** The arcade PIN pad: round buttons that type into the password field, with each digit landing as a hit. */
export function padHtml() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  return html`<div class="ar-pad"><div class="ar-chips" aria-hidden="true"></div><div class="ar-keys">${keys.map((k, i) => html`<button type="button" class="ar-key c${i % 5}" data-k="${k}">${k}</button>`)}
    <button type="button" class="ar-key del" data-k="del" aria-label="Delete">⌫</button><button type="submit" class="ar-key ok" aria-label="Sign in">OK</button></div></div>`;
}
export function paintChips(form) {
  const chips = $('.ar-chips', form); if (!chips) return;
  const n = form.password.value.length, slots = Math.max(4, n);
  chips.innerHTML = String(html`${Array.from({ length: slots }, (_, i) => html`<i class="${i < n ? `on c${i % 5}` : ''}">${i < n ? '★' : ''}</i>`)}<b>${n ? `${plural(n, 'hit')}` : ''}</b>`);
}
export function wirePad(form) {
  if (!$('.ar-pad', form)) return;
  form.classList.add('ar-padded');
  form.password.addEventListener('input', () => paintChips(form));
  $('.ar-keys', form).addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
    form.password.value = k === 'del' ? form.password.value.slice(0, -1) : form.password.value + k;
    feel.sound(k === 'del' ? 'back' : 'move');
    paintChips(form);
  });
  // Number keys still type while a pad button has the focus (a TV remote's digits, a keyboard).
  form.addEventListener('keydown', (e) => {
    if (e.target === form.password || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^[0-9]$/.test(e.key)) { form.password.value += e.key; paintChips(form); e.preventDefault(); }
    else if (e.key === 'Backspace') { form.password.value = form.password.value.slice(0, -1); paintChips(form); e.preventDefault(); }
  });
  paintChips(form);
}

/** After signing in, before HallFlix opens: a VS loading screen or a victory pose (any key or tap skips it). */
export async function outro(kind, a) {
  let fight = null;
  try { fight = (await Promise.race([api('GET', '/api/arcade/nextfight'), new Promise((r) => setTimeout(() => r(null), 1200))]))?.fight || null; } catch { /* no fight to show */ }
  const art = a.full ? html`<img src="${a.full}" alt="" style="${a.flip ? 'transform:scaleX(-1)' : ''}">` : a.portrait ? html`<img class="crop" src="${a.portrait}" alt="">` : html`<b class="ar-ghost">${(a.name[0] || '?').toUpperCase()}</b>`;
  const el = document.createElement('div');
  el.className = `ar-outro ${kind === 'victory' ? 'victory' : 'vs'}`;
  el.setAttribute('role', 'status');
  el.innerHTML = String(kind === 'victory'
    ? html`<i class="ar-o-burst" aria-hidden="true"></i><div class="ar-o-art">${art}</div><i class="ar-o-flash" aria-hidden="true"></i>
      <div class="ar-o-txt"><small>Player 1</small><b>${a.name}!</b><em>${fight ? `“Back for round two of ${fight.title}.”` : '“Let’s go!”'}</em></div>`
    : html`<div class="ar-o-p1">${art}<b>${a.name}</b></div><div class="ar-o-vs">VS</div>
      <div class="ar-o-cpu"><div class="ar-o-poster">${fight?.poster ? html`<img src="${fight.poster}" alt="">` : html`<b>?</b>`}</div><small>${fight ? (fight.sub ? `Picking up at ${fight.sub}` : 'Picking up where you left off') : 'Tonight’s pick'}</small><b>${fight?.title || 'Anything goes'}</b></div>
      <div class="ar-o-load"><span>Now loading</span><i><i></i></i></div>`);
  document.body.append(el);
  document.body.classList.add('ar-outro-on'); // the sign-in screen's pieces step aside; its background stays
  feel.sound('select');
  if (kind === 'victory') announce('youwin');
  await new Promise((res) => {
    let done = false;
    const end = () => { if (done) return; done = true; clearTimeout(t); removeEventListener('keydown', end, true); res(); };
    const t = setTimeout(end, kind === 'victory' ? 2200 : 2400);
    setTimeout(() => { if (!done) addEventListener('keydown', end, true); }, 300);
    el.addEventListener('pointerdown', end);
  });
}

// ---------- arranging the screen by dragging (the Studio's preview) ----------
// Saved as login.arena.place[layout][piece] = { x, y (% of the screen, top-left corner), s (scale) }. Placements are
// for TV and computer screens; phones keep each layout's own arrangement.
const PIECES = { card: ':scope > .ar-card', art: ':scope > .ar-figure', cover: ':scope > .ar-set', poster: ':scope > .ar-cpu' };
const PIECE_NAMES = { card: 'Name card', art: 'Full-length art', cover: 'Cover', poster: 'CPU poster' };
const cardName = (layout) => (LICENSES.has(layout) ? 'License' : ['dossier', 'comic'].includes(layout) ? 'File' : 'Name card');
/** Put each arranged piece where the Studio placed it. */
export function applyPlace(el, A) {
  const P = A.place?.[el.dataset.layout] || {};
  for (const [k, sel] of Object.entries(PIECES)) {
    const n = $(sel, el); if (!n) continue;
    const b = P[k];
    n.classList.toggle('ar-placed', !!b);
    if (b) { n.style.setProperty('--px', `${b.x}%`); n.style.setProperty('--py', `${b.y}%`); n.style.setProperty('--ps', String(b.s)); }
    else for (const v of ['--px', '--py', '--ps']) n.style.removeProperty(v);
  }
}
/** Arrange mode (the Studio's preview): drag a piece to move it, drag a corner to resize it. `send(piece, box)` saves. */
export function arrange(el, on, send) {
  el.classList.toggle('ar-arranging', !!on);
  for (const h of $$('.ar-handles', el)) h.remove();
  if (!on) return;
  const layout = el.dataset.layout;
  for (const [k, sel] of Object.entries(PIECES)) {
    const n = $(sel, el); if (!n || n.offsetParent === null) continue;
    const h = document.createElement('i');
    h.className = 'ar-handles'; h.dataset.piece = k;
    h.innerHTML = `<span>${k === 'card' ? cardName(layout) : PIECE_NAMES[k]}</span><b data-c="nw"></b><b data-c="ne"></b><b data-c="sw"></b><b data-c="se"></b>`;
    n.append(h);
  }
  if (el._arrangeWired) return;
  el._arrangeWired = true;
  el.addEventListener('pointerdown', (e) => {
    if (!el.classList.contains('ar-arranging') || e.button > 0) return;
    const h = e.target.closest('.ar-handles'); if (!h) return;
    e.preventDefault(); e.stopPropagation();
    const piece = h.dataset.piece, n = h.parentElement, corner = e.target.dataset?.c || '';
    const box = el.getBoundingClientRect();
    // A piece not yet arranged starts exactly where it is now.
    if (!n.classList.contains('ar-placed')) {
      const r = n.getBoundingClientRect();
      n.style.setProperty('--px', `${((r.left - box.left) / box.width) * 100}%`); n.style.setProperty('--py', `${((r.top - box.top) / box.height) * 100}%`); n.style.setProperty('--ps', '1');
      n.classList.add('ar-placed');
      n.style.setProperty('--ps', String(r.width / Math.max(1, n.offsetWidth)));
    }
    const w0 = n.offsetWidth, h0 = n.offsetHeight; // the piece's own size, before its scale
    const s0 = parseFloat(n.style.getPropertyValue('--ps')) || 1;
    const x0 = (parseFloat(n.style.getPropertyValue('--px')) / 100) * box.width, y0 = (parseFloat(n.style.getPropertyValue('--py')) / 100) * box.height;
    let x = x0, y = y0, s = s0;
    n.classList.add('ar-dragging');
    try { h.setPointerCapture(e.pointerId); } catch { /* fine */ }
    const paint = () => { n.style.setProperty('--px', `${(x / box.width) * 100}%`); n.style.setProperty('--py', `${(y / box.height) * 100}%`); n.style.setProperty('--ps', String(s)); };
    const move = (ev) => {
      const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY;
      if (!corner) { x = x0 + dx; y = y0 + dy; }
      else {
        // A corner resizes the piece in proportion, keeping the opposite corner where it is.
        const right = corner.endsWith('e'), bottom = corner.startsWith('s');
        const byW = (w0 * s0 + (right ? dx : -dx)) / w0, byH = (h0 * s0 + (bottom ? dy : -dy)) / h0;
        s = Math.max(0.25, Math.min(3, Math.max(byW, byH)));
        x = right ? x0 : x0 + w0 * s0 - w0 * s;
        y = bottom ? y0 : y0 + h0 * s0 - h0 * s;
      }
      paint();
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      n.classList.remove('ar-dragging');
      send(piece, { x: Math.round((x / box.width) * 1000) / 10, y: Math.round((y / box.height) * 1000) / 10, s: Math.round(s * 1000) / 1000 });
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  }, true);
}
