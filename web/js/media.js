// Pages for books, comics and music: title pages for a book, a comic series, an album and an artist, and the
// music library (albums, artists, songs).
import { canDownload, DL_ICON, download, markSaved, onDownloadClick } from './downloads.js';
import * as backdrop from './backdrop.js';
import * as edit from './edit.js';
import { $, $$, api, html, raw, icons, state, fmtRuntime, fmtTime, toast, libTitle } from './core.js';
import { cardHtml, syncArrows } from './views.js';
import { musicHome } from './musichome.js';
import * as music from './music.js';
import * as comics from './comics.js';
import { remember } from './songselect.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const bg = (u) => (u ? `background-image:url("${String(u).replace(/"/g, '%22')}")` : '');
const pct = (p) => (p && p.duration ? Math.round(Math.min(1, p.position / p.duration) * 100) : 0);

export async function playAlbum(id, { shuffle = false, from = 0 } = {}) {
  try { const d = await api('GET', `/api/items/${id}`); music.play(d.tracks, from, { shuffle, source: d.title }); } catch (e) { toast(e.message); }
}

const MORE = raw('<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/></svg>');
const RADIO = raw('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="2.2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/></svg>');
const HEART = raw('<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 20.5s-7.5-4.6-9.3-9.4C1.3 7.3 4 4 7.4 4c2 0 3.4 1.1 4.6 2.7C13.2 5.1 14.6 4 16.6 4 20 4 22.7 7.3 21.3 11.1 19.5 15.9 12 20.5 12 20.5z"/></svg>');
/** A list of songs: number (or an equaliser while it plays), title, artist, length, and a ⋯ menu. */
const GRIP = raw('<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>');
const trackList = (tracks, { showAlbum = false, discs = 1, unlist = false, reorder = false } = {}) => (remember(tracks), html`${tracks.length > 1 ? html`<div class="tk-tools"><button class="linkbtn" data-tsel title="Pick several songs to add to a playlist or the queue (or long-press a song)">Select</button></div>` : ''}<ol class="tracks${reorder ? ' reorder' : ''}">${tracks.map((t, i) => html`
  ${discs > 1 && (i === 0 || tracks[i - 1].disc !== t.disc) ? html`<li class="disc">Disc ${t.disc}</li>` : ''}
  <li data-tid="${t.id}">${reorder ? html`<button class="t-drag" data-drag="${i}" aria-label="Move ${t.title}: drag, or Alt + arrow keys" title="Drag to move (Alt + ↑/↓ on a keyboard)">${GRIP}</button>` : ''}<button data-track="${i}"><span class="tn"><span class="tnum">${showAlbum ? i + 1 : t.track || i + 1}</span><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span></span>
    ${showAlbum && t.poster ? html`<img src="${t.poster}" alt="" loading="lazy">` : ''}
    <span class="tt"><b>${t.title}</b>${showAlbum || (t.author && t.author !== tracks.artist) ? html`<small>${[t.author, showAlbum ? t.album : ''].filter(Boolean).join(' · ')}</small>` : ''}</span>
    <span class="td">${fmtTime(t.runtime)}</span></button>${unlist ? html`<button class="t-more" data-unlist="${t.id}" aria-label="Remove ${t.title} from this list" title="Remove from this list">${icons.x}</button>` : ''}
    <button class="t-more" data-tmenu="${i}" aria-label="More for ${t.title}" title="Play next, add to queue, radio…">${MORE}</button></li>`)}</ol>`);

