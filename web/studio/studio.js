// HallFlix Studio: the admin panel. Every page here talks to /api/studio/* and needs an admin profile.
import { $, $$, api, html, raw, toast } from '/js/core.js';
import * as tools from './tools.js';
import { tvApp } from './tvapp.js';
import { devicesPage, healthPage } from './system.js';
import { galleryPage } from './gallery.js';
import { picturesPage } from './pictures.js';
import { approvalsPage } from './approvals.js';
import { anilistPage } from './anilist.js';
import { NAV, PAGE_IDS, organize } from './organize.js';
import { EVENTS, PACK_NAMES, playSound } from '/js/sounds.js';
import { announce, CALL_NAMES } from '/js/fight.js';
import { attachEntrance, entranceFor } from '/js/entrance.js';
import { careForVideos, onWindow, playVideo, sweep } from './pagecare.js';

const root = $('#studio');
const clone = (o) => JSON.parse(JSON.stringify(o ?? {}));
const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function set(o, p, v) {
  const ks = p.split('.'); let a = o;
  for (const k of ks.slice(0, -1)) a = (a[k] && typeof a[k] === 'object' ? a[k] : (a[k] = {}));
  a[ks.at(-1)] = v;
}
function merge(base, patch) {
  if (patch === undefined || patch === null) return base;
  if (typeof base !== 'object' || base === null || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = merge(base[k], v);
  return out;
}
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const fail = (e) => toast(e.message || 'Something went wrong');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Holidays that move each year (the server's look.DATE_RULES): Easter, US Thanksgiving, Mother's Day…, plus an offset in days.
const RULES = [['easter', 'Easter Sunday'], ['11/4thu', 'Thanksgiving (US)'], ['10/2mon', 'Thanksgiving (Canada)'], ['05/2sun', 'Mother’s Day (US)'],
  ['06/3sun', 'Father’s Day (US)'], ['05/lastmon', 'Memorial Day'], ['09/1mon', 'Labor Day'], ['01/3mon', 'Martin Luther King Jr. Day'], ['11/4thu+1', 'Black Friday']];
const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
function dayOf(token, year = new Date().getFullYear()) {
  const t = String(token || '').toLowerCase();
  if (/^\d\d-\d\d$/.test(t)) return t;
  const m = /^(easter|(\d\d)\/(last|[1-5])(sun|mon|tue|wed|thu|fri|sat))([+-]\d{1,3})?$/.exec(t);
  if (!m) return null;
  let d;
  if (m[1] === 'easter') {
    const y = year, a = y % 19, b = Math.floor(y / 100), c = y % 100, dd = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - dd - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451);
    d = new Date(y, Math.floor((h + l - 7 * mm + 114) / 31) - 1, ((h + l - 7 * mm + 114) % 31) + 1);
  } else {
    const month = +m[2] - 1, wd = WD.indexOf(m[4]);
    if (m[3] === 'last') { d = new Date(year, month + 1, 0); while (d.getDay() !== wd) d.setDate(d.getDate() - 1); }
    else { d = new Date(year, month, 1); while (d.getDay() !== wd) d.setDate(d.getDate() + 1); d.setDate(d.getDate() + 7 * (+m[3] - 1)); }
  }
  if (m[5]) d.setDate(d.getDate() + +m[5]);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const splitRule = (v) => { const m = /^(easter|\d\d\/(?:last|[1-5])[a-z]{3})([+-]\d+)?$/.exec(String(v || '').toLowerCase()); if (!m) return null; const known = RULES.find(([r]) => r === v || r === m[1]); return known && known[0] === String(v).toLowerCase() ? { base: known[0], off: 0 } : { base: m[1], off: +(m[2] || 0) }; };
const fixedNice = (md) => (/^\d\d-\d\d$/.test(md || '') ? `${MONTHS[+md.slice(0, 2) - 1]} ${+md.slice(3)}` : '');
const niceDate = (md) => {
  if (/^\d\d-\d\d$/.test(md || '')) return fixedNice(md);
  const r = splitRule(md); if (!r) return '';
  const name = RULES.find(([x]) => x === r.base)?.[1] || r.base;
  return `${r.off ? `${Math.abs(r.off)} day${Math.abs(r.off) === 1 ? '' : 's'} ${r.off < 0 ? 'before' : 'after'} ` : ''}${name} (${fixedNice(dayOf(md))} this year)`;
};
const mins = (s) => (s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s || 0)} sec`);

let timer = null; // the current page's refresh timer, cleared on every page change

// ---------- small building blocks ----------
const text = (o, p, label, ph = '') => html`<label class="f"><span>${label}</span><input type="text" data-path="${p}" value="${get(o, p) ?? ''}" placeholder="${ph}"></label>`;
const color = (o, p, label) => html`<label class="f"><span>${label}</span><span class="color">
  <input type="color" data-path="${p}" value="${/^#[0-9a-f]{6}$/i.test(get(o, p) || '') ? get(o, p) : '#000000'}"><input type="text" data-path="${p}" data-hex value="${get(o, p) ?? ''}" maxlength="7" placeholder="empty"><button class="btn sm" type="button" data-clear-color="${p}" title="Empty this colour so the theme’s own is used">Clear</button></span></label>`;
const range = (o, p, label, min, max, step, def = min) => html`<label class="f"><span>${label}</span><span class="rangewrap">
  <input type="range" data-path="${p}" min="${min}" max="${max}" step="${step}" value="${get(o, p) ?? def}"><output>${get(o, p) ?? def}</output></span></label>`;
// Custom CSS, the way Jellyfin themes work: a box, the variables a theme already sets, and a few starting snippets.
const CSS_SNIPPETS = [
  ['Glowing row titles', '.row h2 { color: var(--accent); text-shadow: 0 0 18px rgba(var(--accent-rgb), 0.55); letter-spacing: 0.04em; }'],
  ['Rounder posters', '.card { border-radius: 18px; overflow: hidden; }'],
  ['Frosted top bar', '.nav { background: rgba(var(--bg-rgb), 0.45) !important; backdrop-filter: blur(16px) saturate(1.4); }'],
  ['Accent underline on titles', '.row h2::after { content: ""; flex: 0 0 48px; height: 3px; border-radius: 3px; background: linear-gradient(90deg, var(--accent), var(--accent2)); align-self: center; }'],
  ['Seasonal border glow', 'body::after { content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 1; box-shadow: inset 0 0 120px rgba(var(--accent-rgb), 0.22); }'],
];
const cssCard = (o, p, note) => html`<div class="card"><h2>Custom CSS</h2><p class="muted small">${note} A theme already sets these variables, so a few lines go a long way:
  <code>--bg --surface --text --muted --accent --accent2</code> (and <code>--accent-rgb</code>, <code>--bg-rgb</code>… for see-through colours), <code>--radius --glow --font-display --font-body --hero-h</code>.</p>
  <textarea class="code" rows="8" spellcheck="false" data-path="${p}" placeholder="/* For example */
.row h2 { color: var(--accent); }">${get(o, p) || ''}</textarea>
  <div class="tools" style="margin-top:8px"><span class="muted small">Add an example:</span>${CSS_SNIPPETS.map(([n], i) => html`<button class="btn sm" data-snippet="${i}" data-for="${p}">${n}</button>`)}</div></div>`;
// Clicking an example adds it to the box (and fires input so the preview updates).
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-snippet]');
  if (!b) return;
  const ta = b.closest('.card').querySelector(`textarea[data-path="${b.dataset.for}"]`);
  ta.value = `${ta.value.trim() ? `${ta.value.trimEnd()}\n\n` : ''}/* ${CSS_SNIPPETS[+b.dataset.snippet][0]} */\n${CSS_SNIPPETS[+b.dataset.snippet][1]}\n`;
  ta.dispatchEvent(new Event('input', { bubbles: true }));
});
const select = (o, p, label, options, blank) => html`<label class="f"><span>${label}</span><select data-path="${p}">
  ${blank ? html`<option value="">${blank}</option>` : ''}${options.map((x) => html`<option value="${x}" ${get(o, p) === x ? 'selected' : ''}>${x[0].toUpperCase() + x.slice(1)}</option>`)}</select></label>`;
const choose = (o, p, label, options, blank) => html`<label class="f"><span>${label}</span><select data-path="${p}">${blank ? html`<option value="">${blank}</option>` : ''}
  ${options.map(([v, n]) => html`<option value="${v}" ${String(get(o, p) ?? '') === String(v) ? 'selected' : ''}>${n}</option>`)}</select></label>`;
const BG_SHADES = [['even', 'Even'], ['fade', 'Fade down'], ['spot', 'Spotlight'], ['tint', 'Accent tint']];
const BG_PLACES = [['center', 'Middle'], ['top', 'Top'], ['bottom', 'Bottom']];
const COVER_PLACES = [['br', 'Bottom right'], ['mr', 'Middle right'], ['tr', 'Top right'], ['bc', 'Bottom centre'], ['tc', 'Top centre'], ['tl', 'Top left']];
/** The covers on a library's Home tile: for the whole app, or one library (where empty means "same as the whole app"). */
const coversCard = (o, base, lib) => html`<div class="card"><h2>Covers on the Home tile</h2>
  <p class="muted small">${lib ? `How the covers sit on the ${lib} tile on Home. “Same as whole app” follows the Whole app tab.` : 'The stack of covers on each library’s tile on Home. A library can change any of this on its own tab.'}</p>
  ${choose(o, 'tileCovers.show', 'Covers', [['yes', 'Show'], ['no', 'Hide']], lib && 'Same as whole app')}
  ${choose(o, 'tileCovers.place', 'Position', COVER_PLACES, lib && 'Same as whole app')}
  ${range(o, 'tileCovers.size', 'Size (% of tile height)', 20, 100, 2, base.size)}
  ${choose(o, 'tileCovers.count', 'How many', [['1', 'One'], ['2', 'Two'], ['3', 'Three']], lib && 'Same as whole app')}
  ${choose(o, 'tileCovers.style', 'Style', [['angled', 'Angled'], ['flat', 'Flat, side by side'], ['fan', 'Fanned out']], lib && 'Same as whole app')}
  ${range(o, 'tileCovers.x', 'Move left or right', -40, 40, 1, base.x)}
  ${range(o, 'tileCovers.y', 'Move up or down', -40, 40, 1, base.y)}
  <p class="muted small">The two last sliders move the covers from the chosen position, as a share of the tile: negative is left or up.</p>
  ${lib && o.tileCovers ? html`<button class="btn sm" data-covers-reset>Use the whole-app settings for ${lib}</button>` : ''}</div>`;
/** Where a library's tile logo sits, as 0–100% across and down, from any of its settings (a dragged spot, or a place and nudges). */
const TL_PLACES = { tl: [0, 0], tc: [50, 0], tr: [100, 0], ml: [0, 50], mc: [50, 50], mr: [100, 50], bl: [0, 100], bc: [50, 100], br: [100, 100] };
function tileSpot(c) {
  if (c.place === 'free' && Number.isFinite(+c.fx) && Number.isFinite(+c.fy)) return [+c.fx, +c.fy];
  const [x, y] = TL_PLACES[c.place] || TL_PLACES.bl;
  return [Math.max(0, Math.min(100, x + (+c.x || 0))), Math.max(0, Math.min(100, y + (+c.y || 0)))];
}
const tlStyle = ([x, y], k) => `--ax:${(x / 100).toFixed(3)};--ay:${(y / 100).toFixed(3)};--k:${k};--j:${x < 34 ? 'start' : x > 66 ? 'end' : 'center'}`;
/** One library's tile in miniature: drag its logo (or name) anywhere, and size it, for that library alone. */
function tileEditor(l, own, base, bright = 100) {
  base = { ...base, brightness: bright };
  const c = { place: 'bl', size: 100, count: 'yes', ...base, ...(own.tileLogo || {}) };
  const vid = (u) => /\.(mp4|webm|m4v|mov)(\?|$)/i.test(u || '');
  const pic = own.tileBackground && !vid(own.tileBackground) ? own.tileBackground
    : own.tileUse !== 'artwork' && own.background && !vid(own.background) ? own.background : l.art;
  const k = Math.max(30, Math.min(300, +c.size || 100)) / 100;
  return html`<div class="tl-edit" data-tl-lib="${l.id}">
    <div class="tl-tile" style="${pic ? `--bg:url('${encodeURI(pic)}');` : ''}--bgpos:${({ top: 'center top', bottom: 'center bottom', left: 'left center', right: 'right center' })[own.tilePos] || 'center 30%'};--b:${(+own.tileBrightness || +base.brightness || 100) / 100}" title="Drag the logo to where it should sit on the ${l.name} tile">
      <span class="tl-logo" tabindex="0" role="button" aria-label="${l.name} logo: drag, or use the arrow keys, to move it" style="${tlStyle(tileSpot(c), k)}">${own.logo ? html`<img src="${own.logo}" alt="" draggable="false">` : html`<b>${l.name}</b>`}${c.count !== 'no' ? html`<small>Title count</small>` : ''}</span></div>
    <div class="tl-ctl"><b>${l.name}</b>
      <label class="tl-size">Size <input type="range" min="30" max="300" step="5" value="${Math.round(k * 100)}" data-tl-size><output>${Math.round(k * 100)}%</output></label>
      <label class="tl-size">Brightness <input type="range" min="0" max="160" step="5" value="${+own.tileBrightness || 0}" data-tl-bright><output>${+own.tileBrightness ? `${+own.tileBrightness}%` : 'Auto'}</output></label>
      <label class="check sm"><input type="checkbox" data-tl-count ${c.count !== 'no' ? 'checked' : ''}> Count</label>
      ${own.tileLogo ? html`<button class="btn sm" data-tl-reset title="Follow the Whole app settings again">Reset</button>` : ''}</div></div>`;
}
/** The library's comic book panel (Stage Select's comic look) in miniature: drag the logo (or name) where it goes, and size it. */
function comicCard(l, own, theme) {
  const c = { fx: 100, fy: 100, size: 100, ...(own.comicLogo || {}) };
  const vid = (u) => /\.(mp4|webm|m4v|mov)(\?|$)/i.test(u || '');
  const pic = own.tileBackground && !vid(own.tileBackground) ? own.tileBackground : own.tileUse !== 'artwork' && own.background && !vid(own.background) ? own.background : l.art;
  const on = theme.ink?.stageLook === 'comic';
  return html`<div class="card"><h2>${l.name} comic panel</h2>
    <p class="muted small">Where ${l.name}’s ${own.logo ? 'logo' : 'name'} sits on its panel in the comic book Stage Select. Drag it, or use the arrow keys (hold Shift for bigger steps).${on ? '' : ' Pick Comic book panels as the Stage Select look (HallFlix Modes › Arcade) to see it on Home.'}</p>
    <div class="cm-edit" data-cm-lib="${l.id}">
      <div class="cm-panel" style="${pic ? `--bg:url('${encodeURI(pic)}')` : ''}" title="Drag the ${own.logo ? 'logo' : 'name'} to where it should sit on the ${l.name} panel">
        <span class="cm-cap">Stage</span>
        <span class="cm-logo" tabindex="0" role="button" aria-label="${l.name} ${own.logo ? 'logo' : 'name'}: drag, or use the arrow keys, to move it" style="${cmStyle(c)}">${own.logo ? html`<img src="${own.logo}" alt="" draggable="false">` : html`<b>${l.name}</b>`}</span></div>
      <div class="tl-ctl"><label class="tl-size">Size <input type="range" min="30" max="250" step="5" value="${+c.size || 100}" data-cm-size><output>${+c.size || 100}%</output></label>
        <span class="tools">${[['tl', 'Top left'], ['tr', 'Top right'], ['mc', 'Middle'], ['bl', 'Bottom left'], ['br', 'Bottom right']].map(([k, n]) => html`<button class="btn sm" data-cm-place="${k}">${n}</button>`)}</span>
        ${own.comicLogo ? html`<button class="btn sm" data-cm-reset title="Back to the bottom right">Reset</button>` : ''}</div></div>
    ${own.logo ? '' : html`<p class="muted small">Add a logo for ${l.name} above (Logo shown instead of the library name) and it takes the name’s place on the panel.</p>`}</div>`;
}
const cmStyle = (c) => `--cx:${(Math.max(0, Math.min(100, +c.fx)) / 100).toFixed(3)};--cy:${(Math.max(0, Math.min(100, +c.fy)) / 100).toFixed(3)};--ck:${Math.max(30, Math.min(250, +c.size || 100)) / 100}`;
const CM_PLACES = { tl: [0, 0], tr: [100, 0], mc: [50, 50], bl: [0, 100], br: [100, 100] };
/** Home: how big the library tiles are, how bright their pictures, and the film logo on the banner. */
/** Shrink the sizer's imitation screen to fit the card, keeping its real proportions. */
function fitSizer(sizer) {
  const frame = sizer.querySelector('.sz-frame'); if (!frame) return;
  const k = Math.min(1, sizer.clientWidth / frame.offsetWidth || 1);
  frame.style.transform = `scale(${k})`;
  frame.style.setProperty('--sz-k', String(k)); // the corner handle keeps its size on screen
  sizer.style.height = `${Math.ceil(frame.offsetHeight * k)}px`;
}
// ---------- Home page: library tile size and shape, with a tile you resize by dragging its corner ----------
const SHAPES = [['match', 'Match the pictures'], [56, '16:9'], [50, '2:1'], [43, '21:9'], [67, '3:2'], [75, '4:3'], [100, 'Square']];
const shapeName = (h) => {
  const named = [[56.25, '16:9'], [50, '2:1'], [42.86, '21:9'], [43.75, '16:7'], [66.67, '3:2'], [75, '4:3'], [100, '1:1'], [62.5, '16:10']].find(([v]) => Math.abs(v - h) < 0.8);
  return named ? named[1] : `${(100 / h).toFixed(2).replace(/\.?0+$/, '')}:1`;
};
/** The screen the sizer imitates: a phone when editing for phones, a TV for TVs, a computer otherwise. */
const sizerScreen = (dev, theme) => (dev === 'phone' ? { w: 412, pad: 16, gap: 10, name: 'a phone' }
  : dev === 'tv' ? { w: Math.max(960, Math.min(1920, +theme.tv?.width || 1600)), pad: 54, gap: 22, name: 'a TV' } : { w: 1400, pad: 56, gap: 20, name: 'a computer' });
/** Grid and tile sizes for the sizer, worked out the same way the app lays out its tiles (app.css .libs). */
function sizerVars(theme, scr) {
  const H = theme.homeTiles || {}, cols = Math.max(0, Math.min(4, +H.columns || 0));
  const layered = (theme.tiles3d?.style || 'layered') === 'layered';
  const gap = (+H.gap > 0 ? +H.gap : scr.gap) + (layered ? Math.max(0, Math.min(16, theme.tiles3d?.thickness ?? 6)) * 1.7 : 0);
  const width = Math.max(120, Math.min(900, +H.width || 320)), height = Math.max(20, Math.min(100, +H.height || 44));
  const inner = scr.w - scr.pad * 2, row = H.layout === 'row';
  let across, tileW;
  if (row) { // one sideways row: a set number on screen with the next peeking in, or tiles at the set width
    tileW = cols ? (inner - gap * cols) / (cols + 0.35) : Math.min(width, inner * 0.82);
    across = (inner + gap) / (tileW + gap);
  } else {
    across = cols || Math.max(1, Math.floor((inner + gap) / (Math.min(width, inner) + gap)));
    tileW = (inner - gap * (across - 1)) / across;
  }
  return { cols, gap, width, height, across, tileW, inner, row,
    css: `--sz-w:${scr.w}px;--sz-pad:${scr.pad}px;--sz-gap:${gap}px;--sz-cols:${Math.round(across)};--sz-tw:${tileW.toFixed(1)}px;--sz-ar:${(100 / height).toFixed(4)};--sz-shade:${Math.max(0, Math.min(100, H.shade ?? 100)) / 100}` };
}
const tilePic = (l, own = {}) => {
  const vid = (u) => /\.(mp4|webm|m4v|mov)(\?|$)/i.test(u || '');
  return own.tileBackground && !vid(own.tileBackground) ? own.tileBackground : own.tileUse !== 'artwork' && own.background && !vid(own.background) ? own.background : l.art;
};
function sizerReadout(v, scr) {
  const fit = v.row ? `${Math.floor(v.across + 0.05)}${v.across % 1 > 0.15 ? '½' : ''} on screen at once on ${scr.name}, swipe for more` : `${v.across} across on ${scr.name}`;
  return `${shapeName(v.height)} · ${fit} · each tile about ${Math.round(v.tileW)} × ${Math.round(v.tileW * v.height / 100)} px`;
}
const homeCard = (theme, libraries = [], libs = {}, dev = '') => {
  const H = theme.homeTiles || {}, scr = sizerScreen(dev, theme), v = sizerVars(theme, scr);
  const shown = libraries.slice(0, v.row ? 8 : Math.max(Math.round(v.across) * 2, 3)).slice(0, 8);
  return html`<div class="card"><h2>Home page</h2>
  ${choose(theme, 'homeTiles.layout', 'Library tiles', [['grid', 'Grid (as many rows as needed)'], ['row', 'One row you scroll sideways']])}
  ${v.row ? choose(theme, 'homeTiles.columns', 'Tiles on screen at once (the next one peeks in)', [['0', 'Automatic (by the tile width)'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']])
    : choose(theme, 'homeTiles.columns', 'Library tiles in a row', [['0', 'Automatic (as many as fit at the tile width)'], ['1', '1 (full width)'], ['2', '2 side by side'], ['3', '3 side by side'], ['4', '4 side by side']])}
  <div class="f block"><span>Tile size and shape</span>
    <p class="muted small">Drag the corner of the first tile: right or left changes the size${v.cols ? ' (and how many sit in a row)' : ''}, up or down changes the shape. This is how the tiles fit on ${scr.name}${dev ? '' : '; use 📱 Phones above to size them for phones'}.</p>
    <div class="sizer ${H.fit === 'whole' ? 'whole' : ''} ${v.row ? 'row' : ''}" data-sizer><div class="sz-frame" style="${v.css}"><div class="sz-grid">
      ${shown.map((l, i) => { const pic = tilePic(l, libs[l.id]); return html`<div class="sz-tile" style="${pic ? `--pic:url('${encodeURI(pic)}')` : ''}"><i class="sz-fill"></i><i class="sz-art"></i><b>${l.name}</b>${i === 0 ? html`<span class="sz-handle" role="slider" tabindex="0" aria-label="Drag to resize the library tiles" title="Drag to resize"></span>` : ''}</div>`; })}
    </div></div></div>
    <div class="sz-bar"><span class="muted small" data-sz-read>${sizerReadout(v, scr)}</span><label class="check sm"><input type="checkbox" data-sz-lock> Keep the shape while resizing</label></div>
    <div class="sz-shapes" role="group" aria-label="Tile shape">${SHAPES.map(([h, n]) => html`<button type="button" class="btn sm ${h !== 'match' && Math.abs(h - v.height) < 0.8 ? 'on' : ''}" data-sz-shape="${h}">${n}</button>`)}</div>
  </div>
  ${v.cols ? '' : range(theme, 'homeTiles.width', 'Library tile width (pixels; smaller fits more in a row)', 120, 900, 10, 320)}
  ${range(theme, 'homeTiles.height', 'Library tile height (% of its width)', 20, 100, 1, 44)}
  ${choose(theme, 'homeTiles.fit', 'Tile picture', [['fill', 'Fill the tile (the edges may be cut off)'], ['whole', 'Show the whole picture (a blurred copy fills any space)']])}
  ${range(theme, 'homeTiles.shade', 'Shading behind the name (%; less shows more of the picture)', 0, 100, 5, 100)}
  ${range(theme, 'homeTiles.gap', 'Space between tiles (pixels; 0 is automatic, with room for 3D tiles)', 0, 60, 2, 0)}
  ${range(theme, 'homeTiles.brightness', 'Brightness of the tile pictures (%)', 20, 160, 5, 100)}
  <p class="muted small">Each library can have its own brightness: use its slider under “Logo on each tile”, or on its tab.</p>
  ${range(theme, 'bannerLogo', 'Size of the film’s logo on the banner (% of the usual size)', 30, 250, 5, 100)}
  <p class="muted small">The preview shows Home while you adjust.</p></div>`;
};
const tilesEditorCard = (libraries, libs, base, bright = 100, height = 44) => html`<div class="card"><h2>Logo on each tile</h2>
  <p class="muted small">Every library’s Home tile, each with its own logo position and size. Drag a logo anywhere on its tile (or click it and use the arrow keys), then set its size. Each tile keeps its own spot; the preview shows the Home tiles as you go.</p>
  <div class="tl-grid" style="--tl-ar:${(100 / Math.max(20, Math.min(100, +height || 44))).toFixed(4)}">${libraries.map((l) => tileEditor(l, libs[l.id], base, bright))}</div></div>`;

const LOGO_GRID = [['tl', 'Top left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['ml', 'Middle left'], ['mc', 'Centre'], ['mr', 'Middle right'], ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['br', 'Bottom right']];
/** The logo (or name) on a library's Home tile, and the logo on its own page: for the whole app, or one library. */
const logoCard = (o, base, lib) => {
  const place = o.tileLogo?.place || (lib ? '' : 'bl');
  const shown = place || base.place || 'bl';
  return html`<div class="card"><h2>${lib ? `${lib} logo` : 'Library logos'}</h2>
  <p class="muted small">${lib ? `Where the ${lib} logo (or its name, if it has no logo) sits on its Home tile, and how big it is. Untouched settings follow the Whole app tab.` : 'Where each library’s logo (or its name) sits on its Home tile, and how big it is. Each library’s tab can change any of this.'}</p>
  <div class="f"><span>Position on the tile${lib && !place ? ' (same as whole app)' : ''}</span><div class="posgrid" role="group" aria-label="Where the logo sits on the tile">${LOGO_GRID.map(([v, n]) => html`<button type="button" data-tlpos="${v}" class="${shown === v ? 'on' : ''}" aria-label="${n}" title="${n}"><i></i></button>`)}</div></div>
  ${range(o, 'tileLogo.size', 'Size on the tile (% of the usual size)', 30, 300, 5, base.size ?? 100)}
  ${range(o, 'tileLogo.x', 'Move left or right', -45, 45, 1, base.x ?? 0)}
  ${range(o, 'tileLogo.y', 'Move up or down', -45, 45, 1, base.y ?? 0)}
  ${choose(o, 'tileLogo.count', 'Title count under the logo', [['yes', 'Show'], ['no', 'Hide']], lib && 'Same as whole app')}
  <p class="muted small">The sliders move the logo from the chosen position, as a share of the tile: negative is left or up. The preview jumps to the Home tiles while you adjust.</p>
  <h3 class="sub">${lib ? `At the top of the ${lib} page` : 'At the top of each library page'}</h3>
  ${choose(o, 'libPage.place', 'Logo on the page', [['left', 'Left, beside the tabs (usual)'], ['center', 'Centred, above the tabs'], ['right', 'Right'], ['name', 'Show the name instead of the logo'], ['hidden', 'Hidden: no logo or name']], lib && 'Same as whole app')}
  ${range(o, 'libPage.x', 'Move left or right (pixels)', -400, 400, 2, base.pageX ?? 0)}${range(o, 'libPage.y', 'Move up or down (pixels; down overlaps the banner)', -300, 300, 2, base.pageY ?? 0)}
  ${lib ? range(o, 'logoSize', `Logo height at the top of the ${lib} page (pixels, 0 = same as whole app)`, 0, 260, 2, 0)
    : range(o, 'libLogoSize', 'Logo height at the top of each library page (pixels, 0 = automatic)', 0, 260, 2, 0)}
  ${lib && (o.tileLogo || o.logoSize || o.libPage) ? html`<button class="btn sm" data-logo-reset>Use the whole-app settings for ${lib}</button>` : ''}</div>`;
};
const check = (o, p, label) => html`<label class="check"><input type="checkbox" data-path="${p}" ${get(o, p) ? 'checked' : ''}> ${label}</label>`;
const image = (o, p, label) => html`<div class="f block"><span>${label}</span><div class="imgrow">
  <div class="thumb" style="background-image:url('${encodeURI(get(o, p) || '')}')"></div>
  <input type="text" data-path="${p}" value="${get(o, p) ?? ''}" placeholder="Paste a link, upload, or pick from the NAS">
  <button class="btn sm" data-upload="${p}">Upload</button><button class="btn sm" data-pick="${p}">From NAS</button>
  ${get(o, p) ? html`<button class="btn sm danger" data-clear="${p}" title="Remove">✕</button>` : ''}</div></div>`;
// A date each year: a fixed day, or a holiday that moves (Easter, Thanksgiving…) with an offset of so many days.
const dates = (id, label, value) => {
  const r = splitRule(value), fixed = /^\d\d-\d\d$/.test(value || '') || !r ? (value || '01-01') : '01-01';
  return html`<div class="f"><span>${label}</span><span class="dates">
  <select data-md="${id}-k" title="A fixed date, or a holiday that moves each year"><option value="">On a date</option>${RULES.map(([v, n]) => html`<option value="${v}" ${r?.base === v ? 'selected' : ''}>${n}</option>`)}</select>
  <span data-mdfix="${id}" ${r ? 'hidden' : ''}><select data-md="${id}-m">${MONTHS.map((m, i) => html`<option value="${String(i + 1).padStart(2, '0')}" ${+String(fixed).slice(0, 2) === i + 1 ? 'selected' : ''}>${m}</option>`)}</select>
  <input type="number" min="1" max="31" data-md="${id}-d" value="${+String(fixed).slice(3) || 1}"></span>
  <span data-mdrule="${id}" ${r ? '' : 'hidden'}><input type="number" min="-60" max="60" data-md="${id}-o" value="${r?.off || 0}" title="Days before (−) or after (+)" style="width:70px"> days</span>
  <small class="muted" data-mdnote="${id}">${r ? `${fixedNice(dayOf(value))} this year` : ''}</small></span></div>`;
};
const readDate = (el, id) => {
  const k = $(`[data-md="${id}-k"]`, el)?.value;
  if (k) {
    const base = k.replace(/[+-]\d+$/, ''), total = Math.round(+$(`[data-md="${id}-o"]`, el).value || 0) + +(/([+-]\d+)$/.exec(k)?.[1] || 0);
    return total ? `${base}${total > 0 ? '+' : ''}${total}` : base;
  }
  return `${$(`[data-md="${id}-m"]`, el).value}-${String(Math.max(1, Math.min(31, +$(`[data-md="${id}-d"]`, el).value || 1))).padStart(2, '0')}`;
};
// Switching between a fixed date and a moving holiday, and the "this year" note, anywhere a date picker is shown.
document.addEventListener('input', (e) => {
  const m = /^(.+)-(k|o)$/.exec(e.target.dataset?.md || '');
  if (!m) return;
  const wrap = e.target.closest('.dates'), id = m[1], k = $(`[data-md="${id}-k"]`, wrap).value;
  $(`[data-mdfix="${id}"]`, wrap).hidden = !!k; $(`[data-mdrule="${id}"]`, wrap).hidden = !k;
  $(`[data-mdnote="${id}"]`, wrap).textContent = k ? `${fixedNice(dayOf(readDate(wrap, id)))} this year` : '';
});

/** Wire a form to an object: any control with data-path writes straight into `obj`. `changed(true)` asks for a redraw. */
function bind(el, obj, changed) {
  el.addEventListener('input', (e) => {
    const c = e.target.closest('[data-path]');
    if (!c) return;
    const p = c.dataset.path;
    if (c.hasAttribute('data-hex') && c.value !== '' && !/^#[0-9a-f]{6}$/i.test(c.value)) return;
    set(obj, p, c.type === 'checkbox' ? c.checked : c.type === 'range' || c.type === 'number' ? +c.value : c.value);
    for (const other of $$(`[data-path="${p}"]`, el)) if (other !== c && other.type !== 'checkbox') other.value = c.value;
    const out = c.parentElement.querySelector('output'); if (out) out.textContent = c.value;
    changed(false);
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-upload],[data-pick],[data-clear],[data-clear-color]');
    if (!b) return;
    e.preventDefault();
    if (b.dataset.clearColor) {
      const p = b.dataset.clearColor;
      set(obj, p, '');
      for (const other of $$(`[data-path="${p}"]`, el)) other.value = other.type === 'color' ? '#000000' : '';
      changed(true);
      return;
    }
    try {
      if (b.dataset.clear) set(obj, b.dataset.clear, '');
      else if (b.dataset.pick) { const f = await browse({ files: 'images' }); if (!f) return; set(obj, b.dataset.pick, (await api('POST', '/api/studio/pick', { path: f })).url); }
      else { const url = await upload(b.dataset.accept); if (!url) return; set(obj, b.dataset.upload, url); }
      changed(true);
    } catch (err) { fail(err); }
  });
}

function upload(accept) {
  return uploadFiles(accept).then((list) => list[0]?.url || null);
}
/** Ask for files and upload each one. Resolves to [{ url, name }] (empty when nothing was chosen). */
function uploadFiles(accept = 'image/*,video/mp4,video/webm', multiple = false) {
  return new Promise((resolve, reject) => {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept, multiple });
    inp.onchange = async () => {
      const files = [...inp.files];
      if (!files.length) return resolve([]);
      toast(files.length > 1 ? `Uploading ${files.length} files…` : 'Uploading…', 1500);
      try {
        const out = [];
        for (const f of files) {
          const res = await fetch(`/api/studio/upload?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f, credentials: 'same-origin' });
          const d = await res.json();
          if (!res.ok) throw new Error(d.error || 'Upload failed');
          out.push({ url: d.url, name: f.name.replace(/\.[^.]+$/, '') });
        }
        resolve(out);
      } catch (e) { reject(e); }
    };
    inp.click();
  });
}

function dialog(title, body, { ok = 'Save', danger = false, onOk, wide = false } = {}) {
  const m = $('#modal');
  m.innerHTML = String(html`<div class="dialog" role="dialog" aria-modal="true" style="${wide ? 'width:min(720px,100%)' : ''}"><h2>${title}</h2><div class="body">${body}</div>
    <div class="foot"><button class="btn" data-x>Cancel</button>${ok ? html`<button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${ok}</button>` : ''}</div></div>`);
  const close = () => { m.innerHTML = ''; };
  $('[data-x]', m).onclick = close;
  const okBtn = $('[data-ok]', m);
  if (okBtn) okBtn.onclick = async () => { okBtn.disabled = true; try { if ((await onOk?.($('.body', m))) !== false) close(); } catch (e) { fail(e); } okBtn.disabled = false; };
  m.onkeydown = (e) => { if (e.key === 'Escape') close(); };
  $('input,select,button', $('.body', m))?.focus();
  return { el: $('.body', m), close };
}
const confirmBox = (title, message, ok, onOk) => dialog(title, html`<p class="muted">${message}</p>`, { ok, danger: true, onOk });

