// The title screen: like a video game's opening screen, shown before the sign-in page (Studio → Look and feel →
// Sign-in page → Title screen). A background picture (or looping video), the logo and a blinking START button.
// Pressing START itself (a click, a tap, or Enter/OK while it is highlighted; nothing else on the screen) flashes the screen, plays the cinematic video
// if one was uploaded, then fades into the sign-in page. The sign-in music starts on the title screen and keeps playing
// through the video and the sign-in page: it is the same song the whole way, never restarted.
import { appsBox } from './getapps.js';
import { $, esc, on, state, themeNow, logoUrl, tvSrc, warmPics, quiet, quietSrc } from './core.js';
import { startLoginMusic, setMusicLevel } from './loginmusic.js';
import { playSideways } from './sideways.js';
import * as feel from './feel.js';

const SEEN = 'hf_title_seen';
let passed = false; // gone past it on this page (the Studio's preview shows it again each time the Sign-in page is chosen there)
let unwatch = null;
let warmed = []; // pictures being fetched for the sign-in page (kept here so the browser doesn't drop them half-way)

/** The sign-in page's pictures (character art, header and bar art, logo), as the lighter copies where there are any. */
function signinPics(t) {
  const L = t?.login || {}, A = L.arena || {};
  const cast = Object.values(A.cast || {}).flatMap((c) => (c && typeof c === 'object' ? [c.full, c.portrait, c.tile] : []));
  return [L.logo, A.headerImage, A.titleImage, A.barImage, A.emblem, A.portraitFrame, ...cast]
    .filter((u) => typeof u === 'string' && u && !isVideo(u)).map(tvSrc);
}

const isVideo = (u) => !/^\/api\/fit\?/.test(u || '') && /\.(mp4|webm|m4v|mov)(\?|#|$)/i.test(String(u || ''));
const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v != null ? Math.max(lo, Math.min(hi, n)) : d; };

/** This look's title screen settings, with the defaults filled in. */
export function titleLook(t = themeNow()) {
  return { button: 'PRESS START', when: 'visit', videoSound: 'music', dim: 0.25, buttonX: 50, buttonY: 78, buttonSize: 100, logoX: 50, logoY: 38, logoSize: 100, autoMusic: false,
    lineX: 50, lineY: 94, lineSize: 100, ...(t?.login?.start || {}) };
}

/** Show the title screen now? Once per visit (or every time), and only when it is switched on. */
export function titleDue(t = themeNow()) {
  const S = titleLook(t);
  if (!S.enabled || passed) return false;
  if (state.signinPreview) return true;
  if (S.when === 'always') return true;
  try { return !sessionStorage.getItem(SEEN); } catch { return true; }
}
/** The Studio's preview: show the title screen again the next time the Sign-in page is drawn there. */
export function resetTitle() { passed = false; }

// Where each piece sits (its centre, in % of the screen) and its size, as settings: the logo, START and the extra line.
const PIECES = { logo: ['logoX', 'logoY'], button: ['buttonX', 'buttonY'], line: ['lineX', 'lineY'] };

/**
 * Draw the title screen. `done()` draws the sign-in page once START has been pressed and the video (if any) is over.
 * `hold`: the Studio's "Title screen" preview page. It stays on the title screen (START plays the flash and the video,
 * then comes back), and the logo, START and the extra line can be dragged to new places, which the Studio saves.
 */
