// Arcade mode (Studio → Appearance → HallFlix Modes → Arcade): HallFlix played like a fighting game.
// Title pages become fighter profiles, the player gets a round intro, health-bar HUD, combo counter, pause screen,
// K.O. splash and a CONTINUE? countdown; search becomes character select; My HallFlix gets a player card with
// unlocks; new arrivals announce themselves; collections climb like an arcade ladder; the screensaver becomes attract
// mode. An announcer, hit sounds and screen shake go on top. Every part has its own switch, and the whole mode has one.
import { $, $$, api, html, raw, icons, state, themeNow, logoUrl, toast, avatarStyle, fmtRuntime, tvSrc } from './core.js';

const tv = () => document.body.classList.contains('tv');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const bg = (u) => (u ? `background-image:url("${String(u).replace(/"/g, '%22')}")` : '');
const two = (n) => String(n).padStart(2, '0');
/** The HallFlix tier of a movie or show (its own letter if one was set in Artwork Studio, otherwise the score's). */
export const hfTitle = (hf) => (hf.set ? `HallFlix tier ${hf.tier} (set by hand)${hf.score ? ` · HallFlix score ${hf.score.toFixed(1)}` : ''}` : `HallFlix score ${hf.score?.toFixed(1)} / 10 · ${hf.tier} tier`);
export const hfTierHtml = (hf, cls = '') => (hf?.tier ? html`<span class="fz-tier t-${hf.tier} ${cls}" title="${hfTitle(hf)}">${hf.tier}</span>` : '');
const local = (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const muted = () => local('hf_sounds') === '0';

/** Arcade mode's settings in the look being shown. */
export const arcade = (t = themeNow()) => t?.modes?.arcade || {};
/** Is Arcade mode on, and this part of it? */
export const on = (part, t = themeNow()) => { const a = arcade(t); return a.enabled === true && (!part || a[part] !== false); };

// ---------- announcer, hits and shake ----------
const CALLS = {
  round: (v) => `Round ${v.n || 1}`, fight: () => 'Fight!', ko: () => 'K.O.!', perfect: () => 'Perfect!', clear: () => 'Season clear!',
  continue: () => 'Continue?', gameover: () => 'Game over', challenger: () => 'Here comes a new challenger!', select: () => 'Select your title',
  random: () => 'Random select!', joined: () => 'A new player has entered the ring!', unlocked: () => 'New move unlocked!', youwin: () => 'You win!',
};
/** What the announcer says for each call, for the Studio's list. */
export const CALL_NAMES = [['round', 'Round', '“Round 4” as an episode starts'], ['fight', 'Fight!', 'Right after the round'], ['ko', 'K.O.!', 'When a movie or episode ends'],
  ['perfect', 'Perfect!', 'Watched start to end without skipping ahead'], ['clear', 'Season clear!', 'The last episode of a season'], ['continue', 'Continue?', 'The countdown to the next episode'],
  ['gameover', 'Game over', 'Leaving the countdown, or an error'], ['challenger', 'New challenger', 'A new arrival is announced'], ['select', 'Select your title', 'Opening search'],
  ['random', 'Random select!', 'Surprise Me lands on a title'], ['joined', 'Player has entered', 'Someone joins a watch party'], ['unlocked', 'New move unlocked!', 'A new episode of a show on your roster'], ['youwin', 'You win!', 'Your year in review']];
const SOUND_URL = /^(\/(?!\/)|https?:\/\/)[^\s"'<>()\\]*$/i;
let lastCall = 0;
export function announce(call, vars = {}, { test = false, t = themeNow() } = {}) {
  if (!test && (!on('announcer', t) || muted() || state.preview)) return false;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive && !test) return false;
  const v = arcade(t).voice || {}, vol = Math.max(0, Math.min(1, Number.isFinite(+v.volume) ? +v.volume : 0.9));
  const clip = v.clips?.[call]?.url;
  if (clip && SOUND_URL.test(clip)) { const a = new Audio(clip); a.volume = vol; a.play().catch(() => {}); return true; }
  if (v.builtin === false || !window.speechSynthesis || !CALLS[call]) return false;
  try {
    const u = new SpeechSynthesisUtterance(CALLS[call](vars));
    u.pitch = 0.3; u.rate = call === 'challenger' ? 1 : 0.85; u.volume = vol;
    if (performance.now() - lastCall > 4000) speechSynthesis.cancel();
    lastCall = performance.now();
    speechSynthesis.speak(u);
    return true;
  } catch { return false; }
}

let ac = null;
/** A punchy hit: a low thump under a short burst of noise. Made on the spot, no files. */
export function hit(strength = 1) {
  if (!on('hits') || muted() || state.preview) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    const t = ac.currentTime, g = ac.createGain(), o = ac.createOscillator();
    o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.45 * strength, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.25);
    const len = Math.floor(ac.sampleRate * 0.09), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), ng = ac.createGain();
    n.buffer = buf; f.type = 'lowpass'; f.frequency.value = 2600; ng.gain.value = 0.28 * strength;
    n.connect(f).connect(ng).connect(ac.destination); n.start(t);
  } catch { /* no audio here */ }
}
/** Shake the screen a little, like a landed hit. */
export function shake(strength = 1) {
  if (!on('shake') || calm()) return;
  const b = document.body;
  b.style.setProperty('--fz-shake', `${Math.round(4 + 6 * strength)}px`);
  b.classList.remove('fz-shake'); void b.offsetWidth; b.classList.add('fz-shake');
  clearTimeout(shake.t); shake.t = setTimeout(() => b.classList.remove('fz-shake'), 460);
}

