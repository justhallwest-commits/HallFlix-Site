// HallFlix Modes on the TV app's own screens (Home, libraries, title pages, search, player).
//
// The website draws a mode with its own styles and scripts. The Fire TV / Android TV app draws movies and shows itself,
// for speed, so it can't use those. Instead the server describes the mode in plain terms ("notched cards, this frame,
// slanted buttons, these words") and the app draws whatever it is told (TvStyle.kt). The app knows no mode by name:
// a new mode adds a function to MODES below, and every TV that already has the app can show it.
//
// What a description can hold (everything is optional; anything left out keeps the app's standard look):
//   id, name
//   heading   { italic, caps, shadow, marks, color, gradient }      page titles and row titles; marks: three slashes' colour
//   card      { corner: round|square|notch, cut, frame: [colours], rest (0–1), ring (dp), badge, badgeColor, badgeText,
//               stamp, stampColor, stampText, plate: [colours], plateLine, plateText, names: focus|always, bar: [colours] }
//   button    { shape: round|square|slant, italic, caps, fill: [colours], line, text, main: [colours], mainLine, mainText,
//               focus: [colours], focusText }
//   menu      { bar: [colours], line, shape, italic, caps, focus: [colours], focusLine, focusText }
//   words     { libraries, myList, upNext, episodes, spotlight, play, resume, stage, rows: { rowId: title }, starts: [[from, to]] }
//   page      title pages: { caption, stats: [{ of: score|run|length, name, colors }], tiers: { S: [back, text]… }, art: poster|none,
//               fighter, angle, rim, frame, colors: { bg, text, muted }, title: { … as heading }, button: { … as button },
//               scene: { pick: auto|id, list: [{ url, small, from, to }], split, opacity, shade }, plates, legend: [[key, does, colour]] }
//   player    { bar, knob, track }
// Colours are #rrggbb or #aarrggbb; a list of colours is drawn as a gradient. Keep it cheap: no blur, no moving parts.

const on = (a, part) => a[part] !== false;
const num = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);

const PINK = '#ff2bd6', PINK_D = '#a3165f', CYAN = '#22d3ee', GOLD = '#ffc857', INK = '#120921';

// The same painted scenes and hours as the website's City Art (web/js/fight.js SCENES).
export const SCENES = [['la-morning', 6, 11], ['la-midday', 11, 16], ['la-golden', 16, 17], ['la-ridge', 17, 19], ['la-twilight', 19, 20], ['memphis', 20, 6]]
  .map(([id, from, to]) => ({ id, url: `/arcade/scenes/${id}-1672.webp`, small: `/arcade/scenes/${id}-960.webp`, from, to }));

// Title page styles: what each changes about the page.
const EDITIONS = {
  coastal: {
    colors: { bg: '#fff2dd', text: '#081f35', muted: '#4b5d70' }, rim: '#fff8ea', frame: '#0b2032',
    title: { color: '#081f35', shadow: '#ec3826' }, stats: ['#c42a19', '#00909c', '#ec3826'], plates: ['#ffffff', '#ffe9cf'],
    button: { fill: ['#0b2032', '#0b2032'], line: '#00b9c6', text: '#fff2dd', main: ['#d8331f', '#b62516'], mainLine: '#7c1409', mainText: '#ffffff', focus: ['#00b9c6'], focusText: '#081f35' },
  },
  sunset: {
    colors: { bg: '#150f29', text: '#fff1da', muted: '#b9add0' }, rim: '#ffaf75', frame: '#432849',
    title: { color: '#fff1da', shadow: '#e0218f' }, stats: ['#ffaf75', '#22ebf3', '#fa347f'], plates: ['#2d2048', '#1b1230'],
    button: { fill: ['#2d2048', '#1b1230'], line: '#fa347f', text: '#fff1da', main: ['#ffd6b0', '#ffaf75', '#f3864c'], mainLine: '#8a3f22', mainText: '#130e26', focus: ['#fff4d5'], focusText: '#130e26' },
  },
  city: {
    colors: { bg: '#0c1023', text: '#fff2d8', muted: '#b8b3c9' }, rim: '#ffbe49', frame: '#1a1530',
    title: { color: '#ffbe49', gradient: ['#fff6c4', '#ffd76a', '#ffbe49', '#ff9a2e'], shadow: '#b3122f' }, stats: ['#ffbe49', '#22f9eb', '#ff2569'], plates: ['#252a4a', '#111529'],
    button: { fill: ['#2a2f50', '#12162b'], line: '#5b6188', text: '#fff2d8', main: ['#ff6a45', '#f0302c', '#b5121f'], mainLine: '#4d0610', mainText: '#ffffff', focus: ['#22f9eb'], focusText: '#0c1023' },
  },
};

const TIERS = { S: ['#ffc044', INK], A: [PINK, '#ffffff'], B: [CYAN, INK], C: ['#3ee27a', INK], D: ['#6d6390', '#ffffff'], F: ['#4a1020', '#ff8a8a'] };

