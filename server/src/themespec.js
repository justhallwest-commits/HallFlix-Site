// The theme contract. DEFAULT_THEME (look.js) says which keys a theme has and what type each is; RULES below add the
// allowed choices and ranges (the same ones Studio offers). Everything that brings a theme in (plugins, theme files,
// Studio, seasons) goes through checkTheme, so the web app, Android and Roku only ever see values they can draw.
// docs/theme.schema.json is generated from here (themeFileSchema) so editors can autocomplete and check theme files.
import { DEFAULT_THEME, OPTIONS } from './look.js';

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const EFFECT_ID = /^[a-z0-9][a-z0-9-]{0,39}$/; // built-in effects, or one a plugin registers with HallFlix.registerEffect
const one = (...lists) => [...new Set(lists.flat())];

// Choices and ranges per key path. Paths not listed take their type from DEFAULT_THEME with no further limits.
const RULES = {
  interface: { enum: OPTIONS.interfaces },
  'fonts.display': { enum: OPTIONS.fonts },
  'fonts.body': { enum: OPTIONS.fonts },
  radius: { min: 0, max: 28 },
  uiScale: { min: 60, max: 150 },
  'tvApp.scale': { min: 60, max: 140 },
  glow: { min: 0, max: 1 },
  glowStyle: { enum: OPTIONS.glowStyles },
  focusRing: { enum: OPTIONS.focusRings },
  atmosphere: { enum: OPTIONS.atmospheres },
  'tiles3d.style': { enum: OPTIONS.tileStyles },
  'tiles3d.depth': { min: 0, max: 1 },
  'tiles3d.thickness': { min: 0, max: 16 },
  texture: { enum: OPTIONS.textures },
  cardShape: { enum: OPTIONS.cardShapes },
  heroHeight: { min: 40, max: 100 },
  'ink.roster': { enum: ['classic', 'line', 'fan', 'spotlight', 'split', 'diamonds', 'versus', 'honeycomb', 'comic', 'arc'] },
  'ink.style': { enum: ['off', 'rush', 'burst', 'gilded'] },
  'ink.stageLook': { enum: ['list', 'map', 'arena', 'grid', 'slices', 'ring', 'hex', 'comic', 'pixel'] },
  'modes.arcade.continueSeconds': { min: 3, max: 30 },
  'modes.arcade.attractMinutes': { min: 1, max: 60 },
  'modes.arcade.voice.volume': { min: 0, max: 1 },
  'signature.interval': { min: 5, max: 30 },
  'background.dim': { min: 0, max: 0.95 },
  'background.blur': { min: 0, max: 30 },
  'login.dim': { min: 0, max: 0.95 },
  'login.blur': { min: 0, max: 30 },
  'login.logoSize': { min: 40, max: 340 },
  'login.y': { enum: ['top', 'middle', 'bottom'] },
  'login.panelOpacity': { min: 0.1, max: 1 },
  'login.panelBlur': { min: 0, max: 40 },
  'login.dark': { min: 0, max: 1 },
  'login.focusBlur': { min: 0, max: 40 },
  'login.layout': { enum: ['floating', 'split'] },
  'login.side': { enum: ['left', 'right'] },
  'login.sideWidth': { min: 20, max: 70 },
  'login.sideColor': { color: true },
  'login.sideOpacity': { min: 0, max: 1 },
  'login.sidePicture': { enum: ['beside', 'behind'] },
  'login.sideBlur': { min: 0, max: 40 },
  'login.sideEdge': { enum: ['', 'line', 'none', 'fade'] },
  'login.fadeWidth': { min: 4, max: 45 },
  'login.music.volume': { min: 0, max: 1 },
  'login.music.fade': { min: 0, max: 10 },
  'login.music.button': { enum: ['corner', 'hidden'] },
  'login.tileSize': { min: 56, max: 220 },
  'login.tileColumns': { min: 0, max: 8 },
  'login.buttons': { enum: ['links', 'outlined', 'filled'] },
  'login.style': { enum: ['classic', 'arena'] },
  'login.arena.font': { enum: ['', 'Outfit', 'Inter', 'Bebas Neue', 'Audiowide', 'Georgia', 'System'] },
  'login.arena.frame': { color: true },
  'login.arena.edge': { color: true },
  'login.arena.gold': { color: true },
  'login.arena.plate': { color: true },
  'login.arena.figureSize': { min: 40, max: 160 },
  'login.arena.platformSize': { min: 50, max: 160 }, // the platform under the character's feet (Honeycomb license)
  'login.arena.figureOpacity': { min: 5, max: 100 }, // how solid the full-length art is (100 = fully)
  'login.arena.closeupSize': { min: 40, max: 160 }, // the close-up's size, in every layout (100 = as designed)
  'login.arena.figureSide': { enum: ['left', 'right'] },
  'login.arena.tileWidth': { min: 90, max: 240 },
  'login.arena.title': { maxLength: 60 },
  'login.arena.back': { maxLength: 24 },
  'login.arena.confirm': { maxLength: 24 },
  'login.arena.pinTitle': { maxLength: 40 },
  'login.arena.layout': { enum: ['versus', 'roster', 'carousel', 'slices', 'cpu', 'dossier', 'license', 'comic', 'magazine',
    'lineup', 'hive', 'cards', 'pixel', 'eyes', 'jumbo', 'intro', 'hud', 'cabinet', 'reveal', 'tag', 'tower', 'bracket', 'cabs', 'holo', 'bounty', 'hivecard'] },
  // Sizes for the newer layouts (100 = as designed): the carousel's fighters and ring, P1 vs CPU's poster, and the
  // comic or magazine cover and the art inside it.
  'login.arena.ringSize': { min: 50, max: 150 }, 'login.arena.ringSpread': { min: 40, max: 160 }, 'login.arena.cpuPoster': { min: 50, max: 150 },
  'login.arena.coverSize': { min: 50, max: 120 }, 'login.arena.coverArt': { min: 50, max: 200 },
  'login.arena.cardSize': { min: 50, max: 160 }, // the fighter file (Dossier, Comic cover) or license (Magazine cover)
  // The fighter file (Dossier, Comic cover) and the fighter license (License, Magazine cover): what they say and show.
  'login.arena.file.look': { enum: ['neon', 'manila', 'glass'] }, 'login.arena.file.label': { maxLength: 40 }, 'login.arena.file.stampText': { maxLength: 24 },
  'login.arena.lic.look': { enum: ['glass', 'gold', 'dark', 'white'] }, 'login.arena.lic.title': { maxLength: 24 }, 'login.arena.lic.subtitle': { maxLength: 32 },
  'login.arena.lic.photoSide': { enum: ['left', 'right'] },
  'modes.arcade.titleStyle': { enum: ['current', 'coastal', 'sunset', 'city'] },
  'modes.arcade.scene': { enum: ['auto', 'la-morning', 'la-midday', 'la-golden', 'la-ridge', 'la-twilight', 'memphis', 'backdrop'] },
  'modes.arcade.cityType': { enum: ['scene', 'block', 'script'] },
  'modes.arcade.sceneLayout': { enum: ['full', 'split'] }, 'modes.arcade.sceneOpacity': { min: 0, max: 100 }, 'modes.arcade.sceneShade': { min: 0, max: 100 },
  'modes.arcade.sceneSplit': { min: 30, max: 70 }, 'modes.arcade.titleArt': { enum: ['poster', 'both', 'fighter', 'none'] }, 'modes.arcade.posterAngle': { enum: ['slant', 'flat'] },
  'login.arena.cpuReveal': { enum: ['open', 'all'] }, // P1 vs CPU's poster before sign-in: profiles without a password, or every profile
  'login.arena.timer': { min: 0, max: 99 }, // select timer in seconds (0 = none); counts down while nobody touches anything
  'login.arena.pinPad': { enum: ['keyboard', 'arcade'] },
  'login.arena.outro': { enum: ['none', 'vs', 'victory'] },
  'login.arena.teamA': { maxLength: 24 },
  'login.arena.columns': { min: 2, max: 8 },
  'login.arena.badge': { maxLength: 6 },
  'logo.height': { min: 20, max: 120 },
  effect: { pattern: EFFECT_ID, enum: OPTIONS.effects, open: true },
  effectDensity: { enum: OPTIONS.densities },
  heroMotion: { enum: OPTIONS.heroMotions },
  'heroClips.start': { min: 0, max: 600 },
  'heroClips.end': { min: 60, max: 1800 },
  'heroClips.length': { min: 10, max: 60 },
  'tv.width': { min: 960, max: 1920 },
  'tv.focus': { enum: ['white', 'accent'] },
  'tv.rowItems': { min: 6, max: 40 },
  'tv.rows': { min: 2, max: 20 },
  sounds: { enum: OPTIONS.sounds },
  'soundFx.volume': { min: 0, max: 1 },
  screensaver: { enum: OPTIONS.screensavers },
  'ident.order': { enum: ['shuffle', 'order'] },
  'ident.when': { enum: ['first', 'last'] },
  'ident.freq': { enum: ['always', 'nth', 'hours', 'chance'] },
  'ident.every': { min: 2, max: 50 },
  'ident.hours': { min: 1, max: 72 },
  'ident.chance': { min: 5, max: 100 },
  'night.from': { pattern: /^\d\d:\d\d$/ },
  'night.to': { pattern: /^\d\d:\d\d$/ },
  'rows.items': { min: 0, max: 200 },
  'rows.sections': { min: 0, max: 100 },
  'rows.panelHeight': { min: 30, max: 90 },
  'homeTiles.width': { min: 120, max: 900 },
  'homeTiles.height': { min: 20, max: 100 },
  'homeTiles.fit': { enum: ['fill', 'whole'] },
  'homeTiles.layout': { enum: ['grid', 'row'] },
  'homeTiles.shade': { min: 0, max: 100 },
  'homeTiles.gap': { min: 0, max: 60 },
  'homeTiles.brightness': { min: 20, max: 160 },
  'homeTiles.columns': { min: 0, max: 4 },
  bannerLogo: { min: 30, max: 250 },
  'tileLogo.size': { min: 30, max: 300 },
  'tileLogo.x': { min: -45, max: 45 },
  'tileLogo.y': { min: -45, max: 45 },
  libLogoSize: { min: 0, max: 260 },
  'libPage.x': { min: -400, max: 400 },
  'libPage.y': { min: -300, max: 300 },
  'splash.size': { min: 30, max: 250 },
  'splash.motion': { enum: ['pulse', 'breathe', 'glow', 'still'] },
  'splash.background': { color: true },
  'splash.when': { enum: ['signin', 'open', 'never'] },
  'splash.audio': { enum: ['', 'own', 'music', 'silent'] },
  'ranked.style': { enum: ['outline', 'solid', 'glow', 'badge', 'hidden'] },
  'ranked.place': { enum: ['behind', 'front', 'beside'] },
  'ranked.size': { min: 40, max: 160 },
  'ranked.font': { enum: one('theme', OPTIONS.fonts) },
  'ranked.color': { enum: ['text', 'accent', 'gradient'] },
  'ranked.strength': { min: 15, max: 100 },
  'tileCovers.size': { min: 20, max: 100 },
  'tileCovers.count': { min: 0, max: 6 },
  'tileCovers.x': { min: -40, max: 40 },
  'tileCovers.y': { min: -40, max: 40 },
  'tvApp.hero.height': { min: 30, max: 80 },
  'tvApp.hero.width': { min: 40, max: 100 },
  'tvApp.hero.rotate': { min: 0, max: 60 },
  'tvApp.hero.brightness': { min: 30, max: 130 },
  'tvApp.hero.text': { enum: ['top', 'middle', 'bottom'] },
  'tvApp.hero.focusY': { min: 0, max: 100 },
  'tvApp.tiles.shade': { min: 0, max: 90 },
  'tvApp.tiles.logoFrom': { enum: ['site', 'tv'] },
  'tvApp.tiles.logo.place': { enum: ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br', 'free'] },
  'tvApp.tiles.logo.size': { min: 30, max: 300 },
  'tvApp.tiles.logo.x': { min: -45, max: 45 },
  'tvApp.tiles.logo.y': { min: -45, max: 45 },
  'tvApp.tiles.logo.fx': { min: -1, max: 100 },
  'tvApp.tiles.logo.fy': { min: -1, max: 100 },
  'tvApp.tiles.logo.count': { enum: ['yes', 'no'] },
  'tvApp.hero.source': { enum: ['title', 'image', 'none'] },
  'tvApp.hero.image': { maxLength: 2000 },
  'tvApp.hero.focusX': { min: 0, max: 100 },
  'tvApp.hero.zoom': { min: 100, max: 160 },
  'tvApp.hero.blur': { min: 0, max: 20 },
  'tvApp.hero.tint': { color: true },
  'tvApp.hero.tintStrength': { min: 0, max: 85 },
  'tvApp.hero.fadeLeft': { min: 0, max: 100 },
  'tvApp.hero.fadeBottom': { min: 0, max: 100 },
  'tvApp.rows.titleColor': { enum: ['text', 'accent', 'muted'] },
  'tvApp.cards.focusColor': { color: true },
  'tvApp.details.focusX': { min: 0, max: 100 },
  'tvApp.details.focusY': { min: 0, max: 100 },
  'tvApp.details.blur': { min: 0, max: 20 },
  'tvApp.details.fade': { min: 0, max: 100 },
  'tvApp.nav.align': { enum: ['left', 'center'] },
  'tvApp.nav.logoHeight': { min: 16, max: 60 },
  'tvApp.tiles.title': { maxLength: 40 },
  'tvApp.tiles.width': { min: 120, max: 400 },
  'tvApp.tiles.height': { min: 60, max: 240 },
  'tvApp.tiles.art': { enum: ['library', 'newest'] },
  'tvApp.tiles.brightness': { min: 30, max: 130 },
  'tvApp.rows.titleSize': { min: 12, max: 28 },
  'tvApp.rows.gap': { min: 4, max: 48 },
  'tvApp.rows.posterWidth': { min: 80, max: 200 },
  'tvApp.rows.wideWidth': { min: 140, max: 360 },
  'tvApp.rows.captions': { enum: ['auto', 'always', 'never'] },
  'tvApp.cards.radius': { min: 0, max: 24 },
  'tvApp.cards.focus': { enum: ['theme', 'white', 'accent', 'custom', 'none'] },
  'tvApp.cards.scale': { min: 100, max: 125 },
  'tvApp.cards.ring': { min: 0, max: 8 },
  'tvApp.background.use': { enum: ['color', 'image'] },
  'tvApp.background.dim': { min: 0, max: 95 },
  'tvApp.details.brightness': { min: 30, max: 130 },
  'tvApp.details.overview': { min: 0, max: 8 },
  'tvApp.details.episodes': { enum: ['stills', 'list'] },
  'tvApp.library.columns': { min: 0, max: 10 },
  css: { maxLength: 200000 },
  siteName: { maxLength: 60 },
};
// Keys whose value is free-form: a map Studio fills in, or a list of uploads.
const FREE = new Set(['modes.arcade.voice.clips', 'soundFx.events', 'login.music.tracks', 'login.arena.cast', 'login.arena.place', 'splash.profiles', 'ident.videos', 'ident.libraries']);
// The evening look and each device's look are themselves (partial) themes.
const NESTED_THEMES = new Set(['night.theme', 'devices.phone', 'devices.tv']);

/** What kind of value a path holds, from its default and its rule. */
function kindOf(path, def) {
  const rule = RULES[path] || {};
  if (FREE.has(path)) return Array.isArray(def) ? 'list' : 'map';
  if (NESTED_THEMES.has(path)) return 'theme';
  if (rule.color || path.startsWith('colors.')) return 'color';
  if (rule.enum || rule.pattern) return 'choice';
  if (typeof def === 'boolean') return 'boolean';
  if (typeof def === 'number') return 'number';
  if (Array.isArray(def)) return 'list';
  if (def && typeof def === 'object') return 'object';
  return 'string';
}

const fail = (problems, path, why) => problems.push(`${path}: ${why}`);

// Arcade mode's announcer clips (modes.arcade.voice.clips[call]): an uploaded sound and its name for each call.
export const ANNOUNCER_CALLS = ['round', 'fight', 'ko', 'perfect', 'clear', 'continue', 'gameover', 'challenger', 'select', 'random', 'joined', 'unlocked', 'youwin'];
function cleanClips(value, problems) {
  const out = {};
  for (const [k, c] of Object.entries(value)) {
    if (!ANNOUNCER_CALLS.includes(k)) { fail(problems, `modes.arcade.voice.clips.${k}`, 'not an announcer call, ignored'); continue; }
    if (!c || typeof c !== 'object' || typeof c.url !== 'string' || !PIC_URL.test(c.url.trim())) { fail(problems, `modes.arcade.voice.clips.${k}`, 'not a sound link, ignored'); continue; }
    out[k] = { url: c.url.trim(), ...(typeof c.name === 'string' && c.name.trim() ? { name: c.name.trim().slice(0, 80) } : {}) };
  }
  return out;
}

// The character select screen's art for each profile (login.arena.cast[profileId]). Only these fields are kept;
// pictures are links (uploads, the NAS or the web), numbers are clamped, and the name is cut to 40 characters.
const CAST_PICS = ['full', 'portrait', 'tile'];
const CAST_NUMS = { fullX: [-60, 60], fullY: [-60, 60], fullSize: [30, 200], fullOpacity: [5, 100], portraitX: [0, 100], portraitY: [0, 100], portraitZoom: [100, 400],
  tileX: [0, 100], tileY: [0, 100], tileZoom: [100, 400], eyesX: [0, 100], eyesY: [0, 100], eyesZoom: [100, 600] };
const PIC_URL = /^(\/(?!\/)|https?:\/\/)[^\s"'<>()\\]*$/i;
// Where the character select's pieces sit when arranged by dragging in the Studio's preview, per layout:
// login.arena.place[layout][piece] = { x, y (% of the screen, top-left corner), s (scale) }.
const PLACE_LAYOUTS = ['versus', 'roster', 'carousel', 'slices', 'cpu', 'dossier', 'license', 'comic', 'magazine',
  'lineup', 'hive', 'cards', 'pixel', 'eyes', 'jumbo', 'intro', 'hud', 'cabinet', 'reveal', 'tag', 'tower', 'bracket', 'cabs', 'holo', 'bounty', 'hivecard'];
const PLACE_PIECES = ['card', 'art', 'cover', 'poster'];
function cleanPlace(place, problems) {
  const out = {};
  if (!place || typeof place !== 'object' || Array.isArray(place)) return out;
  for (const [lay, pieces] of Object.entries(place)) {
    if (!PLACE_LAYOUTS.includes(lay) || !pieces || typeof pieces !== 'object') { fail(problems, `login.arena.place.${lay}`, 'not a layout, ignored'); continue; }
    for (const [k, b] of Object.entries(pieces)) {
      if (!PLACE_PIECES.includes(k) || !b || typeof b !== 'object') { fail(problems, `login.arena.place.${lay}.${k}`, 'not a piece, ignored'); continue; }
      const x = +b.x, y = +b.y, sc = +b.s;
      if (![x, y, sc].every(Number.isFinite)) { fail(problems, `login.arena.place.${lay}.${k}`, 'not a position, ignored'); continue; }
      (out[lay] ||= {})[k] = { x: Math.max(-40, Math.min(100, Math.round(x * 10) / 10)), y: Math.max(-40, Math.min(100, Math.round(y * 10) / 10)), s: Math.max(0.25, Math.min(3, Math.round(sc * 1000) / 1000)) };
    }
  }
  return out;
}
function cleanCast(cast, problems) {
  const out = {};
  for (const [id, c] of Object.entries(cast)) {
    if (!/^\d{1,9}$/.test(id) || !c || typeof c !== 'object' || Array.isArray(c)) { fail(problems, `login.arena.cast.${id}`, 'not a profile, ignored'); continue; }
    const o = {};
    if (typeof c.name === 'string') o.name = c.name.slice(0, 40);
    if (typeof c.team === 'string' && c.team.trim()) o.team = c.team.trim().slice(0, 24); // Teams on the character select
    for (const k of CAST_PICS) {
      if (typeof c[k] !== 'string' || !c[k]) continue;
      if (PIC_URL.test(c[k].trim())) o[k] = c[k].trim(); else fail(problems, `login.arena.cast.${id}.${k}`, 'not a picture link, ignored');
    }
    for (const [k, [lo, hi]] of Object.entries(CAST_NUMS)) {
      const n = c[k] === '' || c[k] == null ? NaN : Number(c[k]);
      if (Number.isFinite(n)) o[k] = Math.max(lo, Math.min(hi, n));
    }
    if (typeof c.flip === 'boolean') o.flip = c.flip;
    if (typeof c.accent === 'string' && HEX.test(c.accent.trim())) o.accent = c.accent.trim().toLowerCase();
    out[id] = o;
  }
  return out;
}

// Each profile's own intro video (splash.profiles[profileId]): a video link, how it sounds ('' = like the shared
// one), and the name and tagline flashed over its last three seconds (showTitle: false leaves them out).
function cleanIntros(value, problems) {
  const out = {};
  for (const [id, c] of Object.entries(value)) {
    if (!/^\d{1,9}$/.test(id) || !c || typeof c !== 'object' || Array.isArray(c)) { fail(problems, `splash.profiles.${id}`, 'not a profile, ignored'); continue; }
    const o = {};
    if (typeof c.video === 'string' && c.video.trim()) {
      if (PIC_URL.test(c.video.trim())) o.video = c.video.trim(); else fail(problems, `splash.profiles.${id}.video`, 'not a video link, ignored');
    }
    if (['own', 'music', 'silent'].includes(c.audio)) o.audio = c.audio;
    if (typeof c.title === 'string' && c.title.trim()) o.title = c.title.trim().slice(0, 40);
    if (typeof c.tagline === 'string' && c.tagline.trim()) o.tagline = c.tagline.trim().slice(0, 80);
    if (c.showTitle === false) o.showTitle = false;
    if (Object.keys(o).length) out[id] = o;
  }
  return out;
}

function checkValue(path, value, def, problems, opts) {
  const rule = RULES[path] || {};
  const kind = kindOf(path, def);
  // An empty string means "not set" in seasons and library looks: it is kept and falls back to the base value.
  if (value === '' && kind !== 'object' && kind !== 'theme') return { ok: true, value };
  switch (kind) {
    case 'color': {
      if (typeof value !== 'string' || !HEX.test(value.trim())) return fail(problems, path, `"${value}" is not a colour; use #rrggbb`), { ok: false };
      let h = value.trim().toLowerCase();
      if (h.length === 4) h = '#' + [...h.slice(1)].map((c) => c + c).join('');
      return { ok: true, value: h };
    }
    case 'choice': {
      if (typeof value === 'number' && rule.enum?.includes(value)) return { ok: true, value };
      if (typeof value !== 'string') return fail(problems, path, `expected text, got ${typeof value}`), { ok: false };
      if (rule.enum && rule.enum.includes(value)) return { ok: true, value };
      if (rule.pattern && rule.pattern.test(value) && (!rule.enum || rule.open)) return { ok: true, value };
      const allowed = rule.enum ? `one of ${rule.enum.filter(Boolean).join(', ')}${rule.open ? ', or a plugin effect id' : ''}` : `in the form ${rule.pattern}`;
      return fail(problems, path, `"${value}" is not allowed; use ${allowed}`), { ok: false };
    }
    case 'boolean':
      if (typeof value === 'boolean') return { ok: true, value };
      if (value === 'true' || value === 'false') return { ok: true, value: value === 'true' };
      return fail(problems, path, `expected true or false, got ${JSON.stringify(value)}`), { ok: false };
    case 'number': {
      const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (typeof n !== 'number' || !Number.isFinite(n)) return fail(problems, path, `expected a number, got ${JSON.stringify(value)}`), { ok: false };
      if ('min' in rule && n < rule.min) return fail(problems, path, `${n} is below ${rule.min}, set to ${rule.min}`), { ok: true, value: rule.min };
      if ('max' in rule && n > rule.max) return fail(problems, path, `${n} is above ${rule.max}, set to ${rule.max}`), { ok: true, value: rule.max };
      return { ok: true, value: n };
    }
    case 'string':
      if (typeof value !== 'string') return fail(problems, path, `expected text, got ${typeof value}`), { ok: false };
      if (rule.maxLength && value.length > rule.maxLength) return fail(problems, path, `longer than ${rule.maxLength} characters, cut short`), { ok: true, value: value.slice(0, rule.maxLength) };
      return { ok: true, value };
    case 'list':
      if (!Array.isArray(value)) return fail(problems, path, 'expected a list'), { ok: false };
      if (path === 'designs.doorKeys') {
        const keys = [...new Set(value.filter((k) => typeof k === 'string').map((k) => k.trim()).filter((k) => k === 'nextup' || k === 'new' || /^genre:.{1,60}$/.test(k)))];
        if (keys.length !== value.length) fail(problems, path, 'only nextup, new and genre:<name> doors are kept');
        return { ok: true, value: keys.slice(0, 12) };
      }
      return { ok: true, value: value.slice(0, 500) };
    case 'map':
      if (!value || typeof value !== 'object' || Array.isArray(value)) return fail(problems, path, 'expected an object'), { ok: false };
      if (path === 'login.arena.cast') return { ok: true, value: cleanCast(value, problems) };
      if (path === 'splash.profiles') return { ok: true, value: cleanIntros(value, problems) };
      if (path === 'login.arena.place') return { ok: true, value: cleanPlace(value, problems) };
      if (path === 'modes.arcade.voice.clips') return { ok: true, value: cleanClips(value, problems) };
      return { ok: true, value };
    case 'theme': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return fail(problems, path, 'expected a theme object'), { ok: false };
      // A nested look can't hold its own device looks (a phone look inside the phone look).
      const { devices, ...rest } = value;
      if (devices !== undefined) fail(problems, `${path}.devices`, 'a nested look cannot have device looks, ignored');
      return { ok: true, value: walk(rest, DEFAULT_THEME, '', problems, { ...opts, unknown: opts.unknown === 'keep' ? 'keep' : 'drop' }, path + '.') };
    }
    case 'object':
      if (!value || typeof value !== 'object' || Array.isArray(value)) return fail(problems, path, 'expected an object'), { ok: false };
      return { ok: true, value: walk(value, def, path + '.', problems, opts) };
  }
  return { ok: false };
}

function walk(obj, defaults, prefix, problems, opts, label = prefix) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix + k;
    const shown = label + k;
    if (k === '$schema' && !prefix) continue;
    if (!(k in defaults)) {
      if (opts.unknown === 'keep') { out[k] = v; continue; }
      fail(problems, shown, 'not a theme setting, ignored');
      continue;
    }
    const before = problems.length;
    const r = checkValue(path, v, defaults[k], problems, opts);
    // Re-label problems from a nested theme (night.theme.colors.bg) so they point at the right place.
    if (label !== prefix) for (let i = before; i < problems.length; i++) if (!problems[i].startsWith(label)) problems[i] = label + problems[i];
    if (r.ok) out[k] = r.value;
  }
  return out;
}

