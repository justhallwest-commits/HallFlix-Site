// Access hours (Studio → Parental controls): times of the week when chosen profiles can't use HallFlix. The server
// enforces it in every app: signing in is refused, every request is turned away, and a film that is playing is stopped.
// Admins are never blocked, so nobody can lock themselves out of the Studio.
//
// Times are wall-clock times in one saved time zone (the containers run in UTC, so the zone has to be stored).
import { q, getSetting, setSetting } from './db.js';
import { HttpError, readJson } from './http.js';

const DAY = 1440, WEEK = 7 * DAY;
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);

export function validZone(tz) {
  if (typeof tz !== 'string' || !tz) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

/** The minute of the week (Sunday 00:00 = 0) on the clock in a time zone. */
export function minuteOfWeek(now, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map((x) => [x.type, x.value]));
  return NAMES.indexOf(p.weekday) * DAY + +p.hour * 60 + +p.minute;
}

const clock = (m) => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

/** The schedules that cover a profile, as [start, length] in minutes of the week. A window belongs to the day it starts. */
function windows(settings, profileId) {
  return (settings?.rules || []).filter((r) => r.enabled !== false && r.profiles.includes(+profileId))
    .flatMap((r) => r.days.map((d) => [d * DAY + mins(r.from), ((mins(r.to) - mins(r.from) + DAY) % DAY) || DAY]));
}
/** Minutes left in the longest window covering `m`, or 0. */
const leftAt = (list, m) => Math.max(0, ...list.map(([start, length]) => length - ((m - start + WEEK) % WEEK)));

/**
 * Is this profile shut out at `now`? Null, or { until: 'tomorrow at 7:00 AM', minutes } (until null: all week long).
 * Windows that touch or overlap count as one, so "until" is when they really get back in. Pure, so it can be tested.
 */
export function blockedNow(settings, profileId, now = new Date()) {
  const list = windows(settings, profileId);
  if (!list.length) return null;
  const m = minuteOfWeek(now, settings.timeZone);
  let total = 0, step;
  while (total < WEEK && (step = leftAt(list, (m + total) % WEEK)) > 0) total += step;
  if (!total) return null;
  if (total >= WEEK) return { until: null, minutes: WEEK };
  const end = m + total, days = Math.floor(end / DAY) - Math.floor(m / DAY);
  const day = days === 0 ? '' : days === 1 ? 'tomorrow at ' : `${NAMES[Math.floor(end / DAY) % 7]} at `;
  return { until: day + clock(end % DAY), minutes: total };
}

/** Minutes until this profile is next shut out, or null when no schedule covers it. */
export function nextBlock(settings, profileId, now = new Date()) {
  const list = windows(settings, profileId);
  if (!list.length) return null;
  const m = minuteOfWeek(now, settings.timeZone);
  return Math.min(...list.map(([start]) => (start - m + WEEK) % WEEK));
}

const load = async () => { const s = await getSetting('accessHours', null); return { timeZone: validZone(s?.timeZone) ? s.timeZone : 'UTC', set: !!s, rules: s?.rules || [] }; };

/** What to tell a profile that is shut out right now ({ name, message, minutes }), or null when it may come in. */
export async function check(profile) {
  if (!profile || profile.is_admin) return null;
  const b = blockedNow(await load(), profile.id);
  return b && { name: profile.name, minutes: b.minutes, message: b.until ? `HallFlix is off for ${profile.name} until ${b.until}.` : `HallFlix is off for ${profile.name}.` };
}
export async function startsIn(profile) { return !profile || profile.is_admin ? null : nextBlock(await load(), profile.id); }

/** The refusal: `code` lets the website tell it apart from other refusals. */
export function refusal(off) {
  const e = new HttpError(403, off.message);
  e.extra = { code: 'hours' };
  return e;
}

/** Checked and tidied for saving. Throws with a message the Studio can show. */
export function tidy(b, viewers) {
  if (!validZone(b?.timeZone)) throw new HttpError(400, 'Choose a time zone');
  const rules = (Array.isArray(b.rules) ? b.rules : []).slice(0, 100).map((r) => {
    if (!TIME.test(r?.from) || !TIME.test(r?.to)) throw new HttpError(400, 'Every schedule needs a start and an end time');
    const profiles = [...new Set((r.profiles || []).map(Number))].filter((id) => viewers.has(id));
    const days = [...new Set((r.days || []).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d < 7).sort();
    if (r.enabled !== false && !profiles.length) throw new HttpError(400, 'Choose who each schedule is for');
    if (r.enabled !== false && !days.length) throw new HttpError(400, 'Choose at least one day for each schedule');
    return { enabled: r.enabled !== false, profiles, days, from: r.from, to: r.to };
  });
  return { timeZone: b.timeZone, rules };
}

export function routes(r) {
  const admin = { admin: true };
  const viewers = () => q('select id, name, color, avatar from profiles where not is_admin order by id');
  const answer = async () => {
    const s = await load(), people = await viewers();
    return { timeZone: s.set ? s.timeZone : null, rules: s.rules, profiles: people.map((p) => ({ ...p, off: blockedNow(s, p.id) })) };
  };
  r.get('/api/studio/hours', answer, admin);
  r.put('/api/studio/hours', async ({ req }) => {
    await setSetting('accessHours', tidy(await readJson(req), new Set((await viewers()).map((p) => +p.id))));
    return answer();
  }, admin);
}
