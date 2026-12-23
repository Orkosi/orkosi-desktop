/**
 * _social-calendar.js — the pure rules of the Social calendar's three views (no React, no request), the website's
 * `pages/Marketing/social/calendar/calendar.js` and the calendar part of its `planning.js`, written without a date
 * library. Tested by test/social-cal-calendar.test.js.
 *
 *   ranges    what each view reads from GET /calendar and how Previous / Next move it
 *   placing   posts per day and per hour, and which hours get a row (empty nights fold into one line)
 *   moving    may a post go to this day or hour, and the body of POST /posts/:id/reschedule
 *   new post  the day and time a "New post" button hands to the composer
 *
 * Every day and hour here is the VIEWER's own (this computer's clock), the same clock the composer's "Day and time"
 * box uses. Only a scheduled post moves (`canMovePost`): this file adds no second rule.
 */

export const VIEWS = ['month', 'week', 'day'];
export const DEFAULT_VIEW = 'month';
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const pad = (n) => String(n).padStart(2, '0');

/** yyyy-mm-dd of a moment in the viewer's time (the key of a calendar cell). */
export function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A yyyy-mm-dd key as a Date at midnight, the viewer's time (null when it is not a real day: 2026-02-31). */
export function dayFromKey(key) {
  if (!DAY_KEY_RE.test(String(key))) return null;
  const [year, month, day] = String(key).split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return dayKey(date) === key ? date : null;
}

const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const plusDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const endOfDay = (d) => new Date(plusDays(midnight(d), 1).getTime() - 1);
/** The Monday of the week a day is in. */
const startOfWeek = (d) => plusDays(midnight(d), -((d.getDay() + 6) % 7));
/** A month later or earlier: a short month ends on its last day (31 January + 1 is 28 February). */
const plusMonths = (d, n) => {
  const first = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last));
};

// ── Ranges ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a view shows around its anchor day: the month's whole weeks (Monday first), the week, or the day. */
export function viewRange(view, date) {
  const day = dayFromKey(date) || midnight(new Date());
  if (view === 'day') return { start: day, end: endOfDay(day) };
  if (view === 'week') {
    const start = startOfWeek(day);
    return { start, end: endOfDay(plusDays(start, 6)) };
  }
  const start = startOfWeek(new Date(day.getFullYear(), day.getMonth(), 1));
  const lastWeek = startOfWeek(new Date(day.getFullYear(), day.getMonth() + 1, 0));
  return { start, end: endOfDay(plusDays(lastWeek, 6)) };
}

/** The day keys a view shows, in order. */
export function viewDays(view, date) {
  const { start, end } = viewRange(view, date);
  const out = [];
  for (let d = start; d.getTime() <= end.getTime(); d = plusDays(d, 1)) out.push(dayKey(d));
  return out;
}

/** Do two anchor days show the same range in a view (the same month grid, the same week, the same day)? */
export function sameRange(view, a, b) {
  return viewRange(view, a).start.getTime() === viewRange(view, b).start.getTime();
}

/** Previous (-1) or next (+1): one month, one week or one day from the anchor. */
export function shiftDate(view, date, step) {
  const day = dayFromKey(date) || new Date();
  if (view === 'day') return dayKey(plusDays(day, step));
  if (view === 'week') return dayKey(plusDays(day, 7 * step));
  return dayKey(plusMonths(day, step));
}

// ── Words ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const words = (value, opts) => {
  const d = value instanceof Date ? value : dayFromKey(value) || new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, opts);
};
/** "09:30" of a moment, the viewer's time (what a post shows on the calendar). */
export const timeLabel = (value) => timeKey(value);
/** "09:00" for the row of an hour. */
export const hourLabel = (hour) => `${pad(hour)}:00`;
/** "Monday 16 November" */
export const dayLabel = (key) => words(key, { weekday: 'long', day: 'numeric', month: 'long' });
/** "Mon", the first line of a week column's heading. */
export const weekdayLabel = (key) => words(key, { weekday: 'short' });
export const dayNumber = (key) => String(Number(String(key).slice(8, 10)));

