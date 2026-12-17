// The character select's newer layouts and its extras (Studio → Look and feel → Sign-in page → Character select).
// arena.js draws the screen; this file adds what each layout needs and the extras that work with any of them.
// Every piece draws over the sign-in background picture without covering it: art is cut out, panels are framed,
// and nothing fills the whole screen, so the background set up for the sign-in page always shows.
//
// Layouts: lineup (fighters standing side by side), carousel (a turning ring), hive (a honeycomb between P1 and P2),
// slices (diagonal strips), cards (a fanned hand), pixel (a 16-bit grid and a flight to the home stage),
// cpu (P1 against what that profile watched last), dossier (a fighter file).
// Extras: select timer, teams, costumes, a random-select tile, a locked "new challenger" slot, the home stage,
// an arcade PIN pad, and a moment after signing in (a VS loading screen or a victory pose).
import { $, $$, html, raw, api, toast } from './core.js';
import { announce } from './fight.js';
import * as feel from './feel.js';

export const LAYOUTS = new Set(['versus', 'roster', 'lineup', 'carousel', 'hive', 'slices', 'cards', 'pixel', 'cpu', 'dossier', 'eyes', 'comic', 'jumbo', 'intro', 'hud', 'cabinet', 'reveal', 'license', 'magazine']);
/** Layouts where each tile shows the profile's full-length art. */
export const FIGURES = new Set(['lineup', 'carousel', 'slices', 'cards']);
/** Layouts that show the stats line under the name. */
const STATS = new Set(['lineup', 'carousel', 'hive', 'slices', 'cards', 'pixel', 'cpu', 'eyes', 'comic', 'jumbo', 'intro', 'hud', 'cabinet', 'reveal', 'license', 'magazine']);
/** Layouts built around a set piece (a comic cover, a jumbotron...) with places for the full art and the close-up. */
export const SETS = new Set(['eyes', 'comic', 'jumbo', 'intro', 'hud', 'cabinet', 'license', 'magazine']);
/** Layouts where the tiles are a plain grid or row, so teams can group them. */
const TEAMS = new Set(['versus', 'roster', 'pixel', 'cpu', 'dossier', 'eyes', 'comic', 'jumbo', 'intro', 'hud', 'cabinet', 'reveal', 'license', 'magazine']);
export const teamsOn = (A, layout, roster) => A.teams === true && TEAMS.has(layout) && !(layout === 'versus' && roster);

// A fighting style from the main genre: "Thriller assassin", "Comedy trickster".
const STYLE = { Action: 'grappler', Adventure: 'explorer', Animation: 'rushdown', Comedy: 'trickster', Crime: 'enforcer', Documentary: 'tactician',
  Drama: 'striker', Family: 'all-rounder', Fantasy: 'mystic', History: 'veteran', Horror: 'brawler', Music: 'virtuoso', Mystery: 'detective',
  Romance: 'striker', 'Science Fiction': 'bruiser', 'Sci-Fi & Fantasy': 'bruiser', Thriller: 'assassin', War: 'veteran', Western: 'gunslinger' };
export const styleOf = (f) => (f?.genre ? `${f.genre} ${STYLE[f.genre] || 'fighter'}` : 'New challenger');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// A plain fighter's outline, for the empty P2 side of the honeycomb.
const FIGURE_SVG = raw(`<svg viewBox="0 0 100 150" aria-hidden="true"><circle cx="54" cy="22" r="13"/><path d="M38 38 Q54 32 70 38 L76 60 L90 50 L96 58 L78 76 L72 80 L74 104 L86 146 L70 146 L58 108 L52 108 L42 146 L24 146 L34 104 L34 80 L28 74 L12 60 L20 52 L34 62 Z"/></svg>`);

/** Inside a tile: the full-length art and name (figure layouts), and the card's back (cards). */
export function tileFigure(p, a, layout) {
  if (!FIGURES.has(layout)) return '';
  const src = a.full || a.portrait || a.tile, f = p.fighter || {};
  // The full art keeps the character's own adjustments (position, size, mirror) from the Studio.
  const adjust = a.full ? `--fx:${a.fullX}%;--fy:${a.fullY}%;--fs:${a.fullSize / 100};--flip:${a.flip ? -1 : 1}` : '';
  return html`<span class="ar-tile-fig" aria-hidden="true">${src ? html`<img class="${a.full ? '' : 'crop'}" src="${src}" alt="" draggable="false" style="${adjust}">` : html`<b>${(a.name[0] || '?').toUpperCase()}</b>`}</span>
    <span class="ar-tile-name" aria-hidden="true">${a.name}</span>
    ${layout === 'cards' ? html`<span class="ar-tile-rank" aria-hidden="true">${f.rank || ''}</span><span class="ar-tile-back" aria-hidden="true"><b>${a.name}</b><small>${styleOf(f)}</small>
      <dl>${f.rank ? html`<dt>Rank</dt><dd>${f.rank}</dd>` : ''}<dt>K.O.s</dt><dd>${f.month ?? 0} this month</dd><dt>Combo</dt><dd>${f.combo ?? 0} in a row</dd>${f.signature ? html`<dt>Special</dt><dd>${f.signature}</dd>` : ''}</dl>
      <em>Press again to play</em></span>` : ''}`;
}