/** Pick a folder (or a picture) on the NAS. Resolves to the full path, or null. */
function browse({ files } = {}) {
  return new Promise((resolve) => {
    let here = '';
    const d = dialog(files ? 'Pick a picture on the NAS' : 'Pick a folder on the NAS', html`<p class="muted small" data-here></p><div class="browser"></div>`,
      { ok: files ? '' : 'Use this folder', onOk: () => resolve(here) });
    $('[data-x]', $('#modal')).addEventListener('click', () => resolve(null));
    const open = async (p) => {
      let r;
      try { r = await api('GET', `/api/studio/fs?path=${encodeURIComponent(p || '')}${files ? `&files=${files}` : ''}`); }
      catch (e) { $('[data-here]', d.el).textContent = p || ''; $('.browser', d.el).innerHTML = String(html`<button disabled style="white-space:normal;color:var(--bad)">${e.message}</button>`); return; }
      here = r.path;
      $('[data-here]', d.el).textContent = r.path;
      $('.browser', d.el).innerHTML = String(html`${r.parent ? html`<button data-go="${r.parent}">↑ Up one level</button>` : ''}
        ${r.entries.map((x) => html`<button data-${x.dir ? 'go' : 'file'}="${x.path}">${x.dir ? '📁' : '🖼️'} ${x.name}</button>`)}
        ${!r.entries.length ? html`<button disabled class="muted" style="white-space:normal">${r.note || 'Nothing here'}</button>` : ''}`);
    };
    d.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-go],[data-file]');
      if (!b) return;
      if (b.dataset.file) { d.close(); resolve(b.dataset.file); } else open(b.dataset.go);
    });
    open('');
  });
}

// ---------- shell ----------
// The menu is grouped by job (organize.js). A hash can name a tab, "#look/signin", or a filter, "#artwork/missing=poster".
let org = null, cur = { id: '', sub: '', main: null }, opened = 0, lastHash = '', pendingNav = null;
function shell(profile) {
  root.innerHTML = String(html`<nav class="side"><div class="brand"><img src="/assets/logo.png" alt="HallFlix"><b>STUDIO</b></div>
    <div class="search"><input type="search" placeholder="Search settings" aria-label="Search every Studio setting" autocomplete="off" spellcheck="false"><kbd title="Press / to search">/</kbd><div class="sr" hidden></div></div>
    ${NAV.map(([group, items]) => html`<div class="navgroup">${group ? html`<h4>${group}</h4>` : ''}${items.map(([h, name, opt]) => (opt?.kids
    ? html`<div class="navfam"><a class="nav" href="#${h}" data-fam>${name}</a><div class="navkids">${opt.kids.map(navLink)}</div></div>` : navLink([h, name, opt])))}</div>`)}
    <div class="grow"></div>
    <label class="advsw" title="Blur, shade, fine position nudges and custom CSS"><input type="checkbox" data-advsw ${document.body.classList.contains('adv-on') ? 'checked' : ''}><span>Show advanced settings</span></label>
    <a class="nav" href="/">← Back to HallFlix</a><div class="foot">Signed in as ${profile.name}</div></nav><main></main>`);
}
const navLink = ([h, name, opt]) => (opt?.card ? html`<a class="nav" href="#${h}" data-page="${h}" data-jumpcard="${opt.card}">${name}</a>` : html`<a class="nav" href="#${h}" data-nav="${h}">${name}</a>`);
/** Light up the menu entry for this page (or this tab of it, when the menu has one), and open its family. */
function markNav() {
  let h = location.hash.slice(1) || 'overview';
  if (['look/signin', 'modes/arcade/signin'].includes(h)) h = 'signin'; // the same page, whichever way in
  const id = h.split('/')[0], links = $$('.side a[data-nav]'), exact = links.find((a) => a.dataset.nav === h);
  for (const a of links) a.classList.toggle('on', exact ? a === exact : a.dataset.nav === id);
  for (const f of $$('.side .navfam')) f.classList.toggle('open', !!$('a.on', f));
}
/** Change the hash without opening the page again (a tab inside a page). */
function noteTab(hash) { history.replaceState(null, '', hash); lastHash = location.hash; markNav(); }
async function route({ force = false } = {}) {
  const hash = location.hash;
  if (!force && org?.isDirty() && hash !== lastHash) {
    if (!confirm('You have changes that aren’t saved. Leave this page and lose them?')) { history.replaceState(null, '', lastHash || '#overview'); markNav(); return false; }
  }
  org?.clean();
  lastHash = hash;
  clearInterval(timer); timer = null; $('#modal').innerHTML = '';
  const [first, ...rest] = hash.slice(1).split('/');
  const id = pages[first] ? first : 'overview';
  const sub = decodeURIComponent(rest.join('/'));
  markNav();
  const old = $('main', root), main = document.createElement('main'); // a fresh element drops the last page's listeners
  old.replaceWith(main); sweep();
  cur = { id, sub, main }; opened++;
  try { await pages[id](main, sub); } catch (e) { main.innerHTML = String(html`<div class="card"><h2>That page could not load</h2><p class="muted">${e.message}</p></div>`); }
  org?.queue();
  return true;
}
/** Go to a hash and wait for its page to open. False if the admin chose to stay (unsaved changes). */
const navigate = (h) => new Promise((resolve) => {
  if (location.hash === h) { route().then(resolve); return; }
  pendingNav = resolve; location.hash = h;
});
const head = (title, sub, tools = '') => html`<div class="head"><div><h1>${title}</h1><p>${sub}</p></div><div class="tools">${tools}</div></div>`;

const pages = {};
// The tool pages live in tools.js and borrow these helpers.
const kit = { touch: () => org?.touch(), head, dialog, confirmBox, fail, debounce, dates, readDate, niceDate, mins, browse, noteTab };
pages.pictures = (main) => picturesPage(main, kit);
pages.artwork = (main, sub) => tools.artwork(main, kit, sub);
pages.metadata = (main, sub) => tools.metadata(main, kit, sub);
pages.guard = (main) => tools.guard(main, kit);
pages.approvals = (main) => approvalsPage(main, kit);
pages.anilist = (main) => anilistPage(main, kit);
pages.prerolls = (main, sub) => tools.prerolls(main, kit, sub);
pages.devices = (main) => devicesPage(main, { html, api, toast, fail, confirmBox });
pages.health = (main) => healthPage(main, { html, api, fail });
pages.gallery = (main) => galleryPage(main, { html, api, toast, fail, merge, clone });
pages.tvapp = (main) => tvApp(main, { html, raw, api, toast, fail, merge, clone, bind, check, range, choose, text, image, color, $ });

// ---------- dashboard ----------
// What needs a look first (each with a button to where it's fixed), then the libraries, the server, and shortcuts.
const ATTN = { bad: ['bad', 'Fix'], warn: ['warn', 'Check'], info: ['', 'FYI'] };
const SHORTCUTS = [['#pictures', '🖼️', 'Change a picture or video'], ['#apps', '📺', 'Put HallFlix on a TV or phone'], ['#libraries', '📁', 'Add or scan a library'], ['#signin', '🎮', 'Change the sign-in screen'], ['#seasons', '🎃', 'Plan a holiday look'],
  ['#prerolls/clips', '🎬', 'Tag pre-roll clips'], ['#artwork/missing=poster', '🎞️', 'Fill in missing posters'], ['#profiles', '🙂', 'Add or change a profile']];
pages.overview = async (main, sub, opts = {}) => {
  let attn = null, wasRunning = false;
  const check = async () => { try { attn = await api('GET', '/api/studio/attention'); } catch (e) { attn = { items: [], error: e.message }; } };
  const draw = async () => {
    const [o, lk] = await Promise.all([api('GET', '/api/studio/overview'), api('GET', '/api/studio/look')]);
    const s = o.scan;
    if (wasRunning && !s.running) await check(); // a scan just finished: what it found may have changed the list
    wasRunning = s.running;
    const items = attn?.items || [];
    main.innerHTML = String(html`${head('Dashboard', `HallFlix ${o.version}. What needs a look first, then everything at a glance.`, html`<button class="btn sm" data-recheck>Check again</button><button class="btn sm" data-scan ${s.running ? raw('disabled') : ''}>${s.running ? 'Scanning…' : 'Scan everything'}</button>`)}
      <div class="card attn"><h2>Needs attention ${attn && items.length ? html`<span class="pill ${items.some((x) => x.level === 'bad') ? 'bad' : items.some((x) => x.level === 'warn') ? 'warn' : ''}">${items.length}</span>` : ''}</h2>
        ${!attn ? html`<p class="muted">Checking scans, artwork, pre-rolls, disk space and updates…</p>`
    : attn.error ? html`<p class="muted">The checks couldn’t run: ${attn.error}</p>`
      : !items.length ? html`<div class="allclear"><b>✓ All clear</b><span class="muted">Scans, details, artwork, pre-rolls, disk space and updates all look right.</span></div>`
        : items.map((x) => html`<div class="row attn-row lvl-${x.level}"><span class="pill ${ATTN[x.level][0]}">${ATTN[x.level][1]}</span><div class="grow"><b>${x.title}</b><span>${x.text}</span></div>
            ${x.href ? html`<a class="btn sm" href="${x.href}">${x.action || 'Open'}</a>` : ''}</div>`)}</div>
      <div class="grid">
        ${o.libraries.map((l) => html`<a class="stat statlink" href="#libraries"><span class="muted">${l.name}</span><b>${l.titles}</b><span class="muted small">${({ shows: `shows · ${l.episodes} episodes`, prerolls: 'clips', books: 'books', comics: `series · ${l.episodes} issues`, music: `albums · ${l.episodes} songs` })[l.kind] || 'movies'}${l.unmatched ? ` · ${l.unmatched} without details` : ''}</span></a>`)}
        <a class="stat statlink" href="#seasons"><span class="muted">Look right now</span><b style="font-size:19px">${lk.active || 'Everyday look'}</b><span class="muted small">${lk.active ? 'A season is switched on' : 'No season is running'}</span></a>
      </div>
      <div class="card"><h2>Server</h2>
        <div class="row"><div class="grow"><b>Library scan</b><span>${s.running ? `${s.phase || 'Working'} ${s.total ? `· ${s.done} of ${s.total}` : ''}` : s.finishedAt ? `Last finished ${new Date(s.finishedAt).toLocaleString()}` : 'Not run yet'}</span></div>
          <span class="pill ${s.running ? 'live' : 'ok'}">${s.running ? 'Scanning' : 'Idle'}</span></div>
        <div class="row"><div class="grow"><b>Video converter</b><span>${o.transcoder.ok ? `${o.transcoder.hw === 'software' ? 'Using the processor (no graphics chip found)' : `Using the graphics chip (${o.transcoder.hw})`} · ${o.transcoder.sessions} playing now` : 'Not answering. Titles that need converting will not play.'}</span></div>
          <span class="pill ${o.transcoder.ok ? 'ok' : 'bad'}">${o.transcoder.ok ? 'Running' : 'Down'}</span></div>
        <div class="row"><div class="grow"><b>TMDb (posters and details)</b><span>${o.tmdb ? 'Connected' : 'No key yet. Titles will show without posters.'}</span></div>
          ${o.tmdb ? html`<span class="pill ok">Connected</span>` : html`<a class="btn sm" href="#settings">Add a key</a>`}</div>
        <div class="tools" style="margin-top:10px"><a class="btn sm" href="#health">Disk space, addresses and scan details</a></div>
      </div>
      ${!o.libraries.length ? html`<div class="card"><h2>Start here</h2><p class="muted">Add a movie or show folder and HallFlix will scan it.</p><p style="margin-top:12px"><a class="btn primary" href="#libraries">Add a library</a></p></div>` : ''}
      <div class="card"><h2>Shortcuts</h2><div class="shortcuts">${SHORTCUTS.map(([h, i, n]) => html`<a href="${h}"><span>${i}</span>${n}</a>`)}</div>
        <p class="muted small" style="margin-top:10px">Looking for one setting? Press <kbd>/</kbd> and type what it’s called, like “sign-in music” or “logo size”.</p></div>`);
    $('[data-scan]', main).onclick = async () => { await api('POST', '/api/studio/scan', {}); toast('Scan started'); draw(); };
    $('[data-recheck]', main).onclick = async () => { attn = null; await draw(); await check(); draw(); };
  };
  await draw();
  if (opts.harvest) return;
  check().then(() => { if (main.isConnected) draw(); });
  timer = setInterval(() => { if (!$('#modal').childElementCount) draw().catch(() => {}); }, 4000);
};

// ---------- libraries ----------
pages.libraries = async (main) => {
  const KIND = { movies: 'Movies', shows: 'Shows', books: 'Books', comics: 'Comics', music: 'Music', prerolls: 'Pre-roll clips' };
  const count = (l) => ({ shows: `${l.titles} shows, ${l.episodes} episodes`, books: `${l.titles} books`, comics: `${l.titles} series, ${l.episodes} issues`, music: `${l.titles} albums, ${l.episodes} songs`, prerolls: `${l.titles} clips` }[l.kind] || `${l.titles} titles`);
  const draw = async () => {
    const [o, hidden] = await Promise.all([api('GET', '/api/studio/overview'), api('GET', '/api/studio/hidden')]);
    const removed = [...new Map(hidden.map((h) => [`${h.library}|${h.title}`, h])).values()]; // a hidden season lists once, not per episode
    main.innerHTML = String(html`${head('Libraries', `Point HallFlix at folders inside ${o.mediaRoot}. Your files are only ever read, never changed.`, html`<button class="btn primary" data-add>Add a library</button>`)}
      <div class="card">${o.libraries.length ? o.libraries.map((l, i) => html`<div class="row" data-id="${l.id}">
        <div class="grow"><b>${l.name} <span class="pill">${KIND[l.kind]}</span> ${o.scan.running && o.scan.library === l.id ? html`<span class="pill live">Scanning</span>` : ''}</b>
          <span>${l.path} · ${count(l)}${l.unmatched ? ` · ${l.unmatched} without details` : ''}</span></div>
        <div class="tools">${i ? html`<button class="btn sm" data-up title="Move up">↑</button>` : ''}<button class="btn sm" data-scan>Scan</button>
          ${['movies', 'shows'].includes(l.kind) ? html`<button class="btn sm" data-fresh title="Look every title up again">Refresh details</button>` : ''}
          <button class="btn sm" data-edit>Edit</button><button class="btn sm danger" data-del>Remove</button></div></div>`)
    : html`<p class="muted">No libraries yet. Add your Movies and Shows folders, plus a folder of pre-roll clips if you have one.</p>`}</div>
      ${removed.length ? html`<div class="card"><h2>Removed titles</h2><p class="muted small" style="margin-bottom:6px">Removed from HallFlix with their files left on the NAS. Bring one back and the next scan adds it again.</p>
        ${removed.map((h) => html`<div class="row" data-hidden="${h.id}"><div class="grow"><b>${h.title}</b><span>${h.library || 'Removed library'} · removed ${new Date(h.hidden_at).toLocaleDateString()}</span></div><button class="btn sm" data-restore>Bring back</button></div>`)}</div>` : ''}
      <p class="muted small">Tip: inside a pre-roll folder, sub-folder names become tags. Clips in <code>halloween/</code> get the tag “halloween”, which pre-roll rules can use.</p>
      <p class="muted small">Books: EPUB and PDF, Calibre folders included. Comics: CBZ, CBR, CB7 and PDF; a folder per series works best. Music: MP3, FLAC, AAC/M4A, Ogg, Opus, WAV and more, sorted by their tags.</p>`);
    const libOf = (e) => o.libraries.find((l) => l.id === +e.target.closest('[data-id]').dataset.id);
    const form = (l) => {
      const v = { name: l?.name || '', kind: l?.kind || 'movies', path: l?.path || '', source: l?.metadata_source || 'tmdb' };
      const d = dialog(l ? `Edit ${l.name}` : 'Add a library', html`<label class="f"><span>Name</span><input type="text" data-k="name" value="${v.name}" placeholder="Movies"></label>
        ${l ? '' : html`<label class="f"><span>Type</span><select data-k="kind">${Object.entries(KIND).map(([k, n]) => html`<option value="${k}">${n}</option>`)}</select></label>`}
        <div class="f"><span>Folder</span><span class="imgrow"><input type="text" data-k="path" value="${v.path}" placeholder="${o.mediaRoot}/Movies"><button class="btn sm" data-browse>Browse</button></span></div>
        <label class="f"><span>Details from (movies and shows)</span><select data-k="metadata_source">
          ${[['tmdb', 'TMDb'], ['anilist_first', 'AniList first, then TMDb'], ['anilist_only', 'AniList only']].map(([k, n]) => html`<option value="${k}" ${v.source === k ? 'selected' : ''}>${n}</option>`)}</select></label>`,
      { ok: l ? 'Save' : 'Add and scan', onOk: async (el) => {
        const b = Object.fromEntries($$('[data-k]', el).map((x) => [x.dataset.k, x.value]));
        if (l) await api('PUT', `/api/studio/libraries/${l.id}`, b); else await api('POST', '/api/studio/libraries', b);
        toast(l ? 'Saved' : 'Library added. Scanning now.'); draw();
      } });
      $('[data-browse]', d.el).onclick = async () => {
        const keep = Object.fromEntries($$('[data-k]', d.el).map((x) => [x.dataset.k, x.value]));
        const p = await browse(); // replaces the dialog, so reopen the form with what was typed
        form(l); for (const x of $$('[data-k]', $('#modal'))) x.value = x.dataset.k === 'path' && p ? p : keep[x.dataset.k];
        const nm = $('[data-k=name]', $('#modal')); if (p && !nm.value) nm.value = p.split('/').pop();
      };
    };
    $('[data-add]', main).onclick = () => form(null);
    main.onclick = async (e) => {
      const rs = e.target.closest('[data-restore]');
      if (rs) { try { const r = await api('DELETE', `/api/studio/hidden/${rs.closest('[data-hidden]').dataset.hidden}`); toast(`Bringing back ${r.title}. It appears after the scan.`); draw(); } catch (err) { fail(err); } return; }
      const b = e.target.closest('button'); if (!b || !e.target.closest('[data-id]')) return;
      const l = libOf(e);
      try {
        if (b.hasAttribute('data-scan')) { await api('POST', '/api/studio/scan', { libraryId: l.id }); toast(`Scanning ${l.name}`); draw(); }
        if (b.hasAttribute('data-fresh')) { await api('POST', '/api/studio/scan', { libraryId: l.id, fresh: true }); toast(`Looking up ${l.name} again`); draw(); }
        if (b.hasAttribute('data-edit')) form(l);
        if (b.hasAttribute('data-up')) { const prev = o.libraries[o.libraries.indexOf(l) - 1]; await api('PUT', `/api/studio/libraries/${l.id}`, { position: prev.position }); await api('PUT', `/api/studio/libraries/${prev.id}`, { position: prev.position === l.position ? l.position + 1 : l.position }); draw(); }
        if (b.hasAttribute('data-del')) confirmBox(`Remove ${l.name}?`, 'HallFlix forgets this library and its watch history. The files on the NAS are not touched.', 'Remove', async () => { await api('DELETE', `/api/studio/libraries/${l.id}`); draw(); });
      } catch (err) { fail(err); }
    };
  };
  await draw();
  timer = setInterval(() => { if (!$('#modal').childElementCount) draw().catch(() => {}); }, 5000);
};

// ---------- choosing titles (Home spotlight, collections) ----------
/** A search box with results to add, and the chosen titles in order with move and remove buttons. */
function titlePicker(el, chosen, changed) {
  el.innerHTML = String(html`<input type="text" data-find placeholder="Search for a movie or show to add"><div class="browser" data-found hidden></div><div data-chosen></div>`);
  const draw = () => {
    $('[data-chosen]', el).innerHTML = String(html`${chosen.length ? chosen.map((t, i) => html`<div class="row" data-i="${i}"><span class="pill">${i + 1}</span>${t.poster ? html`<img src="${t.poster}" alt="" style="width:30px;height:45px;object-fit:cover;border-radius:3px">` : ''}
      <div class="grow"><b>${t.title}</b><span>${[t.year, t.kind === 'show' ? 'Show' : 'Movie'].filter(Boolean).join(' · ')}</span></div>
      <div class="tools">${i ? html`<button class="btn sm" data-up title="Move up">↑</button>` : ''}${i < chosen.length - 1 ? html`<button class="btn sm" data-down title="Move down">↓</button>` : ''}<button class="btn sm danger" data-drop title="Remove">✕</button></div></div>`)
    : html`<p class="muted small" style="margin-top:10px">Nothing chosen yet.</p>`}`);
  };
  const find = debounce(async (term) => {
    const box = $('[data-found]', el);
    if (!term.trim()) { box.hidden = true; return; }
    const r = await api('GET', `/api/search?q=${encodeURIComponent(term)}`).catch(() => ({ items: [] }));
    const list = r.items.filter((x) => !chosen.some((c) => c.id === x.id)).slice(0, 8);
    box.hidden = false;
    box.innerHTML = String(html`${list.length ? list.map((x) => html`<button data-add="${x.id}">＋ ${x.title} ${x.year ? `(${x.year})` : ''}</button>`) : html`<button disabled class="muted">No matches</button>`}`);
    box.list = list;
  }, 220);
  el.addEventListener('input', (e) => { if (e.target.matches('[data-find]')) { e.stopPropagation(); find(e.target.value); } });
  el.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]'), row = e.target.closest('[data-i]');
    if (add) { const x = $('[data-found]', el).list.find((i) => i.id === +add.dataset.add); chosen.push({ id: x.id, title: x.title, year: x.year, kind: x.kind, poster: x.poster }); $('[data-find]', el).value = ''; $('[data-found]', el).hidden = true; }
    else if (row && e.target.closest('button')) {
      const i = +row.dataset.i;
      if (e.target.closest('[data-drop]')) chosen.splice(i, 1);
      else { const j = e.target.closest('[data-up]') ? i - 1 : i + 1; [chosen[i], chosen[j]] = [chosen[j], chosen[i]]; }
    } else return;
    e.preventDefault(); draw(); changed?.();
  });
  draw();
}

// ---------- home screen ----------
pages.home = async (main) => {
  const H = await api('GET', '/api/studio/home');
  const order = [...H.order.filter((id) => H.sections.some((s) => s.id === id)), ...H.sections.map((s) => s.id).filter((id) => !H.order.includes(id))];
  const hidden = new Set(H.hidden), spot = [...H.spotlight], ann = { ...H.announcement }, banner = { ...H.banner };
  const save = debounce(async () => { try { await api('PUT', '/api/studio/home', { order, hidden: [...hidden], spotlight: spot.map((x) => x.id), announcement: ann, banner }); toast('Saved', 1200); } catch (e) { fail(e); } }, 350);
  main.innerHTML = String(html`${head('Home screen', 'Decide what Home shows and in what order. Changes save as you make them and show on every device.')}
    <div class="card"><h2>Sections, top to bottom</h2><div data-order></div>
      <p class="muted small" style="margin-top:10px">To limit how many titles each section shows, how many sections show before “Show more rows”, or to add a scroll bar, see <a href="#look">Look and feel → Rows on Home and in libraries</a>. It covers every library too.</p></div>
    <div class="card"><h2>Spotlight</h2><p class="muted small" style="margin-bottom:10px">Pick titles for the big banner on Home, in the order they should show. With none picked, HallFlix shuffles titles from your libraries.</p><div data-spot></div>
      <div data-banner style="margin-top:14px">
        ${check(banner, 'pickedOnly', 'When titles are picked, show only those (otherwise shuffled titles follow them)')}
        ${choose(banner, 'shuffle', 'Shuffle to a new mix', [['visit', 'Every time Home opens'], ['hour', 'Every hour'], ['day', 'Once a day']])}
        ${range(banner, 'count', 'How many titles the banner goes through', 3, 12, 1, 8)}
        ${check(banner, 'favourNew', 'Favour recent additions (up to half the mix)')}
        <p class="muted small">Library pages shuffle the same way. How the banner moves (clips from the films, trailers or still pictures) is under <a href="#look">Look and feel → Motion</a>.</p></div></div>
    <div class="card" data-ann><h2>Announcement</h2><p class="muted small">A banner above the rows, such as “New this week: three more seasons of…”. Leave empty for none.</p>
      ${text(ann, 'text', 'Message', 'New this week…')}${text(ann, 'link', 'Link (optional)', '#/library/1 or https://…')}</div>`);
  const drawOrder = () => {
    $('[data-order]', main).innerHTML = String(html`${order.map((id, i) => html`<div class="row" data-id="${id}"><span class="pill">${i + 1}</span><div class="grow"><b>${H.sections.find((s) => s.id === id).name}</b></div>
      <div class="tools"><label class="check"><input type="checkbox" data-show ${hidden.has(id) ? '' : 'checked'}> Show</label>${i ? html`<button class="btn sm" data-up>↑</button>` : ''}${i < order.length - 1 ? html`<button class="btn sm" data-down>↓</button>` : ''}</div></div>`)}`);
  };
  $('[data-order]', main).addEventListener('click', (e) => {
    const row = e.target.closest('[data-id]'), b = e.target.closest('button');
    if (!row || !b) return;
    const i = order.indexOf(row.dataset.id), j = b.hasAttribute('data-up') ? i - 1 : i + 1;
    [order[i], order[j]] = [order[j], order[i]]; drawOrder(); save();
  });
  $('[data-order]', main).addEventListener('change', (e) => { if (!e.target.matches('[data-show]')) return; const id = e.target.closest('[data-id]').dataset.id; if (e.target.checked) hidden.delete(id); else hidden.add(id); save(); });
  drawOrder();
  titlePicker($('[data-spot]', main), spot, save);
  bind($('[data-ann]', main), ann, save);
  bind($('[data-banner]', main), banner, save);
};

// ---------- collections ----------
pages.collections = async (main) => {
  const draw = async () => {
    const list = await api('GET', '/api/studio/collections');
    main.innerHTML = String(html`${head('Collections', 'Group titles into a world of their own, with a backdrop, a logo and a viewing order: a franchise, a marathon, a director.', html`<button class="btn primary" data-new>New collection</button>`)}
      <div class="card">${list.length ? list.map((c) => html`<div class="row" data-id="${c.id}"><div class="grow"><b>${c.name}</b><span>${c.items.length} title${c.items.length === 1 ? '' : 's'}${c.items.length ? `: ${c.items.slice(0, 4).map((i) => i.title).join(', ')}${c.items.length > 4 ? '…' : ''}` : ''}</span></div>
        <div class="tools"><button class="btn sm" data-edit>Edit</button><button class="btn sm danger" data-del>Delete</button></div></div>`)
    : html`<p class="muted">No collections yet. Make one and it appears as a row on Home.</p>`}</div>`);
    const form = (c) => {
      const v = { id: c?.id, name: c?.name || '', description: c?.description || '', backdrop: c?.backdrop || '', logo: c?.logo || '' };
      const chosen = [...(c?.items || [])];
      const body = () => html`<div data-fields>${text(v, 'name', 'Name', 'Halloween marathon')}${text(v, 'description', 'Description')}
        ${image(v, 'backdrop', 'Backdrop (empty uses art from the first title)')}${image(v, 'logo', 'Logo instead of the name (optional)')}</div>
        <h3 style="margin:16px 0 8px">Titles, in viewing order</h3><div data-titles></div>`;
      const d = dialog(c ? `Edit ${c.name}` : 'New collection', body(), { wide: true, onOk: async () => {
        await api('POST', '/api/studio/collections', { ...v, items: chosen.map((x) => x.id) }); toast('Collection saved'); draw();
      } });
      const wire = () => { bind($('[data-fields]', d.el), v, (redraw) => { if (redraw) { const fresh = document.createElement('div'); fresh.innerHTML = String(body()); $('[data-fields]', d.el).replaceWith($('[data-fields]', fresh)); wire(); } }); };
      wire();
      titlePicker($('[data-titles]', d.el), chosen);
    };
    $('[data-new]', main).onclick = () => form(null);
    main.onclick = (e) => {
      const b = e.target.closest('button'), row = e.target.closest('[data-id]'); if (!b || !row) return;
      const c = list.find((x) => x.id === +row.dataset.id);
      if (b.hasAttribute('data-edit')) form(c);
      if (b.hasAttribute('data-del')) confirmBox(`Delete ${c.name}?`, 'Only the collection goes. The titles stay in your libraries.', 'Delete', async () => { await api('DELETE', `/api/studio/collections/${c.id}`); draw(); });
    };
  };
  await draw();
};

// ---------- live preview shared by Look and Seasons ----------
let pvVideos = false; // the preview shows still pictures until its Play videos button is pressed
function previewPane(libraries, start = '#/') {
  const sel = (v) => (v === start ? raw('selected') : '');
  return html`<section class="preview"><div class="bar"><h3 style="margin-right:auto">Live preview</h3>
    <select data-pv-go style="width:auto"><option value="#/" ${sel('#/')}>Home</option>${libraries.map((l) => html`<option value="#/library/${l.id}" data-lib="${l.id}" ${sel(`#/library/${l.id}`)}>${l.name}</option>`)}<option value="#/title" ${sel('#/title')}>Title screen</option><option value="#/signin" ${sel('#/signin')}>Sign-in page</option></select>
    <button class="btn sm" type="button" data-pv-videos aria-pressed="${pvVideos}" title="Background and tile videos in the preview">${pvVideos ? '❚❚ Stop videos' : '▶ Play videos'}</button>
    <div class="tabs" style="margin:0"><button class="on" data-pv-size="tv">TV / computer</button><button data-pv-size="phone">Phone</button></div></div>
    <div class="stage"><iframe src="/?preview=1" title="Preview of HallFlix"></iframe></div></section>`;
}
function wirePreview(main, payload, device = () => null) {
  const frame = $('iframe', main); let ready = false, lib = +($('[data-pv-go]', main)?.selectedOptions[0]?.dataset.lib || 0) || null;
  const send = debounce(async () => {
    if (!ready || !frame.isConnected) return;
    try { frame.contentWindow.postMessage({ type: 'hallflix-look', look: await api('POST', '/api/studio/look/preview', payload()), library: lib, device: device() || 'none' }, location.origin); } catch { /* preview is best effort */ }
  }, 120);
  const videosTo = () => frame.contentWindow?.postMessage({ type: 'hallflix-videos', on: pvVideos }, location.origin);
  $('[data-pv-videos]', main).onclick = (e) => {
    pvVideos = !pvVideos;
    e.currentTarget.textContent = pvVideos ? '❚❚ Stop videos' : '▶ Play videos'; e.currentTarget.setAttribute('aria-pressed', pvVideos);
    videosTo();
  };
  const onMsg = (e) => {
    if (e.source !== frame.contentWindow || e.data?.type !== 'hallflix-ready') return;
    const first = !ready; ready = true;
    if (pvVideos) videosTo();
    const start = $('[data-pv-go]', main)?.value; // opened on a tab: show its page, not Home
    if (first && start && start !== '#/') frame.contentWindow.postMessage({ type: 'hallflix-go', hash: start }, location.origin);
    send();
  };
  onWindow(main, 'message', onMsg);
  $('[data-pv-go]', main).onchange = (e) => {
    lib = e.target.selectedOptions[0].dataset.lib ? +e.target.selectedOptions[0].dataset.lib : null;
    frame.contentWindow.postMessage({ type: 'hallflix-go', hash: e.target.value }, location.origin); send();
  };
  for (const b of $$('[data-pv-size]', main)) b.onclick = () => { for (const x of $$('[data-pv-size]', main)) x.classList.toggle('on', x === b); $('.stage', main).classList.toggle('phone', b.dataset.pvSize === 'phone'); };
  return send;
}
const swatch = (t, d) => { const c = { ...d.colors, ...(t.colors || {}) }; return html`<span class="sw" style="background:${c.bg}"><i style="background:${c.accent}"></i><i style="background:${c.accent2}"></i><i style="background:${c.text}"></i></span>`; };

// The Sign-in page tab: background, logo, where the box sits, and what sets the box off from the picture behind it.
const LOGO_PLACES = [['above', 'Above the sign-in box'], ['inside', 'Inside the box’s panel'], ['corner', 'Top-left corner'], ['hidden', 'Hidden']];
const PANELS = [['none', 'No panel (floating)'], ['glass', 'Frosted glass'], ['solid', 'Solid']];
const WHERE = [['all', 'Everywhere'], ['behind', 'Behind the box'], ['away', 'Around the box (spotlight)'], ['side', 'The box’s side of the screen']];
const fileName = (u) => decodeURIComponent(String(u || '').split('/').pop());
const GLOWS = [['natural', 'Natural: soft light that falls off and is cast downward'], ['neon', 'Neon: a sharp halo all around'], ['ambient', 'Ambient: light only spills underneath']];
const RINGS = [['glow', 'A glow'], ['line', 'A crisp line'], ['aurora', 'A ring of light that travels around']];
const ATMOS = [['none', 'Nothing'], ['aurora', 'Aurora: slow drifting colour'], ['leak', 'Film light leak: warm light from the corner'], ['both', 'Both']];
const TILE_STYLES = [['layered', 'Layered 3D: picture, covers and name at different depths'], ['tilt', 'Tilt toward the pointer'], ['flat', 'Flat: lift a little']];
/** Glow, focus outline, the living light behind the app, and the pointer's light. */
const lightCard = (theme) => html`<div class="card"><h2>Glow and light</h2>
  ${choose(theme, 'glowStyle', 'Glow style', GLOWS)}${range(theme, 'glow', 'Glow strength', 0, 1, 0.05)}
  <p class="muted small">Natural light takes its colour from each poster's artwork when “Colour follows the artwork” is on, below.</p>
  ${choose(theme, 'focusRing', 'Outline around a title in focus', RINGS)}
  ${choose(theme, 'atmosphere', 'Living light behind the app', ATMOS)}
  ${check(theme, 'pointerLight', 'A soft light follows the pointer across the background (computers)')}
  <p class="muted small">The living light holds still on TVs and stops during playback, so it never slows a film down.</p></div>`;
