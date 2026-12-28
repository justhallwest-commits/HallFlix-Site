// "Find the right match": search TMDb for a movie or show and link it. Used on the title's page and in the Studio.
import { $, $$, api, html, raw, toast } from './core.js';

const WORDS = { title: 'name', sort_title: 'sorting name', overview: 'description', tagline: 'tagline', genres: 'genres', tags: 'tags', studios: 'studios', rating: 'parental rating', score: 'score', year: 'year', premiered: 'release date',
  poster: 'poster', backdrop: 'backdrop', logo: 'logo', thumb: 'wide picture' };
export const keptText = (keys) => { const w = [...new Set((keys || []).map((x) => WORDS[x]).filter(Boolean))]; return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1)}` : w[0] || ''; };

let open = false;
/** Open the box for one title. onDone() runs after its link changed. */
export async function findMatch(id, onDone) {
  if (open) return;
  open = true;
  const back = document.activeElement;
  let r; try { r = await api('GET', `/api/studio/match/${id}`); } catch (e) { open = false; toast(e.message, 4000); return; }
  const what = r.kind === 'show' ? 'show' : 'movie', box = document.createElement('div');
  box.className = 'mx';
  box.innerHTML = String(html`<div class="mx-panel" role="dialog" aria-modal="true" aria-labelledby="mx-h">
    <h2 id="mx-h">Find the right match<small>${r.file}</small></h2>
    <form class="mx-find"><input name="q" value="${r.q}" autocomplete="off" aria-label="Name, TMDb link or IMDb link" placeholder="Name, or a TMDb or IMDb link"><input name="year" value="${r.qyear || ''}" inputmode="numeric" maxlength="4" aria-label="Year" placeholder="Year"><button class="btn primary">Search</button></form>
    <div class="mx-list" aria-live="polite"></div>
    <p class="mx-err" role="alert" hidden></p>
    <div class="mx-foot"><p>${r.kept.length ? html`Your own ${keptText(r.kept)} ${new Set(r.kept).size > 1 || /s$/.test(keptText(r.kept)) ? 'stay' : 'stays'}. Everything else comes from the match.` : 'Its details and pictures come from the match. Anything you change afterwards stays yours.'}</p>
      <span>${r.noLink ? '' : html`<button type="button" class="btn" data-none>Don’t link this ${what}</button>`}<button type="button" class="btn" data-x>Close</button></span></div></div>`);
  const list = $('.mx-list', box), err = (t) => { const p = $('.mx-err', box); p.textContent = t || ''; p.hidden = !t; };
  const paint = (rows) => { list.innerHTML = String(rows.length ? html`${rows.map((x) => html`<button type="button" class="mx-row ${x.current ? 'on' : ''}" data-to="${x.tmdb_id}"><span class="mx-pic">${x.poster ? html`<img src="${x.poster}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>
    <span class="mx-t"><b>${x.title}${x.year ? html` <i>${x.year}</i>` : ''}</b>${x.original ? html`<small>${x.original}</small>` : ''}<span>${x.overview || 'No description'}</span></span><em>${x.current ? 'Linked now' : 'Use this'}</em></button>`)}`
    : html`<p class="mx-empty">Nothing found. Try fewer words, leave the year out, or paste the ${what}’s page address from themoviedb.org or imdb.com.</p>`); };
  const close = () => { box.remove(); open = false; removeEventListener('hashchange', close); if (back?.isConnected) back.focus({ preventScroll: true }); };
  const send = async (body, say) => {
    err(''); for (const b of $$('button', box)) b.disabled = true; list.classList.add('busy');
    try { const x = await api('POST', `/api/studio/match/${id}`, body); close(); toast(say(x), 3500); await onDone?.(x); }
    catch (e) { err(e.message); for (const b of $$('button', box)) b.disabled = false; list.classList.remove('busy'); }
  };
  $('form', box).onsubmit = async (e) => {
    e.preventDefault(); err(''); list.classList.add('busy');
    const f = e.target.elements;
    try { paint((await api('GET', `/api/studio/match/${id}?q=${encodeURIComponent(f.q.value)}&year=${encodeURIComponent(f.year.value)}`)).results); } catch (x) { err(x.message); }
    list.classList.remove('busy');
  };
  box.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === box || e.target.closest('[data-x]')) return close();
    const to = e.target.closest('[data-to]');
    if (to) return send({ tmdb_id: +to.dataset.to }, (x) => `Linked to ${x.to}`);
    if (e.target.closest('[data-none]')) return send({ none: true }, () => 'Left on its own. Scans won’t link it');
  });
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') { const all = $$('button, input', box).filter((x) => !x.disabled), edge = e.shiftKey ? all[0] : all.at(-1); if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0]).focus(); } }
  });
  addEventListener('hashchange', close);
  paint(r.results);
  document.body.append(box);
  (matchMedia('(hover: hover)').matches ? $('input', box) : $('[data-x]', box)).focus({ preventScroll: true });
}