export function showTitle({ done = () => {}, hold = false }) {
  const preview = !!state.signinPreview;
  const app = $('#app');
  let S = titleLook(), started = false;

  const paint = () => {
    S = titleLook();
    const t = themeNow() || {};
    const bg = quietSrc(tvSrc(S.image || t.login?.image || '')); // TVs get the server's smaller copy
    const el = $('.titlescreen');
    if (!el) return;
    el.style.setProperty('--ts-dim', String(num(S.dim, 0.25, 0, 0.95)));
    for (const [k, [x, y]] of Object.entries(PIECES)) {
      el.style.setProperty(`--ts-${k}-x`, `${num(S[x], titleLook({})[x], 0, 100)}%`);
      el.style.setProperty(`--ts-${k}-y`, `${num(S[y], titleLook({})[y], 0, 100)}%`);
    }
    el.style.setProperty('--ts-logo', String(num(S.logoSize, 100, 30, 250) / 100));
    el.style.setProperty('--ts-bsize', String(num(S.buttonSize, 100, 40, 250) / 100));
    el.style.setProperty('--ts-lsize', String(num(S.lineSize, 100, 40, 300) / 100));
    if (/^#[0-9a-f]{6}$/i.test(S.lineColor || '')) el.style.setProperty('--ts-lcolor', S.lineColor); else el.style.removeProperty('--ts-lcolor');
    const line = $('.ts-line', el);
    line.textContent = S.line || '';
    line.hidden = !S.line;
    const off = $('.ts-off', el);
    if (off) off.hidden = !!S.enabled;
    el.style.setProperty('--ts-font', S.font ? `'${S.font === 'System' ? 'system-ui' : S.font}', var(--font-display)` : 'var(--font-display)');
    if (/^#[0-9a-f]{6}$/i.test(S.color || '')) el.style.setProperty('--ts-color', S.color); else el.style.removeProperty('--ts-color');
    el.classList.toggle('ts-blink', !S.steady);
    el.classList.toggle('ts-zoom', !S.still);
    // The background: only swapped when it changed, so a playing background video isn't restarted by every edit.
    const box = $('.ts-bg', el);
    if (box.dataset.src !== bg) {
      box.dataset.src = bg;
      box.innerHTML = !bg ? '' : isVideo(bg)
        ? `<video src="${esc(bg)}" autoplay muted loop playsinline disablepictureinpicture disableremoteplayback></video>`
        : `<img src="${esc(bg)}" alt="" draggable="false">`;
    }
    const logo = $('.ts-logo', el), src = tvSrc(S.logo) || logoUrl();
    logo.hidden = !!S.hideLogo || !src;
    if (logo.getAttribute('src') !== src) logo.setAttribute('src', src);
    $('.ts-start span', el).textContent = S.button || 'PRESS START';
    // Insert Coin: "INSERT COIN" under START and a credits counter in the corner, which ticks up when START is pressed.
    el.classList.toggle('ts-coin', !!S.coin);
    $('.ts-coin-line', el).hidden = !S.coin;
    $('.ts-credits', el).hidden = !S.coin;
  };

  app.innerHTML = `<div class="titlescreen" role="dialog" aria-label="Title screen">
    <div class="ts-bg" aria-hidden="true"></div><div class="ts-shade" aria-hidden="true"></div>
    <img class="ts-logo" alt="" draggable="false">
    <button class="ts-start" type="button"><span></span></button>
    <div class="ts-line"></div>
    <div class="ts-coin-line" aria-hidden="true" hidden>Insert coin</div><div class="ts-credits" aria-hidden="true" hidden>Credits <b>00</b></div>
    ${hold ? `<div class="ts-off" hidden>The title screen is switched off: visitors go straight to the sign-in page.</div>
      <div class="ts-tip">Drag the logo, START or the extra words to move them · click START to try it</div>` : ''}
    ${appsBox()}
    <div class="ts-flash" aria-hidden="true"></div></div>`;
  const el = $('.titlescreen'), btn = $('.ts-start', el), box = $('.ga-box', el);
  el.classList.toggle('ts-hold', hold);
  if (hold && box) box.inert = true;
  /** Make room for the download box: it stands above the extra line, and START (with its coin line) moves up clear of it. */
  const fit = () => {
    if (!box || !el.isConnected) return;
    const H = el.clientHeight, line = $('.ts-line', el), low = line.hidden ? null : line.getBoundingClientRect();
    box.style.bottom = `${low && low.top > H * 0.75 ? H - low.top + 10 : Math.max(16, H * 0.045)}px`;
    el.style.setProperty('--ts-lift', '0px'); el.style.setProperty('--ts-logo-lift', '0px');
    const b = box.getBoundingClientRect(), s = btn.getBoundingClientRect(), coin = $('.ts-coin-line', el);
    const end = coin.hidden ? s.bottom : coin.getBoundingClientRect().bottom;
    const gap = H < 480 ? 10 : 18;
    if (!(s.right > b.left && s.left < b.right && end > b.top - gap)) return;
    const up = b.top - gap - end, logo = $('.ts-logo', el), l = logo.getBoundingClientRect();
    el.style.setProperty('--ts-lift', `${up}px`);
    // Where START has moved up into the logo, the logo moves up too (as far as the top of the screen).
    const over = l.bottom + 8 - (s.top + up);
    if (l.width && over > 0 && l.right > s.left && l.left < s.right) el.style.setProperty('--ts-logo-lift', `${-Math.min(over, Math.max(0, l.top - 8))}px`);
  };
  paint(); fit();
  if (box && window.ResizeObserver) { const ro = new ResizeObserver(() => (el.isConnected ? fit() : ro.disconnect())); ro.observe(el); ro.observe(btn); ro.observe($('.ts-logo', el)); }
  startLoginMusic(themeNow(), { preview, auto: !!titleLook(themeNow()).autoMusic });
  // While the title screen is up, get what comes next: the cinematic starts downloading now, so START doesn't wait on a
  // black screen, and the sign-in page's character art is fetched and decoded, so it appears at once.
  let pre = null;
  if (!hold && S.video && !quiet()) {
    pre = document.createElement('video');
    pre.preload = 'auto'; pre.muted = true; pre.playsInline = true;
    pre.src = tvSrc(S.video);
    pre.load();
  }
  if (!hold) warmed = warmPics(signinPics(themeNow()));
  if (!preview) btn.focus({ preventScroll: true });

  // The Studio's live preview: redraw as the look changes; switching the title screen off goes straight to sign-in.
  unwatch?.();
  unwatch = on('look', () => {
    if (!$('.titlescreen')) { unwatch?.(); unwatch = null; return; }
    if (!hold && !titleLook().enabled) { leave(true); return; }
    paint(); fit();
  });

  const leave = (now = false) => {
    if (hold) { // the preview page: back to the title screen, ready to try again
      started = false;
      el.classList.remove('ts-pressed', 'ts-out');
      const c = $('.ts-credits b', el); if (c) c.textContent = '00'; $('.ts-credits', el)?.classList.remove('paid');
      fadeIn();
      return;
    }
    unwatch?.(); unwatch = null;
    removeEventListener('keydown', onKey, true);
    passed = true;
    if (!preview) { try { sessionStorage.setItem(SEEN, '1'); } catch { /* private mode */ } }
    if (now) { done(); return; }
    // Fade from black into the sign-in page.
    done();
    fadeIn();
  };
  const fadeIn = () => {
    const cover = document.createElement('div');
    cover.className = 'ts-cover';
    document.body.append(cover);
    requestAnimationFrame(() => requestAnimationFrame(() => cover.classList.add('out')));
    setTimeout(() => cover.remove(), 900);
  };

  const start = () => {
    if (started) return;
    started = true;
    feel.sound('select');
    el.classList.add('ts-pressed');
    if (S.coin) { const c = $('.ts-credits b', el); if (c) c.textContent = '01'; $('.ts-credits', el)?.classList.add('paid'); }
    // The arcade moment: the button flickers, the screen flashes, then everything fades to black.
    setTimeout(() => el.classList.add('ts-out'), 650);
    setTimeout(() => (S.video ? cinematic() : leave()), 1250);
  };

  const onKey = (e) => {
    if (started || !$('.titlescreen')) return;
    // Back (Escape / Backspace) is left alone, so a TV's Back button still leaves the app; Tab still moves focus.
    if (['Escape', 'Backspace', 'Tab', 'GoBack', 'BrowserBack'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) || e.target.closest?.('.music-btn, .ga-dialog')) return;
    // On one of the buttons, Enter presses it and the arrows move on to the next (nav.js). With nothing chosen, choose START.
    if (e.target.closest?.('.titlescreen button')) return;
    e.preventDefault(); e.stopPropagation();
    btn.focus({ preventScroll: true });
  };
  addEventListener('keydown', onKey, true);
  let dragged = false;
  el.addEventListener('click', (e) => {
    if (dragged) { dragged = false; return; }
    if (e.target.closest('.ts-start')) start(); // only START opens HallFlix
  });

  // The preview page: drag the logo, START and the extra line. A press that doesn't move is still a click.
  if (hold) {
    el.addEventListener('pointerdown', (e) => {
      const piece = e.target.closest('.ts-logo, .ts-start, .ts-line');
      if (!piece || started || e.button > 0) return;
      const what = piece.classList.contains('ts-logo') ? 'logo' : piece.classList.contains('ts-start') ? 'button' : 'line';
      const box = el.getBoundingClientRect(), r = piece.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      let x = 0, y = 0, moving = false;
      const move = (ev) => {
        if (!moving && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
        if (!moving) { moving = true; piece.classList.add('ts-dragging'); try { piece.setPointerCapture(e.pointerId); } catch { /* fine */ } }
        x = Math.round(Math.max(0, Math.min(100, ((ev.clientX - dx - box.left) / box.width) * 100)) * 2) / 2;
        y = Math.round(Math.max(0, Math.min(100, ((ev.clientY - dy - box.top) / box.height) * 100)) * 2) / 2;
        el.style.setProperty(`--ts-${what}-x`, `${x}%`);
        el.style.setProperty(`--ts-${what}-y`, `${y}%`);
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        piece.classList.remove('ts-dragging');
        if (!moving) return;
        dragged = true;
        setTimeout(() => { dragged = false; }, 0);
        const [kx, ky] = PIECES[what];
        parent.postMessage({ type: 'hallflix-title-move', set: { [kx]: x, [ky]: y } }, location.origin);
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
      e.preventDefault();
    });
  }

  /** The cinematic video after START: full screen, no controls, skippable with any key, a tap or Skip. */
  const cinematic = () => {
    const own = S.videoSound === 'own';
    // "Keep the music playing": the video is silent. "The video's own sound": the music bows out and comes back after.
    if (own) setMusicLevel(0, 600);
    document.body.insertAdjacentHTML('beforeend', `<div class="ts-cine"><video playsinline autoplay preload="auto" ${own ? '' : 'muted'}
      disablepictureinpicture disableremoteplayback controlslist="nodownload nofullscreen noremoteplayback"
      poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video><button class="btn skip" type="button">Skip</button></div>`);
    const box = $('.ts-cine');
    // The video fetched while the title screen was up takes the place of the empty one, so it plays from what's loaded.
    if (pre && pre.getAttribute('src') === tvSrc(S.video)) {
      const blank = $('video', box);
      for (const a of blank.attributes) pre.setAttribute(a.name, a.value);
      pre.muted = !own;
      blank.replaceWith(pre);
    }
    playSideways(box, $('video', box));
    const v = $('video', box);
    let over = false, stall = 0;
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(stall);
      removeEventListener('keydown', key, true);
      if (own) setMusicLevel(1, 1200);
      leave();
      box.classList.add('out');
      setTimeout(() => box.remove(), 500);
    };
    const key = (e) => {
      if (['Tab'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      end();
    };
    // Keys pressed in the flash before the video don't skip it.
    setTimeout(() => { if (!over) addEventListener('keydown', key, true); }, 400);
    v.addEventListener('playing', () => { box.classList.add('on'); clearTimeout(stall); }, { once: true });
    v.addEventListener('ended', end);
    v.addEventListener('error', end);
    box.addEventListener('click', end);
    $('.skip', box).addEventListener('click', (e) => { e.stopPropagation(); end(); });
    stall = setTimeout(() => { if (!box.classList.contains('on')) end(); }, 10000); // never stuck on black
    if (v.getAttribute('src') !== tvSrc(S.video)) v.src = tvSrc(S.video); // TVs and phones play the server's 1080p H.264 copy
    v.play().catch(() => {
      // A browser that blocks the video's sound: play it silently instead (the music comes back for it).
      if (own) { v.muted = true; setMusicLevel(1, 600); v.play().catch(end); } else end();
    });
  };
}
