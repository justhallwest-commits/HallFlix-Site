// Keeps the Studio light however long it stays open. A page that has been left must let go of everything it loaded: a
// browser keeps a video's data and decoder for as long as anything still points at the video, even one that is no longer
// on the page, and after enough of them the whole tab freezes or goes black.

/** Stop a video and hand back its memory. */
export function release(v) {
  if (!v.getAttribute('src') && !v.currentSrc) return;
  v.pause(); v.removeAttribute('src'); if (v.dataset.lazy) v.preload = 'none'; v.load();
}

const kept = new Set();
/** A window listener that belongs to a page: it goes when the page does (see sweep). */
export function onWindow(el, type, fn) {
  const off = () => removeEventListener(type, fn);
  kept.add({ el, off }); addEventListener(type, fn);
}
/** Drop the window listeners of every page that is no longer showing. */
export function sweep() { for (const k of kept) if (!k.el.isConnected) { k.off(); kept.delete(k); } }

/** The still picture of a video, made once by the server. */
export const still = (u, w = 480) => `/api/fit?still=1&w=${w}&src=${encodeURIComponent(String(u).split('#')[0])}`;

/** Load a video and play it, from `from(v)` seconds in. Whatever was playing stops and goes back to its picture. */
export async function playVideo(v, from = () => 0) {
  for (const o of document.querySelectorAll('video[data-lazy]')) if (o !== v) release(o);
  if (!v.getAttribute('src')) { v.preload = 'auto'; v.src = v.dataset.lazy; }
  if (v.readyState < 1) await new Promise((ok, no) => { v.addEventListener('loadedmetadata', ok, { once: true }); v.addEventListener('error', () => no(new Error('That video can’t play in this browser')), { once: true }); });
  if (from(v) !== null) v.currentTime = from(v);
  await v.play();
}

/**
 * Videos in the Studio are written <video data-lazy="address">: a still picture until someone presses play, and nothing
 * of the video itself is fetched before that. Beside it, anything marked data-vplay is its play button. A video goes back
 * to being a picture when it ends, when another one plays, when it is paused and scrolled away, or when its page is left.
 */
export function careForVideos(root = document.body, fail = () => {}) {
  const seen = new IntersectionObserver((list) => {
    for (const { target: v, isIntersecting } of list) {
      if (isIntersecting) { if (!v.poster) v.poster = still(v.dataset.lazy, v.classList.contains('pintro-v') ? 720 : 480); } else if (v.paused) release(v);
    }
  }, { rootMargin: '300px' });
  const videos = (n) => (n.nodeType !== 1 ? [] : n.matches('video') ? [n] : [...n.querySelectorAll('video')]);
  new MutationObserver((list) => {
    for (const m of list) {
      for (const n of m.removedNodes) for (const v of videos(n)) if (!v.isConnected) { seen.unobserve(v); release(v); }
      for (const n of m.addedNodes) for (const v of videos(n)) if (v.isConnected && v.dataset.lazy) seen.observe(v);
    }
  }).observe(root, { childList: true, subtree: true });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-vplay]'); if (!b) return;
    e.preventDefault(); e.stopPropagation(); // it sits on a picture that is a button itself
    const v = b.matches('video') ? b : b.closest('[data-vbox]')?.querySelector('video'); if (!v) return;
    if (!v.paused) v.pause(); else playVideo(v, (x) => (x.ended || !x.currentTime ? 0 : null)).catch((err) => { if (err.name !== 'AbortError') fail(err); });
  }, true);
  for (const type of ['play', 'pause', 'emptied']) {
    root.addEventListener(type, (e) => { const box = e.target.closest?.('[data-vbox]'); box?.classList.toggle('playing', type === 'play'); }, true);
  }
  root.addEventListener('ended', (e) => { if (e.target.dataset?.lazy) release(e.target); }, true);
}
