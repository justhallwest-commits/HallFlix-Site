// Optional presentation and interactions for the Signature preset.
import { $, $$, html, themeNow, state, logoUrl, avatarStyle } from './core.js';

export const active = () => themeNow()?.preset === 'hallflix-signature';
export const settings = () => themeNow()?.signature || {};

const groups = {
  movie: 'Movies', show: 'TV shows', episode: 'Episodes', album: 'Albums',
  artist: 'Artists', book: 'Books', comic: 'Comics', series: 'Comic series',
};
const suggestions = ['Funny movies from the 90s', 'Movies under 90 minutes', 'Science fiction', 'Documentaries'];
export function discover(view, term, data, card) {
  const items = data?.items || [];
  const kinds = [...new Set(items.map(x => x.kind))];
  view.innerHTML = String(html`<section class="page sig-search">
    <div class="lib-head"><h1>${term ? 'Results for “' + term + '”' : 'Discover'}</h1></div>
    ${data?.understood?.length ? html`<p class="understood">Showing ${data.understood.map(v => html`<span class="chip on">${v}</span>`)}</p>` : ''}
    ${items.length ? html`<div class="sig-filters" role="group" aria-label="Filter results">
      ${['', ...kinds].map(k => html`<button data-kind="${k}" aria-pressed="${String(!k)}">${groups[k] || k || 'All'} · ${k ? items.filter(i => i.kind === k).length : items.length}</button>`)}
      </div><div class="grid"></div>` : html`
      <p>${term ? 'No matches. Try a different search.' : 'Find a title, person or genre, or describe what you want to watch.'}</p>
      <div class="sig-filters">${suggestions.map(q => html`<a href="#/search/${encodeURIComponent(q)}">${q}</a>`)}</div>
      <h2>Your libraries</h2><div class="sig-filters">${state.libraries.map(l => html`<a href="#/library/${l.id}">${l.name}</a>`)}</div>`}
  </section>`);
  if (!items.length) return;
  const buttons = $$('.sig-filters button', view);
  const render = k => {
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === k)));
    $('.grid', view).innerHTML = String(html`${items.filter(x => !k || x.kind === k).map(x => card(x))}`);
  };
  buttons.forEach(b => b.onclick = () => render(b.dataset.kind));
  render('');
}

// Delay skeletons so cached pages never flash a placeholder.
export function loading(view) {
  if (!active() || !view) return () => {};
  const panel = document.createElement('div');
  panel.className = 'sig-loading';
  panel.setAttribute('role', 'status');
  panel.setAttribute('aria-label', 'Loading library');
  panel.innerHTML = '<i></i>'.repeat(7);
  const timer = setTimeout(() => view.append(panel), 180);
  return () => { clearTimeout(timer); panel.remove(); };
}

export function welcome() {
  if (!active() || !settings().intro || state.preview || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const p = state.profile;
  if (!p || location.hash && location.hash !== '#/') return;
  try {
    const key = 'hf_intro_' + p.id;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch { return; }
  const intro = document.createElement('button');
  intro.className = 'sig-intro';
  intro.setAttribute('aria-label', 'Dismiss welcome');
  intro.innerHTML = String(html`<img src="${logoUrl()}" alt=""><span class="avatar" style="${avatarStyle(p)}">${p.avatar ? html`<img src="${p.avatar}" alt="">` : p.name[0]}</span>
    <strong>Welcome, ${p.name}</strong>`);
  intro.onclick = () => intro.remove();
  document.body.append(intro);
  setTimeout(() => intro.remove(), 1550);
}

export function details(o, d, pct) {
  if (!active()) return;
  const sheet = $('.sheet', o);
  const show = d.kind === 'show';
  const progress = Math.round(pct);
  const pane = $('.cols', sheet);
  pane.insertAdjacentHTML('beforebegin', String(html`<div class="sig-tools">
    ${pct > 0 ? html`<span class="sig-resume"><progress max="100" value="${pct}"></progress>${progress}% ${show ? 'of episode' : 'watched'}</span>` : ''}
    ${show ? html`<button data-safe aria-pressed="false">Hide spoilers</button>` : ''}
    ${$('.cast', sheet) ? html`<button data-jump=".cast">Cast &amp; crew ↓</button>` : ''}
    <button data-jump=".stabs">${show ? 'Episodes' : 'More details'} ↓</button>
  </div>`));
  for (const b of $$('[data-jump]', sheet)) b.onclick = () => {
    const target = $(b.dataset.jump, sheet);
    if (b.dataset.jump === '.stabs') {
      const tab = $(show ? '[data-stab="episodes"]' : '[data-stab="details"]', sheet);
      tab?.click();
    }
    target.scrollIntoView({block:'start'});
    $('.on, a, button',target)?.focus({preventScroll:true});
  };
  const safe = $('[data-safe]', sheet);
  if (!safe) return;
  const set = on => {
    sheet.classList.toggle('sig-safe', on);
    safe.setAttribute('aria-pressed', String(on));
    safe.textContent = on ? 'Show spoilers' : 'Hide spoilers';
  };
  set(!!settings().spoilers);
  safe.onclick = () => set(!sheet.classList.contains('sig-safe'));
}
