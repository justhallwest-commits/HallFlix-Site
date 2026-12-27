// The player. Plays a queue (pre-rolls, then the title), keeping the next item loaded on a second
// video element so the switch from a pre-roll to the feature is instant.
import { $, $$, api, html, raw, esc, icons, fmtTime, emit, toast, state, themeNow, logoUrl, isTV, isIOS, isHomeApp } from './core.js';
import { showCredit } from './credit.js';
import { identSound } from './feel.js';
import { pauseEffects } from './effects.js';
import * as fight from './fight.js';
import * as fp from './fightplus.js';

const AIRPLAY = raw('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 17H4.5A1.5 1.5 0 0 1 3 15.5v-9A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.500v9a1.500 1.500 0 0 1-1.500 1.500H18"/><path d="M12 14.500 17 20H7z" fill="currentColor"/></svg>');
let capsCache;
// On mobile data the server holds films to the Studio's "Quality on mobile data" (phone browsers that can tell).
const withNetwork = (c) => (navigator.connection?.type === 'cellular' ? { ...c, network: 'cellular' } : c);
export function caps() {
  if (capsCache) return withNetwork(capsCache);
  const v = document.createElement('video');
  const can = (t) => { try { return !!v.canPlayType(t).replace(/no/, ''); } catch { return false; } };
  const mse = (t) => { try { const M = window.ManagedMediaSource || window.MediaSource; return !!M && M.isTypeSupported(t); } catch { return false; } };
  const hevc = mse('video/mp4; codecs="hvc1.1.6.L120.90"') && can('video/mp4; codecs="hvc1.1.6.L120.90"');
  capsCache = {
    containers: ['mp4', ...(can('video/webm; codecs="vp9"') ? ['webm'] : [])],
    video: ['h264', ...(can('video/webm; codecs="vp9"') || can('video/mp4; codecs="vp09.00.10.08"') ? ['vp9'] : []), ...(hevc ? ['hevc'] : []), ...(can('video/mp4; codecs="av01.0.05M.08"') ? ['av1'] : [])],
    video10: hevc && mse('video/mp4; codecs="hvc1.2.4.L120.90"') ? ['hevc'] : [],
    audio: ['aac', 'mp3', ...(can('audio/webm; codecs="opus"') ? ['opus'] : []), ...(can('audio/flac') ? ['flac'] : []),
      ...(can('audio/mp4; codecs="ac-3"') ? ['ac3'] : []), ...(can('audio/mp4; codecs="ec-3"') ? ['eac3'] : [])],
    hlsHevc: hevc, audioSwitch: false, maxHeight: 0,
  };
  return withNetwork(capsCache);
}

let P = null;
const SPEEDS = [0.75, 1, 1.25, 1.5];
const keep = { speed: 1, sleep: null, sleepMin: 0 }; // carried from one episode to the next
const QUALITIES = [['auto', 'Original'], ['1080', '1080p'], ['720', '720p'], ['480', '480p']];

export function closePlayer({ silent = false } = {}) {
  if (!P) return;
  const p = P; P = null;
  p.closed = true;
  clearInterval(p.tick); clearTimeout(p.hideTimer); clearTimeout(p.seekTimer); clearInterval(p.countdown); clearInterval(p.glow); clearTimeout(p.thumbTimer); clearTimeout(p.pauseTimer);
  if (p.party) { try { p.party.es.close(); } catch { /* gone */ } }
  removeEventListener('keydown', p.onKey, true);
  report(p, false, true);
  remoteReport(p, true);
  for (const s of p.slots) teardown(s, true);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  p.root.hidden = true; p.root.innerHTML = ''; p.root.className = '';
  document.body.classList.remove('locked');
  pauseEffects(false);
  if (!silent) { keep.sleep = null; emit('player:close', { itemId: p.itemId }); }
}
export const playerOpen = () => !!P;

function teardown(slot, final = false) {
  if (slot.hls) { try { slot.hls.destroy(); } catch { /* already gone */ } slot.hls = null; }
  if (slot.sid && final) { fetch(`/api/play/session/${slot.sid}`, { method: 'DELETE', keepalive: true, credentials: 'same-origin' }).catch(() => {}); slot.sid = null; }
  slot.video.removeAttribute('src'); slot.video.replaceChildren();
  try { slot.video.load(); } catch { /* fine */ }
  slot.entry = null; slot.offset = 0; slot.kind = null; slot.retries = 0;
}

function report(p, ended = false, beacon = false) {
  const s = p.slots[p.active], e = s?.entry;
  if (!e || e.kind !== 'main' || !p.started) return;
  const body = JSON.stringify({ itemId: e.itemId, position: now(p), duration: duration(p), ended });
  fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: beacon, credentials: 'same-origin' }).catch(() => {});
}

const now = (p) => { const s = p.slots[p.active]; return (s.offset || 0) + (s.video.currentTime || 0); };
function duration(p) {
  const s = p.slots[p.active];
  if (s.entry?.duration) return s.entry.duration;
  return Number.isFinite(s.video.duration) ? s.offset + s.video.duration : 0;
}

/** Each video plays at the viewer's volume times its entry's level (pre-rolls turned down to match the movie). */
function levels(p) { for (const s of p.slots) s.video.volume = Math.max(0, Math.min(1, p.vol * (s.entry?.gain ?? 1))); }

async function load(p, slot, entry, at = 0, forceStream = false) {
  const keepSid = slot.sid;
  teardown(slot);
  slot.entry = entry;
  levels(p);
  const v = slot.video;
  const main = entry.kind === 'main';
  const direct = () => {
    slot.kind = 'direct'; slot.offset = 0; v.src = entry.url || `/api/file/${entry.itemId}`;
    if (at > 0) v.addEventListener('loadedmetadata', () => { try { v.currentTime = at; } catch { /* not seekable yet */ } }, { once: true });
  };
  const overrides = main && (p.quality !== 'auto' || p.audioSel != null);
  if (entry.mode === 'direct' && !overrides && !forceStream) { direct(); return; }
  const c = forceStream ? { ...caps(), containers: [] } : caps();
  const s = await api('POST', '/api/play/session', { itemId: entry.itemId, start: at, caps: c, replace: keepSid || undefined,
    audio: main && p.audioSel != null ? p.audioSel : undefined, quality: main ? p.quality : 'auto' });
  if (p.closed) { if (s.sid) fetch(`/api/play/session/${s.sid}`, { method: 'DELETE', keepalive: true }).catch(() => {}); return; }
  if (s.direct) { direct(); return; }
  slot.kind = 'hls'; slot.sid = s.sid; slot.offset = s.start;
  if (window.Hls && window.Hls.isSupported()) {
    const h = new window.Hls({ maxBufferLength: 40, maxMaxBufferLength: 90, backBufferLength: 60, startPosition: 0, enableWorker: true, lowLatencyMode: false });
    slot.hls = h;
    h.on(window.Hls.Events.ERROR, (_, d) => { if (d.fatal) recover(p, slot, d.details || d.type); });
    h.loadSource(s.url); h.attachMedia(v);
    // iPhone, iPad and Safari: name the stream itself as a second source, which is what AirPlay sends to the TV.
    if (window.ManagedMediaSource && window.WebKitPlaybackTargetAvailabilityEvent && v.querySelector('source')) {
      const alt = document.createElement('source'); alt.type = 'application/vnd.apple.mpegurl'; alt.src = s.url;
      v.append(alt); v.disableRemotePlayback = false;
    }
  } else if (v.canPlayType('application/vnd.apple.mpegurl')) { v.src = s.url; }
  else throw new Error('This browser cannot play streamed video.');
}