/** The library tiles on Home. */
const tilesCard = (theme) => {
  const style = theme.tiles3d?.style || 'layered';
  return html`<div class="card"><h2>3D library tiles</h2>${choose(theme, 'tiles3d.style', 'Tiles on Home', TILE_STYLES)}
    ${style === 'layered' ? html`${range(theme, 'tiles3d.depth', 'Depth (how far the layers move)', 0.1, 1, 0.05, 0.6)}${range(theme, 'tiles3d.thickness', 'Edge thickness (pixels)', 0, 16, 1, 6)}
      ${check(theme, 'tiles3d.shine', 'A sheen slides across the tile as it turns')}${check(theme, 'tiles3d.sway', 'The tile in focus sways gently (TV remote and keyboard)')}` : ''}
    ${check(theme, 'tiles3d.video', 'Play a library’s tile video while the tile is pointed at or in focus')}
    <p class="muted small">Each library’s tab has a “Tile video” setting. A library with a background video plays that if it has no tile video.</p></div>`;
};
/** The sound pack, and each sound: test it, replace it with an upload, change its volume or switch it off. */
const soundsCard = (theme) => {
  const ev = theme.soundFx?.events || {};
  return html`<div class="card" data-sounds><h2>Sounds</h2>
    ${choose(theme, 'sounds', 'Sound pack', Object.entries(PACK_NAMES))}${range(theme, 'soundFx.volume', 'Volume of every sound', 0, 1, 0.05, 0.8)}
    <p class="muted small">Press ▶ to hear a sound. Upload your own to replace any of them (MP3, M4A, OGG or WAV; short clips of under a second work best for moving and choosing). Everyone can still turn sounds off for themselves from their profile menu.</p>
    <div class="sfx">${EVENTS.map(([k, name, desc]) => {
      const e = ev[k] || {};
      return html`<div class="sfx-row">
        <button class="btn sm sfx-play" data-sfx-play="${k}" title="Play this sound" aria-label="Play ${name}">▶</button>
        <div class="grow"><b>${name}</b><span>${e.url ? html`Your sound: ${e.name || fileName(e.url)}` : desc}</span></div>
        <label class="sfx-vol" title="Volume"><input type="range" data-path="soundFx.events.${k}.volume" min="0" max="1.5" step="0.05" value="${e.volume ?? 1}"></label>
        <label class="check"><input type="checkbox" data-path="soundFx.events.${k}.off" ${e.off ? 'checked' : ''}> Off</label>
        <button class="btn sm" data-sfx-up="${k}">${e.url ? 'Replace' : 'Upload'}</button>
        ${e.url ? html`<button class="btn sm danger" data-sfx-clear="${k}" title="Go back to the pack’s sound">✕</button>` : ''}</div>`;
    })}</div></div>`;
};
/** Songs for the sign-in page: uploaded or taken from the music library, in order or shuffled. */
const musicCard = (theme) => {
  const m = theme.login?.music || {}, list = Array.isArray(m.tracks) ? m.tracks : [];
  return html`<div class="card" data-music><h2>Music</h2>${check(theme, 'login.music.enabled', 'Play music on the sign-in page')}
    <div class="tracks">${list.length ? list.map((t, i) => html`<div class="row track" data-trk="${i}">
        <button class="btn sm" data-trk-play="${i}" title="Listen" aria-label="Listen">${studioSong.i === i && studioSong.a && !studioSong.a.paused ? '■' : '▶'}</button>
        <input type="text" data-trk-name="${i}" value="${t.name || fileName(t.url)}" aria-label="Song name shown on the page">
        <div class="tools">${i ? html`<button class="btn sm" data-trk-move="${i},-1" title="Move up">↑</button>` : ''}${i < list.length - 1 ? html`<button class="btn sm" data-trk-move="${i},1" title="Move down">↓</button>` : ''}
          <button class="btn sm danger" data-trk-del="${i}" title="Remove">✕</button></div></div>`)
      : html`<p class="muted small">No songs yet. Upload some, or pick songs from your music library.</p>`}</div>
    <div class="row-btns"><button class="btn sm" data-trk-add>Upload songs</button><button class="btn sm" data-trk-lib>From the music library</button></div>
    ${range(theme, 'login.music.volume', 'Volume', 0, 1, 0.05, 0.5)}${range(theme, 'login.music.fade', 'Fade in (seconds)', 0, 10, 0.5, 3)}
    ${check(theme, 'login.music.shuffle', 'Shuffle the songs')}
    ${choose(theme, 'login.music.button', 'Music button', [['corner', 'In the bottom corner'], ['hidden', 'Hidden']])}${check(theme, 'login.music.showTitle', 'Show the song’s name on the button')}
    <p class="muted small">The music fades out as someone signs in, and each device remembers if it was paused there. Web browsers may wait for the first tap or key press before playing sound; the Fire TV and phone apps play it straight away. The preview on the right doesn't start music on its own; press the button on it to try.</p></div>`;
};
const studioSong = { a: null, i: -1 };
/** History: imported look files (take their settings out) and every earlier saved look (put it back). */
const when = (at) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dots = (c = {}) => html`<span class="hist-dots">${['bg', 'surface', 'accent', 'accent2'].map((k) => html`<i style="background:${/^#[0-9a-f]{3,8}$/i.test(c[k] || '') ? c[k] : 'transparent'}"></i>`)}</span>`;
const histCard = (h) => {
  const imports = h?.imports || [], list = h?.history || [];
  return html`<div class="card" data-lookhist><h2>History and look files</h2>
    <p class="muted small">Every save is kept, so you can go back. A look file you imported can have just its settings taken out: each one goes back to what it was before the file, and your later changes stay.</p>
    ${imports.length ? html`<h3 class="idsub">Look files you added</h3>${imports.map((i) => html`<div class="hist-row">${dots(i.colors)}<div class="grow"><b>${i.name}</b><span class="muted small">${i.where ? `${i.where === 'tv' ? 'TVs' : 'Phones'} · ` : ''}${when(i.at)} · ${i.settings} settings${i.hasCss ? ' + custom CSS' : ''}</span></div>
        <button class="btn sm" data-unimport="${i.id}" title="Put each setting this file changed back to what it was before">Take out its settings</button></div>`)}` : ''}
    <div class="row-btns"><button class="btn sm" data-unfile title="For a look imported before History existed: choose the same .json file">Take out a look file…</button></div>
    ${list.length ? html`<h3 class="idsub">Earlier looks</h3><div class="hist-list">${list.map((x) => html`<div class="hist-row">${dots(x.colors)}<div class="grow"><b>${when(x.at)}</b><span class="muted small">Before: ${x.label}</span></div><button class="btn sm" data-histback="${x.id}">Put back</button></div>`)}</div>` : html`<p class="muted small">Earlier looks show here once you save a change.</p>`}</div>`;
};
/** Idents before a feature: several uploads, shuffled or in turn, with the built-in animation in the mix if wanted. */
const IDENT_FREQ = [['always', 'Every time'], ['nth', 'Every few titles'], ['hours', 'At most once every few hours'], ['chance', 'Some of the time (a chance each time)']];
const identFreqNote = (f, o) => (f === 'nth' ? `On the first title, then every ${o.every || 3}${(o.every || 3) === 2 ? 'nd' : (o.every || 3) === 3 ? 'rd' : 'th'} title each profile starts` : f === 'hours' ? `At most once every ${o.hours || 4} hour${(o.hours || 4) === 1 ? '' : 's'} for each profile` : f === 'chance' ? `About ${o.chance || 50}% of the time` : 'Before every movie or episode started from the beginning');
/** One library's ident settings: which idents, and how often. */
const identLibRow = (theme, l) => {
  const c = theme.ident.libraries?.[l.id] || {}, use = c.use || 'main', freq = c.freq || '', vids = Array.isArray(c.videos) ? c.videos : [];
  const n = freq === 'nth' ? ['every', 'Every', 2, 50, c.every || 3, 'titles'] : freq === 'hours' ? ['hours', 'Every', 1, 72, c.hours || 4, 'hours'] : freq === 'chance' ? ['chance', 'Chance', 5, 100, c.chance || 50, '%'] : null;
  return html`<div class="idlib ${use !== 'main' || freq ? 'own' : ''}" data-idlib="${l.id}">
    <div class="idlib-head"><b>${l.name}</b>
      <select data-idl="use" aria-label="Idents in ${l.name}">${[['main', 'Same idents as everywhere'], ['own', 'Its own idents'], ['both', 'Its own plus the main idents'], ['none', 'No ident']].map(([v, t]) => html`<option value="${v}" ${use === v ? 'selected' : ''}>${t}</option>`)}</select>
      ${use === 'none' ? '' : html`<select data-idl="freq" aria-label="How often in ${l.name}"><option value="">As often as everywhere</option>${IDENT_FREQ.map(([v, t]) => html`<option value="${v}" ${freq === v ? 'selected' : ''}>${t}</option>`)}</select>
        ${n ? html`<label class="idlib-n">${n[1]} <input type="number" data-idl="${n[0]}" min="${n[2]}" max="${n[3]}" value="${n[4]}"> ${n[5]}</label>` : ''}`}</div>
    ${use === 'own' || use === 'both' ? html`<div class="idlib-vids">${vids.map((v, i) => html`<div class="idlib-vid" data-vbox><video data-lazy="${v.url}" preload="none" playsinline></video><button class="btn sm vplay" type="button" data-vplay aria-label="Play or pause ${v.name || fileName(v.url)}"></button><input type="text" data-idl-name="${i}" value="${v.name || fileName(v.url)}" aria-label="Ident name"><button class="btn sm danger" data-idl-del="${i}" title="Remove">✕</button></div>`)}
      <button class="btn sm" data-idl-add>Upload ${vids.length ? 'more' : 'idents'} for ${l.name}</button>
      ${use === 'own' && !vids.length ? html`<span class="muted small">Until you upload some, the main idents play here.</span>` : ''}</div>` : ''}
    ${use !== 'none' && freq ? html`<p class="muted small">${identFreqNote(freq, c)}, counted separately for this library.</p>` : ''}</div>`;
};
const identCard = (theme, libs = []) => {
  const id = theme.ident || {}, list = identList(theme);
  id.libraries ||= {};
  const videoLibs = libs.filter((l) => !['music', 'books', 'comics'].includes(l.kind));
  return html`<div class="card" data-idents><h2>Ident before a feature</h2>${check(theme, 'ident.enabled', 'Play an ident before a movie or episode')}
    <div class="tracks">${list.length ? list.map((v, i) => html`<div class="row track ident-row" data-vbox>
        <video data-lazy="${v.url}" preload="none" playsinline></video><button class="btn sm vplay" type="button" data-vplay aria-label="Play or pause ${v.name || fileName(v.url)}"></button>
        <input type="text" data-idname="${i}" value="${v.name || fileName(v.url)}" aria-label="Ident name">
        <div class="tools">${id.order === 'order' && i ? html`<button class="btn sm" data-idmove="${i},-1" title="Move up">↑</button>` : ''}${id.order === 'order' && i < list.length - 1 ? html`<button class="btn sm" data-idmove="${i},1" title="Move down">↓</button>` : ''}
          <button class="btn sm danger" data-iddel="${i}" title="Remove">✕</button></div></div>`)
      : html`<p class="muted small">No ident videos yet: the website plays the built-in HallFlix animation.</p>`}</div>
    <div class="row-btns"><button class="btn sm" data-idadd>Upload idents</button></div>
    ${choose(theme, 'ident.when', 'When it plays', [['first', 'First, before any pre-rolls'], ['last', 'Last, after the pre-rolls and right before the movie or episode']])}
    ${choose(theme, 'ident.order', 'Which one plays', [['shuffle', 'Shuffle (never the same one twice in a row)'], ['order', 'Take turns, in this order']])}
    ${check(theme, 'ident.builtIn', 'Include the built-in HallFlix animation in the mix (website only)')}
    <h3 class="idsub">How often</h3>
    ${choose(theme, 'ident.freq', 'Play it', IDENT_FREQ)}
    ${id.freq === 'nth' ? range(theme, 'ident.every', 'Every how many titles', 2, 20, 1, 3) : id.freq === 'hours' ? range(theme, 'ident.hours', 'Hours between idents', 1, 24, 1, 4) : id.freq === 'chance' ? range(theme, 'ident.chance', 'Chance it plays (%)', 5, 100, 5, 50) : ''}
    <p class="muted small">${identFreqNote(id.freq || 'always', id)}. Never when resuming part-way.</p>
    ${videoLibs.length ? html`<h3 class="idsub">By library</h3><p class="muted small">Give a library its own idents (they play for every movie or show in it), add some to the main ones, switch idents off there, or change how often they play.</p>
      ${videoLibs.map((l) => identLibRow(theme, l))}` : ''}
    <p class="muted small">MP4 (H.264) or WebM. Uploaded idents also play in the Fire TV, phone and Roku apps. A season can carry its own set.</p></div>`;
};
/** The ident videos in a look, including the older single "video" setting. */
function identList(theme) {
  const id = theme.ident || (theme.ident = {});
  if (!Array.isArray(id.videos)) id.videos = [];
  if (id.video && !id.videos.some((v) => v.url === id.video)) id.videos.unshift({ url: id.video, name: 'Ident 1' });
  id.video = '';
  return id.videos;
}

/** Rows on Home and in the libraries: for the whole app, or one library (where empty means "same as the whole app"). */
const ROW_ITEMS = [['6', '6'], ['8', '8'], ['10', '10'], ['12', '12'], ['15', '15'], ['20', '20'], ['0', 'All of them']];
const ROW_COUNT = [['3', '3'], ['4', '4'], ['5', '5'], ['6', '6'], ['8', '8'], ['10', '10'], ['12', '12'], ['0', 'All of them']];
/** The numbers in the Top rated row. */
// HallFlix's own designs: each one switched on here, so the look can move away from the Jellyfin-style layout a piece
// at a time. The doors' list is kept in designs.doorKeys: empty means Next Up, New and the four biggest genres.
const DESIGNS = [
  ['doors', 'The Lobby: doors under the library tiles to Next Up, New on HallFlix and a room for each genre'],
  ['tabBar', 'Phones: Lobby, Search, Libraries and My HallFlix along the bottom of the screen'],
  ['marquee', 'The banner as a theatre marquee: chasing bulbs, “Now showing”, and a film strip in place of the dots'],
  ['halls', 'Each library page becomes a Hall with its own sign and look (each library’s tab picks which)'],
  ['ticket', 'Title pages: a ticket stub with the run time, when it would end, and where you left off'],
  ['score', 'Title pages: one HallFlix score that opens to show every rating'],
  ['roster', 'Title pages: the cast as a character-select roster, with their other titles in your library'],
  ['vhs', 'Title pages: seasons as VHS tapes on a shelf, episodes as wide cards'],
  ['posterTitles', 'Titles under posters, always'],
  ['posterFrame', 'Pop-up previews in the chamfered HallFlix frame, opening on focus as well as hover, with a clip of the film'],
];
const doorParts = (keys) => {
  const k = Array.isArray(keys) ? keys : [];
  return { auto: !k.length, nextup: !k.length || k.includes('nextup'), fresh: !k.length || k.includes('new'), genres: k.filter((x) => x.startsWith('genre:')).map((x) => x.slice(6)).join(', ') };
};
const designsCard = (theme) => {
  const D = theme.designs || {}, d = doorParts(D.doorKeys), all = DESIGNS.every(([k]) => D[k] === true);
  return html`<div class="card"><h2>HallFlix designs</h2>
    <p class="muted small">HallFlix’s own look, a piece at a time: the Lobby and its doors, Halls, the marquee, the ticket-stub title page and more. Each one is off until it’s switched on, and shows in the preview straight away.</p>
    <div class="tools" style="margin:2px 0 10px"><button class="btn sm" data-dz-all="${all ? 'off' : 'on'}">${all ? 'Turn them all off' : 'Turn them all on'}</button></div>
    ${DESIGNS.map(([k, label]) => check(theme, `designs.${k}`, label))}
    ${D.doors ? html`<div class="dz-doors" style="margin:6px 0 4px 26px">
      <label class="check"><input type="checkbox" data-dz-door="nextup" ${d.nextup ? 'checked' : ''}> A Next Up door</label>
      <label class="check"><input type="checkbox" data-dz-door="new" ${d.fresh ? 'checked' : ''}> A New on HallFlix door</label>
      <label class="f"><span>Genre doors, in order (leave empty for the four biggest genres)</span><input type="text" data-dz-genres value="${d.genres}" placeholder="Action, Comedy, Horror, Science Fiction"></label></div>` : ''}
  </div>`;
};

const rankedCard = (theme, fonts) => {
  const st = theme.ranked?.style || 'outline';
  return html`<div class="card"><h2>Top rated numbers</h2>
  ${choose(theme, 'ranked.style', 'Style', [['outline', 'Outline (the usual)'], ['solid', 'Solid'], ['glow', 'Glowing'], ['badge', 'A small badge on the poster’s bottom corner'], ['hidden', 'Hidden: posters only']])}
  ${st === 'badge' || st === 'hidden' ? '' : choose(theme, 'ranked.place', 'Where', [['behind', 'Behind the poster, partly covered (the usual)'], ['front', 'In front of the poster, overlapping its corner'], ['beside', 'Beside the poster, not covered']])}
  ${st === 'hidden' ? '' : html`${range(theme, 'ranked.size', 'Size (% of the usual size)', 40, 160, 5, 100)}
    ${choose(theme, 'ranked.font', 'Font', [['theme', 'Same as the titles'], ...fonts.map((f) => [f, f])])}
    ${choose(theme, 'ranked.color', 'Colour', [['text', 'Like the text'], ['accent', 'Accent colour'], ['gradient', 'Accent gradient (second accent for outlines)']])}
    ${range(theme, 'ranked.strength', 'Strength (how solid the number looks, %)', 15, 100, 1, 62)}`}
  ${check(theme, 'ranked.scrollbar', 'Show the scroll bar under this row too (when the other rows have one)')}
  <p class="muted small">The preview jumps to the Top rated row while you adjust.</p></div>`;
};
const rowsCard = (o, lib, wholePanel = false, wholeHeight = 60) => {
  const same = lib && 'Same as whole app';
  const panel = lib ? String(o.rows?.panel ?? '') : '';
  return html`<div class="card"><h2>${lib ? `Rows in ${lib}` : 'Rows on Home and in libraries'}</h2>
    <p class="muted small">${lib ? `Keep the ${lib} page tidy. “Same as whole app” follows the Whole app tab.` : 'Keep Home and every library from overflowing, so the background stays in view. Each library’s tab can change any of this for that library.'}</p>
    ${choose(o, 'rows.items', 'Titles in each row', ROW_ITEMS, same)}
    <p class="muted small">A longer row ends with a “See all” tile that opens the full list, or “Show all” where there is no list to open.</p>
    ${choose(o, 'rows.sections', 'Rows on the page before “Show more rows”', ROW_COUNT, same)}
    ${choose(o, 'rows.scroll', 'Moving along a row', [['arrows', 'Arrows at the ends'], ['bar', 'Arrows and a scroll bar under the row']], same)}
    ${lib ? choose(o, 'rows.panel', 'Rows in their own scrolling panel', [['no', 'No: the page scrolls'], ['yes', 'Yes: rows scroll inside a panel']], same)
      : check(o, 'rows.panel', 'Hold the rows in their own scrolling panel, so the page stays short and the background shows')}
    ${(lib ? panel === 'yes' || (panel === '' && wholePanel) : o.rows?.panel) ? range(o, 'rows.panelHeight', 'Panel height (% of the screen)', 30, 90, 5, wholeHeight) : ''}</div>`;
};


// The character select screen (login.style "arena"): its words, colours and sizes, then each profile's art.
const castOpen = new Set(); // which profiles' art sections are open, kept across redraws
const bottomRoster = theme => choose(theme, 'ink.roster', 'Bottom roster (Versus layout)', [
  ['classic', 'Staggered'],
  ['line', 'Lineup'],
  ['fan', 'Fan'],
  ['spotlight', 'Spotlight'],
  ['split', 'Split Grid'],
  ['diamonds', 'Diamonds'],
  ['versus', 'Versus'],
  ['honeycomb', 'Honeycomb'],
  ['comic', 'Comic Panels'],
  ['arc', 'Tournament Arc'],
]);

const signatureControls = theme => theme.preset === 'hallflix-signature' ? html`<div class="card"><h2>HallFlix Signature</h2>
          <p class="muted small">Use your library images and videos from each library tab. Artwork only hides overlaid names and covers on tiles with an image.</p>
          ${range(theme, 'signature.interval', 'Spotlight rotation (seconds)', 5, 30, 1, 9)}
          ${check(theme, 'signature.artOnly', 'Artwork only on library tiles')}
          ${check(theme, 'signature.compact', 'Smaller poster cards in browsing rows')}
          ${check(theme, 'signature.spoilers', 'Hide unwatched episode images, names and descriptions')}
          ${check(theme, 'signature.finish', 'Estimated finish time in the video player')}
          ${check(theme, 'signature.intro', 'Animated profile welcome when no welcome video is set')}
        </div>` : '';

// These shortcuts edit the same theme paths as the full Studio forms.
const arcadeParts = [
  ['stages', 'Stage Select', 'Interactive Home library tiles and the Stages shortcut'],
  ['nav', 'Navigation', 'Header, profile menu and mobile navigation'],
  ['cards', 'Posters and rows', 'P1 cursor, row headings and watch progress'],
  ['details', 'Browsing and details', 'Spotlight, filters, title screens and episode lists'],
  ['player', 'Music and video', 'Playback controls, track selection and seek bar'],
  ['motion', 'Menu animations', 'Stage transitions and page entrances'],
];

// How Stage Select is laid out (ink.stageLook); js/stages.js draws each one.
const STAGE_LOOKS = [['list', 'List and preview (original)'], ['map', 'World map: pins and a flight path'], ['arena', 'Full-screen stage with thumbnails'],
  ['grid', 'Thumbnail grid'], ['slices', 'Diagonal slices'], ['ring', 'Ring carousel'], ['hex', 'Hexagon mosaic'], ['comic', 'Comic book panels'], ['pixel', '16-bit pixel']];
const stageLook = (theme) => choose(theme, 'ink.stageLook', 'Stage Select look', STAGE_LOOKS);

// ---------- HallFlix Modes ----------
// Whole-site styles under Appearance → HallFlix Modes, one pill each. A mode has its own on/off switch and its own
// parts; turning it off keeps every choice for next time. Arcade is the first; new modes join MODES.
const MODES = [['arcade', 'Arcade', 'Fighting-game HallFlix: stage select, fighter profiles, rounds, K.O.s and unlocks']];
const modeOn = (theme, id) => theme.modes?.[id]?.enabled === true;
const A_ = (k) => `modes.arcade.${k}`;
function modesView(theme, id, dev, ctx = {}) {
  // The sign-in section is its own page in the menu, so it opens without the other sections' tabs in the way.
  if (id === 'arcade' && ctx.section === 'signin') return html`<div class="tools arc-back"><a class="btn sm" href="#pictures">All pictures and videos</a><a class="btn sm" href="#modes/arcade">Other Arcade settings</a></div>${arcadeMode(theme, dev, ctx)}`;
  return html`<div class="tabs modepills" role="tablist" aria-label="Modes">${MODES.map(([k, name]) => html`<button role="tab" data-tab="mode-${k}" class="${id === k ? 'on' : ''}" aria-selected="${id === k}">${name}<span class="pill ${modeOn(theme, k) ? 'ok' : ''}">${modeOn(theme, k) ? 'On' : 'Off'}</span></button>`)}
      <a class="btn sm" href="#look">Back to Look and feel</a></div>
    <p class="muted small">Each mode restyles the whole site at once. Switch one on or off here, and fine-tune its parts below; your choices are kept while it’s off. More modes will appear here as pills.</p>
    ${id === 'arcade' ? arcadeMode(theme, dev, ctx) : ''}`;
}
// Arcade's settings, in sections (a row of pills under the mode switch). Everything fighting-game lives here:
// the mode's own parts, the menus and Stage Select, and the character select sign-in with its title screen.
const ARCADE_SECTIONS = [['overview', 'Overview', 'The on/off switch, and what’s in each section'], ['menus', 'Menus and Stage Select', 'Fighting-game menus, the Stage Select look, frames, library frames and comic panels'],
  ['signin', 'Sign-in', 'The character select screen, its characters and extras, and the PRESS START title screen'], ['watching', 'Title pages and player', 'Fighter profiles, VS screens, rounds, health bars, K.O.s and CONTINUE?'],
  ['browsing', 'Browsing', 'Fighter-card posters, character select search, Main Event, moods, row names and tiers'], ['people', 'People and profiles', 'High scores, weekly challenges, fighter bios, Change character and the options screen'],
  ['together', 'Together, music and books', 'Versus watch parties, the controller remote, Sound Test and story mode'], ['moments', 'Moments and sound', 'Loading tips, combo pop-ups, GAME OVER, results, attract mode, the announcer, hits and shake']];
const arcadeSection = (k) => (ARCADE_SECTIONS.some(([id]) => id === k) ? k : 'overview');
function arcadeMode(theme, dev, ctx = {}) {
  const on = modeOn(theme, 'arcade'), A = theme.modes?.arcade || {}, clips = A.voice?.clips || {};
  const sec = arcadeSection(ctx.section), { people = [], libraries = [], libs = {} } = ctx;
  const part = (k, label, hint) => html`<div>${check(theme, A_(k), label)}${hint ? html`<p class="muted small">${hint}</p>` : ''}</div>`;
  const arena = theme.login?.style === 'arena';
  const SECTION = {
    overview: () => html`<div class="card gpt-main mode-switch"><h2>Arcade mode <span class="pill ${on ? 'ok' : ''}">${on ? 'On' : 'Off'}</span></h2>
      <p class="muted small">${MODES[0][2]}. Turning it on also turns on the fighting-game menus. Turning it off switches off everything arcade (the menus, Stage Select, frames, the character select sign-in and the title screen) and keeps all your choices for next time.</p>
      <div class="tools"><button class="btn ${on ? '' : 'primary'}" data-mode-on="arcade" data-to="${on ? 'off' : 'on'}">${on ? 'Turn Arcade mode off' : 'Turn Arcade mode on'}</button>
        <button class="btn sm" data-gpt-preview="#/">Preview Home</button><button class="btn sm" data-pv-hash="#/search/a">Preview search</button><button class="btn sm" data-pv-hash="#/me">Preview My HallFlix</button></div></div>
    <div class="card"><h2>Where everything is</h2><div class="arc-map">${ARCADE_SECTIONS.filter(([k]) => k !== 'overview').map(([k, name, what]) => html`<button class="arc-go" data-asec="${k}"><b>${name}</b><span>${what}</span></button>`)}</div>
      <p class="muted small">Your own colours, backgrounds, logos and library pictures stay in Look and feel and Sign-in page; Arcade only adds the fighting-game layer on top.</p></div>`,
    menus: () => html`<div class="card"><h2>Menus and frames</h2>
      ${check(theme, 'ink.menus', 'Fighting-game menus across HallFlix')}
      <div class="gpt-parts">${arcadeParts.map(([key, label, hint]) => html`<div>${check(theme, 'ink.parts.' + key, label)}<p class="muted small">${hint}</p></div>`)}</div>
      ${stageLook(theme)}
      <p class="muted small">How the library menu on Home (and the Stages switcher) is laid out. Each look uses your own library tile pictures, logos and tile videos.</p>
      ${choose(theme, 'ink.style', 'Frame style', [['off', 'Original'], ['rush', 'Paint Rush'], ['burst', 'Comic Burst'], ['gilded', 'Crown Strike']])}
      ${check(theme, 'ink.media', 'Also accent focused posters, library tiles, row headings and details tabs')}</div>
    ${!dev && libraries.length ? html`<div class="card"><h2>Library frames</h2>
      <p class="muted small">A frame around each library page, on every device. Choose Current theme to remove it. Your pictures and videos stay unchanged.</p>
      ${libraries.map((l) => html`<label class="f"><span>${l.name}</span><select data-gpt-frame="${l.id}">
        ${[['', 'Current theme'], ['gold', 'Arena Gold'], ['glass', 'Midnight Glass']].map(([id, title]) => html`<option value="${id}" ${(libs[l.id]?.arenaFrame || '') === id ? 'selected' : ''}>${title}</option>`)}
      </select></label>`)}</div>` : ''}
    ${!dev ? libraries.map((l) => comicCard(l, libs[l.id] || {}, theme)) : ''}`,
    signin: () => html`<div class="card"><h2>Character select sign-in</h2>
      <p class="muted small">The fighting-game way to pick a profile. The background, music, logo and what plays after signing in are further down; the pictures are all in <a href="#pictures">Pictures and videos</a> too.</p>
      ${choose(theme, 'login.style', 'Sign-in style', [['classic', 'Classic: a row of profile pictures'], ['arena', 'Character select: like a fighting game']])}
      ${part('signinStats', 'Main genre and win streak on profile cards', 'Shown under the name on the character select screen (needs Arcade mode on)')}
      <div class="tools"><button class="btn sm" data-gpt-preview="#/signin">Preview sign-in</button><button class="btn sm" data-gpt-preview="#/title">Preview title screen</button></div></div>${titleCard(theme)}${arena ? html`${arenaCards(theme, people)}${signinBasics(theme, people)}` : html`<div class="card"><h2>Character select screen</h2><p class="muted small">Choose Character select above to set up the layouts, characters and extras. Classic’s own settings are on <a href="#look/signin">its page</a>.</p></div>`}`,
    watching: () => html`<div class="card"><h2>Title pages</h2><div class="gpt-parts">
      ${part('profile', 'Fighter profile', 'Stat bars (rating, how far you’ve got, length), Fight instead of Play, and episodes as a Move list stamped K.O.')}
      ${part('legend', 'Button prompts on TVs', 'OK, Back and Move list along the bottom, like a game’s controls')}</div>
      <h3 class="sub">Title page style</h3>
      ${choose(theme, A_('titleStyle'), 'Style', [['current', 'Current Arcade: stat bars over the backdrop'],
        ['coastal', 'Coastal Rush: ivory paper, navy lettering, coral and teal, with the poster framed on the right'],
        ['sunset', 'City Sunset: indigo and magenta, smoked-glass plates, with the poster framed on the right'],
        ['city', 'City Art: a painted city scene behind the title, the poster on a lit stand']])}
      ${theme.modes?.arcade?.titleStyle === 'city' ? html`
        ${choose(theme, A_('scene'), 'City scene', [['auto', 'Auto: by the time of day'], ['la-morning', 'Downtown AM'], ['la-midday', 'Hollywood Midday'],
          ['la-golden', 'Golden Hour'], ['la-ridge', 'Sunset Ridge'], ['la-twilight', 'Hollywood Dusk'], ['memphis', 'Memphis: Beale Street'], ['backdrop', 'The title’s own backdrop']])}
        ${choose(theme, A_('sceneLayout'), 'Scene layout', [['full', 'Full: the city fills the whole background, the poster in its box on the right'],
          ['split', 'Split: the city on the left behind the title, the title’s own backdrop on the right']])}
        ${theme.modes?.arcade?.sceneLayout === 'split' ? range(theme, A_('sceneSplit'), 'Where they meet (% across)', 30, 70, 1, 50) : ''}
        ${range(theme, A_('sceneOpacity'), 'City visibility (%)', 0, 100, 1, 100)}
        ${range(theme, A_('sceneShade'), 'Shading behind the text (%)', 0, 100, 1, 100)}
        ${choose(theme, A_('cityType'), 'Title lettering', [['scene', 'Follow the scene (script for Midday and Memphis, block for the rest)'], ['block', 'Block: heavy gold italic'], ['script', 'Script: ivory brush script']])}
        <p class="muted small">Auto: Downtown AM 6–11, Hollywood Midday 11–4, Golden Hour 4–5, Sunset Ridge 5–7, Hollywood Dusk 7–8, Memphis 8 at night to 6, by each viewer’s own clock. A title with a backdrop you chose in Artwork Studio always shows that instead; an uploaded title logo is always used.</p>` : ''}
      ${choose(theme, A_('titleArt'), 'Right side shows', [['poster', 'The title’s own poster'], ['both', 'The poster, with the profile’s fighter art beside it'],
        ['fighter', 'The profile’s fighter art instead of the poster'], ['none', 'Nothing: just the backdrop']])}
      ${choose(theme, A_('posterAngle'), 'Poster angle', [['slant', 'Slanted 3D: turned toward the title, with a thick edge and a floor reflection'], ['flat', 'Flat: straight on']])}
      <p class="muted small">Coastal Rush, City Sunset and City Art are for movies and shows, and need Fighter profile on. The poster is the one HallFlix already has for the title, shown whole and untouched; your backdrop and title logo stay as they are. Fighter art is each profile’s full-length picture from Sign-in → Characters (a profile without one just shows the poster).</p>
      <button class="btn sm" data-pv-title>Preview a title page</button></div>
    <div class="card"><h2>In the player</h2><div class="gpt-parts">
      ${part('vs', 'VS screen', 'You against the title while it gets ready')}
      ${part('round', 'Round intro', '“Round 4 · Fight!” as an episode starts (not when resuming)')}
      ${part('hud', 'Health-bar HUD', 'Time watched and time left as two health bars, with a minutes-left clock')}
      ${part('combo', 'Episode combo counter', 'Episodes watched back to back count up')}
      ${part('superSkip', 'Super move: Skip intro', 'The Skip intro button fills like a super meter')}
      ${part('pause', 'Pause screen', 'Resume, Move list, Subtitles, Settings and Quit')}
      ${part('ko', 'K.O. splash', 'K.O. as a title ends; Perfect when nothing was skipped; Season clear after a season’s last episode')}
      ${part('continue', 'CONTINUE? countdown', 'Instead of the small Up next box: a stopwatch counting down, Play next or Cancel, and the next episode as a slanted Next challenger board with the show’s poster')}</div>
      ${range(theme, A_('continueSeconds'), 'Countdown (seconds)', 3, 30, 1, 10)}
      <button class="btn sm" data-pv-play>Try it: play a title in the preview</button></div>`, browsing: () => html`<div class="card"><h2>Browsing</h2><div class="gpt-parts">
      ${part('posters', 'Posters as fighter cards', 'Notched frames that light up gold, magenta and cyan, a name plate on the poster in focus, rating plates and K.O. stamps on watched titles')}
      ${part('select', 'Search as character select', 'Results as a fighter grid with a big preview, Confirm and Random select')}
      ${part('challenger', 'Here comes a new challenger!', 'Announces the newest arrival once, the first time each profile opens Home after it’s added')}
      ${part('training', 'Training mode row', 'A Home row of titles not watched yet, with their clip or trailer')}
      ${part('ladder', 'Collections as an arcade ladder', 'Climb a collection in order, with the last one as the boss')}
      ${part('card', 'Player card and unlocks', 'Rank, level, stats and badges at the top of My HallFlix, worked out from what each profile has watched')}
      ${part('mainEvent', 'Main Event spotlight', 'The Home and library banner pairs two similar titles: “Tonight’s main event: X vs Y”, pick a side')}
      ${part('difficulty', 'Moods as difficulty select', 'Cozy is Easy, Funny Normal, Intense Hard, Dark Nightmare, with skull pips')}
      ${part('roulette', 'Surprise me as Random select', 'Slanted portraits spin and land with a flash and a “Random select!” call')}
      ${part('rowNames', 'Arcade row names', 'My List becomes Roster, Recently added New challengers, Continue watching Unfinished fights, Top rated Hall of Fame')}
      ${part('stageIntro', 'Stage intros on library pages', '“STAGE 02 · SHOWS” slides across as a library opens, and the filters become fighting-style chips')}
      ${part('tiers', 'Ratings as tiers', 'S, A, B, C and D badges instead of star scores on posters, banners and title pages')}</div></div>`, people: () => html`<div class="card"><h2>People and profiles</h2><div class="gpt-parts">
      ${part('scores', 'High scores', 'A household leaderboard (initials, K.O.s this month, best combo) on My HallFlix and now and then in attract mode')}
      ${part('challenges', 'Weekly challenges', 'Three new challenges every Monday; clearing one earns the Weekly champion badge')}
      ${part('bios', 'Cast pages as fighter bios', 'A notched photo frame, stats as power bars and their titles as a move list')}
      ${part('changeChar', 'Switch profile as Change character', 'A quick character select; the chosen profile is ready on the sign-in screen')}
      ${part('options', 'Profile menu as an options screen', 'The menu styled like a game’s settings screen')}</div></div>`, together: () => html`<div class="card"><h2>Together, music, books and comics</h2><div class="gpt-parts">
      ${part('versus', 'Versus mode watch parties', '“Player 2 has entered the ring!”, P1/P2/P3 badges for each watcher, reactions as hit sparks')}
      ${part('controller', 'Phone remote as a controller', 'A D-pad, A/B buttons, Start and Select instead of plain controls')}
      ${part('soundTest', 'Music player as a Sound Test', '“BGM 01” track numbers and the album as the stage')}
      ${part('story', 'Story mode for books and comics', 'Chapters and issues as a chapter select, and “Chapter clear!” when one is finished')}</div></div>`, moments: () => html`<div class="card"><h2>Moments across the site</h2><div class="gpt-parts">
      ${part('loading', 'NOW LOADING with tips', 'Fighter-style tips while pages and videos load, instead of plain spinners')}
      ${part('toasts', 'Messages as combo pop-ups', '“Added to roster!” and “Marked as K.O.!” punch in from the side')}
      ${part('gameOver', 'GAME OVER errors', 'Errors offer “Continue?” with a countdown to try again; empty lists say “No challengers yet”')}
      ${part('results', 'Year in review as a results screen', 'Tournament tallies, your rank and a big “You win!”')}
      ${part('unlocked', 'New move unlocked!', 'Announces a new episode of a show on your roster or one you’ve started')}</div></div>
    <div class="card"><h2>Attract mode</h2>
      ${part('attract', 'Attract mode instead of the screensaver', 'Clips of your titles with PRESS START flashing, like a cabinet waiting for a player. It shows wherever the screensaver is set to show (Artwork → Screensaver).')}
      ${range(theme, A_('attractMinutes'), 'Starts after (minutes idle)', 1, 60, 1, 5)}</div>
    <div class="card" data-voice><h2>Announcer</h2>
      ${check(theme, A_('announcer'), 'Announcer calls')}
      ${check(theme, A_('voice.builtin'), 'Use the device’s own voice for calls without a clip')}
      ${range(theme, A_('voice.volume'), 'Announcer volume', 0, 1, 0.05, 0.9)}
      <p class="muted small">Press ▶ to hear a call. Upload a clip to use your own announcer (MP3, M4A, OGG or WAV). Viewers who turn sounds off in their profile menu don’t hear the announcer either.</p>
      <div class="sfx">${CALL_NAMES.map(([k, name, desc]) => html`<div class="sfx-row">
        <button class="btn sm sfx-play" data-voice-play="${k}" title="Play this call" aria-label="Play ${name}">▶</button>
        <div class="grow"><b>${name}</b><span>${clips[k]?.url ? html`Your clip: ${clips[k].name || fileName(clips[k].url)}` : desc}</span></div>
        <button class="btn sm" data-voice-up="${k}">${clips[k]?.url ? 'Replace' : 'Upload'}</button>
        ${clips[k]?.url ? html`<button class="btn sm danger" data-voice-clear="${k}" title="Use the built-in voice">✕</button>` : ''}</div>`)}</div></div>
    <div class="card"><h2>Hits and shake</h2><div class="gpt-parts">
      ${part('hits', 'Hit sounds', 'A punchy hit when you confirm something: Play, Confirm, Accept challenge')}
      ${part('shake', 'Screen shake', 'A small shake on hits, K.O.s and new challengers. Skipped for anyone who asks their device for less motion.')}</div></div>`,
  };
  return html`<div class="gpt-design mode-arcade ${on ? '' : 'mode-off'}">
    ${sec === 'signin' ? '' : html`<div class="tabs arc-secs" role="tablist" aria-label="Arcade sections">${ARCADE_SECTIONS.map(([k, name]) => html`<button role="tab" data-asec="${k}" class="${sec === k ? 'on' : ''}" aria-selected="${sec === k}">${name}</button>`)}</div>`}
    ${sec === 'overview' ? '' : html`<p class="muted small arc-state">Arcade mode is <b>${on ? 'on' : 'off'}</b>.${on ? '' : ' Everything here is kept and comes back when you turn it on (in Overview).'}</p>`}
    ${SECTION[sec]()}
    ${dev ? html`<p class="muted small">You’re editing for ${dev === 'phone' ? 'phones' : 'TVs'}: anything you change here applies there only.</p>` : ''}
  </div>`;
}