/** One playlist (or Liked songs): its songs in order, with play, shuffle and delete. Playlists can be rearranged. */
export async function playlist(view, id) {
  const liked = id === 'liked';
  const d = liked ? { name: 'Liked songs', ...(await api('GET', '/api/music/liked/songs')) } : await api('GET', `/api/playlists/${id}`);
  const can = !liked && d.tracks.length > 1;
  const total = d.tracks.reduce((a, t) => a + (t.runtime || 0), 0);
  const art = [...new Set(d.tracks.map((t) => t.poster).filter(Boolean))].slice(0, 4);
  view.innerHTML = String(html`<div class="page pl-page ${liked ? 'liked' : ''}"><header class="pl-head">${liked ? html`<div class="pl-art liked-art"><span>${HEART}</span></div>` : html`<div class="pl-art n${art.length}">${art.length ? art.map((a) => html`<img src="${a}" alt="">`) : html`<span>♪</span>`}</div>`}
      <div><p class="m-kind">${liked ? 'Your favourites' : 'Playlist'}</p><h1>${d.name}</h1><p class="count">${plural(d.tracks.length, 'song')}${total ? ` · ${fmtRuntime(total)}` : ''}</p>
        <div class="actions">${d.tracks.length ? html`<button class="btn primary" data-playall>${icons.play} Play</button><button class="btn" data-shuffle>${icons.shuffle} Shuffle</button>` : ''}
          ${can ? html`<select class="pl-sort" data-plsort aria-label="Sort this playlist" title="Sort the songs (changes the playlist's order)"><option value="">Sort…</option><option value="title">Title A–Z</option><option value="artist">Artist</option><option value="album">Album</option><option value="new">Recently added first</option><option value="old">Oldest added first</option><option value="reverse">Reverse the order</option></select>` : ''}
          ${liked ? '' : html`<button class="btn" data-delpl>Delete playlist</button>`}</div>
        ${can ? html`<p class="muted small pl-hint">Drag ${raw('<span class="pl-grip-ico" aria-hidden="true">⠿</span>')} to move a song, or use ⋯ → Move. Changes save as you go.</p>` : ''}</div></header>
    <div class="pl-list">${d.tracks.length ? trackList(d.tracks, { showAlbum: true, unlist: true, reorder: can }) : html`<div class="empty"><p>${liked ? 'Tap the heart on any song and it will be waiting here.' : 'No songs yet. Use ⋯ next to any song, or in Now Playing, to add it here.'}</p></div>`}</div></div>`);
  const page = $('.pl-page', view);
  const drawList = (focusId) => {
    $('.pl-list', view).innerHTML = String(trackList(d.tracks, { showAlbum: true, unlist: true, reorder: can }));
    if (focusId) $(`.pl-list li[data-tid="${focusId}"] [data-track]`, view)?.focus({ preventScroll: false });
  };
  /** Put the songs in a new order: draw it straight away, then save it. */
  const reorder = async (tracks, focusId) => {
    const before = d.tracks.map((t) => t.id).join();
    d.tracks = tracks;
    if (tracks.map((t) => t.id).join() === before) return;
    drawList(focusId);
    try { await api('POST', `/api/playlists/${id}/order`, { ids: tracks.map((t) => t.id) }); } catch (err) { toast(`Couldn’t save the new order: ${err.message}`); playlist(view, id); }
  };
  const moveIds = (ids, where) => {
    const set = new Set(ids.map(Number)), moving = d.tracks.filter((t) => set.has(+t.id)), rest = d.tracks.filter((t) => !set.has(+t.id));
    if (where === 'top' || where === 'bottom') return reorder(where === 'top' ? [...moving, ...rest] : [...rest, ...moving], ids.length === 1 ? ids[0] : null);
    const list = [...d.tracks];
    const k = list.findIndex((t) => +t.id === +ids[0]), to = k + (where === 'up' ? -1 : 1);
    if (k < 0 || to < 0 || to >= list.length) return;
    list.splice(to, 0, ...list.splice(k, 1));
    return reorder(list, ids[0]);
  };
  page.addEventListener('hallflix-move', (e) => moveIds(e.detail.ids, e.detail.where));
  page.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-plsort]');
    if (!sel || !sel.value) return;
    const by = sel.value; sel.value = '';
    const cmp = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { sensitivity: 'base', numeric: true });
    const list = [...d.tracks];
    if (by === 'title') list.sort((a, b) => cmp(a.title, b.title));
    else if (by === 'artist') list.sort((a, b) => cmp(a.author, b.author) || cmp(a.album, b.album) || (a.track || 0) - (b.track || 0));
    else if (by === 'album') list.sort((a, b) => cmp(a.album, b.album) || (a.disc || 1) - (b.disc || 1) || (a.track || 0) - (b.track || 0));
    else if (by === 'new' || by === 'old') list.sort((a, b) => (by === 'new' ? -1 : 1) * (new Date(a.addedAt) - new Date(b.addedAt)));
    else if (by === 'reverse') list.reverse();
    reorder(list).then(() => toast('Playlist sorted', 1400));
  });
  // Alt + ↑/↓ on a song moves it (keyboards); the ⋯ menu has Move for remotes and touch.
  page.addEventListener('keydown', (e) => {
    if (!can || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const li = e.target.closest('ol.tracks li[data-tid]');
    if (!li) return;
    e.preventDefault(); moveIds([+li.dataset.tid], e.key === 'ArrowUp' ? 'up' : 'down');
  });
  // Drag a song by its grip (mouse, pen or finger).
  page.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.t-drag');
    if (!grip || e.button > 0) return;
    e.preventDefault();
    const li = grip.closest('li'), ol = li.parentElement;
    // Moving the row in the page drops pointer capture, so follow the pointer on the window instead.
    let y = e.clientY;
    const startY = y, top0 = li.offsetTop;
    li.classList.add('dragging'); ol.classList.add('dragging');
    const place = () => {
      const sibs = [...ol.querySelectorAll('li[data-tid]')];
      const k = sibs.indexOf(li), prev = sibs[k - 1], next = sibs[k + 1];
      if (prev) { const r = prev.getBoundingClientRect(); if (y < r.top + r.height / 2) ol.insertBefore(li, prev); }
      if (next) { const r = next.getBoundingClientRect(); if (y > r.top + r.height / 2) ol.insertBefore(li, next.nextSibling); }
      li.style.transform = `translateY(${y - startY - (li.offsetTop - top0)}px)`;
    };
    const roll = setInterval(() => { const edge = 70; if (y < edge) { scrollBy(0, -14); place(); } else if (y > innerHeight - edge) { scrollBy(0, 14); place(); } }, 30);
    const move = (ev) => { if (ev.pointerId !== e.pointerId) return; ev.preventDefault(); y = ev.clientY; place(); };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      clearInterval(roll);
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      li.style.transform = ''; li.classList.remove('dragging'); ol.classList.remove('dragging');
      const byId = new Map(d.tracks.map((t) => [+t.id, t]));
      reorder([...ol.querySelectorAll('li[data-tid]')].map((x) => byId.get(+x.dataset.tid)).filter(Boolean), +li.dataset.tid);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  page.addEventListener('hallflix-unlist', async (e) => {
    const gone = e.detail.ids;
    try {
      if (liked) for (const x of gone) await api('POST', '/api/mylist', { itemId: x, on: false });
      else await api('POST', `/api/playlists/${id}/tracks`, { remove: gone });
      toast(`Removed ${plural(gone.length, 'song')}`, 1600);
    } catch (err) { toast(err.message); }
    playlist(view, id);
  });
  page.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('.t-drag')) return;
    const un = t.closest('[data-unlist]');
    if (un) {
      if (liked) await api('POST', '/api/mylist', { itemId: +un.dataset.unlist, on: false }).catch((err) => toast(err.message));
      else await api('POST', `/api/playlists/${id}/tracks`, { remove: [+un.dataset.unlist] }).catch((err) => toast(err.message));
      return playlist(view, id);
    }
    const tm = t.closest('[data-tmenu]');
    if (tm) { e.stopPropagation(); const song = d.tracks[+tm.dataset.tmenu]; music.trackMenu(tm, song, { list: d.tracks, move: can ? (where) => moveIds([song.id], where) : null }); return; }
    const tr = t.closest('[data-track]');
    if (tr) return music.play(d.tracks, +tr.dataset.track, { source: d.name });
    if (t.closest('[data-playall]')) return music.play(d.tracks, 0, { shuffle: false, source: d.name });
    if (t.closest('[data-shuffle]')) return music.play(d.tracks, 0, { shuffle: true, source: d.name });
    if (t.closest('[data-delpl]')) {
      if (!confirm(`Delete the playlist “${d.name}”? The songs stay in your library.`)) return;
      try { await api('DELETE', `/api/playlists/${id}`); toast('Playlist deleted'); history.back(); } catch (err) { toast(err.message); }
    }
  });
}

