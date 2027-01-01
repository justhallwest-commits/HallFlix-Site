// Studio → AniList: pick one of your movies or shows, find the anime on AniList, and fill its empty details.
// Only empty fields change; anything you wrote or locked stays as it is.
import { $, api, html, toast } from '/js/core.js';

const clip = (s, n = 160) => (s && s.length > n ? `${s.slice(0, n).trimEnd()}…` : s || '');

export async function anilistPage(main, k) {
  let mine = [], found = [], picked = null, chosen = null, busy = false;

  const listMine = () => (mine.length
    ? html`${mine.map((m) => html`<label class="row"><input type="radio" name="mine" data-pick-mine="${m.id}" ${picked?.id === m.id ? 'checked' : ''}>
        <div class="grow"><b>${m.title}</b><span>${m.kind === 'show' ? 'TV show' : 'Movie'}${m.year ? ` · ${m.year}` : ''} · ${m.library || ''}${m.anilist_id ? ' · already linked to AniList' : ''}</span></div></label>`)}`
    : html`<p class="muted">Search for a movie or TV show in your library.</p>`);

  const listFound = () => (found.length
    ? html`${found.map((a) => html`<label class="row"><input type="radio" name="found" data-pick-found="${a.anilist_id}" ${chosen?.anilist_id === a.anilist_id ? 'checked' : ''}>
        ${a.poster ? html`<img src="${a.poster}" alt="" loading="lazy" style="width:44px;height:64px;object-fit:cover;border-radius:4px">` : ''}
        <div class="grow"><b>${a.title}</b><span>${a.format || 'Anime'}${a.year ? ` · ${a.year}` : ''}${a.episodes ? ` · ${a.episodes} episodes` : ''}${a.score != null ? ` · score ${a.score}/10` : ''}</span>
        <span>${clip(a.overview)}</span></div></label>`)}`
    : html`<p class="muted">Search AniList for the anime you want to match.</p>`);

  const summary = () => (picked && chosen
    ? `Fill “${picked.title}” from “${chosen.title}”. Only its empty fields are filled.`
    : picked ? 'Now choose the AniList match.' : 'Choose one of your titles and one AniList match to continue.');

  const refresh = () => {
    $('[data-mine]', main).innerHTML = String(listMine());
    $('[data-found]', main).innerHTML = String(listFound());
    $('[data-summary]', main).textContent = summary();
    $('[data-fill]', main).disabled = !(picked && chosen) || busy;
  };

  const draw = () => {
    main.innerHTML = String(html`${k.head('AniList', 'Find an anime on AniList and fill the empty details of one of your movies or shows. Anything you already wrote, and anything locked, stays as it is.')}
      <section class="card"><h3>1. Your title</h3>
        <div class="tools"><input type="search" data-myq placeholder="Search your movies and shows" aria-label="Search your movies and shows" style="flex:1"><button class="btn sm" data-mysearch>Search</button></div>
        <div data-mine></div></section>
      <section class="card"><h3>2. AniList match</h3>
        <div class="tools"><input type="search" data-aq placeholder="Anime name" aria-label="Anime name" style="flex:1"><input type="number" data-ay placeholder="Year" aria-label="Year" style="width:90px"><button class="btn sm" data-asearch>Search</button></div>
        <div data-found></div></section>
      <section class="card"><p class="muted" data-summary></p><button class="btn primary" data-fill disabled>Fill empty fields</button></section>`);
    refresh();
  };

  const searchMine = async () => {
    const text = $('[data-myq]', main).value.trim();
    if (!text) { mine = []; refresh(); return; }
    try {
      const r = await api('POST', '/api/studio/meta/search', { q: text, kinds: 'movie,show', limit: 30 });
      mine = (r.items || []).map((i) => ({ id: i.id, kind: i.kind, title: i.title, year: i.year, library: i.library, anilist_id: i.anilist_id }));
      refresh();
    } catch (e) { k.fail(e); }
  };

  const searchAnilist = async () => {
    const text = $('[data-aq]', main).value.trim();
    const year = $('[data-ay]', main).value.trim();
    if (!text) { found = []; refresh(); return; }
    try {
      const qs = new URLSearchParams({ q: text, ...(year ? { year } : {}) });
      found = (await api('GET', `/api/studio/anilist/search?${qs}`)).results || [];
      refresh();
    } catch (e) { k.fail(e); }
  };

  main.onclick = async (e) => {
    const t = e.target.closest('[data-mysearch],[data-asearch],[data-fill]');
    if (!t || t.disabled) return;
    if (t.hasAttribute('data-mysearch')) return searchMine();
    if (t.hasAttribute('data-asearch')) return searchAnilist();
    if (!picked || !chosen) return;
    busy = true; refresh();
    try {
      const r = await api('POST', '/api/studio/anilist/fill', { itemId: picked.id, anilistId: chosen.anilist_id });
      toast(r.changed ? `Filled “${picked.title}” from AniList.` : `Nothing was empty on “${picked.title}”, so nothing changed.`);
      picked.anilist_id = r.anilist_id;
      mine = mine.map((m) => (m.id === picked.id ? { ...m, anilist_id: r.anilist_id } : m));
    } catch (err) { k.fail(err); }
    finally { busy = false; refresh(); }
  };

  main.onchange = (e) => {
    const c = e.target;
    if (c.matches('[data-pick-mine]')) { picked = mine.find((m) => m.id === +c.dataset.pickMine) || null; refresh(); }
    else if (c.matches('[data-pick-found]')) { chosen = found.find((a) => a.anilist_id === +c.dataset.pickFound) || null; refresh(); }
  };

  main.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    if (e.target.matches('[data-myq]')) searchMine();
    if (e.target.matches('[data-aq],[data-ay]')) searchAnilist();
  };

  draw();
}