/** Overlays that play once and go: a splash on `root`, gone after `ms` or a tap/key. Resolves when gone. */
function splash(root, cls, inner, ms) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = `fz-splash ${cls}`;
    el.innerHTML = String(inner);
    root.append(el);
    let done = false;
    const end = () => { if (done) return; done = true; clearTimeout(timer); removeEventListener('keydown', key, true); el.classList.add('out'); setTimeout(() => { el.remove(); resolve(); }, 260); };
    const key = (e) => { if (!el.isConnected) return end(); if (['Enter', ' ', 'Escape', 'Backspace'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); end(); } };
    const timer = setTimeout(end, ms);
    el.addEventListener('click', (e) => { e.stopPropagation(); end(); });
    addEventListener('keydown', key, true);
  });
}

// ---------- the player ----------
/** The episode and season of a queue entry (episodes say "Show · S1 E4"). */
export function roundOf(entry) {
  const m = /^(.*) · S(\d+) E(\d+)$/.exec(entry?.subtitle || '');
  return m ? { show: m[1], season: +m[2], episode: +m[3] } : null;
}

/** VS screen while the title gets ready: you against the title. */
export function versus(root, main) {
  const p = state.profile || {}, r = roundOf(main);
  return splash(root, 'fz-vs', html`<div class="fz-vs-side me"><div class="fz-vs-face" style="${p.avatar ? '' : avatarStyle(p)}">${p.avatar ? html`<img src="${p.avatar}" alt="">` : (p.name || '?')[0].toUpperCase()}</div>
      <b>${p.name || 'Player 1'}</b><small>P1</small></div>
    <div class="fz-vs-mark" aria-hidden="true">VS</div>
    <div class="fz-vs-side them"><div class="fz-vs-art" style="${bg(main.backdrop)}">${main.logo ? html`<img src="${main.logo}" alt="">` : !main.backdrop ? html`<b>${r ? r.show : main.title}</b>` : ''}</div>
      <b>${r ? r.show : main.title}</b><small>${r ? `S${r.season} · E${r.episode}` : main.subtitle || 'Challenger'}</small></div>
    <p class="fz-vs-load">Loading<i></i></p>`, 1900);
}

/** "ROUND 4 / FIGHT!" as an episode (or movie) starts. Doesn't block: the picture runs underneath. */
export function roundIntro(root, entry) {
  const r = roundOf(entry), n = r ? r.episode : 1;
  const el = document.createElement('div');
  el.className = 'fz-round';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = String(html`<p>${r ? `Season ${r.season} · Episode ${r.episode}` : entry.title}</p><b>Round ${n}</b><strong>Fight!</strong>`);
  root.append(el);
  announce('round', { n });
  setTimeout(() => { announce('fight'); shake(0.6); }, 1050);
  setTimeout(() => el.classList.add('out'), 2300);
  setTimeout(() => el.remove(), 2700);
}

// Episode combos: episodes started within 20 minutes of the last one finishing (on this device) keep a combo going.
const COMBO = 'hf.fz.combo';
export function comboFor(entry) {
  if (!roundOf(entry)) { sessionStorage.removeItem(COMBO); return 0; }
  let c = {};
  try { c = JSON.parse(sessionStorage.getItem(COMBO) || '{}'); } catch { /* fresh */ }
  const n = c.show === entry.showId && Date.now() - (c.at || 0) < 20 * 60e3 ? (c.n || 1) + 1 : 1;
  try { sessionStorage.setItem(COMBO, JSON.stringify({ show: entry.showId, n, at: 0 })); } catch { /* private mode */ }
  return n;
}
export function comboFinished(entry) {
  try { const c = JSON.parse(sessionStorage.getItem(COMBO) || '{}'); if (c.show === entry.showId) sessionStorage.setItem(COMBO, JSON.stringify({ ...c, at: Date.now() })); } catch { /* fine */ }
}

/** The health-bar HUD: time watched draining the title's bar on the left, time left on the right, a clock between. */
export function hudMount(root, entry, combo) {
  $('.fz-hud', root)?.remove();
  const r = roundOf(entry), p = state.profile || {};
  root.classList.add('fz-hud-on');
  $('.ui', root).insertAdjacentHTML('afterbegin', String(html`<div class="fz-hud" aria-hidden="true">
    <div class="fz-side l"><div class="fz-bar"><i></i></div><div class="fz-names"><b>${p.name || 'P1'}</b><small class="fz-done"></small></div></div>
    <div class="fz-clock"><b>--</b><small>min left</small></div>
    <div class="fz-side r"><div class="fz-bar"><i></i></div><div class="fz-names"><small class="fz-left"></small><b>${r ? r.show : entry.title}</b></div></div>
    ${combo > 1 ? html`<div class="fz-combo"><b>${combo}</b><span>Episode<br>combo!</span></div>` : ''}</div>`));
}
export function hudUpdate(root, t, dur, entry) {
  const h = $('.fz-hud', root);
  if (h && dur > 0) {
    const pct = Math.max(0, Math.min(100, (t / dur) * 100));
    $('.l .fz-bar i', h).style.width = `${pct}%`;
    $('.r .fz-bar i', h).style.width = `${100 - pct}%`;
    const left = Math.max(0, dur - t), mins = Math.ceil(left / 60);
    $('.fz-clock b', h).textContent = mins > 99 ? '99+' : String(mins);
    const clock = (s) => `${Math.floor(s / 60)}:${two(Math.floor(s % 60))}`;
    $('.fz-done', h).textContent = `${clock(t)} watched`;
    $('.fz-left', h).textContent = `${clock(left)} to go`;
    h.classList.toggle('low', left < 300);
  }
  // Super move: the meter on Skip intro fills as the intro plays.
  const m = entry?.marks, btn = $('.skipintro', root);
  if (btn && m?.introEnd > 0) btn.style.setProperty('--fz-meter', `${Math.max(0, Math.min(100, ((t - (m.introStart || 0)) / Math.max(1, m.introEnd - (m.introStart || 0))) * 100))}%`);
}
export function superSkip(root) {
  const b = $('.skipintro', root);
  if (!b || b.classList.contains('fz-super')) return;
  b.classList.add('fz-super');
  b.innerHTML = String(html`<span>Super move</span> Skip intro ${raw(icons.next)}`);
}