/** A stream failed (session expired, network blip, undecodable file): restart it where the viewer was. */
async function recover(p, slot, why) {
  if (p.closed || slot !== p.slots[p.active]) return;
  slot.retries = (slot.retries || 0) + 1;
  if (slot.retries > 3) return fail(p, `Playback stopped (${why}).`);
  const at = now(p), entry = slot.entry, retries = slot.retries;
  try { await load(p, slot, entry, at, slot.kind === 'direct'); slot.retries = retries; await play(p); } catch (e) { fail(p, e.message); }
}

function fail(p, message) {
  if (p.closed) return;
  p.root.classList.remove('waiting');
  $('.err', p.root)?.remove();
  p.root.insertAdjacentHTML('beforeend', String(fight.on('gameOver')
    ? html`<div class="err fz-go"><div><h2>Game over</h2><p>${message}</p><p class="fz-go-q">Continue?</p><div class="actions"><button class="btn primary" data-act="retry">Continue</button><button class="btn" data-act="back">Quit</button></div></div></div>`
    : html`<div class="err"><div><h2>Can't play this right now</h2><p>${message}</p><button class="btn primary" data-act="back">Go back</button></div></div>`));
  if (fight.on('gameOver')) fight.announce('gameover');
  $('.err button', p.root).focus();
}

async function play(p) {
  const v = p.slots[p.active].video;
  try { await v.play(); p.root.classList.remove('blocked'); }
  catch (e) { if (e.name === 'NotAllowedError') p.root.classList.add('blocked'); }
}

async function startEntry(p, idx) {
  p.idx = idx;
  const entry = p.queue[idx];
  // The built-in ident opens the line-up (before any pre-rolls), or plays right before the feature if set to play last.
  if (p.wantIdent && (entry.kind === 'main' || p.identFirst)) { p.wantIdent = false; p.root.classList.remove('waiting', 'preroll'); p.root.classList.add('identing'); await ident(p); if (p.closed) return; }
  let slot = p.slots[p.active];
  const other = p.slots[1 - p.active];
  if (other.entry === entry) { // already loaded on the standby element: swap
    slot.video.pause(); slot.video.classList.add('standby');
    teardown(slot, true);
    p.active = 1 - p.active; slot = other; slot.video.classList.remove('standby');
  } else {
    p.root.classList.add('waiting');
    await load(p, slot, entry, entry.kind === 'main' ? entry.resumeAt || 0 : 0);
  }
  if (p.closed) return;
  p.root.classList.toggle('preroll', entry.kind === 'preroll');
  showCredit($('.credit', p.root), entry.credit);
  p.root.classList.toggle('identing', entry.kind === 'ident');
  $('.title', p.root).textContent = entry.kind === 'main' ? entry.title : '';
  $('.sub', p.root).textContent = entry.kind === 'main' ? entry.subtitle || '' : '';
  p.thumbs = null; p.creditsDone = false; $('.skipintro', p.root).hidden = true;
  $('[data-act=next]', p.root).hidden = !(entry.kind === 'main' && entry.next);
  $('[data-act=episodes]', p.root).hidden = !(entry.kind === 'main' && entry.showId);
  p.chapters = []; for (const c of $$('.scrub .chap', p.root)) c.remove();
  for (const s of p.slots) s.video.playbackRate = entry.kind === 'main' ? p.speed : 1;
  p.cues = []; p.subSel = null; $('.subs', p.root).textContent = ''; $('.subs', p.root).dataset.t = '';
  p.started = false;
  if (document.body.classList.contains('signature')) updateBar(p);
  await play(p);
  if (entry.kind === 'main') { emit('player:start', { itemId: entry.itemId, title: entry.title }); mediaSession(p, entry); loadThumbs(p, entry, 0); partyReady(p); loadChapters(p, entry); autoSubs(p, entry); arcadeStart(p, entry); }
  // Get the next item ready while this one plays.
  const upcoming = p.queue[idx + 1];
  if (upcoming) {
    const standby = p.slots[1 - p.active];
    standby.video.classList.add('standby'); standby.video.muted = slot.video.muted;
    load(p, standby, upcoming, upcoming.kind === 'main' ? upcoming.resumeAt || 0 : 0).catch(() => { standby.entry = null; });
  }
}

function advance(p) {
  if (p.idx + 1 < p.queue.length) return startEntry(p, p.idx + 1).catch((e) => fail(p, e.message));
  const entry = p.queue[p.idx];
  report(p, true);
  p.started = false;
  emit('player:ended', { itemId: entry.itemId });
  if (entry.kind === 'main' && fight.on() && !p.party) {
    fight.comboFinished(entry);
    if (fight.on('ko')) { const after = () => { if (!p.closed && P === p) finish(p, entry); }; fight.knockout(p.root, koOf(p, entry)).then(after); return; }
  }
  finish(p, entry);
}
/** After the title ends: stop for the sleep timer, offer the next episode, or go back. */
function finish(p, entry) {
  if (entry.next && p.sleep === 'end') { keep.sleep = null; toast('Sleep timer: stopped after this episode'); history.back(); return; }
  if (entry.next) { if ($('.upnext', p.root)) return goNext(p, entry.next); return upNext(p, entry.next, 8); }
  history.back();
}

/** Chapter ticks on the scrub bar, read from the file itself. */
async function loadChapters(p, entry) {
  try {
    const { chapters } = await api('GET', `/api/chapters/${entry.itemId}`);
    if (p.closed || p.queue[p.idx] !== entry || !chapters.length || !entry.duration) return;
    p.chapters = chapters;
    $('.scrub .track', p.root).insertAdjacentHTML('beforeend', chapters.filter((c) => c.start > 1).map((c) => `<i class="chap" style="left:${(c.start / entry.duration) * 100}%"></i>`).join(''));
  } catch { /* no chapters */ }
}
const chapterAt = (p, t) => { let c = null; for (const x of p.chapters || []) if (x.start <= t + 0.5) c = x; return c; };

