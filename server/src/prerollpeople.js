// Who a pre-roll clip is for: an age rating on the clip against each person's age limit, chosen people only, and the
// tags and genres their parental controls already block. A clip that doesn't fit someone is out of their rotation.
import * as guard from './guard.js';

/** The ages a clip can be given. null = not rated. */
export const AGES = [[0, 'Everyone', 'G, TV-G'], [7, '7+', 'TV-Y7'], [10, '10+', 'PG, TV-PG'], [13, '13+', 'PG-13, TV-14'], [17, '17+', 'R, TV-MA']];
const KNOWN = { 'G': 0, 'TV-Y': 0, 'TV-G': 0, 'U': 0, 'TV-Y7': 7, 'TV-Y7-FV': 7, 'PG': 10, 'TV-PG': 10, 'PG-13': 13, 'TV-14': 13, 'R': 17, 'NC-17': 17, 'TV-MA': 17, 'X': 17 };
/** A title's rating as an age: "PG-13" → 13, "FSK 12" → 12, "NR" → null (unknown). */
export function ageOf(rating) {
  const r = String(rating ?? '').trim().toUpperCase();
  if (r in KNOWN) return KNOWN[r];
  const n = /\b(\d{1,2})\+?[A-Z]?\b/.exec(r);
  return n && +n[1] <= 21 ? +n[1] : null;
}
export const cleanAge = (v) => (v === null || v === '' || v === undefined || !AGES.some(([a]) => a === +v) ? null : +v);

/** The oldest clip age someone's parental controls allow: blocking R means up to 13+. null = no limit. */
export function limitFromRules(rules) {
  const blocked = [];
  for (const r of rules) {
    const test = guard.compile({ blockRatings: r.blockRatings });
    for (const [name, age] of Object.entries(KNOWN)) if (test({ kind: 'movie', tags: [], genres: [], rating: name })) blocked.push(age);
  }
  if (!blocked.length) return null;
  const least = Math.min(...blocked);
  return AGES.map(([a]) => a).filter((a) => a < least).at(-1) ?? 0;
}
/** A person's age limit: set by hand in Pre-rolls → General ('none' or an age), else from their parental controls. */
export function limitFor(profileId, s, rules) {
  const set = s.profileAges?.[profileId];
  if (set === 'none') return null;
  if (set !== undefined && set !== '' && set !== 'auto') return cleanAge(set);
  return limitFromRules(rules);
}
export const rulesFor = async (profile) => (profile ? guard.activeFor(await guard.rules(), profile) : []);

/** Why a clip isn't for this person (or this title), or null when it is. Pure. */
export function notFor(clip, { profile = null, limit = null, rules = [], s = {}, titleRating = null }) {
  const x = clip.extra || {}, age = cleanAge(x.age);
  if (x.people?.length && !(profile && x.people.map(Number).includes(profile.id))) return 'only for certain people';
  if (profile && limit !== null) {
    if (age === null) { if (s.unratedClips === 'hide') return 'has no age rating'; }
    else if (age > limit) return `${age}+, over the age limit`;
  }
  if (s.ageTitle && age !== null) { const t = ageOf(titleRating); if (t !== null && age > t) return `${age}+, and the title is rated ${titleRating}`; }
  for (const r of rules) {
    const why = guard.compile({ blockTags: r.blockTags, blockGenres: r.blockGenres })({ kind: 'clip', tags: clip.tags || [], genres: clip.tags || [], rating: null });
    if (why) return `parental controls block its ${why.replace(/ \(blocked:.*$/, '')}`;
  }
  return null;
}
