// Pick several songs at once: "Select" above any song list (or a long press, or Ctrl/Shift-click) turns taps into
// ticks, and a bar at the bottom adds the ticked songs to a playlist, the queue or Liked songs in one go.
import { $, $$, api, html, icons, toast } from './core.js';
import * as music from './music.js';

/** Every song a list has drawn, by id, so the bar can queue them without asking the server again. */
const known = new Map();
export function remember(tracks) { for (const t of tracks || []) if (t?.id) known.set(+t.id, t); }

let press = null, held = false, swallowUntil = 0; // long press (see the end)
let list = null; // the <ol class="tracks"> being picked from
let last = null; // the row last ticked, for Shift-click ranges
let bar = null;

const rows = () => (list ? $$('li[data-tid]', list) : []);
const picked = () => rows().filter((li) => li.classList.contains('sel'));
const ids = () => picked().map((li) => +li.dataset.tid);

function start(ol, li) {
  if (list && list !== ol) stop();
  list = ol;
  ol.classList.add('selecting');
  for (const b of $$('[data-tsel]', ol.parentElement || document)) b.textContent = 'Done';
  if (li) tick(li, true);
  draw();
}
export function stop() {
  if (!list) return;
  for (const li of rows()) { li.classList.remove('sel'); li.querySelector('[data-track]')?.setAttribute('aria-pressed', 'false'); }
  list.classList.remove('selecting');
  for (const b of $$('[data-tsel]', list.parentElement || document)) b.textContent = 'Select';
  list = null; last = null;
  bar?.remove(); bar = null;
}
function tick(li, on = !li.classList.contains('sel')) {
  li.classList.toggle('sel', on);
  li.querySelector('[data-track]')?.setAttribute('aria-pressed', String(on));
  last = li;
}

function draw() {
  if (!list) return;
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'tk-bulk';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Selected songs');
    document.body.append(bar);
    bar.addEventListener('click', act);
  }
  const n = picked().length, all = rows().length;
  const unlist = !!list.querySelector('[data-unlist]');
  bar.innerHTML = String(html`<b>${n ? `${n} selected` : 'Tap songs to select'}</b>
    <button class="linkbtn" data-b="all">${n === all ? 'Clear' : 'Select all'}</button>
    <span class="tk-bulk-go">
      <button class="btn primary small" data-b="playlist" ${n ? '' : 'disabled'}>${icons.plus} Add to playlist</button>
      <button class="btn small" data-b="next" ${n ? '' : 'disabled'}>Play next</button>
      <button class="btn small" data-b="queue" ${n ? '' : 'disabled'}>Add to queue</button>
      <button class="btn small" data-b="like" ${n ? '' : 'disabled'}>Like</button>
      ${list.classList.contains('reorder') ? html`<button class="btn small" data-b="top" ${n ? '' : 'disabled'}>Move to top</button><button class="btn small" data-b="bottom" ${n ? '' : 'disabled'}>Move to bottom</button>` : ''}
      ${unlist ? html`<button class="btn small" data-b="remove" ${n ? '' : 'disabled'}>Remove</button>` : ''}
    </span>
    <button class="tk-bulk-x" data-b="done" aria-label="Stop selecting" title="Done">${icons.x}</button>`);
}

