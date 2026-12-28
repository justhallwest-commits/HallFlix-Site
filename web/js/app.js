// HallFlix web app entry: boot, routing, and the plugin API.
import { initLean } from './lean.js';
import * as signature from './signature.js';
import { $, api, state, applyLook, on, emit, toast, html, raw, themeNow, isTV } from './core.js';
import * as views from './views.js';
import { attachEntrance } from './entrance.js';
import { openPlayer, closePlayer, playerOpen, deviceId, deviceName } from './player.js';
import { initCast } from './cast.js';
import { initNav } from './nav.js';
import { effects, startEffect } from './effects.js';
import { initFeel } from './feel.js';
import { initFight } from './fight.js';
import { openReader, closeReader, readerOpen } from './reader.js';
import { initMusic, lyricsProviders, askForReading } from './music.js';
import { initMore } from './more.js';
import { resetTitle, showTitle } from './titlescreen.js';
import { fitSignin, playSideways } from './sideways.js';

// What plugins can use. See docs/PLUGINS.md.
window.HallFlix = {
  on, api, toast, html, raw,
  get look() { return state.look; },
  get profile() { return state.profile; },
  get libraries() { return state.libraries; },
  registerEffect(name, def) { effects[name] = def; if (themeNow()?.effect === name) { startEffect('none'); startEffect(name); } },
  addHomeRow(def) { views.extraRows.push(def); views.markStale(); },
  navigate(hash) { location.hash = hash; },
  /** A lyrics service in the browser: { name, find(track) } resolving to { synced: "LRC text" | [{ t, text }], plain }. See docs/PLUGINS.md. */
  addLyricsProvider(p) { if (p && typeof p.find === 'function') lyricsProviders.push({ name: String(p.name || 'Plugin'), find: p.find }); },
};

let baseHash = null;
// The Android app's player closed: refresh Continue Watching and progress bars.
addEventListener('hallflix-native-closed', () => { state.nativePlaying = false; views.markStale(); baseHash = null; route(); });
async function route() {
  const hash = location.hash || '#/';
  const [path, qs = ''] = hash.slice(1).split('?');
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'watch' && +parts[1]) {
    views.closeTitle();
    views.markStale();
    // ?t=0 starts from the beginning; ?at=SECONDS starts there (a phone's "Play on TV" from where it was).
    const at = /(^|&)at=(\d+)/.exec(qs);
    const start = /(^|&)t=0/.test(qs) ? 0 : at ? +at[2] : undefined;
    // Inside the HallFlix Android app, video plays in the app's own player (as this device, for the phone remote).
    if (window.HallFlixNative) {
      state.nativePlaying = true;
      dispatchEvent(new Event('hallflix-video')); // the app's player is outside the page: stop the music here
      window.HallFlixNative.play(JSON.stringify({ itemId: +parts[1], start: start ?? null, device: deviceId(), name: deviceName(), tv: isTV() }));
      history.back(); return;
    }
    await openPlayer(+parts[1], { start, cinema: /(^|&)night=1/.test(qs) });
    return;
  }
  if (parts[0] === 'read' && +parts[1]) { views.closeTitle(); if (playerOpen()) closePlayer(); views.markStale(); await askForReading(); if (location.hash !== hash) return; await openReader(+parts[1]); return; }
  if (readerOpen()) closeReader();
  if (parts[0] === 'party' && parts[1]) {
    views.closeTitle();
    try { const k = await api('GET', `/api/party/${encodeURIComponent(parts[1])}`); await openPlayer(k.itemId, { party: k.code, start: 0 }); }
    catch (e) { toast(e.message); location.hash = '#/'; }
    return;
  }
  if (playerOpen()) closePlayer();
  if (parts[0] === 'title' && +parts[1]) {
    if (!views.hasBase()) { baseHash = '#/'; await views.show('home'); }
    await views.title(+parts[1]);
    return;
  }
  views.closeTitle();
  // TVs in the Android app: the native home screen (much faster on Fire TV sticks). The web app keeps the rarer pages,
  // and the native screens send them here (search, My List, music, books, Studio…). Back on Home, they open again.
  if (!parts[0] && isTV() && !state.preview && window.HallFlixNative?.nativeHome) {
    try { if (window.HallFlixNative.nativeHome(JSON.stringify({ device: deviceId(), name: deviceName() }))) { baseHash = null; return; } } catch { /* older app: the web home */ }
  }
  if (hash !== baseHash || !views.hasBase() || views.isStale()) { baseHash = hash; await views.show(parts[0] || 'home', parts[1]); }
}

