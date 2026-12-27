// Downloading the HallFlix apps from the website: a Fire TV, an Android, an iPhone and a Roku button (the iPhone's
// shows how to put HallFlix on the Home Screen). They are in a box on the title
// screen, at the top left of the sign-in screens, and on a card on Home. Never inside the apps themselves. Studio → Get
// the apps has a switch for each place.
import { $, html, raw, state, isIOS, isHomeApp } from './core.js';

const KEY = 'hf_getapps';
const ua = navigator.userAgent;
const isTv = () => document.body.classList.contains('tv');
const inApp = () => !!window.HallFlixNative || /HallFlixApp/.test(ua) || isHomeApp;

const MIN_ANDROID = 5.1; // the app's minSdk, 22 (android/app/build.gradle.kts)
/**
 * A TV, phone or console none of the apps can run on: { name, many, old }, or null for one that has an app (and for
 * computers, where the files can be downloaded for something else). `old`: its Android is older than the app needs.
 */
export function noApp(agent = ua, tv = isTv()) {
  const is = (re) => re.test(agent);
  if (is(/Web0S|NetCast|LG Browser/i)) return { name: 'LG TV', many: 'LG TVs' };
  if (is(/Tizen/i) && is(/Mobile/i) && !is(/TV/i)) return { name: 'phone', many: 'this phone' };
  if (is(/Tizen|SMART-TV|SamsungBrowser.*TV/i) && !is(/Android/i)) return { name: 'Samsung TV', many: 'Samsung TVs' };
  if (is(/VIDAA|Hisense/i) && !is(/Android/i)) return { name: 'Hisense TV', many: 'this TV' };
  const box = /PlayStation|Xbox|Nintendo/i.exec(agent);
  if (box) return { name: box[0], many: box[0] };
  if (is(/Windows Phone|KAIOS|BlackBerry|BB10|OpenHarmony/i)) return { name: 'phone', many: 'this phone' };
  const v = parseFloat(/Android (\d+(?:\.\d+)?)/i.exec(agent)?.[1]);
  if (v && v < MIN_ANDROID) return { name: tv ? 'TV' : 'device', many: tv ? 'this TV' : 'this phone', old: v };
  if ((tv || is(/HbbTV|Smart-?TV|Viera|AppleTV/i)) && !is(/Android|AFT|Silk/i)) return { name: 'TV', many: 'this TV' };
  return null;
}
const isTelly = (n) => /TV$/.test(n.name);

/** Could this screen use Home's card at all? (Not the apps themselves, and not a TV.) */
export const canGetApps = () => !inApp() && !isTv();
const closed = () => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } };
export function setClosed(on) { try { if (on) localStorage.setItem(KEY, 'off'); else localStorage.removeItem(KEY); } catch { /* private mode: it comes back next time */ } }

const pic = (d) => raw(`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`);
const APPS = [
  ['firetv', 'Fire TV', '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>'],
  ['android', 'Android', '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>'],
  ['iphone', 'iPhone', '<rect x="6.5" y="2.5" width="11" height="19" rx="2.8"/><path d="M10.5 5h3"/>'],
  ['roku', 'Roku', '<rect x="3" y="8" width="18" height="8" rx="2"/><path d="M7 12h.01M11 12h6"/>'],
];
const buttons = () => APPS.map(([id, name, d]) => html`<button class="btn ga-get" type="button" data-ga="${id}" aria-label="Download the ${name} app">${pic(d)}<span>${name}</span></button>`);

