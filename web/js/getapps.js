// The "Get the app" card on Home, for people using the website: how to put HallFlix on a Fire TV, an Android phone or a
// Roku. It never shows inside the apps or on a TV. Closing it hides it in that browser; the profile menu brings it back.
// Studio → Get the apps turns it off for everyone.
import { html, state } from './core.js';

const KEY = 'hf_getapps';
const ua = navigator.userAgent;
/** Could this screen use the card at all? (Not the apps themselves, and not a TV.) */
export const canGetApps = () => !window.HallFlixNative && !/HallFlixApp/.test(ua) && !document.body.classList.contains('tv');
const closed = () => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } };
export function setClosed(on) { try { if (on) localStorage.setItem(KEY, 'off'); else localStorage.removeItem(KEY); } catch { /* private mode: it comes back next time */ } }

export function appsCard(on) {
  if (on === false || state.preview || !canGetApps() || closed()) return '';
  const phone = /Android/i.test(ua) && /Mobile/i.test(ua), link = `${location.host}/get/android`;
  return html`<section class="getapps" aria-label="Get the HallFlix app"><div class="ga-h"><h2>Get the HallFlix app</h2><button class="ga-x" data-ga-close aria-label="Hide this">×</button></div>
    <div class="ga-list">
      ${phone ? html`<div class="ga main"><b>This phone</b><p>Download it, open the file, and allow the install if Android asks.</p><a class="btn primary" href="/get/android">Download the app</a></div>` : ''}
      <div class="ga"><b>Fire TV</b><p>Install <i>Downloader</i> from the Amazon Appstore, open it, and type:</p><code>${link}</code></div>
      ${phone ? '' : html`<div class="ga"><b>Android phone or tablet</b><p>Open this address in the phone’s browser:</p><code>${link}</code></div>`}
      ${phone ? '' : html`<div class="ga"><b>Roku</b><p>Download the channel here, then add it on your Roku’s developer page.</p><a class="btn sm" href="/get/roku">Download for Roku</a></div>`}
    </div></section>`;
}
