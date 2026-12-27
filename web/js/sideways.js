// Phones: the title screen and the sign-in page are made for a wide screen, so a phone is held sideways for them (Studio →
// Sign-in page → Phones). Once signed in, HallFlix turns either way.
//   · The Android app turns the screen itself.
//   · A browser on Android can turn it after a tap ("Turn it for me"), by going full screen.
//   · An iPhone never lets a web page turn the screen, so it asks for the phone to be turned.
import { $, html, state, themeNow, isIOS, isTV, wideSignin } from './core.js';

const SKIP = 'hf_upright';
const skipped = () => { try { return sessionStorage.getItem(SKIP) === '1'; } catch { return false; } };
/** A phone: a touch screen whose short side is under 600 (tablets have room either way). */
export const isPhone = () => !isTV() && navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 600;
const upright = matchMedia('(orientation: portrait)');
const native = (on) => { try { if (!window.HallFlixNative?.sideways) return false; window.HallFlixNative.sideways(on); return true; } catch { return false; } };
const canTurn = () => !window.HallFlixNative && !isIOS && !!document.documentElement.requestFullscreen && !!screen.orientation?.lock;

/** Full screen and sideways, in a browser that can (after a tap). False where it can't. */
export async function turn(el = document.documentElement) {
  try { if (!document.fullscreenElement) await el.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation.lock('landscape'); return true; }
  catch { return false; }
}

const PHONE = '<svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><g class="tp-phone"><rect x="38" y="20" width="44" height="80" rx="9"/><path d="M54 90h12"/></g></svg>';
/** The page asking for the phone to be turned; it is there only while the phone is upright. */
function ask() {
  if ($('.turnphone')) return;
  const app = $('#app'), box = document.createElement('div');
  box.className = 'turnphone'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Turn your phone sideways');
  const lock = isIOS ? 'Screen not turning? Swipe down from the top-right corner and turn off the rotation lock.' : 'Screen not turning? Swipe down from the top and turn on Auto-rotate.';
  box.innerHTML = PHONE + html`<h2>Turn your phone sideways</h2><p>Sign in with your phone on its side. After that, hold it either way.</p>
    ${canTurn() ? html`<button class="btn primary" type="button" data-turn>Turn it for me</button>` : ''}
    <p class="tp-help">${lock}</p><button class="linkbtn" type="button" data-upright>Stay upright</button>`;
  const show = () => { box.hidden = !upright.matches; app.inert = upright.matches; };
  $('[data-upright]', box).onclick = () => { try { sessionStorage.setItem(SKIP, '1'); } catch { /* private mode: asks again next time */ } done(); };
  $('[data-turn]', box)?.addEventListener('click', async (e) => { const b = e.currentTarget; if (!(await turn())) { if (document.fullscreenElement) document.exitFullscreen(); b.remove(); } });
  const done = () => { upright.removeEventListener('change', show); app.inert = false; box.remove(); stop = null; };
  stop = done;
  upright.addEventListener('change', show);
  document.body.append(box); show();
}
let stop = null;

/** The title screen or the sign-in page is up. */
export function holdSideways() {
  if (state.preview || state.signinPreview || !isPhone()) return;
  wideSignin(true);
  if (themeNow()?.login?.sideways === false) { stop?.(); native(false); return; }
  if (!native(true) && !skipped()) ask();
}
/** Signed in (or a page that reads better upright): turn either way again. */
export function freeSideways() {
  stop?.();
  wideSignin(false);
  native(false);
}
