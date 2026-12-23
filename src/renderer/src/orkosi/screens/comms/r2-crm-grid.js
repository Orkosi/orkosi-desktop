/**
 * r2-crm-grid.js: the maths of the Bookings agenda, as pure functions (test/r2-crm-grid.test.js), ported from the
 * website's `views/bookings/time-grid.js` and `agenda-model.js`.
 *
 * A business works in ONE time zone (`page.timezone`); the API speaks ISO 8601 UTC. Everything the agenda draws is a
 * calendar day (`YYYY-MM-DD`) and minutes from that day's midnight in the BUSINESS zone, never this computer's. No
 * date library: the zone offset is read from Intl, calendar days are counted in UTC so no daylight-saving hour can
 * shift them. One row per `page.slot_interval_minutes`; the height of a row follows the interval, so a 5-minute
 * business gets a readable hour and a 2-hour one does not get a screen of empty space.
 */

const DAY_MINUTES = 1440;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** The day shown when a business has no working hours yet. */
export const DEFAULT_RANGE = Object.freeze({ startMinute: 8 * 60, endMinute: 20 * 60 });
/** A block is never drawn shorter than this, so a 5-minute appointment keeps a line of text. */
export const MIN_BLOCK_PX = 18;

const pad = (n, width = 2) => String(n).padStart(width, '0');
const formatters = new Map();
const knownZones = new Map();

/** Is `timeZone` a zone Intl knows? A zone it refuses reads as UTC instead of a throw in a render. */
export function isKnownTimeZone(timeZone) {
  if (!timeZone || typeof timeZone !== 'string') return false;
  if (knownZones.has(timeZone)) return knownZones.get(timeZone);
  let known;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    known = true;
  } catch {
    known = false;
  }
  knownZones.set(timeZone, known);
  return known;
}

function partsFormatter(timeZone) {
  const key = isKnownTimeZone(timeZone) ? timeZone : 'UTC';
  let fmt = formatters.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: key,
    });
    formatters.set(key, fmt);
  }
  return fmt;
}

/**
 * The wall clock of an instant in a time zone.
 * @returns {{ date: string, minutes: number, year: number, month: number, day: number, hour: number, minute: number } | null}
 */
export function zonedParts(value, timeZone) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const parts = {};
  for (const p of partsFormatter(timeZone).formatToParts(d)) if (p.type !== 'literal') parts[p.type] = Number(p.value);
  const { year, month, day, hour, minute } = parts;
  return { date: `${pad(year, 4)}-${pad(month)}-${pad(day)}`, minutes: hour * 60 + minute, year, month, day, hour, minute };
}

/**
 * The instant at which a time zone's clock shows `date` + `minutes` from midnight. A time the clock skips (the
 * spring hour) lands on the next valid minute; a time it shows twice (the autumn hour) on the first.
 */
export function zonedToUtc(date, minutes, timeZone) {
  const m = DATE_RE.exec(date || '');
  if (!m) return null;
  const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, Number(minutes) || 0);
  let guess = wall;
  for (let i = 0; i < 3; i += 1) {
    const p = zonedParts(new Date(guess), timeZone);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    if (shown === wall) break;
    guess += wall - shown;
  }
  return new Date(guess);
}

/** The ISO string of a wall-clock time in the business zone (what `starts_at` wants). */
export function zonedIso(date, minutes, timeZone) {
  const d = zonedToUtc(date, minutes, timeZone);
  return d ? d.toISOString() : null;
}

/** Today's calendar day in a time zone. */
export const todayIn = (timeZone, now = new Date()) => zonedParts(now, timeZone).date;

