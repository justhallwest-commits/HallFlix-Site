// The parts of the Studio that work the same on every page: the menu grouped by job, search across every setting,
// the Basic / Advanced switch, the "jump to a section" bar, and the guard against leaving with changes not saved.
import { $, $$, toast } from '/js/core.js';
import { sweep } from './pagecare.js';

// The menu, grouped by what you're trying to do. Each entry is [hash, name] or [hash, name, { card }] to open a page
// and scroll to one card on it. A hash can name a tab: "look/signin".
// An entry with { kids } is a family of related pages: it opens the first one, and lists them all while one is open.
export const NAV = [
  ['', [['overview', 'Dashboard'], ['pictures', 'Pictures and videos'], ['apps', 'Get the apps']]],
  ['Library', [['libraries', 'Libraries'], ['approvals', 'Approvals'], ['anilist', 'AniList'],
    ['metadata', 'Titles and artwork', { kids: [['metadata', 'Metadata'], ['artwork', 'Artwork'], ['collections', 'Collections']] }],
    ['prerolls', 'Pre-rolls and idents', { kids: [['prerolls', 'Pre-rolls'], ['look', 'Idents', { card: 'Ident before a feature' }]] }],
    ['ratings', 'Online extras', { kids: [['ratings', 'Ratings'], ['subtitles', 'Subtitles'], ['lyrics', 'Lyrics']] }]]],
  ['Design', [['look', 'Look and feel', { kids: [['look', 'Theme'], ['seasons', 'Seasons and holidays'], ['gallery', 'Theme gallery']] }],
    ['signin', 'Sign-in and title screen'], ['modes', 'HallFlix Modes'], ['home', 'Home screen'], ['tvapp', 'Fire TV app']]],
  ['People', [['profiles', 'Profiles', { kids: [['profiles', 'Profiles'], ['devices', 'Signed-in devices']] }], ['guard', 'Parental controls']]],
  ['System', [['health', 'Health and scans'], ['settings', 'Settings', { kids: [['settings', 'Settings'], ['plugins', 'Plugins']] }]]],
];
/** Every page in the menu, one by one: [hash, name, options, group]. */
const FLAT = NAV.flatMap(([group, items]) => items.flatMap(([h, name, opt]) => (opt?.kids || [[h, name, opt]]).map(([a, b, c]) => [a, b, c, group])));
export const PAGE_IDS = [...new Set(FLAT.map(([h]) => h.split('/')[0]))];
/** The menu name and group of a page. */
export function placeOf(id) {
  for (const [h, name, opt, group] of FLAT) if (h === id && !opt?.card) return { group, name };
  return { group: '', name: id };
}

// Words people may search for that the pages don't use.
const KEYWORDS = {
  anilist: 'anime metadata match fill details synopsis score genres anilist',
  approvals: 'approve approved review hold waiting pending new titles hidden publish release gate scan',
  profiles: 'users people accounts avatar picture pin password admin who is watching',
  guard: 'parental kids children block hide rating restrict access hours schedule bedtime time limit curfew',
  devices: 'sign out signed in phones tvs sessions',
  libraries: 'folders scan add library media nas',
  artwork: 'posters backdrops logos thumbs pictures images covers screensaver',
  metadata: 'genres tags studios titles years edit bulk spreadsheet csv lock undo',
  prerolls: 'bumpers intros trailers before movie clips schedules',
  subtitles: 'captions srt opensubtitles subdl languages',
  ratings: 'imdb rotten tomatoes omdb mdblist scores stars',
  lyrics: 'lrc lrclib songs words',
  plugins: 'extensions add-ons zip install',
  look: 'theme colours colors fonts background glow effects motion banner rows tiles',
  modes: 'mode modes style styles hallflix styles arcade menus stage select stages frames outlines comic panel library frames character select sign in title screen press start insert coin roster lineup carousel honeycomb dossier license magazine jumbotron cabinet eye strip characters fighting game fighter round fight ko k.o. knockout continue countdown pause vs versus combo health bar hud announcer voice achievements unlocks badges rank level player card attract challenger ladder training shake hits',
  pictures: 'upload uploads images image pictures videos photo logo background wallpaper avatar character art icon intro replace change file',
  apps: 'download app apk install fire tv firestick android phone roku downloader tailscale home address mobile data quality',
  signin: 'login sign in background picture video music logo box profiles picker',
  seasons: 'holidays christmas halloween thanksgiving easter calendar dates',
  gallery: 'themes looks catalog download',
  tvapp: 'fire tv android tv remote layout',
  health: 'disk space scan skipped files transcoder converter status',
  settings: 'tmdb key profile picker',
  home: 'home screen sections spotlight announcement order',
  collections: 'franchise marathon director boxset',
};

