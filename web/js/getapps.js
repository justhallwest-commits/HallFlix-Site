// The "Get the app" card on Home, for people using the website: how to put HallFlix on a Fire TV, an Android phone or a
// Roku. It never shows inside the apps or on a TV. Closing it hides it in that browser; the profile menu brings it back.
// Studio → Get the apps turns it off for everyone.
import { $, html, state } from './core.js';

const KEY = 'hf_getapps';
const ua = navigator.userAgent;
/** Could this screen use the card at all? (Not the apps themselves, and not a TV.) */
export const canGetApps = () => !window.HallFlixNative && !/HallFlixApp/.test(ua) && !document.body.classList.contains('tv');
const closed = () => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } };
export function setClosed(on) { try { if (on) localStorage.setItem(KEY, 'off'); else localStorage.removeItem(KEY); } catch { /* private mode: it comes back next time */ } }

const list = () => {
  const phone = /Android/i.test(ua) && /Mobile/i.test(ua), link = `${location.host}/get/android`;
  return html`<div class="ga-list">
      ${phone ? html`<div class="ga main"><b>This phone</b><p>Download it, open the file, and allow the install if Android asks.</p><a class="btn primary" href="/get/android">Download the app</a></div>` : ''}
      <div class="ga"><b>Fire TV</b><p>Install <i>Downloader</i> from the Amazon Appstore, open it, and type:</p><code>${link}</code></div>
      ${phone ? '' : html`<div class="ga"><b>Android phone or tablet</b><p>Open this address in the phone’s browser:</p><code>${link}</code></div>`}
      ${phone ? '' : html`<div class="ga"><b>Roku</b><p>Download the channel here, then add it on your Roku’s developer page.</p><a class="btn sm" href="/get/roku">Download for Roku</a></div>`}
    </div>`;
};
export function appsCard(on) {
  if (on === false || state.preview || !canGetApps() || closed()) return '';
  return html`<section class="getapps" aria-label="Get the HallFlix app"><div class="ga-h"><h2>Get the HallFlix app</h2><button class="ga-x" data-ga-close aria-label="Hide this">×</button></div>${list()}</section>`;
}

/** The small "Get the app" button on the title screen and the sign-in screens. It opens the same steps in a window. */
export const appsButton = () => (state.boot?.apps === false || !canGetApps() ? '' : html`<button class="ga-btn" type="button" data-ga-open><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Get the app</button>`);
export const appsOpen = () => !!$('dialog.ga-dialog[open]');
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('[data-ga-open]')) return;
  const from = e.target.closest('[data-ga-open]'), d = document.createElement('dialog');
  d.className = 'ga-dialog'; d.setAttribute('aria-label', 'Get the HallFlix app');
  d.innerHTML = String(html`<div class="ga-h"><h2>Get the HallFlix app</h2><button class="ga-x" type="button" data-ga-x aria-label="Close">×</button></div>${list()}`);
  d.addEventListener('click', (ev) => { if (ev.target === d || ev.target.closest('[data-ga-x]')) d.close(); });
  d.addEventListener('close', () => { d.remove(); if (from.isConnected) from.focus({ preventScroll: true }); });
  document.body.append(d); d.showModal();
});