/** The K.O. splash as a title ends: PERFECT when nothing was skipped, SEASON CLEAR after a season's last episode. */
export function knockout(root, { perfect = false, clear = '' } = {}) {
  hit(1.2); shake(1.4);
  announce(clear ? 'clear' : perfect ? 'perfect' : 'ko');
  return splash(root, `fz-ko ${clear ? 'clear' : ''}`, html`<b>${clear ? clear : 'K.O.'}</b>${perfect && !clear ? html`<strong>Perfect!</strong>` : clear ? html`<strong>K.O.</strong>` : ''}`, clear ? 2400 : 1700);
}

/**
 * CONTINUE? instead of the little "Up next" box: K.O. and the episode just finished, a stopwatch dial counting down,
 * Play next and Cancel (the same data-act buttons, so the player's countdown, keys and wiring hold), and the next
 * episode as a slanted 3D "Next challenger" board with the show's own poster, its number and name, show and length.
 */
export function continueHtml(next, seconds, entry) {
  const r = roundOf(entry), s = next.show || {};
  const done = r ? `Episode ${two(r.episode)} complete` : 'Round complete';
  const art = next.poster || next.backdrop || '';
  const mins = next.runtime ? `${Math.round(next.runtime / 60)} min` : '';
  return html`<div class="upnext fz-continue" style="--fz-secs:${seconds}s" role="dialog" aria-label="Continue to the next episode?">
    <div class="fz-c-bg" style="${bg(entry?.backdrop || next.backdrop)}" aria-hidden="true"></div><div class="fz-c-fade" aria-hidden="true"></div>
    <div class="fz-c-main">
      <div class="fz-c-brand" aria-hidden="true"><img src="${logoUrl()}" alt="" onerror="this.remove()"></div>
      <p class="fz-c-tag"><span>K.O.</span><i>/</i>${done}</p><h2>Continue?</h2>
      <div class="fz-c-count"><div class="fz-c-dial"><i class="fz-c-ring"></i><b class="n" aria-live="off">${seconds}</b></div></div>
      <div class="actions"><button class="btn primary" data-act="playnext">${icons.play}<span>Play next</span></button><button class="btn" data-act="cancelnext">Cancel</button></div></div>
    <div class="fz-c-next"><div class="fz-c-board ${next.poster ? '' : 'wide'}">
      <small>Next challenger</small>
      <div class="fz-c-art">${art ? html`<img src="${art}" alt="" draggable="false" onerror="this.remove()">` : ''}</div>
      <div class="fz-c-plate"><b>${s.episode ? html`<em>${two(s.episode)}</em> ` : ''}${next.title}</b><span>${[s.title, mins].filter(Boolean).join('  /  ')}</span></div>
      <i class="fz-c-sheen" aria-hidden="true"></i></div></div></div>`;
}

/** The pause screen: Resume, Move list (episodes), Settings and Quit. */
export function pauseShow(root, entry) {
  if ($('.fz-pause', root)) return;
  const r = roundOf(entry);
  root.insertAdjacentHTML('beforeend', String(html`<div class="fz-pause" role="dialog" aria-label="Paused"><div class="fz-p-in">
    <h2>Pause</h2><p>${r ? `${r.show} · Round ${r.episode}` : entry.title}</p>
    <div class="fz-p-menu">
      <button class="fz-p-btn" data-act="toggle">Resume</button>
      ${entry.showId ? html`<button class="fz-p-btn" data-act="episodes">Move list</button>` : ''}
      <button class="fz-p-btn" data-act="subs">Subtitles</button>
      <button class="fz-p-btn" data-act="quality">Settings</button>
      <button class="fz-p-btn" data-act="back">Quit to Stage Select</button>
    </div></div></div>`));
  if (tv() || document.activeElement === document.body || !root.contains(document.activeElement)) $('.fz-p-btn', root)?.focus({ preventScroll: true });
}
export const pauseHide = (root) => $('.fz-pause', root)?.remove();