// Settings tucked away until "Advanced" is on: blur, shade, fine position and size nudges, and custom CSS.
const ADVANCED = [
  /(^|\.)(blur|shade|position)$/, /(^|\.)(x|y|fx|fy|focusX|focusY)$/, /[a-z](X|Y)$/, /[a-z](Blur|Opacity|Edge|Width)$/,
  /^heroClips\.(start|end|length)$/, /(^|\.)effectDensity$/, /^tiles3d\.(depth|thickness)$/, /^homeTiles\.(gap|shade)$/,
  /^ranked\.(strength|scrollbar)$/, /^tv\.(rowItems|rows)$/, /^login\.arena\.(glitchStrength|figureSize|edge)$/,
  /^login\.(blurWhere|darkWhere|dark)$/, /(^|\.)css$/,
];
// Asked-for settings that match a pattern above but belong in plain sight.
const ALWAYS_SHOWN = [/^login\.arena\.(figureOpacity|figureSize)$/, /^modes\.arcade\.scene(Opacity|Shade|Split)$/, /^login\.arena\.cast\.[^.]+\.fullOpacity$/];
export const isAdvanced = (path) => !ALWAYS_SHOWN.some((r) => r.test(path || '')) && ADVANCED.some((r) => r.test(path || ''));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').replace(/\s+/g, ' ').replace(/[:：]\s*$/, '').trim();
const fold = (s) => norm(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '');
const LABELS = '.card h2, .f > span:first-child, label.check';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What a label element says, without the numbers and buttons inside it. */
function labelText(el) {
  if (el.matches('label.check')) return norm([...el.childNodes].filter((n) => n.nodeType === 3 || (n.nodeType === 1 && !n.matches('input,button,output,select'))).map((n) => n.textContent).join(' '));
  return norm(el.textContent);
}

/**
 * Wire the shared parts to the Studio. `ctx`:
 *   root, pages, route(), current() → { id, sub, main }, getTimer(), setTimer(t), routes() → how many pages have opened.
 */
