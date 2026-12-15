// Studio dashboard: "Needs attention". One list of everything worth a look, each with where to fix it, so the admin
// sees problems before digging through menus: scans, missing details and artwork, pre-roll gaps, disk space, updates.
import fs from 'node:fs';
import { q, q1 } from './db.js';
import { cfg } from './config.js';
import { status as scanStatus } from './scan.js';
import * as tmdb from './tmdb.js';
import * as prerolls from './prerolls.js';
import { describe, disk } from './devices.js';
import { dayOf, inRange } from './look.js';
import { latestBuild, olderVersion } from './releases.js';

const admin = { admin: true };
const LEVELS = { bad: 0, warn: 1, info: 2 };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Days from `from` until the next time a season's start date comes round (0 = today). */
export function daysUntil(token, from = new Date()) {
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (const y of [today.getFullYear(), today.getFullYear() + 1]) {
    const md = dayOf(token, y);
    if (!md) return null;
    const d = new Date(y, +md.slice(0, 2) - 1, +md.slice(3));
    if (d >= today) return Math.round((d - today) / 864e5);
  }
  return null;
}

async function transcoderUp() {
  try { return (await (await fetch(cfg.transcoderUrl + '/status', { signal: AbortSignal.timeout(3000) })).json()) && true; } catch { return false; }
}