/**
 * Check a (partial) theme. Returns { theme, problems }: `theme` keeps every valid value (numbers out of range are
 * clamped, #abc colours widened to #aabbcc) and leaves out invalid ones; `problems` says what was changed and why.
 * unknown: 'drop' (theme files and plugins) leaves out keys HallFlix doesn't know; 'keep' (Studio) passes them through.
 */
export function checkTheme(theme, { unknown = 'drop' } = {}) {
  const problems = [];
  if (!theme || typeof theme !== 'object' || Array.isArray(theme)) return { theme: {}, problems: ['theme: expected an object'] };
  return { theme: walk(theme, DEFAULT_THEME, '', problems, { unknown }), problems };
}

/** Relative paths in a plugin's theme ("assets/bg.jpg", "./logo.png") point into that plugin's folder. */
export function pluginAssetUrls(theme, pluginId) {
  const fix = (v) => {
    if (typeof v === 'string') return /^(\.\/)?[\w-][\w./-]*\.(png|jpe?g|webp|gif|svg|avif|mp4|webm|m4v|mov|mp3|m4a|ogg|wav|ttf|otf|woff2?)$/i.test(v) && !v.includes('..') && !v.startsWith('/')
      ? `/plugins/${pluginId}/${v.replace(/^\.\//, '')}` : v;
    if (Array.isArray(v)) return v.map(fix);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'css' ? x : fix(x)]));
    return v;
  };
  return fix(theme);
}

