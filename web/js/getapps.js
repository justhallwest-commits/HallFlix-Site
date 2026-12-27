// Downloading the HallFlix apps from the website: a Fire TV, an Android and a Roku button. They are in a box on the title
// screen, at the top left of the sign-in screens, and on a card on Home. Never inside the apps themselves. Studio → Get
// the apps has a switch for each place.
import { $, html, raw, state } from './core.js';

const KEY = 'hf_getapps';
const ua = navigator.userAgent;
const isTv = () => document.body.classList.contains('tv');
const inApp = () => !!window.HallFlixNative || /HallFlixApp/.test(ua);
/** Could this screen use Home's card at all? (Not the apps themselves, and not a TV.) */
export const canGetApps = () => !inApp() && !isTv();
const closed = () => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } };
export function setClosed(on) { try { if (on) localStorage.setItem(KEY, 'off'); else localStorage.removeItem(KEY); } catch { /* private mode: it comes back next time */ } }

const pic = (d) => raw(`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`);
const APPS = [
  ['firetv', 'Fire TV', '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>'],
  ['android', 'Android', '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>'],
  ['roku', 'Roku', '<rect x="3" y="8" width="18" height="8" rx="2"/><path d="M7 12h.01M11 12h6"/>'],
];
const buttons = () => APPS.map(([id, name, d]) => html`<button class="btn ga-get" type="button" data-ga="${id}" aria-label="Download the ${name} app">${pic(d)}<span>${name}</span></button>`);

export function appsCard(on) {
  if (on === false || state.preview || !canGetApps() || closed()) return '';
  return html`<section class="getapps" aria-label="Download the HallFlix app"><div class="ga-h"><h2>Download the app</h2><button class="ga-x" data-ga-close aria-label="Hide this">×</button></div><div class="ga-row">${buttons()}</div></section>`;
}
/** The box under START on the title screen. */
export const appsBox = () => (state.boot?.apps?.title === false || inApp() ? '' : html`<div class="ga-box" role="group" aria-label="Download the app"><p>Download the app</p><div class="ga-row">${buttons()}</div></div>`);
/** The buttons at the top left of the sign-in screens. */
export const appsTop = () => (state.boot?.apps?.signin === false || inApp() ? '' : html`<div class="ga-top" role="group" aria-label="Download the app">${buttons()}</div>`);

/** Character select: the buttons sit inside the title bar, or in a strip above it where the bar has no room for them. */
export function placeTop(el) {
  const top = $('.ga-top', el), head = $('.ar-head', el);
  if (!top) return;
  el.classList.remove('ga-strip');
  const box = top.getBoundingClientRect(), bar = head?.getBoundingClientRect();
  const inside = bar?.height && [...head.children].every((x) => {
    if (x.matches('.ar-plate, .ar-skin')) return true;
    const r = x.getBoundingClientRect();
    return !r.width || r.left > box.right + 8;
  });
  el.classList.toggle('ga-strip', !inside);
}

/** What pressing a button does on this screen: [download it now?, title, what to do next]. */
function plan(app) {
  const site = location.host, phone = /Android/i.test(ua) && !isTv();
  if (app === 'roku') return isTv() || phone || /iPhone|iPad/i.test(ua)
    ? [false, 'Roku needs a computer', `Open ${site} on a computer and press Roku there. Then add the file on your Roku’s developer page.`]
    : [true, 'Downloading the Roku file', 'When it’s done, add it on your Roku’s developer page.'];
  if (isTv()) return [true, 'Downloading the app', 'When it’s done, choose Install.'];
  if (app === 'firetv') return [false, 'Fire TV installs from the TV', `On your Fire TV, open the Downloader app, go to ${site}, then press the Fire TV button on this screen.`];
  return phone ? [true, 'Downloading the app', 'When it’s done, open the file and allow the install if Android asks.']
    : [false, 'Android installs from your phone', `On your Android phone or tablet, open ${site} in the browser, then press the Android button on this screen.`];
}
export const appsOpen = () => !!$('dialog.ga-dialog[open]');
document.addEventListener('click', (e) => {
  const from = e.target.closest?.('[data-ga]');
  if (!from || appsOpen()) return;
  const app = from.dataset.ga, file = app === 'roku' ? '/get/roku' : '/get/android', [now, title, text] = plan(app);
  const d = document.createElement('dialog');
  d.className = 'ga-dialog'; d.setAttribute('aria-label', title);
  d.innerHTML = String(html`<h2>${title}</h2><p>${text}</p><div class="ga-row"><button class="btn primary" type="button" data-ga-x autofocus>Got it</button><a class="btn" href="${file}">${now ? 'Download again' : 'Download it here anyway'}</a></div>`);
  d.addEventListener('click', (ev) => { if (ev.target === d || ev.target.closest('[data-ga-x]')) d.close(); });
  d.addEventListener('close', () => { d.remove(); if (from.isConnected) from.focus({ preventScroll: true }); });
  document.body.append(d); d.showModal();
  if (now) location.assign(file); // a file: the page stays where it is
});
