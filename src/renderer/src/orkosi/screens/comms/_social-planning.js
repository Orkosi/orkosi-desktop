/**
 * _social-planning.js: the pure rules behind Social > Settings and Analytics (no React, no request), ported from the
 * website's planning.js, tags/tags.js and SocialAnalytics.jsx: the weekly posting-times editor, the names of the
 * server's tag colours and the words of a tag, the rows of the best-times table, and which account's numbers are
 * summed. Tested by test/social-auto-planning.test.js.
 */

// ── Posting times ─────────────────────────────────────────────────────────────────────────────────────────────────

export const WEEKDAYS = [
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
  { value: 6, label: 'Saturday', short: 'Sat' },
  { value: 0, label: 'Sunday', short: 'Sun' },
];

/** The choices of the "Day" box: the working days, every day, then each day alone. */
export const DAY_GROUPS = { weekdays: [1, 2, 3, 4, 5], all: WEEKDAYS.map((d) => d.value) };
export const dayChoices = () => [
  { id: 'weekdays', label: 'Monday to Friday' },
  { id: 'all', label: 'Every day' },
  ...WEEKDAYS.map((d) => ({ id: String(d.value), label: d.label })),
];
/** The weekdays one choice of the box names. */
export const daysOf = (choice) => DAY_GROUPS[choice] || [Number(choice)];

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const slotOrder = (slot) => ((slot.weekday + 6) % 7) * 10000 + Number(slot.time.replace(':', '')); // Monday first

/** Add a time to a weekday: sorted Monday-first, no duplicates, an invalid time is ignored. */
export function addSlot(slots, weekday, time) {
  if (!TIME_RE.test(String(time)) || !WEEKDAYS.some((d) => d.value === Number(weekday))) return slots;
  const next = (slots || []).filter((s) => !(s.weekday === Number(weekday) && s.time === time));
  next.push({ weekday: Number(weekday), time });
  return next.sort((a, b) => slotOrder(a) - slotOrder(b));
}

export function removeSlot(slots, weekday, time) {
  return (slots || []).filter((s) => !(s.weekday === Number(weekday) && s.time === time));
}

/** The slots of each weekday, Monday first: `[{ value, label, short, times: ['09:00', …] }]`. */
export function slotsByWeekday(slots) {
  return WEEKDAYS.map((day) => ({
    ...day,
    times: (slots || [])
      .filter((s) => s.weekday === day.value)
      .map((s) => s.time)
      .sort(),
  }));
}

/** Copy one weekday's times onto the five working days (Monday to Friday). */
export function copyToWeekdays(slots, fromWeekday) {
  const times = (slots || []).filter((s) => s.weekday === Number(fromWeekday)).map((s) => s.time);
  let next = (slots || []).filter((s) => s.weekday === 0 || s.weekday === 6);
  for (const weekday of [1, 2, 3, 4, 5]) for (const time of times) next = addSlot(next, weekday, time);
  return next;
}

/** True when what is on screen differs from what the server holds. */
export function slotsChanged(a, b) {
  const key = (slots) =>
    (slots || [])
      .map((s) => `${s.weekday}:${s.time}`)
      .sort()
      .join(',');
  return key(a) !== key(b);
}

/**
 * The time zones a person can choose from: the ones this computer knows, UTC first, and the current one even when
 * the computer does not list it. `here` is this computer's own zone.
 */
