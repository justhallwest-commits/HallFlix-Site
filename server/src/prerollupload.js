// Add pre-roll clips from the Studio. A file arrives in pieces (so it gets through proxies that limit the size of one
// request), then is made into an MP4 every device can play, kept in HallFlix's own data folder and added as a clip. The
// media folder isn't written to: most installs share it read-only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { cfg } from './config.js';
import { q, q1 } from './db.js';
import { HttpError, readJson, readBody } from './http.js';
import { probe, run } from './probe.js';
import * as names from './names.js';
import * as scan from './scan.js';

const MAX = 2e9, PIECE = 32e6;
export const dir = () => scan.uploadedClips();
const incoming = () => path.join(dir(), '.incoming');
const jobs = new Map(); // id -> { file, name, size, state: receiving | working | done | failed, error, clip }

/** Plays as it is on every HallFlix device: H.264 (8-bit) with AAC or MP3 sound. */
export function ready(p) {
  const v = (p.streams || []).find((s) => s.type === 'video'), a = (p.streams || []).filter((s) => s.type === 'audio');
  return !!v && v.codec === 'h264' && !/10/.test(`${v.pixFmt || v.pix_fmt || ''} ${v.profile || ''}`) && (v.height || 0) <= 1080 && (v.width || 0) <= 1920 && a.every((s) => ['aac', 'mp3'].includes(s.codec));
}
async function free(name) {
  const base = names.clipTitle(name).replace(/[^\p{L}\p{N} _()'-]/gu, '').trim().slice(0, 80) || 'clip';
  for (let n = 1; ; n++) {
    let f = `${base}${n > 1 ? ` ${n}` : ''}.mp4`;
    if (names.skipFile(f) || f.startsWith('.')) f = `Clip ${f}`; // "-trailer" endings would be left out by a scan
    const full = path.join(dir(), f);
    if (!fs.existsSync(full)) return full;
  }
}
async function library() {
  return (await q1(`select * from libraries where kind = 'prerolls' order by id limit 1`))
    || q1(`insert into libraries (name, kind, path, position) values ('Pre-rolls','prerolls',$1,(select coalesce(max(position),0)+1 from libraries)) returning *`, [dir()]);
}
async function finish(job, details) {
  const tmp = `${job.file}.mp4`;
  try {
    let p;
    try { p = await probe(job.file); } catch { throw new Error('That file isn’t a video HallFlix can read'); }
    if (!p.streams?.some((s) => s.type === 'video')) throw new Error('That file has no picture in it');
    if ((p.duration || 0) > 1200) throw new Error('That’s over 20 minutes long. Pre-rolls are meant to be short');
    const copy = ready(p);
    const out = ['-v', 'error', '-y', '-i', job.file, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn', '-map_metadata', '-1',
      ...(copy ? ['-c', 'copy'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-vf', "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2", '-c:a', 'aac', '-b:a', '192k', '-ac', '2']),
      '-movflags', '+faststart', '-f', 'mp4', tmp];
    try { await run(cfg.ffmpeg, out, { timeout: 30 * 60e3 }); } catch (e) { console.error('[pre-roll upload]', e.stderr || e.message); throw new Error(/ENOSPC|No space/i.test(`${e.stderr} ${e.message}`) ? 'The NAS is out of space' : 'HallFlix couldn’t convert that video'); }
    const to = await free(job.name);
    await fs.promises.rename(tmp, to);
    const lib = await library();
    const id = await scan.addClip(lib, to);
    await details(id);
    Object.assign(job, { state: 'done', clip: id });
  } catch (e) {
    Object.assign(job, { state: 'failed', error: String(e.message || e).split('\n')[0].slice(0, 200) });
  } finally {
    for (const f of [job.file, tmp]) await fs.promises.rm(f, { force: true }).catch(() => {});
    setTimeout(() => jobs.delete(job.id), 30 * 60e3).unref?.();
  }
}

/** One at a time: converting is heavy work for a NAS. */
let line = Promise.resolve();

export function routes(r, saveDetails) {
  const admin = { admin: true };
  fs.promises.rm(incoming(), { recursive: true, force: true }).catch(() => {}); // left over from a restart
  r.post('/api/studio/prerolls/upload', async ({ req }) => {
    const b = await readJson(req), name = path.basename(String(b.name || ''));
    if (!names.isVideo(name)) throw new HttpError(400, 'Choose a video file (MP4, MOV, MKV, WebM…)');
    if (!(+b.size > 0)) throw new HttpError(400, 'That file is empty');
    if (+b.size > MAX) throw new HttpError(400, 'That file is over 2 GB. Pre-rolls are meant to be short');
    await fs.promises.mkdir(incoming(), { recursive: true });
    const id = crypto.randomBytes(9).toString('hex');
    const job = { id, name, size: +b.size, at: 0, file: path.join(incoming(), id), state: 'receiving' };
    await fs.promises.writeFile(job.file, '');
    jobs.set(id, job);
    return { id, piece: 8e6 };
  }, admin);
  r.post('/api/studio/prerolls/upload/:id/piece', async ({ req, params, query }) => {
    const job = jobs.get(params.id);
    if (!job || job.state !== 'receiving') throw new HttpError(404, 'That upload has ended. Try again');
    const buf = await readBody(req, PIECE);
    // A piece sent again after a lost answer is already here.
    if (+query.at + buf.length === job.at) return { at: job.at };
    if (+query.at !== job.at || job.busy) throw new HttpError(409, 'A piece arrived out of order. Try again');
    if (job.at + buf.length > job.size) throw new HttpError(400, 'The file is bigger than expected');
    job.busy = true;
    try { await fs.promises.appendFile(job.file, buf); job.at += buf.length; } finally { job.busy = false; }
    return { at: job.at };
  }, admin);
  r.post('/api/studio/prerolls/upload/:id/finish', async ({ req, params }) => {
    const job = jobs.get(params.id), b = await readJson(req);
    if (!job) throw new HttpError(404, 'That upload has ended. Try again');
    if (job.state !== 'receiving') return { state: job.state };
    if (job.at !== job.size) throw new HttpError(409, 'The file didn’t arrive whole. Try again');
    job.state = 'working';
    line = line.then(() => finish(job, (id) => saveDetails(id, b)));
    return { state: job.state };
  }, admin);
  r.get('/api/studio/prerolls/upload/:id', async ({ params }) => {
    const job = jobs.get(params.id);
    if (!job) throw new HttpError(404, 'That upload has ended');
    return { state: job.state, error: job.error, clip: job.clip };
  }, admin);
  r.delete('/api/studio/prerolls/upload/:id', async ({ params }) => {
    const job = jobs.get(params.id);
    if (job?.state === 'receiving') { jobs.delete(job.id); await fs.promises.rm(job.file, { force: true }); }
    return { ok: true };
  }, admin);
  // Only clips added here can be deleted here; files on the NAS are the admin's own.
  r.delete('/api/studio/prerolls/clips/:id', async ({ params }) => {
    const c = await q1(`select id, path from items where id = $1 and kind = 'clip'`, [params.id]);
    if (!c) throw new HttpError(404, 'Clip not found');
    if (path.dirname(c.path) !== dir()) throw new HttpError(400, 'This clip is a file on your NAS. Remove it there, then scan the library');
    await fs.promises.rm(c.path, { force: true });
    await q('delete from items where id = $1', [c.id]);
    return { ok: true };
  }, admin);
}