// The character select's layouts (login.arena.layout); all but Versus and Roster show each profile's arcade stats.
const SIGNIN_LAYOUTS = [['versus', 'Versus: art and close-up with a bottom roster'], ['roster', 'Roster: the art on one side, a grid of portrait tiles on the other'],
  ['carousel', '3D carousel: a turning ring of fighters with the chosen one at the front'], ['slices', 'Slanted slices: the full art at the side, close-ups in diagonal strips'],
  ['cpu', 'P1 vs CPU: your fighter against the poster of what you’re in the middle of'], ['dossier', 'Dossier: the full art on the left, the fighter file on the right'],
  ['license', 'License: the full art on the left, a fighter license on the right'],
  ['comic', 'Comic cover: the full art as the cover star, a fighter file beside it'], ['magazine', 'Magazine cover: the full art as the cover shot, a fighter license beside it']];
const SIGNIN_NEW = [['hivecard', 'Honeycomb license: the full art on the left, the license at the top right, hex tiles under it'],
  ['tag', 'Tag team: your fighter up front with two assists behind; the others tag in'], ['tower', 'Arcade tower: a floor for each profile; the chosen one lights up'],
  ['bracket', 'Tournament bracket: profiles down both sides, the chosen one through to the final'], ['cabs', 'Arcade row: an arcade cabinet for each profile; the chosen one powers up'],
  ['holo', 'Hologram pods: everyone flickers in a tube; the chosen one turns solid'], ['bounty', 'Bounty board: wanted posters, with this month’s K.O.s as the bounty']];
// The first round's layouts, brought back as they were.
const SIGNIN_BACK = [['lineup', 'Lineup: fighters standing side by side; the chosen one steps forward'], ['hive', 'Honeycomb: P1’s art, a cluster of hex tiles, and P2 waiting to join'],
  ['cards', 'Fighter cards: a fanned hand; press the chosen card to turn it over'], ['pixel', '16-bit: a pixel grid, then a flight to the home stage'],
  ['eyes', 'Eye strip: a band zoomed in on the eyes, the full art behind'], ['jumbo', 'Jumbotron: the close-up on a big screen above the full art on a lit stage'],
  ['intro', 'Character intro: the full art, and the close-up on a TV beside the stats'], ['hud', 'Health bar HUD: the close-up at the end of a big health bar, the full art below'],
  ['cabinet', 'Cabinet art: the close-up on the glowing marquee, the full art down the side'], ['reveal', 'Zoom-in reveal: close-up tiles; picking one zooms out to the full art with a flash']];
/** The Layout dropdown, in groups. */
const layoutChoice = (cur) => html`<label class="f"><span>Layout</span><select data-path="login.arena.layout">${[['New', SIGNIN_NEW], ['Brought back', SIGNIN_BACK], ['The others', SIGNIN_LAYOUTS]].map(([name, list]) =>
  html`<optgroup label="${name}">${list.map(([v, n]) => html`<option value="${v}" ${cur === v ? 'selected' : ''}>${n}</option>`)}</optgroup>`)}</select></label>`;
// "Arrange on the preview" is on: the preview's character select pieces can be dragged and resized.
let arrangeOn = false;
/** Drag the character select's pieces into place on the preview (saved per layout in login.arena.place). */
function arrangeTools(theme) {
  const A = theme.login?.arena || {}, lay = A.layout || 'versus', placed = Object.keys(A.place?.[lay] || {});
  const names = { card: ['dossier', 'comic'].includes(lay) ? 'the file' : ['license', 'magazine', 'hivecard'].includes(lay) ? 'the license' : 'the name card', art: 'the full-length art', cover: 'the cover', poster: 'the CPU poster' };
  return html`<h3 class="sub">Arrange by dragging</h3>
    <p class="muted small">Turn this on, then in the preview drag a piece to move it, or drag a corner to make it bigger or smaller. Each layout keeps its own arrangement. It shows on TVs and computers; phones keep the layout’s own arrangement.</p>
    <div class="tools"><button class="btn sm ${arrangeOn ? 'primary' : ''}" data-arrange>${arrangeOn ? 'Done arranging' : 'Arrange on the preview'}</button>
      ${placed.map((k) => html`<button class="btn sm" data-arrange-reset="${k}">Put back ${names[k] || k}</button>`)}
      ${placed.length > 1 ? html`<button class="btn sm" data-arrange-reset="">Put everything back</button>` : ''}</div>`;
}
// What the fighter file (Dossier, Comic cover) and the fighter license (License, Magazine cover) say and show.
function cardEditor(theme, layout) {
  const F = (k) => `login.arena.file.${k}`, L = (k) => `login.arena.lic.${k}`;
  if (['dossier', 'comic'].includes(layout)) {
    return html`<h3 class="sub">Edit the file</h3>
      ${choose(theme, F('look'), 'Look', [['neon', 'Neon: dark plate with your arcade colours'], ['manila', 'Manila folder: a paper case file with a typed look'], ['glass', 'Glass: frosted, the background shows through']])}
      ${check(theme, F('number'), 'Show the file number (File 01, File 02…)')}${text(theme, F('label'), 'Line under the name (empty = none)', 'Household roster')}
      <p class="muted small">Rows on the file:</p><div class="gpt-parts">
        ${check(theme, F('style'), 'Fighting style')}${check(theme, F('rank'), 'Rank')}${check(theme, F('kos'), 'K.O.s this month')}
        ${check(theme, F('combo'), 'Best combo')}${check(theme, F('sig'), 'Signature move')}${check(theme, F('stage'), 'Home stage')}</div>
      ${check(theme, F('stamp'), 'Stamp on the file')}${text(theme, F('stampText'), 'Stamp says', 'Cleared to fight')}
      <p class="muted small">The close-up on the file follows “Show the close-up” and “Close-up size” (in Colours and sizes, and above).</p>`;
  }
  if (['license', 'magazine', 'hivecard'].includes(layout)) {
    return html`<h3 class="sub">Edit the license</h3>
      ${choose(theme, L('look'), 'Look', [['glass', 'Glass: see-through, with a holographic shine'], ['gold', 'Gold: a champion’s card'], ['dark', 'Dark: matte black with neon trim'], ['white', 'White: a plain photo ID']])}
      ${text(theme, L('title'), 'Big word at the top', 'HallFlix')}${text(theme, L('subtitle'), 'Words beside it', 'Fighter license')}
      ${check(theme, L('badge'), 'Class letter (S for Champion down to D for Bronze)')}
      ${check(theme, L('photo'), 'Photo (the close-up)')}${choose(theme, L('photoSide'), 'Photo on the', [['left', 'Left'], ['right', 'Right']])}
      ${check(theme, L('ghost'), 'The full-length art faded into the card')}
      <p class="muted small">Rows on the license:</p><div class="gpt-parts">
        ${check(theme, L('name'), 'Name')}${check(theme, L('style'), 'Style')}${check(theme, L('rank'), 'Rank')}${check(theme, L('stage'), 'Home stage')}
        ${check(theme, L('kos'), 'K.O.s this month')}${check(theme, L('combo'), 'Best combo')}${check(theme, L('sig'), 'Signature move')}</div>
      ${check(theme, L('signature'), 'Signature (the name, handwritten)')}${check(theme, L('barcode'), 'Barcode and card number')}${check(theme, L('holo'), 'Holographic shine')}`;
  }
  return '';
}
// Each newer layout's own size controls, shown right under the Layout choice.
function layoutSizes(theme, layout) {
  const fig = range(theme, 'login.arena.figureSize', 'Full-length art size (%)', 40, 160, 2, 100), cu = range(theme, 'login.arena.closeupSize', 'Close-up size (%)', 40, 160, 2, 100);
  const cover = html`${range(theme, 'login.arena.coverSize', 'Cover size (%)', 50, 120, 2, 100)}${range(theme, 'login.arena.coverArt', 'Image inside the cover (%)', 50, 200, 2, 100)}`;
  const size = (label) => range(theme, 'login.arena.ringSize', label, 50, 150, 2, 100);
  const S = {
    tag: html`${size('Fighter size (%)')}${cu}`, holo: html`${size('Pod size (%)')}${cu}`,
    tower: html`${size('Floor height (%)')}${fig}`, bracket: html`${size('Tile size (%)')}${fig}`, cabs: html`${size('Cabinet size (%)')}${fig}`, bounty: html`${size('Poster size (%)')}${fig}`,
    carousel: html`${range(theme, 'login.arena.ringSize', 'Fighter size (%)', 50, 150, 2, 100)}${range(theme, 'login.arena.ringSpread', 'How wide the ring is (%)', 40, 160, 2, 100)}${cu}`,
    slices: html`${fig}<p class="muted small">The strips show each character’s close-up, with its own position and zoom.</p>`,
    cpu: html`${fig}${range(theme, 'login.arena.cpuPoster', 'CPU poster size (%)', 50, 150, 2, 100)}${cu}
      ${choose(theme, 'login.arena.cpuReveal', 'Show the CPU poster (what each profile is in the middle of) for', [['open', 'Profiles without a password (others show “?” until signed in)'], ['all', 'Every profile, even ones with a password']])}`,
    dossier: html`${range(theme, 'login.arena.cardSize', 'File card size (%)', 50, 160, 2, 100)}${fig}${cu}`,
    comic: html`${cover}${range(theme, 'login.arena.cardSize', 'File card size (%)', 50, 160, 2, 100)}${cu}`,
    license: html`${range(theme, 'login.arena.cardSize', 'License size (%)', 50, 160, 2, 100)}${fig}`,
    hivecard: html`${range(theme, 'login.arena.cardSize', 'License size (%)', 50, 160, 2, 100)}${size('Hex tile size (%)')}${fig}
      ${check(theme, 'login.arena.platform', 'Platform under the character’s feet (glows in their neon colour)')}${theme.login?.arena?.platform === false ? '' : range(theme, 'login.arena.platformSize', 'Platform size (%)', 50, 160, 2, 100)}
      <p class="muted small">The tiles shrink by themselves when there isn’t room for them under the license.</p>`,
    magazine: html`${cover}${range(theme, 'login.arena.cardSize', 'License size (%)', 50, 160, 2, 100)}`,
  };
  return S[layout] ? html`<h3 class="sub">Sizes for this layout</h3>${S[layout]}<p class="muted small">Each character’s own position, size and zoom (in the cast list below) apply on top.</p>` : '';
}
function arenaCards(theme, people) {
  const A = theme.login?.arena || {};
  const c = (id) => `login.arena.cast.${id}`;
  const has = (id) => { const x = A.cast?.[id] || {}; return ['full', 'portrait', 'tile'].filter((k) => x[k]).length; };
  return html`<div class="card"><h2>Character select screen</h2>
      <p class="muted small">Profiles are picked like characters in a fighting game. Use the arrow keys to browse and press OK to confirm. In Spotlight, Tournament Arc, 3D carousel and Tag team, click once to center a profile and again to confirm. Other layouts preview on hover.
        Back on the grid opens the other ways to sign in.</p>
      ${layoutChoice(A.layout || 'versus')}
      ${(A.layout || 'versus') === 'versus' ? bottomRoster(theme) : ''}
      ${layoutSizes(theme, A.layout)}
      ${arrangeTools(theme)}
      ${cardEditor(theme, A.layout)}
      ${['versus', 'roster'].includes(A.layout || 'versus') ? '' : html`${check(theme, 'login.arena.stats', 'Show each profile’s arcade stats (rank, K.O.s this month, best combo, main genre)')}
        <p class="muted small">This layout draws over your sign-in background without covering it. A profile’s signature move only shows for profiles without a password.</p>`}
      ${text(theme, 'login.arena.title', 'Title at the top', 'CHOOSE YOUR PROFILE')}${image(theme, 'login.arena.titleImage', 'A picture instead of the title (a logo, for example)')}${text(theme, 'login.arena.pinTitle', 'Heading when asking for the PIN', 'ENTER YOUR PIN')}
      ${text(theme, 'login.arena.back', 'Left button', 'BACK')}${text(theme, 'login.arena.confirm', 'Right button', 'CONFIRM')}
      ${choose(theme, 'login.arena.font', 'Font', [['', 'Same as the theme’s title font'], ['Outfit', 'Outfit'], ['Audiowide', 'Audiowide'], ['Bebas Neue', 'Bebas Neue'], ['Inter', 'Inter'], ['Georgia', 'Georgia'], ['System', 'System']])}
      ${check(theme, 'login.arena.header', 'Show the title bar')}${check(theme, 'login.arena.bar', 'Show the bottom bar')}${check(theme, 'login.arena.nameplate', 'Show the name plate under the close-up')}
      ${check(theme, 'login.arena.grey', 'Grey out the profiles not chosen')}${check(theme, 'login.tileMotion', 'Motion (the art breathes, the crosshair turns, things slide in)')}
      ${choose(theme, 'login.arena.switchFx', 'Switching between profiles', [['glitch', 'Glitch: colour split and torn slices'], ['slide', 'Slide in'], ['cut', 'Instant']])}
      ${(theme.login?.arena?.switchFx || 'glitch') === 'glitch' ? range(theme, 'login.arena.glitchStrength', 'Glitch strength (%)', 10, 150, 5, 100) : ''}</div>
    <div class="card"><h2>Colours and sizes</h2>
      ${color(theme, 'login.arena.frame', 'Neon (the chosen tile, title bar, crosshair)')}${color(theme, 'login.arena.edge', 'Edges (tiles and buttons)')}
      ${color(theme, 'login.arena.gold', 'Close-up frame')}${color(theme, 'login.arena.plate', 'Plates (bars, buttons, name plate)')}
      ${choose(theme, 'login.arena.figureSide', 'Full-length art on the', [['left', 'Left (close-up on the right)'], ['right', 'Right (close-up on the left)']])}
      ${check(theme, 'login.arena.fullArt', 'Show the full-length art')}${check(theme, 'login.arena.closeup', 'Show the close-up (the framed portrait)')}
      ${['carousel', 'cpu', 'dossier', 'license', 'comic', 'magazine', 'reveal', ...SIGNIN_NEW.map(([v]) => v)].includes(A.layout) ? '' : range(theme, 'login.arena.closeupSize', 'Close-up size (%)', 40, 160, 2, 100)}
      <p class="muted small">Every layout shows both pictures: the full-length art and the close-up. Each character’s own position, size and zoom (in the cast list below) apply in all of them.</p>
      ${['slices', 'cpu', 'dossier', 'license', 'lineup', 'cards', ...SIGNIN_NEW.map(([v]) => v)].includes(A.layout) ? '' : range(theme, 'login.arena.figureSize', 'Full-length art size (%)', 40, 160, 2, 100)}${range(theme, 'login.arena.figureOpacity', 'Full-length art opacity (%): lower lets the background show through', 5, 100, 1, 100)}${range(theme, 'login.arena.tileWidth', 'Tile size (pixels wide)', 90, 240, 2, 150)}
      ${A.layout === 'pixel' ? range(theme, 'login.arena.columns', 'Tiles per row', 2, 8, 1, 4) : ''}
      ${A.layout === 'roster' ? html`${range(theme, 'login.arena.columns', 'Tiles per row', 2, 8, 1, 4)}${text(theme, 'login.arena.badge', 'Badge on the chosen tile (empty = none)', 'P1')}
        <p class="muted small">In the roster layout the close-up is not shown: each tile shows the close-up (or the tile picture), so tall pictures fit best. On phones it lays out like Versus.</p>` : ''}</div>
    <div class="card"><h2>Extras</h2>
      <p class="muted small">These work with every layout and draw over the sign-in background without covering it.</p>
      ${check(theme, 'login.arena.homeStage', 'Home stage: show the library each profile watches most under its name')}
      ${choose(theme, 'login.arena.pinPad', 'Typing the PIN', [['keyboard', 'The usual password field'], ['arcade', 'Arcade buttons: round buttons, each digit lands as a hit (typing still works)']])}
      ${choose(theme, 'login.arena.outro', 'After signing in', [['none', 'Go straight in'], ['vs', 'VS loading screen: your fighter against what you’re picking up'], ['victory', 'Victory pose: your fighter, a flash and a win line']])}
      <p class="muted small">Insert Coin is in the Title screen card above.</p></div>
    <div class="card"><h2>Your own graphics (optional)</h2>
      <p class="muted small">Replace any built-in piece with your own picture. PNGs with see-through areas work best; each is stretched to fit its spot.</p>
      ${image(theme, 'login.arena.emblem', 'Emblem: the crosshair on the chosen tile and the star in the bottom bar')}
      ${image(theme, 'login.arena.headerImage', 'Title bar plate')}${image(theme, 'login.arena.barImage', 'Bottom bar plate')}
      ${image(theme, 'login.arena.portraitFrame', 'Frame laid over the close-up (leave the middle see-through)')}</div>
    <div class="card"><h2>Characters</h2>
      <p class="muted small">Each profile’s art. Open one to edit it; the preview jumps to that profile. Anything left empty falls back: the tile uses the close-up, then the profile picture; the close-up uses the full-length art, then the profile picture.</p>
      ${people.length ? people.map((p) => html`<details class="cast" data-cast="${p.id}" ${castOpen.has(String(p.id)) ? raw('open') : ''}><summary><b>${p.name}</b><span class="muted small">${has(p.id) ? `${has(p.id)} of 3 pictures` : 'No art yet'}</span></summary>
        ${text(theme, `${c(p.id)}.name`, 'Name on the plate', p.name)}${color(theme, `${c(p.id)}.accent`, 'Own neon colour (empty = the screen’s)')}
        <h3 class="sub">Full-length art</h3>
        ${image(theme, `${c(p.id)}.full`, 'The whole character, standing (a transparent PNG cut-out looks best)')}
        ${range(theme, `${c(p.id)}.fullSize`, 'Size (%)', 30, 200, 1, 100)}${range(theme, `${c(p.id)}.fullOpacity`, 'Opacity (%), on top of the screen’s', 5, 100, 1, 100)}${range(theme, `${c(p.id)}.fullX`, 'Move left or right', -60, 60, 1, 0)}${range(theme, `${c(p.id)}.fullY`, 'Move up or down', -60, 60, 1, 0)}
        ${check(theme, `${c(p.id)}.flip`, 'Mirror it (face the other way)')}
        <h3 class="sub">Close-up</h3>
        ${image(theme, `${c(p.id)}.portrait`, 'The face in the gold frame (wide pictures fit best)')}
        ${range(theme, `${c(p.id)}.portraitZoom`, 'Zoom (%)', 100, 400, 5, A.cast?.[p.id]?.portrait ? 100 : 240)}${range(theme, `${c(p.id)}.portraitX`, 'Which part: left to right', 0, 100, 1, 50)}${range(theme, `${c(p.id)}.portraitY`, 'Which part: top to bottom', 0, 100, 1, A.cast?.[p.id]?.portrait ? 30 : 8)}
        ${A.layout === 'eyes' ? html`<h3 class="sub">Eye strip</h3><p class="muted small">The close-up picture, much closer in. Aim it at the eyes.</p>
          ${range(theme, `${c(p.id)}.eyesZoom`, 'Zoom (%)', 100, 600, 5, Math.min(600, Math.round((A.cast?.[p.id]?.portraitZoom ?? (A.cast?.[p.id]?.portrait ? 100 : 240)) * 1.8)))}
          ${range(theme, `${c(p.id)}.eyesX`, 'Which part: left to right', 0, 100, 1, A.cast?.[p.id]?.portraitX ?? 50)}${range(theme, `${c(p.id)}.eyesY`, 'Which part: top to bottom', 0, 100, 1, A.cast?.[p.id]?.portraitY ?? (A.cast?.[p.id]?.portrait ? 30 : 8))}` : ''}
        <h3 class="sub">Tile</h3>
        ${image(theme, `${c(p.id)}.tile`, 'The small picture in the grid')}
        ${range(theme, `${c(p.id)}.tileZoom`, 'Zoom (%)', 100, 400, 5, 100)}${range(theme, `${c(p.id)}.tileX`, 'Which part: left to right', 0, 100, 1, 50)}${range(theme, `${c(p.id)}.tileY`, 'Which part: top to bottom', 0, 100, 1, 40)}
        <div class="tools"><button class="btn sm danger" data-cast-reset="${p.id}">Remove ${p.name}’s art</button></div></details>`)
      : html`<p class="muted small">No profiles yet.</p>`}</div>`;
}

const afterCard = (theme) => html`<div class="card"><h2>After signing in</h2>
      <p class="muted small">The loading screen shows for a moment while HallFlix opens, including right after someone signs in. Each device picks up a change the next time it opens HallFlix.</p>
      ${image(theme, 'splash.image', 'Loading screen picture (empty = your HallFlix logo from Logo above)')}
      ${range(theme, 'splash.size', 'Size (% of the usual size)', 30, 250, 5, 100)}
      ${choose(theme, 'splash.motion', 'Motion', [['pulse', 'Pulse (the usual)'], ['breathe', 'Breathe slowly'], ['glow', 'Glow on and off'], ['still', 'Still']])}
      ${color(theme, 'splash.background', 'Background colour (empty = the theme’s)')}
      <h3 class="sub">Welcome ident</h3>
      ${image(theme, 'splash.video', 'A short video that plays after signing in (MP4 or WebM; a GIF works as the loading picture instead)')}
      ${choose(theme, 'splash.when', 'When it plays', [['signin', 'Right after someone signs in'], ['open', 'Each time HallFlix opens (once per visit)'], ['never', 'Never (keep it for later)']])}
      ${choose(theme, 'splash.audio', 'Sound while it plays', [['own', 'Its own sound'], ['music', 'Keep the sign-in music playing (the video is silent)'], ['silent', 'Silent']])}
      <p class="muted small">It plays without any player controls, on TVs too. A browser that blocks sound plays it silently.</p>
      <p class="muted small">Anyone can skip it with any key, a tap, or the Skip button. It never runs longer than 30 seconds.</p></div>`;

/** Rest an intro's preview on its last frame, where its name and tagline show. */
const introRest = (v) => {
  const end = Math.min(v.duration, 30) - 0.05;
  if (end > 0 && Math.abs(v.currentTime - end) > 0.1) v.currentTime = end;
};
/** An intro video for each profile, played after that profile signs in, instead of the shared welcome ident. */
const introCard = (theme, people) => {
  const S = theme.splash || {};
  return html`<div class="card" data-intros><h2>Profile intros</h2>
    <p class="muted small">Give a profile its own animation. It plays right after the correct password, before HallFlix opens. A profile without one gets the shared welcome ident, if there is one.</p>
    ${S.when === 'never' ? html`<p class="small"><b>Switched off for now:</b> “When it plays” under After signing in is set to Never.</p>`
      : S.when === 'open' ? html`<p class="muted small">“When it plays” under After signing in is set to each time HallFlix opens, so these play then too.</p>` : ''}
    ${people.length ? people.map((p) => {
      const key = `splash.profiles.${p.id}`, own = S.profiles?.[p.id] || {}, url = own.video || '', titled = own.showTitle !== false;
      return html`<div class="pintro"><h3 class="sub">${p.name}</h3>
        <div class="f block"><span>${p.name}’s intro video (MP4 or WebM)</span><div class="imgrow">
          <input type="text" data-path="${key}.video" value="${url}" placeholder="Upload a video, or paste a link">
          <button class="btn sm" data-upload="${key}.video" data-accept="video/mp4,video/webm">Upload</button>
          ${url ? html`<button class="btn sm danger" data-clear="${key}.video" title="Remove">✕</button>` : ''}</div></div>
        ${url ? html`<div class="pintro-p" data-intro="${p.id}" data-name="${p.name}"><video class="pintro-v" data-lazy="${url}" preload="none" playsinline></video></div>
          <div class="tools"><button class="btn sm" type="button" data-intro-play>Play it</button><button class="btn sm" type="button" data-intro-end>Play the last seconds</button></div>
          <label class="check"><input type="checkbox" data-path="${key}.showTitle" ${titled ? 'checked' : ''}> Flash a name and tagline across the last 3 seconds</label>
          ${titled ? html`<label class="f"><span>Name</span><input type="text" data-path="${key}.title" value="${own.title || ''}" maxlength="40" placeholder="${p.name} has entered!"></label>
            <label class="f"><span>Tagline</span><input type="text" data-path="${key}.tagline" value="${own.tagline || ''}" maxlength="80" placeholder="Optional: a line under the name"></label>
            <p class="muted small">Leave the name empty for “${p.name.toUpperCase()} HAS ENTERED!”. If the video already has words at the end, untick the box so they don’t double up.</p>` : ''}
          ${choose(theme, `${key}.audio`, 'Sound', [['own', 'Its own sound'], ['music', 'Keep the sign-in music playing (the video is silent)'], ['silent', 'Silent']], 'Same as the welcome ident')}` : ''}</div>`;
    }) : html`<p class="muted small">No profiles yet.</p>`}
    <p class="muted small">5 to 8 seconds works well; it stops at 30 seconds and can be skipped. Fire TV and phones get a 1080p copy, made in the background after you save.</p></div>`;
};

/** The game-style title screen before the sign-in page: a background, the logo, START, then a cinematic video. */
const titleCard = (theme) => {
  const S = theme.login?.start || {};
  return html`<div class="card" data-titlescreen><h2>Title screen</h2>
    ${check(theme, 'login.start.enabled', 'Show a title screen before the sign-in page, like a video game’s opening screen')}
    ${S.enabled ? html`
      ${image(theme, 'login.start.image', 'Background picture or looping video (empty uses the sign-in background)')}
      ${range(theme, 'login.start.dim', 'Darken the background', 0, 0.95, 0.05, 0.25)}${check(theme, 'login.start.still', 'Keep the background still (no slow drift)')}
      ${check(theme, 'login.start.hideLogo', 'Hide the logo')}${image(theme, 'login.start.logo', 'A different logo or title art here (empty uses the site logo)')}
      <h3 class="sub">Where things sit</h3>
      <p class="muted small">Drag the logo, START and the extra words straight on the preview (it switches to “Title screen”), or use the sliders.
        Places are the centre of each piece, in % across and down the screen, so they land in the same spot on a TV, a computer and a phone.
        <button class="btn small" type="button" data-ts-reset>Put everything back</button></p>
      ${range(theme, 'login.start.logoX', 'Logo: across (%)', 0, 100, 0.5, 50)}${range(theme, 'login.start.logoY', 'Logo: down (%)', 0, 100, 0.5, 38)}
      ${range(theme, 'login.start.logoSize', 'Logo size (%)', 30, 250, 5, 100)}
      ${text(theme, 'login.start.button', 'Button words', 'PRESS START')}
      ${check(theme, 'login.start.coin', 'Insert Coin: a blinking “INSERT COIN” under START and a credits counter that ticks up when START is pressed')}
      ${range(theme, 'login.start.buttonX', 'START: across (%)', 0, 100, 0.5, 50)}${range(theme, 'login.start.buttonY', 'START: down (%)', 0, 100, 0.5, 78)}
      ${range(theme, 'login.start.buttonSize', 'START size (%)', 40, 250, 5, 100)}
      ${choose(theme, 'login.start.font', 'Font (START and the extra words)', [['', 'Same as the theme’s title font'], ['Outfit', 'Outfit'], ['Audiowide', 'Audiowide'], ['Bebas Neue', 'Bebas Neue'], ['Inter', 'Inter'], ['Georgia', 'Georgia'], ['System', 'System']])}
      ${color(theme, 'login.start.color', 'START colour (empty = white with the accent glow)')}${check(theme, 'login.start.steady', 'Keep START steady (no blinking)')}
      ${text(theme, 'login.start.line', 'Extra words (optional: a tagline, “© 2026 HallFlix”, a version number)', '')}
      ${range(theme, 'login.start.lineX', 'Extra words: across (%)', 0, 100, 0.5, 50)}${range(theme, 'login.start.lineY', 'Extra words: down (%)', 0, 100, 0.5, 94)}
      ${range(theme, 'login.start.lineSize', 'Extra words size (%)', 40, 300, 5, 100)}${color(theme, 'login.start.lineColor', 'Extra words colour (empty = soft white)')}
      ${check(theme, 'login.start.autoMusic', 'Start the sign-in music as soon as the title screen appears (even if a visitor paused it before)')}
      <h3 class="sub">Cinematic after START</h3>
      ${image(theme, 'login.start.video', 'A short video that plays after START (MP4 or WebM; empty goes straight to sign-in)')}
      ${choose(theme, 'login.start.videoSound', 'Sound during the video', [['music', 'Keep the sign-in music playing (the video is silent)'], ['own', 'The video’s own sound (the music dips, then comes back)']])}
      ${choose(theme, 'login.start.when', 'When it shows', [['visit', 'Once each visit'], ['always', 'Every time the sign-in page opens']])}
      <p class="muted small">HallFlix opens only when START itself is pressed: a click, a tap, or OK on a TV remote while START is highlighted. The download box is switched on or off under Get the apps. The video can be skipped with any button, a tap, or Skip.
        The sign-in music from the Music card starts here and carries on, without restarting, through the video and the sign-in page.
        A web browser may wait for the first tap before playing sound, so there the music begins when START is pressed; the Fire TV and phone apps play it straight away.
        For Fire TV, an H.264 MP4 at 1080p plays most smoothly.</p>
      <p class="muted small">In the preview, “Title screen” shows it on its own (START plays the flash and the video, then comes back); “Sign-in page” shows it as visitors meet it, leading into sign-in.</p>` : ''}</div>`;
};

