// Stage Select: the Home library tiles as a fighting-game stage menu, and the quick switcher (Stages in the nav bar).
// Both use the actual Home library tiles. The look (Studio → HallFlix Modes → Arcade, ink.stageLook) changes the layout:
// list, world map, full-screen stage, thumbnail grid, diagonal slices, ring carousel, hexagon mosaic, comic panels or
// 16-bit pixel. Every look keeps the same parts, so choosing, previewing, remote control and Enter work the same:
// buttons [data-stage] inside .hf-options (.st-options in the new looks), the tiles (.tile-slab) in .hf-frame, and the Enter link .hf-enter.
import { $, $$, html, raw, icons, on, state, themeNow } from './core.js';
import { sound, tileVideo } from './feel.js';

const symbols = { movies: 'film', shows: 'tv', music: 'music', books: 'book', audiobooks: 'book', comics: 'comic' };
const number = n => String(n).padStart(2, '0');
export const STAGE_LOOKS = ['list', 'map', 'arena', 'grid', 'slices', 'ring', 'hex', 'comic', 'pixel'];
const lookNow = () => { const l = themeNow()?.ink?.stageLook; return STAGE_LOOKS.includes(l) ? l : 'list'; };
const cssUrl = (u) => `url("${String(u).replace(/["\\]/g, '')}")`;
// Where the pins sit on the world map, in percent of the map (up to ten libraries; more share the last spots).
// Where a library's logo (or name) sits on its comic panel (Studio → Look and feel → the library's tab → Comic panel):
// fx, fy are 0–100 across and down, size a percentage. The logo leans toward its side so it never runs off the panel.
function comicSpot(c) {
  const n = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
  return `--cx:${(n(c?.fx, 100, 0, 100) / 100).toFixed(3)};--cy:${(n(c?.fy, 100, 0, 100) / 100).toFixed(3)};--ck:${(n(c?.size, 100, 30, 250) / 100).toFixed(2)}`;
}
const PINS = [[16, 40], [36, 22], [46, 64], [63, 30], [82, 58], [24, 74], [70, 80], [88, 24], [54, 44], [10, 16]];