export function organize(ctx) {
  const { root } = ctx;
  const body = document.body;

  // ---------- Basic / Advanced ----------
  let adv = false;
  try { adv = localStorage.getItem('hf.studio.advanced') === '1'; } catch { /* private mode */ }
  const setAdvanced = (on) => {
    adv = !!on; body.classList.toggle('adv-on', adv);
    try { localStorage.setItem('hf.studio.advanced', adv ? '1' : '0'); } catch { /* ignore */ }
    for (const c of $$('[data-advsw]', root)) c.checked = adv;
    queue();
  };
  body.classList.toggle('adv-on', adv);

  /** Mark the advanced settings in a page, and say how many are tucked away. */
  function markAdvanced(scope) {
    let hidden = 0;
    for (const c of $$('[data-path]', scope)) {
      if (c.closest('#modal')) continue;
      const field = c.closest('.f, label.check') || c;
      if (isAdvanced(c.dataset.path)) field.classList.add('adv'); else field.classList.add('basic');
    }
    for (const card of $$('.card', scope)) {
      const fields = $$('.adv, .basic', card).filter((f) => f.closest('.card') === card);
      const advs = fields.filter((f) => f.classList.contains('adv') && !f.parentElement.closest('.adv'));
      card.classList.toggle('adv-card', fields.length > 0 && advs.length === fields.length);
      let more = $(':scope > .advmore', card);
      const n = card.classList.contains('adv-card') ? 0 : advs.length;
      if (!adv && n) {
        if (!more) { more = document.createElement('button'); more.type = 'button'; more.className = 'advmore'; more.dataset.advmore = ''; card.append(more); }
        more.textContent = `+ ${n} fine-tuning setting${n > 1 ? 's' : ''}`;
      } else more?.remove();
      if (!adv) hidden += card.classList.contains('adv-card') ? 1 : n;
    }
    let note = $(':scope > .advnote', scope);
    const cards = $$('.card.adv-card', scope).length;
    if (!adv && cards) {
      if (!note) { note = document.createElement('p'); note.className = 'advnote muted small'; scope.append(note); }
      note.innerHTML = `${cards} card${cards > 1 ? 's' : ''} of fine-tuning (like custom CSS) ${cards > 1 ? 'are' : 'is'} hidden. <button type="button" class="linkbtn" data-advmore>Show advanced settings</button>`;
    } else note?.remove();
    return hidden;
  }

  // ---------- Jump-to bar ----------
  const NO_TOC = new Set(['collections', 'profiles', 'plugins', 'overview', 'devices', 'pictures']);
  function buildToc(scope, id) {
    const old = $(':scope > .toc, :scope .toc', scope);
    const cards = $$('.card', scope).filter((c) => $(':scope > h2', c) && !c.closest('.toc') && c.offsetParent !== null && !c.parentElement.closest('.card'));
    if (NO_TOC.has(id) || cards.length < 6) { old?.remove(); return; }
    const names = cards.map((c) => norm($(':scope > h2', c).textContent));
    const sig = names.join('|');
    if (old && old.dataset.sig === sig) return;
    old?.remove();
    const nav = document.createElement('nav');
    nav.className = 'toc'; nav.dataset.sig = sig; nav.setAttribute('aria-label', 'Sections on this page');
    nav.innerHTML = `<span class="muted small">Jump to</span>${names.map((n, i) => `<button type="button" data-toc="${i}">${esc(n.length > 30 ? `${n.slice(0, 28)}…` : n)}</button>`).join('')}`;
    cards[0].before(nav);
  }

  // ---------- Unsaved changes ----------
  let touched = false;
  const saveBtn = (main) => main && $('[data-save]:not([disabled]), [data-gsave]:not([disabled])', main);
  const isDirty = () => { const { main } = ctx.current(); return touched && !!saveBtn(main); };
  const clean = () => { touched = false; queue(); };
  const IGNORE = '.filters, [data-ff], [data-f], .toc, [data-pv-go], [data-pv-size], input[type="search"], .search';
  for (const ev of ['input', 'change']) {
    root.addEventListener(ev, (e) => {
      if (!e.isTrusted || !e.target.closest('main') || e.target.closest(IGNORE)) return;
      touched = true; queue();
    });
  }
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-save], [data-gsave], [data-undo], [data-back]')) setTimeout(() => { touched = false; queue(); }, 0);
  }, true);
  addEventListener('beforeunload', (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });
  const bar = document.createElement('div');
  bar.className = 'gsave'; bar.hidden = true;
  bar.innerHTML = '<span><b>Unsaved changes</b><span class="muted small">Nothing goes live until you save.</span></span><button class="btn primary" data-gs="save">Save</button><button class="btn" data-gs="revert">Revert</button>';
  body.append(bar);
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-gs]'); if (!b) return;
    const { main } = ctx.current();
    if (b.dataset.gs === 'save') saveBtn(main)?.click();
    else { touched = false; bar.hidden = true; ctx.route({ force: true }); }
  });
  function showBar(main) {
    bar.hidden = !(isDirty() && !$('.savebar', main));
  }

  // ---------- Decorating each page as it draws ----------
  let raf = 0;
  function queue() { if (!raf) raf = requestAnimationFrame(decorate); }
  function decorate() {
    raf = 0;
    const { id, main } = ctx.current();
    if (!main || !main.isConnected) return;
    obs.disconnect();
    try {
      const scope = $('.controls', main) || main;
      markAdvanced(scope);
      buildToc(scope, id);
      showBar(main);
    } finally { obs.observe(root, { childList: true, subtree: true }); }
  }
  const obs = new MutationObserver((list) => {
    if (list.every((m) => m.target.closest?.('output, .toc, .advmore, iframe, .stage') || m.target.nodeName === 'OUTPUT')) return;
    queue();
  });
  obs.observe(root, { childList: true, subtree: true });

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-advmore]')) { e.preventDefault(); setAdvanced(true); return; }
    const t = e.target.closest('[data-toc]');
    if (t) {
      const scope = t.closest('.controls') || t.closest('main');
      const cards = $$('.card', scope).filter((c) => $(':scope > h2', c) && c.offsetParent !== null && !c.parentElement.closest('.card'));
      const card = cards[+t.dataset.toc];
      if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); flash(card); }
    }
  });
  root.addEventListener('change', (e) => { if (e.target.matches('[data-advsw]')) setAdvanced(e.target.checked); });

  // ---------- Finding a setting on a page ----------
  function flash(el) { el.classList.remove('found'); void el.offsetWidth; el.classList.add('found'); setTimeout(() => el.classList.remove('found'), 2200); }
  /** Scroll to a setting (or card) by its label, opening Advanced or a folded section if that's where it is. */
  async function reveal(target) {
    for (let i = 0; i < 14; i++) {
      const { main } = ctx.current();
      if (main) {
        const scope = $('.controls', main) || main;
        const want = fold(target.text), card = fold(target.card);
        const all = $$(LABELS, scope);
        const inCard = (el) => !card || fold($(':scope > h2', el.closest('.card') || document.createElement('i'))?.textContent) === card;
        const hit = all.find((el) => fold(labelText(el)) === want && inCard(el)) || all.find((el) => fold(labelText(el)) === want)
          || (card && all.find((el) => el.matches('.card h2') && fold(el.textContent) === card));
        if (hit) {
          const field = hit.matches('h2') ? hit.closest('.card') : hit.closest('.f, label.check') || hit;
          if (hit.matches('h2') && want !== card) toast(`“${target.text}” shows in this card once a choice above it is made.`, 4500);
          if (!adv && (field.closest('.adv') || field.closest('.adv-card'))) setAdvanced(true);
          for (let d = field.closest('details:not([open])'); d; d = d.parentElement?.closest('details:not([open])')) d.open = true;
          await sleep(30);
          field.scrollIntoView({ behavior: 'smooth', block: field.matches('.card') ? 'start' : 'center' });
          flash(field);
          $('input:not([type="hidden"]), select, textarea', field)?.focus({ preventScroll: true });
          return true;
        }
      }
      await sleep(150);
    }
    return false;
  }

  // ---------- Search ----------
  let index = null, indexing = null;
  // Tabs worth looking through as well as each page's first view.
  // Some settings only show after a choice above them (a frosted panel's frost, the character select's art), so the
  // Look page is also read with those choices made. Nothing is saved: the page only draws them for the search.
  const REVEAL = [
    ['look', '', { heroMotion: 'clip', rows: { panel: true }, ident: { enabled: true, freq: 'nth' }, night: { enabled: true } }],
    ['look', 'signin', { login: { layout: 'split', sideEdge: 'fade', music: { enabled: true } } }],
    ['look', 'signin', { login: { layout: 'floating', panel: 'glass' } }],
    ['look', 'signin', { login: { style: 'arena' } }],
    ['modes', 'arcade/signin', { login: { style: 'arena', start: { enabled: true } } }],
  ];
  const VARIANTS = [...['menus', 'signin', 'watching', 'browsing', 'people', 'together', 'moments'].map((k) => ['modes', `arcade/${k}`]), ['look', 'signin'], ['look', 'lib'], ...REVEAL.map(([id, sub, reveal]) => [id, sub, { reveal }]), ...['general', 'rules', 'clips', 'coverage'].map((t) => ['prerolls', t]),
    ...['libraries', 'screensaver', 'folders'].map((t) => ['artwork', t]),
    ...['values', 'sheet', 'history'].map((t) => ['metadata', t])];
  const SKIP = new Set(['overview', 'devices', 'health', 'signin', 'pictures']); // live status, or settings already found on another page
  function collect(m, id, sub) {
    const tabs = $$('.tabs', m).filter((t) => !t.closest('.devsw, .preview'));
    const tab = sub ? norm($('button.on', tabs[tabs.length - 1] || m)?.textContent || '') : ''; // the innermost tabs (Arcade's sections)
    const out = [];
    for (const el of $$(LABELS, m)) {
      const text = labelText(el);
      if (text.length < 3 || text.length > 140 || /^\$\{/.test(text)) continue;
      const card = el.matches('h2') ? '' : norm($(':scope > h2', el.closest('.card') || document.createElement('i'))?.textContent || '');
      const path = $('[data-path]', el.closest('.f, label.check') || el)?.dataset.path || '';
      out.push({ id, sub, tab, card, text, kind: el.matches('h2') ? 'card' : 'setting', adv: isAdvanced(path) });
    }
    return out;
  }
  async function harvest(id, sub = '', opts = {}) {
    // In a document of its own that is never shown, so nothing on these pages loads: no pictures, videos or previews.
    const m = document.implementation.createHTMLDocument('').createElement('main');
    const keep = ctx.getTimer(), opened = ctx.routes();
    ctx.setTimer(null);
    try { await Promise.race([ctx.pages[id](m, sub, { ...opts, harvest: true }), sleep(6000)]); } catch { /* a page that can't open has nothing to find */ }
    const mine = ctx.getTimer();
    if (mine !== keep) clearInterval(mine);
    if (ctx.routes() === opened) ctx.setTimer(keep); else clearInterval(keep); // the admin moved on meanwhile
    sweep();
    return collect(m, id, sub);
  }
  async function buildIndex() {
    const list = [];
    for (const [h, name, opt, group] of FLAT) {
      const [id, sub = ''] = h.split('/');
      list.push({ id, sub, tab: '', card: opt?.card || '', text: name, kind: opt ? 'card' : 'page', group, keys: KEYWORDS[h] || '' });
    }
    for (const id of PAGE_IDS) {
      if (SKIP.has(id)) continue;
      list.push(...await harvest(id));
      await sleep(10);
    }
    for (const [id, sub, opts] of VARIANTS) { list.push(...await harvest(id, sub, opts)); await sleep(10); }
    // One entry per label on each page and tab; a label shared by several libraries' tabs is kept once.
    const seen = new Set();
    index = list.filter((e) => { const k = `${e.id}|${e.sub}|${e.card}|${e.text}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .map((e) => ({ ...e, group: e.group || placeOf(e.id).group, page: placeOf(e.id).name, f: fold(e.text), fc: fold(e.card), fx: fold(`${placeOf(e.id).name} ${e.tab} ${e.keys || ''}`) }));
    return index;
  }
  const ready = () => (index ? Promise.resolve(index) : (indexing ||= buildIndex().finally(() => { indexing = null; })));

  function search(qs) {
    const words = fold(qs).split(' ').filter(Boolean);
    if (!words.length || !index) return [];
    const whole = fold(qs);
    const scored = [];
    for (const e of index) {
      const hay = `${e.f} ${e.fc} ${e.fx}`;
      if (!words.every((w) => hay.includes(w))) continue;
      let s = 0;
      if (e.f === whole) s += 120; else if (e.f.startsWith(whole)) s += 90; else if (e.f.includes(whole)) s += 60;
      for (const w of words) s += new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(e.f) ? 14 : e.f.includes(w) ? 8 : e.fc.includes(w) ? 4 : 1;
      if (e.kind === 'page') s += 12; else if (e.kind === 'card') s += 6;
      if (e.adv) s -= 3;
      s -= e.f.length / 40;
      scored.push([s, e]);
    }
    return scored.sort((a, b) => b[0] - a[0]).slice(0, 12).map(([, e]) => e);
  }
  const mark = (text, qs) => {
    let out = esc(text);
    for (const w of fold(qs).split(' ').filter((x) => x.length > 1)) {
      const i = fold(text).indexOf(w);
      if (i >= 0 && fold(text).length === text.length) { const a = esc(text.slice(0, i)), b = esc(text.slice(i, i + w.length)), c = esc(text.slice(i + w.length)); out = `${a}<mark>${b}</mark>${c}`; break; }
    }
    return out;
  };
  const crumb = (e) => [e.group, e.page, e.tab, e.kind === 'setting' ? e.card : ''].filter(Boolean).map(esc).join(' › ');

  /** Open a page (and tab) and point at one setting on it. */
  async function jumpTo(e) {
    const hash = `#${e.id}${e.sub ? `/${e.sub}` : ''}`;
    const target = e.kind === 'page' ? null : { text: e.kind === 'card' ? (e.card || e.text) : e.text, card: e.kind === 'card' ? (e.card || e.text) : e.card };
    if (location.hash === hash) { if (!target) return; } else {
      const ok = await ctx.navigate(hash);
      if (!ok) return;
    }
    if (target) await reveal(target);
  }

  function wireSearch(box) {
    const input = $('input', box), list = $('.sr', box);
    let hits = [], at = 0;
    const draw = () => {
      if (!input.value.trim()) { list.hidden = true; return; }
      list.hidden = false;
      const r = input.getBoundingClientRect();
      Object.assign(list.style, { top: `${Math.round(r.bottom + 6)}px`, left: `${Math.max(8, Math.round(r.left))}px` });
      if (!index) { list.innerHTML = '<p class="muted small sr-note">Looking through every page…</p>'; return; }
      list.innerHTML = hits.length ? hits.map((e, i) => `<button type="button" class="hit ${i === at ? 'on' : ''}" data-hit="${i}"><b>${mark(e.text, input.value)}${e.adv ? ' <i class="advtag">Advanced</i>' : ''}</b><small>${crumb(e) || 'Page'}</small></button>`).join('')
        : `<p class="muted small sr-note">Nothing called “${esc(input.value.trim())}”. Try another word.</p>`;
      $('.hit.on', list)?.scrollIntoView({ block: 'nearest' });
    };
    const run = async () => { at = 0; hits = search(input.value); draw(); if (!index && input.value.trim()) { await ready(); if (document.activeElement === input || input.value) { hits = search(input.value); draw(); } } };
    const go = async (i) => { const e = hits[i]; if (!e) return; list.hidden = true; input.value = ''; input.blur(); await jumpTo(e); };
    input.addEventListener('focus', () => { ready(); if (input.value.trim()) draw(); });
    input.addEventListener('input', run);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, Math.min(hits.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); go(at); }
      else if (e.key === 'Escape') { input.value = ''; list.hidden = true; input.blur(); }
    });
    list.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the box until the click lands
    list.addEventListener('click', (e) => { const b = e.target.closest('[data-hit]'); if (b) go(+b.dataset.hit); });
    input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 150));
    addEventListener('keydown', (e) => {
      const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); input.focus(); input.select(); }
    });
  }

  // Menu entries that open a page and scroll to one card.
  root.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-jumpcard]');
    if (!a) return;
    e.preventDefault();
    jumpTo({ id: a.dataset.page, sub: '', kind: 'card', card: a.dataset.jumpcard, text: a.dataset.jumpcard });
  });

  return {
    queue, reveal, jumpTo, isDirty, clean,
    /** For a page whose changes come from a window rather than a field: there is something to save now. */
    touch: () => { touched = true; queue(); }, setAdvanced, wireSearch,
    search: async (qs) => { await ready(); return search(qs); },
  };
}