function loadPlugins(list) {
  for (const p of list || []) {
    for (const href of p.css) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${href}" data-plugin="${p.id}">`);
    for (const src of p.js) { const s = document.createElement('script'); s.src = src; s.defer = true; s.dataset.plugin = p.id; document.head.append(s); }
  }
}

/** In the Studio's preview: draw the sign-in page as visitors see it, with this server's profiles. Nothing can sign in. */
async function signinPreview() {
  state.signinPreview = true;
  resetTitle();
  let profiles = [];
  try {
    const [st, list] = await Promise.all([api('GET', '/api/studio/settings'), api('GET', '/api/studio/profiles')]);
    if (st.showProfilesOnLogin !== false) profiles = (Array.isArray(list) ? list : list.profiles || []).map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, color: p.color }));
    // The character select's fighter stats (rank, K.O.s, home stage...), as the sign-in page gets them.
    const all = themeNow()?.login?.arena?.cpuReveal === 'all' ? '?all=1' : ''; // P1 vs CPU's poster for every profile
    const f = profiles.length ? (await api('GET', `/api/studio/fighters${all}`).catch(() => null))?.fighters || {} : {};
    for (const p of profiles) if (f[p.id]) p.fighter = f[p.id];
  } catch { /* show the name-and-password form */ }
  for (const el of document.querySelectorAll('#player, .mini, .np, #overlay')) el.hidden = true;
  views.login({ ...state.boot, look: state.look, profiles });
}

/** In the Studio's preview: the title screen on its own, to look at and arrange (START plays it, then comes back). */
function titlePreview() {
  state.signinPreview = true;
  for (const el of document.querySelectorAll('#player, .mini, .np, #overlay')) el.hidden = true;
  showTitle({ hold: true });
}

const LONGEST = 30; // seconds of a welcome video that play
/**
 * The welcome ident: a short video right after signing in, or each time the app opens (once per visit), as set in
 * Studio → Look and feel → Sign-in page → After signing in. Any key, tap or the Skip button ends it.
 */