/** Everything that needs a look, worst first. `now` and `latest` are for tests. */
export async function attention({ now = new Date(), latest = null } = {}) {
  const out = [];
  const add = (id, level, title, text, href, action) => out.push({ id, level, title, text, href, action });

  // ----- Libraries and scanning
  const libs = await q('select id, name, kind, path from libraries order by position, id');
  if (!libs.length) add('no-libraries', 'warn', 'No libraries yet', 'Add a movie, show, music, book or comic folder and HallFlix will scan it.', '#libraries', 'Add a library');
  for (const l of libs) if (!fs.existsSync(l.path)) add(`lib-missing-${l.id}`, 'bad', `${l.name}: folder not found`, `${l.path} isn’t there. Check the media line in the Docker compose file, or the library’s folder.`, '#libraries', 'Check libraries');
  if (scanStatus.errors.length) add('scan-errors', 'bad', `The last scan hit ${plural(scanStatus.errors.length, 'problem')}`, scanStatus.errors[0], '#health', 'See the problems');
  const skipped = Object.values(scanStatus.skippedTotals).reduce((a, b) => a + b, 0);
  if (skipped) add('skipped', 'warn', `${plural(skipped, 'file')} left out of the last scan`, 'Names HallFlix couldn’t read, unsupported files or empty folders. See which, and why.', '#health', 'See why');

  // ----- Details and artwork (movies and shows: what the home screen and banners lean on)
  const c = await q1(`select count(*) filter (where kind in ('movie','show') and not matched)::int as unmatched,
      count(*) filter (where kind in ('movie','show') and poster is null)::int as posters,
      count(*) filter (where kind in ('movie','show') and backdrop is null)::int as backdrops,
      count(*) filter (where kind in ('book','series','album') and poster is null)::int as covers
    from items`);
  const hasTmdb = !!(await tmdb.tmdbKey());
  if (!hasTmdb) add('tmdb', 'warn', 'No TMDb key yet', 'Without it, movies and shows have no posters, backdrops, cast or descriptions.', '#settings', 'Add a key');
  if (c.unmatched) add('unmatched', 'warn', `${plural(c.unmatched, 'title')} without details`, 'HallFlix couldn’t match these to TMDb. Fix the name or year, or match them by hand.', '#metadata/missing=tmdb', 'Find them');
  if (c.posters) add('posters', 'warn', `${plural(c.posters, 'movie or show', 'movies and shows')} without a poster`, 'They show as a plain tile in rows and search.', '#artwork/missing=poster', 'Add posters');
  if (c.backdrops) add('backdrops', 'info', `${plural(c.backdrops, 'movie or show', 'movies and shows')} without a backdrop`, 'The banner and title pages fall back to the poster.', '#artwork/missing=backdrop', 'Add backdrops');
  if (c.covers) add('covers', 'info', `${plural(c.covers, 'book, comic or album', 'books, comics and albums')} without a cover`, 'Add covers so the shelves don’t show blank tiles.', '#artwork/missing=poster', 'Add covers');

  // ----- Pre-rolls: titles nothing plays before, and rules that can't work
  if (libs.some((l) => l.kind === 'prerolls')) {
    const s = await prerolls.settings();
    if (s.enabled !== false) {
      try {
        const clips = await prerolls.loadClips('order by i.id');
        if (clips.length) {
          const titles = await q(`select id, kind, title, year, genres, studios, rating, tags, library_id from items
            where kind in ('movie','show') and (kind = 'show' or path is not null)`);
          const R = prerolls.reachOf(await prerolls.allRules(s), clips, titles);
          const none = R.classes.none?.length || 0;
          if (none) add('preroll-gaps', 'warn', `Nothing plays before ${plural(none, 'title')}`, 'No pre-roll rule fits them. Add a rule for them, or one that plays before any title.', '#prerolls/coverage', 'See coverage');
        }
        const probs = (await prerolls.health()).filter((x) => x.level === 'bad' || x.level === 'warn');
        if (probs.length) add('preroll-health', probs.some((x) => x.level === 'bad') ? 'bad' : 'warn', probs.length === 1 ? 'A pre-roll setting needs a look' : `${probs.length} pre-roll settings need a look`, probs[0].text, '#prerolls/overview', 'Open pre-rolls');
      } catch { /* the pre-roll page reports its own errors */ }
    }
  }

  // ----- The server: converter, disk space
  if (!(await transcoderUp())) add('transcoder', 'bad', 'The video converter isn’t answering', 'Titles that need converting won’t play until it’s back. Restarting the container usually fixes it.', '#health', 'Open health');
  const seen = new Set();
  for (const d of [{ ...disk(cfg.dataDir), label: 'HallFlix data' }, ...libs.map((l) => ({ ...disk(l.path), label: l.name }))]) {
    if (d.error || !d.total) continue;
    const key = `${d.total}:${Math.round(d.free / (64 * 1024 * 1024))}`; // libraries on one drive share a line
    if (seen.has(key)) continue; seen.add(key);
    const pct = d.free / d.total;
    if (pct < 0.1) add(`disk-${key}`, pct < 0.05 ? 'bad' : 'warn', `Only ${Math.max(1, Math.round(pct * 100))}% space left on the drive with ${d.label}`, `${(d.free / 1e9).toFixed(1)} GB free of ${(d.total / 1e9).toFixed(0)} GB.`, '#health', 'Open health');
  }

  // ----- Updates: a newer server build, and apps that are behind
  const build = latest || await latestBuild();
  if (cfg.sha && build.sha && build.sha !== cfg.sha) {
    add('update', 'info', 'A newer HallFlix is out', `This server runs build ${cfg.sha}; the newest is ${build.sha}${build.built ? `, from ${new Date(build.built).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}. In the NAS’s Docker app, open the hallflix project and press Redeploy to pull it. Your settings are kept.`, '#settings', 'How to update');
  }
  if (build.versionName) {
    const rows = await q(`select ua, device from sessions where seen_at > $1`, [new Date(now - 30 * 864e5)]);
    const behind = rows.map((r) => describe(r.ua || r.device || '')).filter((d) => d.app && olderVersion(d.app, build.versionName));
    if (behind.length) add('apps-behind', 'info', `${plural(behind.length, 'device')} on an older app`, `The newest app is ${build.versionName}. ${[...new Set(behind.map((d) => d.name))].slice(0, 3).join(', ')} can update from the app’s menu or the install link.`, '#devices', 'See devices');
  }

  // ----- Coming up: a season that starts in the next three weeks
  const seasons = await q('select name, starts, ends from seasons where enabled');
  const on = seasons.filter((x) => inRange(x.starts, x.ends, now)).map((x) => x.name);
  for (const x of seasons) {
    if (on.includes(x.name)) continue;
    const n = daysUntil(x.starts, now);
    if (n !== null && n <= 21) add(`season-${x.name}`, 'info', `${x.name} starts ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`}`, 'Its look switches on by itself. Check the backgrounds, sign-in song and pre-rolls are ready.', '#seasons', 'Open seasons');
  }

  out.sort((a, b) => LEVELS[a.level] - LEVELS[b.level]);
  return { items: out, season: on[on.length - 1] || null, checked: now.toISOString(), build: { sha: cfg.sha || null, latest: build.sha || null } };
}

export function routes(r) {
  r.get('/api/studio/attention', async () => attention(), admin);
}
