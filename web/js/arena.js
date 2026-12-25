// The character select sign-in screen (Studio → Look and feel → Sign-in page → Style: Character select).
// Laid out like a fighting game's select screen: a title bar, the chosen profile's full-length art on one side, a framed
// close-up with a name plate on the other, a honeycomb of profile tiles, and Back / Confirm along the bottom.
// Every picture comes from the look (login.arena.cast[profileId]), so each profile's art is set in the Studio:
//   full      the full-length character (a transparent PNG or WebP looks best), with fullX / fullY / fullSize,
//             fullOpacity (how solid it is, times the screen's figureOpacity) and flip
//   portrait  the close-up in the gold frame, with portraitX / portraitY (which part shows) and portraitZoom
//   tile      the picture in the grid, with tileX / tileY and tileZoom
//   name      the name on the plate (empty = the profile's name); accent: this profile's own frame colour
// Anything missing falls back: a tile uses the portrait, then the profile picture; the portrait uses the full art, then
// the profile picture; the full art shows a large initial until one is added.
import { $, $$, html, raw, themeNow, logoUrl, toast, avatarStyle, tvSrc } from './core.js';
import { signinLine } from './fight.js';
import * as feel from './feel.js';
import * as looks from './arenalooks.js';

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v != null ? Math.max(lo, Math.min(hi, n)) : d; };
const bottomRosters = new Set(['line', 'fan', 'spotlight', 'split', 'diamonds', 'versus', 'honeycomb', 'comic', 'arc']);
const rotating = el => ['arc', 'spotlight'].includes(el.dataset.roster);

// The center slot always belongs to the active profile. Reflow the others around it
// without reordering the buttons, so keyboard focus follows the same profile.
function positionTile(tile, roster, offset, count) {
  const index = Number(tile.dataset.i);
  if (roster === 'split') {
    const half = Math.ceil(count / 2);
    const side = index >= half;
    const columns = Math.ceil(half / 2);
    const n = index % half;
    tile.style.gridColumn = String(1 + (side ? columns + 1 : 0) + n % columns);
    tile.style.gridRow = String(1 + Math.floor(n / columns));
  } else if (roster === 'versus') {
    tile.classList.toggle('ar-rival', index >= Math.ceil(count / 2));
  } else if (roster === 'fan') {
    tile.style.setProperty('--tilt', String(Math.max(-3, Math.min(3, offset))));
    tile.style.setProperty('--depth', String(Math.min(3, Math.abs(offset))));
  } else if (roster === 'spotlight' || roster === 'arc') {
    const slot = (offset + count) % count;
    const distance = slot > count / 2 ? slot - count : slot;
    const center = Math.floor((count - 1) / 2) + 1;
    tile.style.gridColumn = String(center + distance);
    if (roster === 'spotlight') {
      tile.style.setProperty('--turn', Math.max(-42, Math.min(42, -distance * 12)) + 'deg');
      tile.style.setProperty('--scale', String(Math.max(.72, 1 - .065 * Math.abs(distance))));
    } else {
      const angle = count <= 2 ? 0 : (slot - count / 2) * Math.PI / (count - 2);
      tile.style.setProperty('--rise', String(Math.max(0, Math.cos(angle))));
      tile.style.setProperty('--turn', angle * 14 + 'deg');
    }
  }
}

const LAST = 'hf_arena_last';
let live = null; // the screen on show now: listeners from an earlier one (the Studio preview redraws) step aside
let arranging = false; // the Studio's "Arrange on the preview" is on: pieces can be dragged and resized

/** This look's character select settings, with the defaults filled in. */
export function arenaLook(t = themeNow()) {
  const A = t?.login?.arena || {};
  return { title: 'CHOOSE YOUR PROFILE', back: 'BACK', confirm: 'CONFIRM', pinTitle: 'ENTER YOUR PIN', figureSize: 100, figureSide: 'left', tileWidth: 150, layout: 'versus', columns: 4, badge: 'P1',
    grey: true, header: true, bar: true, nameplate: true, closeup: true, closeupSize: 100, fullArt: true, stats: true, timer: 0, teams: false, teamA: 'Free agents', costumes: false, randomTile: false, lockedSlot: false,
    homeStage: false, platform: true, platformSize: 100, pinPad: 'keyboard', outro: 'none', ...A, cast: A.cast && typeof A.cast === 'object' ? A.cast : {} };
}
export const arenaOn = (t = themeNow()) => t?.login?.style === 'arena';

