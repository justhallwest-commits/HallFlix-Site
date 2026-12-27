// Keeps the Studio light however long it stays open. A page that has been left must let go of everything it loaded: a
// browser keeps a video's data and decoder for as long as anything still points at the video, even one that is no longer
// on the page, and after enough of them the whole tab freezes or goes black.

/** Stop a video and hand back its memory. */
export function release(v) {
  if (!v.getAttribute('src') && !v.currentSrc) return;
  v.pause(); v.removeAttribute('src'); v.load();
}

const kept = new Set();
/** A window listener that belongs to a page: it goes when the page does (see sweep). */
export function onWindow(el, type, fn) {
  const off = () => removeEventListener(type, fn);
  kept.add({ el, off }); addEventListener(type, fn);
}
/** Drop the window listeners of every page that is no longer showing. */
export function sweep() { for (const k of kept) if (!k.el.isConnected) { k.off(); kept.delete(k); } }

/**
 * <video data-lazy="address"> loads only while it is on the screen, and any video taken off the page is released.
 * One playing stays loaded when it is scrolled away.
 */
export function careForVideos(root = document.body) {
  const seen = new IntersectionObserver((list) => {
    for (const { target: v, isIntersecting } of list) {
      if (isIntersecting) { if (!v.getAttribute('src')) v.src = v.dataset.lazy; } else if (v.paused) release(v);
    }
  }, { rootMargin: '300px' });
  const videos = (n) => (n.nodeType !== 1 ? [] : n.matches('video') ? [n] : [...n.querySelectorAll('video')]);
  new MutationObserver((list) => {
    for (const m of list) {
      for (const n of m.removedNodes) for (const v of videos(n)) if (!v.isConnected) { seen.unobserve(v); release(v); }
      for (const n of m.addedNodes) for (const v of videos(n)) if (v.isConnected && v.dataset.lazy) seen.observe(v);
    }
  }).observe(root, { childList: true, subtree: true });
}