/** A calendar day `n` days after (or before) `date`. */
export function addDays(date, n) {
  const m = DATE_RE.exec(date || '');
  if (!m) return date;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** The weekday of a calendar day: 0 = Sunday … 6 = Saturday (the API's `weekday`). */
export function weekdayOf(date) {
  const m = DATE_RE.exec(date || '');
  if (!m) return 0;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
}

/** The Monday of the week `date` is in, and its seven days. */
export const weekStart = (date) => addDays(date, -((weekdayOf(date) + 6) % 7));
export const weekDates = (date) => [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(weekStart(date), i));

/** The `from` / `to` of a run of calendar days for the API: the first day's midnight to the midnight after the last. */
export const rangeIso = (first, last, timeZone) => ({ from: zonedIso(first, 0, timeZone), to: zonedIso(addDays(last, 1), 0, timeZone) });

/** Minutes from midnight as a clock: 570 → "09:30", 1440 → "24:00". */
export function minutesLabel(minutes) {
  const n = Math.max(0, Math.min(DAY_MINUTES, Math.round(Number(minutes) || 0)));
  return `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
}

/** The pixel height of one grid row (one slot interval), and the pixels per minute that follow from it. */
export function rowHeightPx(interval) {
  const n = Number(interval) > 0 ? Number(interval) : 30;
  return Math.round(Math.min(88, Math.max(20, 12 + n * 0.8)));
}
export function pxPerMinute(interval) {
  const n = Number(interval) > 0 ? Number(interval) : 30;
  return rowHeightPx(n) / n;
}

/**
 * The part of an appointment or a block that falls on one calendar day, in minutes from that day's midnight, or null
 * when it does not touch the day. A block over several days is cut at midnight on each of them.
 */
export function daySegment(item, date, timeZone) {
  const start = new Date(item?.starts_at).getTime();
  const end = new Date(item?.ends_at).getTime();
  const dayStart = zonedToUtc(date, 0, timeZone)?.getTime();
  const dayEnd = zonedToUtc(addDays(date, 1), 0, timeZone)?.getTime();
  if (![start, end, dayStart, dayEnd].every(Number.isFinite)) return null;
  if (end <= dayStart || start >= dayEnd) return null;
  const startMinute = start <= dayStart ? 0 : zonedParts(new Date(start), timeZone).minutes;
  const endMinute = end >= dayEnd ? DAY_MINUTES : zonedParts(new Date(end), timeZone).minutes;
  return endMinute > startMinute ? { startMinute, endMinute } : null;
}

/** The working intervals of a weekday in a `Day[]` week (empty = closed). */
export function intervalsOn(days, weekday) {
  const day = (days || []).find((d) => d && d.weekday === weekday);
  return day && Array.isArray(day.intervals) ? day.intervals : [];
}

/**
 * The hours the grid shows: from the earliest opening to the latest closing of the columns on screen, widened to
 * hold every appointment and block drawn, on whole hours. No hours and nothing drawn → 08:00 to 20:00.
 */
export function gridRange(intervalSets, segments = []) {
  let start = Infinity;
  let end = -Infinity;
  for (const set of intervalSets || [])
    for (const it of set || []) {
      start = Math.min(start, it.start_minute);
      end = Math.max(end, it.end_minute);
    }
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    start = DEFAULT_RANGE.startMinute;
    end = DEFAULT_RANGE.endMinute;
  }
  for (const seg of segments || []) {
    // a block of a whole day says nothing about which hours matter
    if (seg.startMinute === 0 && seg.endMinute === DAY_MINUTES) continue;
    start = Math.min(start, seg.startMinute);
    end = Math.max(end, seg.endMinute);
  }
  const startMinute = Math.max(0, Math.floor(start / 60) * 60);
  const endMinute = Math.min(DAY_MINUTES, Math.ceil(end / 60) * 60);
  return { startMinute, endMinute: Math.max(endMinute, startMinute + 60) };
}

/** The start minute of every row of the grid. */
export function gridRows(range, interval) {
  const step = Number(interval) > 0 ? Number(interval) : 30;
  const rows = [];
  for (let m = range.startMinute; m < range.endMinute; m += step) rows.push(m);
  return rows;
}

/** Where a segment sits in the grid: pixels from the top and its height, cut to the hours shown. */
export function blockBox(segment, range, interval) {
  const ppm = pxPerMinute(interval);
  const start = Math.max(segment.startMinute, range.startMinute);
  const end = Math.min(segment.endMinute, range.endMinute);
  if (end <= start) return null;
  return { top: Math.round((start - range.startMinute) * ppm), height: Math.max(MIN_BLOCK_PX, Math.round((end - start) * ppm)) };
}

/** A minute count rounded to the nearest slot. */
export function snapMinutes(minutes, interval) {
  const step = Number(interval) > 0 ? Number(interval) : 30;
  return Math.round(minutes / step) * step;
}

/**
 * Appointments that overlap share the width of their column. Each gets a `lane` (0-based) and the number of `lanes`
 * of the group it overlaps with, so the caller draws it `1 / lanes` wide at `lane / lanes` from the left.
 */
export function layoutLanes(items) {
  const sorted = [...(items || [])].sort((a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute);
  const out = [];
  let group = [];
  let laneEnds = [];
  let groupEnd = -Infinity;
  const close = () => {
    for (const g of group) out.push({ ...g.item, lane: g.lane, lanes: laneEnds.length });
    group = [];
    laneEnds = [];
    groupEnd = -Infinity;
  };
  for (const item of sorted) {
    if (group.length && item.startMinute >= groupEnd) close();
    let lane = laneEnds.findIndex((end) => end <= item.startMinute);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = item.endMinute;
    groupEnd = Math.max(groupEnd, item.endMinute);
    group.push({ item, lane });
  }
  close();
  return out;
}

/** The bands of the grid outside the working intervals of a column (drawn muted): [{ startMinute, endMinute }]. */
export function closedBands(intervals, range) {
  const open = [...(intervals || [])].sort((a, b) => a.start_minute - b.start_minute);
  const bands = [];
  let cursor = range.startMinute;
  for (const it of open) {
    const start = Math.max(it.start_minute, range.startMinute);
    const end = Math.min(it.end_minute, range.endMinute);
    if (end <= start) continue;
    if (start > cursor) bands.push({ startMinute: cursor, endMinute: start });
    cursor = Math.max(cursor, end);
  }
  if (cursor < range.endMinute) bands.push({ startMinute: cursor, endMinute: range.endMinute });
  return bands;
}

// ── what the agenda shows (the website's agenda-model.js) ─────────────────────────────────────────────────────────

/**
 * The week a person works: their own hours when they have any, else the hours of the business
 * (GET /hours answers `{ business: Day[], staff: { [id]: Day[] } }`).
 */
export function staffWeek(hours, staffId) {
  const own = hours?.staff?.[staffId];
  const hasOwn = Array.isArray(own) && own.some((d) => Array.isArray(d?.intervals) && d.intervals.length > 0);
  return hasOwn ? own : hours?.business || [];
}

/** The working intervals of one person on one calendar day. */
export const workingIntervals = (hours, staffId, date) => intervalsOn(staffWeek(hours, staffId), weekdayOf(date));

/**
 * The people the agenda has a column for: everyone active, plus anyone inactive who still has an appointment in
 * the range on screen (their appointments must not vanish), in the order the API gave.
 */
export function agendaStaff(staff, appointments = []) {
  const busy = new Set((appointments || []).map((a) => a?.staff?.id).filter(Boolean));
  return (staff || []).filter((s) => s.active !== false || busy.has(s.id));
}

/**
 * The columns of the grid. Day view: one per person (only `staffId` when `single`). Week view: the seven days of
 * the week of `date` for `staffId`.
 * @returns {{ key: string, staffId: string, date: string }[]}
 */
export function agendaColumns({ mode, date, staff, staffId, single = false }) {
  const people = staff || [];
  const chosen = people.find((s) => s.id === staffId) || people[0];
  if (!chosen) return [];
  if (mode === 'week') return weekDates(date).map((d) => ({ key: `${chosen.id}|${d}`, staffId: chosen.id, date: d }));
  const shown = single ? [chosen] : people;
  return shown.map((s) => ({ key: `${s.id}|${date}`, staffId: s.id, date }));
}

/** The first and the last calendar day on screen. */
export function agendaDays(mode, date) {
  if (mode !== 'week') return { first: date, last: date };
  const days = weekDates(date);
  return { first: days[0], last: days[6] };
}

/** The day a step of the navigation lands on: a day back or forth in the day view, a week in the week view. */
export const stepDate = (mode, date, direction) => addDays(date, direction * (mode === 'week' ? 7 : 1));

/** The appointments of one column, each with its minutes on that day and its lane among the ones it overlaps. */
export function columnAppointments(appointments, column, timeZone, { withCancelled = false } = {}) {
  const items = [];
  for (const appointment of appointments || []) {
    if (appointment?.staff?.id !== column.staffId) continue;
    if (appointment.status === 'cancelled' && !withCancelled) continue;
    const segment = daySegment(appointment, column.date, timeZone);
    if (segment) items.push({ ...segment, id: appointment.id, appointment });
  }
  return layoutLanes(items);
}

/** The blocks (time off) that cover one column: the person's own and the ones for everyone. */
export function columnBlocks(blocks, column, timeZone) {
  const items = [];
  for (const block of blocks || []) {
    if (block.staff_id && block.staff_id !== column.staffId) continue;
    const segment = daySegment(block, column.date, timeZone);
    if (segment) items.push({ ...segment, id: block.id, block });
  }
  return items;
}

/**
 * The start a new appointment is offered when none was pressed: the next slot from now when `date` is today (in
 * the business zone), else the first working minute of the day, else 09:00.
 */
export function defaultStart({ date, timeZone, interval, intervals, now = new Date() }) {
  const step = Number(interval) > 0 ? Number(interval) : 30;
  const today = zonedParts(now, timeZone);
  if (today && today.date === date) return Math.max(0, Math.min(snapMinutes(today.minutes + step / 2, step), DAY_MINUTES - step));
  const first = [...(intervals || [])].sort((a, b) => a.start_minute - b.start_minute)[0];
  return first ? first.start_minute : 9 * 60;
}

/** Where the line of the current time is drawn in a column, or null when it is not today or outside the hours shown. */
export function nowOffset(now, column, range, interval) {
  if (!now || now.date !== column.date) return null;
  if (now.minutes < range.startMinute || now.minutes >= range.endMinute) return null;
  return Math.round((now.minutes - range.startMinute) * pxPerMinute(interval));
}

/** A row gets an hour label on each full hour; an interval that does not divide the hour (45, 90) labels every row. */
export const labelled = (minute, interval) => (60 % interval === 0 || interval % 60 === 0 ? minute % 60 === 0 : true);