// ---------- title pages: the fighter profile ----------
export function profile(o, d, { pct = 0 } = {}) {
  const sheet = $('.sheet', o);
  if (!sheet || !['movie', 'show'].includes(d.kind)) return;
  sheet.classList.add('fz-profile');
  const eps = (d.seasons || []).filter((s) => s.number > 0 || d.seasons.length === 1).flatMap((s) => s.episodes);
  const seen = eps.filter((e) => e.progress?.watched).length;
  const run = d.kind === 'show' ? (eps.length ? Math.round((seen / eps.length) * 100) : 0) : d.progress?.watched ? 100 : Math.round(pct);
  const avg = d.kind === 'show' ? Math.round(eps.reduce((a, e) => a + (e.runtime || 0), 0) / Math.max(1, eps.filter((e) => e.runtime).length) / 60) : Math.round((d.runtime || 0) / 60);
  const bars = [
    d.hf?.tier ? ['HallFlix', Math.round((d.hf.score || 0) * 10), d.hf.score ? d.hf.score.toFixed(1) : '', 'gold hf', d.hf] : d.score ? ['Rating', Math.round(d.score * 10), d.score.toFixed(1), 'gold'] : null,
    ['Your run', run, d.kind === 'show' ? `${seen}/${eps.length}` : `${run}%`, 'cyan'],
    avg ? ['Length', Math.min(100, Math.round((avg / (d.kind === 'show' ? 70 : 180)) * 100)), `${avg}m`, 'green'] : null,
  ].filter(Boolean);
  $('.topmeta', sheet)?.insertAdjacentHTML('afterend', String(html`<div class="fz-stats">${bars.map(([k, w, v, c, hf]) => html`<div class="fz-stat ${c}" ${hf ? raw(`title="${hfTitle(hf).replace(/"/g, '')}"`) : ''}><span>${k}</span><i><b style="width:${w}%"></b></i><em>${hf ? hfTierHtml(hf, 'in-stat') : ''}${v}</em></div>`)}</div>`));
  const label = $('.playbig > span', sheet);
  const first = label?.firstChild;
  const style = arcade().titleStyle;
  if (style === 'coastal' || style === 'sunset' || style === 'city') posterEdition(sheet, d, style, { pct, label });
  else if (first?.nodeType === 3) first.textContent = first.textContent.replace(/^Play\b/, 'Fight').replace(/^Resume\b/, 'Continue');
  const tab = $('[data-stab="episodes"]', sheet);
  if (tab) tab.textContent = 'Move list';
  if (on('legend') && tv()) sheet.insertAdjacentHTML('beforeend', String(html`<footer class="fz-legend" aria-hidden="true"><span><b class="a">OK</b> Select</span><span><b class="b">◀</b> Back</span><span><b class="c">☰</b> Move list</span></footer>`));
}

