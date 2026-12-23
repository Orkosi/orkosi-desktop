/**
 * _blog-calendar.js — the rules of the blog's calendar, without React: which range a month asks the server for,
 * what sits on each day, and the moment an article moves to when it is given another day. The website's
 * calendar/blog-calendar.js, ported; tested in test/blog-calendar.test.js.
 *
 * `calendar` is the answer of GET /api/marketing/blog/calendar: `items` (published and scheduled articles with
 * `at`), `planned` (where autopilot will put its next articles) and `drafts`.
 */

const pad = (n) => String(n).padStart(2, '0');

/** A day as a key, in the viewer's own time: yyyy-mm-dd. */
export function dayKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The day a key names, at midnight of the viewer's own time; null for a key that is not one. */
export function dayFromKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** The six weeks a month is drawn in, from the Monday on or before its first day, as day keys. */
export function monthDays(key) {
  const day = dayFromKey(key);
  const first = new Date(day.getFullYear(), day.getMonth(), 1);
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_v, n) => dayKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + n)));
}

/** What the server is asked for: the month's whole weeks, from the first midnight to the one after the last day. */
export function monthQuery(key) {
  const days = monthDays(key);
  const last = dayFromKey(days[days.length - 1]);
  return { from: dayFromKey(days[0]).toISOString(), to: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).toISOString() };
}

/** The same day in another month: the first of it. */
export function shiftMonth(key, by) {
  const day = dayFromKey(key);
  return dayKey(new Date(day.getFullYear(), day.getMonth() + by, 1));
}

/**
 * Day key → what sits on that day, earliest first. An entry is an article (`kind` = its status) or one of
 * autopilot's planned articles (`kind: 'planned'`, no id of its own).
 * @returns {Map<string, object[]>}
 */
export function entriesByDay(calendar) {
  const byDay = new Map();
  const put = (entry) => {
    if (!entry.at) return;
    const key = dayKey(entry.at);
    if (!key) return;
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(entry);
  };
  for (const item of calendar?.items || []) put({ ...item, kind: item.status });
  for (const [i, slot] of (calendar?.planned || []).entries())
    put({ id: `planned-${i}`, kind: 'planned', at: slot.at, title: 'Autopilot article' });
  for (const list of byDay.values()) list.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  return byDay;
}

/** "2 articles, 1 planned by autopilot" for a day's cell (what a screen reader hears with the date). */
export function daySummary(entries = []) {
  const planned = entries.filter((e) => e.kind === 'planned').length;
  const articles = entries.length - planned;
  const parts = [];
  if (articles) parts.push(`${articles} article${articles === 1 ? '' : 's'}`);
  if (planned) parts.push(`${planned} planned by autopilot`);
  return parts.join(', ') || 'nothing';
}

/** How many of each kind the shown range holds. */
export function countKinds(calendar) {
  const items = calendar?.items || [];
  return {
    published: items.filter((i) => i.status === 'published').length,
    scheduled: items.filter((i) => i.status === 'scheduled').length,
    planned: (calendar?.planned || []).length,
  };
}

/**
 * The moment an article takes on a day: its own time of day when it has one, else 09:00, as a Date.
 * @param {string} key yyyy-mm-dd @param {string|null} [at] the article's current moment
 */
export function whenOnDay(key, at = null) {
  const from = at ? new Date(at) : null;
  const known = from && !Number.isNaN(from.getTime());
  const day = dayFromKey(key);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), known ? from.getHours() : 9, known ? from.getMinutes() : 0);
}

/** Is this day today or later (an article can be scheduled on it)? */
export function dayIsOpen(key, now = new Date()) {
  const day = dayFromKey(key);
  return Boolean(day) && day.getTime() >= new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

/** How an article came to be, in a few words. */
export const ORIGIN_WORDS = Object.freeze({ autopilot: 'written by autopilot', generated: 'drafted by Orkosi', written: 'written by you' });