/** The title page for a book, comic series, album or artist, drawn into the overlay. */
export function sheet(o, d, id) {
  const close = html`<button class="btn round close" data-x aria-label="Close">${icons.x}</button>`;
  const listBtn = html`<button class="btn round ${d.inList ? 'on' : ''}" data-list aria-label="My List" title="My List">${d.inList ? icons.check : icons.plus}</button>${edit.button(d.id)}`;
  const facts = (rows) => html`<div class="facts">${rows.filter(([, v]) => v).map(([k, v]) => html`<div><b>${k}:</b> ${v}</div>`)}</div>`;
  let body = '';
  if (d.kind === 'book') {
    const p = d.progress, reading = p && !p.watched && p.position > 0;
    body = html`<div class="m-head book">${close}<div class="m-bg" style="${bg(d.poster)}"></div>
      <div class="m-cover book">${d.poster ? html`<img src="${d.poster}" alt="">` : html`<span>${d.title}</span>`}</div>
      <div class="m-info"><p class="m-kind">${d.format === 'pdf' ? 'PDF' : 'Book'}</p><h1>${d.title}</h1>${d.author ? html`<p class="m-by">by ${d.author}</p>` : ''}
        <div class="meta">${d.year ? html`<span>${d.year}</span>` : ''}${d.pages ? html`<span>${d.format === 'pdf' ? plural(d.pages, 'page') : plural(d.pages, 'chapter')}</span>` : ''}${d.genres.slice(0, 3).map((g) => html`<span>${g}</span>`)}</div>
        <div class="actions"><a class="btn primary" href="#/read/${d.id}">${icons.book} ${reading ? `Continue · ${pct(p)}%` : p?.watched ? 'Read again' : 'Read'}</a>${listBtn}
          <button class="btn round" data-seen aria-label="Mark as read" title="Mark as read or unread">${icons.eye}</button>
          ${canDownload() ? html`<button class="btn dl" data-dl="${d.id}">${raw(DL_ICON)}<span>Download</span></button>` : ''}</div></div></div>
      <div class="body">${d.overview ? html`<p class="overview">${d.overview}</p>` : ''}${facts([['Author', d.author], ['Published', d.year], ['Publisher', d.publisher], ['Format', d.format?.toUpperCase()]])}
        ${d.more?.length ? html`<h3>More by ${d.author}</h3><div class="similar">${d.more.map((x) => cardHtml(x))}</div>` : ''}</div>`;
  } else if (d.kind === 'series') {
    body = comics.seriesBody(d, close, listBtn, facts);
  } else if (d.kind === 'album') {
    const total = d.tracks.reduce((a, t) => a + (t.runtime || 0), 0);
    body = html`<div class="m-head">${close}<div class="m-bg" style="${bg(d.poster)}"></div>
      <div class="m-cover square">${d.poster ? html`<img src="${d.poster}" alt="">` : html`<span>♪</span>`}</div>
      <div class="m-info"><p class="m-kind">Album</p><h1>${d.title}</h1><p class="m-by"><a href="#/title/${d.artistId}">${d.author}</a></p>
        <div class="meta">${d.year ? html`<span>${d.year}</span>` : ''}<span>${plural(d.tracks.length, 'song')}</span><span>${fmtRuntime(total)}</span>${d.genres.slice(0, 2).map((g) => html`<span>${g}</span>`)}</div>
        <div class="actions"><button class="btn primary" data-playall>${icons.play} Play</button><button class="btn" data-shuffle>${icons.shuffle} Shuffle</button>
          ${d.artistId ? html`<button class="btn" data-radio="artist:${d.artistId}" title="Songs by ${d.author} and artists like them">${RADIO} Radio</button>` : ''}${listBtn}
          ${canDownload() ? html`<button class="btn" data-dlalbum title="Download the album to listen offline">${raw(DL_ICON)} Download</button>` : ''}</div></div></div>
      <div class="body">${trackList(Object.assign(d.tracks, { artist: d.author }), { discs: d.discs })}
        ${d.more?.length ? html`<h3>More by ${d.author}</h3><div class="similar squares">${d.more.map((x) => cardHtml(x))}</div>` : ''}</div>`;
  } else if (d.kind === 'artist') {
    body = html`<div class="m-head">${close}<div class="m-bg" style="${bg(d.poster)}"></div>
      <div class="m-cover round">${d.poster ? html`<img src="${d.poster}" alt="">` : html`<span>${d.title[0]}</span>`}</div>
      <div class="m-info"><p class="m-kind">Artist</p><h1>${d.title}</h1>
        <div class="meta"><span>${plural(d.albums.length, 'album')}</span><span>${plural(d.tracks.length, 'song')}</span></div>
        <div class="actions"><button class="btn primary" data-playall>${icons.play} Play</button><button class="btn" data-shuffle>${icons.shuffle} Shuffle</button><button class="btn" data-radio="artist:${d.id}">${RADIO} ${d.title} radio</button>${edit.button(d.id)}</div></div></div>
      <div class="body"><h3>Albums</h3><div class="similar squares">${d.albums.map((x) => cardHtml(x))}</div>
        <h3>Songs</h3>${trackList(d.tracks.slice(0, 50), { showAlbum: true })}</div>`;
  }
  o.innerHTML = String(html`<article class="sheet m-sheet k-${d.kind}" data-id="${d.id}">${body}</article>`);
  document.body.classList.add('locked');
  o.onchange = null;
  o.onclick = async (e) => {
    if (e.target === o || e.target.closest('[data-x]')) { if (history.length > 1) history.back(); else location.hash = '#/'; return; }
    if (d.kind === 'series') {
      const y = o.scrollTop;
      const redraw = async (fetch) => { const fresh = fetch ? await api('GET', `/api/items/${id}`) : d; sheet(o, fresh, id); o.scrollTop = y; };
      if (await comics.seriesClick(e, d, redraw)) return;
    }
    const tm = e.target.closest('[data-tmenu]');
    if (tm && d.tracks) { music.trackMenu(tm, d.tracks[+tm.dataset.tmenu], { list: d.tracks }); return; }
    const rd = e.target.closest('[data-radio]');
    if (rd) { music.startRadio(rd.dataset.radio, { keep: false }); return; }
    if (e.target.closest('[data-dlalbum]') && d.tracks) { download(d.tracks.map((x) => x.id), { title: d.title }); return; }
    const dl = e.target.closest('[data-dl]');
    if (dl) { e.preventDefault(); onDownloadClick(dl, { title: d.title }); return; }
    if (e.target.closest('[data-dlseries]') && d.issues) { download(d.issues.map((x) => x.id), { title: d.title }); return; }
    const tr = e.target.closest('[data-track]');
    if (tr) { music.play(d.tracks, +tr.dataset.track, { source: d.title }); return; }
    if (e.target.closest('[data-playall]')) { music.play(d.tracks, 0, { shuffle: false, source: d.title }); return; }
    if (e.target.closest('[data-shuffle]')) { music.play(d.tracks, 0, { shuffle: true, source: d.title }); return; }
    const pa = e.target.closest('[data-playalbum]');
    if (pa) { e.preventDefault(); e.stopPropagation(); playAlbum(+pa.dataset.playalbum); return; }
    const list = e.target.closest('[data-list]');
    if (list) {
      d.inList = !d.inList; list.classList.toggle('on', d.inList); list.innerHTML = String(d.inList ? icons.check : icons.plus);
      await api('POST', '/api/mylist', { itemId: d.id, on: d.inList }).catch((err) => toast(err.message));
      toast(d.inList ? 'Added to My List' : 'Removed from My List');
      return;
    }
    if (e.target.closest('[data-seen]')) {
      const all = d.kind === 'book' ? !!d.progress?.watched : d.issues.every((x) => x.progress?.watched);
      await api('POST', '/api/watched', { itemId: d.id, watched: !all }).catch((err) => toast(err.message));
      toast(all ? 'Marked as unread' : 'Marked as read');
      const fresh = await api('GET', `/api/items/${id}`); sheet(o, fresh, id);
    }
  };
  markSaved(o);
  o.scrollTop = 0;
  ($('.issues .focus a, .cx-ilist .focus a', o) || $('.issues .focus', o) || $('.btn.primary', o))?.focus({ preventScroll: true });
}

