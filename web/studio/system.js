// Studio → Devices and Studio → Health.

const VIA = { tailscale: ['Tailscale', 'Straight from the NAS, through Tailscale (fastest)'], internet: ['Internet', 'Through new.hallflix.net and Cloudflare'], home: ['Home network', 'On the home network'], direct: ['Direct', 'Straight to the server'] };
const ICON = { tv: '📺', phone: '📱', tablet: '📱', computer: '💻', other: '🌐' };

function ago(t) {
  const s = (Date.now() - new Date(t)) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 14) return `${Math.round(s / 86400)} days ago`;
  return new Date(t).toLocaleDateString();
}
const size = (b) => { if (!Number.isFinite(b)) return '—'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; } return `${b.toFixed(b >= 100 || i === 0 ? 0 : 1)} ${u[i]}`; };

export async function devicesPage(main, { html, api, toast, fail, confirmBox }) {
  main.className = '';
  let filter = '', who = '', d = { devices: [] };
  const picked = new Set(); // device ids ticked for signing out together
  const STALE = 30 * 864e5;
  const stale = (x) => Date.now() - new Date(x.seen) > STALE;
  const shown = () => d.devices.filter((x) => (!filter || x.kind === filter || (filter === 'phone' && x.kind === 'tablet')) && (!who || String(x.profileId) === who));
  const others = (list) => list.filter((x) => !x.current);
  async function load() {
    try { d = await api('GET', '/api/studio/devices'); } catch (e) { fail(e); return false; }
    const ids = new Set(d.devices.map((x) => x.id));
    for (const id of [...picked]) if (!ids.has(id)) picked.delete(id); // signed out elsewhere meanwhile
    return true;
  }
  function draw() {
    const list = shown(), choosable = others(list);
    const counts = d.devices.reduce((a, x) => { a[x.kind === 'tablet' ? 'phone' : x.kind] = (a[x.kind === 'tablet' ? 'phone' : x.kind] || 0) + 1; return a; }, {});
    const profiles = [...new Map(d.devices.map((x) => [x.profileId, x.profile])).entries()].sort((a, b) => String(a[1]).localeCompare(b[1]));
    const nStale = others(d.devices).filter(stale).length, nOthers = others(d.devices).length;
    const allOn = choosable.length > 0 && choosable.every((x) => picked.has(x.id)), someOn = choosable.some((x) => picked.has(x.id));
    main.innerHTML = String(html`<div class="card"><h2>Devices</h2>
      <p class="muted small">Every phone, TV and browser signed in to HallFlix: what it is, which app version, how it connects, and when it was last used. Signing a device out makes it ask for the profile's password (or a phone sign-in) again. This browser is never signed out from here.</p>
      <div class="row-btns">${[['', `All (${d.devices.length})`], ['tv', `TVs (${counts.tv || 0})`], ['phone', `Phones and tablets (${counts.phone || 0})`], ['computer', `Computers (${counts.computer || 0})`]].map(([k, n]) => html`<button class="btn sm${filter === k ? ' primary' : ''}" data-filter="${k}">${n}</button>`)}
        <select data-who style="width:auto;margin-left:auto"><option value="">Every profile</option>${profiles.map(([id, name]) => html`<option value="${id}" ${String(id) === who ? 'selected' : ''}>${name}</option>`)}</select></div></div>
      <div class="card"><h2>Sign out several at once</h2>
        <p class="muted small">Tick devices in the list below, or pick a group here. Nothing is signed out until you confirm.</p>
        <div class="row-btns">
          <button class="btn sm" data-pick="stale" ${nStale ? '' : 'disabled'}>Not used in 30 days (${nStale})</button>
          ${who ? html`<button class="btn sm" data-pick="profile">Everything ${profiles.find(([id]) => String(id) === who)?.[1]} is signed in on (${others(d.devices).filter((x) => String(x.profileId) === who).length})</button>` : ''}
          <button class="btn sm" data-pick="shown" ${choosable.length ? '' : 'disabled'}>Everything in this list (${choosable.length})</button>
          <button class="btn sm danger" data-everywhere ${nOthers ? '' : 'disabled'}>Sign out everywhere except here (${nOthers})</button>
        </div></div>
      ${picked.size ? html`<div class="bulkbar"><b>${picked.size} device${picked.size === 1 ? '' : 's'} ticked</b><span class="muted small">${summary([...picked].map((id) => d.devices.find((x) => x.id === id)).filter(Boolean))}</span>
        <span class="grow"></span><button class="btn sm" data-clear>Untick all</button><button class="btn sm danger" data-bulk>Sign out ${picked.size}</button></div>` : ''}
      <div class="card"><table class="tbl devices"><thead><tr><th class="tick"><input type="checkbox" data-all title="Tick everything in this list" ${allOn ? 'checked' : ''} ${choosable.length ? '' : 'disabled'}></th><th></th><th>Device</th><th>Profile</th><th>App</th><th>Connects through</th><th>Last used</th><th>Signed in</th><th></th></tr></thead><tbody>
      ${list.map((x) => html`<tr class="${picked.has(x.id) ? 'picked' : ''}">
        <td class="tick">${x.current ? '' : html`<input type="checkbox" data-one="${x.id}" ${picked.has(x.id) ? 'checked' : ''} aria-label="Tick ${x.label}">`}</td>
        <td class="ico">${ICON[x.kind] || '🌐'}</td>
        <td><b>${x.label}</b>${x.current ? html` <span class="chip on">This browser</span>` : ''}${x.ip ? html`<br><small class="muted">${x.ip}</small>` : ''}</td>
        <td>${x.profile}</td>
        <td>${x.app ? html`${x.app}${d.newestApp && x.app !== d.newestApp ? html` <span class="chip warn" title="An older app: reinstall from /get/android">older</span>` : ''}` : html`<span class="muted">—</span>`}</td>
        <td>${x.via ? html`<span title="${VIA[x.via]?.[1] || ''}">${VIA[x.via]?.[0] || x.via}</span>` : html`<span class="muted">Not since this update</span>`}</td>
        <td>${ago(x.seen)}${stale(x) ? html` <span class="chip">idle</span>` : ''}</td><td class="muted">${ago(x.signedIn)}</td>
        <td>${x.current ? '' : html`<button class="btn sm danger" data-out="${x.id}">Sign out</button>`}</td></tr>`)}
      </tbody></table>${list.length ? '' : html`<p class="muted">No devices here.</p>`}</div>`);
    const all = main.querySelector('[data-all]');
    if (all) all.indeterminate = someOn && !allOn;
  }
  /** "2 TVs, 1 phone · Jus, Guest" */
  function summary(list) {
    const kinds = list.reduce((a, x) => { const k = { tv: 'TV', phone: 'phone', tablet: 'phone', computer: 'computer' }[x.kind] || 'browser'; a[k] = (a[k] || 0) + 1; return a; }, {});
    const names = [...new Set(list.map((x) => x.profile))];
    return `${Object.entries(kinds).map(([k, n]) => `${n} ${k}${n > 1 ? 's' : ''}`).join(', ')} · ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}`;
  }
  function signOut(list, title) {
    if (!list.length) return;
    confirmBox(title || `Sign out ${list.length} device${list.length === 1 ? '' : 's'}?`, `${summary(list)}. Each will need to sign in again to use HallFlix. This browser stays signed in.`, `Sign out ${list.length}`, async () => {
      try {
        const r = await api('POST', '/api/studio/devices/signout', { ids: list.map((x) => x.id) });
        toast(`Signed out ${r.signedOut} device${r.signedOut === 1 ? '' : 's'}`);
        for (const x of list) picked.delete(x.id);
        if (await load()) draw();
      } catch (err) { fail(err); }
    });
  }
  main.addEventListener('click', async (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { filter = f.dataset.filter; draw(); return; }
    const p = e.target.closest('[data-pick]');
    if (p) {
      const group = { stale: others(d.devices).filter(stale), profile: others(d.devices).filter((x) => String(x.profileId) === who), shown: others(shown()) }[p.dataset.pick];
      picked.clear(); for (const x of group) picked.add(x.id);
      draw(); return;
    }
    if (e.target.closest('[data-clear]')) { picked.clear(); draw(); return; }
    if (e.target.closest('[data-bulk]')) { signOut([...picked].map((id) => d.devices.find((x) => x.id === id)).filter(Boolean)); return; }
    if (e.target.closest('[data-everywhere]')) { signOut(others(d.devices), 'Sign out every other device?'); return; }
    const b = e.target.closest('[data-out]');
    if (!b) return;
    confirmBox('Sign this device out?', 'It will need to sign in again to use HallFlix.', 'Sign out', async () => {
      try { await api('POST', `/api/studio/devices/${b.dataset.out}/signout`); picked.delete(b.dataset.out); toast('Signed out'); if (await load()) draw(); } catch (err) { fail(err); }
    });
  });
  main.addEventListener('change', (e) => {
    if (e.target.matches('[data-who]')) { who = e.target.value; draw(); return; }
    if (e.target.matches('[data-one]')) { const id = e.target.dataset.one; if (e.target.checked) picked.add(id); else picked.delete(id); draw(); return; }
    if (e.target.matches('[data-all]')) { const on = e.target.checked; for (const x of others(shown())) { if (on) picked.add(x.id); else picked.delete(x.id); } draw(); }
  });
  if (await load()) draw();
}