function welcome() {
  const S = views.splashFor(themeNow()?.splash, state.profile?.id, state.profile?.name); // this profile's own intro, or the shared one
  let flag = '', seen = '';
  try { flag = sessionStorage.getItem('hf_welcome') || ''; seen = sessionStorage.getItem('hf_welcomed') || ''; sessionStorage.removeItem('hf_welcome'); } catch { /* private mode */ }
  // After signing in: the server says so (state.boot.welcome, set once for each new sign-in however it happened);
  // the page's own note is kept as a fallback for an older server.
  const due = S.video && (S.when === 'open' ? !seen : S.when !== 'never' && (state.boot?.welcome === 'signin' || flag === 'signin'));
  if (!due || state.preview) return Promise.resolve();
  try { sessionStorage.setItem('hf_welcomed', '1'); } catch { /* private mode */ }
  // In the Android / Fire TV app: the app's own video player plays it (hardware decoding, any format the TV plays,
  // and only Back or Skip end it). The page waits for it to finish.
  if (window.HallFlixNative?.playIdent) {
    const copy = state.boot?.tvIdents?.[S.video];
    const abs = (u) => (u ? new URL(u, location.href).href : '');
    let carry = null;
    try { carry = JSON.parse(sessionStorage.getItem('hf_music_carry') || 'null'); sessionStorage.removeItem('hf_music_carry'); } catch { /* private mode */ }
    const audioMode = views.splashAudio(S);
    try {
      const started = window.HallFlixNative.playIdent(JSON.stringify({
        url: abs(copy || S.video), fallback: copy ? abs(S.video) : '', sound: audioMode === 'own',
        music: audioMode === 'music' && carry?.url ? { url: abs(carry.url), time: carry.time || 0, volume: carry.volume ?? 0.5 } : null,
        entrance: S.entrance ? { title: S.entrance.title.toLocaleUpperCase(), tagline: S.entrance.tagline } : null, // the name and tagline over the last 3 seconds
        logo: abs(S.image || themeNow()?.logo?.image || '/assets/logo.png'),
      }));
      if (started) return new Promise((resolve) => {
        const done = () => { removeEventListener('hallflix-ident-done', done); resolve(); };
        addEventListener('hallflix-ident-done', done);
        setTimeout(done, 40000); // never stuck waiting
      });
    } catch { /* an older app: the page plays it */ }
  }
  return new Promise((resolve) => {
    // No player look: no controls, no grey play-button poster, no picture-in-picture or casting button, and the
    // video stays invisible until its first frame is on screen (the sign-in logo shows beneath until then).
    const logo = S.image || themeNow()?.logo?.image || '/assets/logo.png';
    document.body.insertAdjacentHTML('beforeend', `<div class="welcome"><img class="welcome-logo" alt="" src="${logo.replace(/"/g, '&quot;')}"><video playsinline autoplay preload="auto" disablepictureinpicture disableremoteplayback controlslist="nodownload nofullscreen noremoteplayback" poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video><button class="btn skip" type="button">Skip</button></div>`);
    const box = document.querySelector('.welcome'), v = box.querySelector('video');
    playSideways(box, v);
    // This profile's name and tagline flash across the last three seconds (Skip steps aside; a key or a tap still skips).
    if (S.entrance) attachEntrance(v, box, S.entrance, { cap: LONGEST, onShow: (on) => box.classList.toggle('titled', on) });
    const audioMode = views.splashAudio(S);
    // "Keep the sign-in music playing": the ident is silent and the song carries on from where it was.
    let carry = null;
    try { carry = JSON.parse(sessionStorage.getItem('hf_music_carry') || 'null'); sessionStorage.removeItem('hf_music_carry'); } catch { /* private mode */ }
    let music = null;
    if (audioMode === 'music' && carry?.url) {
      music = new Audio(carry.url);
      music.currentTime = carry.time || 0;
      music.volume = Math.max(0, Math.min(1, carry.volume ?? 0.5));
      music.play().catch(() => { music = null; }); // a browser that blocks sound: the ident just plays silently
    }
    let done = false;
    const end = () => {
      if (done) return; done = true;
      removeEventListener('keydown', key, true);
      box.classList.add('out'); setTimeout(() => box.remove(), 460);
      if (music) { // the music bows out with the ident
        const m = music, from = m.volume, t0 = performance.now();
        const step = (now) => { const k = Math.min(1, (now - t0) / 700); try { m.volume = from * (1 - k); } catch { /* fixed volume */ } if (k < 1) requestAnimationFrame(step); else { m.pause(); m.removeAttribute('src'); } };
        requestAnimationFrame(step);
      }
      resolve();
    };
    const key = (e) => { e.preventDefault(); e.stopPropagation(); end(); };
    const showing = () => box.classList.add('on');
    v.addEventListener('playing', showing, { once: true });
    v.addEventListener('timeupdate', showing, { once: true }); // older WebViews don't always send "playing"
    // TVs and the Android app play the server's 1080p H.264 copy (Fire TV sticks can't play every video); if that
    // fails, or there is no copy yet, the original.
    const copy = (isTV() || window.HallFlixNative) && state.boot?.tvIdents?.[S.video];
    const tries = copy ? [copy, S.video] : [S.video];
    let attempt = 0;
    const next = () => {
      if (done) return;
      if (!tries.length) { end(); return; }
      const mine = ++attempt;
      v.src = tries.shift();
      // A browser that blocks sound plays it silently; one that won't play this file at all moves on to the next.
      v.play().catch(() => { if (mine !== attempt) return; v.muted = true; v.play().catch(() => { if (mine === attempt) next(); }); });
    };
    v.muted = audioMode !== 'own';
    v.addEventListener('ended', end);
    v.addEventListener('error', () => next());
    box.addEventListener('click', end);
    addEventListener('keydown', key, true);
    next();
    v.addEventListener('timeupdate', () => { if (v.currentTime >= LONGEST) end(); }); // never longer than half a minute
    setTimeout(end, 38000); // or stuck on a slow connection
    box.querySelector('.skip').focus();
  });
}

