// Studio → Pictures and videos: every picture and video on HallFlix in one place, with the file each spot uses now.
// Changes wait for Save, then go to where that spot has always been kept (the look, a library, or a profile), so the
// other Studio pages show the same thing.
import { $, $$, api, html, raw, toast } from '/js/core.js';

const isVideo = (u) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(u || '');
const clone = (o) => JSON.parse(JSON.stringify(o));
const get = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
const set = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); let x = o; for (const k of ks) x = x[k] && typeof x[k] === 'object' ? x[k] : (x[k] = {}); x[last] = v; };
const mb = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`);
/** A small copy of an uploaded picture that keeps thumbnails quick; anything else as it is. */
const small = (u) => (/^\/uploads\/[\w-]+\.(jpe?g|png|webp)$/i.test(u) ? `${u}?w=320` : u);

/** Every spot, in groups. `kind`: what it takes (image, video or both). */
function spots(L, people) {
  const t = (path, name, where, kind = 'image', opt = {}) => ({ key: `theme:${path}`, path, name, where, kind, ...opt });
  const l = (lib, path, name, where, kind = 'image', opt = {}) => ({ key: `lib-${lib.id}:${path}`, lib: lib.id, path, name, where, kind, ...opt });
  return [
    { id: 'site', name: 'Site', note: 'Your logo and the main background.', items: [
      t('logo.image', 'Site logo', 'Top of every page', 'image', { fit: true }), t('logo.favicon', 'Browser tab icon', 'A small square picture', 'image', { fit: true }),
      t('background.image', 'Home background', 'Behind the whole site', 'both'), t('splash.image', 'Loading screen', 'Empty shows your logo', 'image', { fit: true })] },
    { id: 'signin', name: 'Title screen and sign-in', note: 'In the order people see them.', href: '#signin', link: 'Sign-in settings', items: [
      t('login.start.image', 'Title screen background', 'Behind the START button', 'both'), t('login.start.logo', 'Title screen logo', 'Empty shows the site logo', 'image', { fit: true }),
      t('login.start.video', 'Video after START', 'Plays once, before sign-in', 'video'), t('login.image', 'Sign-in background', 'Behind the profiles', 'both'),
      t('login.logo', 'Sign-in logo', 'Empty shows the site logo', 'image', { fit: true }), t('splash.video', 'Shared welcome video', 'For profiles with no intro of their own', 'video')],
    more: [t('login.arena.titleImage', 'Picture instead of the title', 'Character select', 'image', { fit: true }), t('login.arena.emblem', 'Emblem', 'The star on the chosen tile', 'image', { fit: true }),
      t('login.arena.headerImage', 'Title bar plate', 'Character select', 'image', { fit: true }), t('login.arena.barImage', 'Bottom bar plate', 'Character select', 'image', { fit: true }),
      t('login.arena.portraitFrame', 'Close-up frame', 'Leave the middle see-through', 'image', { fit: true })] },
    ...people.map((p) => ({ id: `p${p.id}`, person: true, name: p.name, href: '#signin', link: 'Position and zoom', items: [
      { key: `avatar:${p.id}`, avatar: p.id, name: 'Profile picture', where: 'The small icon', kind: 'image', now: p.avatar || '', keep: true },
      t(`login.arena.cast.${p.id}.full`, 'Full-length art', 'A see-through cut-out works best', 'image', { fit: true }), t(`login.arena.cast.${p.id}.portrait`, 'Close-up', 'A wide picture of the face'),
      t(`login.arena.cast.${p.id}.tile`, 'Tile', 'The small picture in the grid'), t(`splash.profiles.${p.id}.video`, 'Intro video', 'Plays after they sign in', 'video')] })),
    ...L.libraries.map((x) => ({ id: `l${x.id}`, library: true, name: x.name, href: `#look/lib-${x.id}`, link: 'Library look', items: [
      l(x, 'logo', 'Logo', 'Shown instead of the name', 'image', { fit: true }), l(x, 'tileBackground', 'Home tile', 'The tile on the home page', 'both'),
      l(x, 'tileVideo', 'Home tile video', 'Plays when pointed at', 'video'), l(x, 'background', 'Page background', 'Behind this library’s page', 'both')] })),
  ];
}