export function appsCard(on) {
  if (on === false || state.preview || !canGetApps() || closed()) return '';
  return html`<section class="getapps" aria-label="Download the HallFlix app"><div class="ga-h"><h2>${boxTitle()}</h2><button class="ga-x" data-ga-close aria-label="Hide this">×</button></div><div class="ga-row">${buttons()}</div></section>`;
}
const boxTitle = () => { const n = noApp(); return !n ? 'Download the app' : n.old ? `This ${n.name} is too old for the app. You can still watch right here.` : `HallFlix has no app for ${n.many}. You can still watch right here.`; };
/** The box under START on the title screen. */
export const appsBox = () => (state.boot?.apps?.title === false || inApp() ? '' : html`<div class="ga-box" role="group" aria-label="Download the app"><p>${boxTitle()}</p><div class="ga-row">${buttons()}</div></div>`);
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
  const site = location.host, none = noApp(), phone = !none && /Android/i.test(ua) && !isTv();
  if (none && (app === 'android' || app === 'firetv')) {
    const stay = 'You can still watch right here, in the browser. Press Got it and carry on.';
    const stick = isTelly(none) ? ' For the full app, plug a Fire TV Stick or a Roku into this TV and put HallFlix on that.' : '';
    return none.old ? [false, `This ${none.name} is too old for the app`, `The app needs Android ${MIN_ANDROID} or newer, and this ${none.name} has Android ${none.old}. ${stay}${stick}`]
      : [false, `HallFlix has no app for ${none.many}`, `${stay}${stick}`];
  }
  if (app === 'android' && isIOS) return [false, 'That one is for Android', 'It won’t work on an iPhone or iPad. Press the iPhone button instead: it puts HallFlix on your Home Screen, like an app.'];
  if (app === 'iphone' && phone) return [false, 'That one is for iPhones and iPads', 'On this phone or tablet, press the Android button instead.'];
  if (app === 'iphone') return [false, 'iPhone installs from your iPhone', `On your iPhone or iPad, open ${site} in Safari, then press the iPhone button on this screen.`];
  if (app === 'roku') return isTv() || phone || isIOS || none
    ? [false, 'Roku needs a computer', `Open ${site} on a computer and press Roku there. Then add the file on your Roku’s developer page.`]
    : [true, 'Downloading the Roku file', 'When it’s done, add it on your Roku’s developer page.'];
  if (isTv()) return [true, 'Downloading the app', 'When it’s done, choose Install.'];
  if (app === 'firetv') return [false, 'Fire TV installs from the TV', `On your Fire TV, open the Downloader app, go to ${site}, then press the Fire TV button on this screen.`];
  return phone ? [true, 'Downloading the app', 'When it’s done, open the file and allow the install if Android asks.']
    : [false, 'Android installs from your phone', `On your Android phone or tablet, open ${site} in the browser, then press the Android button on this screen.`];
}
/** Would the file be any use on this device? Only a computer (to pass it on) and an Android phone, tablet or TV. */
const takesFile = (app) => app !== 'iphone' && !isIOS && !noApp() && !(app === 'roku' && /Android/i.test(ua));
/** iPhone and iPad: the steps for the Home Screen, each with a picture of what to look for. */
const STEPS = [
  ['<path d="M12 15V3.5M8 7l4-4 4 4"/><path d="M8 10.5H6v10h12v-10h-2"/>', 'Tap Share', 'It’s at the bottom of Safari. On newer iPhones, tap the three dots by the address first.'],
  ['<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>', 'Tap Add to Home Screen', 'Scroll down the list to find it.'],
  ['<rect x="2.5" y="7" width="19" height="10" rx="5"/><circle cx="16.5" cy="12" r="3" fill="currentColor"/>', 'Tap Add', 'If you see Open as Web App, leave it on.'],
];
const steps = () => html`<ol class="ga-steps">${STEPS.map(([d, t, x]) => html`<li>${pic(d)}<div><b>${t}</b><span>${x}</span></div></li>`)}
  <li><img src="/assets/apple-touch-icon.png" alt=""><div><b>Open HallFlix from its new icon</b><span>Sign in once more there, and you’re set.</span></div></li></ol>`;

export const appsOpen = () => !!$('dialog.ga-dialog[open]');
document.addEventListener('click', (e) => {
  const from = e.target.closest?.('[data-ga]');
  if (!from || appsOpen()) return;
  const app = from.dataset.ga, file = app === 'roku' ? '/get/roku' : '/get/android', here = app === 'iphone' && isIOS, [now, title, text] = here ? [false, 'Put HallFlix on your Home Screen', ''] : plan(app);
  const d = document.createElement('dialog');
  d.className = 'ga-dialog'; d.setAttribute('aria-label', title);
  d.innerHTML = String(html`<h2>${title}</h2>${here ? steps() : html`<p>${text}</p>`}<div class="ga-row"><button class="btn primary" type="button" data-ga-x autofocus>Got it</button>${!takesFile(app) ? '' : html`<a class="btn" href="${file}">${now ? 'Download again' : 'Download it here anyway'}</a>`}</div>`);
  d.addEventListener('click', (ev) => { if (ev.target === d || ev.target.closest('[data-ga-x]')) d.close(); });
  d.addEventListener('close', () => { d.remove(); if (from.isConnected) from.focus({ preventScroll: true }); });
  document.body.append(d); d.showModal();
  if (now) location.assign(file); // a file: the page stays where it is
});