async function boot() {
  const params = new URLSearchParams(location.search);
  if (/AFT|Android TV|GoogleTV|BRAVIA|SmartTV|Tizen|Web0S/i.test(navigator.userAgent) || params.has('tv')) document.body.classList.add('tv');
  initNav(); initFeel(); initMusic(); initLean(); initFight();
  let b;
  try { b = await api('GET', '/api/boot'); }
  catch (e) { $('#app').innerHTML = `<div class="login"><div class="box"><h1>HallFlix is starting…</h1><p style="color:var(--muted)">The server is not answering yet. This page will retry.</p></div></div>`; setTimeout(boot, 4000); return; }
  state.boot = b; state.profile = b.profile; state.libraries = b.libraries || [];
  if (params.has('preview')) state.preview = true; // first, so nothing starts playing in the Studio's preview
  applyLook(b.look, null);
  // The Studio shows this app in a frame and sends looks to it as they are edited, before anything is saved.
  if (params.has('preview')) {
    addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data) return;
      if (e.data.type === 'hallflix-look') {
        if ('device' in e.data) state.device = e.data.device || 'none';
        const layout = () => JSON.stringify([themeNow()?.designs, themeNow()?.preset, themeNow()?.signature]);
        const before = layout();
        applyLook(e.data.look, e.data.library ?? undefined);
        // HallFlix designs change what pages are made of (doors, the marquee, the ticket…), not just their colours: redraw.
        if (state.profile && !state.signinPreview && layout() !== before) { views.markStale(); route(); }
      }
      if (e.data.type === 'hallflix-videos') { // the preview's Play videos button
        state.videosOn = !!e.data.on; applyLook();
        if (!state.videosOn) for (const v of document.querySelectorAll('.tile-art video, .pp-video video')) v.remove();
      }
      if (e.data.type === 'hallflix-go') {
        if (e.data.hash === '#/signin') signinPreview();
        else if (e.data.hash === '#/title') titlePreview();
        else if (state.signinPreview) { location.hash = e.data.hash; location.reload(); } // back to the signed-in app
        else if (location.hash !== e.data.hash) location.hash = e.data.hash;
      }
      // Studio → Sign-in page → Characters: show the profile being edited on the character select screen.
      if (e.data.type === 'hallflix-arena') dispatchEvent(new CustomEvent('hf-arena-show', { detail: +e.data.profileId }));
      // Studio → Arcade → Sign-in → Arrange on the preview: drag the character select's pieces into place.
      if (e.data.type === 'hallflix-arrange') dispatchEvent(new CustomEvent('hf-arrange', { detail: !!e.data.on }));
      if (e.data.type === 'hallflix-show' && typeof e.data.selector === 'string') document.querySelector(e.data.selector)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    parent?.postMessage({ type: 'hallflix-ready' }, location.origin);
  }
  fitSignin(!b.setup && !b.hours && !b.profile);
  if (b.setup) return views.setup();
  if (b.hours) return views.offHours(b);
  if (!b.profile) return views.login(b);
  // Tell the Android app the home address (Studio → Settings → Apps) so it can try it first next time.
  if (typeof b.directUrl === 'string') { try { window.HallFlixNative?.setDirect?.(b.directUrl); } catch { /* older app */ } }
  await welcome();
  if (!views.splashFor(themeNow()?.splash, b.profile.id).video && themeNow()?.splash?.when !== 'never') signature.welcome();
  loadPlugins(b.plugins);
  views.shell();
  initMore();
  initCast();
  on('signedout', () => location.reload());
  addEventListener('hashchange', route);
  await route();
  // Access hours: leave when they begin, even if nothing on the page is asking the server for anything.
  if (Number.isFinite(b.hoursIn)) setTimeout(() => location.reload(), b.hoursIn * 60e3 + 2000);
  emit('ready', { profile: b.profile });
  // Pick up a season that starts while the app is open (and Studio changes) without a reload.
  setInterval(async () => {
    if (state.preview || playerOpen() || document.hidden) return;
    try { const fresh = await api('GET', '/api/boot'); if (JSON.stringify(fresh.look) !== JSON.stringify(state.boot.look)) { state.boot.look = fresh.look; applyLook(fresh.look); } } catch { /* offline */ }
  }, 10 * 60e3);
}

addEventListener('keydown', (e) => {
  if (e.defaultPrevented || playerOpen() || readerOpen()) return;
  if (e.key === 'Escape' && $('#overlay').childElementCount) { e.preventDefault(); history.back(); }
  if (e.key === '/' && !e.target.matches('input')) { e.preventDefault(); $('.search input')?.focus(); }
});

boot();