/** What the last scan of each library left out, and why. */
function skippedReport(h, html) {
  const totals = h.scan.skippedTotals || {}, all = Object.values(totals).reduce((a, b) => a + b, 0);
  if (!all) return h.scan.finishedAt ? html`<p class="muted small">The last scan didn’t leave out any files.</p>` : '';
  const libs = h.libraries.filter((l) => totals[l.id]);
  return html`<details id="skipped" ${all <= 50 ? 'open' : ''}><summary>${all} file${all === 1 ? '' : 's'} or folder${all === 1 ? '' : 's'} left out of the last scan, and why</summary>
    ${libs.map((l) => {
      const rows = h.scan.skipped.filter((s) => s.libraryId === l.id);
      return html`<p style="margin-top:10px"><b>${l.name}</b> <span class="muted small">· ${totals[l.id]} left out${totals[l.id] > rows.length ? `, first ${rows.length} shown` : ''}</span></p>
        <table class="tbl small"><tbody>${rows.map((s) => html`<tr><td style="word-break:break-all">${s.path}</td><td class="muted">${s.reason}</td></tr>`)}</tbody></table>`;
    })}</details>`;
}

export async function healthPage(main, { html, api, fail }) {
  main.className = '';
  async function draw() {
    let h;
    main.querySelector('[data-again]')?.setAttribute('disabled', '');
    try { h = await api('GET', '/api/studio/health'); } catch (e) { fail(e); return; }
    const up = h.uptime > 86400 ? `${Math.floor(h.uptime / 86400)} days` : h.uptime > 3600 ? `${Math.floor(h.uptime / 3600)} hours` : `${Math.floor(h.uptime / 60)} minutes`;
    const okBadge = (ok, yes = 'Working', no = 'Problem') => html`<span class="chip ${ok ? 'on' : ok === null ? '' : 'bad'}">${ok ? yes : ok === null ? 'Not set' : no}</span>`;
    // Libraries on the same drive share a line.
    const drives = [];
    for (const d of h.disks) {
      const same = drives.find((x) => !d.error && !x.error && x.total === d.total && Math.abs(x.free - d.free) < 64 * 1024 * 1024);
      if (same) same.labels.push(d.label); else drives.push({ ...d, labels: [d.label] });
    }
    const problems = [
      ...h.addresses.filter((a) => a.ok === false).map((a) => `${a.url} isn’t answering`),
      ...(h.transcoder.ok ? [] : ['The transcoder isn’t answering, so videos that need converting won’t play']),
      ...drives.filter((d) => !d.error && d.free / d.total < 0.05).map((d) => `Less than 5% space left on the drive with ${d.labels.join(', ')}`),
      ...h.libraries.filter((l) => l.missing).map((l) => `${l.name}: its folder ${l.path} can’t be found`),
      ...(h.tmdb ? [] : ['No TMDB key, so new titles won’t get artwork and details (Studio → Settings)']),
    ];
    main.innerHTML = String(html`<div class="card"><h2>Health</h2>
      <p class="muted small">HallFlix ${h.version} · running for ${up} · using ${size(h.memory)} of memory · database ${size(h.database)}</p>
      ${problems.length ? html`<div class="health-bad">${problems.map((p) => html`<p>⚠️ ${p}</p>`)}</div>` : html`<p class="health-good">✅ Everything looks fine.</p>`}
      <div class="row-btns"><button class="btn sm" data-again>Check again</button></div></div>

      <div class="card"><h2>Addresses</h2><p class="muted small">Checked from the server itself. A phone or TV on another network may see it differently: the Tailscale address needs the Tailscale app on the device.</p>
        <table class="tbl"><tbody>${h.addresses.map((a) => html`<tr><td><b>${a.url}</b></td><td>${okBadge(a.ok, 'Answers', 'Not answering')}</td><td class="muted">${a.ok ? `${a.ms} ms` : a.error || (a.status ? `answered ${a.status}` : '')}</td></tr>`)}</tbody></table></div>

      <div class="card"><h2>Storage</h2><table class="tbl"><tbody>${drives.map((d) => {
        const used = d.error ? 0 : 1 - d.free / d.total;
        return html`<tr><td><b>${d.labels.join(', ')}</b><br><small class="muted">${d.path}</small></td>
          <td style="width:40%">${d.error ? html`<span class="chip bad">${d.error}</span>` : html`<div class="meter"><i style="width:${Math.round(used * 100)}%;${used > 0.95 ? 'background:#e5484d' : used > 0.85 ? 'background:#f5a524' : ''}"></i></div>`}</td>
          <td class="muted">${d.error ? '' : `${size(d.free)} free of ${size(d.total)}`}</td></tr>`;
      })}</tbody></table></div>

      <div class="card"><h2>Libraries and scanning</h2>
        <p class="muted small">${h.counts.movies} movies · ${h.counts.shows} shows (${h.counts.episodes} episodes) · ${h.counts.books} books and comics · ${h.counts.tracks} songs</p>
        ${h.scan.running ? html`<p>Scanning <b>${h.scan.library}</b>: ${h.scan.phase} ${h.scan.total ? `${h.scan.done} of ${h.scan.total}` : ''}</p>` : html`<p class="muted small">${h.scan.finishedAt ? `Last scan finished ${ago(h.scan.finishedAt)}.` : 'No scan since HallFlix started.'}</p>`}
        ${h.scan.errors.length ? html`<details><summary>${h.scan.errors.length} problem${h.scan.errors.length === 1 ? '' : 's'} in the last scan</summary><ul class="small">${h.scan.errors.map((e) => html`<li>${e}</li>`)}</ul></details>` : ''}
        ${skippedReport(h, html)}
        <table class="tbl"><tbody>${h.libraries.map((l) => html`<tr><td><b>${l.name}</b></td><td class="muted">${l.path}</td><td>${l.items} titles</td><td>${l.missing ? html`<span class="chip bad">Folder missing</span>` : ''}</td></tr>`)}</tbody></table></div>

      <div class="card"><h2>Transcoder</h2>
        ${h.transcoder.ok ? html`<p>${okBadge(true, 'Answering')} Converting with <b>${h.transcoder.hw === 'software' ? 'the processor' : h.transcoder.hw}</b>${h.transcoder.hw === 'software' ? '' : ' (hardware)'} · ${h.transcoder.sessions} stream${h.transcoder.sessions === 1 ? '' : 's'} converting now${h.transcoder.jobs ? ` · ${h.transcoder.jobs} download cop${h.transcoder.jobs === 1 ? 'y' : 'ies'} being made` : ''}</p>`
          : html`<p>${okBadge(false, '', 'Not answering')} ${h.transcoder.error}. Check that the hallflix-transcoder container is running.</p>`}</div>`);
  }
  main.addEventListener('click', (e) => { if (e.target.closest('[data-again]')) draw(); });
  await draw();
}