/** The random-select and locked tiles, after the profiles. */
export function extraTiles(A) {
  const one = (x, label, aria) => html`<button class="ar-tile ar-extra" type="button" data-x="${x}" aria-label="${aria}"><span class="ar-tile-in"><b class="ar-x">${label}</b></span><span class="hf-edge" aria-hidden="true"></span></button>`;
  return html`${A.randomTile ? one('random', '?', 'Random select') : ''}${A.lockedSlot ? one('locked', '???', 'New challenger') : ''}`;
}

/** Extra pieces inside the name card: the stats line, the home stage, the costume switch, the dossier's stamp. */
export function cardExtras(A, layout) {
  return html`<div class="ar-meta" hidden></div><p class="ar-stage" hidden></p>
    ${A.costumes ? html`<div class="ar-costume"><button type="button" data-costume="-1" aria-label="Previous costume">◀</button><span><small>Costume</small><b></b></span><button type="button" data-costume="1" aria-label="Next costume">▶</button></div>` : ''}
    ${layout === 'dossier' ? html`<span class="ar-stamp" aria-hidden="true">Cleared to fight</span>` : ''}<p class="ar-call" aria-live="polite"></p>`;
}

// ---------- set pieces ----------
// Each set piece has a place for the full-length art (.ar-slot-full) and one for the close-up (.ar-slot-close);
// mountSet moves the screen's own art and close-up into them, so every Studio adjustment still applies.
// Text marked data-fill is filled in for the chosen profile (fillSet).
const SET_HTML = {
  eyes: () => html`<div class="ar-slot-full"></div><div class="ar-eyes" aria-hidden="true"><div class="ar-eyes-in"></div><span class="ar-eyes-name" data-fill="name"></span></div>`,
  comic: () => html`<div class="ar-cv"><div class="ar-cv-art ar-slot-full"></div><div class="ar-cv-mast"><b>HallFlix</b><span>Comics</span></div><div class="ar-cv-box ar-slot-close bare"></div>
    <span class="ar-cv-issue">No. <b data-fill="issue"></b></span><span class="ar-cv-price">25¢</span><span class="ar-cv-burst">First appearance!</span>
    <span class="ar-cv-title" data-fill="name"></span><span class="ar-cv-tag" data-fill="style"></span></div>`,
  jumbo: () => html`<div class="ar-jt"><div class="ar-jt-screen ar-slot-close bare"></div><span class="ar-jt-label" data-fill="name"></span></div>
    <div class="ar-jt-stage"><i class="ar-jt-beam l"></i><i class="ar-jt-beam r"></i><i class="ar-jt-floor"></i><div class="ar-slot-full"></div></div>`,
  intro: () => html`<div class="ar-slot-full"></div><div class="ar-tv"><div class="ar-tv-screen ar-slot-close bare"></div><div class="ar-tv-side"><i></i><i></i><span></span></div><span class="ar-tv-rec">● Character intro</span></div>`,
  hud: () => html`<div class="ar-hud-top"><div class="ar-hud-face ar-slot-close bare"></div>
    <div class="ar-hud-bar"><span class="ar-hud-name" data-fill="name"></span><i class="ar-hud-life"><i></i></i><span class="ar-hud-row"><i class="ar-hud-super"><i></i></i><span>Super Lv <b data-fill="level"></b></span></span></div>
    <span class="ar-hud-time">99</span></div><div class="ar-slot-full"></div>`,
  cabinet: () => html`<div class="ar-cab"><div class="ar-cab-side ar-slot-full"></div><div class="ar-cab-front"><div class="ar-cab-marquee ar-slot-close bare"></div>
    <div class="ar-cab-screen"><b data-fill="name"></b><small data-fill="rank"></small><span>Insert coin</span></div>
    <div class="ar-cab-panel"><i class="stick"></i><i class="b c0"></i><i class="b c1"></i><i class="b c2"></i><i class="b c3"></i></div><div class="ar-cab-coin"><i></i><i></i></div></div></div>`,
  license: () => html`<div class="ar-lic"><div class="ar-lic-ghost ar-slot-full"></div><header><b>HallFlix</b><span>Fighter license</span><em>Class <b data-fill="class"></b></em></header>
    <div class="ar-lic-photo ar-slot-close bare"></div>
    <dl class="ar-lic-dl"><dt>Name</dt><dd data-fill="name"></dd><dt>Style</dt><dd data-fill="style"></dd><dt>Rank</dt><dd data-fill="rank"></dd><dt>Home stage</dt><dd data-fill="stage"></dd><dt>K.O.s this month</dt><dd data-fill="kos"></dd></dl>
    <span class="ar-lic-sig" data-fill="name"></span><span class="ar-lic-no" data-fill="id"></span><i class="ar-lic-bar"></i><i class="ar-lic-holo"></i></div>`,
  magazine: () => html`<div class="ar-mag"><div class="ar-mag-mast">Fighter<small>HallFlix monthly · <span data-fill="month"></span></small></div><div class="ar-mag-art ar-slot-full"></div>
    <span class="ar-mag-rank" data-fill="rank"></span>
    <ul class="ar-mag-lines"><li><b data-fill="kos"></b>K.O.s this month</li><li><b data-fill="combo"></b>Best combo</li><li><b data-fill="sig"></b>Signature move</li></ul>
    <div class="ar-mag-pom"><div class="ar-mag-face ar-slot-close bare"></div><p><small>Player of the month</small><b data-fill="name"></b></p></div><i class="ar-mag-bar"></i></div>`,
};
/** Move the screen's full-length art and close-up into the set piece's places. */
export function mountSet(el) {
  const set = $('.ar-set', el); if (!set) return;
  const full = $('.ar-slot-full', set), close = $('.ar-slot-close', set);
  const fig = $(':scope > .ar-figure', el), pic = $('.ar-card .ar-portrait', el);
  if (full && fig) full.append(fig);
  if (close && pic) close.append(pic);
}
const CLASS = { Champion: 'S', Platinum: 'A', Gold: 'B', Silver: 'C', Bronze: 'D' };
/** Fill the set piece's words for profile p (shown as `name`, the i-th profile). */
export function fillSet(el, p, name, i) {
  const f = p.fighter || {};
  const v = { name, rank: f.rank || 'Unranked', style: styleOf(p.fighter), kos: String(f.month ?? 0), combo: String(f.combo ?? 0), level: String(f.level || 1),
    sig: f.signature || (p.fighter && !f.open ? 'Classified' : '—'), stage: f.stage || '—', issue: String(i + 1).padStart(2, '0'), id: `HF-${String(p.id).padStart(4, '0')}`,
    class: CLASS[(f.rank || '').split(' ')[0]] || 'D', month: new Date().toLocaleString(undefined, { month: 'long', year: 'numeric' }) };
  for (const n of $$('.ar-set [data-fill]', el)) n.textContent = v[n.dataset.fill] ?? '';
  const sup = $('.ar-hud-super > i', el); if (sup) sup.style.width = `${(((f.level || 1) % 10) + 1) * 10}%`;
}
/** Zoom-in reveal: the full art bursts out of the chosen tile, with a flash. */
export function revealFx(el) {
  const fig = $('.ar-figure', el), tile = $('.ar-tile.on', el), flash = $('.ar-flash', el);
  if (fig && tile) {
    const f = fig.getBoundingClientRect(), t = tile.getBoundingClientRect();
    fig.style.setProperty('--ox', `${Math.round(t.left + t.width / 2 - f.left)}px`); fig.style.setProperty('--oy', `${Math.round(t.top + t.height / 2 - f.top)}px`);
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const n of [fig, flash]) if (n) { n.classList.remove('rv'); void n.offsetWidth; n.classList.add('rv'); }
}

