// TV-sized stills of the look's pictures: GET /api/fit?src=<picture or video>&w=<width>.
// A Fire TV Stick has little memory, so a huge uploaded picture or animated GIF can fail to show at all, and a background
// video sits behind the page in the TV app's browser and vanishes. TVs ask for a JPEG instead: no wider than needed, the
// first frame of a GIF, or a frame a second into a video. Only pictures the look itself uses are converted (so this is
// not a general-purpose fetcher), and each is made once and kept.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { cfg } from './config.js';
import { HttpError, sendFile } from './http.js';
import { currentLook } from './look.js';
import { q, getSetting } from './db.js';

const DIR = () => path.join(cfg.dataDir, 'cache', 'fit');
const making = new Map(); // key → Promise, so two TVs asking at once make it once
const VIDEO = /\.(mp4|webm|m4v|mov)(\?|$)/i;

/** Is this picture part of the current look (any season, any library), or one of the uploads? */
async function allowed(src) {
  if (/^\/uploads\/[\w.-]+$/.test(src)) return true;
  const [look, theme, seasons] = await Promise.all([currentLook(), getSetting('theme', {}), q('select look from seasons')]);
  const all = JSON.stringify([look, theme, seasons]);
  return all.includes(JSON.stringify(src).slice(1, -1));
}

// Only a few pictures are resized at once: a screen full of new artwork would otherwise start dozens of ffmpeg
// processes together on the NAS, and every picture on the screen would wait for all of them.
const MAX_AT_ONCE = Math.max(1, +process.env.FIT_CONCURRENCY || 2);
let running = 0;
const waiting = [];
async function limited(job) {
  if (running >= MAX_AT_ONCE) await new Promise((go) => waiting.push(go));
  running++;
  try { return await job(); } finally { running--; waiting.shift()?.(); }
}

function ffmpeg(args) { return limited(() => runFfmpeg(args)); }
function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn('nice', ['-n', '10', cfg.ffmpeg, '-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-400); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || `ffmpeg ${code}`))));
  });
}

async function make(src, w, out) {
  // Local pictures are read straight from disk; anything else (an imgur link, a NAS picture) is fetched first.
  let input = /^\/uploads\/[\w.-]+$/.test(src) ? path.join(cfg.dataDir, 'uploads', path.basename(src)) : null;
  let tmp = null;
  if (!input || !fs.existsSync(input)) {
    const url = src.startsWith('/') ? `http://127.0.0.1:${cfg.port}${src}` : src;
    if (!/^https?:\/\//.test(url)) throw new HttpError(400, 'Not a picture address');
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new HttpError(502, 'The picture could not be fetched');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 80e6) throw new HttpError(413, 'That picture is too large');
    tmp = `${out}.src`;
    fs.writeFileSync(tmp, buf);
    input = tmp;
  }
  try {
    const seek = VIDEO.test(src) ? ['-ss', '1'] : [];
    await ffmpeg([...seek, '-i', input, '-frames:v', '1', '-vf', `scale='min(${w},iw)':-2`, '-q:v', '4', `${out}.part.jpg`]);
    fs.renameSync(`${out}.part.jpg`, out);
  } finally { if (tmp) fs.rmSync(tmp, { force: true }); }
}

/** Widths a picture is resized to, so a handful of copies cover every screen (and the cache stays small). */
export const WIDTHS = [160, 240, 360, 480, 720, 1080, 1280, 1920];
export const bucket = (w) => WIDTHS.find((x) => x >= w) || WIDTHS.at(-1);

/**
 * A local artwork file (poster.jpg beside a film, often 2000+ px) at about the width it is shown, made once and kept.
 * Returns the resized file, or null when it can't be made (the caller then sends the original).
 */
