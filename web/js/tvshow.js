// A show's page on a TV: everything on one screen. Title, buttons, tabs and seasons on the left with the episodes in an
// up-and-down list that scrolls by itself; the ticket and the highlighted episode's story stay on the right.
// The remote moves by what things are, not by which is nearest: Up and Down go through the episodes, Left from an
// episode goes to its season, and Up goes back through the season, the tab and Play.
import { $, $$, fmtRuntime, html } from './core.js';

const clock = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export const wants = (d) => document.body.classList.contains('tv') && !!d.seasons;
const visible = (el) => !!el && el.getClientRects().length > 0;
const FOCUS = 'a[href], button:not([disabled]), [tabindex="0"]';
const stops = (box) => [...(box?.querySelectorAll(FOCUS) || [])].filter((el) => el.tabIndex >= 0 && visible(el) && !el.closest('[hidden]'));

/** Rearrange a freshly drawn show page. */
export function arrange(o, d) {
  const sheet = $('.sheet', o), body = $('.body', sheet), top = $('.top', sheet), tabs = $('.stabs', sheet);
  sheet.classList.add('tvs');
  const main = document.createElement('div'); main.className = 'tvs-main';
  const head = document.createElement('div'); head.className = 'tvs-head';
  const side = document.createElement('aside'); side.className = 'tvs-side';
  head.append(...$('.in', top).childNodes);
  const details = $('[data-pane="details"]', body);
  const info = document.createElement('div'); info.className = 'tvs-info';
  const ticket = $('.ticket', body);
  if (ticket) { side.append(ticket); const z = innerWidth / 960; if (Math.abs(z - 1) > 0.02) ticket.style.zoom = z.toFixed(3); }
  for (const el of [$('.cols', body), $('.ratings-slot', body), $('.fz-stats', sheet)]) if (el) info.append(el);
  details.prepend(info);
  // The cast gets a tab of its own instead of standing between Play and the episodes.
  const cast = [...body.children].filter((x) => x.matches('.cast, .roster'));
  if (cast.length) {
    const pane = document.createElement('section'); pane.className = 'spane'; pane.dataset.pane = 'cast'; pane.hidden = true; pane.append(...cast);
    tabs.children[0].insertAdjacentHTML('afterend', '<button role="tab" data-stab="cast" aria-selected="false">Cast</button>');
    $('[data-pane="episodes"]', body).after(pane);
  }
  const seasons = $('.seasons', body);
  side.insertAdjacentHTML('beforeend', '<div class="tvs-now" aria-live="polite"></div>');
  main.append(head, tabs, ...(seasons ? [seasons] : []), ...$$('.spane', body));
  body.replaceChildren(main, side);
  const showSeasons = () => { if (seasons) seasons.hidden = $('[data-pane="episodes"]', main).hidden; };
  tabs.addEventListener('click', () => setTimeout(() => { showSeasons(); for (const p of $$('.spane', main)) p.scrollTop = 0; }));
  // The ticket and the story follow the highlighted episode.
  const eps = new Map(d.seasons.flatMap((s) => s.episodes.map((e) => [e.id, { ...e, s: s.number }])));
  sheet.addEventListener('focusin', (ev) => { const w = ev.target.closest?.('.ep-wrap .episode'); const e = w && eps.get(idOf(w)); if (e) describe(sheet, e); });
  const first = eps.get(d.focus || d.playId) || d.seasons[0]?.episodes[0];
  if (first) describe(sheet, first);
  const t = setInterval(() => { if (!sheet.isConnected) { clearInterval(t); return; } const e = $('.tk-ends', sheet); if (e) e.textContent = clock(new Date(Date.now() + +e.dataset.left * 1000)); }, 30e3);
}
const idOf = (a) => +(/#\/watch\/(\d+)/.exec(a.getAttribute('href') || '')?.[1] || 0);

function describe(sheet, e) {
  const aired = e.premiered ? new Date(`${e.premiered}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  $('.tvs-now', sheet).innerHTML = String(html`<h4>${[`Episode ${e.number}`, aired].filter(Boolean).join(' · ')}</h4><p>${e.overview || ''}</p>`);
  const dl = $('.ticket dl', sheet); if (!dl) return;
  const p = e.progress, total = p?.duration || e.runtime || 0, going = p && !p.watched && p.position > 20, left = going ? Math.max(0, total - p.position) : total;
  const s = e.s ?? e.season;
  dl.innerHTML = String(html`<dt>Showing</dt><dd>${s != null ? `S${s} ` : ''}E${e.number}</dd>${total ? html`<dt>Run time</dt><dd>${fmtRuntime(total)}</dd><dt>Ends at</dt><dd class="tk-ends" data-left="${left}">${clock(new Date(Date.now() + left * 1000))}</dd>` : ''}
    <dt>Your seat</dt><dd>${going ? html`Left off at ${fmtRuntime(p.position)}<small>${fmtRuntime(left)} to go</small>` : p?.watched ? 'Seen it' : 'Not started'}</dd>`);
}

const page = () => $('#overlay .sheet.tvs');
let lastEp = null;
const currentEp = (s) => (lastEp?.isConnected && visible(lastEp) && lastEp) || $('.episode.focus', s) || $('.upnext-tag', s)?.closest('.episode') || $('.episode', s);
/** Where the page starts: the next episode to watch, else Play. */
export function start() { const s = page(); if (!s) return null; const e = $('.episode.focus', s) || $('.upnext-tag', s)?.closest('.episode') || $('.episode', s); return visible(e) ? e : $('.actions .btn', s); }

/** One press of the remote on a show page. Returns the control to go to, 'stay', 'below' (off the end of the page), or null when this isn't one. */
export function step(from, dx, dy) {
  const s = page(); if (!s || !s.contains(from)) return null;
  const list = (box, by) => { const a = stops(box); return a[a.indexOf(from) + by] || 'stay'; };
  const tab = $('.stabs .on', s), season = visible($('.seasons', s)) ? $('.seasons .on', s) || $('.seasons button', s) : null;
  const pane = $$('.spane', s).find((p) => !p.hidden);
  if (from.closest('.tvs-head')) return dx ? list($('.tvs-head', s), dx) : dy > 0 ? tab : 'stay';
  if (from.closest('.stabs')) {
    if (dx) return list($('.stabs', s), dx);
    const reading = pane && !stops(pane).length && pane.scrollHeight > pane.clientHeight + 4; // Details: Up and Down read it
    if (reading) {
      const was = pane.scrollTop; pane.scrollTop += dy * pane.clientHeight * 0.6;
      if (Math.abs(pane.scrollTop - was) > 1) return 'stay';
    }
    if (dy < 0) return $('.actions .btn.primary', s) || $('.actions .btn', s) || 'stay';
    return season || (pane?.dataset.pane === 'episodes' ? currentEp(s) : stops(pane)[0]) || 'below';
  }
  if (from.closest('.seasons')) return dx ? list($('.seasons', s), dx) : dy < 0 ? tab : currentEp(s) || 'below';
  const ep = from.closest('.episode');
  if (ep) {
    lastEp = ep;
    if (dx) return dx < 0 && season ? season : 'stay';
    const all = $$('.episode', s), i = all.indexOf(ep) + dy;
    return i < 0 ? season || tab : all[i] || 'below';
  }
  // Cast and More like this: a grid of its own.
  if (!pane?.contains(from)) return null;
  const a = from.getBoundingClientRect(), mid = a.left + a.width / 2;
  const others = stops(pane).map((el) => [el, el.getBoundingClientRect()]);
  if (dx) { const same = others.filter(([, r]) => r.top < a.bottom - 4 && r.bottom > a.top + 4 && (r.left - a.left) * dx > 4).sort((x, y) => (x[1].left - y[1].left) * dx); return same[0]?.[0] || 'stay'; }
  const rows = others.filter(([, r]) => (dy > 0 ? r.top >= a.bottom - 6 : r.bottom <= a.top + 6)).sort((x, y) => (x[1].top - y[1].top) * dy || Math.abs(x[1].left + x[1].width / 2 - mid) - Math.abs(y[1].left + y[1].width / 2 - mid));
  if (!rows.length) return dy < 0 ? tab : 'below';
  const line = rows.filter(([, r]) => Math.abs(r.top - rows[0][1].top) < 12).sort((x, y) => Math.abs(x[1].left + x[1].width / 2 - mid) - Math.abs(y[1].left + y[1].width / 2 - mid));
  return line[0][0];
}
/** Keep the highlighted item in view: the list slides so the one before it still shows. Returns true when it was on a show page. */
export function reveal(el) {
  const s = page(); if (!s || !s.contains(el)) return false;
  $('#overlay').scrollTop = 0;
  const strip = el.closest('.seasons, .stabs');
  if (strip) { const r = el.getBoundingClientRect(), b = strip.getBoundingClientRect(); if (r.left < b.left + 8 || r.right > b.right - 8) strip.scrollLeft += r.left - b.left - 40; return true; }
  const pane = el.closest('.spane'); if (!pane) return true;
  const item = el.closest('.ep-wrap') || el, r = item.getBoundingClientRect(), b = pane.getBoundingClientRect();
  pane.scrollTop += r.top - b.top - (item.matches('.ep-wrap') ? r.height * 0.95 : 12);
  return true;
}
