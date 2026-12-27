// Phones and tablets held upright: the two opening videos (after START, and after signing in) play sideways, filling the
// screen, with nothing to switch on. The picture itself is turned, not the screen, because an iPhone never lets a web page
// turn the screen. If the phone is then turned and its screen follows, the video is simply shown the normal way
// (.lie in app.css only turns it while the screen is upright). Everything else stays the way the phone is held.
import { state, isTV, wideSignin } from './core.js';

const isHandheld = () => !isTV() && navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches;
const isPhone = () => isHandheld() && Math.min(screen.width, screen.height) < 600;

/** Play this video's box sideways. A video filmed upright is left as it is. */
export function playSideways(box, video) {
  if (!isHandheld() || window !== top) return;
  const set = () => box.classList.toggle('lie', !(video.videoHeight > video.videoWidth));
  set();
  video.addEventListener('loadedmetadata', set);
}

/** The title screen and the sign-in page on a phone that is being held sideways: the computer layout, shrunk to fit. */
export function fitSignin(on) {
  // 1.0.288 of the Android app held the screen sideways here: let it go.
  try { window.HallFlixNative?.sideways?.(false); } catch { /* another version */ }
  if (!state.preview && !state.signinPreview && isPhone()) wideSignin(on);
}