/** One profile's art, with every fallback worked out. */
function artOf(p, A) {
  const c0 = A.cast[p.id] || A.cast[String(p.id)] || {};
  // TVs show the smaller copies of the pictures (made by the server), so a Fire TV Stick isn't moving 4000-pixel PNGs.
  const c = { ...c0, full: tvSrc(c0.full), portrait: tvSrc(c0.portrait), tile: tvSrc(c0.tile) };
  const full = c.full || '';
  const portrait = c.portrait || full || p.avatar || '';
  // A portrait cut from the full art leans toward the face (the top of the picture) unless told otherwise.
  const fromFull = !c.portrait && !!full;
  const a = {
    name: (c.name || p.name || '').trim(),
    accent: HEX.test(c.accent || '') ? c.accent : '',
    full, flip: !!c.flip,
    fullX: num(c.fullX, 0, -60, 60), fullY: num(c.fullY, 0, -60, 60), fullSize: num(c.fullSize, 100, 30, 200), fullOpacity: num(c.fullOpacity, 100, 5, 100),
    portrait, portraitX: num(c.portraitX, 50, 0, 100), portraitY: num(c.portraitY, fromFull ? 8 : 30, 0, 100), portraitZoom: num(c.portraitZoom, fromFull ? 240 : 100, 100, 400),
    tile: c.tile || c.portrait || p.avatar || full || '',
    tileX: num(c.tileX, 50, 0, 100), tileY: num(c.tileY, c.tile ? 40 : !c.portrait && !p.avatar && full ? 6 : 35, 0, 100),
    tileZoom: num(c.tileZoom, c.tile || c.portrait || p.avatar ? 100 : 260, 100, 400),
  };
  // The eye strip: the close-up much closer in (its own position and zoom, or the close-up's).
  a.eyesX = num(c.eyesX, a.portraitX, 0, 100); a.eyesY = num(c.eyesY, a.portraitY, 0, 100); a.eyesZoom = num(c.eyesZoom, Math.min(600, a.portraitZoom * 1.8), 100, 600);
  return a;
}

/** A picture filling its frame, showing the chosen part at the chosen zoom. */
const fillPic = (src, x, y, zoom, cls = '') => (src
  ? html`<img class="${cls}" src="${src}" alt="" draggable="false" style="object-position:${x}% ${y}%;transform-origin:${x}% ${y}%;transform:scale(${zoom / 100})">`
  : '');

// The crosshair star in the chosen tile and the middle of the bottom bar (replaced by the look's emblem picture).
const STAR = raw(`<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.2">
  <circle cx="50" cy="50" r="19"/><circle cx="50" cy="50" r="11" stroke-dasharray="4 3"/></g>
  <path fill="currentColor" d="M50 0 L54 44 L100 50 L54 56 L50 100 L46 56 L0 50 L46 44Z" opacity=".95"/>
  <path fill="currentColor" d="M50 26 L52 48 L74 50 L52 52 L50 74 L48 52 L26 50 L48 48Z" opacity=".5" transform="rotate(45 50 50)"/></svg>`);
const emblem = (A) => (A.emblem ? html`<img src="${tvSrc(A.emblem)}" alt="" draggable="false">` : STAR);

// ---------- Switching profiles with a glitch (login.arena.switchFx) ----------
// The new picture arrives with red and cyan copies split apart over it, two copies of it torn into thin slices and shoved
// sideways, and streaky scanlines on the close-up; it snaps clean after about half a second. Studio's "Glitch strength"
// scales how far things are pulled apart (--gl). TVs get a lighter version (see app.css).
// A quick run along the tiles restarts it.
const GLITCH_MS = 500;
function glitchFilters() {
  if (document.getElementById('arGlR')) return;
  const box = document.createElement('div');
  box.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <filter id="arGlR" color-interpolation-filters="sRGB"><feColorMatrix values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"/></filter>
    <filter id="arGlC" color-interpolation-filters="sRGB"><feColorMatrix values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0"/></filter></svg>`;
  document.body.append(box.firstElementChild);
}
function glitch(el, boxes, strength = 1) {
  el.style.setProperty('--gl', String(strength));
  // TVs: just the torn slices, the twitch and the scanlines. The colour copies (and hiding the picture behind them)
  // are left out there: drawing three copies of a big picture at once is what made a Fire TV Stick stutter.
  const tv = document.body.classList.contains('tv');
  if (!tv) glitchFilters();
  boxes.forEach((box) => {
    const now = box.querySelector(':scope > img, :scope > b');
    if (now) {
      if (!tv) now.classList.add('ar-gl-base');
      for (const k of tv ? ['s1', 's2'] : ['r', 'c', 's1', 's2']) { const c = now.cloneNode(true); c.classList.add('ar-gl', k); c.setAttribute('aria-hidden', 'true'); box.append(c); }
    }
    if (box.classList.contains('ar-portrait-in')) { const l = document.createElement('i'); l.className = 'ar-gl-lines'; box.append(l); }
  });
  const jolt = [boxes[0], $('.ar-portrait', el), $('.ar-name span', el)].filter(Boolean);
  for (const n of jolt) { n.classList.remove('glitch'); void n.offsetWidth; n.classList.add('glitch'); }
  clearTimeout(el._glitch);
  el._glitch = setTimeout(() => {
    for (const n of jolt) n.classList.remove('glitch');
    for (const n of $$('.ar-gl, .ar-gl-lines', el)) n.remove();
    for (const n of $$('.ar-gl-base', el)) n.classList.remove('ar-gl-base');
  }, GLITCH_MS);
}