/** Extra pieces on the screen: the timer, P1 vs CPU's health bars and opponent, the honeycomb's P2, the 16-bit flight. */
export function shellExtras(A, layout) {
  return html`${SETS.has(layout) ? html`<div class="ar-set ar-set-${layout}">${SET_HTML[layout]()}</div>` : ''}${layout === 'reveal' ? html`<i class="ar-flash" aria-hidden="true"></i>` : ''}
    ${A.timer > 0 ? html`<div class="ar-timer" role="timer" aria-label="Select timer"><small>Time</small><b>${String(A.timer).padStart(2, '0')}</b></div>` : ''}
    ${layout === 'cpu' ? html`<div class="ar-hp" aria-hidden="true"><b>P1</b><i class="l"><i></i></i><span>99</span><i class="r"><i></i></i><b>CPU</b></div>
      <div class="ar-vs" aria-hidden="true">VS</div><section class="ar-cpu" aria-live="polite"><div class="ar-cpu-art"></div><small></small><b></b></section>` : ''}
    ${layout === 'hive' ? html`<div class="ar-p2" aria-hidden="true">${FIGURE_SVG}<small>P2</small><b>Press start<br>to join</b></div>` : ''}
    ${layout === 'pixel' ? html`<div class="ar-flight" hidden><p class="ar-fl-who"></p><div class="ar-fl-map" aria-hidden="true"><i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="c4"></i><i class="c5"></i><i class="path"></i><i class="from"></i>
      <svg class="plane" viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg><span class="ar-fl-dest"></span></div><p class="ar-fl-next"></p></div>` : ''}`;
}