function signinCards(theme, people = []) {
  const L = theme.login || {};
  const x = L.x || 'center', y = L.y || 'middle';
  const split = L.layout === 'split';
  const arena = L.style === 'arena';
  const styleCard = html`<div class="card"><h2>Style</h2>${choose(theme, 'login.style', 'How profiles are chosen', [['classic', 'Classic: a row of profile pictures'], ['arena', 'Character select: like a fighting game']])}
    <p class="muted small">${arena ? 'The character select screen (layouts, characters, extras) and the PRESS START title screen are set up in HallFlix Modes → Arcade → Sign-in. This page keeps the background, music and logo.' : 'The PRESS START title screen and the character select are set up in HallFlix Modes → Arcade → Sign-in.'}
      ${theme.modes?.arcade?.enabled === true ? '' : ' They only show while Arcade mode is on; with it off, the sign-in page is Classic.'}</p>
    <div class="tools"><a class="btn sm" href="#modes/arcade/signin">Open Arcade → Sign-in</a></div></div>`;
  if (arena) return html`${styleCard}${signinBasics(theme, people)}`;
  return classicCards(theme, people, styleCard, { x, y, split, L });
}
/** What the character select sign-in shares with every other: background, music, what plays after, intros and logo. */
const signinBasics = (theme, people) => html`<div class="card"><h2>Sign-in background</h2>${image(theme, 'login.image', 'Sign-in background picture or video')}
      ${range(theme, 'login.dim', 'Darken the whole screen', 0, 0.95, 0.05)}${range(theme, 'login.blur', 'Blur the whole picture', 0, 30, 1)}</div>
    ${musicCard(theme)}
    ${afterCard(theme)}
    ${introCard(theme, people)}
    <div class="card"><h2>Logo</h2>${choose(theme, 'login.logoPlace', 'Logo', [['hidden', 'Hidden'], ['corner', 'Top-left corner']])}
      ${range(theme, 'login.logoSize', 'Size (pixels tall)', 40, 340, 5)}${image(theme, 'login.logo', 'A different logo for this page (empty uses the site logo)')}</div>`;
function classicCards(theme, people, styleCard, { x, y, split, L }) {
  return html`${styleCard}<div class="card"><h2>Layout</h2>${choose(theme, 'login.layout', 'Layout', [['floating', 'A box over the picture'], ['split', 'A side panel, with the picture beside it']])}
      ${split ? html`${choose(theme, 'login.side', 'Panel side', [['left', 'Left'], ['right', 'Right']])}${range(theme, 'login.sideWidth', 'Panel width (% of the screen)', 20, 70, 1, 33)}
        ${choose(theme, 'login.sidePicture', 'Picture', [['beside', 'Beside the panel'], ['behind', 'Full screen, behind the panel']])}
        ${color(theme, 'login.sideColor', 'Panel colour (empty uses the theme background)')}${range(theme, 'login.sideOpacity', 'Panel shade (0 = see-through, 1 = solid)', 0, 1, 0.02, 0.96)}
        ${range(theme, 'login.sideBlur', 'Frost (blur the picture behind the panel)', 0, 40, 1, 0)}
        ${choose(theme, 'login.sideEdge', 'Panel edge', [['line', 'A line'], ['none', 'Straight, no line'], ['fade', 'Soft fade into the picture']])}
        ${(L.sideEdge || (L.divider === false ? 'none' : 'line')) === 'fade' ? range(theme, 'login.fadeWidth', 'Fade width (% of the screen)', 4, 45, 1, 18) : ''}
        <p class="muted small">To see the picture through the panel, choose “Full screen, behind the panel” and lower the shade; add frost to blur it so the sign-in area stays easy to read.</p>
        ${choose(theme, 'login.y', 'Content in the panel', [['top', 'At the top'], ['middle', 'In the middle'], ['bottom', 'At the bottom']])}
        <p class="muted small">On phones the panel covers the screen.</p>` : ''}</div>
    <div class="card"><h2>Background</h2>${image(theme, 'login.image', 'Sign-in background picture or video')}
      ${range(theme, 'login.dim', 'Darken the whole screen', 0, 0.95, 0.05)}${range(theme, 'login.blur', 'Blur the whole picture', 0, 30, 1)}</div>
    ${musicCard(theme)}
    ${afterCard(theme)}
    ${introCard(theme, people)}
    <div class="card"><h2>Logo</h2>${choose(theme, 'login.logoPlace', 'Where', LOGO_PLACES)}${range(theme, 'login.logoSize', 'Size (pixels tall)', 40, 340, 5)}
      ${image(theme, 'login.logo', 'A different logo for this page (empty uses the site logo)')}
      ${text(theme, 'login.title', 'Heading over the profiles', 'Who’s watching?')}</div>
    ${split ? '' : html`<div class="card"><h2>Sign-in box</h2>
      <div class="f"><span>Where on the screen</span><div class="posgrid" role="group" aria-label="Where the sign-in box sits">${['top', 'middle', 'bottom'].flatMap((yy) => ['left', 'center', 'right'].map((xx) => html`<button type="button" data-lpos="${xx},${yy}" class="${x === xx && y === yy ? 'on' : ''}" aria-label="${yy} ${xx}" title="${yy === 'middle' ? '' : `${yy} `}${xx === 'center' ? (yy === 'middle' ? 'centre' : 'centre') : xx}"><i></i></button>`))}</div></div>
      ${choose(theme, 'login.panel', 'Panel behind the box', PANELS)}
      ${L.panel && L.panel !== 'none' ? html`${range(theme, 'login.panelOpacity', 'Panel strength', 0.1, 1, 0.05)}${L.panel === 'glass' ? range(theme, 'login.panelBlur', 'Frost (blur behind the panel)', 0, 40, 1) : ''}` : ''}
      <p class="muted small">On phones the box is always centred.</p></div>`}
    <div class="card"><h2>Profiles and buttons</h2>
      ${choose(theme, 'login.tileShape', 'Profile picture shape', [['theme', 'Same as the theme'], ['rounded', 'Rounded square'], ['square', 'Square'], ['circle', 'Circle']])}
      ${check(theme, 'login.tileMotion', 'Profiles lift and tilt when pointed at')}${range(theme, 'login.tileSize', 'Profile picture size (pixels)', 56, 220, 2, 132)}${range(theme, 'login.tileColumns', 'Profiles per row (0 = as many as fit)', 0, 8, 1, 0)}
      ${choose(theme, 'login.buttons', 'Other ways to sign in', [['links', 'Small links'], ['outlined', 'Full-width outlined buttons'], ['filled', 'Full-width filled buttons']])}
      ${check(theme, 'login.manualButton', 'Offer “Sign in with name and password” under the profiles')}
      ${text(theme, 'login.manualLabel', 'Its label', 'Sign in with name and password')}${text(theme, 'login.phoneLabel', 'Label for signing in with a phone', 'Sign in with your phone')}
      ${text(theme, 'login.footer', 'Note at the bottom', 'Forgot your password? Ask Jus.')}${text(theme, 'login.footerLink', 'Link for the note (optional)', 'https://…')}</div>
    <div class="card"><h2>Make the box stand out</h2>
      ${choose(theme, 'login.darkWhere', 'Darken', [['none', 'Nothing extra'], ...WHERE])}${L.darkWhere && L.darkWhere !== 'none' ? range(theme, 'login.dark', 'How dark', 0.05, 1, 0.05) : ''}
      ${range(theme, 'login.focusBlur', 'Blur', 0, 40, 1)}${+L.focusBlur ? choose(theme, 'login.blurWhere', 'Blur where', WHERE) : ''}
      <p class="muted small">“Behind the box” keeps the rest of the picture clear; “Around the box” fades and softens everything else so the box is the bright spot.</p></div>`;
}