// ---------- title pages: the poster edition (Coastal Rush, City Sunset) ----------
// The title's own poster, whole and untouched, framed on the right; the title logo (or the name), the stat plates and
// the actions on the left; the tabs and a rail of real episodes or titles below. The backdrop, logo and poster are the
// ones HallFlix already has; the paint, stripes and masks are separate layers on top of the backdrop, never on it.
const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`; };
/** The signed-in profile's full-length fighter art (Sign-in → Characters), if it has one. */
function fighterArt() {
  const c = themeNow()?.login?.arena?.cast?.[state.profile?.id] || {};
  return c.full ? { src: tvSrc(c.full), flip: !!c.flip } : null;
}
function posterEdition(sheet, d, style, { pct, label }) {
  sheet.dataset.titleStyle = style;
  const top = $('.top', sheet), inner = $('.top .in', sheet);
  if (!top || !inner) return;
  // Play, Resume with where you are, or Continue the episode; the button keeps its own link and progress.
  const first = label?.firstChild;
  if (first?.nodeType === 3) {
    if (d.kind === 'show') first.textContent = first.textContent.replace(/^Resume\b/, 'Continue');
    const small = $('small', label);
    if (d.kind === 'movie' && pct && small) { small.textContent = clock(d.progress?.position); small.setAttribute('aria-label', `from ${small.textContent}`); }
  }
  // My List says so, and keeps its own toggle (the label survives it: views.js re-adds it).
  const list = $('[data-list]', sheet);
  if (list) { list.dataset.label = 'My List'; list.insertAdjacentHTML('beforeend', '<span>My List</span>'); }
  // A small brand mark, the paint layer, and the poster (and/or the fighter art) in their own column.
  inner.insertAdjacentHTML('afterbegin', String(html`<div class="pe-brand" aria-hidden="true"><img src="${logoUrl()}" alt="" onerror="this.remove()"></div>`));
  top.insertAdjacentHTML('afterbegin', '<div class="pe-paint" aria-hidden="true"><i></i></div>');
  const want = arcade().titleArt, fighter = want !== 'poster' ? fighterArt() : null;
  const showPoster = want !== 'none' && (!fighter || want === 'both');
  const angle = arcade().posterAngle === 'flat' ? 'flat' : 'slant';
  top.insertAdjacentHTML('beforeend', String(html`<div class="pe-art ${fighter ? `with-fighter ${want}` : ''} ${want === 'none' ? 'empty' : ''}" data-angle="${angle}" aria-hidden="true">
    ${fighter ? html`<img class="pe-fighter ${fighter.flip ? 'flip' : ''}" src="${fighter.src}" alt="" draggable="false">` : ''}
    ${showPoster ? html`<div class="pe-frame">${angle === 'slant' ? raw('<i></i>') : ''}${on('tiers') && d.hf?.tier ? hfTierHtml(d.hf, 'pe-tier') : ''}${d.poster ? html`<img class="pe-poster" src="${d.poster}" alt="" draggable="false">` : ''}<div class="pe-plate"><b>${d.title}</b><small>${d.year || ''}</small></div></div>` : ''}</div>`));
  const img = $('.pe-poster', top);
  if (img) {
    const bad = () => img.remove(); // the plate underneath shows the title and year instead
    img.onerror = bad;
    if (img.complete && !img.naturalWidth) bad();
  }
  if ($('.pe-fighter', top)) $('.pe-fighter', top).onerror = (e) => e.target.remove();
  if (style === 'city') cityArt(sheet, d);
  fitTitle(sheet);
  // The scores, the summary and who's in it, and the ticket stub come first; then the tabs (More like this, Cast,
  // Details) and their rail. The cast list moves into its own Cast tab.
  const body = $('.body', sheet), stabs = $('.stabs', sheet);
  if (body && stabs) {
    const panes = $$('.spane', sheet);
    // Cast gets its own tab when the title has a cast (unless the Palace roster is showing it its own way).
    const castList = $('.body > .cast', sheet), castH = $('.body > .cast-h', sheet);
    if (castList && !$('[data-stab="cast"]', stabs)) {
      const pane = document.createElement('section');
      pane.className = 'spane'; pane.dataset.pane = 'cast'; pane.hidden = true;
      pane.append(castList);
      castH?.remove();
      const btn = document.createElement('button');
      btn.setAttribute('role', 'tab'); btn.dataset.stab = 'cast'; btn.setAttribute('aria-selected', 'false'); btn.textContent = 'Cast';
      const after = $('[data-stab="episodes"]', stabs) || $('[data-stab="similar"]', stabs);
      if (after) after.after(btn); else stabs.prepend(btn);
      panes.push(pane);
    }
    const last = $$('.spane', sheet).pop();
    for (const pane of panes) if (!pane.isConnected) (last || stabs).after(pane);
  }
}

/**
 * Keep every letter of the title in view: it wraps only between words (never inside one), and if a word is still
 * wider than its column, or the title runs past three lines, the lettering steps down until it all fits. Re-fits when
 * the window changes size while the page is open.
 */
function fitTitle(sheet) {
  const h1 = $('.top .in > h1', sheet);
  if (!h1) return;
  // The lettering's own extent (not the padding kept for slanted tips): its widest line, and how many lines it takes.
  const measure = () => {
    const rects = [];
    const walk = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) { const r = document.createRange(); r.selectNodeContents(n); rects.push(...[...r.getClientRects()].filter((x) => x.width > 1)); }
    const left = h1.getBoundingClientRect().left + (parseFloat(getComputedStyle(h1).paddingLeft) || 0);
    const right = Math.max(0, ...rects.map((x) => x.right));
    const lines = new Set(rects.map((x) => Math.round(x.top / 4))).size;
    return { wide: right - left > h1.clientWidth - (parseFloat(getComputedStyle(h1).paddingRight) || 0) + 1, lines };
  };
  const fit = () => {
    if (!h1.isConnected) { removeEventListener('resize', onResize); return; }
    h1.style.fontSize = '';
    const start = parseFloat(getComputedStyle(h1).fontSize) || 64, min = Math.max(22, start * 0.42);
    let size = start;
    for (let i = 0; i < 24 && size > min; i += 1) {
      const m = measure();
      if (!m.wide && m.lines <= 3) break;
      size *= 0.93; h1.style.fontSize = `${size}px`;
    }
  };
  let t = 0;
  const onResize = () => { clearTimeout(t); t = setTimeout(fit, 150); };
  requestAnimationFrame(fit);
  document.fonts?.ready?.then(() => h1.isConnected && fit());
  addEventListener('resize', onResize);
}

// ---------- title pages: City Art (a painted city scene behind the poster edition) ----------
// Six painted scenes, picked by the viewer's own clock (auto) or by name. A backdrop chosen in Artwork Studio always
// wins; if a scene fails to load the title's backdrop (then the site background) stays. The picture is decoded before
// it fades in (350 ms), only the size the screen needs is loaded, and auto re-checks the clock while the page is open.
export const SCENES = [
  { id: 'la-morning', name: 'Downtown AM', from: 6, to: 11, type: 'block' },
  { id: 'la-midday', name: 'Hollywood Midday', from: 11, to: 16, type: 'script' },
  { id: 'la-golden', name: 'Golden Hour', from: 16, to: 17, type: 'block' },
  { id: 'la-ridge', name: 'Sunset Ridge', from: 17, to: 19, type: 'block' },
  { id: 'la-twilight', name: 'Hollywood Dusk', from: 19, to: 20, type: 'block' },
  { id: 'memphis', name: 'Memphis', from: 20, to: 6, type: 'script' },
];
export function sceneFor(choice, hour = new Date().getHours()) {
  if (choice && choice !== 'auto') return SCENES.find((s) => s.id === choice) || null;
  return SCENES.find((s) => (s.from < s.to ? hour >= s.from && hour < s.to : hour >= s.from || hour < s.to)) || SCENES[0];
}
const sceneSrc = (s) => `/arcade/scenes/${s.id}-${Math.min(innerWidth, 1920) * (devicePixelRatio || 1) > 1100 ? 1672 : 960}.webp`;
function cityArt(sheet, d) {
  const top = $('.top', sheet), A = arcade();
  const lettering = (s) => (A.cityType === 'block' || A.cityType === 'script' ? A.cityType : s?.type || 'block');
  const own = d.backdropChosen || A.scene === 'backdrop';
  sheet.dataset.cityType = lettering(own ? null : sceneFor(A.scene));
  // The lettering sits on its own layer, so the red speed streaks can run behind it.
  const h1 = $('.top .in > h1', sheet);
  if (h1 && !$('.pe-t', h1)) { const t = document.createElement('span'); t.className = 'pe-t'; t.append(...h1.childNodes); h1.append(t); }
  // The season and episode count on the right of the tabs, from the real seasons.
  const stabs = $('.stabs', sheet), season = d.seasons?.find((s) => s.number > 0) || d.seasons?.[0];
  if (stabs && season && !$('.pe-count', stabs)) stabs.insertAdjacentHTML('beforeend', String(html`<span class="pe-count" aria-hidden="true">Season ${two(season.number)}  /  ${two(season.episodes.length)} episodes</span>`));
  // A gentle tilt of the poster toward the pointer (under 6°), never with reduced motion, touch or a TV remote.
  const art = $('.pe-art', top);
  if (art && matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) {
    top.addEventListener('pointermove', (e) => { const r = top.getBoundingClientRect(); art.style.setProperty('--pe-tx', `${(((e.clientX - r.left) / r.width) - 0.5) * 8}deg`); art.style.setProperty('--pe-ty', `${(0.5 - ((e.clientY - r.top) / r.height)) * 5}deg`); });
    top.addEventListener('pointerleave', () => { art.style.removeProperty('--pe-tx'); art.style.removeProperty('--pe-ty'); });
  }
  if (own) return; // the title's own backdrop stays, as it is
  // How the city sits: full (everything) or split (left, with the title's backdrop on the right); how strongly it shows,
  // and how dark the shading behind the text is.
  const num = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
  sheet.dataset.sceneLayout = A.sceneLayout === 'split' ? 'split' : 'full';
  sheet.style.setProperty('--pe-scene-op', String(num(A.sceneOpacity, 100, 0, 100) / 100));
  sheet.style.setProperty('--pe-shade', String(num(A.sceneShade, 100, 0, 100) / 100));
  sheet.style.setProperty('--pe-split', `${num(A.sceneSplit, 50, 30, 70)}%`);
  top.insertAdjacentHTML('afterbegin', '<div class="pe-scene" aria-hidden="true"></div>');
  const layer = $('.pe-scene', top), brand = $('.pe-brand', sheet);
  let shown = null;
  const show = (s) => {
    if (!s || s.id === shown?.id) return;
    const img = new Image();
    img.src = sceneSrc(s);
    (img.decode ? img.decode() : new Promise((ok, no) => { img.onload = ok; img.onerror = no; })).then(() => {
      if (!sheet.isConnected) return;
      const pic = document.createElement('i');
      pic.style.backgroundImage = `url("${img.src}")`;
      layer.append(pic);
      requestAnimationFrame(() => pic.classList.add('lit'));
      setTimeout(() => [...layer.children].slice(0, -1).forEach((x) => x.remove()), 400);
      top.classList.add('has-scene');
      sheet.dataset.cityType = lettering(s);
      shown = s;
      const n = SCENES.indexOf(s) + 1;
      $('.pe-scene-name', sheet)?.remove();
      brand?.insertAdjacentHTML('afterend', String(html`<span class="pe-scene-name" aria-hidden="true">${two(n)}  /  ${s.name}</span>`));
    }).catch(() => {}); // the title's backdrop (or the site background) simply stays
  };
  show(sceneFor(A.scene));
  if (A.scene === 'auto') {
    const t = setInterval(() => {
      if (!sheet.isConnected) return clearInterval(t);
      if (document.hidden || document.querySelector('#player:not([hidden])')) return; // nothing while hidden or playing
      show(sceneFor('auto'));
    }, 60000);
  }
}

// ---------- search: character select ----------
export function select(view, term, d, cardHtml) {
  const items = (d?.items || []).filter((x) => x.poster || x.backdrop);
  if (!term.trim() || !items.length) {
    view.innerHTML = String(html`<div class="page fz-select"><header class="fz-sel-head"><h1>Select your title</h1></header>
      <div class="empty"><p>${term.trim() ? 'No fighters match that. Try a title, a person, a genre, or describe what you want.' : 'Type a title, a person or a genre, or describe what you want, like “funny movies from the 90s”.'}</p></div></div>`);
    if (!term.trim()) announce('select');
    return;
  }
  view.innerHTML = String(html`<div class="page fz-select"><header class="fz-sel-head"><h1>Select your title</h1><span class="fz-sel-n">${items.length} fighter${items.length === 1 ? '' : 's'}</span>
      ${d.understood?.length ? html`<p class="understood">${d.understood.map((u) => html`<span class="chip on">${u}</span>`)}</p>` : ''}</header>
    <div class="fz-sel-board"><div class="fz-cells">${items.map((it, i) => html`<div class="fz-cell" data-i="${i}">${cardHtml(it)}</div>`)}</div>
      <aside class="fz-sel-pick" aria-live="polite"><div class="fz-sel-top"><b>P1 · ${state.profile?.name || ''}</b><span class="fz-sel-kind"></span></div>
        <div class="fz-sel-art"><b></b></div><p class="fz-sel-meta"></p>
        <div class="fz-sel-go"><button class="btn primary fz-confirm" data-sel-go>Confirm »</button><button class="btn" data-sel-random>? Random select</button></div></aside></div></div>`);
  const pick = $('.fz-sel-pick', view);
  let cur = -1;
  const show = (i) => {
    if (i === cur || !items[i]) return;
    cur = i;
    const it = items[i];
    for (const c of $$('.fz-cell', view)) c.classList.toggle('on', +c.dataset.i === i);
    $('.fz-sel-art', pick).setAttribute('style', bg(it.poster || it.backdrop));
    $('.fz-sel-art b', pick).textContent = it.title;
    $('.fz-sel-kind', pick).textContent = { movie: 'Movie', show: 'Show', book: 'Book', series: 'Comic', album: 'Album' }[it.kind] || '';
    $('.fz-sel-meta', pick).textContent = [it.score ? `★ ${it.score.toFixed(1)}` : '', it.year, (it.genres || [])[0]].filter(Boolean).join('  ·  ');
  };
  const open = (i) => { const a = $(`.fz-cell[data-i="${i}"] a`, view); hit(); shake(0.5); a?.click(); };
  show(0);
  view.addEventListener('pointerover', (e) => { const c = e.target.closest('.fz-cell'); if (c) show(+c.dataset.i); });
  view.addEventListener('focusin', (e) => { const c = e.target.closest('.fz-cell'); if (c) show(+c.dataset.i); });
  $('[data-sel-go]', view).onclick = () => open(cur);
  $('[data-sel-random]', view).onclick = () => { const i = Math.floor(Math.random() * items.length); show(i); setTimeout(() => open(i), 420); };
}

// ---------- My HallFlix: the player card ----------
export async function card(view) {
  const hub = $('.hub', view);
  if (!hub) return;
  let c;
  try { c = await api('GET', `/api/arcade/card?tz=${new Date().getTimezoneOffset()}`); } catch { return; }
  if (!hub.isConnected) return;
  const p = state.profile || {};
  const span = Math.max(1, c.nextXp - c.levelXp), into = Math.max(0, Math.min(100, ((c.xp - c.levelXp) / span) * 100));
  const stats = [[c.kos, 'K.O.s · titles finished', 'p'], [c.bestCombo, 'Best episode combo', 'p'], [`${c.hours}h`, 'Time in the arena', 'c'], [c.mainGenre || '—', 'Main genre', 'c'],
    [c.streak ? `${c.streak} day${c.streak === 1 ? '' : 's'}` : '—', 'Win streak', 'g'], [c.seasons, 'Seasons cleared', 'g']];
  $('.hub-head', hub)?.insertAdjacentHTML('afterend', String(html`<section class="fz-card" aria-label="Player card">
    <div class="fz-pc"><div class="fz-pc-in">
      <div class="fz-pc-who"><div class="fz-pc-face" style="${p.avatar ? '' : avatarStyle(p)}">${p.avatar ? html`<img src="${p.avatar}" alt="">` : (p.name || '?')[0].toUpperCase()}</div>
        <div><small>P1 · Player card</small><h2>${c.name}</h2><span>Rank: ${c.rank} ${c.division} · Lv ${c.level}</span></div></div>
      <div class="fz-pc-xp"><div><span>XP to Lv ${c.level + 1}</span><span>${Math.max(0, c.nextXp - c.xp)} XP to go</span></div><i><b style="width:${into}%"></b></i></div>
      <div class="fz-pc-stats">${stats.map(([v, k, t]) => html`<div class="${t}"><b>${v}</b><span>${k}</span></div>`)}</div>
      <div class="fz-ladder-strip" aria-label="Rank ladder">${c.ladder.map((n, i) => html`<span class="${i === c.step ? 'on' : i < c.step ? 'past' : ''}">${n}</span>`)}</div>
    </div></div>
    <div class="fz-unlocks"><header><h2>Unlocks</h2><span>${c.earned} / ${c.total} earned</span></header>
      <div class="fz-badges">${c.unlocks.map((u) => html`<div class="fz-badge ${u.earned ? 'got' : 'locked'} b-${u.id}"><i>${u.earned || u.secret ? u.badge : '?'}</i><b>${u.earned || u.secret ? u.name : 'Locked'}</b><small>${u.desc}</small></div>`)}</div></div>
  </section>`));
}

// ---------- Home: a new challenger, and Training Mode ----------
let challenged = false;
export async function challenger() {
  if (challenged || !state.profile || state.preview || !on('challenger')) return;
  const k = `hf.fz.seen.${state.profile.id}`, after = +local(k, 0);
  let r;
  try { r = await api('GET', `/api/arcade/challenger?after=${after}`); } catch { return; }
  if (r.latest) keep(k, String(r.latest));
  if (!after || !r.item || !location.hash.match(/^#\/?$/) || !$('#player').hidden || $('#overlay').childElementCount) return;
  challenged = true;
  const it = r.item;
  const el = document.createElement('div');
  el.className = 'fz-challenger';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'A new title arrived');
  el.innerHTML = String(html`<div class="fz-ch-band"><b>Here comes a new challenger!</b></div>
    <div class="fz-ch-body"><div class="fz-ch-art" style="${bg(it.poster || it.backdrop)}"><b>${it.title}</b></div>
      <div class="fz-ch-txt"><small>Just entered ${state.libraries.find((l) => l.id === +it.library)?.name || 'HallFlix'}</small><h2>${it.title}</h2>
        <p>${[it.score ? `★ ${it.score.toFixed(1)}` : '', it.year, (it.genres || []).slice(0, 2).join(', '), it.runtime ? fmtRuntime(it.runtime) : ''].filter(Boolean).join('  ·  ')}</p>
        <div class="actions"><a class="btn primary fz-confirm" href="#/title/${it.id}" data-ch-go>Accept challenge</a><button class="btn" data-ch-list>+ Roster</button><button class="btn ghost" data-ch-x>Not now</button></div></div></div>`);
  document.body.append(el);
  announce('challenger'); shake(1);
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); removeEventListener('keydown', esc, true); };
  const esc = (e) => { if (['Escape', 'Backspace', 'BrowserBack', 'GoBack'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', esc, true);
  el.onclick = async (e) => {
    if (e.target.closest('[data-ch-go]')) { close(); return; }
    if (e.target.closest('[data-ch-x]') || e.target === el) { close(); return; }
    if (e.target.closest('[data-ch-list]')) { await api('POST', '/api/mylist', { itemId: it.id, on: true }).catch(() => {}); toast(`${it.title} joined your roster`); close(); }
  };
  $('[data-ch-go]', el).focus();
}

export async function trainingRow(box, cardHtml) {
  if (!on('training') || !box) return;
  let d;
  try { d = await api('GET', '/api/arcade/training'); } catch { return; }
  if (!d.items?.length || !box.isConnected || $('[data-row="training"]', box)) return;
  const items = d.items;
  box.insertAdjacentHTML('beforeend', String(html`<section class="row fz-training" data-row="training"><h2>Training mode</h2>
    <button class="arrow l" hidden aria-label="Scroll left" tabindex="-1">‹</button>
    <div class="scroller">${items.map((it) => cardHtml(it, { wide: true }))}</div>
    <button class="arrow r" aria-label="Scroll right" tabindex="-1">›</button></section>`));
  const row = $('[data-row="training"]', box);
  row.addEventListener('click', (e) => {
    const c = e.target.closest('[data-id]');
    const it = c && items.find((x) => x.id === +c.dataset.id);
    if (!it || e.target.closest('button:not(.card)')) return;
    e.preventDefault(); e.stopPropagation();
    training(it);
  }, true);
  return row;
}
/** A sparring session: the title's own clip, or its trailer, with a way into the full title page. */
async function training(it) {
  const el = document.createElement('div');
  el.className = 'fz-train';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', `Training: ${it.title}`);
  el.innerHTML = String(html`<div class="fz-tr-in"><header><small>Training mode</small><h2>${it.title}</h2><button class="btn round" data-tr-x aria-label="Close">${raw(icons.x)}</button></header>
    <div class="fz-tr-screen" style="${bg(it.backdrop)}"></div>
    <div class="actions"><a class="btn primary" href="#/title/${it.id}" data-tr-go>Enter the fight</a></div></div>`);
  document.body.append(el);
  const close = () => { el.remove(); removeEventListener('keydown', esc, true); };
  const esc = (e) => { if (['Escape', 'Backspace', 'BrowserBack', 'GoBack'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', esc, true);
  el.onclick = (e) => { if (e.target === el || e.target.closest('[data-tr-x],[data-tr-go]')) close(); };
  $('[data-tr-go]', el).focus();
  const screen = $('.fz-tr-screen', el);
  const r = await api('GET', `/api/clips/${it.id}`).catch(() => null);
  if (!el.isConnected) return;
  if (r?.url) {
    screen.innerHTML = '<video playsinline autoplay controls></video>';
    const v = $('video', screen); v.src = r.url; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
  } else if (it.trailer && /^[\w-]{6,20}$/.test(it.trailer) && !tv()) {
    screen.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${it.trailer}?autoplay=1&playsinline=1&rel=0" allow="autoplay; encrypted-media; fullscreen" title="${it.title.replace(/"/g, '&quot;')} trailer"></iframe>`;
  } else screen.insertAdjacentHTML('beforeend', '<p>The sparring clip is still being made. Try again in a minute.</p>');
}

