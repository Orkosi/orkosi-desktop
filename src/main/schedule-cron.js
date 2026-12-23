'use strict';

/**
 * schedule-cron.js — times written as a cron expression ("0 9 * * 1-5"): read, checked, and the next one found, by
 * the computer's own clock. Five fields: minute, hour, day of the month, month, day of the week.
 *
 * Adapted from Orca (https://github.com/stablyai/orca, src/shared/automations/scheduling:
 * automation-cron-field-parsing.ts, automation-cron-occurrence.ts, automation-schedule-parsing.ts,
 * automation-schedule-occurrences.ts and automation-schedules.ts), with only the computer's own time zone.
 *
 * MIT License
 *
 * Copyright (c) 2026 Lovecast Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 * THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */

// The dialect (vixie/POSIX):
// - `N/step` is the open-ended sequence `N-max/step`; a bare `N` is only itself.
// - A day field is restricted when no term of it ranges over a star, so `1-31` restricts but `*/2` does not. When both
//   day fields are restricted the day matches on either; otherwise on both.
// - A step is at most the count of distinct values the field holds: 90 on minutes is never "every 90 minutes".
const MONTH_NAMES = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const DAY_NAMES = {
  ...{ SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 },
  ...{ SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 },
};
const MINUTE_MS = 60 * 1000;
const MINUTES_PER_DAY = 24 * 60;
const DAY_MS = MINUTES_PER_DAY * MINUTE_MS;
// 29 February can be eight years away, across a century that is no leap year
const SCAN_DAYS = 9 * 366;
const MAX_LENGTH = 200;

const numberOf = (value) => (/^\d+$/.test(value) ? Number(value) : Number.NaN);

function parseField({ value, min, max, field, names = null, normalize = (n) => n, distinct = max - min + 1 }) {
  const wrong = () => new Error(`The ${field} of that expression cannot be read.`);
  const read = (text) => {
    const parsed = names?.[text.toUpperCase()] ?? numberOf(text);
    if (!Number.isInteger(parsed)) throw wrong();
    return parsed;
  };
  const result = new Set();
  for (const part of value.split(',')) {
    const [range, stepPart, extra] = part.split('/');
    if (!range || extra !== undefined) throw wrong();
    const step = stepPart === undefined ? 1 : numberOf(stepPart);
    if (!Number.isInteger(step) || step < 1) throw wrong();
    if (step > distinct) throw new Error(`The step of the ${field} is a number from 1 to ${distinct}.`);
    let start;
    let end;
    if (range === '*') {
      start = min;
      end = max;
    } else if (range.includes('-')) {
      const ends = range.split('-');
      if (ends.length !== 2 || !ends[0] || !ends[1]) throw wrong();
      start = read(ends[0]);
      end = read(ends[1]);
      // a named Sunday at the end of a range means 7 when the range would otherwise run backwards; a 0 stays 0
      if (start > end && end === normalize(max) && names?.[ends[1].toUpperCase()] === end) end = max;
    } else {
      start = read(range);
      end = stepPart === undefined ? start : max;
    }
    if (start < min || start > max || end < min || end > max || start > end) throw wrong();
    for (let n = start; n <= end; n += step) result.add(normalize(n));
  }
  return result;
}

const isRestricted = (field) => !field.split(',').some((term) => term.split('/')[0] === '*');

/** The five fields of an expression, as sets of numbers; throws with plain words on what is not one. @param {string} text */
function parseCron(text) {
  const expression = String(text ?? '').trim();
  const parts = expression.split(/\s+/);
  if (parts.length !== 5 || expression.length > MAX_LENGTH) {
    throw new Error('A cron expression has five fields: minute, hour, day of the month, month, day of the week.');
  }
  const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;
  return {
    minutes: parseField({ value: minute, min: 0, max: 59, field: 'minute' }),
    hours: parseField({ value: hour, min: 0, max: 23, field: 'hour' }),
    daysOfMonth: parseField({ value: dayOfMonth, min: 1, max: 31, field: 'day of the month' }),
    months: parseField({ value: month, min: 1, max: 12, field: 'month', names: MONTH_NAMES }),
    daysOfWeek: parseField({
      value: dayOfWeek,
      min: 0,
      max: 7,
      field: 'day of the week',
      names: DAY_NAMES,
      normalize: (n) => (n === 7 ? 0 : n),
      distinct: 7,
    }),
    dayOfMonthRestricted: isRestricted(dayOfMonth),
    dayOfWeekRestricted: isRestricted(dayOfWeek),
    // no star in the minute or the hour: each time is one moment of the clock, so a change of the clock (summer time)
    // must not skip it or run it twice
    fixedTime: isRestricted(minute) && isRestricted(hour),
  };
}

