// Turning file and folder names into titles, years and episode numbers.
import path from 'node:path';

export const VIDEO_EXT = new Set(['mkv', 'mp4', 'm4v', 'mov', 'avi', 'webm', 'ts', 'm2ts', 'wmv', 'mpg', 'mpeg', 'flv']);
export const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
export const ext = (p) => path.extname(p).slice(1).toLowerCase();
export const isVideo = (p) => VIDEO_EXT.has(ext(p));

const RELEASE = /\b(2160p|1080p|1080i|720p|576p|480p|4k|uhd|hdr10?|dv|bluray|blu-ray|brrip|bdrip|webrip|web-dl|webdl|web|hdtv|dvdrip|dvd|remux|x264|x265|h264|h265|hevc|avc|xvid|aac|ac3|dts|atmos|truehd|proper|repack|extended|unrated|remastered|imax|multi|internal|limited)\b/i;
const SKIP_DIRS = new Set(['extras', 'extra', 'featurettes', 'behind the scenes', 'deleted scenes', 'interviews', 'trailers', 'samples', 'sample', 'shorts', 'other', '@eadir', '#recycle', '.recycle']);
export const skipDir = (name) => name.startsWith('.') || SKIP_DIRS.has(name.toLowerCase());
/** Folders the NAS or another computer makes for itself; skipping them is not worth reporting. */
export const systemDir = (name) => name.startsWith('.') || /^(@eadir|#recycle|\$recycle\.bin|lost\+found|__macosx|#snapshot)$/i.test(name);
/** Video formats HallFlix can't add, and the names download apps give files that are still arriving. */
const OTHER_VIDEO_EXT = new Set(['iso', 'img', 'vob', 'divx', 'rmvb', 'rm', '3gp', '3g2', 'ogv', 'ogm', 'asf', 'f4v', 'mts', 'mk3d', 'mxf', 'dv', 'strm']);
const PARTIAL_EXT = new Set(['part', 'partial', '!qb', '!ut', 'crdownload', 'download', 'filepart']);
/** Why a file that is not on the video list was left out, or null when it is simply not a video (artwork, subtitles, .nfo…). */
export function unsupportedReason(name) {
  const e = ext(name);
  if (PARTIAL_EXT.has(e)) return `Looks like a download that hasn't finished (.${e}). It is added once it is complete and renamed`;
  if (OTHER_VIDEO_EXT.has(e)) return `.${e} files aren't supported. Convert it to MKV or MP4`;
  return null;
}
export const skipFile = (name) => /(^sample\.[a-z0-9]+$|[.\-_ ]sample\.[a-z0-9]+$|-trailer\.|-featurette\.|-behindthescenes\.|-deleted\.|-interview\.|-scene\.|-short\.)/i.test(name);

export function tmdbHint(s) {
  const m = /[\[{(]tmdb(?:id)?[-= ](\d+)[\]})]/i.exec(s);
  return m ? +m[1] : null;
}

export function cleanTitle(raw) {
  let s = raw.replace(/[\[{][^\]}]*[\]}]/g, ' ');
  if (!/\s/.test(s.trim())) s = s.replace(/[._]+/g, ' ');
  s = s.replace(/_/g, ' ').replace(/\s+/g, ' ').replace(/[\s\-–(]+$/g, '').replace(/^[\s\-–]+/, '').trim();
  return s;
}

/** "Title (2019)", "Title.2019.1080p.BluRay" or "Title" → { title, year }. */
export function parseTitleYear(raw) {
  const hint = tmdbHint(raw);
  const s = raw.replace(/[\[{(]tmdb(?:id)?[-= ]\d+[\]})]/ig, ' ');
  const paren = /^(.+?)\s*\(((?:19|20)\d{2})\)/.exec(s);
  if (paren) return { title: cleanTitle(paren[1]), year: +paren[2], tmdbId: hint };
  // last standalone year that is not the whole title
  const years = [...s.matchAll(/(?:^|[\s._\-\[])((?:19|20)\d{2})(?=$|[\s._\-\]])/g)];
  for (let i = years.length - 1; i >= 0; i--) {
    const y = years[i];
    const before = s.slice(0, y.index);
    if (cleanTitle(before)) return { title: cleanTitle(before), year: +y[1], tmdbId: hint };
  }
  const rel = RELEASE.exec(s);
  const head = rel && rel.index > 0 ? s.slice(0, rel.index) : s;
  return { title: cleanTitle(head) || cleanTitle(s), year: null, tmdbId: hint };
}

/** A movie file: prefer its own folder's name when that folder carries a year. */
export function parseMovie(file, libRoot) {
  const base = path.basename(file, path.extname(file));
  const dir = path.dirname(file);
  const fromFile = parseTitleYear(base);
  if (path.resolve(dir) !== path.resolve(libRoot)) {
    const fromDir = parseTitleYear(path.basename(dir));
    if (fromDir.year && (!fromFile.year || fromDir.tmdbId)) return { ...fromDir, tmdbId: fromDir.tmdbId || fromFile.tmdbId };
    if (!fromFile.tmdbId && fromDir.tmdbId) fromFile.tmdbId = fromDir.tmdbId;
  }
  return fromFile;
}