function arcade(t, { profileId } = {}) {
  const a = t.modes.arcade, ink = t.ink || {}, part = (p) => ink.menus === true && ink.parts?.[p] !== false;
  const heading = { italic: true, caps: true, shadow: INK, marks: PINK };
  const s = { id: 'arcade', name: 'Arcade', heading, words: {} };
  const buttons = { shape: 'slant', italic: true, caps: true, fill: ['#24182f'], line: '#786588', text: '#ffffff', main: ['#861054', '#c21a72'], mainLine: GOLD, mainText: '#ffffff', focus: ['#4ceafc'], focusText: '#130d21' };
  s.button = buttons;
  if (on(a, 'posters') || part('cards')) {
    s.card = { corner: 'notch', cut: 12, frame: [GOLD, PINK, CYAN], rest: 0.4, ring: 3, badge: 'P1', badgeColor: GOLD, badgeText: INK, stamp: 'K.O.', stampColor: PINK, stampText: '#ffffff',
      plate: [PINK_D, '#e0218f'], plateLine: GOLD, plateText: '#ffffff', names: 'focus', bar: [PINK, GOLD] };
  }
  if (part('nav')) s.menu = { bar: ['#0e0a1b', '#23132d', '#0a1622'], line: PINK, shape: 'slant', italic: true, caps: false, focus: ['#7a155b'], focusLine: PINK, focusText: '#ffffff' };
  if (part('stages')) s.words.libraries = 'Stage select';
  if (on(a, 'stageIntro')) s.words.stage = 'Stage';
  if (on(a, 'mainEvent')) s.words.spotlight = 'Main event';
  if (on(a, 'rowNames')) {
    // The same names as the website's rows (web/js/fightplus.js rowTitle).
    s.words.rows = { continue: 'Unfinished fights', reading: 'Unfinished stories', mylist: 'Roster', top: 'Hall of Fame', top10: 'Top fighters this month', gems: 'Hidden challengers', finished: 'Recent K.O.s', played: 'Sound test replays', training: 'Training mode' };
    s.words.starts = [['New in ', 'New challengers in '], ['Because you watched ', 'Rematch: because you beat ']];
    s.words.myList = 'Roster';
  }
  if (on(a, 'profile')) {
    const ed = EDITIONS[a.titleStyle], st = ed?.stats || [GOLD, CYAN, '#3ee27a'];
    const page = { caption: 'Fighter profile', stats: [{ of: 'score', name: 'Rating', colors: ed ? [st[0]] : [GOLD, PINK] }, { of: 'run', name: 'Your run', colors: ed ? [st[1]] : [CYAN, '#7c5cff'] }, { of: 'length', name: 'Length', colors: ed ? [st[2]] : ['#3ee27a', CYAN] }], art: 'none' };
    if (on(a, 'tiers')) page.tiers = TIERS;
    if (ed) {
      delete page.caption;
      Object.assign(page, { colors: ed.colors, plates: ed.plates, rim: ed.rim, frame: ed.frame, title: { ...heading, marks: '', ...ed.title }, button: { ...buttons, ...ed.button },
        angle: a.posterAngle === 'flat' ? 0 : -14, art: a.titleArt === 'none' ? 'none' : 'poster' });
      // The profile's own fighter (Sign-in → Characters), beside the poster or instead of it. Still pictures only on a TV.
      const c = ['fighter', 'both'].includes(a.titleArt) && profileId != null ? t.login?.arena?.cast?.[profileId] : null;
      if (c?.full && !/\.(mp4|webm|m4v|mov)(\?|$)/i.test(c.full)) { page.fighter = { url: c.full, flip: !!c.flip }; if (a.titleArt === 'fighter') page.art = 'none'; }
      if (a.titleStyle === 'city' && a.scene !== 'backdrop') {
        page.scene = { pick: a.scene || 'auto', list: SCENES, split: a.sceneLayout === 'split' ? num(a.sceneSplit, 50, 30, 70) : 0, opacity: num(a.sceneOpacity, 100, 0, 100), shade: num(a.sceneShade, 100, 0, 100) };
      }
    } else { s.words.play = 'Fight'; s.words.resume = 'Continue'; }
    s.words.episodes = 'Move list';
    if (on(a, 'legend')) page.legend = [['OK', 'Select', PINK], ['◀', 'Back', CYAN]];
    s.page = page;
  }
  s.player = { bar: PINK, knob: GOLD, track: '#594b70' };
  return s;
}

/** Each HallFlix Mode's TV description, by its key in theme.modes. The first mode that is switched on is used. */
export const MODES = { arcade };

/** The TV app's style for this theme, or null for the standard look (no mode on, or modes kept off the TV). */
export function tvStyle(theme, who = {}) {
  if (!theme || theme.tvApp?.modes === false) return null;
  for (const [key, make] of Object.entries(MODES)) if (theme.modes?.[key]?.enabled === true) return make(theme, who);
  return null;
}