async function act(e) {
  const b = e.target.closest('[data-b]');
  if (!b || b.disabled) return;
  const v = b.dataset.b, chosen = ids();
  const tracks = chosen.map((id) => known.get(id)).filter(Boolean);
  if (v === 'done') return stop();
  if (v === 'all') { const on = picked().length !== rows().length; for (const li of rows()) tick(li, on); return draw(); }
  if (!chosen.length) return;
  if (v === 'playlist') { const ol = list; stop(); await music.pickPlaylist(chosen); ol?.focus?.(); return; }
  if (v === 'next') { music.playNext(tracks); return stop(); }
  if (v === 'queue') { music.addToQueue(tracks); return stop(); }
  if (v === 'like') {
    try {
      for (const id of chosen) await api('POST', '/api/mylist', { itemId: id, on: true });
      toast(`Added ${chosen.length === 1 ? 'a song' : `${chosen.length} songs`} to Liked songs`, 1800);
      dispatchEvent(new Event('hallflix-playlists'));
    } catch (err) { toast(err.message); }
    return stop();
  }
  if (v === 'top' || v === 'bottom') {
    // The playlist page knows the order and saves it.
    const ol = list; stop();
    ol.dispatchEvent(new CustomEvent('hallflix-move', { bubbles: true, detail: { ids: chosen, where: v } }));
    return;
  }
  if (v === 'remove') {
    // The playlist page does the removing (it knows whether this is a playlist or Liked songs) and redraws.
    const ol = list; stop();
    ol.dispatchEvent(new CustomEvent('hallflix-unlist', { bubbles: true, detail: { ids: chosen } }));
  }
}

// Taps on a song while selecting tick it instead of playing it. Capture phase, so the pages' own handlers never see it.
addEventListener('click', (e) => {
  if (Date.now() < swallowUntil && e.target.closest('ol.tracks')) { swallowUntil = 0; e.preventDefault(); e.stopPropagation(); return; }
  const sel = e.target.closest('[data-tsel]');
  if (sel) {
    e.preventDefault(); e.stopPropagation();
    const ol = sel.closest('.tk-tools')?.nextElementSibling;
    if (!ol?.matches('ol.tracks')) return;
    if (list === ol) stop(); else start(ol);
    return;
  }
  const row = e.target.closest('ol.tracks [data-track]');
  if (!row) return;
  const ol = row.closest('ol.tracks'), li = row.closest('li');
  // Ctrl/⌘ or Shift click starts picking straight away, like a file list.
  if (list !== ol && (e.ctrlKey || e.metaKey || e.shiftKey)) { e.preventDefault(); e.stopPropagation(); return start(ol, li); }
  if (list !== ol) return;
  e.preventDefault(); e.stopPropagation();
  if (e.shiftKey && last && last !== li) {
    const all = rows(), a = all.indexOf(last), z = all.indexOf(li);
    for (const r of all.slice(Math.min(a, z), Math.max(a, z) + 1)) tick(r, true);
  } else tick(li);
  draw();
}, true);
// While selecting, the ⋯ and remove buttons on each row stay out of the way.
addEventListener('click', (e) => { if (list && e.target.closest('ol.tracks.selecting .t-more')) { e.preventDefault(); e.stopPropagation(); } }, true);

// A long press on a song (phones and tablets) starts picking with that song ticked.
// Some browsers send a click when a long press lets go, some don't: ignore one only if it arrives straight away.
addEventListener('pointerup', () => { if (held) { held = false; swallowUntil = Date.now() + 400; } }, true);
addEventListener('pointerdown', (e) => {
  const row = e.target.closest('ol.tracks [data-track]');
  if (!row || list === row.closest('ol.tracks') || e.button > 0) return;
  const x = e.clientX, y = e.clientY;
  press = { row, x, y, t: setTimeout(() => {
    const ol = row.closest('ol.tracks');
    start(ol, row.closest('li'));
    navigator.vibrate?.(15);
    held = true; // the click (if any) that ends this press mustn't untick the song
    press = null;
  }, 550) };
});
const cancel = (e) => { if (!press) return; if (e.type === 'pointermove' && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 10) return; clearTimeout(press.t); press = null; };
for (const ev of ['pointerup', 'pointercancel', 'pointermove', 'scroll']) addEventListener(ev, cancel, { capture: true, passive: true });
addEventListener('contextmenu', (e) => { if (e.target.closest('ol.tracks [data-track]') && (list || press)) e.preventDefault(); }, true);

addEventListener('keydown', (e) => { if (e.key === 'Escape' && list) { e.stopPropagation(); stop(); } }, true);
// Leaving the page ends picking.
addEventListener('hashchange', stop);