// ---------- look and feel ----------
// Appearance → HallFlix Modes: the Look page's editor, opened on the modes' pills ("#modes/arcade").
pages.modes = (main, sub = '', opts = {}) => {
  const [m, section = ''] = sub.split('/'); // "#modes/arcade/signin" opens Arcade's Sign-in section
  return pages.look(main, `mode-${MODES.some(([k]) => k === m) ? m : MODES[0][0]}`, { ...opts, section });
};
/** Sign-in and title screen: one way in. The character select has its page in Arcade; the classic one in Look and feel. */
pages.signin = async (main, sub, opts = {}) => {
  const { theme, defaults } = await api('GET', '/api/studio/look'), t = merge(clone(defaults), theme);
  return t.login?.style === 'arena' && t.modes?.arcade?.enabled === true ? pages.modes(main, 'arcade/signin', opts) : pages.look(main, 'signin', opts);
};
pages.look = async (main, sub = '', opts = {}) => {
  main.className = 'split';
  const L = await api('GET', '/api/studio/look');
  const people = await api('GET', '/api/studio/profiles').catch(() => []); // for the character select screen's art
  let theme = merge(clone(L.defaults), L.theme);
  if (opts.reveal) theme = merge(theme, opts.reveal); // search only: open every choice so the settings behind it are found
  const libs = Object.fromEntries(L.libraries.map((l) => [l.id, clone(l.look)]));
  // "#look/signin" opens the Sign-in page tab, "#look/lib-3" one library's, "#look/lib" the first library's.
  arrangeOn = false; // arranging on the preview always starts off
  // GPT Design's arcade settings moved into HallFlix Modes → Arcade, so old links land there.
  if (sub === 'gpt-design') { sub = 'mode-arcade'; opts = { ...opts, section: 'menus' }; if (!opts.harvest) noteTab('#modes/arcade/menus'); }
  let section = arcadeSection(opts.section); // Arcade's open section
  let tab = sub === 'signin' || MODES.some(([k]) => `mode-${k}` === sub) ? sub : sub === 'lib' && L.libraries[0] ? `lib-${L.libraries[0].id}` : L.libraries.some((l) => `lib-${l.id}` === sub) ? sub : 'theme', dirty = false;
  // Which device the form edits: '' is everywhere; 'phone' and 'tv' edit theme.devices[dev], which holds only what
  // differs on that device. The form shows that device's look (everyday + its own settings) and writes its changes there.
  let dev = '';
  let pendingImport = null; // a look file loaded but not saved yet
  let hist = null; // saved looks and imported look files (History card)
  const loadHist = async () => { try { hist = await api('GET', '/api/studio/look/history'); } catch { hist = { history: [], imports: [] }; } };
  await loadHist();
  const over = () => { theme.devices ||= {}; return (theme.devices[dev] ||= {}); };
  const view = () => (dev ? merge(theme, over()) : theme);
  const editing = () => (dev ? over() : theme);
  const startLib = L.libraries.find((l) => `lib-${l.id}` === tab);
  const showsSignin = () => tab === 'signin' || (tab === 'mode-arcade' && section === 'signin');
  main.innerHTML = String(html`<section class="controls"></section>${previewPane(L.libraries, startLib ? `#/library/${startLib.id}` : showsSignin() ? '#/signin' : '#/')}`);
  const box = $('.controls', main);
  const send = wirePreview(main, () => ({ theme, libraries: libs, noSeason: true }), () => dev);
  const leaves = (o, pre = '') => Object.entries(o || {}).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? leaves(v, `${pre}${k}.`) : [`${pre}${k}`]));
  // Mark each setting this device changes, with a button to go back to the everywhere value.
  const markOwn = () => {
    if (!dev) return;
    const own = new Set(leaves(over()));
    for (const el of $$('.f, .check', box)) {
      const inp = $('[data-path]', el); if (!inp) continue;
      const p = inp.dataset.path, mine = [...own].some((x) => x === p || x.startsWith(p + '.'));
      el.classList.toggle('own', mine);
      const btn = $('.own-reset', el);
      if (mine && !btn) el.insertAdjacentHTML('beforeend', `<button type="button" class="own-reset" data-own-reset="${p}" title="Use the Everywhere setting">↺</button>`);
      if (!mine && btn) btn.remove();
    }
    const n = $('[data-own-count]', box);
    if (n) n.textContent = own.size ? `${own.size} setting${own.size > 1 ? 's' : ''} set for ${DEV_NAMES[dev]}` : `No settings set for ${DEV_NAMES[dev]} yet`;
  };
  const DEV_NAMES = { phone: 'phones', tv: 'TVs' };
  // Is every "Fast on TVs" setting in the TV look?
  const fastOn = () => { const tv = theme.devices?.tv || {}; const has = (o, f) => Object.entries(f).every(([k, v]) => (v && typeof v === 'object' ? has(o?.[k] || {}, v) : o?.[k] === v)); return !!L.fastTv && has(tv, L.fastTv); };
  // Extras that were off when the page opened are folded away at the end. Decided once, so nothing jumps while editing.
  const unused = {};
  const off = (k, isOff) => ((unused[k] ??= isOff) ? '1' : '');
  const foldUnused = () => {
    const list = $$('[data-unused="1"]', box); if (!list.length) return;
    const d = document.createElement('details'); d.className = 'unused'; d.open = !!foldUnused.open;
    d.innerHTML = String(html`<summary>Switched off <small>${list.map((x) => $('h2', x)?.textContent).join(', ')}</small></summary>`);
    d.addEventListener('toggle', () => { foldUnused.open = d.open; });
    $('.savebar', box).before(d); d.append(...list);
  };
  const draw = () => {
    if (dev && tab.startsWith('lib-')) tab = 'theme'; // library looks are shared by every device
    const theme = view(); // what this device sees; edits go to editing()
    const lib = L.libraries.find((l) => `lib-${l.id}` === tab);
    const mode = tab.startsWith('mode-') ? tab.slice(5) : '';
    box.innerHTML = String(html`${head(showsSignin() ? 'Sign-in and title screen' : mode ? 'HallFlix Modes' : 'Look and feel', 'Changes show in the preview straight away. Nothing goes live until you save.')}
      <div class="devsw"><span>Editing for</span><div class="tabs"><button data-dev="" class="${dev ? '' : 'on'}">Everywhere</button><button data-dev="phone" class="${dev === 'phone' ? 'on' : ''}">📱 Phones</button><button data-dev="tv" class="${dev === 'tv' ? 'on' : ''}">📺 TVs</button></div></div>
      ${dev ? html`<div class="card devnote"><h2>${dev === 'phone' ? 'Phone look' : 'TV look'}</h2>
        <p class="muted small">${dev === 'phone' ? 'Used by the HallFlix app on Android phones and tablets.' : 'Used by the Fire TV and Android TV apps, Roku and TV web browsers.'}
          Change anything below and it changes on ${DEV_NAMES[dev]} only; settings marked <b class="own-dot"></b> are set for ${DEV_NAMES[dev]}, and everything else follows Everywhere. Seasons still apply on top.</p>
        <div class="screensize">${range(theme, 'uiScale', 'Screen size (%; 100 = normal, smaller fits more on screen)', 60, 150, 5)}
          <p class="muted small">${dev === 'phone' ? 'Everything on the phone grows or shrinks together: smaller shows more rows, titles and text at once.' : 'For the TV pages drawn by the website (Roku, TV browsers and the rarer Fire TV pages). The Fire TV app’s own Home, library and title screens have their own size in <a href="#tvapp">Fire TV app</a> → Screen size.'}</p></div>
        ${dev === 'phone' ? html`<label class="check"><input type="checkbox" data-phone-browsers ${theme.devices?.phoneBrowsers ? 'checked' : ''}> Also use the phone look in web browsers on phones</label>` : ''}
        ${dev === 'tv' && L.fastTv ? html`<div class="fasttv"><button class="btn primary" data-fast-tv>⚡ Fast on TVs</button>
          <span class="muted small">${fastOn() ? 'On. ' : ''}Turns off what slows a Fire TV Stick most: see-through glass panels, blur, glow, the 3D tile movement, atmosphere, banner clips and motion, pop-up previews and moving backgrounds. Each one is marked below and can be put back on its own.</span></div>` : ''}
        <div class="tools"><span class="muted small" data-own-count>No settings set for ${DEV_NAMES[dev]} yet</span><button class="btn sm danger" data-dev-reset>Reset the ${dev === 'phone' ? 'phone' : 'TV'} look</button></div></div>` : ''}
      ${mode ? modesView(theme, mode, dev, { section, people, libraries: L.libraries, libs }) : html`<div class="tabs"><button data-tab="theme" class="${tab === 'theme' ? 'on' : ''}">Whole app</button>${tab !== 'signin' && theme.login?.style === 'arena' ? '' : html`<button data-tab="signin" class="${tab === 'signin' ? 'on' : ''}">Sign-in page</button>`}${dev ? '' : L.libraries.map((l) => html`<button data-tab="lib-${l.id}" class="${tab === `lib-${l.id}` ? 'on' : ''}">${l.name}</button>`)}</div>`}
      ${mode ? '' : tab === 'signin' ? signinCards(theme, people) : lib ? html`<div class="card" data-form="lib"><h2>${lib.name} only</h2><p class="muted small">Leave anything empty to use the whole-app look.</p>
          ${image(libs[lib.id], 'background', 'Library page background (picture or video). The Home tile has its own setting below.')}${range(libs[lib.id], 'dim', 'Darken background', 0, 0.95, 0.05, theme.background.dim)}
          ${range(libs[lib.id], 'blur', 'Blur background', 0, 30, 1, theme.background.blur || 0)}${choose(libs[lib.id], 'shade', 'Shade', BG_SHADES, 'Same as whole app')}${choose(libs[lib.id], 'position', 'Keep in view', BG_PLACES, 'Same as whole app')}
          <p class="muted small">You can also change this on the ${lib.name} page itself: admins see a picture button next to the library name.</p>
          ${image(libs[lib.id], 'logo', 'Logo shown instead of the library name')}
          ${choose(libs[lib.id], 'hall', 'Hall look for this library (when Halls are on in Whole app → HallFlix designs)', [['', 'Automatic: movies get the marquee, shows the CRT glow, anime the cel frame'], ['marquee', 'Marquee bulbs and a neon sign'], ['crt', 'CRT glow and scanlines'], ['cel', 'Cel-shaded frame and ink outlines'], ['none', 'No Hall look']])}
          ${image(libs[lib.id], 'tileVideo', 'Tile video: plays on the Home tile while it is pointed at or in focus (MP4 or WebM, short and silent)')}
          ${check(libs[lib.id], 'useAccent', 'Give this library its own accent colours')}
          ${libs[lib.id].useAccent ? html`${color(libs[lib.id], 'accent', 'Accent')}${color(libs[lib.id], 'accent2', 'Second accent')}` : ''}</div>
        <div class="card"><h2>${lib.name} tile</h2><a class="btn sm" href="#artwork/libraries">Backgrounds &amp; tiles in Artwork</a><p class="muted small">The ${lib.name} tile on Home has its own background, separate from the background of the ${lib.name} page above. Drag the logo to where it should sit, and set its size.</p>
          ${image(libs[lib.id], 'tileBackground', 'Tile background: a picture (or a short video) for the Home tile only')}
          ${choose(libs[lib.id], 'tileUse', 'With no tile background, the tile shows', [['', 'The library page’s background'], ['artwork', 'The newest artwork in the library']])}
          ${choose(libs[lib.id], 'tilePos', 'Which part of the picture shows', [['', 'Centre, a little high (usual)'], ['center', 'Centre'], ['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']])}
          ${tileEditor(lib, libs[lib.id], theme.tileLogo || {}, theme.homeTiles?.brightness ?? 100)}</div>
        ${logoCard(libs[lib.id], { ...(theme.tileLogo || {}), pageX: theme.libPage?.x, pageY: theme.libPage?.y }, lib.name)}
        ${coversCard(libs[lib.id], theme.tileCovers || {}, lib.name)}
        ${rowsCard(libs[lib.id], lib.name, !!theme.rows?.panel, theme.rows?.panelHeight ?? 60)}`
    : html`<div class="card"><h2>Start from a preset</h2>
        <div class="tools" style="margin:-4px 0 10px"><button class="btn sm" data-export>Export this look</button><button class="btn sm" data-import>Import a look</button><span class="muted small">A look saves as a small .json file you can keep, share or load on another HallFlix.</span></div>
        <div class="presets">${L.presets.map((p) => html`<button class="preset ${theme.preset === p.id ? 'on' : ''}" data-preset="${p.id}" title="${p.description}">${swatch(p.theme, L.defaults)}<b>${p.name}</b></button>`)}</div></div>
        ${dev ? '' : histCard(hist)}
        <div data-form="theme">
        <div class="card"><h2>Colours</h2>${color(theme, 'colors.bg', 'Background')}${color(theme, 'colors.surface', 'Panels')}${color(theme, 'colors.text', 'Text')}${color(theme, 'colors.muted', 'Quiet text')}${color(theme, 'colors.accent', 'Accent')}${color(theme, 'colors.accent2', 'Second accent')}</div>
        <div class="card"><h2>Type and shape</h2>${select(theme, 'interface', 'Interface style', L.options.interfaces)}${select(theme, 'fonts.display', 'Title font', L.options.fonts)}${select(theme, 'fonts.body', 'Reading font', L.options.fonts)}
          ${range(theme, 'radius', theme.interface === 'classic' ? 'Card corners' : 'Corner cut', 0, 28, 1)}${select(theme, 'cardShape', 'Card shape', L.options.cardShapes)}${range(theme, 'heroHeight', 'Banner height', 40, 100, 5)}</div>
        ${signatureControls(theme)}
        ${designsCard(theme)}
        ${lightCard(theme)}
        <div class="card" data-unused="${off('effects', (theme.texture || 'none') === 'none' && (theme.effect || 'none') === 'none')}"><h2>Texture and effects</h2>${select(theme, 'texture', 'Texture', L.options.textures)}${select(theme, 'effect', 'Moving effect', L.options.effects)}${select(theme, 'effectDensity', 'How many', L.options.densities)}
          <p class="muted small">Viewers can switch moving effects off on their own device from their profile menu.</p></div>
        ${cssCard(theme, 'css', 'Laid over the whole app, the way Jellyfin themes work. Seasons can add their own on top.')}
        <div class="card"><h2>Backgrounds</h2>${image(theme, 'background.image', 'Home background picture or video')}${range(theme, 'background.dim', 'Darken', 0, 0.95, 0.05)}${range(theme, 'background.blur', 'Blur', 0, 30, 1)}${choose(theme, 'background.shade', 'Shade', BG_SHADES)}${choose(theme, 'background.position', 'Keep in view', BG_PLACES)}
          <p class="muted small">The sign-in screen has its own background and layout: see <a href="#signin">Sign-in and title screen</a>. Every picture is also in <a href="#pictures">Pictures and videos</a>.</p></div>
        ${tilesCard(theme)}
        ${rowsCard(theme, '')}
        ${rankedCard(theme, L.options.fonts || [])}
        ${homeCard(theme, L.libraries, libs, dev)}
        ${dev ? '' : tilesEditorCard(L.libraries, libs, theme.tileLogo || {}, theme.homeTiles?.brightness ?? 100, theme.homeTiles?.height)}
        ${logoCard(theme, theme.tileLogo || {}, '')}
        ${coversCard(theme, theme.tileCovers || {}, '')}
        <div class="card"><h2>Motion</h2>
          ${check(theme, 'artColor', 'Colour follows the artwork in focus')}${check(theme, 'depth', 'Posters lean toward the pointer')}
          ${choose(theme, 'heroMotion', 'Spotlight banner', [['clip', 'Clips from the film itself'], ['trailer', 'YouTube trailers (computers only)'], ['pan', 'Pan the picture slowly'], ['none', 'Still picture']])}
          ${(theme.heroMotion || 'clip') === 'clip' ? html`<p class="muted small">HallFlix cuts short clips from each banner title’s own file, from a random moment in the window below, and keeps a few per title so they vary. The first time a title comes up it shows its picture while its first clip is made.</p>
            ${range(theme, 'heroClips.start', 'Clips start from (seconds in, to skip studio logos)', 0, 600, 10, 60)}
            ${range(theme, 'heroClips.end', 'Clips come from before (seconds in; 600 = the first 10 minutes)', 60, 1800, 30, 600)}
            ${range(theme, 'heroClips.length', 'Clip length (seconds)', 10, 60, 5, 30)}
            ${check(theme, 'heroClips.sound', 'Play clips with sound (each device can switch it with the banner’s speaker button)')}
            ${check(theme, 'heroClips.tv', 'Play clips on TVs too')}
            <p class="muted small">Changing the window or the length makes fresh clips as the banner asks for them.</p>` : ''}
          ${check(theme, 'profileColors', 'Tint each profile’s session with its own colour')}
          ${check(theme, 'glass', 'Glass controls that pick up the picture behind them')}${check(theme, 'previews', 'Open a larger preview when the pointer rests on a title')}
          ${select(theme, 'screensaver', 'Screensaver after five idle minutes', L.options.screensavers)}<p class="muted small">“tv” shows drifting artwork on TVs only, “all” on every screen. Glass and previews switch themselves off on TVs to keep them fast.</p></div>
        ${dev === 'phone' ? '' : html`<div class="card"><h2>TVs (Fire TV and Android TV)</h2>
          <p class="muted small">A Fire TV Stick has far less power than a computer, so TVs get a lighter HallFlix. These settings only change TVs.</p>
          ${choose(theme, 'tv.width', 'Size of everything on the TV screen', [['1600', 'Like a computer (smallest, fits the most)'], ['1280', 'Medium'], ['960', 'Large (easiest to read from the sofa)']])}
          ${choose(theme, 'tv.focus', 'What is selected is outlined in', [['white', 'White (clearest on any picture)'], ['accent', 'The accent colour']])}
          ${range(theme, 'tv.rowItems', 'Most titles in a row on TVs', 6, 40, 1, 12)}
          ${range(theme, 'tv.rows', 'Most rows on a page on TVs', 2, 20, 1, 6)}
          ${check(theme, 'tv.effects', 'Moving background effects (snow, stars and so on)')}
          ${check(theme, 'tv.textures', 'Grain and texture over the page')}
          ${check(theme, 'tv.glow', 'Full soft glow (off uses a simpler, faster glow)')}
          ${check(theme, 'tv.wash', 'Colour wash that follows the banner')}
          ${check(theme, 'tv.tileVideos', 'Videos on library tiles')}
          ${check(theme, 'tv.stills', 'Show background videos and GIFs (sign-in page included) as still pictures (fastest)')}
          <p class="muted small">Banner clips on TVs are under Motion (“Play clips on TVs too”). The TV picks up changes the next time HallFlix opens on it.</p></div>`}
        ${dev ? '' : html`<div data-unused="${off('sounds', (theme.sounds || 'off') === 'off')}">${soundsCard(theme)}</div>
        ${identCard(theme, L.libraries)}
        <div class="card" data-unused="${off('night', !theme.night?.enabled)}"><h2>Evening look</h2>${check(theme, 'night.enabled', 'Switch to a second look in the evening')}
          <label class="f"><span>From</span><input type="time" data-path="night.from" value="${theme.night?.from || '20:00'}"></label>
          <label class="f"><span>Until</span><input type="time" data-path="night.to" value="${theme.night?.to || '06:00'}"></label>
          <label class="f"><span>Look</span><select data-path="night.preset"><option value="">Choose a look</option>${L.presets.map((p) => html`<option value="${p.id}" ${theme.night?.preset === p.id ? 'selected' : ''}>${p.name}</option>`)}</select></label>
          <p class="muted small">Each device goes by its own clock. A running season takes priority.</p></div>`}
        <div class="card"><h2>Name and logo</h2>${text(theme, 'siteName', 'Site name')}${image(theme, 'logo.image', 'Logo (empty uses the HallFlix neon logo)')}${range(theme, 'logo.height', 'Logo size', 20, 120, 2)}${image(theme, 'logo.favicon', 'Browser tab icon (a small square picture; empty uses the HallFlix crown)')}</div></div>`}
      <div class="savebar"><button class="btn primary" data-save ${dirty ? '' : 'disabled'}>Save and go live</button><button class="btn" data-undo ${dirty ? '' : 'disabled'}>Undo changes</button></div>`);
    foldUnused();
    markOwn();
    for (const pv of $$('[data-intro]', box)) {
      const v = $('video', pv);
      pv.entrance = attachEntrance(v, pv, entranceFor(theme.splash?.profiles?.[pv.dataset.intro], pv.dataset.name), { cap: 30, still: true });
    }
    for (const s of $$('[data-sizer]', box)) fitSizer(s);
  };
  box.addEventListener('click', e => {
    const preview = e.target.closest('[data-gpt-preview]');
    if (!preview) return;
    const select = $('[data-pv-go]', main);
    select.value = preview.dataset.gptPreview;
    select.onchange({ target: select });
  });
  box.addEventListener('change', e => {
    const id = e.target.dataset.gptFrame;
    if (!id || !libs[id]) return;
    if (e.target.value) libs[id].arenaFrame = e.target.value;
    else delete libs[id].arenaFrame;
    touched(false);
  });
  const curLib = () => L.libraries.find((l) => `lib-${l.id}` === tab);
  const target = () => (curLib() ? libs[curLib().id] : editing());
  // The form edits whichever of the whole-app theme or the open library is showing.
  bind(box, new Proxy({}, { get: (_, k) => target()[k], set: (_, k, v) => { target()[k] = v; return true; } }), (redraw) => {
    const l = curLib();
    if (l) {
      const o = libs[l.id], shown = !!$('[data-path=accent]', box);
      if (o.useAccent) { o.accent ||= theme.colors.accent; o.accent2 ||= theme.colors.accent2; } else { delete o.accent; delete o.accent2; }
      if (shown !== !!o.useAccent) redraw = true;
    }
    dirty = true;
    if (redraw) draw(); else { for (const b of $$('.savebar button', box)) b.disabled = false; markOwn(); }
    send();
  });
  // Device switcher, the phone-browsers choice, and putting a setting back to its everywhere value.
  box.addEventListener('click', (e) => {
    const d = e.target.closest('[data-dev]');
    if (d) {
      dev = d.dataset.dev; draw(); send();
      // The preview takes the size of the device being edited.
      const size = $(`[data-pv-size="${dev === 'phone' ? 'phone' : 'tv'}"]`, main); size?.click();
      return;
    }
    const r = e.target.closest('[data-own-reset]');
    if (r) {
      e.preventDefault();
      const ks = r.dataset.ownReset.split('.'), o = over();
      const parents = ks.slice(0, -1).reduce((acc, k) => [...acc, (acc.at(-1) || o)?.[k]], []);
      delete (parents.at(-1) || o)[ks.at(-1)];
      for (let i = parents.length - 1; i >= 0; i--) if (parents[i] && !Object.keys(parents[i]).length) delete (parents[i - 1] || o)[ks[i]];
      dirty = true; draw(); send(); return;
    }
    if (e.target.closest('[data-dev-reset]')) { theme.devices[dev] = {}; dirty = true; draw(); send(); }
    if (e.target.closest('[data-fast-tv]')) {
      theme.devices.tv = merge(theme.devices.tv || {}, L.fastTv);
      dirty = true; draw(); send();
      toast('Fast on TVs is on. Save and go live, and the TVs pick it up the next time HallFlix opens on them.', 6000);
    }
  });
  // The tile sizer: drag the first tile's corner, or pick a shape. Writes homeTiles to the look being edited.
  const setTiles = (next) => { const o = editing(); o.homeTiles = { ...(o.homeTiles || {}), ...next }; dirty = true; send(); };
  const sizerLive = (sizer) => {
    const theme = view(), scr = sizerScreen(dev, theme), v = sizerVars(theme, scr);
    $('.sz-frame', sizer).style.cssText = v.css; fitSizer(sizer);
    const read = $('[data-sz-read]', box); if (read) read.textContent = sizerReadout(v, scr);
    for (const b of $$('.savebar button', box)) b.disabled = false;
  };
  box.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.sz-handle'); if (!h) return;
    e.preventDefault(); h.setPointerCapture(e.pointerId);
    const sizer = h.closest('[data-sizer]'), frame = $('.sz-frame', sizer), tile = h.closest('.sz-tile');
    const scale = frame.getBoundingClientRect().width / frame.offsetWidth;
    const r = tile.getBoundingClientRect(), w0 = r.width / scale, h0 = r.height / scale;
    const lock = $('[data-sz-lock]', box)?.checked, start = sizerVars(view(), sizerScreen(dev, view()));
    sizer.classList.add('dragging');
    const move = (ev) => {
      const w = Math.max(60, w0 + (ev.clientX - e.clientX) / scale), hh = Math.max(30, h0 + (ev.clientY - e.clientY) / scale);
      const next = {};
      if (start.cols) next.columns = Math.max(1, Math.min(4, Math.round(start.row ? (start.inner - 0.35 * w) / (w + start.gap) : (start.inner + start.gap) / (w + start.gap))));
      else next.width = Math.max(120, Math.min(900, Math.round(w / 10) * 10));
      if (!lock) next.height = Math.max(20, Math.min(100, Math.round((hh / w) * 100)));
      setTiles(next); sizerLive(sizer);
    };
    const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); sizer.classList.remove('dragging'); draw(); };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
  // Arrow keys on the corner: left/right size, up/down shape.
  box.addEventListener('keydown', (e) => {
    if (!e.target.matches('.sz-handle') || !/^Arrow/.test(e.key)) return;
    e.preventDefault();
    const v = sizerVars(view(), sizerScreen(dev, view())), step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') setTiles({ height: Math.max(20, Math.min(100, v.height + (e.key === 'ArrowDown' ? step : -step))) });
    else if (v.cols) setTiles({ columns: Math.max(1, Math.min(4, v.cols + (e.key === 'ArrowLeft' ? 1 : -1))) });
    else setTiles({ width: Math.max(120, Math.min(900, v.width + (e.key === 'ArrowRight' ? 10 : -10) * step)) });
    draw(); $('.sz-handle', box)?.focus();
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sz-shape]'); if (!b) return;
    if (b.dataset.szShape !== 'match') { setTiles({ height: +b.dataset.szShape }); draw(); return; }
    // Match the pictures: the usual shape of the libraries' tile pictures, so each shows in full.
    const pics = L.libraries.map((l) => tilePic(l, libs[l.id])).filter(Boolean);
    const sizes = await Promise.all(pics.map((src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth && i.naturalHeight ? i.naturalHeight / i.naturalWidth : null); i.onerror = () => ok(null); i.src = src; })));
    const r = sizes.filter(Boolean).sort((a, z) => a - z);
    if (!r.length) { toast('None of the libraries has a tile picture to match yet.'); return; }
    const h = Math.max(20, Math.min(100, Math.round(r[Math.floor(r.length / 2)] * 100)));
    setTiles({ height: h }); draw();
    toast(`Tiles set to ${shapeName(h)}, the shape of ${r.length > 1 ? 'most of your library pictures' : 'your library picture'}.${r.some((x) => Math.abs(x * 100 - h) > 4) ? ' Pictures with another shape show in full with “Show the whole picture”.' : ''}`, 7000);
  });
  box.addEventListener('change', (e) => {
    if (!e.target.matches('[data-phone-browsers]')) return;
    theme.devices ||= {}; theme.devices.phoneBrowsers = e.target.checked; dirty = true; draw(); send();
  });
  // HallFlix designs: all on or off at once, the doors' list, and redrawing when the Lobby's doors are switched.
  const setDesigns = (patch) => { const o = editing(); o.designs = { ...(view().designs || {}), ...patch }; touched(); };
  const doorKeys = () => {
    const on = (k) => $(`[data-dz-door="${k}"]`, box)?.checked;
    const genres = ($('[data-dz-genres]', box)?.value || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10).map((g) => `genre:${g}`);
    if (on('nextup') && on('new') && !genres.length) return []; // the usual: HallFlix picks the genres
    return [...(on('nextup') ? ['nextup'] : []), ...(on('new') ? ['new'] : []), ...genres];
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dz-all]'); if (!b) return;
    const v = b.dataset.dzAll === 'on';
    setDesigns(Object.fromEntries(DESIGNS.map(([k]) => [k, v])));
  });
  box.addEventListener('change', (e) => {
    if (e.target.matches('[data-dz-door], [data-dz-genres]')) { setDesigns({ doorKeys: doorKeys() }); return; }
    if (e.target.matches('[data-path="designs.doors"]')) draw();
  });
  // On the Sign-in page tab, some choices show or hide others (panel strength, how dark, where to blur).
  box.addEventListener('change', (e) => { if (showsSignin() && e.target.matches('select[data-path^="login."], [data-path="login.focusBlur"]')) draw(); });
  box.addEventListener('change', (e) => { if (e.target.matches('[data-path="modes.arcade.titleStyle"], [data-path="modes.arcade.sceneLayout"]')) draw(); }); // City Art shows its own scene choices
  // Title screen: while it is being changed, the preview shows the "Title screen" page; pieces dragged there are saved here.
  const showTitlePage = () => {
    const sel = $('[data-pv-go]', main);
    if (sel && sel.value !== '#/title') { sel.value = '#/title'; sel.onchange({ target: sel }); }
  };
  box.addEventListener('input', (e) => { if (e.target.closest('[data-titlescreen]') && !e.target.matches('[data-path="login.start.enabled"]')) showTitlePage(); });
  box.addEventListener('focusin', (e) => { if (e.target.closest('[data-titlescreen] [data-path^="login.start."]') && !e.target.matches('[data-path="login.start.enabled"]')) showTitlePage(); });
  box.addEventListener('click', (e) => {
    if (!e.target.closest('[data-ts-reset]')) return;
    const S = editing().login?.start;
    if (S) for (const k of ['logoX', 'logoY', 'logoSize', 'buttonX', 'buttonY', 'buttonSize', 'lineX', 'lineY', 'lineSize']) delete S[k];
    dirty = true; draw(); send(); showTitlePage();
  });
  const onTitleMove = (e) => {
    const frame = $('.preview iframe', main);
    if (e.origin !== location.origin || e.source !== frame?.contentWindow || e.data?.type !== 'hallflix-title-move') return;
    for (const [k, v] of Object.entries(e.data.set || {})) if (/^(logo|button|line)[XY]$/.test(k) && Number.isFinite(+v)) set(editing(), `login.start.${k}`, Math.max(0, Math.min(100, +v)));
    dirty = true; draw(); send();
  };
  onWindow(main, 'message', onTitleMove);
  // Arrange on the preview: a piece dragged or resized there is saved here, with the look.
  const pvFrame = () => $('.preview iframe', main);
  const postArrange = () => pvFrame()?.contentWindow?.postMessage({ type: 'hallflix-arrange', on: arrangeOn }, location.origin);
  const onPlace = (e) => {
    if (e.origin !== location.origin || e.source !== pvFrame()?.contentWindow || e.data?.type !== 'hallflix-arena-place') return;
    const { layout, piece, box: b } = e.data;
    if (!/^[a-z]{3,10}$/.test(layout || '') || !['card', 'art', 'cover', 'poster'].includes(piece) || ![b?.x, b?.y, b?.s].every((v) => Number.isFinite(+v))) return;
    set(editing(), `login.arena.place.${layout}.${piece}`, { x: Math.max(-40, Math.min(100, +b.x)), y: Math.max(-40, Math.min(100, +b.y)), s: Math.max(0.25, Math.min(3, +b.s)) });
    touched();
  };
  onWindow(main, 'message', onPlace);
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-arrange]')) {
      arrangeOn = !arrangeOn;
      const go = $('[data-pv-go]', main);
      if (arrangeOn && go && go.value !== '#/signin') { go.value = '#/signin'; go.dispatchEvent(new Event('change', { bubbles: true })); setTimeout(postArrange, 900); } else postArrange();
      draw(); return;
    }
    const r = e.target.closest('[data-arrange-reset]'); if (!r) return;
    const A = editing().login?.arena, lay = A?.layout || 'versus';
    if (A?.place?.[lay]) { if (r.dataset.arrangeReset) delete A.place[lay][r.dataset.arrangeReset]; else delete A.place[lay]; }
    touched();
  });
  // Characters: opening a profile's art shows that profile in the preview (switching the preview to the sign-in page).
  box.addEventListener('toggle', (e) => {
    const d = e.target.closest?.('details[data-cast]'); if (!d) return;
    if (!d.open) { castOpen.delete(d.dataset.cast); return; }
    castOpen.add(d.dataset.cast);
    const go = $('[data-pv-go]', main), frame = $('.preview iframe', main);
    const show = () => frame?.contentWindow?.postMessage({ type: 'hallflix-arena', profileId: +d.dataset.cast }, location.origin);
    if (go && go.value !== '#/signin') { go.value = '#/signin'; go.dispatchEvent(new Event('change', { bubbles: true })); setTimeout(show, 900); } else show();
  }, true);
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cast-reset]'); if (!b) return;
    const cast = editing().login?.arena?.cast;
    if (cast) delete cast[b.dataset.castReset];
    dirty = true; draw(); send();
  });
  // Profile intros: play one (or just its ending), and show its name and tagline over the picture while they are typed.
  const introOf = (el) => $('[data-intro]', el.closest('.pintro'));
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-intro-play], [data-intro-end], .pintro-v'); if (!b) return;
    const v = $('video', introOf(b));
    if (b === v && !v.paused) { v.pause(); return; }
    playVideo(v, () => (b === v && v.currentTime ? null : 'introEnd' in b.dataset ? Math.max(0, Math.min(v.duration, 30) - 4) : 0)).catch((err) => { if (err.name !== 'AbortError') fail(err); });
  });
  box.addEventListener('input', (e) => {
    const m = /^splash\.profiles\.(\d+)\.(title|tagline|showTitle)$/.exec(e.target.dataset?.path || ''); if (!m) return;
    if (m[2] === 'showTitle') { draw(); return; }
    const pv = introOf(e.target), v = $('video', pv);
    pv.entrance?.set(entranceFor(view().splash?.profiles?.[m[1]], pv.dataset.name));
    if (v.paused && v.getAttribute('src')) introRest(v);
  });
  // Choices that show or hide others on the Whole app tab.
  box.addEventListener('change', (e) => { if (e.target.matches('[data-path="tiles3d.style"], [data-path="login.music.enabled"], [data-path="login.start.enabled"], [data-path="splash.when"], [data-path="rows.panel"], [data-path="tileUse"], [data-path="tilePos"], [data-path="ranked.style"], [data-path="heroMotion"], [data-path="homeTiles.columns"], [data-path="homeTiles.layout"], [data-path="homeTiles.fit"], [data-path="homeTiles.width"], [data-path="homeTiles.height"], [data-path="homeTiles.gap"]')) draw(); });
  // Sounds and sign-in music: test, upload, reorder and remove.
  const touched = (redraw = true) => { dirty = true; if (redraw) draw(); else for (const b of $$('.savebar button', box)) b.disabled = false; send(); };
  // HallFlix Modes: switch a mode on or off, show its screens in the preview, and the announcer's clips.
  const pvGo = (hash) => { $('iframe', main)?.contentWindow?.postMessage({ type: 'hallflix-go', hash }, location.origin); };
  let sample = null; // a movie or show to show a title page of, and play
  const sampleTitle = async () => {
    if (sample) return sample;
    const h = await api('GET', '/api/home?lite=1').catch(() => ({}));
    const pick = [...(h.spotlight || []), ...(h.rows || []).flatMap((r) => r.items || [])].find((x) => ['movie', 'show'].includes(x.kind));
    if (!pick) return null;
    const d = await api('GET', `/api/items/${pick.id}`).catch(() => null);
    return (sample = d ? { id: d.id, playId: d.playId } : null);
  };
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-mode-on],[data-pv-hash],[data-pv-title],[data-pv-play],[data-voice-play],[data-voice-up],[data-voice-clear]');
    if (!b) return;
    e.preventDefault();
    const d = b.dataset;
    try {
      if (d.modeOn) {
        const o = editing(), v = d.to === 'on';
        set(o, `modes.${d.modeOn}.enabled`, v);
        if (d.modeOn === 'arcade') set(o, 'ink.menus', v);
        touched();
        toast(v ? 'Arcade mode is on in the preview. Save and go live to switch it on for everyone.' : 'Arcade mode is off in the preview. Your choices are kept for next time.', 5000);
        return;
      }
      if (d.pvHash) { pvGo(d.pvHash); return; }
      if ('pvTitle' in d || 'pvPlay' in d) {
        const t = await sampleTitle();
        if (!t) { toast('Add a movie or show first, then the preview can show one.'); return; }
        pvGo('pvPlay' in d && t.playId ? `#/watch/${t.playId}` : `#/title/${t.id}`);
        return;
      }
      if (d.voicePlay) { if (!announce(d.voicePlay, { n: 4 }, { test: true, t: view() })) toast('This browser has no built-in voice. Upload a clip to hear this call.'); return; }
      if (d.voiceUp) {
        const [f] = await uploadFiles('audio/*,.mp3,.m4a,.ogg,.wav,.flac');
        if (!f) return;
        set(editing(), 'modes.arcade.voice.clips', { ...(view().modes?.arcade?.voice?.clips || {}), [d.voiceUp]: { url: f.url, name: f.name } });
        touched(); announce(d.voiceUp, { n: 4 }, { test: true, t: view() });
        return;
      }
      if (d.voiceClear) {
        const c = { ...(view().modes?.arcade?.voice?.clips || {}) }; delete c[d.voiceClear];
        set(editing(), 'modes.arcade.voice.clips', c);
        touched();
      }
    } catch (err) { fail(err); }
  });
  const music = () => { const o = editing(); o.login ||= {}; o.login.music ||= {}; if (!Array.isArray(o.login.music.tracks)) o.login.music.tracks = clone(view().login?.music?.tracks || []); return o.login.music; };
  const stopSong = () => { studioSong.a?.pause(); studioSong.a = null; studioSong.i = -1; };
  box.addEventListener('input', (e) => {
    const n = e.target.closest('[data-idname]');
    if (n) { identList(theme)[+n.dataset.idname].name = n.value; touched(false); }
  });
  box.addEventListener('change', (e) => { if (e.target.matches('[data-path="ident.order"],[data-path="ident.freq"]')) draw(); });
  // Idents by library: stored in ident.libraries[id]; an entry left at "same as everywhere" is removed.
  const identLib = (el) => { const row = el.closest('[data-idlib]'); if (!row) return null; const libsOf = (theme.ident ||= {}).libraries ||= {}; return { id: row.dataset.idlib, c: (libsOf[row.dataset.idlib] ||= {}), all: libsOf }; };
  const tidyLib = (x) => { const c = x.c; if ((c.use || 'main') === 'main' && !c.freq && !(c.videos || []).length) delete x.all[x.id]; };
  box.addEventListener('change', (e) => {
    const el = e.target.closest('[data-idl]'); const x = el && identLib(el);
    if (!x) return;
    const k = el.dataset.idl;
    if (k === 'use' || k === 'freq') { x.c[k] = el.value; if (!el.value) delete x.c[k]; }
    else x.c[k] = Math.max(+el.min, Math.min(+el.max, Math.round(+el.value || +el.min)));
    tidyLib(x); touched(); draw();
  });
  box.addEventListener('input', (e) => { const el = e.target.closest('[data-idl-name]'); const x = el && identLib(el); if (x?.c.videos?.[+el.dataset.idlName]) { x.c.videos[+el.dataset.idlName].name = el.value; touched(false); } });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-idl-add],[data-idl-del]'); const x = b && identLib(b);
    if (!x) return;
    e.preventDefault();
    try {
      x.c.videos ||= [];
      if ('idlAdd' in b.dataset) {
        const files = await uploadFiles('video/mp4,video/webm', true);
        if (!files.length) return;
        x.c.videos.push(...files); if ((x.c.use || 'main') === 'main') x.c.use = 'own';
        theme.ident.enabled = true;
        toast(files.length > 1 ? `${files.length} idents added` : 'Ident added');
      } else x.c.videos.splice(+b.dataset.idlDel, 1);
      tidyLib(x); touched(); draw();
    } catch (err) { fail(err); }
  });
  // History: put back an earlier look, or take a look file's settings out.
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-histback],[data-unimport],[data-unfile]');
    if (!b) return;
    e.preventDefault();
    if (dirty && !confirm('You have changes that aren’t saved. Throw them away and continue?')) return;
    try {
      if (b.dataset.histback) {
        if (!confirm('Put this earlier look back? The look you have now is kept in the history too.')) return;
        await api('POST', `/api/studio/look/history/${b.dataset.histback}/restore`);
        toast('The earlier look is back, on every device.');
      } else if (b.dataset.unimport) {
        const i = hist.imports.find((x) => x.id === b.dataset.unimport);
        if (!confirm(`Take out ${i?.name || 'this look file'}? Each setting it changed goes back to what it was before it was added.`)) return;
        await api('POST', '/api/studio/look/remove', { id: b.dataset.unimport });
        toast(`${i?.name || 'The look file'} is out.`);
      } else {
        const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
        const file = await new Promise((ok) => { input.onchange = () => ok(input.files[0]); input.click(); });
        if (!file) return;
        const data = JSON.parse(await file.text());
        const name = data.name || file.name.replace(/\.hallflix-look\.json$|\.json$/i, '');
        if (!confirm(`Take out ${name}? Every setting the file sets goes back to how it was before (or to HallFlix's default if HallFlix didn't see it come in), and its custom CSS is removed. Your other settings stay.`)) return;
        const r = await api('POST', '/api/studio/look/remove', { theme: data, name });
        toast(r.knewBefore ? `${name} is out.` : `${name} is out. Its settings are back to HallFlix defaults; set your own colours and fonts again if you had them.`, 8000);
      }
      route();
    } catch (err) { fail(err); }
  });
  // Export / import a look as a small JSON file.
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-export],[data-import]');
    if (!b) return;
    if ('export' in b.dataset) {
      const shown = view(), name = (L.presets.find((p) => p.id === shown.preset)?.name || shown.siteName || 'HallFlix look') + (dev ? ` (${dev})` : '');
      const out = dev ? { ...shown, devices: undefined } : theme;
      const blob = new Blob([JSON.stringify({ format: 'hallflix-look', version: 1, name, theme: out }, null, 2)], { type: 'application/json' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${name.replace(/[^\w-]+/g, '-').toLowerCase()}.hallflix-look.json` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return;
    }
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
    input.onchange = async () => {
      try {
        const data = JSON.parse(await input.files[0].text());
        const t = data?.format === 'hallflix-look' ? data.theme : data?.theme || data;
        if (!t || typeof t !== 'object' || !t.colors) throw new Error('That file isn’t a HallFlix look');
        // On a device, the imported look becomes that device's look. Everywhere, it replaces the style but keeps your own
        // pieces (name, logo, background, sign-in page, welcome and feature idents, Fire TV design, device looks), and its
        // CSS is added after yours. History → "Take out its settings" removes it again.
        const name = data.name || input.files[0].name.replace(/\.hallflix-look\.json$|\.json$/i, '') || 'the look';
        if (dev) theme.devices[dev] = { ...clone(t), devices: undefined };
        else {
          const keep = Object.fromEntries(['siteName', 'logo', 'background', 'login', 'splash', 'ident', 'tvApp', 'devices'].filter((k) => theme[k] !== undefined && t[k] === undefined).map((k) => [k, clone(theme[k])]));
          const mine = typeof theme.css === 'string' ? theme.css.trim() : '', theirs = typeof t.css === 'string' ? t.css.trim() : '';
          const css = theirs && !mine.includes(theirs) ? [mine, theirs].filter(Boolean).join('\n\n') : mine;
          theme = { ...merge(clone(L.defaults), clone(t)), ...keep, devices: theme.devices, css };
        }
        pendingImport = { name, theme: clone(t), where: dev || '' };
        touched(); toast(`Loaded ${name}${dev ? ` for ${DEV_NAMES[dev]}` : ''}. Save to keep it; you can take it out again under History.`);
      } catch (err) { fail(err); }
    };
    input.click();
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-idadd],[data-iddel],[data-idmove]');
    if (!b) return;
    e.preventDefault();
    const list = identList(theme);
    try {
      if ('idadd' in b.dataset) {
        const files = await uploadFiles('video/mp4,video/webm', true);
        if (!files.length) return;
        list.push(...files); theme.ident.enabled = true;
        touched(); toast(files.length > 1 ? `${files.length} idents added` : 'Ident added');
      } else if (b.dataset.iddel) { list.splice(+b.dataset.iddel, 1); touched(); }
      else { const [i, by] = b.dataset.idmove.split(',').map(Number); [list[i], list[i + by]] = [list[i + by], list[i]]; touched(); }
    } catch (err) { fail(err); }
  });
  box.addEventListener('input', (e) => {
    const n = e.target.closest('[data-trk-name]');
    if (n) { music().tracks[+n.dataset.trkName].name = n.value; touched(false); }
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sfx-play],[data-sfx-up],[data-sfx-clear],[data-trk-play],[data-trk-move],[data-trk-del],[data-trk-add],[data-trk-lib]');
    if (!b) return;
    e.preventDefault();
    const d = b.dataset;
    try {
      if (d.sfxPlay) { if (!playSound(d.sfxPlay, theme, { test: true })) toast('That sound is switched off'); return; }
      if (d.sfxUp) {
        const [f] = await uploadFiles('audio/*,.mp3,.m4a,.ogg,.wav,.flac');
        if (!f) return;
        theme.soundFx ||= {}; theme.soundFx.events ||= {};
        theme.soundFx.events[d.sfxUp] = { ...(theme.soundFx.events[d.sfxUp] || {}), url: f.url, name: f.name, off: false };
        touched(); playSound(d.sfxUp, theme, { test: true });
        return;
      }
      if (d.sfxClear) { const ev = theme.soundFx?.events?.[d.sfxClear]; if (ev) { delete ev.url; delete ev.name; } touched(); return; }
      const m = music();
      if (d.trkPlay) {
        const i = +d.trkPlay, playing = studioSong.i === i && studioSong.a && !studioSong.a.paused;
        stopSong();
        if (!playing) {
          studioSong.a = new Audio(m.tracks[i].url); studioSong.i = i;
          studioSong.a.volume = Math.max(0, Math.min(1, m.volume ?? 0.5));
          studioSong.a.onended = () => { stopSong(); draw(); };
          await studioSong.a.play();
        }
        draw(); return;
      }
      if (d.trkMove) { const [i, by] = d.trkMove.split(',').map(Number); const j = i + by; [m.tracks[i], m.tracks[j]] = [m.tracks[j], m.tracks[i]]; stopSong(); touched(); return; }
      if (d.trkDel) { m.tracks.splice(+d.trkDel, 1); stopSong(); touched(); return; }
      if ('trkAdd' in d) {
        const files = await uploadFiles('audio/*,.mp3,.m4a,.ogg,.wav,.flac', true);
        if (!files.length) return;
        m.tracks.push(...files); m.enabled = true;
        touched(); toast(files.length > 1 ? `${files.length} songs added` : 'Song added');
        return;
      }
      if ('trkLib' in d) songPicker((t) => { m.tracks.push(t); m.enabled = true; touched(); });
    } catch (err) { fail(err); }
  });
  // The logo on each library's comic panel: drag (or arrow keys) to place, a slider or a quick spot, for one library at a time.
  const cmOf = (el) => { const ed = el.closest('[data-cm-lib]'); return ed && { ed, own: libs[+ed.dataset.cmLib] }; };
  const cmSet = (t, patch) => {
    t.own.comicLogo = { fx: 100, fy: 100, size: 100, ...(t.own.comicLogo || {}), ...patch };
    $('.cm-logo', t.ed).setAttribute('style', cmStyle(t.own.comicLogo));
    if (!$('[data-cm-reset]', t.ed)) $('.tl-ctl', t.ed).insertAdjacentHTML('beforeend', '<button class="btn sm" data-cm-reset title="Back to the bottom right">Reset</button>');
    dirty = true; for (const b of $$('.savebar button', box)) b.disabled = false; send();
    // The preview shows Home with Stage Select in view.
    const sel = $('[data-pv-go]', main), frame = $('iframe', main);
    if (sel.value !== '#/') { sel.value = '#/'; sel.onchange({ target: sel }); }
    clearTimeout(cmSet.t);
    cmSet.t = setTimeout(() => frame.contentWindow?.postMessage({ type: 'hallflix-show', selector: '.hf-stage' }, location.origin), 500);
  };
  const cmMove = (t, e) => {
    const r = $('.cm-panel', t.ed).getBoundingClientRect();
    cmSet(t, { fx: Math.round(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))), fy: Math.round(Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100))) });
  };
  box.addEventListener('pointerdown', (e) => {
    const panel = e.target.closest('.cm-panel');
    if (!panel || e.button) return;
    const t = cmOf(panel);
    e.preventDefault();
    panel.setPointerCapture(e.pointerId);
    panel.classList.add('dragging');
    $('.cm-logo', t.ed).focus({ preventScroll: true });
    cmMove(t, e);
    const move = (ev) => cmMove(t, ev);
    const up = () => { panel.classList.remove('dragging'); panel.removeEventListener('pointermove', move); panel.removeEventListener('pointerup', up); panel.removeEventListener('pointercancel', up); };
    panel.addEventListener('pointermove', move); panel.addEventListener('pointerup', up); panel.addEventListener('pointercancel', up);
  });
  box.addEventListener('keydown', (e) => {
    const logo = e.target.closest('.cm-logo');
    const d = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] }[e.key];
    if (!logo || !d) return;
    e.preventDefault();
    const t = cmOf(logo), c = { fx: 100, fy: 100, ...(t.own.comicLogo || {}) }, step = e.shiftKey ? 5 : 1;
    cmSet(t, { fx: Math.max(0, Math.min(100, +c.fx + d[0] * step)), fy: Math.max(0, Math.min(100, +c.fy + d[1] * step)) });
  });
  box.addEventListener('input', (e) => {
    const sz = e.target.closest('[data-cm-size]');
    if (sz) { sz.nextElementSibling.textContent = `${sz.value}%`; cmSet(cmOf(sz), { size: +sz.value }); }
  });
  box.addEventListener('click', (e) => {
    const pl = e.target.closest('[data-cm-place]');
    if (pl) { const [fx, fy] = CM_PLACES[pl.dataset.cmPlace]; cmSet(cmOf(pl), { fx, fy }); return; }
    const rs = e.target.closest('[data-cm-reset]');
    if (rs) { delete cmOf(rs).own.comicLogo; dirty = true; draw(); send(); }
  });
  // Logo on each tile: drag (or arrow keys) to place, a slider to size, for one library at a time.
  const tlOf = (el) => { const ed = el.closest('[data-tl-lib]'); return ed && { ed, id: +ed.dataset.tlLib, own: libs[+ed.dataset.tlLib] }; };
  const tlPaint = (t) => {
    const c = { place: 'bl', size: 100, ...(theme.tileLogo || {}), ...(t.own.tileLogo || {}) };
    $('.tl-logo', t.ed).setAttribute('style', tlStyle(tileSpot(c), Math.max(30, Math.min(300, +c.size || 100)) / 100));
  };
  const tlSet = (t, patch, redraw = false) => {
    t.own.tileLogo = { ...(t.own.tileLogo || {}), ...patch };
    if (redraw) { draw(); } else { tlPaint(t); const r = $('[data-tl-reset]', t.ed); if (!r) $('.tl-ctl', t.ed).insertAdjacentHTML('beforeend', '<button class="btn sm" data-tl-reset title="Follow the Whole app settings again">Reset</button>'); }
    dirty = true; for (const b of $$('.savebar button', box)) b.disabled = false; send(); showTiles();
  };
  const tlMove = (t, e) => {
    const r = $('.tl-tile', t.ed).getBoundingClientRect();
    const fx = Math.round(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
    const fy = Math.round(Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100)));
    tlSet(t, { place: 'free', fx, fy });
  };
  box.addEventListener('pointerdown', (e) => {
    const tile = e.target.closest('.tl-tile');
    if (!tile || e.button) return;
    const t = tlOf(tile);
    e.preventDefault();
    tile.setPointerCapture(e.pointerId);
    tile.classList.add('dragging');
    $('.tl-logo', t.ed).focus({ preventScroll: true });
    tlMove(t, e);
    const move = (ev) => tlMove(t, ev);
    const up = () => { tile.classList.remove('dragging'); tile.removeEventListener('pointermove', move); tile.removeEventListener('pointerup', up); tile.removeEventListener('pointercancel', up); };
    tile.addEventListener('pointermove', move); tile.addEventListener('pointerup', up); tile.addEventListener('pointercancel', up);
  });
  box.addEventListener('keydown', (e) => {
    const logo = e.target.closest('.tl-logo');
    const d = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] }[e.key];
    if (!logo || !d) return;
    e.preventDefault();
    const t = tlOf(logo), [x, y] = tileSpot({ place: 'bl', ...(theme.tileLogo || {}), ...(t.own.tileLogo || {}) });
    const step = e.shiftKey ? 5 : 1;
    tlSet(t, { place: 'free', fx: Math.max(0, Math.min(100, x + d[0] * step)), fy: Math.max(0, Math.min(100, y + d[1] * step)) });
  });
  box.addEventListener('input', (e) => {
    const tb = e.target.closest('[data-tl-bright]');
    if (tb) {
      const t = tlOf(tb), v = +tb.value;
      if (v) t.own.tileBrightness = v; else delete t.own.tileBrightness;
      tb.nextElementSibling.textContent = v ? `${v}%` : 'Auto';
      $('.tl-tile', t.ed).style.setProperty('--b', String((v || +theme.homeTiles?.brightness || 100) / 100));
      dirty = true; for (const b of $$('.savebar button', box)) b.disabled = false; send(); showTiles();
      return;
    }
    const sz = e.target.closest('[data-tl-size]');
    if (sz) { const t = tlOf(sz); sz.nextElementSibling.textContent = `${sz.value}%`; tlSet(t, { size: +sz.value }); }
  });
  box.addEventListener('change', (e) => {
    const ct = e.target.closest('[data-tl-count]');
    if (ct) tlSet(tlOf(ct), { count: ct.checked ? 'yes' : 'no' }, true);
  });
  box.addEventListener('click', (e) => {
    const rs = e.target.closest('[data-tl-reset]');
    if (rs) { const t = tlOf(rs); delete t.own.tileLogo; dirty = true; draw(); send(); showTiles(); }
  });
  // While the tile covers are being changed, the preview shows Home with the library tiles in view.
  const showTiles = () => {
    const sel = $('[data-pv-go]', main), frame = $('iframe', main);
    if (sel.value !== '#/') { sel.value = '#/'; sel.onchange({ target: sel }); }
    clearTimeout(showTiles.t);
    showTiles.t = setTimeout(() => frame.contentWindow?.postMessage({ type: 'hallflix-show', selector: '.libs' }, location.origin), 500);
  };
  box.addEventListener('input', (e) => { if (e.target.closest('[data-path^="tileCovers"], [data-path^="tileLogo"], [data-path^="homeTiles"], [data-path="bannerLogo"]')) showTiles(); });
  // While the logo at the top of the library pages is being moved, the preview shows a library page.
  const showLibPage = () => {
    const sel = $('[data-pv-go]', main);
    if (sel.value.startsWith('#/library/')) return;
    const want = curLib() ? `#/library/${curLib().id}` : [...sel.options].find((o) => o.value.startsWith('#/library/'))?.value;
    if (want) { sel.value = want; sel.onchange({ target: sel }); }
  };
  box.addEventListener('input', (e) => { if (e.target.closest('[data-path^="libPage"], [data-path="logoSize"], [data-path="libLogoSize"]')) showLibPage(); });
  const showRanked = () => {
    const sel = $('[data-pv-go]', main), frame = $('iframe', main);
    if (sel.value !== '#/') { sel.value = '#/'; sel.onchange({ target: sel }); }
    clearTimeout(showRanked.t);
    showRanked.t = setTimeout(() => frame.contentWindow?.postMessage({ type: 'hallflix-show', selector: '.row.ranked' }, location.origin), 500);
  };
  box.addEventListener('input', (e) => { if (e.target.closest('[data-path^="ranked."]')) showRanked(); });
  box.addEventListener('change', (e) => { if (e.target.closest('[data-path^="libPage"]')) showLibPage(); });
  box.addEventListener('click', async (e) => {
    const tl = e.target.closest('[data-tlpos]');
    if (tl) { const o = target(); o.tileLogo = { ...(o.tileLogo || {}), place: tl.dataset.tlpos }; dirty = true; draw(); send(); showTiles(); return; }
    if (e.target.closest('[data-logo-reset]') && curLib()) { delete libs[curLib().id].tileLogo; delete libs[curLib().id].logoSize; delete libs[curLib().id].libPage; dirty = true; draw(); send(); showTiles(); return; }
    if (e.target.closest('[data-covers-reset]') && curLib()) { delete libs[curLib().id].tileCovers; dirty = true; draw(); send(); showTiles(); return; }
    const lp = e.target.closest('[data-lpos]');
    if (lp) {
      const [x, y] = lp.dataset.lpos.split(',');
      const o = editing(); o.login = { ...(o.login || {}), x, y };
      dirty = true; draw(); send();
      return;
    }
    const as = e.target.closest('[data-asec]');
    if (as) {
      section = arcadeSection(as.dataset.asec);
      if (arrangeOn && section !== 'signin') { arrangeOn = false; $('.preview iframe', main)?.contentWindow?.postMessage({ type: 'hallflix-arrange', on: false }, location.origin); }
      draw(); box.scrollTop = 0;
      noteTab(`#modes/arcade${section === 'overview' ? '' : `/${section}`}`);
      const sel = $('[data-pv-go]', main), want = section === 'signin' ? '#/signin' : '#/';
      if (sel.value !== want) { sel.value = want; sel.onchange({ target: sel }); }
      return;
    }
    const t = e.target.closest('[data-tab],[data-preset],[data-save],[data-undo]');
    if (!t) return;
    if (t.dataset.tab) {
      tab = t.dataset.tab; draw();
      noteTab(tab === 'theme' ? '#look' : tab.startsWith('mode-') ? `#modes/${tab.slice(5)}${section === 'overview' ? '' : `/${section}`}` : `#look/${tab}`); // so the menu, reloading and search land on this tab
      const sel = $('[data-pv-go]', main); sel.value = curLib() ? `#/library/${curLib().id}` : showsSignin() ? '#/signin' : '#/'; sel.onchange({ target: sel });
    } else if (t.dataset.preset) {
      const p = L.presets.find((x) => x.id === t.dataset.preset);
      // On a device, a preset becomes that device's look (its name, logo, backgrounds and sign-in page still follow Everywhere).
      // Signature changes the browsing UI while retaining custom library presentation.
      const current = dev ? theme.devices[dev] || {} : theme;
      const tiles = {};
      if (p.id === 'hallflix-signature') {
        for (const key of ['tileLogo', 'tileCovers', 'tiles3d']) {
          if (current[key]) tiles[key] = clone(current[key]);
          else if (dev && theme[key]) tiles[key] = clone(theme[key]);
        }
        tiles.homeTiles = { ...p.theme.homeTiles, ...theme.homeTiles, ...current.homeTiles, layout: 'row' };
      }
      if (dev) theme.devices[dev] = { ...clone(p.theme), ...tiles, preset: p.id };
      else {
        const keep = { siteName: theme.siteName, logo: theme.logo, background: theme.background, login: theme.login, devices: theme.devices };
        theme = { ...merge(clone(L.defaults), p.theme), ...keep, ...tiles, preset: p.id };
      }
      dirty = true; draw(); send();
    } else if (t.hasAttribute('data-undo')) route();
    else if (t.hasAttribute('data-save')) {
      try {
        if (theme.night) theme.night.theme = clone(L.presets.find((x) => x.id === theme.night.preset)?.theme || {});
        const saved = await api('PUT', '/api/studio/theme', { theme, label: pendingImport ? `Imported ${pendingImport.name}` : 'Studio change', imported: pendingImport || undefined });
        pendingImport = null;
        if (saved?.theme) theme = saved.theme; // the server's checked copy: what every device now shows
        for (const l of L.libraries) if (JSON.stringify(libs[l.id]) !== JSON.stringify(l.look)) { await api('PUT', `/api/studio/libraries/${l.id}`, { look: libs[l.id] }); l.look = clone(libs[l.id]); }
        dirty = false; await loadHist(); draw();
        toast(saved?.problems?.length ? `Saved, with ${saved.problems.length} fix${saved.problems.length > 1 ? 'es' : ''}: ${saved.problems.slice(0, 3).join('; ')}${saved.problems.length > 3 ? '…' : ''}` : 'Saved. The new look is live on every device.', saved?.problems?.length ? 8000 : undefined);
      } catch (err) { fail(err); }
    }
  });
  draw();
};

/** Find songs in the music library and add them to the sign-in music. Each one is copied beside the uploads. */
function songPicker(add) {
  const d = dialog('Songs from the music library', html`<input type="text" data-song-q placeholder="Search by song, artist or album" style="width:100%">
    <div class="browser" data-songs><p class="muted small">Type to search your music.</p></div>`, { ok: '' });
  const box = $('[data-songs]', d.el);
  const find = debounce(async (term) => {
    const r = await api('GET', `/api/studio/songs?q=${encodeURIComponent(term)}`).catch(() => ({ songs: [] }));
    box.innerHTML = String(html`${r.songs.length ? r.songs.map((x) => html`<button data-song="${x.id}">＋ <b>${x.title}</b> <span class="muted">${[x.artist, x.album].filter(Boolean).join(' · ')}${x.seconds ? ` · ${mins(x.seconds)}` : ''}</span></button>`) : html`<p class="muted small">No songs match.</p>`}`);
  }, 220);
  $('[data-song-q]', d.el).addEventListener('input', (e) => find(e.target.value));
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-song]');
    if (!b || b.disabled) return;
    b.disabled = true; b.firstChild.textContent = '… ';
    try { add(await api('POST', `/api/studio/songs/${b.dataset.song}/use`)); b.firstChild.textContent = '✓ '; toast('Song added'); }
    catch (err) { b.disabled = false; b.firstChild.textContent = '＋ '; fail(err); }
  });
  find('');
}