// ---------- JSON Schema (docs/theme.schema.json) ----------
function schemaFor(path, def) {
  const rule = RULES[path] || {};
  const kind = kindOf(path, def);
  const d = def === undefined || (typeof def === 'object' && def !== null) ? {} : { default: def };
  switch (kind) {
    case 'color': return { type: 'string', pattern: '^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}))?$', ...d };
    case 'choice': {
      if (rule.enum && !rule.open) return { enum: one(rule.enum, typeof def === 'string' ? [def, ''] : []), ...d };
      if (rule.enum) return { anyOf: [{ enum: rule.enum }, { type: 'string', pattern: rule.pattern.source }], ...d };
      return { type: 'string', pattern: `^(${rule.pattern.source.replace(/^\^|\$$/g, '')})?$`, ...d };
    }
    case 'boolean': return { type: 'boolean', ...d };
    case 'number': return { type: 'number', ...('min' in rule ? { minimum: rule.min } : {}), ...('max' in rule ? { maximum: rule.max } : {}), ...d };
    case 'string': return { type: 'string', ...(rule.maxLength ? { maxLength: rule.maxLength } : {}), ...d };
    case 'list': return { type: 'array' };
    case 'map': return { type: 'object' };
    case 'theme': return { $ref: '#/$defs/theme' };
    case 'object': return {
      type: 'object', additionalProperties: false,
      properties: Object.fromEntries(Object.entries(def).map(([k, v]) => [k, schemaFor(path ? `${path}.${k}` : k, v)])),
    };
  }
  return {};
}

/** The schema of a theme file: { name, description, theme }. Generated; see test "theme schema is up to date". */
export function themeFileSchema() {
  const theme = schemaFor('', DEFAULT_THEME);
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://hallflix.net/theme.schema.json',
    title: 'HallFlix theme file',
    description: 'A theme for a HallFlix plugin. List only what the theme changes; everything else comes from the default look. Generated from server/src/themespec.js: do not edit by hand.',
    type: 'object',
    required: ['name', 'theme'],
    additionalProperties: false,
    properties: {
      $schema: { type: 'string' },
      name: { type: 'string', maxLength: 60 },
      description: { type: 'string', maxLength: 200 },
      theme: { $ref: '#/$defs/theme' },
    },
    $defs: { theme: { ...theme, properties: { $schema: { type: 'string' }, ...theme.properties } } },
  };
}