// ---------- placing tiles ----------
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
/** Hex cells spiralling out from the middle (axial coordinates). */
function spiral(n) {
  const out = [[0, 0]];
  for (let k = 1; out.length < n; k++) {
    let q = DIRS[4][0] * k, r = DIRS[4][1] * k;
    for (let d = 0; d < 6; d++) for (let j = 0; j < k; j++) { out.push([q, r]); q += DIRS[d][0]; r += DIRS[d][1]; }
  }
  return out.slice(0, n);
}
/** The honeycomb's fixed places (the first profile in the middle), set once when the screen is drawn. */
export function placeHive(el) {
  const tiles = $$('.ar-grid > .ar-tile', el), cells = spiral(tiles.length);
  let rings = 0; while (1 + 3 * rings * (rings + 1) < tiles.length) rings++;
  $('.ar-grid', el).style.setProperty('--rings', String(rings));
  tiles.forEach((t, i) => { const [q, r] = cells[i]; t.style.setProperty('--hx', String(q * 0.8)); t.style.setProperty('--hy', String((r + q / 2) * 0.92)); });
}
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
/** Fill the stats line, the dossier, the home stage and the CPU opponent for profile p. */
export function fillInfo(el, p, A, layout) {
  const f = p.fighter, meta = $('.ar-meta', el);
  if (meta) {
    if (layout === 'dossier') {
      const bar = Math.min(100, ((f?.month || 0) / 30) * 100);
      meta.innerHTML = String(html`<small class="ar-file-no">File ${String((+$('.ar-tile.on', el)?.dataset.i || 0) + 1).padStart(2, '0')} · Household roster</small>
        <dl><dt>Fighting style</dt><dd>${f?.genre || '—'}</dd><dt>Rank</dt><dd class="gold">${f?.rank || 'Unranked'}</dd>
        <dt>K.O.s this month</dt><dd><i class="ar-bar-meter"><i style="width:${bar}%"></i></i>${f?.month ?? 0}</dd>
        <dt>Best combo</dt><dd>${plural(f?.combo || 0, 'episode')} in a row</dd>
        <dt>Signature move</dt><dd>${f?.signature || (f && !f.open ? 'Classified' : '—')}</dd><dt>Home stage</dt><dd>${f?.stage || '—'}</dd></dl>`);
      meta.hidden = false;
    } else if (STATS.has(layout) && f) {
      meta.innerHTML = String(html`<small class="ar-style">${styleOf(f)}</small><span class="ar-line">${f.rank} · ${plural(f.month, 'K.O.')} this month · best combo ${f.combo}</span>`);
      meta.hidden = false;
    } else meta.hidden = true;
  }
  const stage = $('.ar-stage', el);
  if (stage) { stage.hidden = !(A.homeStage && f?.stage); stage.textContent = f?.stage ? `Home stage: ${f.stage}` : ''; }
  const cpu = $('.ar-cpu', el);
  if (cpu) {
    const last = f?.last, locked = f && !f.open;
    $('.ar-cpu-art', cpu).innerHTML = last?.poster ? String(html`<img src="${last.poster}" alt="">`) : String(html`<b>${locked ? '?' : 'VS'}</b>`);
    $(':scope > small', cpu).textContent = locked ? 'CPU · next fight' : last ? `CPU · last fight${last.sub ? ` · ${last.sub}` : ''}` : 'CPU';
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

/** 16-bit: a plane flies across a map to the profile's home stage, then `done()` (any key or tap skips it). */
export function flight(el, p, name, done) {
  const box = $('.ar-flight', el); if (!box) { done(); return; }
  const f = p.fighter || {};
  $('.ar-fl-who', box).textContent = `${name} travels to`;
  $('.ar-fl-dest', box).textContent = f.stage || 'HallFlix';
  $('.ar-fl-next', box).textContent = f.last?.title ? `Next fight: ${f.last.title}` : 'Get ready';
  box.hidden = false; el.classList.add('ar-flying');
  feel.sound('select');
  let over = false;
  const end = (e) => {
    if (over) return; over = true;
    if (e?.type === 'keydown') { e.preventDefault(); e.stopImmediatePropagation(); }
    removeEventListener('keydown', end, true);
    box.hidden = true; el.classList.remove('ar-flying');
    done();
  };
  setTimeout(() => { if (!over) addEventListener('keydown', end, true); }, 250);
  box.onclick = end;
  setTimeout(end, matchMedia('(prefers-reduced-motion: reduce)').matches ? 900 : 2100);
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