// ---------- seasons ----------
// ---------- seasons and holidays ----------
// The year at a glance: every season's look and every dated pre-roll rule on one calendar, so a holiday is one stop.
const doy = (md, y = new Date().getFullYear()) => Math.round((new Date(y, +md.slice(0, 2) - 1, +md.slice(3)) - new Date(y, 0, 1)) / 864e5);
function yearCard(items) {
  if (!items.length) return '';
  const y = new Date().getFullYear(), len = doy('12-31', y) + 1, pct = (d) => `${((d / len) * 100).toFixed(2)}%`;
  const now = new Date(), today = doy(`${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`, y);
  const bars = (x) => {
    const a = doy(dayOf(x.starts, y), y), b = doy(dayOf(x.ends, y), y) + 1;
    return (a < b ? [[a, b]] : [[a, len], [0, b]]).map(([f, t]) => html`<i class="yb ${x.kind} ${x.off ? 'off' : ''} ${x.on ? 'now' : ''}" style="left:${pct(f)};width:${pct(Math.max(1, t - f))}" ${x.id ? raw(`data-yb="${x.id}"`) : ''}
      title="${x.name}: ${niceDate(x.starts)} to ${niceDate(x.ends)}${x.off ? ' (off)' : ''}"></i>`);
  };
  const order = (x) => doy(dayOf(x.starts, y), y);
  return html`<div class="card year"><h2>The year at a glance</h2>
    <p class="muted small">Looks (<i class="key look"></i>) and dated pre-roll rules (<i class="key preroll"></i>) for ${y}. Click a look to edit it; pre-roll dates are changed in <a href="#prerolls/rules">Pre-rolls › Rules</a>.</p>
    <div class="yr"><div class="yr-row yr-head"><span></span><div class="yr-track">${MONTHS.map((m, i) => html`<b style="left:${pct(doy(`${String(i + 1).padStart(2, '0')}-01`, y))};width:${pct(doy(i === 11 ? '12-31' : `${String(i + 2).padStart(2, '0')}-01`, y) - doy(`${String(i + 1).padStart(2, '0')}-01`, y))}" title="${m}">${m[0]}</b>`)}</div></div>
      ${[...items].sort((a, b) => order(a) - order(b) || (a.kind === 'look' ? -1 : 1)).map((x) => html`<div class="yr-row"><span class="${x.off ? 'muted' : ''}">${x.kind === 'preroll' ? '▶ ' : ''}${x.name}</span><div class="yr-track">${bars(x)}</div></div>`)}
      <div class="yr-today" style="left:calc(var(--yrlab) + (100% - var(--yrlab)) * ${(today / len).toFixed(4)})" title="Today"></div></div></div>`;
}
/** Sign-in songs that play only while this season is on. */
function seasonMusicCard(cur) {
  const list = Array.isArray(cur.look.theme.login?.music?.tracks) ? cur.look.theme.login.music.tracks : [];
  return html`<div class="card"><h2>Sign-in music for this season</h2>
    <p class="muted small">Played on the title screen and sign-in page instead of your everyday songs while the season is on. Leave it empty to keep the everyday music. Volume and the music button follow Look and feel › Sign-in page.</p>
    <div class="tracks">${list.map((t, i) => html`<div class="row track"><span class="grow">♪ ${t.name || fileName(t.url)}</span><button class="btn sm danger" data-smdel="${i}" title="Remove">✕</button></div>`)}</div>
    <div class="row-btns"><button class="btn sm" data-smadd>Upload songs</button></div></div>`;
}
/** The dated pre-roll rules that run during this season's dates. */
function seasonPrerollsCard(cur, dated) {
  const y = new Date().getFullYear(), days = (a, b) => { const f = doy(dayOf(a, y), y), t = doy(dayOf(b, y), y); const out = new Set(); for (let d = f; ; d = (d + 1) % 366) { out.add(d); if (d === t || out.size > 366) break; } return out; };
  let mine = new Set(); try { mine = days(cur.starts, cur.ends); } catch { /* dates not set yet */ }
  const overlap = dated.filter((r) => [...days(r.match.from, r.match.to)].some((d) => mine.has(d)));
  return html`<div class="card"><h2>Pre-rolls in these dates</h2>
    ${overlap.length ? overlap.map((r) => html`<div class="row"><div class="grow"><b>${r.name}${r.enabled ? '' : html` <span class="pill">Off</span>`}</b><span>${niceDate(r.match.from)} to ${niceDate(r.match.to)}</span></div></div>`)
    : html`<p class="muted small">No pre-roll rule runs in these dates yet. A dated rule with seasonal clips (tag them, say, “${(cur.name || 'holiday').toLowerCase()}”) makes the season sound as well as look the part.</p>`}
    <div class="row-btns"><a class="btn sm" href="#prerolls/rules">Open pre-roll rules</a></div></div>`;
}
pages.seasons = async (main) => {
  main.className = 'split';
  const L = await api('GET', '/api/studio/look');
  // Pre-roll rules that run between two dates, so the year view and each season show the pre-rolls beside the looks.
  const dated = ((await api('GET', '/api/studio/prerolls').catch(() => null))?.rules || []).filter((r) => r.match?.from && r.match?.to && dayOf(r.match.from) && dayOf(r.match.to));
  let cur = null; // the season being edited
  main.innerHTML = String(html`<section class="controls"></section>${previewPane(L.libraries)}`);
  const box = $('.controls', main);
  const send = wirePreview(main, () => (cur ? { season: { ...cur, enabled: true } } : { noSeason: true }));
  // Quick starts through the year. Easter and Thanksgiving move with the calendar.
  const STARTERS = [['New Year', '12-31', '01-02', 'new-year'], ['Winter Frost', '01-03', '02-06', 'winter-frost'], ['Valentine', '02-07', '02-14', 'valentine'],
    ['St Patrick', '03-14', '03-17', 'st-patrick'], ['Easter', 'easter-7', 'easter+1', 'easter'], ['Spring', '03-20', '05-15', 'spring'],
    ['Independence Day', '07-01', '07-05', 'independence-day'], ['Summer Nights', '06-21', '08-31', 'summer-nights'], ['Autumn', '09-22', '10-01', 'autumn'],
    ['Halloween', '10-01', '10-31', 'halloween'], ['Thanksgiving', '11/4thu-6', '11/4thu+1', 'thanksgiving'], ['Winter Holiday', '12-01', '12-26', 'winter-holiday'],
    ['Hanukkah', '12-14', '12-22', 'hanukkah']].filter(([, , , p]) => L.presets.some((x) => x.id === p));
  const fresh = (name = '', starts = '01-01', ends = '01-07', preset = '') => ({ name, starts, ends, enabled: true, look: { theme: preset ? { ...clone(L.presets.find((p) => p.id === preset).theme), preset } : {}, libraries: {} } });
  const draw = () => {
    if (!cur) {
      box.innerHTML = String(html`${head('Seasons and holidays', 'A season is a look that switches itself on between two dates each year, then hands back to your everyday look. Its backgrounds, sign-in music and dated pre-rolls are all here.', html`<button class="btn primary" data-new>New season</button>`)}
        ${yearCard([...L.seasons.map((x) => ({ id: x.id, name: x.name, starts: x.starts, ends: x.ends, off: !x.enabled, on: L.active === x.name, kind: 'look' })),
    ...dated.map((r) => ({ name: r.name, starts: r.match.from, ends: r.match.to, off: !r.enabled, kind: 'preroll' }))])}
        <div class="card">${L.seasons.length ? L.seasons.map((s) => html`<div class="row" data-id="${s.id}"><div class="grow"><b>${s.name} ${L.active === s.name ? html`<span class="pill live">On now</span>` : !s.enabled ? html`<span class="pill">Off</span>` : ''}</b><span>${niceDate(s.starts)} to ${niceDate(s.ends)}, every year</span></div>
          <div class="tools"><button class="btn sm" data-edit>Edit</button><button class="btn sm danger" data-del>Delete</button></div></div>`) : html`<p class="muted">No seasons yet. Start with one of these, or make your own.</p>`}</div>
        <div class="card"><h2>Quick starts</h2><p class="muted small">Each one comes with its dates (Easter and Thanksgiving move with the calendar), colours and moving effect. Change anything before saving. Where two seasons overlap, the one further down the list wins.</p>
          <div class="presets">${STARTERS.map(([n, a, b, p]) => html`<button class="preset" data-starter="${p}" title="${niceDate(a)} to ${niceDate(b)}">${swatch(L.presets.find((x) => x.id === p).theme, L.defaults)}<b>${n}</b><span class="muted small">${L.seasons.some((x) => x.name === n) ? 'Added' : fixedNice(dayOf(a))}</span></button>`)}</div></div>`);
      return;
    }
    const t = cur.look.theme;
    box.innerHTML = String(html`${head(cur.id ? `Edit ${cur.name}` : 'New season', 'The preview shows this season as if it were switched on today. Anything left alone keeps your everyday look.')}
      <div class="card"><h2>When</h2><label class="f"><span>Name</span><input type="text" data-path="name" value="${cur.name}" placeholder="Halloween"></label>
        ${dates('s', 'Starts', cur.starts)}${dates('e', 'Ends', cur.ends)}${check(cur, 'enabled', 'Switch on automatically each year')}</div>
      <div class="card"><h2>Look</h2><div class="presets" style="margin-bottom:12px">${L.presets.map((p) => html`<button class="preset ${t.preset === p.id ? 'on' : ''}" data-preset="${p.id}" title="${p.description}">${swatch(p.theme, L.defaults)}<b>${p.name}</b></button>`)}</div>
        ${check(cur, 'look.custom', 'Fine-tune the colours')}
        ${cur.look.custom ? html`${color(cur, 'look.theme.colors.bg', 'Background')}${color(cur, 'look.theme.colors.surface', 'Panels')}${color(cur, 'look.theme.colors.accent', 'Accent')}${color(cur, 'look.theme.colors.accent2', 'Second accent')}` : ''}
        ${select(cur, 'look.theme.effect', 'Moving effect', L.options.effects, 'Keep the usual')}${select(cur, 'look.theme.effectDensity', 'How many', L.options.densities, 'Keep the usual')}${select(cur, 'look.theme.texture', 'Texture', L.options.textures, 'Keep the usual')}
        ${image(cur, 'look.theme.background.image', 'Home background')}${image(cur, 'look.theme.login.image', 'Sign-in background')}${image(cur, 'look.theme.logo.image', 'Seasonal logo')}${image(cur, 'look.theme.ident.video', 'Seasonal ident video (MP4)')}</div>
      ${seasonMusicCard(cur)}
      ${seasonPrerollsCard(cur, dated)}
      ${cssCard(cur, 'look.theme.css', 'Added on top of your everyday custom CSS while this season is on.')}
      ${L.libraries.length ? html`<div class="card"><h2>Library backgrounds for this season</h2>${L.libraries.map((l) => image(cur, `look.libraries.${l.id}.background`, l.name))}</div>` : ''}
      <div class="savebar"><button class="btn primary" data-save>Save season</button><button class="btn" data-back>Cancel</button></div>`);
  };
  bind(box, new Proxy({}, { get: (_, k) => cur?.[k], set: (_, k, v) => { cur[k] = v; return true; } }), (redraw) => {
    if (!cur) return;
    const base = merge(clone(L.defaults), L.theme).colors;
    if (cur.look.custom && !cur.look.theme.colors) { cur.look.theme.colors = { ...base, ...(L.presets.find((p) => p.id === cur.look.theme.preset)?.theme.colors || {}) }; redraw = true; }
    if (!cur.look.custom && $('[data-path="look.theme.colors.bg"]', box)) redraw = true;
    if (redraw) draw();
    send();
  });
  box.addEventListener('input', (e) => { if (cur && e.target.matches('[data-md]')) { cur.starts = readDate(box, 's'); cur.ends = readDate(box, 'e'); } });
  box.addEventListener('change', (e) => { if (cur && e.target.matches('[data-md]')) { cur.starts = readDate(box, 's'); cur.ends = readDate(box, 'e'); } });
  box.addEventListener('click', async (e) => {
    const yb = e.target.closest('[data-yb]');
    if (yb && !cur) { const s = L.seasons.find((x) => x.id === +yb.dataset.yb); if (s) { cur = clone(s); cur.look = { theme: {}, libraries: {}, ...cur.look }; draw(); send(); } return; }
    const sm = e.target.closest('[data-smadd],[data-smdel]');
    if (sm && cur) {
      try {
        const music = (cur.look.theme.login ||= {}).music ||= {};
        if (sm.dataset.smdel !== undefined) { music.tracks.splice(+sm.dataset.smdel, 1); if (!music.tracks.length) delete cur.look.theme.login.music; }
        else { const files = await uploadFiles('audio/*,.mp3,.m4a,.ogg,.wav,.flac', true); if (!files.length) return; music.tracks = [...(Array.isArray(music.tracks) ? music.tracks : []), ...files]; music.enabled = true; }
        draw(); send();
      } catch (err) { fail(err); }
      return;
    }
    const t = e.target.closest('[data-new],[data-edit],[data-del],[data-starter],[data-preset],[data-save],[data-back]');
    if (!t) return;
    const row = t.closest('[data-id]'), s = row && L.seasons.find((x) => x.id === +row.dataset.id);
    try {
      if (t.hasAttribute('data-new')) cur = fresh();
      else if (t.dataset.starter) { const st = STARTERS.find((x) => x[3] === t.dataset.starter); cur = fresh(st[0], st[1], st[2], st[3]); }
      else if (t.hasAttribute('data-edit')) { cur = clone(s); cur.look = { theme: {}, libraries: {}, ...cur.look }; }
      else if (t.hasAttribute('data-del')) return void confirmBox(`Delete ${s.name}?`, 'The season is removed. Your everyday look is not affected.', 'Delete', async () => { await api('DELETE', `/api/studio/seasons/${s.id}`); route(); });
      else if (t.dataset.preset) { const p = L.presets.find((x) => x.id === t.dataset.preset); const keep = cur.look.theme; cur.look.theme = { ...clone(p.theme), preset: p.id, background: keep.background, login: keep.login, logo: keep.logo }; if (!p.theme.effect && keep.effect) cur.look.theme.effect = keep.effect; }
      else if (t.hasAttribute('data-back')) cur = null;
      else if (t.hasAttribute('data-save')) {
        cur.starts = readDate(box, 's'); cur.ends = readDate(box, 'e');
        if (!cur.look.custom && !cur.look.theme.preset) delete cur.look.theme.colors;
        await api('POST', '/api/studio/seasons', cur);
        toast(`${cur.name} saved`); return void route();
      }
      draw(); send();
    } catch (err) { fail(err); }
  });
  draw();
};

// ---------- pre-rolls ----------
// ---------- profiles ----------
// A "Manage profiles" grid: big pictures, when each person was last active and on how many devices, and an editor
// with the picture chooser, colour, PIN, admin access, the parental controls that apply, and the account tools.
const PROFILE_COLORS = ['#35d0d0', '#2a6df4', '#6366f1', '#b344d6', '#ff4d7e', '#f43f5e', '#ff7a3d', '#e8b84a', '#84cc16', '#1ce783', '#14b8a6', '#94a3b8'];
function ago(t) {
  if (!t) return 'Never signed in';
  const s = (Date.now() - new Date(t)) / 1000;
  if (s < 120) return 'Active just now';
  if (s < 3600) return `Active ${Math.round(s / 60)} min ago`;
  if (s < 86400) return `Active ${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 45) return `Active ${Math.round(s / 86400)} days ago`;
  return `Last active ${new Date(t).toLocaleDateString()}`;
}
const faceStyle = (p) => `background:${p.color ? `linear-gradient(135deg, ${p.color}, color-mix(in srgb, ${p.color} 55%, #000))` : 'linear-gradient(135deg, var(--violet), var(--cyan))'}`;
const face = (p, big = false) => html`<span class="avatar ${big ? 'xl' : ''}" style="${faceStyle(p)}">${p.avatar ? html`<img src="${p.avatar}" alt="">` : (p.name || '?')[0].toUpperCase()}</span>`;
pages.profiles = async (main) => {
  const { editAvatar, saveAvatar, addToGallery } = await import('/js/avatar.js');
  let me = null, list = [], gallery = [];
  try { me = (await api('GET', '/api/boot')).profile; } catch { /* fine */ }
  const draw = async () => {
    let guard, A;
    [list, guard, gallery, A] = await Promise.all([api('GET', '/api/studio/profiles'), api('GET', '/api/studio/guard').catch(() => ({ rules: [] })), api('GET', '/api/avatars').catch(() => []), api('GET', '/api/studio/access').catch(() => null)]);
    // Menu access: a grid of what each profile can reach (libraries and menu features). Ticked means they can.
    const acc = (id) => A?.access?.[id] || { libraries: [], off: [] };
    const offCount = (id) => acc(id).libraries.length + acc(id).off.length;
    const accessCard = () => {
      if (!A) return '';
      const viewers = A.profiles;
      const cell = (p, type, key) => p.admin ? html`<td class="ma-c"><span class="ma-all" title="Admins always see everything">✓</span></td>`
        : html`<td class="ma-c"><input type="checkbox" data-ma="${p.id}" data-mt="${type}" data-mk="${key}" ${(type === 'lib' ? acc(p.id).libraries.includes(+key) : acc(p.id).off.includes(key)) ? '' : 'checked'} aria-label="${p.name}: ${key}"></td>`;
      return html`<div class="card ma" id="menu-access"><h2>Menu access</h2><p class="muted small">What each profile can reach from the menu. Untick to turn something off for that person. A library turned off is locked, not just hidden: its titles leave Home, search and every list, and links to them don't open. Admins always see everything. Changes apply the next time they open HallFlix or refresh.</p>
        <div class="ma-wrap"><table class="ma-t"><thead><tr><th></th>${viewers.map((p) => html`<th class="ma-h">${face(p)}<span>${p.name}</span>${p.admin ? html`<small class="muted">Admin</small>` : html`<span class="ma-quick"><button class="linkbtn" data-maall="${p.id}">All</button> · <button class="linkbtn" data-manone="${p.id}">None</button></span>`}</th>`)}</tr></thead>
          <tbody><tr class="ma-g"><td colspan="${viewers.length + 1}">Libraries</td></tr>
          ${A.libraries.map((l) => html`<tr><th class="ma-r">${l.name}<small class="muted"> · ${l.kind}</small></th>${viewers.map((p) => cell(p, 'lib', l.id))}</tr>`)}
          <tr class="ma-g"><td colspan="${viewers.length + 1}">Menu</td></tr>
          <tr><th class="ma-r">Home<small class="muted"> · always on</small></th>${viewers.map(() => html`<td class="ma-c"><span class="ma-all">✓</span></td>`)}</tr>
          ${A.features.map((f) => html`<tr><th class="ma-r" title="${f.about}">${f.name}<small class="muted"> · ${f.about}</small></th>${viewers.map((p) => cell(p, 'feat', f.key))}</tr>`)}
          </tbody></table></div><p class="muted small" data-manote></p></div>`;
    };
    const saveAccess = async () => {
      try { A.access = (await api('PUT', '/api/studio/access', { access: A.access })).access; $('[data-manote]', main).textContent = 'Saved.'; } catch (e) { fail(e); }
    };
    const rulesFor = (id) => (guard.rules || []).filter((r) => r.enabled !== false && (r.profiles || []).includes(id)).map((r) => r.name);
    main.innerHTML = String(html`${head('Profiles', 'Everyone who watches gets a profile with their own picture, history, list and sign-in. Click a profile to change anything about it.', html`<button class="btn primary" data-new>Add a profile</button>`)}
      <div class="pf-grid">${list.map((p) => {
        const rules = rulesFor(p.id);
        return html`<button class="pf-tile" data-edit="${p.id}" aria-label="Edit ${p.name}">${face(p, true)}<span class="pf-edit">Edit</span>
          <b>${p.name}${p.id === me?.id ? html` <small class="muted">(you)</small>` : ''}</b>
          <span class="pf-tags">${p.admin ? html`<span class="pill live">Admin</span>` : html`<span class="pill">Viewer</span>`}${rules.length ? html`<span class="pill bad" title="${rules.join(', ')}">Parental controls</span>` : ''}${!p.admin && offCount(p.id) ? html`<span class="pill" title="Some menu items are turned off">Limited menu</span>` : ''}</span>
          <span class="muted small">${ago(p.seen)}${p.devices ? ` · ${p.devices} device${p.devices === 1 ? '' : 's'}` : ''}</span>
          <span class="muted small">${p.watched} watched · ${p.read} read</span></button>`;
      })}<button class="pf-tile pf-add" data-new><span class="avatar xl">+</span><b>Add a profile</b><span class="muted small">For someone else who watches</span></button></div>
      ${accessCard()}
      <div class="card pf-gallery"><div class="pf-ghead"><div><h2>Picture gallery</h2><p class="muted small">Add pictures once, then give them to anyone: drag a picture onto a profile above, or click it and choose who gets it.
        You can also drop a picture from your computer straight onto a profile. Pictures are cut to a square from the middle; use “Add one and frame it” to choose the part yourself.</p></div>
        <div class="tools"><button class="btn primary" data-gadd>Add pictures</button><button class="btn" data-gframe>Add one and frame it</button><input type="file" accept="image/*" multiple hidden data-gin></div></div>
        <div class="pf-gdrop" data-gdrop>${gallery.length ? gallery.map((g) => html`<div class="pf-g" draggable="true" data-g="${g.name}"><button data-guse="${g.name}" aria-label="Give this picture to a profile"><img src="${g.url}" alt="" loading="lazy" draggable="false"></button>
          <button class="pf-gx" data-gdel="${g.name}" aria-label="Remove from the gallery" title="Remove from the gallery">✕</button></div>`)
        : html`<p class="muted">No pictures yet. Drop some here, or press “Add pictures”. You can pick several at once.</p>`}</div><p class="muted small" data-gnote></p></div>`);
    const form = (p) => {
      const v = { id: p?.id, name: p?.name || '', admin: !!p?.admin, color: p?.color || '', password: '' };
      let pic = null; // a picture chosen before saving: { blob } or { remove: true }
      const preview = () => (pic?.blob ? { ...v, avatar: URL.createObjectURL(pic.blob) } : pic?.gallery ? { ...v, avatar: `/uploads/avatar-gallery/${pic.gallery}` } : pic?.remove ? { ...v, avatar: null } : { ...v, avatar: p?.avatar });
      const rules = p ? rulesFor(p.id) : [];
      const body = () => html`<div class="pf-form"><div class="pf-left"><button class="pf-face" data-pic aria-label="Change the picture">${face(preview(), true)}<span>Change picture</span></button>
          ${preview().avatar ? html`<button class="btn sm" data-nopic>Remove picture</button>` : ''}</div>
        <div class="pf-right">${text(v, 'name', 'Name')}
          <div class="f"><span>Colour</span><span class="pf-swatches">${PROFILE_COLORS.map((c) => html`<button type="button" data-sw="${c}" class="${v.color === c ? 'on' : ''}" style="background:${c}" aria-label="Colour ${c}"></button>`)}</span></div>
          <label class="f"><span>${p ? 'New password or PIN' : 'Password or PIN'}</span><input type="password" data-path="password" autocomplete="new-password" placeholder="${p ? 'Leave empty to keep the current one' : 'At least 4 characters'}"></label>
          ${check(v, 'admin', 'Admin (can open the Studio and change everything)')}
          ${p ? html`<div class="f"><span>Parental controls</span><span>${rules.length ? rules.join(', ') : html`<span class="muted">None</span>`} · <a href="#guard" data-x>Change</a></span></div>
            <div class="f"><span>Menu access</span><span>${p.admin ? html`<span class="muted">Admins see everything</span>` : offCount(p.id) ? `${[...acc(p.id).libraries.map((id) => A.libraries.find((l) => l.id === id)?.name).filter(Boolean), ...acc(p.id).off.map((k) => A.features.find((f) => f.key === k)?.name)].join(', ')} turned off` : html`<span class="muted">Everything</span>`} · <button class="linkbtn" data-goaccess>Change</button></span></div>
            <div class="pf-danger"><h3>Account</h3><p class="muted small">${ago(p.seen)} · ${p.devices || 0} signed-in device${p.devices === 1 ? '' : 's'} · added ${new Date(p.created).toLocaleDateString()}</p>
              <div class="pf-actions"><button class="btn sm" data-signout ${p.devices ? '' : 'disabled'}>Sign out on all devices</button><button class="btn sm" data-clearhist>Clear watch and reading history</button>
              ${p.id !== me?.id ? html`<button class="btn sm danger" data-del>Delete profile</button>` : ''}</div></div>` : ''}</div></div>`;
      const d = dialog(p ? `Edit ${p.name}` : 'Add a profile', body(), { wide: true, onOk: async () => {
        const b = { id: v.id, name: v.name, admin: v.admin, color: v.color || null };
        if (v.password) b.password = v.password;
        const saved = await api('POST', '/api/studio/profiles', b);
        if (pic) await saveAvatar(saved.id, pic);
        toast('Saved'); draw();
      } });
      const redraw = () => { d.el.innerHTML = String(body()); };
      bind(d.el, v, () => {});
      d.el.addEventListener('click', async (e) => {
        const t = e.target;
        const sw = t.closest('[data-sw]');
        if (sw) { v.color = v.color === sw.dataset.sw ? '' : sw.dataset.sw; redraw(); return; }
        if (t.closest('[data-pic]')) { const res = await editAvatar({ profile: preview(), title: `A picture for ${v.name || 'this profile'}`, manage: true }); if (res) { pic = res; redraw(); } return; }
        if (t.closest('[data-nopic]')) { pic = { remove: true }; redraw(); return; }
        if (t.closest('[data-x]')) { d.close(); return; }
        if (t.closest('[data-goaccess]')) { d.close(); $('#menu-access', main)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        if (t.closest('[data-signout]')) { await api('POST', `/api/studio/profiles/${p.id}/signout`).then(() => toast(`${p.name} is signed out everywhere${p.id === me?.id ? ' else' : ''}`), fail); d.close(); draw(); return; }
        if (t.closest('[data-clearhist]')) { d.close(); confirmBox(`Clear ${p.name}'s history?`, 'Everything they have watched and read, and where they stopped, is forgotten. Their list and playlists stay.', 'Clear history', async () => { await api('POST', `/api/studio/profiles/${p.id}/clear`); toast('History cleared'); draw(); }); return; }
        if (t.closest('[data-del]')) { d.close(); confirmBox(`Delete ${p.name}?`, 'Their watch history, list and playlists are deleted too.', 'Delete', async () => { await api('DELETE', `/api/studio/profiles/${p.id}`); draw(); }); }
      });
    };
    main.onchange = (e) => {
      const c = e.target.closest('[data-ma]');
      if (!c) return;
      const id = c.dataset.ma, a = A.access[id] = A.access[id] || { libraries: [], off: [] };
      const field = c.dataset.mt === 'lib' ? 'libraries' : 'off', key = c.dataset.mt === 'lib' ? +c.dataset.mk : c.dataset.mk;
      a[field] = c.checked ? a[field].filter((x) => x !== key) : [...new Set([...a[field], key])];
      saveAccess();
    };
    main.onclick = async (e) => {
      const all = e.target.closest('[data-maall]'), none = e.target.closest('[data-manone]');
      if (all || none) {
        const id = (all || none).dataset[all ? 'maall' : 'manone'];
        A.access[id] = all ? { libraries: [], off: [] } : { libraries: A.libraries.map((l) => l.id), off: A.features.map((f) => f.key) };
        await saveAccess(); draw(); return;
      }
      if (e.target.closest('[data-new]')) return form(null);
      if (e.target.closest('[data-gadd]')) return $('[data-gin]', main).click();
      if (e.target.closest('[data-gframe]')) { const res = await editAvatar({ title: 'Add a picture to the gallery' }); if (res?.blob) { await addToGallery(res.blob).then(() => toast('Added to the gallery'), fail); draw(); } return; }
      const del = e.target.closest('[data-gdel]');
      if (del) { await api('DELETE', `/api/studio/avatars/${del.dataset.gdel}`).catch(fail); toast('Removed from the gallery. Profiles using it keep their picture.'); draw(); return; }
      const use = e.target.closest('[data-guse]');
      if (use) {
        const name = use.dataset.guse, g = gallery.find((x) => x.name === name);
        const d = dialog('Who gets this picture?', html`<div class="pf-pick"><img class="pf-pickimg" src="${g.url}" alt=""><div class="pf-pickwho">${list.map((p) => html`<button class="pf-who" data-to="${p.id}">${face(p)}<b>${p.name}</b></button>`)}</div></div>`, { ok: '' });
        d.el.addEventListener('click', async (ev) => { const b = ev.target.closest('[data-to]'); if (!b) return; d.close(); await give(+b.dataset.to, { gallery: name }); });
        return;
      }
      const t = e.target.closest('[data-edit]');
      if (t) form(list.find((x) => x.id === +t.dataset.edit));
    };
    const give = async (id, res) => {
      const p = list.find((x) => x.id === id);
      try { await saveAvatar(id, res); toast(`New picture for ${p?.name || 'that profile'}`); } catch (err) { fail(err); }
      draw();
    };
    const upload = async (files) => {
      const pics = [...files].filter((f) => /^image\//.test(f.type));
      if (!pics.length) return;
      const note = $('[data-gnote]', main);
      let k = 0, bad = 0;
      for (const f of pics) { note.textContent = `Adding ${++k} of ${pics.length}…`; try { await addToGallery(f); } catch { bad++; } }
      toast(bad ? `Added ${pics.length - bad}, ${bad} could not be read` : `Added ${pics.length} picture${pics.length === 1 ? '' : 's'} to the gallery`);
      draw();
    };
    $('[data-gin]', main).onchange = (e) => upload(e.target.files);
    // Drag a gallery picture, or a file from the computer, onto a profile; or files onto the gallery.
    main.ondragstart = (e) => { const g = e.target.closest?.('[data-g]'); if (g) { e.dataTransfer.setData('application/x-hallflix-avatar', g.dataset.g); e.dataTransfer.effectAllowed = 'copy'; } };
    main.ondragover = (e) => {
      const zone = e.target.closest?.('[data-edit], [data-gdrop]');
      for (const z of $$('.drop-on', main)) if (z !== zone) z.classList.remove('drop-on');
      if (!zone) return;
      if (zone.matches('[data-gdrop]') && !e.dataTransfer.types.includes('Files')) return;
      e.preventDefault(); zone.classList.add('drop-on');
    };
    main.ondragleave = (e) => { const zone = e.target.closest?.('.drop-on'); if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove('drop-on'); };
    main.ondrop = async (e) => {
      const zone = e.target.closest?.('[data-edit], [data-gdrop]');
      for (const z of $$('.drop-on', main)) z.classList.remove('drop-on');
      if (!zone) return;
      e.preventDefault();
      if (zone.matches('[data-gdrop]')) return upload(e.dataTransfer.files);
      const name = e.dataTransfer.getData('application/x-hallflix-avatar');
      const file = [...e.dataTransfer.files].find((f) => /^image\//.test(f.type));
      if (name) give(+zone.dataset.edit, { gallery: name });
      else if (file) give(+zone.dataset.edit, { blob: file });
    };
  };
  await draw();
};