/** The title of a view: "November 2026", "16 November to 22 November 2026", "Monday 16 November 2026". */
export function rangeLabel(view, date) {
  const { start, end } = viewRange(view, date);
  if (view === 'day') return words(start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (view !== 'week') return words(dayFromKey(date) || start, { month: 'long', year: 'numeric' });
  const last = words(end, { day: 'numeric', month: 'long', year: 'numeric' });
  if (start.getFullYear() !== end.getFullYear()) return `${words(start, { day: 'numeric', month: 'long', year: 'numeric' })} to ${last}`;
  // (the month is said on both sides: "16 November to 22 November 2026" reads right wherever the day goes)
  return `${words(start, { day: 'numeric', month: 'long' })} to ${last}`;
}

// ── Placing posts ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The moment a post sits at: when it is due, else when it went out. A draft without either has no place. */
export const postMoment = (post) => post?.scheduled_at || post?.published_at || null;

/**
 * The posts of GET /calendar (`[{ date, posts }]`) per day of the VIEWER, earliest first. The server groups by the
 * UTC day; a post at 00:30 here may be the day before in UTC, so the groups are rebuilt from each post's own
 * moment. `filterPost` decides what is shown.
 */
export function postsByDay(days, filterPost = () => true) {
  const out = new Map();
  for (const group of days || [])
    for (const post of group?.posts || []) {
      const moment = postMoment(post);
      if (!moment || !filterPost(post)) continue;
      const key = dayKey(moment);
      if (!out.has(key)) out.set(key, []);
      out.get(key).push(post);
    }
  for (const list of out.values()) list.sort((a, b) => new Date(postMoment(a)) - new Date(postMoment(b)));
  return out;
}

/** How many posts sit on these days. */
export const countPosts = (byDay, keys) => keys.reduce((n, key) => n + (byDay.get(key)?.length || 0), 0);

/** The posts of one day per hour of the viewer's clock: `Map(9 → [post, …])`. */
export function postsByHour(posts) {
  const out = new Map();
  for (const post of posts || []) {
    const hour = new Date(postMoment(post)).getHours();
    if (!out.has(hour)) out.set(hour, []);
    out.get(hour).push(post);
  }
  return out;
}

/** The hours that hold a post on any of these days. */
export function busyHours(byDay, keys) {
  const out = new Set();
  for (const key of keys) for (const hour of postsByHour(byDay.get(key)).keys()) out.add(hour);
  return out;
}

/** The hours that always get a row: 07:00 up to 21:00. Outside it an hour gets a row only when a post sits in it. */
export const DAY_HOURS = { from: 7, to: 21 };

/**
 * The rows of the hour grid, top to bottom: `{ type: 'hour', hour }`, or `{ type: 'fold', from, to }` for a run of
 * two or more empty hours outside the day (`to` is the first hour after it). Every hour is a row with `allHours`.
 */
export function hourRows(busy = new Set(), { allHours = false } = {}) {
  const rows = [];
  let run = [];
  const flush = () => {
    if (run.length === 1) rows.push({ type: 'hour', hour: run[0] });
    else if (run.length > 1) rows.push({ type: 'fold', from: run[0], to: run[run.length - 1] + 1 });
    run = [];
  };
  for (let hour = 0; hour < 24; hour += 1) {
    if (allHours || busy.has(hour) || (hour >= DAY_HOURS.from && hour < DAY_HOURS.to)) {
      flush();
      rows.push({ type: 'hour', hour });
    } else run.push(hour);
  }
  flush();
  return rows;
}

// ── Moving a post ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Only a scheduled post with a time moves. */
export const canMovePost = (post) => post?.status === 'scheduled' && Boolean(post?.scheduled_at);

/** Why a post cannot be moved (null when it can), in the words the calendar shows. */
export function moveBlockedReason(post) {
  if (canMovePost(post)) return null;
  if (['published', 'partial'].includes(post?.status)) return 'This post is already published, so its day cannot change.';
  if (post?.status === 'publishing') return 'This post is being published right now.';
  return 'Only a scheduled post can be moved. Schedule this one first.';
}

/** May `post` be dropped on the day `key`? Not on its own day, not on a day already gone. */
export function canDropOn(post, key, today = new Date()) {
  if (!canMovePost(post) || !DAY_KEY_RE.test(String(key))) return false;
  return key !== dayKey(post.scheduled_at) && key >= dayKey(today);
}

/** "09:30" of a moment for a time box (the viewer's time); '' when it is not a moment. */
export function timeKey(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A day key and "HH:MM" as a moment of the viewer's clock (null when either is unreadable). */
export function momentOf(key, time) {
  const day = dayFromKey(key);
  const match = TIME_RE.exec(String(time));
  if (!day || !match) return null;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(match[1]), Number(match[2]));
}

/**
 * Where a post lands when it is dropped on an hour of a day: that hour, with the minutes it already has (a 09:30
 * post dropped on 14:00 goes out at 14:30; on the same hour of another day it keeps 09:30).
 */
export function slotMoment(post, key, hour) {
  const minutes = new Date(post?.scheduled_at).getMinutes();
  return momentOf(key, `${pad(hour)}:${pad(Number.isFinite(minutes) ? minutes : 0)}`);
}

/** May `post` be dropped on this hour? Only a movable post, not where it already is, not a moment already gone. */
export function canDropAt(post, key, hour, now = new Date()) {
  if (!canMovePost(post)) return false;
  const at = slotMoment(post, key, hour);
  if (!at || at.getTime() <= now.getTime()) return false;
  return !(key === dayKey(post.scheduled_at) && hour === new Date(post.scheduled_at).getHours());
}

/**
 * The body of POST /posts/:id/reschedule: a day alone keeps the time of day (`{ date }`), a day and a time is one
 * exact moment (`{ scheduled_at }`, ISO with its offset, as the route's schema asks).
 */
export function rescheduleBody({ date, time = null }) {
  return time ? { scheduled_at: momentOf(date, time).toISOString() } : { date };
}

/**
 * The Move dialog's answer for a day and a time: `{ ok, reason, at, body }`. `reason` is why not: 'locked' (the
 * post cannot move), 'invalid', 'same' (it is already there), 'past_day', 'past_time'. A time left as it was sends
 * the day alone, so the post keeps its time of day exactly as a drop on the month grid does.
 */
export function moveCheck(post, date, time, now = new Date()) {
  if (!canMovePost(post)) return { ok: false, reason: 'locked', at: null, body: null };
  const at = momentOf(date, time);
  if (!at) return { ok: false, reason: 'invalid', at: null, body: null };
  const sameTime = time === timeKey(post.scheduled_at);
  if (sameTime && date === dayKey(post.scheduled_at)) return { ok: false, reason: 'same', at, body: null };
  if (date < dayKey(now)) return { ok: false, reason: 'past_day', at, body: null };
  if (at.getTime() <= now.getTime()) return { ok: false, reason: 'past_time', at, body: null };
  return { ok: true, reason: null, at, body: rescheduleBody({ date, time: sameTime ? null : time }) };
}

// ── New post ──────────────────────────────────────────────────────────────────────────────────────────────────────

const localField = (d) => `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const STEP = 5 * 60 * 1000;
/** The next round five minutes after `now`: the earliest time worth offering inside an hour that has begun. */
const soon = (now) => new Date(Math.floor(now.getTime() / STEP) * STEP + STEP);

/** Is the whole hour behind us (nothing can be scheduled or dropped in it)? */
export function hourIsPast(key, hour, now = new Date()) {
  const start = momentOf(key, hourLabel(hour));
  return !start || start.getTime() + 60 * 60 * 1000 <= now.getTime();
}

/**
 * The value "New post" hands to the composer (`yyyy-mm-ddThh:mm`, the viewer's time), or null when that moment is
 * gone. On an hour: the hour itself, or the next round five minutes when the hour has begun. On a day (no hour):
 * 09:00, or today the next full hour.
 */
export function newPostWhen(key, hour = null, now = new Date()) {
  const day = dayFromKey(key);
  if (!day || key < dayKey(now)) return null;
  if (hour === null) {
    if (key > dayKey(now)) return `${key}T09:00`;
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
    const at = dayKey(next) === key ? next : soon(now);
    return dayKey(at) === key ? localField(at) : null;
  }
  const start = momentOf(key, hourLabel(hour));
  if (start.getTime() > now.getTime()) return localField(start);
  const at = soon(now);
  return dayKey(at) === key && at.getHours() === hour ? localField(at) : null;
}

// ── Keyboard ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Where the arrow keys take the "New post" cursor of the hour grid: up / down along the hours that have a row,
 * left / right along the days, Home / End to the first / last hour. Stays put at an edge; null for another key.
 */
export function moveCursor(cursor, key, days, hours) {
  const dayIndex = Math.max(0, days.indexOf(cursor.day));
  const hourIndex = Math.max(0, hours.indexOf(cursor.hour));
  const at = (d, h) => ({
    day: days[Math.min(days.length - 1, Math.max(0, d))],
    hour: hours[Math.min(hours.length - 1, Math.max(0, h))],
  });
  if (key === 'ArrowUp') return at(dayIndex, hourIndex - 1);
  if (key === 'ArrowDown') return at(dayIndex, hourIndex + 1);
  if (key === 'ArrowLeft') return at(dayIndex - 1, hourIndex);
  if (key === 'ArrowRight') return at(dayIndex + 1, hourIndex);
  if (key === 'Home') return at(dayIndex, 0);
  if (key === 'End') return at(dayIndex, hours.length - 1);
  return null;
}