// ---------- collections: the arcade ladder ----------
export function ladder(view, c, cardHtml) {
  const list = c.items;
  if (!list.length) return false;
  const done = (it) => (it.kind === 'movie' ? !!it.progress?.watched : false);
  const nextI = list.findIndex((it) => !done(it));
  view.innerHTML = String(html`<div class="page fz-ladder" style="${bg(c.backdrop)}"><header><small>Arcade ladder</small><h1>${c.name}</h1>
      <p>${list.filter(done).length} of ${list.length} defeated${nextI >= 0 ? html` · next up: <b>${list[nextI].title}</b>` : ' · ladder cleared'}</p>
      ${nextI >= 0 && list[nextI].kind === 'movie' ? html`<a class="btn primary fz-confirm" href="#/watch/${list[nextI].id}">${raw(icons.play)} Fight ${list[nextI].title}</a>` : ''}</header>
    <ol class="fz-tower">${[...list].map((it, i) => ({ it, i })).reverse().map(({ it, i }) => html`<li class="${done(it) ? 'ko' : ''} ${i === nextI ? 'next' : ''} ${i === list.length - 1 ? 'boss' : ''}">
        <span class="fz-t-n">${i === list.length - 1 && list.length > 1 ? 'Boss' : two(i + 1)}</span>${cardHtml(it)}
        <div class="fz-t-txt"><b>${it.title}</b><small>${[it.year, it.kind === 'movie' ? fmtRuntime(it.runtime) : 'Show'].filter(Boolean).join(' · ')}</small></div>
        <em>${done(it) ? 'K.O.' : i === nextI ? 'Next' : ''}</em></li>`)}</ol></div>`);
  return true;
}