// ---------- the music library ----------
export async function musicLibrary(view, lib, lk, base) {
  base.view ||= 'home';
  if (!['title', 'artist', 'year', 'added'].includes(base.sort)) base.sort = 'artist';
  view.innerHTML = String(html`<div class="page music-lib"><div class="lib-head">
      ${libTitle(lib, lk)}<span class="count"></span>${backdrop.button(lib)}
      <div class="tabs-row">${[['home', 'Listen now'], ['albums', 'Albums'], ['artists', 'Artists'], ['songs', 'Songs'], ['playlists', 'Playlists']].map(([v, n]) => html`<button class="chip ${base.view === v ? 'on' : ''}" data-view="${v}">${n}</button>`)}</div>
      <select data-msort aria-label="Sort" ${base.view === 'albums' ? '' : raw('hidden')}>${[['artist', 'Artist'], ['title', 'A to Z'], ['year', 'Newest first'], ['added', 'Recently added']].map(([v, n]) => html`<option value="${v}" ${base.sort === v ? raw('selected') : ''}>${n}</option>`)}</select>
    </div><div class="chips"></div><div class="mbody"></div></div>`);
  const draw = async () => {
    const v = base.view, box = $('.mbody', view);
    box.onclick = null;
    if (v === 'home') {
      $('.count', view).textContent = ''; $('.chips', view).innerHTML = ''; $('[data-msort]', view).hidden = true;
      await musicHome(box, lib, syncArrows);
      return;
    }
    if (v === 'playlists') {
      const lists = await api('GET', '/api/playlists');
      if (!box.isConnected) return;
      $('.count', view).textContent = plural(lists.length, 'playlist'); $('.chips', view).innerHTML = ''; $('[data-msort]', view).hidden = true;
      box.innerHTML = String(html`<div class="grid squares pl-grid"><a class="card square pl-card" href="#/playlist/liked"><div class="art"><div class="pl-art liked-art"><span>${HEART}</span></div>
          <div class="label">Liked songs<small>Every song with a heart</small></div></div></a>${lists.map((p) => html`<a class="card square pl-card" href="#/playlist/${p.id}"><div class="art"><div class="pl-art n${p.art.length}">${p.art.length ? p.art.map((a) => html`<img src="${a}" alt="" loading="lazy">`) : html`<span>♪</span>`}</div>
          <div class="label">${p.name}<small>${plural(p.count, 'song')}</small></div></div></a>`)}
        <button class="card square pl-card pl-make" data-newpl><div class="art"><div class="pl-art"><span>+</span></div><div class="label">New playlist<small>Start an empty one</small></div></div></button></div>`);
      return;
    }
    const q = v === 'albums' ? `&sort=${base.sort}&genre=${encodeURIComponent(base.genre || '')}` : v === 'artists' ? '&sort=title' : '';
    const d = await api('GET', `/api/library/${lib.id}?view=${v}&limit=${v === 'songs' ? 500 : 200}${q}`);
    if (!box.isConnected) return;
    $('.count', view).textContent = v === 'albums' ? plural(d.total, 'album') : v === 'artists' ? plural(d.total, 'artist') : plural(d.total, 'song');
    $('.chips', view).innerHTML = v === 'albums' && d.genres.length ? String(html`<button class="chip ${base.genre ? '' : 'on'}" data-mgenre="">All</button>${d.genres.map((g) => html`<button class="chip ${base.genre === g ? 'on' : ''}" data-mgenre="${g}">${g}</button>`)}`) : '';
    $('[data-msort]', view).hidden = v !== 'albums';
    if (!d.total) { box.innerHTML = '<div class="empty"><p>No music here yet. If you just added this library, the first scan may still be running.</p></div>'; return; }
    if (v === 'songs') {
      box.tracks = d.items;
      box.innerHTML = String(html`<div class="actions song-actions"><button class="btn primary" data-allsongs>${icons.play} Play all</button><button class="btn" data-allshuffle>${icons.shuffle} Shuffle all</button>
        ${d.total > d.items.length ? html`<span class="muted">Showing the first ${d.items.length}</span>` : ''}</div>${trackList(d.items, { showAlbum: true })}`);
    } else box.innerHTML = String(html`<div class="grid squares">${d.items.map((x) => cardHtml(x))}</div>`);
  };
  view.querySelector('.music-lib').addEventListener('click', (e) => {
    const t = e.target;
    const tab = t.closest('[data-view]');
    if (tab) { base.view = tab.dataset.view; base.genre = ''; for (const b of $$('[data-view]', view)) b.classList.toggle('on', b === tab); draw(); return; }
    const g = t.closest('[data-mgenre]');
    if (g) { base.genre = g.dataset.mgenre; draw(); return; }
    const box = $('.mbody', view);
    const tm = t.closest('[data-tmenu]');
    if (tm && box.tracks) { music.trackMenu(tm, box.tracks[+tm.dataset.tmenu], { list: box.tracks }); return; }
    const tr = t.closest('[data-track]');
    if (tr && box.tracks) { music.play(box.tracks, +tr.dataset.track, { source: lib.name }); return; }
    if (t.closest('[data-newpl]')) {
      const name = prompt('Name the playlist');
      if (name?.trim()) api('POST', '/api/playlists', { name: name.trim() }).then((p) => { location.hash = `#/playlist/${p.id}`; }, (err) => toast(err.message));
      return;
    }
    if (t.closest('[data-allsongs]')) music.play(box.tracks, 0, { shuffle: false, source: lib.name });
    if (t.closest('[data-allshuffle]')) music.play(box.tracks, 0, { shuffle: true, source: lib.name });
  });
  $('[data-msort]', view).onchange = (e) => { base.sort = e.target.value; draw(); };
  await draw();
}