/** The phone remote: say what is playing every couple of seconds and do what the phone asked. */
export const deviceId = () => { let id = localStorageGet('hf_device', ''); if (!id) { id = Math.random().toString(36).slice(2, 12); localStorageSet('hf_device', id); } return id; };
export function deviceName() {
  const ua = navigator.userAgent;
  if (/AFT|Fire TV/i.test(ua)) return 'Fire TV';
  if (/Android TV|GoogleTV|BRAVIA|SmartTV|Tizen|Web0S/i.test(ua)) return 'TV';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Browser';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return br ? `${br} on ${os}` : os;
}
async function remoteReport(p, closed = false) {
  const e = p.slots[p.active]?.entry;
  if (state.preview || (!closed && e?.kind !== 'main')) return;
  const body = closed ? { device: deviceId(), closed: true }
    : { device: deviceId(), name: deviceName(), tv: isTV(), itemId: e.itemId, title: e.title, subtitle: e.subtitle || '', position: now(p), duration: duration(p), paused: p.slots[p.active].video.paused, art: e.backdrop || '', hasNext: !!e.next };
  try {
    const r = await fetch('/api/remote/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: closed, credentials: 'same-origin' });
    if (closed || p.closed || !r.ok) return;
    for (const c of (await r.json()).commands || []) {
      const v = p.slots[p.active].video;
      showControls(p);
      if (c.cmd === 'toggle') { if (v.paused) play(p); else v.pause(); }
      else if (c.cmd === 'play') play(p);
      else if (c.cmd === 'pause') v.pause();
      else if (c.cmd === 'seek') seekTo(p, c.value);
      else if (c.cmd === 'skip') seekTo(p, (p.pending ?? now(p)) + c.value);
      else if (c.cmd === 'next' && e.next) { report(p); goNext(p, e.next); return; }
      else if (c.cmd === 'stop') { history.back(); return; }
      else if (c.cmd === 'start' && +c.itemId) { report(p); location.hash = `#/watch/${+c.itemId}${+c.value > 0 ? `?at=${Math.floor(+c.value)}` : ''}`; return; }
    }
  } catch { /* offline for a moment */ }
}

/** Scrub previews: a sheet of small frames the server makes the first time a title plays. */
async function loadThumbs(p, entry, tries) {
  if (p.closed || p.queue[p.idx] !== entry) return;
  try {
    const t = await api('GET', `/api/thumbs/${entry.itemId}`);
    if (p.closed || p.queue[p.idx] !== entry) return;
    if (t.ready) { new Image().src = t.url; p.thumbs = t; return; }
    if (!t.never && tries < 20) p.thumbTimer = setTimeout(() => loadThumbs(p, entry, tries + 1), 15e3);
  } catch { /* previews are a nicety */ }
}
function showThumb(p, t) {
  const el = $('.tip .thumb', p.root), th = p.thumbs;
  if (!th) { el.hidden = true; return; }
  const i = Math.max(0, Math.min(th.count - 1, Math.floor(t / th.every)));
  el.hidden = false;
  el.style.cssText = `width:${th.w}px;height:${th.h}px;background-image:url("${th.url}");background-size:${th.cols * th.w}px ${th.rows * th.h}px;background-position:-${(i % th.cols) * th.w}px -${Math.floor(i / th.cols) * th.h}px`;
}

/** Skip intro while the intro plays; offer the next episode as soon as the credits start. */
function checkMarks(p, t) {
  const e = p.slots[p.active].entry, m = e?.kind === 'main' ? e.marks : null;
  const btn = $('.skipintro', p.root);
  const inIntro = !!m && m.introEnd > 0 && t >= (m.introStart || 0) && t < m.introEnd - 1;
  if (btn.hidden === inIntro) { btn.hidden = !inIntro; if (inIntro && document.body.classList.contains('tv')) btn.focus(); }
  if (m?.credits > 0 && t >= m.credits && e.next && !p.creditsDone && !$('.upnext', p.root) && !p.party) { p.creditsDone = true; upNext(p, e.next, 12); }
}

async function mark(p, what) {
  const slot = p.slots[p.active], t = Math.round(now(p) * 10) / 10, e = slot.entry;
  const body = what === 'clear' ? { introStart: null, introEnd: null, credits: null } : { [what]: t };
  try {
    const r = await api('POST', `/api/studio/items/${e.itemId}/marks`, what === 'season' ? { season: true } : body);
    e.marks = r.marks;
    toast(what === 'season' ? `Copied to ${r.season} other episode${r.season === 1 ? '' : 's'} in this season` : what === 'clear' ? 'Marks cleared' : `${{ introStart: 'Intro starts', introEnd: 'Intro ends', credits: 'Credits start' }[what]} at ${fmtTime(t)}`);
  } catch (err) { toast(err.message); }
}

// ---------- watch party ----------
function partySend(p, type, extra = {}) {
  if (!p.party || p.party.applying) return;
  api('POST', `/api/party/${p.party.code}/send`, { type, you: p.party.you, position: now(p), ...extra }).catch(() => {});
}
function partyUi(p) {
  const bar = $('.party', p.root), k = p.party;
  bar.hidden = !k;
  if (!k) return;
  const link = `${location.origin}/#/party/${k.code}`;
  bar.innerHTML = String(html`${fight.on('versus') ? fp.partyWho(k.people) : html`<span class="who">${icons.people} ${k.people.length} watching${k.people.length > 1 ? html` · ${k.people.join(', ')}` : ''}</span>`}
    <button class="btn small" data-act="partylink" data-link="${link}">Copy invite link</button>
    <span class="emoji">${['😂', '😮', '❤️', '👏', '😱'].map((x) => html`<button data-react="${x}" aria-label="React ${x}">${x}</button>`)}</span>`);
}
function partyJoin(p, code) {
  const es = new EventSource(`/api/party/${code}/events`, { withCredentials: true });
  p.party = { code, es, you: null, people: [state.profile.name], applying: false, ready: false, first: null };
  const apply = (fn) => { p.party.applying = true; try { fn(); } catch { /* not ready */ } setTimeout(() => { if (p.party) p.party.applying = false; }, 700); };
  es.onmessage = (ev) => {
    if (p.closed) return es.close();
    const m = JSON.parse(ev.data), v = p.slots[p.active].video;
    if (m.type === 'hello') { p.party.you = m.you; p.party.people = m.people; p.party.first = m.state; partyUi(p); partyReady(p); return; }
    if (m.type === 'people') { p.party.people = m.people; partyUi(p); if (m.joined) { if (fight.on('versus')) fp.partyJoined(p.root, m.joined, m.people.length); else toast(`${m.joined} joined`); } if (m.left) toast(`${m.left} left`); return; }
    if (m.type === 'react') { const r = document.createElement('span'); r.textContent = m.emoji; if (fight.on('versus')) { r.className = 'fz-spark'; fight.hit(0.5); } r.style.left = `${10 + Math.random() * 80}%`; $('.reactions', p.root).append(r); setTimeout(() => r.remove(), 2600); return; }
    if (!p.party.ready) return;
    if (m.type === 'pause') apply(() => { v.pause(); if (Math.abs(now(p) - m.position) > 1.5) seekTo(p, m.position, true); });
    if (m.type === 'play') apply(() => { if (Math.abs(now(p) - m.position) > 1.5) seekTo(p, m.position, true); play(p); });
    if (m.type === 'seek') apply(() => seekTo(p, m.position, true));
    if (m.by && m.type !== 'seek') toast(`${m.by} ${m.type === 'play' ? 'pressed play' : 'paused'}`, 1600);
  };
  es.onerror = () => { if (es.readyState === 2 && !p.closed) toast('The watch party ended'); };
}
/** Once the title is loaded and the room has said hello: a guest jumps to where the room is; the host announces. */
function partyReady(p) {
  const k = p.party;
  if (!k || k.ready || !k.you || p.slots[p.active].entry?.kind !== 'main') return;
  k.ready = true;
  const s = k.first;
  if (k.people.length > 1 && s && (s.position > 2 || s.playing)) {
    k.applying = true; seekTo(p, s.position, true);
    if (!s.playing) p.slots[p.active].video.pause();
    setTimeout(() => { if (p.party) p.party.applying = false; }, 900);
  } else partySend(p, p.slots[p.active].video.paused ? 'pause' : 'play');
}
async function partyStart(p) {
  if (p.party) return;
  const e = p.slots[p.active].entry;
  if (e?.kind !== 'main') return;
  try { const { code } = await api('POST', '/api/party', { itemId: e.itemId }); partyJoin(p, code); toast('Watch party started. Share the invite link.'); } catch (err) { toast(err.message); }
}

/** The built-in ident: the logo draws in with a chime, then the feature starts. */
function ident(p) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'ident';
    el.innerHTML = String(html`<div class="ident-ring"></div><img src="${logoUrl()}" alt=""><div class="ident-line"></div>`);
    p.root.append(el);
    identSound();
    const done = () => { el.classList.add('out'); setTimeout(() => { el.remove(); resolve(); }, 380); };
    const timer = setTimeout(done, 2500);
    el.onclick = () => { clearTimeout(timer); done(); };
  });
}

/** Movie night: the lights go down on a title card before the programme starts. */
function marquee(p, main) {
  p.root.classList.add('cinema');
  (p.root.requestFullscreen || p.root.webkitRequestFullscreen)?.call(p.root)?.catch?.(() => {});
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'marquee';
    el.innerHTML = String(html`<div class="mq-bg" style="${main.backdrop ? `background-image:url('${main.backdrop}')` : ''}"></div>
      <div class="mq-in"><p>Tonight's feature</p>${main.logo ? html`<img src="${main.logo}" alt="${main.title}">` : html`<h1>${main.title}</h1>`}<small>${[main.subtitle, main.duration ? fmtTime(main.duration) : ''].filter(Boolean).join(' · ')}</small>
      <button class="btn primary" data-go>${icons.play} Start the show</button></div>`);
    p.root.classList.remove('waiting');
    p.root.append(el);
    const done = () => { clearTimeout(timer); el.classList.add('out'); setTimeout(() => { el.remove(); resolve(); }, 500); };
    const timer = setTimeout(done, 6000);
    $('[data-go]', el).onclick = (e) => { e.stopPropagation(); done(); };
    $('[data-go]', el).focus();
  });
}

