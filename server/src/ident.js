// A TV-safe copy of the welcome ident (Studio → Look and feel → Sign-in page → After signing in).
// Fire TV sticks play only some videos: WebM, HEVC, 10-bit or 4K files often fail, and the ident then ends before it
// starts. So each uploaded ident also gets a 1080p H.264 + AAC copy beside it ("<name>.tv.mp4"), made once in the
// background; the TV and the Android app play that copy, and the original if the copy can't be made.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { cfg } from './config.js';

const making = new Map(); // upload file → promise, so a copy is only made once at a time
let videoTurn = Promise.resolve();

const uploadsDir = () => path.join(cfg.dataDir, 'uploads');

/** "/uploads/ab12.webm" → its file on disk, or null for anything that isn't a video upload. */
function uploadFile(url) {
  const m = /^\/uploads\/([\w-]+\.(mp4|webm|mov|m4v))$/i.exec(String(url || ''));
  if (!m || m[1].includes('.tv.')) return null;
  return path.join(uploadsDir(), m[1]);
}

const tvName = (file) => file.replace(/\.[^.]+$/, '.tv.mp4');

/** The ffmpeg arguments for the copy: at most 1920×1080, H.264 High 4.1, 8-bit 4:2:0, AAC stereo, fast start. */
export function tvArgs(src, out) {
  return ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', src,
    '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn',
    '-vf', "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p",
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-profile:v', 'high', '-level:v', '4.1', '-r', '30',
    '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-movflags', '+faststart', '-f', 'mp4', out];
}

/** Start making the copy if it isn't there yet. Resolves to the copy's URL, or '' if it couldn't be made. */
export function makeTvCopy(url) {
  const file = uploadFile(url);
  if (!file) return Promise.resolve('');
  const out = tvName(file), tvUrl = `/uploads/${path.basename(out)}`;
  if (fs.existsSync(out)) return Promise.resolve(tvUrl);
  if (!fs.existsSync(file)) return Promise.resolve('');
  if (making.has(file)) return making.get(file);
  const tmp = `${out}.part`;
  // One video at a time: a look with several new videos (or the startup catch-up) never runs encoders side by side.
  const job = (videoTurn = videoTurn.then(() => new Promise((resolve) => {
    const ff = spawn('nice', ['-n', '15', cfg.ffmpeg, ...tvArgs(file, tmp)], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    ff.on('error', () => resolve(''));
    ff.on('close', (code) => {
      if (code === 0) { try { fs.renameSync(tmp, out); resolve(tvUrl); return; } catch { /* fall through */ } }
      fs.rm(tmp, { force: true }, () => {});
      if (err) console.warn(`ident: no TV copy of ${url}: ${err.trim().split('\n').at(-1)}`);
      resolve('');
    });
  }))).finally(() => making.delete(file));
  making.set(file, job);
  return job;
}

const VIDEO = /\.(mp4|webm|mov|m4v)$/i;
const LIB_VIDEO_KEYS = ['tileVideo', 'tileBackground', 'background', 'image', 'video'];

/**
 * Every uploaded video a TV may play in a look: welcome idents (main, per-profile, per-device, seasonal), library tile and page
 * videos (the TV app plays the focused library tile's video), and the sign-in page's and title screen's background
 * videos and the title screen's cinematic.
 */
export function identsIn(look) {
  const found = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (o.splash && typeof o.splash.video === 'string' && o.splash.video) found.add(o.splash.video);
    for (const p of Object.values(o.splash?.profiles || {})) if (typeof p?.video === 'string' && p.video) found.add(p.video);
    for (const k of LIB_VIDEO_KEYS) if (typeof o[k] === 'string' && VIDEO.test(o[k])) found.add(o[k]);
    for (const v of Object.values(o)) walk(v);
  };
  walk(look);
  return [...found];
}

/**
 * { original URL → lighter copy URL } for every sign-in video, picture and song whose copy is ready. Copies that are
 * missing are started in the background, so they are ready by the next sign-in. Called when a look is saved, at startup
 * for every look and season, and at boot.
 */
export function tvCopies(look) {
  const map = {};
  for (const url of identsIn(look)) {
    const file = uploadFile(url);
    if (!file) continue;
    if (fs.existsSync(tvName(file))) map[url] = `/uploads/${path.basename(tvName(file))}`;
    else makeTvCopy(url);
  }
  for (const url of picturesIn(look)) {
    const file = picFile(url);
    if (!file) continue;
    const out = picTvName(file);
    if (fs.existsSync(out)) map[url] = `/uploads/${path.basename(out)}`;
    else makeTvPic(url);
  }
  for (const url of songsIn(look)) {
    const file = songFile(url);
    if (!file) continue;
    const out = songLiteName(file);
    if (fs.existsSync(out)) map[url] = `/uploads/${path.basename(out)}`;
    else makeSongCopy(url);
  }
  return map;
}

