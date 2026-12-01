// Look history and look files: every saved look is kept (the last 30), so any of them can be put back; and a look file
// that was imported (or installed from the gallery) can have its settings taken out again, leaving later changes alone.
import { getSetting, setSetting } from './db.js';
import { DEFAULT_THEME } from './look.js';

const KEEP = 30;
const KEEP_IMPORTS = 20;
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** Every setting a look file sets, as paths ("colors.accent", "night.theme.effect"). Lists count as one setting. */
export function leafPaths(o, at = '') {
  if (!isObj(o)) return at ? [at] : [];
  return Object.entries(o).flatMap(([k, v]) => leafPaths(v, at ? `${at}.${k}` : k));
}
const get = (o, p) => p.split('.').reduce((x, k) => (isObj(x) ? x[k] : undefined), o);
function set(o, p, v) {
  const ks = p.split('.'), last = ks.pop();
  let x = o;
  for (const k of ks) { if (!isObj(x[k])) x[k] = {}; x = x[k]; }
  if (v === undefined) delete x[last]; else x[last] = clone(v);
}

/**
 * Take a look file's settings out of `current`. Each setting the file sets goes back to what it was before the file
 * came in (`before`), or to HallFlix's default when that isn't known; the file's custom CSS is cut out of the custom
 * CSS, so CSS of your own stays. Settings the file doesn't touch, and the device looks, are left as they are.
 * Pure, so it can be tested on its own.
 */
export function removeLook(current, fileTheme, before = null) {
  const out = clone(current) || {};
  for (const p of leafPaths(fileTheme)) {
    if (p === 'css' || p.startsWith('devices.')) continue;
    const was = before ? get(before, p) : undefined;
    set(out, p, was !== undefined ? was : get(DEFAULT_THEME, p));
  }
  const css = typeof fileTheme?.css === 'string' ? fileTheme.css.trim() : '';
  if (css) {
    const mine = typeof out.css === 'string' ? out.css : '';
    if (mine.includes(css)) out.css = mine.replace(css, '').replace(/\n{3,}/g, '\n\n').trim();
    else if (before && typeof before.css === 'string' && mine.trim() === css) out.css = before.css;
  }
  return out;
}

/** Called before each save: keeps the look being replaced, with what replaced it. */
export async function remember(previous, label) {
  if (!isObj(previous) || !Object.keys(previous).length) return;
  const list = (await getSetting('lookHistory', [])) || [];
  if (list[0] && JSON.stringify(list[0].theme) === JSON.stringify(previous)) return; // saved twice without a change
  list.unshift({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString(), label: String(label || 'Studio change').slice(0, 120), theme: previous });
  await setSetting('lookHistory', list.slice(0, KEEP));
}

/** A look file came in: keep what it set and the look from just before, so it can be taken out later. */
export async function noteImport({ name, theme, where, before }) {
  if (!isObj(theme)) return;
  const list = (await getSetting('lookImports', [])) || [];
  list.unshift({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString(), name: String(name || 'A look file').slice(0, 80), where: where === 'tv' || where === 'phone' ? where : '', theme, before });
  await setSetting('lookImports', list.slice(0, KEEP_IMPORTS));
}

const swatch = (t) => ({ bg: t?.colors?.bg, surface: t?.colors?.surface, accent: t?.colors?.accent, accent2: t?.colors?.accent2, text: t?.colors?.text });

export function routes(r, { admin, readJson, HttpError, saveTheme }) {
  r.get('/api/studio/look/history', async () => ({
    history: ((await getSetting('lookHistory', [])) || []).map(({ theme, ...h }) => ({ ...h, colors: swatch(theme), effect: theme?.effect, fonts: theme?.fonts })),
    imports: ((await getSetting('lookImports', [])) || []).map(({ theme, before, ...i }) => ({ ...i, settings: leafPaths(theme).length, colors: swatch(theme), hasCss: !!theme?.css })),
  }), admin);

  r.post('/api/studio/look/history/:id/restore', async ({ params }) => {
    const h = ((await getSetting('lookHistory', [])) || []).find((x) => x.id === params.id);
    if (!h) throw new HttpError(404, 'That saved look is no longer kept');
    return saveTheme(h.theme, `Put back the look from ${new Date(h.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`);
  }, admin);

  // Take a look file's settings out: one HallFlix remembers importing (by id), or a file chosen now (by its contents).
  r.post('/api/studio/look/remove', async ({ req }) => {
    const b = await readJson(req);
    const imports = (await getSetting('lookImports', [])) || [];
    let file = null, before = null, where = '', name = '';
    if (b.id) {
      const i = imports.find((x) => x.id === b.id);
      if (!i) throw new HttpError(404, 'That look file is no longer in the list');
      ({ theme: file, before, where, name } = i);
    } else {
      const t = b.theme?.format === 'hallflix-look' ? b.theme.theme : b.theme?.theme || b.theme;
      if (!isObj(t)) throw new HttpError(400, 'That file isn’t a HallFlix look');
      file = t; name = b.name || b.theme?.name || 'the look file';
      // Imported earlier with this same file? Then the look from before it is known.
      const same = imports.find((x) => JSON.stringify(x.theme) === JSON.stringify(t));
      if (same) ({ before, where } = same);
    }
    const current = (await getSetting('theme', {})) || {};
    let next;
    if (where) {
      // A device look made from the file: that device goes back to the look it had (or to following the everyday look).
      next = clone(current); next.devices ||= {};
      next.devices[where] = clone(before?.devices?.[where]) || {};
    } else next = removeLook(current, file, before);
    const r = await saveTheme(next, `Took out ${name}`);
    if (b.id) await setSetting('lookImports', imports.filter((x) => x.id !== b.id));
    return { ...r, knewBefore: !!before };
  }, admin);
}