function upNext(p, next, seconds) {
  $('.upnext', p.root)?.remove();
  p.root.classList.add('show');
  if (fight.on('continue')) { // Arcade mode: CONTINUE? and a countdown, with the same Play now and Cancel
    seconds = Math.max(3, Math.min(30, Math.round(+fight.arcade().continueSeconds || 10)));
    fight.pauseHide(p.root);
    p.root.insertAdjacentHTML('beforeend', String(fight.continueHtml(next, seconds, p.queue[p.idx])));
    fight.announce('continue');
  } else p.root.insertAdjacentHTML('beforeend', String(html`<div class="upnext"><div class="img" style="background-image:url('${next.backdrop || next.poster || ''}')"></div>
    <div class="txt"><small>Up next · <span class="n">${seconds}</span></small><b>S${next.show?.season} E${next.show?.episode} · ${next.title}</b>
    <div class="actions"><button class="btn primary small" data-act="playnext">${icons.play} Play now</button><button class="btn small" data-act="cancelnext">Cancel</button></div></div></div>`));
  $('[data-act=playnext]', p.root).focus();
  let n = seconds;
  clearInterval(p.countdown);
  p.countdown = setInterval(() => {
    n -= 1;
    const el = $('.upnext .n', p.root);
    if (!el) return clearInterval(p.countdown);
    el.textContent = n;
    if (n <= 0) { clearInterval(p.countdown); goNext(p, next); }
  }, 1000);
}
// ---------- Arcade mode (fight.js) ----------
function arcadeStart(p, entry) {
  p.arcadeHud = false; p.skipped = false; p.introSkip = false;
  $('.fz-hud', p.root)?.remove(); p.root.classList.remove('fz-hud-on');
  if (!fight.on() || p.party) return;
  const combo = fight.on('combo') ? fight.comboFor(entry) : 0;
  if (fight.on('hud')) { fight.hudMount(p.root, entry, combo); p.arcadeHud = true; updateBar(p); }
  if (fight.on('superSkip')) fight.superSkip(p.root);
  if (fight.on('round') && !(entry.resumeAt > 60)) fight.roundIntro(p.root, entry);
}
/** What the K.O. splash says: Perfect when watched from the start without skipping ahead, Season clear after a season's last episode. */
function koOf(p, entry) {
  const r = fight.roundOf(entry);
  const last = r && (!entry.next || entry.next.show?.season !== r.season);
  return { perfect: !p.skipped && !(entry.resumeAt > 60), clear: last ? (entry.next ? `Season ${r.season} clear` : 'Series clear') : '' };
}
/** The pause screen, once the pause has held for a moment (not while seeking or loading, nor during the countdown). */
function arcadePause(p, v) {
  if (!fight.on('pause') || p.party || p.slots[p.active].entry?.kind !== 'main') return;
  clearTimeout(p.pauseTimer);
  p.pauseTimer = setTimeout(() => {
    if (P !== p || !v.paused || v.ended || v.seeking || p.root.classList.contains('waiting') || $('.upnext, .pmenu, .err', p.root)) return;
    fight.pauseShow(p.root, p.slots[p.active].entry);
  }, 450);
}
function goNext(p, next) { clearInterval(p.countdown); history.replaceState(null, '', `#/watch/${next.id}`); openPlayer(next.id, { start: 0 }); }

function seekTo(p, t, remote = false) {
  const slot = p.slots[p.active], v = slot.video;
  const dur = duration(p);
  t = Math.max(0, Math.min(dur ? dur - 2 : t, t));
  if (!remote && !p.introSkip && t - now(p) > 15) p.skipped = true; // no Perfect after skipping ahead
  p.pending = t;
  updateBar(p);
  if (!remote) partySend(p, 'seek', { position: t });
  clearTimeout(p.seekTimer);
  p.seekTimer = setTimeout(async () => {
    const target = p.pending; p.pending = null;
    if (slot.kind === 'direct') { v.currentTime = target; return; }
    const rel = target - slot.offset;
    const end = v.seekable.length ? v.seekable.end(v.seekable.length - 1) : 0;
    if (rel >= 0 && rel <= end - 1) { v.currentTime = rel; return; }
    p.root.classList.add('waiting');
    try { await load(p, slot, slot.entry, target); await play(p); } catch (e) { fail(p, e.message); }
  }, 260);
}