// ---------- lighter copies of the sign-in pictures ----------
// The character select and title screen pictures are often huge (4000-pixel PNGs with see-through backgrounds): slow to
// download away from home and slow for a Fire TV Stick to decode. Each one gets a copy that fits in 1920×1440 beside it
// ("<name>.lite.webp": WebP keeps the see-through parts at a fraction of a PNG's size), made once in the background,
// one at a time. TVs, phones and the Android app show the copy; computers keep the original.
const PIC = /^\/uploads\/([\w-]+\.(png|jpe?g|webp))$/i;
function picFile(url) {
  const m = PIC.exec(String(url || ''));
  if (!m || /\.(tv|lite)\./.test(m[1])) return null;
  return path.join(uploadsDir(), m[1]);
}
const picTvName = (file) => file.replace(/\.(png|jpe?g|webp)$/i, '.lite.webp');

/** Every uploaded picture on the sign-in screens: each profile's character art, the header and bar art, the title screen. */
export function picturesIn(look) {
  const found = new Set();
  const add = (u) => { if (typeof u === 'string' && PIC.test(u)) found.add(u); };
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    const L = o.login;
    if (L && typeof L === 'object') {
      add(L.image); add(L.logo); add(L.start?.image); add(L.start?.logo);
      const A = L.arena || {};
      add(A.headerImage); add(A.titleImage); add(A.barImage); add(A.emblem); add(A.portraitFrame);
      for (const c of Object.values(A.cast || {})) if (c && typeof c === 'object') { add(c.full); add(c.portrait); add(c.tile); }
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(look);
  return [...found];
}

// Pictures and songs are made one at a time, so a new look full of art never swamps the NAS.
let queue = Promise.resolve();
const queued = new Set();
function inTurn(file, job) {
  if (queued.has(file)) return;
  queued.add(file);
  queue = queue.then(job).catch(() => {}).finally(() => queued.delete(file));
}

/** Run ffmpeg into `tmp`, then move it to `out`. Resolves true when the copy was made. */
function encode(args, tmp, out, url) {
  return new Promise((resolve) => {
    const ff = spawn('nice', ['-n', '15', cfg.ffmpeg, '-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args, tmp], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err = (err + d).slice(-1000); });
    const done = (ok) => {
      if (ok) { try { fs.renameSync(tmp, out); } catch { ok = false; } }
      if (!ok) { fs.rm(tmp, { force: true }, () => {}); if (err) console.warn(`ident: no light copy of ${url}: ${err.trim().split('\n').at(-1)}`); }
      resolve(ok);
    };
    ff.on('error', () => done(false));
    ff.on('close', (code) => done(code === 0));
  });
}

function makeTvPic(url) {
  const file = picFile(url);
  if (!file || !fs.existsSync(file)) return;
  const out = picTvName(file), tmp = out.replace(/\.lite\.webp$/, '.lite.part.webp');
  const photo = /\.jpe?g$/i.test(file);
  inTurn(file, () => encode(['-i', file, '-frames:v', '1',
    '-vf', `scale='min(1920,iw)':'min(1440,ih)':force_original_aspect_ratio=decrease:flags=lanczos,format=${photo ? 'yuv420p' : 'yuva420p'}`,
    '-c:v', 'libwebp', '-quality', '82', '-compression_level', '4', '-f', 'webp'], tmp, out, url));
}

// ---------- lighter copies of the sign-in music ----------
// Songs uploaded for the sign-in music can be WAV or FLAC (30-50 MB each) or high-bitrate files. Each one that is bigger
// than it needs to be gets a 160 kbps MP3 copy beside it ("<name>.lite.mp3"); an MP3 that is already light is used as is.
const SONG = /^\/uploads\/([\w-]+\.(mp3|m4a|aac|ogg|oga|opus|wav|flac))$/i;
function songFile(url) {
  const m = SONG.exec(String(url || ''));
  if (!m || /\.(tv|lite)\./.test(m[1])) return null;
  return path.join(uploadsDir(), m[1]);
}
const songLiteName = (file) => file.replace(/\.[^.]+$/, '.lite.mp3');
const lightEnough = new Set(); // MP3s checked and found small enough: no copy needed

/** Every uploaded song on the sign-in screens. */
export function songsIn(look) {
  const found = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    const tracks = o.login?.music?.tracks;
    if (Array.isArray(tracks)) for (const t of tracks) { const u = typeof t === 'string' ? t : t?.url; if (typeof u === 'string' && SONG.test(u.trim())) found.add(u.trim()); }
    for (const v of Object.values(o)) walk(v);
  };
  walk(look);
  return [...found];
}

function makeSongCopy(url) {
  const file = songFile(url);
  if (!file || lightEnough.has(file) || !fs.existsSync(file)) return;
  const out = songLiteName(file), tmp = out.replace(/\.lite\.mp3$/, '.lite.part.mp3');
  inTurn(file, async () => {
    if (/\.mp3$/i.test(file)) {
      const rate = await new Promise((resolve) => {
        const p = spawn(cfg.ffprobe, ['-v', 'error', '-show_entries', 'format=bit_rate', '-of', 'csv=p=0', file], { stdio: ['ignore', 'pipe', 'ignore'] });
        let o = ''; p.stdout.on('data', (d) => { o += d; });
        p.on('error', () => resolve(0)); p.on('close', () => resolve(+o.trim() || 0));
      });
      if (rate > 0 && rate <= 200_000) { lightEnough.add(file); return; }
    }
    await encode(['-i', file, '-map', '0:a:0', '-vn', '-c:a', 'libmp3lame', '-b:a', '160k', '-ac', '2', '-f', 'mp3'], tmp, out, url);
  });
}