// Audio/encode tags that trail episode names in fan and anime releases: "DDP5.1", "10bit", "143.8fps", "1080p".
const ENCODE = /(?:^|[\s._\-])(?:dd\+?p?\d(?:\.\d)?|\d{1,2}bit|\d{3,4}[pi]|\d+(?:\.\d+)?fps|dual[ ._\-]?audio|multi[ ._\-]?subs?)(?=$|[\s._\-\])])/i;
/** A readable episode title from what follows the number, or null when only release tags are left. */
export function episodeTitle(rest) {
  let s = String(rest || '').replace(/[\[{(][^\]})]*[\]})]/g, ' ');
  s = s.split(RELEASE)[0] || '';
  s = s.split(ENCODE)[0] || '';
  s = cleanTitle(s.replace(/^(?:[ ._\-]*[Ee]\d{1,3})+/, ''));
  return s && !/^(?:end|final|fin)$/i.test(s) ? s : null;
}

/** The season a folder stands for: "Season 1", "Season 1 (Saiyan Saga)", "Code Geass Season 2", "Robot Chicken S03 (360p)",
 *  "Season 17 - Power Rangers RPM"; 0 for "Specials"; null when the name carries no season. */
export function folderSeason(name) {
  if (/^specials?$/i.test(name)) return 0;
  const m = /(?:^|[^a-z])(?:season|series)[ ._\-]*(\d{1,3})(?![\d.])/i.exec(name)
    || /^s(\d{1,3})(?![\d.])$/i.exec(name)
    || /(?:^|[ ._\-(\[])s(\d{1,2})(?=$|[ ._\-)\]])/i.exec(name);
  return m ? +m[1] : null;
}

/** Episode numbers from a file name. Understands "S01E02", "1x02", anime-style "Show - 01" and "S2 - 01", "Ep01",
 *  "Turn 01"/"Stage 01", a bare leading "01", and specials such as "S03X02", "S01M01" and "X1 Title".
 *  The season comes from the name, else the folder ("Season 2", "Show S03 (360p)"), else season 1.
 *  special: true marks numbers HallFlix made up for specials, which are not looked up on TMDb. */
export function parseEpisode(file) {
  const base = path.basename(file, path.extname(file));
  const dirName = path.basename(path.dirname(file));
  let m = /[Ss](\d{1,3})[ ._\-]*[Ee](\d{1,3})/.exec(base);
  if (!m) m = /(?:^|[^\d])(\d{1,2})x(\d{2,3})(?!\d)/.exec(base);
  if (m) {
    const rest = cleanTitle(base.slice(m.index + m[0].length).replace(/^(?:[ ._\-]*[Ee]\d{1,3})+/, '').split(RELEASE)[0] || '');
    return { season: +m[1], episode: +m[2], title: rest || null };
  }
  const after = (x) => episodeTitle(base.slice(x.index + x[0].length));
  // specials inside a season: "Robot Chicken S03X02 …" (X), "Sabrina TAS S01M01 …" (M for movie)
  m = /(?:^|[^a-z\d])[Ss](\d{1,2})[XxMm](\d{1,3})(?!\d)/.exec(base);
  if (m) return { season: 0, episode: +m[1] * 100 + +m[2], title: after(m), special: true };
  // anime-style season and number: "Cyberpunk Edgerunners S2 - 01"
  m = /(?:^|[^a-z\d])[Ss](\d{1,2})[ ._]*-[ ._]*(\d{1,4})(?:v\d)?(?!\d)/.exec(base);
  if (m) return { season: +m[1], episode: +m[2], title: after(m) };
  // numbered specials: "X1 South Park Post Covid"
  m = /^X(\d{1,3})(?=[ ._\-])/.exec(base);
  if (m) return { season: 0, episode: +m[1], title: after(m), special: true };
  if (/^(?:bonus|bonus features|ovas?|oads?|movies?|films?)$/i.test(dirName)) return null; // these become specials
  m = /(?:^|[ ._\-])(?:e|ep|episode|turn|stage|chapter)[ ._\-]*(\d{1,4})(?!\d)/i.exec(base) // "Ep01", "Turn 01", "Episode 12"
    || /[ _]-[ _]+(\d{1,4})(?:v\d)?(?=$|[ ._\[(])/.exec(base) //                                    "Cardcaptor Sakura - 01 [1080p]"
    || /^(\d{1,4})(?=[ ._\-]|$)/.exec(base); //                                                       "01 - Pilot"
  if (m && !(m[1].length === 4 && /^(?:19|20)/.test(m[1]))) {
    const season = folderSeason(dirName);
    return { season: season ?? 1, episode: +m[1], title: after(m) };
  }
  return null;
}

export function sortTitle(title) {
  return title.toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/[^\p{L}\p{N} ]/gu, '').trim();
}

/** "Halloween_Bumper-01.mp4" → "Halloween Bumper 01" */
export const clipTitle = (file) => path.basename(file, path.extname(file)).replace(/[._\-]+/g, ' ').replace(/\s+/g, ' ').trim();