function updateBar(p) {
  const slot = p.slots[p.active], v = slot.video;
  const dur = duration(p), t = p.pending ?? now(p);
  const pct = dur ? Math.min(100, (t / dur) * 100) : 0;
  $('.pos', p.root).style.width = `${pct}%`;
  $('.knob', p.root).style.left = `${pct}%`;
  let buf = 0;
  for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 1) buf = Math.max(buf, v.buffered.end(i));
  $('.buf', p.root).style.width = `${dur ? Math.min(100, ((slot.offset + buf) / dur) * 100) : 0}%`;
  const seek = $('.scrub', p.root);
  seek.setAttribute('aria-valuenow', String(Math.round(pct)));
  seek.setAttribute('aria-valuetext', dur ? fmtTime(t) + ' of ' + fmtTime(dur) : fmtTime(t));
  const finish = $('.sig-finish', p.root);
  if (finish && document.body.classList.contains('signature')) {
    const remaining = Math.max(0, dur - t);
    const end = Date.now() + remaining * 1000 / (p.speed || 1);
    const minute = Math.floor(end / 60000);
    const visible = dur > 0 && Number.isFinite(end) && slot.entry?.kind === 'main' && themeNow()?.signature?.finish !== false;
    if (!visible) { finish.textContent = ''; p.finishMinute = null; }
    else if (minute !== p.finishMinute) {
      p.finishMinute = minute;
      finish.textContent = 'Ends around ' + new Date(end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
  }
  $('.time', p.root).textContent = dur ? `${fmtTime(t)} / ${fmtTime(dur)}` : fmtTime(t);
  $('.pre .left', p.root).textContent = slot.entry?.kind === 'preroll' && dur ? `Your title starts in ${Math.max(0, Math.ceil(remainingPrerolls(p)))}s` : '';
  const cr = slot.entry?.credit; if (cr?.seconds) $('.credit', p.root).classList.toggle('gone', t >= cr.seconds);
  checkMarks(p, now(p));
  if (p.arcadeHud) fight.hudUpdate(p.root, t, dur, slot.entry);
  if (p.cues.length) {
    const tt = now(p);
    const off = subLook.offset || 0;
    const text = p.cues.filter((c) => tt >= c.a + off && tt <= c.z + off).map((c) => c.text).join('\n');
    const el = $('.subs', p.root);
    if (el.dataset.t !== text) { el.dataset.t = text; el.innerHTML = text ? text.split('\n').map((l) => `<span>${esc(l)}</span>`).join('<br>') : ''; }
  }
}
function remainingPrerolls(p) {
  let left = Math.max(0, duration(p) - now(p));
  for (let i = p.idx + 1; i < p.queue.length; i++) if (p.queue[i].kind === 'preroll') left += p.queue[i].duration || 0;
  return left;
}

// ---------- subtitles: choosing, finding online, size, look and timing ----------
const SUB_SIZES = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Huge']];
const SUB_STYLES = [['shadow', 'Outline'], ['box', 'Dark box'], ['yellow', 'Yellow']];
const subLook = (() => { try { return { size: 'm', style: 'shadow', offset: 0, ...JSON.parse(localStorage.getItem('hf_sublook') || '{}'), offset: 0 }; } catch { return { size: 'm', style: 'shadow', offset: 0 }; } })();
const saveSubLook = () => localStorageSet('hf_sublook', JSON.stringify({ size: subLook.size, style: subLook.style }));
function applySubLook(p) {
  const el = $('.subs', p.root);
  if (!el) return;
  el.dataset.size = subLook.size; el.dataset.style = subLook.style;
}

async function selectSub(p, id) {
  p.subSel = id; p.cues = []; $('.subs', p.root).textContent = ''; $('.subs', p.root).dataset.t = '';
  subLook.offset = 0; // timing is per video
  const s = p.slots[p.active].entry.subs.find((x) => x.id === id);
  if (!s) { p.subSel = null; return; }
  try { p.cues = parseVtt(await (await fetch(s.url, { credentials: 'same-origin' })).text()); }
  catch { toast('Could not load those subtitles'); p.subSel = null; }
}

const sameLang = (a, b) => { const two = (x) => ({ eng: 'en', spa: 'es', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', ita: 'it', por: 'pt', jpn: 'ja', kor: 'ko', chi: 'zh', zho: 'zh', rus: 'ru', dut: 'nl', nld: 'nl' }[String(x || '').toLowerCase()] || String(x || '').toLowerCase()).split('-')[0]; return !!a && !!b && two(a) === two(b); };
/** Turn on subtitles in the language picked last time, finding some online first if the Studio allows it. */
async function autoSubs(p, entry) {
  applySubLook(p);
  const want = localStorageGet('hf_sublang', '');
  const pick = () => entry.subs.find((s) => want && sameLang(s.lang, want) && !/forced/i.test(s.label)) || entry.subs.find((s) => want && sameLang(s.lang, want));
  let hit = pick();
  if (!hit && state.boot?.media?.subtitles?.autoFetch && state.boot.media.subtitles.search) {
    try {
      const r = await api('POST', `/api/subtitles/${entry.itemId}/auto`);
      if (r.track && !entry.subs.some((s) => s.id === r.track.id)) { entry.subs.push(r.track); if (!want) toast(`Found ${r.track.label} subtitles`); }
    } catch { /* no luck */ }
    hit = pick();
  }
  if (hit && !p.subSel && P === p && p.slots[p.active].entry === entry) await selectSub(p, hit.id);
}

async function searchSubs(p, entry) {
  const box = () => $('.pmenu[data-kind=subsearch] .sub-results', p.root);
  if (box()) box().innerHTML = '<div class="eps-load">Searching…</div>';
  let d;
  try { d = await api('GET', `/api/subtitles/${entry.itemId}/search?lang=${encodeURIComponent(p.subLang || '')}`); }
  catch (e) { if (box()) box().innerHTML = String(html`<div class="eps-load">${e.message}</div>`); return; }
  if (!box()) return;
  box().innerHTML = String(d.results.length ? html`${d.results.slice(0, 30).map((x) => html`<button class="subhit" data-subtoken="${x.token}">
      <span><b>${x.release || x.langName}</b><small>${[x.langName, x.provider, x.hi ? 'SDH' : '', x.ai ? 'Machine translated' : '', x.downloads ? `${x.downloads.toLocaleString()} downloads` : ''].filter(Boolean).join(' · ')}</small></span>
      ${x.fits ? html`<em title="Made for this exact release">Fits</em>` : ''}</button>`)}`
    : html`<div class="eps-load">Nothing found in ${p.subLang?.toUpperCase()}.${d.errors?.length ? html`<br><small>${d.errors.join(' · ')}</small>` : ''}</div>`);
  $('button', box())?.focus();
}

async function downloadSub(p, btn) {
  const entry = p.slots[p.active].entry;
  btn.disabled = true;
  const label = $('small', btn);
  const was = label.textContent;
  label.textContent = 'Downloading…';
  try {
    const { track } = await api('POST', `/api/subtitles/${entry.itemId}/download`, { token: btn.dataset.subtoken });
    if (!entry.subs.some((s) => s.id === track.id)) entry.subs.push(track);
    $('.pmenu', p.root)?.remove();
    localStorageSet('hf_sublang', track.lang || '');
    await selectSub(p, track.id);
    toast(`${track.label} subtitles on`);
  } catch (e) { btn.disabled = false; label.textContent = was; toast(e.message); }
}

function parseVtt(text) {
  const sec = (s) => { const m = /(?:(\d+):)?(\d+):(\d+)[.,](\d+)/.exec(s); return m ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +`0.${m[4]}` : 0; };
  const cues = [];
  for (const block of text.replace(/\r/g, '').split(/\n\n+/)) {
    const lines = block.split('\n');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, z] = lines[i].split('-->');
    cues.push({ a: sec(a), z: sec(z), text: lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').replace(/\{\\[^}]*\}/g, '') });
  }
  return cues;
}

function showControls(p, ms = 3200) {
  p.root.classList.add('show');
  clearTimeout(p.hideTimer);
  p.hideTimer = setTimeout(() => { if (!$('.pmenu', p.root) && !$('.upnext', p.root)) p.root.classList.remove('show'); }, ms);
}

function menu(p, kind) {
  const open = $('.pmenu', p.root);
  const was = open?.dataset.kind;
  open?.remove();
  if (was === kind) return;
  const entry = p.slots[p.active].entry;
  let body;
  if (kind === 'audio') {
    const sel = p.audioSel ?? entry.audioIndex ?? 0;
    body = html`<h4>Audio</h4>${entry.audio.map((a) => html`<button data-audio="${a.index}" class="${a.index === sel ? 'on' : ''}">${a.label}</button>`)}`;
  } else if (kind === 'subs') {
    const online = state.boot?.media?.subtitles?.search;
    body = html`<h4>Subtitles</h4><button data-sub="" class="${p.subSel ? '' : 'on'}">Off</button>${entry.subs.map((s) => html`<button data-sub="${s.id}" class="${p.subSel === s.id ? 'on' : ''}">${s.label}</button>`)}
      ${online ? html`<button data-menu="subsearch">Find subtitles online…<span style="opacity:.6">›</span></button>` : ''}
      <h4>Size</h4><div class="prow">${SUB_SIZES.map(([k, n]) => html`<button data-subsize="${k}" class="${subLook.size === k ? 'on' : ''}">${n}</button>`)}</div>
      <h4>Look</h4><div class="prow">${SUB_STYLES.map(([k, n]) => html`<button data-substyle="${k}" class="${subLook.style === k ? 'on' : ''}">${n}</button>`)}</div>
      ${p.subSel ? html`<h4>Timing</h4><div class="prow sync"><button data-subshift="-0.5" aria-label="Show subtitles earlier">− 0.5s</button><button data-subshift="0" class="now">${subLook.offset ? `${subLook.offset > 0 ? '+' : ''}${subLook.offset.toFixed(1)}s` : 'In sync'}</button><button data-subshift="0.5" aria-label="Show subtitles later">+ 0.5s</button></div>` : ''}`;
  } else if (kind === 'subsearch') {
    const langs = state.boot?.media?.subtitles?.languages || ['en'];
    p.subLang ||= langs[0];
    body = html`<h4>Find subtitles</h4><div class="prow">${langs.map((l) => html`<button data-sublang="${l}" class="${p.subLang === l ? 'on' : ''}">${l.toUpperCase()}</button>`)}</div>
      <div class="sub-results"><div class="eps-load">Searching…</div></div><button data-menu="subs">Back</button>`;
    searchSubs(p, entry);
  } else if (kind === 'episodes') {
    body = html`<h4>Episodes</h4><div class="eps-load">Loading…</div>`;
    api('GET', `/api/items/${entry.showId}`).then((d) => {
      const box = $('.pmenu[data-kind=episodes]', p.root);
      if (!box) return;
      const season = d.seasons.find((s) => s.episodes.some((x) => x.id === entry.itemId)) || d.seasons[0];
      const list = (s) => html`${s.episodes.map((x) => html`<button class="ep ${x.id === entry.itemId ? 'on' : ''}" data-ep="${x.id}"><i style="${x.still ? `background-image:url('${x.still}')` : ''}"></i>
        <span><b>${x.number}. ${x.title}</b><small>${x.id === entry.itemId ? 'Playing now' : x.progress?.watched ? 'Watched' : fmtTime(x.runtime || 0)}</small></span></button>`)}`;
      box.innerHTML = String(html`<h4>${d.title}</h4>${d.seasons.length > 1 ? html`<div class="eps-seasons">${d.seasons.map((s) => html`<button data-season="${s.id}" class="${s === season ? 'on' : ''}">${s.title}</button>`)}</div>` : ''}<div class="eps-list">${list(season)}</div>`);
      box.seasons = d.seasons; box.list = list;
      ($('.ep.on', box) || $('.ep', box))?.focus();
      $('.ep.on', box)?.scrollIntoView({ block: 'center' });
    }).catch((e) => toast(e.message));
  } else if (kind === 'info') {
    const f = entry.file || {};
    const gb = f.size ? (f.size >= 1e9 ? `${(f.size / 1e9).toFixed(1)} GB` : `${Math.round(f.size / 1e6)} MB`) : '';
    const slot = p.slots[p.active];
    const rows = [['Playing', slot.kind === 'direct' ? 'The original file, untouched' : entry.reason || 'Streamed'], ['Picture', f.video], ['Sound', f.audio],
      ['File', [String(f.container || '').toUpperCase(), gb, f.bitrate ? `${(f.bitrate / 1e6).toFixed(1)} Mbps` : ''].filter(Boolean).join(' · ')],
      ['Chapters', p.chapters?.length ? String(p.chapters.length) : ''], ['Speed', p.speed !== 1 ? `${p.speed}×` : '']];
    body = html`<h4>About this video</h4><dl class="pinfo">${rows.filter(([, v]) => v).map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl><button data-menu="quality">Back</button>`;
  } else {
    const m = entry.marks || {};
    const sleepOn = p.sleep === 'end' ? 'end' : p.sleep ? String(p.sleepMin) : '';
    body = html`<h4>Speed</h4><div class="prow">${SPEEDS.map((s) => html`<button data-speed="${s}" class="${p.speed === s ? 'on' : ''}">${s === 1 ? 'Normal' : `${s}×`}</button>`)}</div>
      <h4>Sleep timer</h4><div class="prow">${[['', 'Off'], ['15', '15 min'], ['30', '30 min'], ['60', '1 hour'], ...(entry.next ? [['end', 'End of episode']] : [])].map(([v, n]) => html`<button data-sleep="${v}" class="${sleepOn === v ? 'on' : ''}">${n}</button>`)}</div>
      <h4>Quality</h4>${QUALITIES.map(([k, label]) => html`<button data-q="${k}" class="${p.quality === k ? 'on' : ''}">${label}<span style="opacity:.6">${k === 'auto' ? entry.reason || '' : ''}</span></button>`)}
      ${state.profile?.admin ? html`<h4>Skip buttons (admin)</h4>
        <button data-mark="introStart">Intro starts here<span style="opacity:.6">${m.introEnd ? fmtTime(m.introStart || 0) : ''}</span></button>
        <button data-mark="introEnd">Intro ends here<span style="opacity:.6">${m.introEnd ? fmtTime(m.introEnd) : ''}</span></button>
        <button data-mark="credits">Credits start here<span style="opacity:.6">${m.credits ? fmtTime(m.credits) : ''}</span></button>
        ${entry.next || /S\d+ E\d+/.test(entry.subtitle || '') ? html`<button data-mark="season">Copy to the whole season</button>` : ''}
        ${m.introEnd || m.credits ? html`<button data-mark="clear">Clear marks</button>` : ''}` : ''}
      <button data-menu="info">About this video</button>`;
  }
  p.root.insertAdjacentHTML('beforeend', `<div class="pmenu" data-kind="${kind}">${body}</div>`);
  ($('.pmenu .on', p.root) || $('.pmenu button', p.root))?.focus();
}

async function reloadAt(p) {
  const slot = p.slots[p.active], at = now(p);
  p.root.classList.add('waiting');
  try { await load(p, slot, slot.entry, at); await play(p); } catch (e) { fail(p, e.message); }
}

function mediaSession(p, entry) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: entry.title, artist: entry.subtitle || '', artwork: entry.backdrop ? [{ src: entry.backdrop }] : [] });
    navigator.mediaSession.setActionHandler('seekbackward', () => seekTo(p, now(p) - 10));
    navigator.mediaSession.setActionHandler('seekforward', () => seekTo(p, now(p) + 30));
    navigator.mediaSession.setActionHandler('nexttrack', entry.next ? () => goNext(p, entry.next) : null);
  } catch { /* not supported */ }
}

export async function openPlayer(itemId, opts = {}) {
  closePlayer({ silent: true });
  dispatchEvent(new Event('hallflix-video'));
  const root = $('#player');
  root.hidden = false; root.className = `show waiting${isIOS ? ' ios' : ''}`;
  document.body.classList.add('locked');
  pauseEffects(true);
  root.innerHTML = String(html`
    <canvas class="ambient" width="32" height="18" aria-hidden="true"></canvas>
    <video playsinline preload="auto"></video><video playsinline preload="auto" class="standby"></video>
    <div class="reactions" aria-hidden="true"></div>
    <div class="subs"></div>
    <div class="center"><div class="spinner"></div>${fight.on('loading') ? fp.playerLoadHtml() : ''}<button class="bigplay" data-act="toggle" aria-label="Play">${icons.play}</button></div>
    <div class="ui">
      <div class="bar-top"><button class="pbtn" data-act="back" aria-label="Back">${icons.back}</button><h2><span class="title"></span><small class="sub"></small></h2><span class="sig-finish"></span></div>
      <div class="bar-bottom">
        <div class="scrub" tabindex="0" role="slider" aria-label="Seek"><div class="track"><div class="buf"></div><div class="pos"></div></div><div class="knob"></div><div class="tip"><i class="thumb" hidden></i><span></span></div></div>
        <div class="controls">
          <button class="pbtn" data-act="toggle" aria-label="Play or pause"><span class="ico-play">${icons.play}</span></button>
          <button class="pbtn seekbtn" data-act="rew" aria-label="Back 10 seconds">${icons.rew}</button>
          <button class="pbtn seekbtn" data-act="fwd" aria-label="Forward 30 seconds">${icons.fwd}</button>
          <button class="pbtn hide-s" data-act="mute" aria-label="Mute"><span class="ico-vol">${icons.vol}</span></button>
          <input type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
          <span class="time"></span><span class="spacer"></span>
          <button class="pbtn txt mainonly" data-act="episodes" hidden aria-label="Episodes">${icons.list}<span class="hide-s">Episodes</span></button>
          <button class="pbtn txt mainonly" data-act="next" hidden>${icons.next}<span class="hide-s">Next episode</span></button>
          ${window.EventSource ? html`<button class="pbtn mainonly hide-s" data-act="party" aria-label="Watch together" title="Watch together">${icons.people}</button>` : ''}
          <button class="pbtn mainonly" data-act="audio" aria-label="Audio">${icons.audio}</button>
          <button class="pbtn mainonly" data-act="subs" aria-label="Subtitles">${icons.cc}</button>
          <button class="pbtn mainonly" data-act="quality" aria-label="Quality">${icons.gear}</button>
          <button class="pbtn" data-act="airplay" hidden aria-label="AirPlay" title="AirPlay">${AIRPLAY}</button>
          ${isIOS && isHomeApp ? '' : html`<button class="pbtn" data-act="full" aria-label="Full screen">${icons.full}</button>`}
        </div>
      </div>
    </div>
    <div class="pre"><span class="badge">PRE-ROLL</span><span class="left"></span></div>
    <div class="credit" hidden></div>
    <button class="btn skip" data-act="skip">Skip ${icons.next}</button>
    <button class="btn skipintro" data-act="skipintro" hidden>Skip intro ${icons.next}</button>
    <div class="party" hidden></div>`);
  const vids = $$('video', root);
  const p = P = { root, itemId, queue: [], idx: 0, active: 0, speed: keep.speed, sleep: typeof keep.sleep === 'number' && keep.sleep < Date.now() ? null : keep.sleep, sleepMin: keep.sleepMin, chapters: [], cinema: !!opts.cinema, quality: 'auto', audioSel: null, cues: [], subSel: null, pending: null, started: false, closed: false,
    slots: vids.map((video) => ({ video, hls: null, sid: null, entry: null, offset: 0, kind: null, retries: 0 })) };
  const saved = +localStorageGet('hf_volume', 1);
  p.vol = Number.isFinite(saved) ? Math.max(0, Math.min(1, saved)) : 1;
  levels(p);
  $('input[type=range]', root).value = p.vol;

  const activeVideo = () => p.slots[p.active].video;
  for (const slot of p.slots) {
    const v = slot.video, mine = () => slot === p.slots[p.active] && !p.closed;
    v.addEventListener('timeupdate', () => { if (mine()) { if (v.currentTime > 0.3) p.started = true; updateBar(p); } });
    v.addEventListener('waiting', () => mine() && root.classList.add('waiting'));
    for (const ev of ['playing', 'canplay', 'seeked']) v.addEventListener(ev, () => mine() && root.classList.remove('waiting'));
    v.addEventListener('play', () => { if (mine()) { fight.pauseHide(root); root.classList.remove('paused'); const ip = $('.ico-play', root); if (ip) ip.innerHTML = icons.pause; showControls(p); if (p.party?.ready) partySend(p, 'play'); } });
    v.addEventListener('pause', () => { if (mine() && !v.ended) { root.classList.add('paused'); const ip = $('.ico-play', root); if (ip) ip.innerHTML = icons.play; report(p); if (p.party?.ready && !v.seeking) partySend(p, 'pause'); arcadePause(p, v); } });
    v.addEventListener('ended', () => mine() && advance(p));
    // AirPlay: the button shows while there is a TV to send to. The TV fetches the video itself, without the sign-in, so a
    // file being played as it is changes to a stream once it is on the TV.
    if (window.WebKitPlaybackTargetAvailabilityEvent) {
      v.addEventListener('webkitplaybacktargetavailabilitychanged', (e) => { if (mine()) { p.airplay = e.availability === 'available'; $('[data-act=airplay]', root).hidden = !p.airplay; } });
      v.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', async () => {
        if (!mine() || !v.webkitCurrentPlaybackTargetIsWireless || slot.kind !== 'direct' || slot.entry?.kind !== 'main') return;
        try { await load(p, slot, slot.entry, now(p), true); await play(p); } catch (e) { fail(p, e.message); }
      });
    }
    v.addEventListener('error', () => {
      if (!mine() || !v.error || !v.getAttribute('src')) return;
      // The browser refused a file it claimed to support: fall back to a repackaged stream.
      if (slot.kind === 'direct' && (slot.retries || 0) < 2) recover(p, slot, 'direct play failed');
      else if (slot.kind !== 'hls' || !slot.hls) fail(p, 'The video could not be decoded on this device.');
    });
  }

  const actions = {
    back: () => history.back(),
    toggle: () => { const v = activeVideo(); if (v.paused) play(p); else v.pause(); },
    rew: () => seekTo(p, (p.pending ?? now(p)) - 10), fwd: () => seekTo(p, (p.pending ?? now(p)) + 30),
    mute: () => { const m = !activeVideo().muted; for (const v of vids) v.muted = m; $('.ico-vol', root).innerHTML = m ? icons.mute : icons.vol; },
    full: () => {
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      const go = root.requestFullscreen || root.webkitRequestFullscreen;
      if (go) go.call(root)?.catch?.(() => {});
      else if (!isHomeApp) { try { activeVideo().webkitEnterFullscreen?.(); } catch { /* not loaded yet */ } } // an iPhone only fills the screen with its own player
    },
    airplay: () => activeVideo().webkitShowPlaybackTargetPicker?.(),
    skip: () => advance(p), next: () => { const n = p.queue[p.idx].next; if (n) { report(p); goNext(p, n); } },
    audio: () => menu(p, 'audio'), subs: () => menu(p, 'subs'), quality: () => menu(p, 'quality'), episodes: () => menu(p, 'episodes'),
    playnext: () => goNext(p, p.queue[p.idx].next),
    cancelnext: () => { clearInterval(p.countdown); if ($('.fz-continue', root)) fight.announce('gameover'); if (activeVideo().ended) history.back(); else $('.upnext', root)?.remove(); },
    skipintro: () => { const m = p.slots[p.active].entry?.marks; if (m?.introEnd) { p.introSkip = true; seekTo(p, m.introEnd); p.introSkip = false; if (fight.on('superSkip')) { fight.hit(1); fight.shake(0.8); } } },
    party: () => partyStart(p),
    retry: () => { $('.err', root)?.remove(); const s = p.slots[p.active]; s.retries = 0; recover(p, s, 'retry'); },
    partylink: () => { const l = $('[data-act=partylink]', root).dataset.link; (navigator.clipboard?.writeText(l) || Promise.reject()).then(() => toast('Invite link copied'), () => prompt('Copy this invite link', l)); },
  };
  root.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (b) { e.stopPropagation(); if (b.closest('.fz-pause') && b.dataset.act !== 'toggle') fight.pauseHide(root); actions[b.dataset.act]?.(); showControls(p); return; }
    const rx = e.target.closest('[data-react]');
    if (rx) { partySend(p, 'react', { emoji: rx.dataset.react }); return; }
    const m = e.target.closest('.pmenu button');
    if (m) {
      if (m.dataset.season) { const box = m.closest('.pmenu'); for (const b of $$('[data-season]', box)) b.classList.toggle('on', b === m); $('.eps-list', box).innerHTML = String(box.list(box.seasons.find((s) => s.id === +m.dataset.season))); return; }
      if (m.dataset.speed) { p.speed = keep.speed = +m.dataset.speed; for (const s of p.slots) if (s.entry?.kind === 'main') s.video.playbackRate = p.speed; for (const b of $$('[data-speed]', root)) b.classList.toggle('on', b === m); return; }
      if (m.dataset.sleep != null) {
        const v = m.dataset.sleep;
        p.sleep = keep.sleep = v === 'end' ? 'end' : v ? Date.now() + +v * 60e3 : null; p.sleepMin = keep.sleepMin = +v || 0;
        for (const b of $$('[data-sleep]', root)) b.classList.toggle('on', b === m);
        toast(v === 'end' ? 'Stopping after this episode' : v ? `Pausing in ${v === '60' ? '1 hour' : `${v} minutes`}` : 'Sleep timer off', 1800);
        return;
      }
      if (m.dataset.menu) { $('.pmenu', root).remove(); menu(p, m.dataset.menu); return; }
      if (m.dataset.subsize || m.dataset.substyle) {
        if (m.dataset.subsize) subLook.size = m.dataset.subsize; else subLook.style = m.dataset.substyle;
        saveSubLook(); applySubLook(p);
        for (const b of $$(m.dataset.subsize ? '[data-subsize]' : '[data-substyle]', root)) b.classList.toggle('on', b === m);
        return;
      }
      if (m.dataset.subshift != null) {
        const d = +m.dataset.subshift;
        subLook.offset = d ? Math.max(-30, Math.min(30, Math.round(((subLook.offset || 0) + d) * 10) / 10)) : 0;
        saveSubLook();
        $('.sync .now', root).textContent = subLook.offset ? `${subLook.offset > 0 ? '+' : ''}${subLook.offset.toFixed(1)}s` : 'In sync';
        return;
      }
      if (m.dataset.sublang) { p.subLang = m.dataset.sublang; for (const b of $$('[data-sublang]', root)) b.classList.toggle('on', b === m); searchSubs(p, p.slots[p.active].entry); return; }
      if (m.dataset.subtoken) { await downloadSub(p, m); return; }
      if (m.dataset.ep) { $('.pmenu', root).remove(); if (+m.dataset.ep !== p.slots[p.active].entry.itemId) { report(p); history.replaceState(null, '', `#/watch/${+m.dataset.ep}`); openPlayer(+m.dataset.ep); } return; }
      $('.pmenu', root)?.remove();
      if (m.dataset.mark) { await mark(p, m.dataset.mark); return; }
      if (m.dataset.audio != null) { p.audioSel = +m.dataset.audio; await reloadAt(p); }
      else if (m.dataset.q) { p.quality = m.dataset.q; await reloadAt(p); }
      else if (m.dataset.sub != null) {
        const s = p.slots[p.active].entry.subs.find((x) => x.id === m.dataset.sub);
        localStorageSet('hf_sublang', s ? s.lang || 'und' : ''); // the next video starts with the same language, or with none
        await selectSub(p, m.dataset.sub || null);
      }
      return;
    }
    if (e.target.closest('.pmenu, .scrub, .upnext, .err, .party, .ident, .marquee, .fz-splash')) return;
    if (e.target.closest('.fz-pause')) { actions.toggle(); return; } // tapping around the pause menu resumes
    if ($('.pmenu', root)) { $('.pmenu', root).remove(); return; }
    if (e.pointerType === 'touch' || matchMedia('(hover: none)').matches) { if (root.classList.contains('show')) root.classList.remove('show'); else showControls(p); return; }
    actions.toggle();
  };
  root.ondblclick = (e) => { if (!e.target.closest('.ui button, .scrub, .pmenu')) actions.full(); };
  root.onmousemove = () => showControls(p);
  $('input[type=range]', root).oninput = (e) => { p.vol = +e.target.value; levels(p); for (const v of vids) v.muted = false; $('.ico-vol', root).innerHTML = icons.vol; localStorageSet('hf_volume', e.target.value); };

  const scrub = $('.scrub', root);
  const at = (e) => { const r = scrub.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * duration(p); };
  scrub.onpointermove = (e) => { const tip = $('.tip', root); const r = scrub.getBoundingClientRect(); tip.style.left = `${Math.max(th(p), Math.min(r.width - th(p), e.clientX - r.left))}px`; { const c = chapterAt(p, at(e)); $('span', tip).textContent = c ? `${c.title} · ${fmtTime(at(e))}` : fmtTime(at(e)); } showThumb(p, at(e)); if (scrub.classList.contains('drag')) { p.pending = at(e); updateBar(p); } };
  scrub.onpointerdown = (e) => { scrub.setPointerCapture(e.pointerId); scrub.classList.add('drag'); p.pending = at(e); updateBar(p); };
  scrub.onpointerup = (e) => { if (!scrub.classList.contains('drag')) return; scrub.classList.remove('drag'); seekTo(p, at(e)); };

  // Ambient glow: a soft, blurred copy of the picture fills any bars around it. Skipped on TVs.
  if (!document.body.classList.contains('tv') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const cv = $('.ambient', root), ctx = cv.getContext('2d');
    p.glow = setInterval(() => { const v = activeVideo(); if (!v.paused && v.readyState >= 2 && !document.hidden) { try { ctx.drawImage(v, 0, 0, 32, 18); } catch { /* frame not ready */ } } }, 160);
  }

  p.onKey = (e) => {
    if (P !== p || e.target.matches?.('input[type=range]')) return;
    const k = e.key;
    const inMenu = e.target.closest?.('.pmenu, .upnext, .err, .marquee, .fz-pause');
    const pre = root.classList.contains('preroll');
    showControls(p);
    if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack' || k === 'GoBack') { e.preventDefault(); e.stopPropagation(); if ($('.pmenu', root)) $('.pmenu', root).remove(); else history.back(); return; }
    if (inMenu) return; // arrows and Enter drive the open menu through the normal focus rules
    const onControl = e.target.closest?.('.controls, .bar-top, .skip');
    if (k === ' ' || k === 'k' || k === 'MediaPlayPause') { e.preventDefault(); e.stopPropagation(); if (k === ' ' && onControl) { e.target.click(); return; } actions.toggle(); return; }
    if (k === 'MediaFastForward') { actions.fwd(); return; }
    if (k === 'MediaRewind') { actions.rew(); return; }
    if (k === 'f') return actions.full();
    if (k === 'm') return actions.mute();
    if (k === 'n') return actions.next();
    if ((k === 'ArrowLeft' || k === 'ArrowRight') && (!onControl || e.target === scrub)) {
      e.preventDefault(); e.stopPropagation();
      if (pre) { if (k === 'ArrowRight') actions.skip(); return; }
      if (k === 'ArrowLeft') actions.rew(); else actions.fwd();
      return;
    }
    if (k === 'Enter' && !onControl && e.target !== scrub) { e.preventDefault(); e.stopPropagation(); if (pre) actions.skip(); else actions.toggle(); }
  };
  addEventListener('keydown', p.onKey, true);
  p.tick = setInterval(() => {
    if (p.closed) return;
    p.beat = (p.beat || 0) + 1;
    if (p.beat % 15 === 0 && activeVideo().paused && document.body.classList.contains('signature')) updateBar(p);
    if (p.beat % 10 === 0 && !activeVideo().paused) report(p);
    if (p.beat % 2 === 0) remoteReport(p);
    if (typeof p.sleep === 'number' && Date.now() >= p.sleep) { p.sleep = keep.sleep = null; activeVideo().pause(); showControls(p, 8000); toast('Sleep timer: paused. Press play to keep watching.', 6000); }
    if (p.beat % 30 === 0) for (const s of p.slots) if (s.sid) fetch(`/api/play/ping/${s.sid}`, { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  }, 1000);

  try {
    const { queue, ident: plan } = await api('POST', '/api/play', { itemId, caps: caps(), start: opts.start, cinema: opts.cinema || undefined, prerolls: opts.party ? false : undefined });
    if (p.closed) return;
    p.queue = queue;
    if (opts.cinema) await marquee(p, queue[queue.length - 1]);
    if (p.closed) return;
    if (fight.on('vs') && !opts.party && !state.preview) { p.root.classList.remove('waiting'); await fight.versus(p.root, queue[queue.length - 1]); if (p.closed) return; }
    if (opts.party) partyJoin(p, opts.party);
    const main = queue[queue.length - 1];
    // The server decides whether an ident is due (per library, and how often); 'builtin' means draw the HallFlix animation.
    const wantIdent = opts.cinema ? !queue.some((q) => q.kind === 'ident') : (plan ? plan === 'builtin' : themeNow()?.ident?.enabled !== false) && !opts.party && opts.start == null && !(main.resumeAt > 60) && !queue.some((q) => q.kind === 'ident') && !state.preview;
    p.wantIdent = wantIdent;
    p.identFirst = themeNow()?.ident?.when !== 'last';
    await startEntry(p, 0);
  } catch (e) { fail(p, e.message); }
}

const th = (p) => (p.thumbs ? p.thumbs.w / 2 : 0);
function localStorageGet(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } }
addEventListener('pagehide', () => { if (P) report(P, false, true); });