export async function picturesPage(main, k) {
  let L, people, ups, groups, filter = 'all', shown = 48;
  const staged = new Map(); // spot key → new address ('' clears it)
  const load = async () => {
    [L, people, ups] = await Promise.all([api('GET', '/api/studio/look'), api('GET', '/api/studio/profiles'), api('GET', '/api/studio/uploads').then((x) => x.files)]);
    groups = spots(L, people);
  };
  const all = () => groups.flatMap((g) => [...g.items, ...(g.more || [])].map((s) => ({ ...s, group: g.name })));
  const saved = (s) => (s.avatar ? s.now : s.lib ? get(L.libraries.find((x) => x.id === s.lib)?.look, s.path) : get(L.theme, s.path) ?? get(L.defaults, s.path)) || '';
  const now = (s) => (staged.has(s.key) ? staged.get(s.key) : saved(s));
  const sizeOf = (u) => ups.find((x) => x.url === u)?.size || 0;
  // A device or season with its own picture for this spot wins there, so say so instead of leaving people guessing.
  const season = () => L.seasons.find((x) => x.name === L.active);
  const elsewhere = (s) => (s.avatar || s.lib ? [] : [...[['tv', 'TVs use their own'], ['phone', 'Phones use their own']].filter(([d]) => get(L.theme.devices?.[d], s.path)).map(([, n]) => n),
    ...(get(season()?.look?.theme, s.path) ? [`${L.active} is showing its own`] : [])]);

  const thumb = (u, fit) => (!u ? html`<span class="mp-none">Empty</span>` : isVideo(u) ? html`<video data-lazy="${u}" muted playsinline preload="none"></video><i class="mp-vid" data-vplay title="Play or pause"></i>`
    : html`<img src="${small(u)}" alt="" loading="lazy" class="${fit ? 'fit' : ''}">`);
  const card = (s) => {
    const u = now(s), n = sizeOf(u), heavy = n > (isVideo(u) ? 12e6 : 3e6);
    return html`<div class="mp-card ${staged.has(s.key) ? 'changed' : ''}" data-spot="${s.key}">
      <button class="mp-pic" data-vbox data-choose aria-label="Change ${s.name}">${thumb(u, s.fit)}</button>
      <div class="mp-t"><b>${s.name}</b><small>${s.where}</small>
        ${staged.has(s.key) ? html`<span class="pill live">Not saved yet</span>` : ''}${heavy ? html`<span class="pill warn" title="Big files make the page slow to open, most of all on a Fire TV">${mb(n)}: large, may load slowly</span>` : ''}
        ${elsewhere(s).map((x) => html`<span class="pill">${x}</span>`)}</div>
      <div class="mp-b"><button class="btn sm" data-choose>${u ? 'Replace' : 'Add'}</button>${staged.has(s.key) ? html`<button class="btn sm" data-revert>Undo</button>` : u && !s.keep ? html`<button class="btn sm danger" data-empty title="Remove" aria-label="Remove ${s.name}">✕</button>` : ''}</div></div>`;
  };
  const group = (g) => html`<div class="card" id="mp-${g.id}"><div class="mp-h"><h2>${g.name}</h2>${g.href ? html`<a class="btn sm" href="${g.href}">${g.link}</a>` : ''}</div>
    ${g.note ? html`<p class="muted small">${g.note}</p>` : ''}<div class="mp-grid">${g.items.map(card)}</div>
    ${g.more ? html`<details ${g.more.some(now) ? 'open' : ''}><summary>Frame and plate pictures (rarely needed)</summary><div class="mp-grid">${g.more.map(card)}</div></details>` : ''}</div>`;
  const FILTERS = [['all', 'Everything'], ['site', 'Site'], ['signin', 'Title and sign-in'], ['people', 'Characters'], ['libraries', 'Libraries'], ['uploads', 'My uploads']];
  const visible = () => groups.filter((g) => filter === 'all' || g.id === filter || (filter === 'people' && g.person) || (filter === 'libraries' && g.library));
  const upCard = () => html`<div class="card" id="mp-uploads"><h2>My uploads <span class="pill">${ups.length}</span></h2>
    <p class="muted small">Everything uploaded in the Studio. Add several at once, then click one to choose where it goes.</p>
    <label class="drop"><input type="file" accept="image/*,video/mp4,video/webm" multiple hidden data-many><b>Drop pictures and videos here, or click to choose</b><span class="muted small">They’re kept here until you put them somewhere.</span></label>
    <div class="mp-ups">${ups.slice(0, shown).map((u) => html`<button class="mp-up" data-vbox data-up-use="${u.url}" title="${mb(u.size)}">${thumb(u.url, true)}<small>${mb(u.size)}${u.used ? ' · In use' : ''}</small></button>`)}</div>
    ${ups.length > shown ? html`<button class="btn sm" data-more>Show ${Math.min(48, ups.length - shown)} more</button>` : ''}</div>`;
  const draw = () => {
    main.innerHTML = String(html`${k.head('Pictures and videos', 'Every picture and video on HallFlix. Click one to replace it, or drop a file on it. Nothing goes live until you save.')}
      <div class="tabs mp-tabs">${FILTERS.map(([id, n]) => html`<button data-mpf="${id}" class="${filter === id ? 'on' : ''}">${n}</button>`)}</div>
      ${visible().map(group)}
      ${['all', 'uploads'].includes(filter) ? upCard() : ''}
      ${filter === 'all' ? html`<div class="card"><h2>Kept on their own pages</h2><p class="muted small">These have tools of their own, such as matching, schedules and searching online.</p>
        <div class="tools"><a class="btn sm" href="#artwork">Posters and title artwork</a><a class="btn sm" href="#look" data-page="look" data-jumpcard="Ident before a feature">Idents</a><a class="btn sm" href="#prerolls/clips">Pre-roll clips</a><a class="btn sm" href="#seasons">Holiday pictures</a><a class="btn sm" href="#collections">Collection art</a></div></div>` : ''}
      <div class="savebar"><button class="btn primary" data-save ${staged.size ? '' : raw('disabled')}>${staged.size ? `Save ${staged.size} change${staged.size > 1 ? 's' : ''}` : 'Save and go live'}</button><button class="btn" data-undo ${staged.size ? '' : raw('disabled')}>Undo changes</button></div>`);
  };
  const redraw = () => { const y = main.scrollTop, open = $$('details', main).map((d) => d.open); draw(); $$('details', main).forEach((d, i) => { if (open[i]) d.open = true; }); main.scrollTop = y; };
  const stage = (s, url) => {
    if (url === saved(s)) staged.delete(s.key); else staged.set(s.key, url);
    k.touch(); redraw();
  };
  const fits = (s, name) => (isVideo(name) ? s.kind !== 'image' : s.kind !== 'video');
  const wants = (s) => ({ image: 'a picture', video: 'an MP4 or WebM video', both: 'a picture or video' })[s.kind];
  const send = async (files) => {
    const out = [];
    toast(files.length > 1 ? `Uploading ${files.length} files…` : 'Uploading…', 2000);
    for (const f of files) {
      const res = await fetch(`/api/studio/upload?name=${encodeURIComponent(f.name || 'pasted.png')}`, { method: 'POST', body: f, credentials: 'same-origin' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${f.name}: ${d.error || 'the upload failed'}`);
      ups = [{ url: d.url, video: isVideo(d.url), size: f.size, at: Date.now(), used: !!ups.find((x) => x.url === d.url)?.used }, ...ups.filter((x) => x.url !== d.url)];
      out.push(d.url);
    }
    return out;
  };
  const sendTo = async (s, file) => {
    if (!file) return;
    if (!fits(s, file.name)) { toast(`${s.name} needs ${wants(s)}`, 3500); return; }
    const [url] = await send([file]); stage(s, url);
  };

  /** One window for every spot: a new file, one uploaded before, a file on the NAS, or a link. */
  function choose(s) {
    const list = ups.filter((u) => fits(s, u.url));
    const accept = { image: 'image/*', video: 'video/mp4,video/webm', both: 'image/*,video/mp4,video/webm' }[s.kind];
    const d = k.dialog(`${s.group}: ${s.name}`, html`<label class="drop"><input type="file" accept="${accept}" hidden data-one><b>Upload ${wants(s)}</b><span class="muted small">Drop it here, or click to choose</span></label>
      <div class="imgrow" style="margin:12px 0">${s.kind === 'video' ? '' : html`<button class="btn sm" data-nas>From NAS</button>`}<input type="text" data-link placeholder="or paste a link: https://…" autocomplete="off"><button class="btn sm" data-uselink>Use link</button></div>
      <h3 class="sub">Uploaded before</h3>${list.length ? html`<div class="mp-ups pickable">${list.slice(0, 120).map((u) => html`<button class="mp-up ${u.url === now(s) ? 'on' : ''}" data-vbox data-old="${u.url}">${thumb(u.url, true)}<small>${mb(u.size)}</small></button>`)}</div>` : html`<p class="muted small">Nothing yet.</p>`}`, { ok: '', wide: true });
    const zone = $('.drop', d.el), take = async (f) => { try { d.close(); await sendTo(s, f); } catch (e) { k.fail(e); } };
    $('[data-one]', d.el).onchange = (e) => take(e.target.files[0]);
    zone.ondragover = (e) => { e.preventDefault(); zone.classList.add('over'); }; zone.ondragleave = () => zone.classList.remove('over');
    zone.ondrop = (e) => { e.preventDefault(); take(e.dataTransfer.files[0]); };
    d.el.onclick = async (e) => {
      const old = e.target.closest('[data-old]');
      if (old) { d.close(); stage(s, old.dataset.old); }
      if (e.target.closest('[data-uselink]')) { const u = $('[data-link]', d.el).value.trim(); if (!/^(https?:\/\/|\/)/.test(u)) { toast('Paste an address that starts with https://'); return; } d.close(); stage(s, u); }
      if (e.target.closest('[data-nas]')) { const f = await k.browse({ files: 'images' }); if (f) try { stage(s, (await api('POST', '/api/studio/pick', { path: f })).url); } catch (err) { k.fail(err); } }
    };
  }
  /** Start from an upload instead: which spot should show it? */
  function place(url) {
    const list = all().filter((s) => fits(s, url)), byGroup = [...new Set(list.map((s) => s.group))];
    k.dialog('Use this for…', html`<div class="mp-big" data-vbox>${thumb(url, true)}</div><label class="f"><span>Where it goes</span><select data-where>${byGroup.map((g) => html`<optgroup label="${g}">${list.filter((s) => s.group === g).map((s) => html`<option value="${s.key}">${g}: ${s.name}</option>`)}</optgroup>`)}</select></label>`,
      { ok: 'Use it', onOk: (el) => { stage(list.find((s) => s.key === $('[data-where]', el).value), url); toast('Ready. Press Save to make it live.'); } });
  }
  const save = async () => {
    const list = all().filter((s) => staged.has(s.key));
    // Read the look again first, so only these spots change even if it was edited on another page meanwhile.
    const fresh = await api('GET', '/api/studio/look');
    const looks = list.filter((s) => !s.avatar && !s.lib), libs = [...new Set(list.filter((s) => s.lib).map((s) => s.lib))];
    if (looks.length) {
      const theme = clone(fresh.theme || {});
      for (const s of looks) set(theme, s.path, staged.get(s.key));
      await api('PUT', '/api/studio/theme', { theme, label: 'Pictures and videos' });
      for (const s of looks) staged.delete(s.key);
    }
    for (const id of libs) {
      const look = clone(fresh.libraries.find((x) => x.id === id)?.look || {}), mine = list.filter((s) => s.lib === id);
      for (const s of mine) set(look, s.path, staged.get(s.key));
      await api('PUT', `/api/studio/libraries/${id}`, { look });
      for (const s of mine) staged.delete(s.key);
    }
    for (const s of list.filter((x) => x.avatar)) {
      const pic = await fetch(staged.get(s.key), { credentials: 'same-origin' }).catch(() => null);
      if (!pic?.ok) throw new Error('That profile picture couldn’t be read. Upload it instead of using a link.');
      const res = await fetch(`/api/profiles/${s.avatar}/avatar`, { method: 'POST', body: await pic.blob(), credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The profile picture could not be saved');
      staged.delete(s.key);
    }
  };

  main.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const spot = b.closest('[data-spot]'), s = spot && all().find((x) => x.key === spot.dataset.spot);
    if (b.matches('[data-mpf]')) { filter = b.dataset.mpf; redraw(); main.scrollTop = 0; }
    else if (b.matches('[data-choose]')) choose(s);
    else if (b.matches('[data-empty]')) stage(s, '');
    else if (b.matches('[data-revert]')) stage(s, saved(s));
    else if (b.matches('[data-up-use]')) place(b.dataset.upUse);
    else if (b.matches('[data-more]')) { shown += 48; redraw(); }
    else if (b.matches('[data-undo]')) { staged.clear(); redraw(); }
    else if (b.matches('[data-save]')) {
      b.disabled = true;
      try { await save(); toast('Saved. It’s live now.'); } catch (err) { k.fail(err); }
      try { await load(); } catch (err) { k.fail(err); }
      redraw(); if (staged.size) k.touch(); // anything that didn't save is still waiting
    }
  });
  main.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-many]') || !e.target.files.length) return;
    try { await send([...e.target.files]); toast('Uploaded. Click one to choose where it goes.', 3000); } catch (err) { k.fail(err); }
    redraw();
  });
  const zoneOf = (e) => e.target.closest?.('[data-spot], .drop');
  main.addEventListener('dragover', (e) => { e.preventDefault(); const z = zoneOf(e); for (const x of $$('.over', main)) if (x !== z) x.classList.remove('over'); z?.classList.add('over'); });
  main.addEventListener('drop', async (e) => {
    e.preventDefault(); const z = zoneOf(e); for (const x of $$('.over', main)) x.classList.remove('over');
    const files = [...e.dataTransfer.files]; if (!z || !files.length) return;
    try { if (z.dataset.spot) await sendTo(all().find((s) => s.key === z.dataset.spot), files[0]); else { await send(files); redraw(); } } catch (err) { k.fail(err); redraw(); }
  });
  await load(); draw();
}