/**
 * Draw the screen into #app. `signIn({ profileId, name, password })` signs in (and throws with a message when it can't);
 * `others` lists the other ways to sign in: [{ label, run(box, back) }].
 */
export function mountArena({ profiles, preview, signIn, others }) {
  const app = $('#app');
  const me = {}; live = me;
  const gone = () => live !== me || !$('.login.arena');
  let A = arenaLook();
  let cur = 0, mode = 'pick', pinFor = null, timer = null, spinning = false;
  const layoutOf = () => (looks.LAYOUTS.has(A.layout) ? A.layout : 'versus');
  try { const last = +localStorage.getItem(LAST); const i = profiles.findIndex((p) => p.id === last); if (i >= 0) cur = i; } catch { /* private mode */ }

  let plateObserver;
  const shell = () => {
    plateObserver?.disconnect();
    timer?.stop(); timer = null;
    const layout = layoutOf(), inkRoster = layout === 'versus' && bottomRosters.has(themeNow()?.ink?.roster);
    // Teams: tiles grouped under each team's banner (the team is set with each character's art), in grid and row layouts.
    const teams = looks.teamsOn(A, layout, inkRoster);
    const order = profiles.map((p, i) => i);
    const teamOf = (i) => (A.cast[profiles[i].id] || A.cast[String(profiles[i].id)] || {}).team || A.teamA || 'Free agents';
    if (teams) { const names = [...new Set(order.map(teamOf))]; order.sort((x, y) => names.indexOf(teamOf(x)) - names.indexOf(teamOf(y)) || x - y); }
    const setPiece = looks.SETS.has(layout);
    app.innerHTML = String(html`<div class="login arena ${teams ? 'ar-teams' : ''} ${A.closeup === false ? 'ar-noclose' : ''} ${A.fullArt === false ? 'ar-nofull' : ''} ${setPiece ? 'ar-setlook' : ''}" data-side="${A.figureSide === 'right' ? 'right' : 'left'}" data-layout="${layout}" ${looks.cardLooks(A)}>
      ${(themeNow()?.login?.logoPlace === 'corner') ? html`<img class="ar-logo" src="${tvSrc(themeNow()?.login?.logo) || logoUrl()}" alt="">` : ''}
      <header class="ar-head" ${A.header === false ? raw('hidden') : ''}>${A.headerImage ? html`<img class="ar-skin" src="${tvSrc(A.headerImage)}" alt="">` : html`<i class="ar-plate"></i>`}
        <i class="ar-chev l"></i>${A.titleImage ? html`<img class="ar-title-img" src="${tvSrc(A.titleImage)}" alt="">` : ''}<h1 ${A.titleImage ? raw('hidden') : ''}></h1><i class="ar-chev r"></i></header>
      <div class="ar-figure" aria-hidden="true"></div>
      <section class="ar-card" aria-live="polite"><div class="ar-portrait"><div class="ar-portrait-in"></div><span class="hf-edge" aria-hidden="true"></span>${A.portraitFrame ? html`<img class="ar-pframe" src="${tvSrc(A.portraitFrame)}" alt="">` : ''}</div>
        <div class="ar-name" ${A.nameplate === false ? raw('hidden') : ''}><span></span></div><p class="fz-signin" hidden></p>${looks.cardExtras(A, layout)}</section>
      ${looks.shellExtras(A, layout)}
      <div class="ar-grid" role="listbox" aria-label="Profiles">${order.map((i, n) => {
        const p = profiles[i], a = artOf(p, A);
        const flag = teams && (n === 0 || teamOf(order[n - 1]) !== teamOf(i)) ? html`<span class="ar-team" aria-hidden="true">${teamOf(i)}</span>` : '';
        return html`${flag}<button class="ar-tile" role="option" data-i="${i}" aria-label="${a.name}" style="${a.accent ? `--ar-own:${a.accent}` : ''}">
          <span class="ar-tile-in">${looks.CLOSEUP_TILES.has(layout) && a.portrait ? fillPic(a.portrait, a.portraitX, a.portraitY, a.portraitZoom) /* Slanted slices: the strips are the close-ups */
            : a.tile ? fillPic(a.tile, a.tileX, a.tileY, a.tileZoom) : html`<b class="ar-initial" style="${avatarStyle(p)}">${(a.name[0] || '?').toUpperCase()}</b>`}</span>
          ${looks.tileFigure(p, a, layout, i, profiles.length)}<span class="hf-edge" aria-hidden="true"></span><span class="ar-reticle">${emblem(A)}</span>${A.badge ? html`<span class="ar-badge">${A.badge}</span>` : ''}</button>`;
      })}${teams && (A.randomTile || A.lockedSlot) ? html`<span class="ar-team" aria-hidden="true"></span>` : ''}${looks.extraTiles(A)}</div>
      <form class="ar-pin" hidden autocomplete="on"><h2></h2><p class="ar-hi"></p>
        <label class="ar-field" data-namefield hidden><span>Name</span><input name="name" autocomplete="username"></label>
        <label class="ar-field"><span>Password or PIN</span><input name="password" type="password" autocomplete="current-password"></label>
        ${A.pinPad === 'arcade' ? looks.padHtml() : ''}<div class="err" role="alert"></div><button type="submit" hidden></button></form>
      <div class="ar-more" hidden><div class="box"></div></div>
      ${A.bar === false ? html`<button class="ar-link" data-more>Other ways to sign in</button>` : ''}
      <footer class="ar-bar" ${A.bar === false ? raw('hidden') : ''}>${A.barImage ? html`<img class="ar-skin" src="${tvSrc(A.barImage)}" alt="">` : html`<i class="ar-plate"></i>`}
        <button class="ar-btn back" data-back><i>«</i><span></span></button><span class="ar-emblem">${emblem(A)}</span>
        <button class="ar-btn go" data-go><span></span><i>»</i></button></footer>
    </div>`);
    paintChrome();
    const plate = $('.ar-name', app);
    if (window.ResizeObserver) {
      plateObserver = new ResizeObserver(() => fitName(plate));
      plateObserver.observe(plate);
    }
    document.fonts?.ready.then(() => fitName(plate));
    looks.mountSet($('.login.arena')); // a set piece takes the full-length art (and the close-up, where it has a place for it)
    if (layout === 'hive') looks.placeHive($('.login.arena'));
    if (layout === 'hivecard') looks.placeWideHive($('.login.arena'));
    if (layout === 'bracket') looks.placeBracket($('.login.arena'));
    if (layout === 'bounty') looks.placeBounty($('.login.arena'), profiles.length);
    select(cur, { quiet: true, first: true });
    // The select timer: at zero the profile last used on this device is picked (the password step comes next).
    if (A.timer > 0) {
      timer = looks.selectTimer($('.login.arena'), Math.round(num(A.timer, 0, 0, 99)), {
        alive: () => !gone(),
        zero: () => { if (mode !== 'pick' || spinning) return; let i = cur; try { const k = profiles.findIndex((p) => p.id === +localStorage.getItem(LAST)); if (k >= 0) i = k; } catch { /* private mode */ } select(i, { quiet: true }); confirm(); },
      });
    }
    // Load and decode every profile's art up front, so moving between profiles never waits on a big picture mid-switch.
    setTimeout(() => {
      if (gone()) return;
      me.pics = [...new Set(profiles.flatMap((p) => { const x = artOf(p, A); return [x.full, x.portrait]; }).filter(Boolean))]
        .map((u) => { const im = new Image(); im.decoding = 'async'; im.src = u; im.decode?.().catch(() => {}); return im; });
    }, 400);
    wire();
    if (preview && arranging) looks.arrange($('.login.arena'), true, sendPlace); // still arranging after a redraw
  };

  // Colours, sizes and words from the look: cheap to redo while the Studio's preview changes them.
  const paintChrome = () => {
    const el = $('.login.arena'); if (!el) return;
    const s = el.style, t = themeNow() || {};
    s.setProperty('--ar-frame', HEX.test(A.frame || '') ? A.frame : '#ff2bd6');
    s.setProperty('--ar-edge', HEX.test(A.edge || '') ? A.edge : '#22d3ee');
    s.setProperty('--ar-gold', HEX.test(A.gold || '') ? A.gold : '#f0a531');
    s.setProperty('--ar-plate', HEX.test(A.plate || '') ? A.plate : '#120c1c');
    s.setProperty('--ar-font', A.font ? `'${A.font === 'System' ? 'system-ui' : A.font}', var(--font-display)` : el.dataset.layout === 'pixel' ? "'Press Start 2P', monospace" : 'var(--font-display)');
    s.setProperty('--ar-tile-w', `${num(A.tileWidth, 150, 90, 240)}px`);
    s.setProperty('--ar-tile-w0', `${num(A.tileWidth, 150, 90, 240)}px`); // the Zoom-in reveal's bigger tiles start from this
    // The newer layouts' sizes (Studio → Arcade → Sign-in → Layout).
    s.setProperty('--ar-ring', String(num(A.ringSize, 100, 50, 150) / 100)); s.setProperty('--ar-spread', String(num(A.ringSpread, 100, 40, 160) / 100));
    s.setProperty('--ar-cpu', String(num(A.cpuPoster, 100, 50, 150) / 100));
    s.setProperty('--ar-card', String(num(A.cardSize, 100, 50, 160) / 100)); // the fighter file or license
    looks.applyPlace(el, A); // pieces arranged by dragging in the Studio's preview
    s.setProperty('--ar-cover', String(num(A.coverSize, 100, 50, 120) / 100)); s.setProperty('--ar-cover-art', String(num(A.coverArt, 100, 50, 200) / 100));
    s.setProperty('--ar-fig', String(num(A.figureSize, 100, 40, 160) / 100));
    s.setProperty('--ar-plat', String(num(A.platformSize, 100, 50, 160) / 100));
    el.classList.toggle('ar-plat', A.platform !== false && looks.PLATFORMS.has(el.dataset.layout)); // the disc under the character's feet
    s.setProperty('--ar-figop', String(num(A.figureOpacity, 100, 5, 100) / 100)); // how solid the full-length art is
    s.setProperty('--ar-cols', String(Math.round(num(A.columns, 4, 2, 8))));
    // Roster: like a fighting game's roster, a short row goes at the top, against the outer edge.
    const cols = Math.round(num(A.columns, 4, 2, 8)), extra = profiles.length % cols, first = $('.ar-tile', el);
    s.setProperty('--ar-rows', String(Math.max(1, Math.ceil(profiles.length / cols))));
    s.setProperty('--ar-n', String(Math.max(1, profiles.length)));
    s.setProperty('--ar-cu', String(num(A.closeupSize, 100, 40, 160) / 100)); // the close-up's size (Studio) // the lineup sizes its fighters to fit them all
    if (first) first.style.gridColumnStart = A.layout === 'roster' && extra && A.figureSide !== 'right' && !el.classList.contains('ar-teams') ? String(cols - extra + 1) : '';
    const roster = t.ink?.roster;
    if (el.dataset.layout === 'versus' && bottomRosters.has(roster)) {
      el.dataset.roster = roster;
      const grid = $('.ar-grid', el);
      const count = profiles.length;
      const half = Math.ceil(count / 4);
      if (roster === 'split') {
        grid.style.setProperty('--half', String(Math.max(1, half)));
        grid.style.setProperty('--middle', String(half + 1));
      } else if (rotating(el)) {
        grid.style.setProperty('--slots', String(Math.max(1, count)));
        grid.style.setProperty('--fit', (88 / Math.max(1, count)) + 'vw');
      }
    }
    el.classList.toggle('ar-grey', A.grey !== false);
    el.classList.toggle('ar-still', t.login?.tileMotion === false);
    $('.ar-head h1', el).textContent = A.title || '';
    $('.ar-head', el).hidden = A.header === false;
    $('.ar-bar', el).hidden = A.bar === false;
    $('.ar-name', el).hidden = A.nameplate === false;
    labels();
  };
  const labels = () => {
    const el = $('.login.arena'); if (!el) return;
    $('[data-back] span', el).textContent = A.back || 'BACK';
    $('[data-go] span', el).textContent = A.confirm || 'CONFIRM';
  };

  function fitName(plate) {
    if (!plate.clientWidth) return;
    const text = plate.firstElementChild;
    text.style.fontSize = '';
    text.style.whiteSpace = 'nowrap';
    const size = parseFloat(getComputedStyle(text).fontSize);
    const available = plate.clientWidth * 0.81;
    const width = text.scrollWidth;
    text.style.whiteSpace = '';
    if (width > available) {
      text.style.fontSize = Math.max(Math.min(14, size), Math.floor(size * available / width)) + 'px';
    }
  }

  /** Show profile i: its full art, its close-up and its name, and mark its tile. */
  const select = (i, { quiet = false, first = false } = {}) => {
    if (!profiles.length) return;
    i = (i + profiles.length) % profiles.length;
    const changed = i !== cur || first;
    cur = i;
    const p = profiles[i], a = artOf(p, A), el = $('.login.arena');
    if (!el) return;
    el.style.setProperty('--ar-own', a.accent || 'var(--ar-frame)');
    looks.applyCostume(el, p.id, A);
    if (!changed) return;
    if (el.dataset.layout === 'carousel') looks.placeRing(el, i, profiles.length);
    looks.placeChosen(el, i, profiles.length);
    looks.fillInfo(el, p, A, el.dataset.layout);
    if (el.dataset.roster === 'split') $('.ar-grid', el).dataset.count = (i + 1) + ' / ' + profiles.length;
    for (const t of $$('.ar-tile[data-i]', el)) {
      const offset = +t.dataset.i - i;
      t.classList.toggle('on', offset === 0);
      t.setAttribute('aria-selected', String(offset === 0));
      positionTile(t, el.dataset.roster, offset, profiles.length);
    }

    const fig = $('.ar-figure', el), pin = $('.ar-portrait-in', el);
    fig.style.setProperty('--fo', String(a.fullOpacity / 100)); // this character's own see-through-ness, on top of the screen's
    fig.innerHTML = String(a.full
      ? html`<img src="${a.full}" alt="" draggable="false" style="--fx:${a.fullX}%;--fy:${a.fullY}%;--fs:${a.fullSize / 100};--flip:${a.flip ? -1 : 1}">`
      : html`<b class="ar-ghost">${(a.name[0] || '?').toUpperCase()}</b>${preview ? html`<small class="ar-hint">Add ${a.name}’s full-length art in the Studio</small>` : ''}`);
    if (looks.PLATFORMS.has(el.dataset.layout)) looks.standOn(fig, a);
    pin.innerHTML = String(a.portrait ? fillPic(a.portrait, a.portraitX, a.portraitY, a.portraitZoom) : html`<b class="ar-initial" style="${avatarStyle(p)}">${(a.name[0] || '?').toUpperCase()}</b>`);
    const eyes = $('.ar-eyes-in', el); // Eye strip
    if (eyes) eyes.innerHTML = String(a.portrait ? fillPic(a.portrait, a.eyesX, a.eyesY, a.eyesZoom) : '');
    // Copies of the close-up and full art (the comic's corner box, the magazine's face, the license).
    looks.fillCopies(el, { close: String(a.portrait ? fillPic(a.portrait, a.portraitX, a.portraitY, a.portraitZoom) : html`<b class="ar-initial" style="${avatarStyle(p)}">${(a.name[0] || '?').toUpperCase()}</b>`),
      full: a.full ? String(html`<img src="${a.full}" alt="" draggable="false" style="${a.flip ? 'transform:scaleX(-1)' : ''}">`) : '' });
    looks.fillSet(el, p, a.name, i);
    $('.ar-name span', el).textContent = a.name;
    const line = signinLine(p), stat = $('.fz-signin', el); // Arcade mode: main genre and win streak
    if (stat) { stat.textContent = line; stat.hidden = !line; }
    // Fit long names on the plate.
    $('.ar-name', el).style.setProperty('--ar-len', String(Math.max(8, a.name.length)));
    fitName($('.ar-name', el));
    $('.ar-tile.on', el).scrollIntoView({ block: 'nearest', inline: rotating(el) ? 'center' : 'nearest', behavior: 'instant' });
    if (el.dataset.layout === 'reveal') looks.revealFx(el); // zoom out of the tile to the full art, with a flash
    else if (!first) {
      const fx = A.switchFx || 'glitch';
      if (fx === 'glitch' && !matchMedia('(prefers-reduced-motion: reduce)').matches) glitch(el, [fig, pin], Math.max(0.1, Math.min(1.5, (Number(A.glitchStrength) || 100) / 100)));
      else if (fx === 'slide') { for (const n of [fig, $('.ar-card', el)]) { n.classList.remove('swap'); void n.offsetWidth; n.classList.add('swap'); } }
    }
    if (!quiet) feel.sound('move');
  };

  const confirm = () => {
    if (!profiles.length || spinning) return;
    feel.sound('select');
    try { localStorage.setItem(LAST, String(profiles[cur].id)); } catch { /* private mode */ }
    const el = $('.login.arena');
    // 16-bit: fly to the profile's home stage first.
    if (el?.dataset.layout === 'pixel' && mode === 'pick') { mode = 'flying'; const p = profiles[cur]; looks.flight(el, p, artOf(p, A).name, () => { if (!gone()) showPin(p); }); return; }
    showPin(profiles[cur]);
  };
  /** The password step, drawn in place of the grid: the chosen character stays on screen. */
  const showPin = (p) => {
    const el = $('.login.arena'); if (!el) return;
    mode = 'pin'; pinFor = p;
    el.classList.add('ar-pinning'); $('.ar-more', el).hidden = true;
    const form = $('.ar-pin', el);
    form.hidden = false; $('.ar-grid', el).hidden = true;
    $('h2', form).textContent = p ? A.pinTitle || 'ENTER YOUR PIN' : 'SIGN IN';
    $('.ar-hi', form).textContent = p ? `Hi, ${artOf(p, A).name}` : 'Type your name and password';
    $('[data-namefield]', form).hidden = !!p;
    $('.err', form).textContent = '';
    form.password.value = '';
    looks.paintChips(form);
    labels();
    if (!preview) (p ? form.password : form.name).focus();
  };
  const backToGrid = () => {
    const el = $('.login.arena'); if (!el) return;
    mode = 'pick'; pinFor = null;
    timer?.reset();
    el.classList.remove('ar-pinning');
    $('.ar-pin', el).hidden = true; $('.ar-more', el).hidden = true; $('.ar-grid', el).hidden = false;
    labels();
    $(`.ar-tile[data-i="${cur}"]`, el)?.focus({ preventScroll: true });
  };
  /** Back on the grid: the other ways to sign in (name and password, a phone, another server). */
  const showMore = () => {
    const el = $('.login.arena'); if (!el) return;
    mode = 'more';
    const more = $('.ar-more', el), box = $('.box', more);
    const draw = () => {
      box.innerHTML = String(html`<h2>Other ways to sign in</h2><div class="ar-opts">
        <button class="ar-opt" data-o="manual">Sign in with name and password</button>
        ${others.map((o, i) => html`<button class="ar-opt" data-o="${i}">${o.label}</button>`)}
        <button class="ar-opt quiet" data-o="close">Back to the profiles</button></div>`);
      for (const b of $$('[data-o]', box)) {
        b.onclick = () => {
          const o = b.dataset.o;
          if (o === 'close') return backToGrid();
          if (o === 'manual') return showPin(null);
          others[+o].run(box, draw);
        };
      }
      $('[data-o]', box)?.focus();
    };
    more.hidden = false; $('.ar-grid', el).hidden = true; $('.ar-pin', el).hidden = true;
    draw();
  };

  const submit = async () => {
    const form = $('.login.arena .ar-pin');
    if (preview) { toast('This is a preview: signing in is switched off here'); return; }
    // The moment after signing in (a VS loading screen or a victory pose) plays before HallFlix opens.
    const who = pinFor ? artOf(pinFor, A) : null;
    const after = A.outro && A.outro !== 'none' && who ? () => looks.outro(A.outro, who) : null;
    try { await signIn({ profileId: pinFor?.id, name: pinFor ? undefined : form.name.value, password: form.password.value, outro: after }); }
    catch (err) { $('.err', form).textContent = err.message; form.password.select(); }
  };

  const wire = () => {
    const el = $('.login.arena');
    const grid = $('.ar-grid', el);
    // Moving a rotating strip under a stationary pointer would trigger further selections.
    // Select on the first click there, then confirm with the active tile or Confirm.
    grid.addEventListener('keydown', e => {
      if (!(el.dataset.roster || looks.WALKS.has(el.dataset.layout)) || !e.target.matches('.ar-tile[data-i]') || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const next = (+e.target.dataset.i + (e.key === 'ArrowLeft' ? -1 : 1) + profiles.length) % profiles.length;
      grid.querySelector('[data-i="' + next + '"]').focus({ preventScroll: true });
    });
    let wasOn = false;
    grid.addEventListener('pointerdown', (e) => { const t = e.target.closest('.ar-tile[data-i]'); wasOn = !!t && +t.dataset.i === cur; });
    // A mouse previews a profile by pointing at it, like a fighting game's cursor; a click picks it.
    // (The carousel turns under the pointer, so there a click brings a profile to the front first.)
    const pointTurns = () => rotating(el) || ['carousel', 'tag'].includes(el.dataset.layout);
    grid.addEventListener('pointerover', (e) => { if (spinning || pointTurns() || e.pointerType !== 'mouse') return; const t = e.target.closest('.ar-tile[data-i]'); if (t) select(+t.dataset.i); });
    grid.addEventListener('focusin', (e) => { if (spinning) return; const t = e.target.closest('.ar-tile[data-i]'); if (t) select(+t.dataset.i); });
    grid.addEventListener('click', (e) => {
      // The random-select and locked tiles.
      const x = e.target.closest('.ar-extra')?.dataset.x;
      if (x === 'random') { if (!spinning) { spinning = true; looks.spin(profiles.length, cur, (i) => select(i), (i) => { spinning = false; select(i, { quiet: true }); looks.call(el, 'Random select!'); $(`.ar-tile[data-i="${i}"]`, el)?.focus({ preventScroll: true }); }); } return; }
      if (x === 'locked') { looks.lockedSlot(el); return; }
      const t = e.target.closest('.ar-tile[data-i]'); if (!t || spinning) return;
      const i = +t.dataset.i;
      // Cards: pressing the chosen card turns it over to its stats; pressing it again plays it. (Phones have no backs.)
      if (el.dataset.layout === 'cards' && i === cur && !t.classList.contains('flipped') && matchMedia('(min-width: 761px) and (min-aspect-ratio: 4/5)').matches) { t.classList.add('flipped'); feel.sound('move'); return; }
      if (pointTurns() && e.detail && !wasOn) { select(i); return; }
      if (rotating(el) && e.detail && !wasOn) { select(i); return; }
      // Keyboard and remote (detail 0) and mouse pick straight away; a tap picks a profile already showing, else shows it.
      if (e.detail === 0 || e.pointerType === 'mouse' || wasOn || matchMedia('(hover: hover) and (pointer: fine)').matches) { select(i, { quiet: true }); confirm(); }
      else select(i);
    });
    grid.addEventListener('dblclick', (e) => { if (e.target.closest('.ar-tile[data-i]')) confirm(); });
    // Costumes: ◀ ▶ under the name (or [ and ] on a keyboard).
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-costume]'); if (!b) return; looks.stepCostume(profiles[cur].id, +b.dataset.costume); looks.applyCostume(el, profiles[cur].id, A); feel.sound('move'); });
    looks.wirePad($('.ar-pin', el));
    $('[data-go]', el).onclick = () => (mode === 'pin' ? submit() : mode === 'more' ? backToGrid() : confirm());
    $('[data-back]', el).onclick = () => { feel.sound('back'); if (mode === 'pick') showMore(); else backToGrid(); };
    $('.ar-pin', el).onsubmit = (e) => { e.preventDefault(); submit(); };
    // With the bottom bar hidden, a small link keeps the other ways to sign in in reach.
    const link = $('[data-more]', el); if (link) link.onclick = () => (mode === 'pick' ? showMore() : backToGrid());
    if (!preview) $(`.ar-tile[data-i="${cur}"]`, el)?.focus({ preventScroll: true });
  };

  // Escape / the remote's Back from the password step returns to the grid.
  const onKey = (e) => {
    if (gone()) { removeEventListener('keydown', onKey, true); return; }
    if ((e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') && mode !== 'pick' && mode !== 'flying') { e.preventDefault(); e.stopImmediatePropagation(); feel.sound('back'); backToGrid(); }
    if ((e.key === '[' || e.key === ']') && mode === 'pick' && A.costumes && !e.target.matches?.('input')) { const el = $('.login.arena'); looks.stepCostume(profiles[cur].id, e.key === '[' ? -1 : 1); looks.applyCostume(el, profiles[cur].id, A); feel.sound('move'); }
  };
  addEventListener('keydown', onKey, true);
  // In the Studio's preview: show the profile whose art is being edited.
  const onShow = (e) => {
    if (gone()) { removeEventListener('hf-arena-show', onShow); return; }
    const i = profiles.findIndex((p) => p.id === e.detail);
    if (i < 0) return;
    if (mode !== 'pick') backToGrid();
    select(i, { quiet: true });
  };
  if (preview) addEventListener('hf-arena-show', onShow);
  // Arrange on the preview: a dragged piece's new place goes to the Studio, which saves it with the look.
  const sendPlace = (piece, box) => parent?.postMessage({ type: 'hallflix-arena-place', layout: $('.login.arena')?.dataset.layout, piece, box }, location.origin);
  const onArrange = (e) => {
    if (gone()) { removeEventListener('hf-arrange', onArrange); return; }
    arranging = !!e.detail;
    looks.arrange($('.login.arena'), arranging, sendPlace);
  };
  if (preview) addEventListener('hf-arrange', onArrange);

  shell();
  return {
    /** The look changed (the Studio's live preview): redraw with the new art and colours, keeping the chosen profile. */
    refresh() {
      A = arenaLook();
      const keep = mode, p = pinFor;
      shell();
      if (keep === 'pin') showPin(p); else if (keep === 'more') showMore();
    },
    get profile() { return profiles[cur]; },
  };
}