/** The menu's HTML. `meta[i]`: { bg, logo, accent, count, fresh } for library i, from the same pictures as its tile. */
export function stageMenu(list, tiles, meta = []) {
  const look = lookNow();
  const m = (i) => meta[i] || {};
  const style = (i, extra = '') => [m(i).bg ? `--st-bg:${cssUrl(m(i).bg)}` : '', m(i).accent ? `--st-c:${m(i).accent}` : '', `--i:${i}`, extra].filter(Boolean).join(';');
  const button = (l, i, inner, extra = '') => html`<button data-stage="${i}" data-id-lib="${l.id}" data-name="${l.name}" data-meta="${[m(i).count, m(i).fresh ? `${m(i).fresh} new` : ''].filter(Boolean).join(' · ')}"
      data-logo="${m(i).logo || ''}" aria-pressed="false" aria-label="${l.name}" style="${style(i, extra)}">${inner}</button>`;
  const art = (i, withLogo = true) => html`<i class="st-art" aria-hidden="true">${withLogo && m(i).logo ? html`<img src="${m(i).logo}" alt="" loading="lazy">` : ''}</i>`;
  const sel = html`<div class="st-sel"><small>Stage <b class="hf-sel-n">01</b> / ${number(list.length)}</small><img class="hf-sel-logo" alt="" hidden><strong class="hf-sel-name"></strong><span class="hf-sel-meta"></span></div>`;
  const enter = (label = '') => html`<a class="hf-enter" ${label ? html`data-label="${label}"` : ''}><span></span><b aria-hidden="true">»</b></a>`;
  const frame = html`<div class="hf-frame">${tiles}</div>`;
  // The list look's container is .hf-options (styled in arcade.css); the other looks use .st-options with their own styles.
  const group = (cls, inner, attrs = '') => html`<div class="${cls ? `st-options ${cls}` : 'hf-options'}" role="group" aria-label="Choose a library" ${attrs}>${inner}</div>`;
  let board;
  if (look === 'map') {
    const pts = list.map((_, i) => PINS[Math.min(i, PINS.length - 1)]);
    board = html`<div class="st-map"><div class="st-land" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
      <svg class="st-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map((p) => p.join(',')).join(' ')}"></polyline></svg>
      ${group('st-pins', list.map((l, i) => button(l, i, html`<i class="st-dot">${number(i + 1)}</i><span>${l.name}</span>`, `left:${pts[i][0]}%;top:${pts[i][1]}%`)))}</div>
      <div class="st-plate">${frame}${sel}${enter()}</div>`;
  } else if (look === 'arena') {
    board = html`<div class="st-arena">${frame}<div class="st-shade" aria-hidden="true"></div><div class="st-arena-txt">${sel}${enter()}</div>
      ${group('st-thumbs', list.map((l, i) => button(l, i, html`${art(i, false)}<span>${l.name}</span>`)))}</div>`;
  } else if (look === 'grid') {
    board = html`<div class="st-grid">${frame}<div class="st-shade" aria-hidden="true"></div>
      ${group('st-cards', list.map((l, i) => button(l, i, html`${art(i)}<span>${l.name}</span>`)))}
      <div class="st-banner">${sel}${enter()}</div></div>`;
  } else if (look === 'slices') {
    board = html`<div class="st-slices">${frame}${group('st-slice-row', list.map((l, i) => button(l, i, html`<span class="st-in">${art(i, false)}
        <span class="st-big"><small>Stage ${number(i + 1)}</small><b>${l.name}</b><em>${[m(i).count, m(i).fresh ? `${m(i).fresh} new` : ''].filter(Boolean).join(' · ')}</em></span>
        <span class="st-v">${number(i + 1)} · ${l.name}</span></span>`)))}${enter()}</div>`;
  } else if (look === 'ring') {
    board = html`<div class="st-ring">${frame}${group('st-ring-row', list.map((l, i) => button(l, i, html`${art(i)}<span>${l.name}</span>`)))}</div>
      <div class="st-ring-foot"><button class="st-step" data-st-step="-1" aria-label="Previous stage" tabindex="-1">‹</button>${sel}<button class="st-step" data-st-step="1" aria-label="Next stage" tabindex="-1">›</button></div>
      <div class="st-ring-go">${enter()}</div>`;
  } else if (look === 'hex') {
    const cols = Math.ceil(list.length / 2);
    board = html`<div class="st-hex-board">${group('st-hexes', list.map((l, i) => {
      const c = Math.floor(i / 2), r = i % 2;
      return button(l, i, html`${art(i, false)}<span>${l.name}</span>`, `--hx:${c};--hy:${r + (c % 2 ? 0.5 : 0)}`);
    }), raw(`style="--cols:${cols}"`))}
      <div class="st-hex-side">${frame}${sel}${enter('Confirm')}</div></div>`;
  } else if (look === 'comic') {
    // Panels on a six-column page: a wide first panel and a narrow second, then three to a row; a short last row stretches.
    const spans = list.map((_, i) => (i === 0 ? 4 : i === 1 ? 2 : 2));
    const rest = (list.length - 2) % 3;
    if (list.length > 2 && rest) for (let k = list.length - rest; k < list.length; k++) spans[k] = 6 / rest;
    if (list.length === 1) spans[0] = 6;
    board = html`<div class="st-comic">${frame}${group('st-panels', list.map((l, i) => button(l, i, html`${art(i, false)}<i class="st-dots" aria-hidden="true"></i>
        <small class="st-cap">Stage ${number(i + 1)}</small>${m(i).logo ? html`<img class="st-logo" src="${m(i).logo}" alt="" loading="lazy" style="${comicSpot(m(i).comic)}">` : html`<b style="${comicSpot(m(i).comic)}">${l.name}</b>`}<span class="st-pow" aria-hidden="true">Pow!</span>`, `grid-column:span ${spans[i]}`)))}
      <div class="st-caption"><span>Meanwhile, in <b class="hf-sel-name"></b>…</span><span class="hf-sel-meta"></span>${enter('Enter!')}</div></div>`;
  } else if (look === 'pixel') {
    board = html`<div class="st-pixel">${frame}${group('st-boxes', list.map((l, i) => button(l, i, html`<i class="st-cur" aria-hidden="true">▼</i>
        <span class="st-box"><canvas class="st-px" width="48" height="30" data-src="${m(i).bg || ''}" aria-hidden="true"></canvas></span><span class="st-label">${l.name}</span>`)))}
      <div class="st-dialog"><div><strong class="hf-sel-name"></strong><span class="hf-sel-meta"></span></div>${enter('Press start')}</div></div>`;
  } else {
    board = html`<div class="hf-board">
      ${group('', list.map((l, i) => button(l, i, html`<small>${number(i + 1)}</small><i>${icons[symbols[l.kind]] || icons.film}</i>
          <strong>${l.name}</strong><span aria-hidden="true">»</span>`)))}
      <div class="hf-preview">
        <div class="hf-meter" aria-hidden="true"><b></b><i></i><span>${number(list.length)}</span></div>
        ${frame}${enter()}
      </div>
    </div>`;
  }
  return html`<section class="hf-stage libs-wrap" data-look="${look}" aria-label="Stage Select">
    <header><h2>Stage Select</h2><span class="hf-user"><b>P1</b> ${state.profile?.name}</span></header>${board}</section>`;
}

