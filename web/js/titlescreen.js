// The title screen: like a video game's opening screen, shown before the sign-in page (Studio → Look and feel →
// Sign-in page → Title screen). A background picture (or looping video), the logo and a blinking START button.
// Pressing START (a click, a tap, or any key on a keyboard or TV remote) flashes the screen, plays the cinematic video
// if one was uploaded, then fades into the sign-in page. The sign-in music starts on the title screen and keeps playing
// through the video and the sign-in page: it is the same song the whole way, never restarted.
import { $, esc, on, state, themeNow, logoUrl } from './core.js';
import { startLoginMusic, setMusicLevel } from './loginmusic.js';
import * as feel from './feel.js';

const SEEN = 'hf_title_seen';
let passed = false; // gone past it on this page (the Studio's preview shows it again each time the Sign-in page is chosen there)
let unwatch = null;

const isVideo = (u) => /\.(mp4|webm|m4v|mov)(\?|#|$)/i.test(String(u || ''));
const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v != null ? Math.max(lo, Math.min(hi, n)) : d; };

/** This look's title screen settings, with the defaults filled in. */
export function titleLook(t = themeNow()) {
  return { button: 'PRESS START', when: 'visit', videoSound: 'music', dim: 0.25, buttonY: 78, logoSize: 100, ...(t?.login?.start || {}) };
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

/**
 * Draw the title screen. `done()` draws the sign-in page once START has been pressed and the video (if any) is over.
 */
export function showTitle({ done }) {
  const preview = !!state.signinPreview;
  const app = $('#app');
  let S = titleLook(), started = false;

  const paint = () => {
    S = titleLook();
    const t = themeNow() || {};
    const bg = S.image || t.login?.image || '';
    const el = $('.titlescreen');
    if (!el) return;
    el.style.setProperty('--ts-dim', String(num(S.dim, 0.25, 0, 0.95)));
    el.style.setProperty('--ts-y', `${num(S.buttonY, 78, 30, 95)}%`);
    el.style.setProperty('--ts-logo', String(num(S.logoSize, 100, 30, 250) / 100));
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
    const logo = $('.ts-logo', el), src = S.logo || logoUrl();
    logo.hidden = !!S.hideLogo || !src;
    if (logo.getAttribute('src') !== src) logo.setAttribute('src', src);
    $('.ts-start span', el).textContent = S.button || 'PRESS START';
  };

  app.innerHTML = `<div class="titlescreen" role="dialog" aria-label="Title screen">
    <div class="ts-bg" aria-hidden="true"></div><div class="ts-shade" aria-hidden="true"></div>
    <img class="ts-logo" alt="" draggable="false">
    <button class="ts-start" type="button"><span></span></button>
    <div class="ts-flash" aria-hidden="true"></div></div>`;
  paint();
  startLoginMusic(themeNow(), { preview });
  const el = $('.titlescreen'), btn = $('.ts-start', el);
  if (!preview) btn.focus({ preventScroll: true });

  // The Studio's live preview: redraw as the look changes; switching the title screen off goes straight to sign-in.
  unwatch?.();
  unwatch = on('look', () => {
    if (!$('.titlescreen')) { unwatch?.(); unwatch = null; return; }
    if (!titleLook().enabled) { leave(true); return; }
    paint();
  });

  const leave = (now = false) => {
    unwatch?.(); unwatch = null;
    removeEventListener('keydown', onKey, true);
    passed = true;
    if (!preview) { try { sessionStorage.setItem(SEEN, '1'); } catch { /* private mode */ } }
    if (now) { done(); return; }
    // Fade from black into the sign-in page.
    done();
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
    // The arcade moment: the button flickers, the screen flashes, then everything fades to black.
    setTimeout(() => el.classList.add('ts-out'), 650);
    setTimeout(() => (S.video ? cinematic() : leave()), 1250);
  };

  const onKey = (e) => {
    if (started || !$('.titlescreen')) return;
    // Back (Escape / Backspace) is left alone, so a TV's Back button still leaves the app; Tab still moves focus.
    if (['Escape', 'Backspace', 'Tab', 'GoBack', 'BrowserBack'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('.music-btn')) return;
    e.preventDefault(); e.stopPropagation();
    start();
  };
  addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => { if (!e.target.closest('.music-btn')) start(); });

  /** The cinematic video after START: full screen, no controls, skippable with any key, a tap or Skip. */
  const cinematic = () => {
    const own = S.videoSound === 'own';
    // "Keep the music playing": the video is silent. "The video's own sound": the music bows out and comes back after.
    if (own) setMusicLevel(0, 600);
    document.body.insertAdjacentHTML('beforeend', `<div class="ts-cine"><video playsinline autoplay preload="auto" ${own ? '' : 'muted'}
      disablepictureinpicture disableremoteplayback controlslist="nodownload nofullscreen noremoteplayback"
      poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video><button class="btn skip" type="button">Skip</button></div>`);
    const box = $('.ts-cine'), v = $('video', box);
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
    v.src = S.video;
    v.play().catch(() => {
      // A browser that blocks the video's sound: play it silently instead (the music comes back for it).
      if (own) { v.muted = true; setMusicLevel(1, 600); v.play().catch(end); } else end();
    });
  };
}