// ---------- attract mode ----------
/** Dress the screensaver as an arcade cabinet's attract mode: clips where there are some, and PRESS START. */
export function attract(saver) {
  saver.classList.add('fz-attract');
  saver.insertAdjacentHTML('beforeend', String(html`<div class="fz-at"><img src="${logoUrl()}" alt=""><b>Press start</b><small>Insert coin · Free play</small></div>`));
}
/** Play the shown title's clip under the attract screen, when one is ready. */
export async function attractClip(saver, item) {
  $('.fz-at-clip', saver)?.remove();
  if (!item?.id || tv() && themeNow()?.tv?.stills) return;
  const r = await api('GET', `/api/clips/${item.id}`).catch(() => null);
  if (!r?.url || !saver.isConnected) return;
  const v = document.createElement('video');
  v.className = 'fz-at-clip'; v.muted = true; v.playsInline = true; v.loop = true; v.src = r.url;
  v.addEventListener('playing', () => v.classList.add('on'), { once: true });
  $('.fz-at', saver).before(v);
  v.play().catch(() => v.remove());
}
export const attractMinutes = () => Math.max(1, Math.min(60, +arcade().attractMinutes || 5));

// ---------- sign-in ----------
export function signinLine(p) {
  if (!on('signinStats') || !p?.arcade) return '';
  const { genre, streak } = p.arcade;
  return [genre ? `Main: ${genre}` : '', streak ? `Win streak ${streak}` : ''].filter(Boolean).join(' · ');
}

// ---------- everywhere: hits on confirm ----------
const CONFIRM = '.btn.primary, .playbig, .hf-enter, .fz-confirm, .fz-p-btn, .ar-btn.go';
export function initFight() {
  addEventListener('click', (e) => { if (on() && e.isTrusted && e.target.closest?.(CONFIRM)) { hit(0.8); shake(0.35); } }, true);
}
