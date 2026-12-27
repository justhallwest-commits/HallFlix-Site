// The entrance title: "MEGAN HAS ENTERED!" with a tagline under it, flashed across the last three seconds of a
// profile's own intro video (Studio → Sign-in page → Profile intros). It is drawn over the video, not into it, so the
// words can be changed at any time without touching the file. The Studio's preview and the sign-in use this same code;
// the Android app draws its own copy (EntranceView.kt), so a change to the timing or shape belongs in both.
const LAST = 3; // seconds from the end
const SHARDS = [[7.5, 5.6, 3.4, 12, 0], [93.5, -1.2, 3.2, -16, 0.5], [96, 7.2, 2.8, 20, 1.1], [3.4, 10.4, 1.7, -24, 0.8]]; // across, down, size (all in % of the width), tilt, delay
const EMBERS = [[6, 3], [11.4, 7.6], [4.6, 8], [89.5, 4], [91.6, 9.2], [98, 3.6], [12.6, 2.4]];

/** What one profile's entrance title says, or null when it has no video or the title is switched off. */
export function entranceFor(own, name = '') {
  if (!own?.video || own.showTitle === false) return null;
  return { title: String(own.title || '').trim() || `${name} has entered!`.trim(), tagline: String(own.tagline || '').trim() };
}

/**
 * Put the title over `video` (which sits in `parent`, a positioned element). It shows itself for the last three seconds,
 * hides again if the video goes back, and cleans up once it leaves the page. `cap`: the video is cut off after this many
 * seconds, so the title counts back from there on a longer one. `onShow(on)` hears it come and go. `still`: also show it
 * over the video's picture before the video is loaded (the Studio).
 */
export function attachEntrance(video, parent, info, { cap = Infinity, onShow, still = false } = {}) {
  const el = document.createElement('div');
  el.className = 'entrance';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<i class="en-flash"></i><div class="en-tilt"><div class="en-band"></div><i class="en-streak"></i>
    ${SHARDS.map(([x, y, s, r, d]) => `<i class="en-shard" style="--x:${x};--y:${y};--s:${s};--r:${r}deg;--d:${d}s"></i>`).join('')}
    ${EMBERS.map(([x, y], i) => `<i class="en-ember" style="--x:${x};--y:${y};--d:${(i * 0.31) % 1.2}s"></i>`).join('')}
    <div class="en-words"><b class="en-title"></b><span class="en-tag"></span></div></div>`;
  parent.append(el);
  const title = el.querySelector('.en-title'), tag = el.querySelector('.en-tag');
  let box = '', on = false;

  /** Long words shrink to stay on one line. */
  const fit = () => {
    for (const [n, max] of [[title, 76], [tag, 76]]) {
      n.style.setProperty('--fit', '1');
      const room = (max / 100) * el.clientWidth, w = n.offsetWidth;
      if (w > room && room > 0) n.style.setProperty('--fit', String(room / w));
    }
  };
  const set = (next) => {
    info = next;
    title.textContent = title.dataset.t = info?.title || '';
    tag.textContent = info?.tagline || '';
    el.classList.toggle('en-solo', !info?.tagline);
    fit();
  };
  /** Sit exactly on the picture, not on the black bars beside it. */
  const place = () => {
    const W = video.clientWidth, H = video.clientHeight, vw = video.videoWidth || 16, vh = video.videoHeight || 9;
    const k = Math.min(W / vw, H / vh), w = vw * k, h = vh * k;
    const now = [video.offsetLeft + (W - w) / 2, video.offsetTop + (H - h) / 2, w, h].map(Math.round).join();
    if (now === box) return;
    box = now;
    const [x, y, ww, hh] = now.split(',');
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${ww}px`, height: `${hh}px` });
    el.style.setProperty('--u', `${ww / 100}px`);
    fit();
  };
  const tick = () => {
    if (!el.isConnected) return;
    place();
    const end = Math.min(video.duration, cap);
    const show = !!info && still && !video.getAttribute('src') || !!info && end > 0 && Number.isFinite(end) && video.readyState > 1 && video.currentTime >= Math.max(0, end - LAST);
    if (show !== on) { on = show; el.classList.toggle('on', on); onShow?.(on); }
    requestAnimationFrame(tick);
  };
  set(info);
  document.fonts?.ready.then(fit);
  document.fonts?.load("italic 900 20px 'Barlow Condensed'").then(fit).catch(() => {});
  requestAnimationFrame(tick);
  return { set };
}
