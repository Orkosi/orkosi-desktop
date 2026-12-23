'use strict';

/**
 * blog-calendar.test.js — the rules of the blog's calendar (screens/seo/_blog-calendar.js): the month's weeks,
 * what sits on each day, the words of a day, and the moment an article moves to.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const rules = () => import('../src/renderer/src/orkosi/screens/seo/_blog-calendar.js');

test('a month is six whole weeks from a Monday, asked for as one range', async () => {
  const c = await rules();
  const days = c.monthDays('2026-12-23');
  assert.equal(days.length, 42);
  assert.equal(days[0], '2026-11-30', 'the Monday on or before the first');
  assert.equal(days[41], '2027-01-10');
  assert.equal(c.dayFromKey(days[0]).getDay(), 1);
  const q = c.monthQuery('2026-12-23');
  assert.equal(new Date(q.from).getTime(), c.dayFromKey('2026-11-30').getTime());
  assert.equal(new Date(q.to).getTime(), c.dayFromKey('2027-01-11').getTime(), 'the midnight after the last day');
  assert.equal(c.shiftMonth('2026-12-23', 1), '2027-01-01');
  assert.equal(c.shiftMonth('2026-01-31', -1), '2025-12-01');
  assert.equal(c.dayFromKey('nope'), null);
  assert.equal(c.dayKey('not a date'), '');
});

test('what sits on a day, earliest first, and how it is said', async () => {
  const c = await rules();
  const calendar = {
    items: [
      { id: '1', title: 'Late', status: 'scheduled', at: '2026-12-25T18:00:00' },
      { id: '2', title: 'Early', status: 'published', at: '2026-12-25T08:00:00' },
      { id: '3', title: 'Elsewhere', status: 'published', at: '2026-12-26T08:00:00' },
    ],
    planned: [{ at: '2026-12-25T09:00:00' }, { at: null }],
  };
  const byDay = c.entriesByDay(calendar);
  assert.deepEqual(
    byDay.get('2026-12-25').map((e) => e.title),
    ['Early', 'Autopilot article', 'Late'],
  );
  assert.equal(byDay.get('2026-12-25')[1].kind, 'planned');
  assert.equal(c.daySummary(byDay.get('2026-12-25')), '2 articles, 1 planned by autopilot');
  assert.equal(c.daySummary([]), 'nothing');
  assert.deepEqual(c.countKinds(calendar), { published: 2, scheduled: 1, planned: 2 });
  assert.equal(c.entriesByDay(null).size, 0);
});

test('the moment an article takes on a day, and whether the day is open', async () => {
  const c = await rules();
  const at = c.whenOnDay('2026-12-25', '2026-12-20T14:30:00');
  assert.equal(at.getHours(), 14);
  assert.equal(at.getMinutes(), 30);
  assert.equal(at.getDate(), 25);
  assert.equal(c.whenOnDay('2026-12-25').getHours(), 9, '09:00 when the article has no time of its own');
  const now = new Date(2026, 11, 23, 15, 0);
  assert.equal(c.dayIsOpen('2026-12-23', now), true, 'today is open');
  assert.equal(c.dayIsOpen('2026-12-22', now), false);
  assert.equal(c.dayIsOpen('2027-01-01', now), true);
});