export function timezoneChoices(current, here = '') {
  let list;
  try {
    list = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  } catch {
    list = [];
  }
  if (!list.length) list = ['UTC', 'Europe/Lisbon', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles'];
  if (!list.includes('UTC')) list = ['UTC', ...list];
  for (const extra of [here, current]) if (extra && !list.includes(extra)) list = [extra, ...list];
  return list;
}

// ── Tags ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The server's colour keys (services/marketing/social-tags.js TAG_COLORS) with the name each is called by. */
export const TAG_COLORS = {
  blue: 'Blue',
  orange: 'Orange',
  green: 'Green',
  yellow: 'Yellow',
  pink: 'Pink',
  red: 'Red',
  violet: 'Violet',
  grey: 'Grey',
};
export const TAG_COLOR_KEYS = Object.keys(TAG_COLORS);
export const DEFAULT_TAG_COLOR = TAG_COLOR_KEYS[0];
export const TAG_NAME_MAX = 40;

/** The name of a colour key; a key this build does not know is drawn grey, never nameless. */
export const tagColorName = (key) => TAG_COLORS[key] || TAG_COLORS.grey;
/** The class that paints a tag's dot: a key this build does not know is grey. */
export const tagColorClass = (key) => `is-${TAG_COLORS[key] ? key : 'grey'}`;

/** The swatches to offer: the keys the server sent (`meta.colors`), in its order, minus any this build cannot draw. */
export function swatchKeys(serverKeys) {
  const known = (Array.isArray(serverKeys) ? serverKeys : []).filter((key) => TAG_COLORS[key]);
  return known.length ? known : TAG_COLOR_KEYS;
}

/** How many posts carry a tag, in words. */
export function postCountLabel(count) {
  const n = Number(count) || 0;
  if (n <= 0) return 'Not on a post yet';
  return n === 1 ? 'On 1 post' : `On ${n} posts`;
}

/** What deleting a tag does, said before it is done. */
export function deleteTagWords(count) {
  const n = Number(count) || 0;
  if (n <= 0) return 'No post carries it, so nothing else changes.';
  return `It comes off the ${n === 1 ? 'post' : `${n} posts`} that ${n === 1 ? 'carries' : 'carry'} it. The posts themselves stay exactly as they are.`;
}

/** A name as the server stores it: one line, single spaces, no space at either end. */
export const cleanTagName = (name) =>
  String(name ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/** Why a name cannot be saved, or '' when it can. `exceptId` is the tag being renamed. */
export function tagNameProblem(name, tags = [], exceptId = null) {
  const clean = cleanTagName(name);
  if (!clean) return 'Give the tag a name.';
  if (Array.from(clean).length > TAG_NAME_MAX) return `A tag name has at most ${TAG_NAME_MAX} characters.`;
  const lower = clean.toLowerCase();
  const taken = (tags || []).some((tag) => Number(tag.id) !== Number(exceptId) && cleanTagName(tag.name).toLowerCase() === lower);
  return taken ? `You already have a tag named "${clean}".` : '';
}

// ── Analytics ─────────────────────────────────────────────────────────────────────────────────────────────────────

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LABEL = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

/**
 * GET /best-times → `{ source, note, platforms: [{ platform, slots: [{ weekday: 'mon', times: ['09:00'] }] }] }` as
 * rows: one per platform and weekday with its times. Older shapes ({platform:[slots]}, [{platform,day,hour}]) still map.
 */
export function bestTimeRows(data) {
  if (!data) return [];
  const rows = [];
  const push = (platform, slot) => {
    if (!slot) return;
    const day =
      typeof slot.day === 'number'
        ? DAY_NAMES[slot.day] || String(slot.day)
        : DAY_LABEL[String(slot.weekday || slot.day || '').toLowerCase()] || slot.weekday || slot.day || '—';
    const times = Array.isArray(slot.times)
      ? slot.times
      : slot.hour !== null && slot.hour !== undefined
        ? [typeof slot.hour === 'number' ? `${String(slot.hour).padStart(2, '0')}:00` : String(slot.hour)]
        : slot.time
          ? [slot.time]
          : [];
    if (!times.length) return;
    rows.push({ platform, day, times });
  };
  if (Array.isArray(data)) data.forEach((s) => push(s.platform, s));
  else if (Array.isArray(data.platforms))
    data.platforms.forEach((p) => (Array.isArray(p.slots) ? p.slots.forEach((s) => push(p.platform, s)) : push(p.platform, p)));
  else if (Array.isArray(data.items)) data.items.forEach((s) => push(s.platform, s));
  else if (typeof data === 'object') {
    for (const [platform, slots] of Object.entries(data)) {
      if (Array.isArray(slots)) slots.forEach((s) => push(platform, s));
      else if (slots && typeof slots === 'object') Object.entries(slots).forEach(([weekday, times]) => push(platform, { weekday, times }));
    }
  }
  return rows;
}

/** A number nobody measured is not zero: null when every account has nothing for the key. */
export function measured(rows, key) {
  const values = rows.map((a) => a.latest?.[key]).filter((v) => v !== null && v !== undefined && v !== '');
  return values.length ? values.reduce((n, v) => n + (Number(v) || 0), 0) : null;
}

/** The accounts the sync skipped, with the first reason: `{ count, reason }` or null. */
export function unsupportedOf(syncResult) {
  const skipped = (syncResult?.results || []).filter((r) => r.unsupported);
  return skipped.length ? { count: skipped.length, reason: skipped[0].error || '' } : null;
}