/** Draw a library's picture as chunky pixels (the 16-bit look). */
function pixelate(cv) {
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const c = getComputedStyle(cv).getPropertyValue('--st-c').trim() || '#ff2bd6';
  const bands = () => { ctx.fillStyle = '#140a2e'; ctx.fillRect(0, 0, 48, 30); ctx.fillStyle = c; ctx.fillRect(0, 0, 48, 12); ctx.fillRect(0, 16, 48, 5); };
  if (!cv.dataset.src) return bands();
  const im = new Image();
  im.onload = () => {
    const s = Math.max(48 / im.width, 30 / im.height), w = im.width * s, h = im.height * s;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(im, (48 - w) / 2, (30 - h) / 2, w, h);
  };
  im.onerror = bands;
  im.src = cv.dataset.src;
}

const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function wireStage(root) {
  if (!root) return;
  const look = root.dataset.look || 'list';
  const choices = $$('[data-stage]', root);
  const tiles = $$('.tile-slab', root);
  const confirm = $('.hf-enter', root);
  const panel = $('.hf-options, .st-options', root);
  const frame = $('.hf-frame', root);
  if (!choices.length || !confirm || !panel) return;
  const n = choices.length;
  let active = -1;
  // The tile video only plays where the look shows the tile.
  const showsTile = () => !!frame && getComputedStyle(frame).display !== 'none';
  for (const cv of $$('canvas.st-px', root)) pixelate(cv);
  function place() {
    if (look !== 'ring') return;
    choices.forEach((b, i) => {
      let d = ((i - active) % n + n) % n;
      if (d > n / 2) d -= n;
      const far = Math.abs(d) > 2;
      b.style.setProperty('--d', String(d));
      b.style.setProperty('--a', String(Math.abs(d)));
      b.style.zIndex = String(10 - Math.abs(d));
      b.classList.toggle('st-far', far);
      b.tabIndex = far ? -1 : 0;
    });
  }
  function select(index, preview = true) {
    index = (index + n) % n;
    const changed = active !== index;
    if (changed) {
      if (active >= 0) tileVideo($('.lib-tile', tiles[active]), false);
      active = index;
      choices.forEach((button, i) => {
        button.setAttribute('aria-pressed', String(i === index));
        if (tiles[i]) tiles[i].hidden = i !== index;
      });
      const b = choices[index], name = b.dataset.name || '';
      const link = $('.lib-tile', tiles[index]);
      if (link) confirm.href = link.getAttribute('href');
      $('span', confirm).textContent = confirm.dataset.label || 'Enter ' + name;
      confirm.setAttribute('aria-label', 'Enter ' + name);
      for (const el of $$('.hf-sel-name', root)) el.textContent = name;
      for (const el of $$('.hf-sel-meta', root)) el.textContent = b.dataset.meta || '';
      for (const el of $$('.hf-sel-n', root)) el.textContent = number(index + 1);
      for (const el of $$('.hf-sel-logo', root)) { el.hidden = !b.dataset.logo; if (b.dataset.logo) el.src = b.dataset.logo; }
      root.classList.toggle('st-has-logo', !!b.dataset.logo);
      const meter = $('.hf-meter b', root);
      if (meter) meter.textContent = number(index + 1);
      root.style.setProperty('--fill', ((index + 1) / n * 100) + '%');
      root.style.setProperty('--sel', String(index));
      root.style.setProperty('--stage-light', b.style.getPropertyValue('--st-c') || 'var(--fz2)');
      if (b.style.getPropertyValue('--st-bg')) root.style.setProperty('--sel-bg', b.style.getPropertyValue('--st-bg'));
      else root.style.removeProperty('--sel-bg');
      place();
      if (preview && document.activeElement !== choices[index]) sound('move');
    }
    if (preview && showsTile()) tileVideo($('.lib-tile', tiles[index]), true);
  }
  const initial = choices.findIndex(b => location.hash === '#/library/' + b.dataset.idLib);
  select(Math.max(0, initial), false);
  panel.addEventListener('focusin', e => {
    const b = e.target.closest('[data-stage]');
    if (b) select(+b.dataset.stage);
  });
  panel.addEventListener('pointerover', e => {
    const b = e.target.closest('[data-stage]');
    if (b && e.pointerType === 'mouse' && !b.contains(e.relatedTarget) && look !== 'ring') select(+b.dataset.stage);
  });
  panel.addEventListener('click', e => {
    const b = e.target.closest('[data-stage]');
    if (!b) return;
    const was = active === +b.dataset.stage;
    select(+b.dataset.stage);
    // A key press goes straight in; in the new looks a click on the stage already chosen goes in too.
    if (e.detail === 0 || (look !== 'list' && was)) confirm.click();
  });
  root.addEventListener('click', e => {
    const s = e.target.closest('[data-st-step]');
    if (s) { select(active + +s.dataset.stStep); choices[active].focus({ preventScroll: true }); }
  });
  root.addEventListener('keydown', e => {
    if (!DIRS[e.key] && !['Home', 'End'].includes(e.key)) return;
    const b = e.target.closest('[data-stage]'), onGo = e.target === confirm;
    if (!b && !onGo) return;
    const inDialog = !!root.closest('dialog');
    if (look === 'list') {
      if (b && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
        const i = +b.dataset.stage;
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : i + (e.key === 'ArrowDown' ? 1 : -1);
        if (!choices[next] && !inDialog) return;
        e.preventDefault();
        choices[(next + n) % n].focus();
      } else if (b && e.key === 'ArrowRight') { e.preventDefault(); confirm.focus(); }
      else if (!b && e.key === 'ArrowLeft') { e.preventDefault(); choices[active].focus(); }
      return;
    }
    if (look === 'ring') { // the ring turns: left and right move round it, down goes to Enter
      if (b && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); select(active + (e.key === 'ArrowRight' ? 1 : -1)); choices[active].focus({ preventScroll: true }); return; }
      if (b && e.key === 'ArrowDown') { e.preventDefault(); confirm.focus(); return; }
      if (onGo && e.key === 'ArrowUp') { e.preventDefault(); choices[active].focus({ preventScroll: true }); return; }
      if (inDialog) e.preventDefault();
      return;
    }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); choices[e.key === 'Home' ? 0 : n - 1].focus(); return; }
    // Every other look: go to the nearest stage (or Enter) on screen in the direction pressed.
    const [dx, dy] = DIRS[e.key], r0 = e.target.getBoundingClientRect();
    const cross = look === 'hex' || look === 'map' ? 0.8 : 2; // staggered layouts: the diagonal neighbour is the next one
    const cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    let best = null, score = Infinity;
    for (const el of [...choices, confirm]) {
      if (el === e.target) continue;
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const x = r.left + r.width / 2 - cx, y = r.top + r.height / 2 - cy, along = x * dx + y * dy;
      if (along <= 4) continue;
      const s = along + Math.abs(dx ? y : x) * cross;
      if (s < score) { score = s; best = el; }
    }
    if (best) { e.preventDefault(); best.focus({ preventScroll: look === 'ring' }); }
    else if (inDialog) e.preventDefault();
  });
  function stop() { tileVideo($('.lib-tile', tiles[active]), false); }
  panel.addEventListener('pointerleave', stop);
  panel.addEventListener('focusout', stop);
  // Focus and activation sounds follow the global navigation sound pack.
}

export function openStages(menu) {
  if ($('.hf-switcher')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'hf-switcher';
  dialog.setAttribute('aria-label', 'Stage Select');
  dialog.innerHTML = String(html`<button class="hf-close" aria-label="Close Stage Select">×</button>${menu}`);
  document.body.append(dialog);
  function close() {
    dialog.close();
    dialog.remove();
    removeEventListener('hashchange', close);
  }
  dialog.addEventListener('click', e => {
    if (e.target === dialog || e.target.closest('a,.hf-close')) close();
  });
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' || e.key === 'GoBack') { e.preventDefault(); close(); }
    if (e.key.startsWith('Arrow')) {
      if (!e.defaultPrevented && e.key === 'ArrowUp') $('.hf-close', dialog).focus();
      if (!e.defaultPrevented && e.key === 'ArrowDown') $('[aria-pressed="true"]', dialog).focus();
      e.preventDefault();
      e.stopPropagation();
    }
  });
  dialog.addEventListener('cancel', close);
  addEventListener('hashchange', close);
  dialog.showModal();
  wireStage($('.hf-stage', dialog)); // after it opens, so the look can measure what it shows
  $('[aria-pressed="true"]', dialog).focus();
}

on('look', () => $('.hf-switcher .hf-close')?.click());
