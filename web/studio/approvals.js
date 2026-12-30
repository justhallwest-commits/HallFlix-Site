// Studio → Approvals: titles from a scan wait here until an admin approves them. Nobody else sees a waiting title.
import { $, api, html, toast } from '/js/core.js';

const TABS = [['all', 'Everything'], ['movie', 'Movies'], ['show', 'TV shows'], ['episode', 'Episodes'], ['album', 'Albums'], ['track', 'Songs']];
const NAME = { movie: 'Movie', show: 'TV show', episode: 'Episode', album: 'Album', track: 'Song' };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export async function approvalsPage(main, k) {
  let A = null, filter = 'all', query = '';
  const sel = new Set(); // ids ticked in the list

  const detail = (p) => {
    const lib = p.library || '';
    if (p.kind === 'show') return `${plural(p.episodes, 'episode')} · ${lib}`;
    if (p.kind === 'album') return `${plural(p.tracks, 'song')} · ${lib}`;
    if (p.kind === 'episode') return `${p.show_title || 'Show'}${p.season_no != null ? ` · S${p.season_no}E${p.episode_no ?? '?'}` : ''} · ${lib}`;
    if (p.kind === 'track') return `${p.show_title || 'Album'} · ${lib}`;
    return `${p.year || 'No year'} · ${lib}`;
  };
  const shown = () => A.pending.filter((p) => (filter === 'all' || p.kind === filter)
    && (!query || [p.title, p.show_title].some((t) => String(t || '').toLowerCase().includes(query))));
  const load = async () => {
    A = await api('GET', '/api/studio/approvals');
    for (const id of [...sel]) if (!A.pending.some((p) => p.id === id)) sel.delete(id);
  };

  const tabs = () => html`<div class="tabs" role="tablist" aria-label="Kinds waiting">${TABS.map(([v, name]) => html`<button role="tab" data-kind="${v}" class="${filter === v ? 'on' : ''}" aria-selected="${filter === v}">${name} <span class="pill">${v === 'all' ? A.total : A.counts[v] || 0}</span></button>`)}</div>`;

  const bar = () => {
    const list = shown();
    return html`<div class="tools" style="flex-wrap:wrap">
      <button class="btn sm" data-selall ${list.length ? '' : 'disabled'}>Select all shown</button>
      <button class="btn sm" data-clear ${sel.size ? '' : 'disabled'}>Clear selection</button>
      <button class="btn sm primary" data-oksel ${sel.size ? '' : 'disabled'}>Approve selected (${sel.size})</button>
      <button class="btn sm primary" data-okshown ${list.length ? '' : 'disabled'}>Approve all shown (${list.length})</button>
      <button class="btn sm primary" data-okall ${A.total ? '' : 'disabled'}>Approve everything waiting (${A.total})</button></div>
      <p class="muted small" style="margin-top:6px">Approving a show or an album approves its episodes or songs too. Anything you approve goes live for everyone straight away.</p>`;
  };

  const row = (p) => html`<div class="row" data-row="${p.id}">
    <input type="checkbox" data-pick="${p.id}" ${sel.has(p.id) ? 'checked' : ''} aria-label="Select ${p.title}">
    ${p.poster ? html`<img src="${p.poster}" alt="" loading="lazy" style="width:44px;height:64px;object-fit:cover;border-radius:4px">` : html`<span style="width:44px;height:64px;display:inline-block;border-radius:4px;background:rgba(var(--text-rgb),.08)"></span>`}
    <div class="grow"><b>${p.title}</b><span>${NAME[p.kind]} · ${detail(p)} · added ${new Date(p.added_at).toLocaleDateString()}</span></div>
    <button class="btn sm primary" data-ok="${p.id}">Approve</button></div>`;

  const list = () => {
    const items = shown();
    if (!A.total) return html`<p class="muted">Nothing is waiting. New titles from a scan land here before anyone else can see them.</p>`;
    if (!items.length) return html`<p class="muted">Nothing matches this filter.</p>`;
    return html`${items.map(row)}`;
  };

  // Redraw the tabs, buttons and list. The search box is left alone so typing keeps its place.
  const refresh = () => {
    $('[data-tabs]', main).innerHTML = String(tabs());
    $('[data-bar]', main).innerHTML = String(bar());
    $('[data-list]', main).innerHTML = String(list());
  };

  const run = async (body, msg) => {
    try {
      const r = await api('POST', '/api/studio/approvals/approve', body);
      sel.clear();
      await load();
      refresh();
      toast(msg(r.approved));
    } catch (e) { k.fail(e); }
  };

  const draw = () => {
    main.innerHTML = String(html`${k.head('Approvals', 'Titles from a scan wait here until you approve them. Until then, only you can see them.')}
      <section class="card"><div class="row" style="align-items:center">
        <div class="grow"><b>Hold new titles until I approve them</b>
          <span>${A.required ? 'On: new titles stay hidden from everyone except admins until approved.' : 'Off: new titles go straight to everyone. Anything still waiting was released when this was turned off.'}</span></div>
        <label class="check"><input type="checkbox" data-required ${A.required ? 'checked' : ''}> ${A.required ? 'On' : 'Off'}</label></div></section>
      <section class="card">
        <div class="tools" style="margin-bottom:8px"><input type="search" data-q placeholder="Search the waiting titles" aria-label="Search the waiting titles" value="${query}" style="flex:1;min-width:200px"></div>
        <div data-tabs></div>
        <div data-bar></div>
        <div data-list style="margin-top:8px"></div>
      </section>`);
    refresh();
  };

  main.onclick = (e) => {
    const t = e.target.closest('[data-kind],[data-ok],[data-selall],[data-clear],[data-oksel],[data-okshown],[data-okall]');
    if (!t || t.disabled) return;
    if (t.hasAttribute('data-kind')) { filter = t.dataset.kind; refresh(); return; }
    if (t.hasAttribute('data-ok')) { run({ ids: [+t.dataset.ok] }, (n) => `Approved ${plural(n, 'item')}. It’s live now.`); return; }
    if (t.hasAttribute('data-selall')) { for (const p of shown()) sel.add(p.id); refresh(); return; }
    if (t.hasAttribute('data-clear')) { sel.clear(); refresh(); return; }
    if (t.hasAttribute('data-oksel')) { run({ ids: [...sel] }, (n) => `Approved ${plural(n, 'item')}. They’re live now.`); return; }
    if (t.hasAttribute('data-okshown')) {
      const ids = shown().map((p) => p.id);
      k.dialog(`Approve ${plural(ids.length, 'title')}?`, html`<p class="muted">${plural(ids.length, 'title')} shown with this filter and search go live for everyone straight away.</p>`,
        { ok: 'Approve', onOk: () => run({ ids }, (n) => `Approved ${plural(n, 'item')}. They’re live now.`) });
      return;
    }
    if (t.hasAttribute('data-okall')) {
      k.dialog(`Approve everything waiting?`, html`<p class="muted">All ${plural(A.total, 'waiting title')} go live for everyone straight away, including any hidden by the search or filter.</p>`,
        { ok: 'Approve all', danger: true, onOk: () => run({ all: true }, (n) => `Approved ${plural(n, 'item')}. They’re live now.`) });
    }
  };

  main.onchange = async (e) => {
    const c = e.target;
    if (c.matches('[data-pick]')) {
      const id = +c.dataset.pick;
      if (c.checked) sel.add(id); else sel.delete(id);
      refresh();
      return;
    }
    if (c.matches('[data-required]')) {
      const on = c.checked;
      if (!on && !confirm('Turn this off? Everything waiting will go live for everyone straight away.')) { c.checked = true; return; }
      try {
        const r = await api('PUT', '/api/studio/approvals/required', { required: on });
        await load();
        draw();
        toast(on ? 'New titles now wait for your approval.' : `Off. ${plural(r.released, 'waiting title')} released.`);
      } catch (err) { k.fail(err); }
    }
  };

  main.oninput = (e) => {
    if (!e.target.matches('[data-q]')) return;
    query = e.target.value.trim().toLowerCase();
    refresh();
  };

  await load();
  draw();
}