export async function resizedLocal(file, w) {
  const st = await fs.promises.stat(file).catch(() => null);
  if (!st) return null;
  const width = bucket(w);
  const key = crypto.createHash('sha1').update(`${file}|${st.mtimeMs}|${st.size}|${width}`).digest('hex').slice(0, 20);
  const out = path.join(DIR(), `l-${key}.jpg`);
  if (fs.existsSync(out)) return out;
  await fs.promises.mkdir(DIR(), { recursive: true });
  if (!making.has(key)) {
    making.set(key, ffmpeg(['-i', file, '-frames:v', '1', '-vf', `scale='min(${width},iw)':-2`, '-q:v', '4', `${out}.part.jpg`])
      .then(() => fs.renameSync(`${out}.part.jpg`, out)).finally(() => making.delete(key)));
  }
  try { await making.get(key); return out; } catch (e) { console.warn('[fit] local', path.basename(file), e.message); return null; }
}

// ---------- uploaded pictures (Studio → Artwork, backgrounds, logos) ----------
// Uploads are kept exactly as given, often 3000+ px PNGs of many MB. Their screen-sized copies are made right after the
// upload (and, for older uploads, once when the server starts), so the first person to open a screen doesn't wait.
const UPLOAD_PIC = /^\/uploads\/([\w-]+\.(?:jpe?g|png|webp|gif|bmp|tiff?))$/i;
/** "/uploads/ab12.png" → its file on disk, or null for anything that isn't an uploaded picture. */
export function uploadFile(url) {
  const m = UPLOAD_PIC.exec(String(url || '').split('?')[0]);
  return m ? path.join(cfg.dataDir, 'uploads', m[1]) : null;
}
/** Widths made ahead of time: every size the website and the TV apps ask for (see web/js/core.js). */
export const WARM_WIDTHS = WIDTHS.filter((w) => w >= 240);
/** Make the screen-sized copies of one uploaded picture. Never throws; does nothing for videos and sounds. */
export async function warmUpload(fileOrUrl) {
  const file = String(fileOrUrl).startsWith('/uploads/') ? uploadFile(fileOrUrl) : fileOrUrl;
  if (!file || !UPLOAD_PIC.test(`/uploads/${path.basename(file)}`)) return;
  for (const w of WARM_WIDTHS) await resizedLocal(file, w).catch(() => null);
}
/** Once, after the server starts: make any copies older uploads are missing, one picture at a time. */
export async function warmAllUploads() {
  const names = await fs.promises.readdir(path.join(cfg.dataDir, 'uploads')).catch(() => []);
  const pics = names.filter((n) => uploadFile(`/uploads/${n}`));
  for (const n of pics) await warmUpload(uploadFile(`/uploads/${n}`));
  if (pics.length) console.log(`[fit] screen-sized copies ready for ${pics.length} uploaded pictures`);
}

export function routes(r, open) {
  r.get('/api/fit', async ({ req, res, query }) => {
    const src = String(query.src || '');
    const w = Math.max(320, Math.min(2560, +query.w || 1920));
    if (!src || src.length > 2000 || !(await allowed(src))) throw new HttpError(404, 'Not found');
    // Uploaded pictures share the copies made when they were uploaded (see warmUpload), so a TV rarely waits.
    const up = uploadFile(src);
    if (up && fs.existsSync(up)) {
      const small = await resizedLocal(up, w);
      if (small) { await sendFile(req, res, small, { cache: 'public, max-age=604800', type: 'image/jpeg' }); return undefined; }
    }
    const key = crypto.createHash('sha1').update(`${src}|${w}`).digest('hex').slice(0, 20);
    const out = path.join(DIR(), `${key}.jpg`);
    if (!fs.existsSync(out)) {
      await fs.promises.mkdir(DIR(), { recursive: true });
      if (!making.has(key)) making.set(key, make(src, w, out).finally(() => making.delete(key)));
      try { await making.get(key); } catch (e) {
        // Couldn't make a still: send the TV to the original rather than nothing.
        if (e.status === 404) throw e;
        if (query.still) throw new HttpError(404, 'No picture could be made'); // the Studio: never the whole video instead
        console.warn('[fit]', src, e.message);
        res.writeHead(302, { Location: src, 'Cache-Control': 'no-store' }); res.end(); return undefined;
      }
    }
    await sendFile(req, res, out, { cache: 'public, max-age=604800', type: 'image/jpeg' });
    return undefined;
  }, open);
}