// ---------- lyrics ----------
// Where lyrics come from: files on the NAS first, then the services here, in this order. LRCLIB is built in; any JSON
// lyrics API can be added by its address and where the lyrics sit in its answer; plugins can add services too.
pages.lyrics = async (main) => {
  let L = await api('GET', '/api/studio/lyrics');
  let dirty = false;
  const KIND = { builtin: 'Built in', custom: 'Your own', plugin: 'Plugin' };
  const save = async () => {
    try { L = { ...L, ...(await api('PUT', '/api/studio/lyrics', { providers: L.providers, autoFetch: L.autoFetch, saveLrc: L.saveLrc })) }; dirty = false; toast('Saved'); draw(); }
    catch (e) { fail(e); }
  };
  const editor = (p) => {
    const v = p ? JSON.parse(JSON.stringify(p)) : { id: `custom:${Date.now().toString(36)}`, name: '', url: '', synced: 'syncedLyrics', plain: 'plainLyrics', result: '', searchUrl: '', searchList: '', headers: {}, enabled: true };
    const hdr = Object.entries(v.headers || {}).map(([k, x]) => `${k}: ${x}`).join('\n');
    const d = dialog(p ? `Edit ${p.name}` : 'Add a lyrics service', html`<p class="muted small" style="margin-bottom:10px">Any web service that answers with JSON (or plain LRC text) works. Put
        <code>{artist}</code>, <code>{title}</code>, <code>{album}</code> and <code>{duration}</code> (seconds) in the address where the song goes.</p>
      ${text(v, 'name', 'Name', 'My lyrics service')}
      ${text(v, 'url', 'Address', 'https://lyrics.example.com/get?artist={artist}&title={title}&duration={duration}')}
      ${text(v, 'result', 'Answer is inside', 'Leave empty, or a path like data or results.0')}
      ${text(v, 'synced', 'Synced lyrics field', 'syncedLyrics')}
      ${text(v, 'plain', 'Plain lyrics field', 'plainLyrics')}
      <details style="margin-top:8px"><summary class="muted">Search and sign-in (optional)</summary>
        ${text(v, 'searchUrl', 'Search address', 'https://lyrics.example.com/search?q={query}')}
        ${text(v, 'searchList', 'Results are in', 'Leave empty if the answer is a list')}
        <label class="f block"><span>Headers</span><textarea data-hdr rows="3" placeholder="Authorization: Bearer abc123" style="width:100%">${hdr}</textarea></label></details>`,
    { wide: true, onOk: async (el) => {
      if (!v.name.trim() || !/^https?:\/\//i.test(v.url.trim())) { toast('Give it a name and an address starting with https://'); return false; }
      v.headers = Object.fromEntries($('[data-hdr]', el).value.split('\n').map((l) => l.split(/:(.*)/s).map((x) => (x || '').trim())).filter(([k, x]) => k && x));
      const i = L.providers.findIndex((x) => x.id === v.id);
      if (i >= 0) L.providers[i] = { ...v, kind: 'custom' }; else L.providers.push({ ...v, kind: 'custom' });
      await save();
    } });
    bind(d.el, v, () => {});
  };
  const draw = () => {
    const c = L.counts || {};
    main.innerHTML = String(html`${head('Lyrics', 'Lyrics come from the NAS first: a .lrc or .txt file with the same name as the song, or the song’s own tags. If there are none, HallFlix asks the services below, in order, and keeps what it finds.',
      html`<button class="btn primary" data-save ${dirty ? '' : 'disabled'}>Save</button>`)}
      <div class="card"><h2>Looking songs up</h2>
        <label class="check"><input type="checkbox" data-auto ${L.autoFetch ? 'checked' : ''}> Look up lyrics online when a song has none on the NAS</label>
        <label class="check"><input type="checkbox" data-savelrc ${L.saveLrc ? 'checked' : ''}> Save lyrics found online next to the songs as .lrc files</label>
        <p class="muted small">Saving needs write access to your media folder (drop <code>:ro</code> from the media line in the compose file). Existing files are never overwritten, except by lyrics someone chose by hand.</p></div>
      <div class="card"><h2>Lyrics services</h2><p class="muted small" style="margin-bottom:6px">Tried from the top. Turn one off to skip it; use the arrows to change the order.</p>
        ${L.providers.map((p, i) => html`<div class="row" data-i="${i}"><label class="check" style="margin:0"><input type="checkbox" data-on ${p.enabled ? 'checked' : ''} aria-label="Use ${p.name}"></label>
          <div class="grow"><b>${p.name} <span class="pill ${p.kind === 'builtin' ? 'live' : ''}">${KIND[p.kind] || p.kind}${p.plugin ? `: ${p.plugin}` : ''}</span></b><span>${p.description || p.url || ''}</span></div>
          <div class="tools"><button class="btn sm" data-up ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button class="btn sm" data-down ${i < L.providers.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
            <button class="btn sm" data-try>Test</button>${p.kind === 'custom' ? html`<button class="btn sm" data-edit>Edit</button><button class="btn sm danger" data-del>Remove</button>` : ''}</div></div>`)}
        <div class="row"><button class="btn" data-add>Add a lyrics service</button><span class="muted small grow">Plugins can add services too: see “Lyrics” in the plugin guide.</span></div></div>
      <div class="card"><h2>Try a song</h2><p class="muted small">Asks every service for one song, to check they are set up right.</p>
        <div class="imgrow" style="margin-top:10px;flex-wrap:wrap"><input type="text" data-ta placeholder="Artist" style="flex:1;min-width:140px"><input type="text" data-tt placeholder="Song title" style="flex:1;min-width:140px"><input type="text" data-tl placeholder="Album (optional)" style="flex:1;min-width:140px"><input data-td type="number" placeholder="Seconds" style="width:110px"><button class="btn primary" data-test>Try it</button></div>
        <div data-out></div></div>
      <div class="card"><h2>What HallFlix has found</h2><p>${c.found || 0} songs with lyrics from online services (${c.synced || 0} time-synced), ${c.chosen || 0} chosen by hand, ${c.missing || 0} with none found yet.</p>
        <div class="tools" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-again>Look again for songs with none</button><button class="btn danger" data-clear>Forget everything found online</button></div></div>`);
  };
  const test = async (only) => {
    const out = $('[data-out]', main);
    const b = { artist: $('[data-ta]', main).value, title: $('[data-tt]', main).value, album: $('[data-tl]', main).value, duration: +$('[data-td]', main).value || 0, only };
    if (!b.artist || !b.title) { toast('Type an artist and a song title first'); $('[data-ta]', main).focus(); return; }
    out.innerHTML = '<p class="muted" style="margin-top:12px">Asking…</p>';
    try {
      const { results } = await api('POST', '/api/studio/lyrics/test', b);
      out.innerHTML = String(html`<div style="margin-top:12px">${results.map((x) => html`<div class="row"><div class="grow"><b>${x.name} ${x.found ? html`<span class="pill ok">${x.synced ? `Synced · ${x.lines} lines` : 'Plain'}</span>` : x.error ? html`<span class="pill bad">Error</span>` : html`<span class="pill">Nothing found</span>`}${x.enabled ? '' : html` <span class="pill">Off</span>`}</b>
        <span>${x.error || x.preview || ''}</span></div><span class="muted small">${x.ms} ms</span></div>`)}</div>`);
    } catch (e) { out.innerHTML = String(html`<p class="muted" style="margin-top:12px">${e.message}</p>`); }
  };
  draw();
  main.onchange = (e) => {
    if (e.target.matches('[data-auto]')) { L.autoFetch = e.target.checked; dirty = true; }
    if (e.target.matches('[data-savelrc]')) { L.saveLrc = e.target.checked; dirty = true; }
    if (e.target.matches('[data-on]')) { L.providers[+e.target.closest('[data-i]').dataset.i].enabled = e.target.checked; dirty = true; }
    $('[data-save]', main).disabled = !dirty;
  };
  main.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const row = b.closest('[data-i]'), i = row ? +row.dataset.i : -1;
    if (b.matches('[data-save]')) return save();
    if (b.matches('[data-add]')) return editor(null);
    if (b.matches('[data-edit]')) return editor(L.providers[i]);
    if (b.matches('[data-del]')) return confirmBox(`Remove ${L.providers[i].name}?`, 'Lyrics it already found stay.', 'Remove', async () => { L.providers.splice(i, 1); await save(); });
    if (b.matches('[data-up]') || b.matches('[data-down]')) { const j = i + (b.matches('[data-up]') ? -1 : 1); [L.providers[i], L.providers[j]] = [L.providers[j], L.providers[i]]; dirty = true; draw(); return; }
    if (b.matches('[data-try]')) { $('[data-ta]', main).focus(); if ($('[data-ta]', main).value && $('[data-tt]', main).value) test(L.providers[i].id); else toast('Type an artist and a song below, then press Test again'); return; }
    if (b.matches('[data-test]')) return test();
    if (b.matches('[data-again]')) { await api('DELETE', '/api/studio/lyrics/cache?missing=1').catch(fail); toast('Songs with no lyrics will be looked up again'); L = await api('GET', '/api/studio/lyrics'); draw(); return; }
    if (b.matches('[data-clear]')) return confirmBox('Forget the lyrics found online?', 'Each song is looked up again the next time it plays. Lyrics chosen by hand, and files on the NAS, stay.', 'Forget them', async () => { await api('DELETE', '/api/studio/lyrics/cache'); L = await api('GET', '/api/studio/lyrics'); draw(); });
  };
};

// ---------- ratings and subtitles ----------
// Both are lists of services tried from the top: built-in ones that need a free key, your own JSON services, and
// services that plugins add. servicePage() draws the list; each page adds its own settings and test.
const KINDS = { builtin: 'Built in', custom: 'Your own', plugin: 'Plugin' };
function servicePage(main, o) {
  let D, dirty = false;
  const load = async () => { D = await api('GET', o.url); };
  const save = async () => {
    try { D = { ...D, ...(await api('PUT', o.url, o.body(D))) }; dirty = false; toast('Saved'); draw(); }
    catch (e) { fail(e); }
  };
  const keyRow = (p) => (p.kind !== 'builtin' && p.kind !== 'custom') || (!p.needsKey && p.kind === 'builtin') ? '' : html`<div class="keys">
      <input type="password" data-k="apiKey" autocomplete="off" spellcheck="false" placeholder="${p.apiKeySet ? 'Key saved: type to replace it' : p.kind === 'custom' ? 'Key for {key} in the address (optional)' : 'API key'}" value="${p.apiKey || ''}">
      ${p.login ? html`<input type="text" data-k="username" autocomplete="off" placeholder="Account name (optional)" value="${p.username || ''}"><input type="password" data-k="password" autocomplete="off" placeholder="${p.passwordSet ? 'Password saved' : 'Password (optional)'}" value="">` : ''}
      ${p.keyUrl ? html`<a class="btn sm" href="${p.keyUrl}" target="_blank" rel="noopener">Get a free key ↗</a>` : ''}
      ${p.apiKeySet ? html`<button class="btn sm" data-clearkey>Forget key</button>` : ''}</div>`;
  const editor = (p) => {
    const v = p ? clone(p) : { id: `custom:${Date.now().toString(36)}`, name: '', url: '', headers: {}, enabled: true, ...o.blank };
    const hdr = Object.entries(v.headers || {}).map(([k, x]) => `${k}: ${x}`).join('\n');
    const d = dialog(p ? `Edit ${p.name}` : o.addTitle, html`${o.editorHelp}${text(v, 'name', 'Name', o.namePh)}${text(v, 'url', 'Address', o.urlPh)}
      ${o.fields.map(([k, label, ph]) => text(v, k, label, ph))}
      <label class="f block"><span>Headers (optional)</span><textarea data-hdr rows="3" placeholder="Authorization: Bearer abc123" style="width:100%">${hdr}</textarea></label>`,
    { wide: true, onOk: async (el) => {
      if (!v.name.trim() || !/^https?:\/\//i.test(v.url.trim())) { toast('Give it a name and an address starting with https://'); return false; }
      v.headers = Object.fromEntries($('[data-hdr]', el).value.split('\n').map((l) => l.split(/:(.*)/s).map((x) => (x || '').trim())).filter(([k, x]) => k && x));
      const i = D.providers.findIndex((x) => x.id === v.id);
      if (i >= 0) D.providers[i] = { ...v, kind: 'custom' }; else D.providers.push({ ...v, kind: 'custom' });
      await save();
    } });
    bind(d.el, v, () => {});
  };
  const draw = () => {
    main.innerHTML = String(html`${head(o.title, o.intro, html`<button class="btn primary" data-save ${dirty ? '' : 'disabled'}>Save</button>`)}
      ${o.settings(D)}
      <div class="card"><h2>${o.listTitle}</h2><p class="muted small" style="margin-bottom:6px">${o.listHelp}</p>
        ${D.providers.map((p, i) => html`<div class="row svc" data-i="${i}"><label class="check" style="margin:0"><input type="checkbox" data-on ${p.enabled ? 'checked' : ''} aria-label="Use ${p.name}"></label>
          <div class="grow"><b>${p.name} <span class="pill ${p.kind === 'builtin' ? 'live' : ''}">${KINDS[p.kind] || p.kind}${p.plugin ? `: ${p.plugin}` : ''}</span>
            ${p.needsKey && !p.apiKeySet && !p.apiKey ? html` <span class="pill bad">Needs a key</span>` : ''}</b><span>${p.description || p.url || ''}</span>${keyRow(p)}</div>
          <div class="tools"><button class="btn sm" data-up ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button class="btn sm" data-down ${i < D.providers.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
            <button class="btn sm" data-try>Test</button>${p.kind === 'custom' ? html`<button class="btn sm" data-edit>Edit</button><button class="btn sm danger" data-del>Remove</button>` : ''}</div></div>`)}
        <div class="row"><button class="btn" data-add>${o.addTitle}</button><span class="muted small grow">${o.pluginHint}</span></div></div>
      <div class="card"><h2>Try it</h2><p class="muted small">${o.testHelp}</p>${o.testForm}<div data-out></div></div>
      ${o.stats(D)}`);
  };
  const test = async (only) => {
    const out = $('[data-out]', main);
    if (dirty) { toast('Save first, so the test uses what you typed'); return; }
    const b = { ...o.testBody(main), only };
    if (b === null) return;
    out.innerHTML = '<p class="muted" style="margin-top:12px">Asking…</p>';
    try {
      const r = await api('POST', `${o.url}/test`, b);
      out.innerHTML = String(html`<div style="margin-top:12px">${r.title ? html`<p class="muted small">Searching for ${r.title}</p>` : ''}${r.results.map((x) => html`<div class="row"><div class="grow"><b>${x.name} ${x.found ? html`<span class="pill ok">${o.foundText(x)}</span>` : x.error ? html`<span class="pill bad">${x.error === 'No key yet' || x.error === 'Switched off' ? x.error : 'Error'}</span>` : html`<span class="pill">Nothing found</span>`}${x.enabled ? '' : html` <span class="pill">Off</span>`}</b>
        <span>${x.error && !/^(No key yet|Switched off)$/.test(x.error) ? x.error : o.detail(x)}</span></div><span class="muted small">${x.ms != null ? `${x.ms} ms` : ''}</span></div>`)}</div>`);
    } catch (e) { out.innerHTML = String(html`<p class="muted" style="margin-top:12px">${e.message}</p>`); }
  };
  const mark = () => { dirty = true; const b = $('[data-save]', main); if (b) b.disabled = false; };
  main.oninput = (e) => {
    const k = e.target.dataset.k;
    if (k) { D.providers[+e.target.closest('[data-i]').dataset.i][k] = e.target.value; mark(); }
  };
  main.onchange = (e) => {
    if (e.target.matches('[data-on]')) { D.providers[+e.target.closest('[data-i]').dataset.i].enabled = e.target.checked; mark(); return; }
    if (o.onChange(D, e)) mark();
  };
  main.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const row = b.closest('[data-i]'), i = row ? +row.dataset.i : -1;
    if (b.matches('[data-save]')) return save();
    if (b.matches('[data-add]')) return editor(null);
    if (b.matches('[data-edit]')) return editor(D.providers[i]);
    if (b.matches('[data-clearkey]')) { Object.assign(D.providers[i], { apiKey: '', apiKeyClear: true, apiKeySet: false }); mark(); draw(); return; }
    if (b.matches('[data-del]')) return confirmBox(`Remove ${D.providers[i].name}?`, o.removeNote, 'Remove', async () => { D.providers.splice(i, 1); await save(); });
    if (b.matches('[data-up]') || b.matches('[data-down]')) { const j = i + (b.matches('[data-up]') ? -1 : 1); [D.providers[i], D.providers[j]] = [D.providers[j], D.providers[i]]; mark(); draw(); return; }
    if (b.matches('[data-try]')) return test(D.providers[i].id);
    if (b.matches('[data-test]')) return test();
    if (await o.onClick?.(b, D, { reload: async () => { await load(); draw(); } })) return;
  };
  return load().then(draw);
}

pages.ratings = async (main) => {
  const SRC = (D) => Object.entries(D.sources || {});
  let poll = null;
  await servicePage(main, {
    url: '/api/studio/ratings', title: 'Ratings',
    intro: 'Scores from IMDb, Rotten Tomatoes, Metacritic, Letterboxd and more, on each title’s page and as a badge on its card. TMDb’s score is always there; the others need a free key from one of the services below.',
    body: (D) => ({ providers: D.providers, show: D.show, badge: D.badge, autoFetch: D.autoFetch }),
    settings: (D) => html`<div class="card"><h2>What to show</h2>
      <label class="check"><input type="checkbox" data-auto ${D.autoFetch ? 'checked' : ''}> Look ratings up when someone opens a title (kept for two weeks)</label>
      <label class="f"><span>Badge on cards</span><select data-badge>${[['auto', 'The first rating in the list below'], ['none', 'No badge'], ...SRC(D).map(([k, x]) => [k, x.label])].map(([v, n]) => html`<option value="${v}" ${D.badge === v ? 'selected' : ''}>${n}</option>`)}</select></label>
      <p class="muted small" style="margin:10px 0 4px">On the title page, in this order (untick to hide):</p>
      <div class="srcs">${[...D.show, ...SRC(D).map(([k]) => k).filter((k) => !D.show.includes(k))].map((k) => html`<span class="src ${D.show.includes(k) ? 'on' : ''}" data-src="${k}">
        <label><input type="checkbox" data-show ${D.show.includes(k) ? 'checked' : ''}> ${D.sources[k]?.label || k}</label>
        <button class="btn sm" data-srcup aria-label="Earlier">←</button><button class="btn sm" data-srcdown aria-label="Later">→</button></span>`)}</div></div>`,
    listTitle: 'Rating services', listHelp: 'Asked from the top. For each kind of rating, the first service that has it wins.',
    addTitle: 'Add a ratings service', namePh: 'My ratings service', urlPh: 'https://ratings.example.com/title/{imdb}?key={key}',
    editorHelp: html`<p class="muted small" style="margin-bottom:10px">Any web service that answers with JSON works. In the address, use <code>{imdb}</code> (tt1234567), <code>{tmdb}</code>, <code>{type}</code> (movie or tv), <code>{title}</code>, <code>{year}</code> and <code>{key}</code>.
      If the answer has a list of ratings, say where the list is and which fields hold the name and the score; names like IMDb, Rotten Tomatoes, Metacritic and Letterboxd are recognised. For a single score, leave the list empty and say where the score is.</p>`,
    blank: { list: 'ratings', source: 'source', value: 'value', votes: '', link: '', label: '', max: '' },
    fields: [['list', 'List of ratings is in', 'ratings (empty for a single score)'], ['source', 'Name field', 'source'], ['value', 'Score field', 'value'], ['votes', 'Votes field (optional)', 'votes'], ['link', 'Link field (optional)', 'url'], ['label', 'Name, for a single score', 'Douban'], ['max', 'Best possible score, for a single score', '10']],
    pluginHint: 'Plugins can add services too: see “Ratings” in the plugin guide.', removeNote: 'Ratings it already found stay until they are looked up again.',
    testHelp: 'Asks every service about one title, to check keys and new services.',
    testForm: html`<div class="imgrow" style="margin-top:10px;flex-wrap:wrap"><input type="text" data-tt placeholder="Title, like Arrival" style="flex:2;min-width:160px"><input data-ty type="number" placeholder="Year" style="width:100px">
      <select data-tk><option value="movie">Movie</option><option value="show">Show</option></select><button class="btn primary" data-test>Try it</button></div>`,
    testBody: (m) => ({ title: $('[data-tt]', m).value.trim() || 'Arrival', year: +$('[data-ty]', m).value || ($('[data-tt]', m).value.trim() ? null : 2016), kind: $('[data-tk]', m).value }),
    foundText: (x) => `${x.ratings.length} rating${x.ratings.length === 1 ? '' : 's'}`, detail: (x) => (x.ratings || []).join(' · '),
    stats: (D) => { const c = D.counts || {}, j = D.job || {}; return html`<div class="card"><h2>Your library</h2>
      <p>${c.found || 0} of ${c.titles || 0} movies and shows have ratings${c.missing ? `, ${c.missing} with none found` : ''}.</p>
      ${j.running ? html`<p class="muted" data-job>Looking up ${j.done} of ${j.total}…</p>` : j.finished ? html`<p class="muted small">Last run: ${j.found} found, ${j.errors} errors, ${j.done} looked up.</p>` : ''}
      <div class="tools" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">${j.running ? html`<button class="btn" data-stop>Stop</button>` : html`<button class="btn" data-fill>Look up titles without ratings</button><button class="btn" data-fillall>Refresh every title</button>`}
        <button class="btn danger" data-clear>Forget all ratings</button></div>
      <p class="muted small">Free keys allow about 1,000 lookups a day, so a big library fills in over a few days. Titles are also looked up as people open them.</p></div>`; },
    onChange: (D, e) => {
      if (e.target.matches('[data-auto]')) { D.autoFetch = e.target.checked; return true; }
      if (e.target.matches('[data-badge]')) { D.badge = e.target.value; return true; }
      if (e.target.matches('[data-show]')) {
        const k = e.target.closest('[data-src]').dataset.src;
        D.show = e.target.checked ? [...D.show.filter((x) => x !== k), k] : D.show.filter((x) => x !== k);
        e.target.closest('.src').classList.toggle('on', e.target.checked);
        return true;
      }
      return false;
    },
    onClick: async (b, D, { reload }) => {
      const src = b.closest('[data-src]')?.dataset.src;
      if (src && (b.matches('[data-srcup]') || b.matches('[data-srcdown]'))) {
        if (!D.show.includes(src)) return true;
        const i = D.show.indexOf(src), j = i + (b.matches('[data-srcup]') ? -1 : 1);
        if (j < 0 || j >= D.show.length) return true;
        [D.show[i], D.show[j]] = [D.show[j], D.show[i]];
        const box = b.closest('.srcs'), el = b.closest('.src');
        if (j < i) box.insertBefore(el, el.previousElementSibling); else box.insertBefore(el.nextElementSibling, el);
        $('[data-save]', main).disabled = false;
        return true;
      }
      const run = async (body) => {
        await api('POST', '/api/studio/ratings/refresh', body).catch(fail);
        await reload();
        clearInterval(poll);
        poll = timer = setInterval(async () => { if (!main.isConnected) return clearInterval(poll); const d = await api('GET', '/api/studio/ratings').catch(() => null); if (!d) return; const el = $('[data-job]', main); if (d.job.running && el) el.textContent = `Looking up ${d.job.done} of ${d.job.total}…`; else { clearInterval(poll); reload(); } }, 2500);
      };
      if (b.matches('[data-fill]')) { await run({}); return true; }
      if (b.matches('[data-fillall]')) { await run({ all: true }); return true; }
      if (b.matches('[data-stop]')) { await api('POST', '/api/studio/ratings/refresh', { stop: true }).catch(fail); setTimeout(reload, 600); return true; }
      if (b.matches('[data-clear]')) { confirmBox('Forget all ratings?', 'They are looked up again as people open titles, or when you fill them in here.', 'Forget them', async () => { await api('DELETE', '/api/studio/ratings/cache'); await reload(); }); return true; }
      return false;
    },
  });
};

pages.subtitles = async (main) => {
  await servicePage(main, {
    url: '/api/studio/subtitles', title: 'Subtitles',
    intro: 'Subtitles inside the video file and next to it (Movie.en.srt) always show up. For anything missing, viewers can pick “Find subtitles online” in the player, and HallFlix can fetch them by itself in your first language.',
    body: (D) => ({ providers: D.providers, languages: D.languages, autoFetch: D.autoFetch, saveBeside: D.saveBeside, hi: D.hi }),
    settings: (D) => html`<div class="card"><h2>Languages and fetching</h2>
      <p class="muted small" style="margin-bottom:6px">Your languages, first choice first (up to six). Searches look for these.</p>
      <div class="srcs">${D.languages.map((l, i) => html`<span class="src on" data-lang="${l}">${(D.langs.find((x) => x[0] === l) || [l, l])[1]}<button class="btn sm" data-langup ${i ? '' : 'disabled'} aria-label="Earlier">←</button><button class="btn sm danger" data-langdel aria-label="Remove">✕</button></span>`)}
        ${D.languages.length < 6 ? html`<select data-langadd><option value="">Add a language…</option>${D.langs.filter(([k]) => !D.languages.includes(k)).map(([k, n]) => html`<option value="${k}">${n}</option>`)}</select>` : ''}</div>
      <label class="check"><input type="checkbox" data-auto ${D.autoFetch ? 'checked' : ''}> When a video has nothing in ${(D.langs.find((x) => x[0] === D.languages[0]) || ['', 'your first language'])[1]}, fetch the best match as it starts (viewers who had subtitles on get them right away)</label>
      <label class="check"><input type="checkbox" data-beside ${D.saveBeside ? 'checked' : ''}> Save subtitles found online next to the video as .srt files</label>
      <p class="muted small">Saving next to the video needs write access to your media folder (drop <code>:ro</code> from the media line in the compose file); otherwise they’re kept in HallFlix’s data folder. Files already there are never overwritten.</p>
      <label class="f"><span>Subtitles for deaf and hard of hearing (SDH)</span><select data-hi>${[['either', 'No preference'], ['prefer', 'Prefer them'], ['avoid', 'Avoid them']].map(([v, n]) => html`<option value="${v}" ${D.hi === v ? 'selected' : ''}>${n}</option>`)}</select></label></div>`,
    listTitle: 'Subtitle services', listHelp: 'Searched together; results are ranked by your languages, how well they fit the exact video file, and how popular they are.',
    addTitle: 'Add a subtitle service', namePh: 'My subtitle service', urlPh: 'https://subs.example.com/search?tmdb={tmdb}&season={season}&episode={episode}&lang={lang}',
    editorHelp: html`<p class="muted small" style="margin-bottom:10px">Any web service that answers a search with a JSON list of subtitles works. In the address, use <code>{tmdb}</code>, <code>{imdb}</code>, <code>{type}</code> (movie or tv), <code>{title}</code>, <code>{year}</code>,
      <code>{season}</code>, <code>{episode}</code>, <code>{lang}</code> (like en,es), <code>{query}</code>, <code>{file}</code> and <code>{key}</code>. Each result needs a download address (an .srt, .ass or .vtt file, or a .zip of them).</p>`,
    blank: { list: 'results', language: 'language', release: 'release', download: 'url', hi: 'hi', downloads: 'downloads' },
    fields: [['list', 'Results are in', 'results (empty if the answer is a list)'], ['download', 'Download address field', 'url'], ['language', 'Language field', 'language'], ['release', 'Release name field', 'release'], ['hi', 'SDH field (optional)', 'hi'], ['downloads', 'Download count field (optional)', 'downloads']],
    pluginHint: 'Plugins can add services too: see “Subtitles” in the plugin guide.', removeNote: 'Subtitles already downloaded stay.',
    testHelp: 'Searches every service for the most recently added movie or episode, to check keys and new services. Nothing is downloaded.',
    testForm: html`<div class="imgrow" style="margin-top:10px"><button class="btn primary" data-test>Try it</button></div>`,
    testBody: () => ({}),
    foundText: (x) => `${x.found} found`, detail: (x) => (x.sample || []).join(' · '),
    stats: (D) => html`<div class="card"><h2>Downloaded so far</h2><p>${D.counts?.downloaded || 0} subtitle files for ${D.counts?.titles || 0} videos, kept in HallFlix’s data folder.</p></div>`,
    onChange: (D, e) => {
      if (e.target.matches('[data-auto]')) { D.autoFetch = e.target.checked; return true; }
      if (e.target.matches('[data-beside]')) { D.saveBeside = e.target.checked; return true; }
      if (e.target.matches('[data-hi]')) { D.hi = e.target.value; return true; }
      if (e.target.matches('[data-langadd]') && e.target.value) { D.languages.push(e.target.value); redraw(D); return true; }
      return false;
    },
    onClick: async (b, D) => {
      const l = b.closest('[data-lang]')?.dataset.lang;
      if (!l) return false;
      const i = D.languages.indexOf(l);
      if (b.matches('[data-langdel]')) { if (D.languages.length > 1) D.languages.splice(i, 1); else toast('Keep at least one language'); }
      if (b.matches('[data-langup]') && i > 0) [D.languages[i - 1], D.languages[i]] = [D.languages[i], D.languages[i - 1]];
      redraw(D);
      $('[data-save]', main).disabled = false;
      return true;
    },
  });
  // The language chips redraw on their own, so the rest of the page (and anything typed in it) stays as it is.
  function redraw(D) {
    const card = $('.srcs', main).closest('.card');
    const tmp = document.createElement('div');
    tmp.innerHTML = String(html`<div class="srcs">${D.languages.map((l, i) => html`<span class="src on" data-lang="${l}">${(D.langs.find((x) => x[0] === l) || [l, l])[1]}<button class="btn sm" data-langup ${i ? '' : 'disabled'} aria-label="Earlier">←</button><button class="btn sm danger" data-langdel aria-label="Remove">✕</button></span>`)}
      ${D.languages.length < 6 ? html`<select data-langadd><option value="">Add a language…</option>${D.langs.filter(([k]) => !D.languages.includes(k)).map(([k, n]) => html`<option value="${k}">${n}</option>`)}</select>` : ''}</div>`);
    $('.srcs', card).replaceWith(tmp.firstElementChild);
  }
};

// ---------- plugins ----------
pages.plugins = async (main) => {
  const draw = async () => {
    const list = await api('GET', '/api/studio/plugins');
    main.innerHTML = String(html`${head('Plugins', 'Plugins add themes, styles and features without touching HallFlix itself. Install one from a .zip file.', html`<button class="btn primary" data-install>Install from .zip</button>`)}
      <div class="card">${list.length ? list.map((p) => html`<div class="row" data-id="${p.id}"><div class="grow"><b>${p.name} ${p.version ? html`<span class="pill">v${p.version}</span>` : ''} ${p.broken ? html`<span class="pill bad">Broken</span>` : ''}</b>
        <span>${p.broken || p.description || ''}${p.themes?.length ? ` · adds ${p.themes.length} theme${p.themes.length > 1 ? 's' : ''}` : ''}</span>
        ${p.problems?.length ? html`<details class="problems"><summary>${p.problems.length} theme value${p.problems.length > 1 ? 's' : ''} fixed or left out</summary><ul>${p.problems.map((x) => html`<li>${x}</li>`)}</ul></details>` : ''}</div>
        <div class="tools">${p.broken ? '' : html`<label class="check"><input type="checkbox" data-toggle ${p.enabled ? 'checked' : ''}> On</label>`}<button class="btn sm danger" data-del>Remove</button></div></div>`)
    : html`<p class="muted">No plugins installed. See <code>docs/PLUGINS.md</code> in the HallFlix repo for how to make one.</p>`}</div>
      <p class="muted small">Only install plugins you trust: a plugin's code runs inside HallFlix for everyone who signs in.</p>`);
    $('[data-install]', main).onclick = () => {
      const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.zip' });
      inp.onchange = async () => {
        if (!inp.files[0]) return;
        try {
          const res = await fetch('/api/studio/plugins', { method: 'POST', body: inp.files[0], credentials: 'same-origin' });
          const d = await res.json(); if (!res.ok) throw new Error(d.error || 'Install failed');
          toast(`Installed ${d.id}`); draw();
        } catch (e) { fail(e); }
      };
      inp.click();
    };
    main.onchange = async (e) => { if (!e.target.matches('[data-toggle]')) return; try { await api('PUT', `/api/studio/plugins/${e.target.closest('[data-id]').dataset.id}`, { enabled: e.target.checked }); toast(e.target.checked ? 'Plugin on' : 'Plugin off'); } catch (err) { fail(err); } };
    main.onclick = (e) => { const b = e.target.closest('[data-del]'); if (!b) return; const id = b.closest('[data-id]').dataset.id; confirmBox(`Remove ${id}?`, 'The plugin and its themes are removed.', 'Remove', async () => { await api('DELETE', `/api/studio/plugins/${id}`); draw(); }); };
  };
  await draw();
};

// ---------- get the apps ----------
pages.apps = async (main) => {
  const [s, H, v] = await Promise.all([api('GET', '/api/studio/settings'), api('GET', '/api/studio/home'), api('GET', '/api/app/latest').catch(() => null)]);
  const link = `${location.host}/get/android`;
  main.innerHTML = String(html`${head('Get the apps', 'Put HallFlix on a Fire TV, a phone or a Roku.')}
    <div class="card"><h2>Download ${v?.versionName ? html`<span class="pill">Newest: ${v.versionName}</span>` : ''}</h2>
      <div class="row"><div class="grow"><b>Fire TV and Android TV</b><span>Install the Downloader app from the Appstore, open it, and type <code>${link}</code></span></div><button class="btn sm" data-copylink>Copy address</button></div>
      <div class="row"><div class="grow"><b>Android phone or tablet</b><span>Open <code>${link}</code> in the phone’s browser, or download the file here.</span></div><a class="btn sm primary" href="/get/android">Download APK</a></div>
      <div class="row"><div class="grow"><b>iPhone or iPad</b><span>Open ${location.host} in Safari, tap Share, then Add to Home Screen. The iPhone button on the website shows the steps.</span></div></div>
      <div class="row"><div class="grow"><b>Roku</b><span>Download the channel on a computer, then upload it on your Roku's Developer Settings page. The install guide has the steps.</span></div><a class="btn sm" href="/get/roku">Download channel</a></div></div>
    <div class="card"><h2>On the website</h2>${[['title', 'appsTitle', 'Download box on the title screen'], ['signin', 'appsSignin', 'Download buttons on the sign-in screen'], ['home', 'apps', 'Download card on Home']].map(([w, k, t]) => html`<label class="check"><input type="checkbox" data-homeapps="${w}" ${H[k] ? 'checked' : ''}> ${t}</label>`)}
      <p class="muted small">Fire TV, Android, iPhone and Roku buttons. None of them show inside the apps. The card on Home also stays off TVs, and anyone can close it (it stays in their profile menu).</p></div>
    <div class="card" data-appset><h2>How the apps connect</h2>
      ${choose(s, 'mobileQuality', 'Quality on mobile data (phones and tablets; Wi-Fi is not limited)', [['0', 'No limit'], ['1080', '1080p'], ['720', '720p (saves data)'], ['480', '480p (saves more data)'], ['360', '360p (least data)']])}
      <p class="muted small">Films that are bigger are converted down while a phone is on mobile data. Anyone can still pick a higher quality from the player's quality button.</p>
      ${text(s, 'directUrl', 'Home address (Tailscale)', 'http://100.117.23.98:8780')}
      <p class="muted small">When a phone or Fire TV can reach this address, the app uses it instead of ${location.host}: video comes straight from the server, which is much faster. When it can't (Tailscale off, or away without it), the app quietly uses ${location.host}. Leave it empty to turn this off.</p>
    </div>`);
  $('[data-copylink]', main).onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Copied'); } catch { toast(link, 5000); } };
  for (const box of $$('[data-homeapps]', main)) box.onchange = async () => { try { await api('PUT', '/api/studio/home/apps', { where: box.dataset.homeapps, on: box.checked }); toast(box.checked ? 'Showing on the website' : 'Hidden from the website'); } catch (err) { box.checked = !box.checked; fail(err); } };
  // Waits for a pause in typing, so a half-typed home address isn't saved.
  let wait;
  bind($('[data-appset]', main), s, () => { clearTimeout(wait); wait = setTimeout(async () => { try { const r = await api('PUT', '/api/studio/settings', { mobileQuality: s.mobileQuality, directUrl: s.directUrl ?? '' }); toast(r.ok === false ? r.error : 'Saved', r.ok === false ? 4000 : 1200); } catch (e) { fail(e); } }, 800); });
};

// ---------- settings ----------
pages.settings = async (main) => {
  const s = await api('GET', '/api/studio/settings');
  main.innerHTML = String(html`${head('Settings', 'The few things that are set once.')}
    <div class="card"><h2>TMDb key</h2><p class="muted">HallFlix uses TMDb for posters, backdrops, cast and descriptions. The key is stored only in your HallFlix database.</p>
      <div class="f" style="margin-top:12px"><span>Key or read token</span><span class="imgrow"><input type="password" data-key value="${s.tmdbKey}" autocomplete="off" placeholder="Paste your TMDb API key"><button class="btn primary" data-savekey>Save and test</button></span></div>
      <p class="small" data-keymsg>${s.hasTmdb ? raw('<span class="pill ok">Connected</span>') : raw('<span class="pill bad">No key yet</span>')}</p></div>
    <div class="card"><h2>Sign-in screen</h2>${check(s, 'showProfilesOnLogin', 'Show the “Who’s watching?” profile picker (off asks for a name instead)')}</div>`);
  $('[data-key]', main).onfocus = (e) => { if (e.target.value.includes('…')) e.target.value = ''; };
  $('[data-savekey]', main).onclick = async () => {
    const msg = $('[data-keymsg]', main);
    try {
      const r = await api('PUT', '/api/studio/settings', { tmdbKey: $('[data-key]', main).value });
      msg.innerHTML = r.ok ? '<span class="pill ok">Connected</span> Scanning your libraries for details now.' : `<span class="pill bad">Not accepted</span> ${String(r.error || '').replace(/[<>&]/g, '')}`;
    } catch (e) { fail(e); }
  };
  let wait;
  bind(main, s, () => { clearTimeout(wait); wait = setTimeout(save, 800); });
  const save = async () => { try { const r = await api('PUT', '/api/studio/settings', { showProfilesOnLogin: s.showProfilesOnLogin }); toast(r.ok === false ? r.error : 'Saved', r.ok === false ? 4000 : 1200); } catch (e) { fail(e); } };
};

// ---------- start ----------
(async () => {
  let b;
  try { b = await api('GET', '/api/boot'); } catch { root.innerHTML = '<div class="wait">HallFlix is not answering. Try again in a moment.</div>'; return; }
  if (b.setup || !b.profile) { location.href = '/'; return; }
  if (!b.profile.admin) { root.innerHTML = '<div class="wait"><div style="text-align:center"><h1>The Studio is for admins</h1><p class="muted" style="margin:10px 0 18px">Ask an admin to give your profile access.</p><a class="btn primary" href="/">Back to HallFlix</a></div></div>'; return; }
  shell(b.profile);
  org = organize({ root, pages, route, navigate, current: () => cur, getTimer: () => timer, setTimer: (t) => { timer = t; }, routes: () => opened });
  org.wireSearch($('.side .search', root));
  window.hfStudio = { search: org.search }; // for the browser tests
  addEventListener('hashchange', async () => { const ok = await route(); pendingNav?.(ok); pendingNav = null; });
  careForVideos(document.body, fail);
  await route();
})();