function dateMatches(rule, { month, day, weekday }) {
  if (!rule.months.has(month)) return false;
  const byMonth = rule.daysOfMonth.has(day);
  const byWeek = rule.daysOfWeek.has(weekday);
  return rule.dayOfMonthRestricted && rule.dayOfWeekRestricted ? byMonth || byWeek : byMonth && byWeek;
}
const localDate = (d) => ({ month: d.getMonth() + 1, day: d.getDate(), weekday: d.getDay() });
const utcDate = (ms) => {
  const d = new Date(ms);
  return { month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
};

/** The next time of fixed moments: a repeated hour runs once, on its first pass; a skipped one runs that much later. */
function nextFixed(rule, after) {
  const day = new Date(after);
  day.setHours(0, 0, 0, 0);
  for (let i = 0; i < SCAN_DAYS; i += 1) {
    if (dateMatches(rule, localDate(day))) {
      let nearest = null;
      for (const hour of rule.hours) {
        for (const minute of rule.minutes) {
          const at = new Date(day).setHours(hour, minute, 0, 0);
          if (at > after && (nearest === null || at < nearest)) nearest = at;
        }
      }
      if (nearest !== null) return nearest;
    }
    day.setDate(day.getDate() + 1);
    day.setHours(0, 0, 0, 0);
  }
  return null;
}

/** The next matching minute, walked one by one near a day that can match, so both passes of a repeated hour are met. */
function nextMinute(rule, after) {
  let at = (Math.floor(after / MINUTE_MS) + 1) * MINUTE_MS;
  let left = SCAN_DAYS * MINUTES_PER_DAY;
  while (left > 0) {
    // a day of the clock within a UTC day is that date or the one beside it
    if (at % DAY_MS === 0 && ![-1, 0, 1].some((d) => dateMatches(rule, utcDate(at + d * DAY_MS)))) {
      at += DAY_MS;
      left -= MINUTES_PER_DAY;
      continue;
    }
    const d = new Date(at);
    if (rule.minutes.has(d.getMinutes()) && rule.hours.has(d.getHours()) && dateMatches(rule, localDate(d))) return at;
    at += MINUTE_MS;
    left -= 1;
  }
  return null;
}

/** The next time of an expression, strictly after `after`; null when it has none (30 February). @param {string} cron @param {Date} after */
function nextCron(cron, after) {
  const rule = parseCron(cron);
  const at = rule.fixedTime ? nextFixed(rule, after.getTime()) : nextMinute(rule, after.getTime());
  return at === null ? null : new Date(at);
}

const only = (values) => (values.size === 1 ? [...values][0] : null);
const isRange = (values, min, max) => values.size === max - min + 1;

/**
 * What an expression comes to when it is one of the usual ways: every hour at a minute, or a time of day on some days
 * of the week (0 is Sunday). Null for any other.
 * @param {string} cron @returns {{ minute: number, hour?: number, days?: number[] }|null}
 */
function usualOf(cron) {
  const rule = parseCron(cron);
  const minute = only(rule.minutes);
  const hour = only(rule.hours);
  const everyDate = isRange(rule.daysOfMonth, 1, 31);
  const everyWeekday = isRange(rule.daysOfWeek, 0, 6);
  if (minute === null || !isRange(rule.months, 1, 12)) return null;
  // with both day fields restricted the day matches on either: one that names every day decides
  const either = rule.dayOfMonthRestricted && rule.dayOfWeekRestricted;
  const everyDay = either ? everyDate || everyWeekday : everyDate && everyWeekday;
  if (isRange(rule.hours, 0, 23) && everyDay) return { minute };
  if (hour === null) return null;
  if (everyDay) return { minute, hour, days: [0, 1, 2, 3, 4, 5, 6] };
  return everyDate && !either ? { minute, hour, days: [...rule.daysOfWeek].sort((a, b) => a - b) } : null;
}

/** The fewest minutes between two runs of an expression within a day. @param {string} cron */
function closestMinutes(cron) {
  const { minutes, hours } = parseCron(cron);
  const all = [...minutes].sort((a, b) => a - b);
  let least = Infinity;
  for (let i = 1; i < all.length; i += 1) least = Math.min(least, all[i] - all[i - 1]);
  // from the last of one hour to the first of the next, when two hours that follow each other are both named
  if ([...hours].some((h) => hours.has((h + 1) % 24))) least = Math.min(least, all[0] + 60 - all.at(-1));
  return least;
}

module.exports = { parseCron, nextCron, usualOf, closestMinutes };
