'use strict';

/**
 * social-cal-calendar.test.js — the pure rules of the Social calendar (screens/comms/_social-calendar.js): the
 * range each view reads, posts placed per day and per hour of this computer's clock, which hours get a row, where a
 * dropped post lands, the body of POST /posts/:id/reschedule, the time "New post" hands to the composer, and the
 * arrow keys. Every date is built in the machine's own time zone, as the calendar does, so it reads the same anywhere.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const TODAY = local(2026, 11, 16, 10, 20); // a Monday
const scheduled = (when, extra = {}) => ({ id: 1, status: 'scheduled', scheduled_at: when.toISOString(), ...extra });
const published = (when) => ({ id: 2, status: 'published', published_at: when.toISOString() });
const load = () => import('../src/renderer/src/orkosi/screens/comms/_social-calendar.js');

test('a day key is a real day or nothing', async () => {
  const { dayKey, dayFromKey } = await load();
  assert.equal(dayKey(dayFromKey('2026-11-16')), '2026-11-16');
  assert.equal(dayFromKey('2026-02-31'), null);
  assert.equal(dayFromKey('16/11/2026'), null);
  assert.equal(dayFromKey(null), null);
});

test('month: the whole weeks around the month, Monday first', async () => {
  const { viewDays, viewRange } = await load();
  const days = viewDays('month', '2026-11-16');
  assert.equal(days[0], '2026-10-26'); // 1 November 2026 is a Sunday
  assert.equal(days[days.length - 1], '2026-12-06');
  assert.equal(days.length, 42);
  const { start, end } = viewRange('month', '2026-11-16');
  assert.equal(start.getTime(), local(2026, 10, 26).getTime());
  assert.equal(end.getTime(), local(2026, 12, 7).getTime() - 1, 'up to the last millisecond of the last day');
  assert.equal(viewDays('month', '2026-02-10').length, 35, 'February 2026 starts on a Sunday: five weeks');
  assert.equal(viewDays('month', '2027-02-10').length, 28, 'February 2027 starts on a Monday and ends on a Sunday');
});

test('week: Monday to Sunday around the day; day: that day alone', async () => {
  const { viewDays, viewRange } = await load();
  assert.deepEqual(viewDays('week', '2026-11-19'), [
    '2026-11-16',
    '2026-11-17',
    '2026-11-18',
    '2026-11-19',
    '2026-11-20',
    '2026-11-21',
    '2026-11-22',
  ]);
  assert.equal(viewDays('week', '2026-11-22')[0], '2026-11-16', 'Sunday closes the week, it does not open one');
  assert.deepEqual(viewDays('day', '2026-11-19'), ['2026-11-19']);
  const day = viewRange('day', '2026-11-19');
  assert.equal(day.start.getTime(), local(2026, 11, 19).getTime());
  assert.equal(day.end.getTime(), local(2026, 11, 20).getTime() - 1);
});

test('Previous and Next move by one month, one week or one day', async () => {
  const { shiftDate, sameRange } = await load();
  assert.equal(shiftDate('month', '2026-11-16', 1), '2026-12-16');
  assert.equal(shiftDate('month', '2026-01-31', 1), '2026-02-28', 'a short month ends on its last day');
  assert.equal(shiftDate('month', '2026-03-31', -1), '2026-02-28');
  assert.equal(shiftDate('week', '2026-11-16', -1), '2026-11-09');
  assert.equal(shiftDate('day', '2026-12-31', 1), '2027-01-01');
  assert.equal(sameRange('month', '2026-11-02', '2026-11-30'), true);
  assert.equal(sameRange('month', '2026-11-30', '2026-12-01'), false);
  assert.equal(sameRange('week', '2026-11-16', '2026-11-22'), true);
  assert.equal(sameRange('week', '2026-11-22', '2026-11-23'), false);
  assert.equal(sameRange('day', '2026-11-16', '2026-11-17'), false);
});

test('the title names the month, the week or the day; a time reads as 24 hour HH:MM', async () => {
  const { rangeLabel, dayLabel, hourLabel, timeLabel } = await load();
  assert.match(rangeLabel('month', '2026-11-16'), /^November 2026$/);
  assert.match(rangeLabel('week', '2026-11-19'), /^(16 November|November 16) to (22 November|November 22,) 2026$/);
  assert.match(rangeLabel('week', '2026-12-01'), /November.* to .*December.*2026$/);
  assert.match(rangeLabel('week', '2026-12-30'), /2026 to .*2027$/);
  assert.match(rangeLabel('day', '2026-11-16'), /Monday.*16.*November.*2026|November 16, 2026/);
  assert.match(dayLabel('2026-11-16'), /Monday/);
  assert.equal(hourLabel(7), '07:00');
  assert.equal(timeLabel(local(2026, 11, 16, 9, 5).toISOString()), '09:05');
  assert.equal(timeLabel(local(2026, 11, 16, 23, 30)), '23:30');
  assert.equal(timeLabel(local(2026, 11, 16, 0, 30)), '00:30');
});

test('a post sits where it is due, else where it went out; a draft without either has no place', async () => {
  const { postMoment, postsByDay, countPosts } = await load();
  const late = scheduled(local(2026, 11, 16, 23, 30), { id: 1 });
  const early = scheduled(local(2026, 11, 17, 0, 30), { id: 2 });
  const out = { ...published(local(2026, 11, 16, 8, 15)), id: 3 };
  assert.equal(postMoment(late), late.scheduled_at);
  assert.equal(postMoment(out), out.published_at);
  assert.equal(postMoment({ id: 9, status: 'draft', created_at: '2026-11-16T10:00:00Z' }), null);
  // the server files by the UTC day: both of these may arrive under the "wrong" key for the viewer
  const fromApi = [
    { date: '2026-11-17', posts: [early, late] },
    { date: '2026-11-15', posts: [out] },
  ];
  const byDay = postsByDay(fromApi);
  assert.deepEqual(
    byDay.get('2026-11-16').map((p) => p.id),
    [3, 1],
  );
  assert.deepEqual(
    byDay.get('2026-11-17').map((p) => p.id),
    [2],
  );
  assert.equal(countPosts(byDay, ['2026-11-16', '2026-11-17', '2026-11-18']), 3);
  assert.equal(postsByDay(null).size, 0);
  const only = postsByDay([{ date: 'x', posts: [late, out, { id: 9, status: 'draft' }] }], (p) => p.status === 'published');
  assert.deepEqual(
    [...only.values()].flat().map((p) => p.id),
    [3],
  );
});

test('a post sits in the hour of the viewer it is due in', async () => {
  const { postsByHour, postsByDay, busyHours } = await load();
  const late = scheduled(local(2026, 11, 16, 23, 30), { id: 1 });
  const early = scheduled(local(2026, 11, 17, 0, 30), { id: 2 });
  const out = { ...published(local(2026, 11, 16, 8, 15)), id: 3 };
  const byHour = postsByHour([out, late]);
  assert.deepEqual([...byHour.keys()], [8, 23]);
  const byDay = postsByDay([{ date: 'x', posts: [late, early, out] }]);
  assert.deepEqual(
    [...busyHours(byDay, ['2026-11-16', '2026-11-17'])].sort((a, b) => a - b),
    [0, 8, 23],
  );
  assert.deepEqual([...busyHours(byDay, ['2026-11-18'])], []);
});

test('which hours get a row: the day between two folded nights, a busy night hour, all 24 on request', async () => {
  const { hourRows, DAY_HOURS } = await load();
  const shape = (rows) => rows.map((r) => (r.type === 'hour' ? r.hour : `${r.from}-${r.to}`));
  assert.deepEqual(shape(hourRows(new Set())), ['0-7', 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, '21-24']);
  assert.deepEqual(DAY_HOURS, { from: 7, to: 21 });
  assert.deepEqual(shape(hourRows(new Set([3, 23]))).slice(0, 4), ['0-3', 3, '4-7', 7]);
  assert.deepEqual(shape(hourRows(new Set([3, 23]))).slice(-3), [20, '21-23', 23]);
  assert.deepEqual(shape(hourRows(new Set([5]))).slice(0, 4), ['0-5', 5, 6, 7], 'a single empty hour is shown: a fold saves nothing');
  const all = hourRows(new Set([9]), { allHours: true });
  assert.equal(all.length, 24);
  assert.ok(all.every((r, i) => r.type === 'hour' && r.hour === i));
});

test('moving a post to a day or an hour', async () => {
  const { momentOf, timeKey, slotMoment, canDropAt, canDropOn, canMovePost, moveBlockedReason } = await load();
  const now = TODAY;
  const post = scheduled(local(2026, 11, 18, 9, 30));
  assert.equal(momentOf('2026-11-18', '14:05').getTime(), local(2026, 11, 18, 14, 5).getTime());
  assert.equal(momentOf('2026-11-18', '24:00'), null);
  assert.equal(momentOf('2026-02-31', '10:00'), null);
  assert.equal(timeKey(post.scheduled_at), '09:30');
  assert.equal(timeKey('nonsense'), '');
  assert.equal(slotMoment(post, '2026-11-20', 14).getTime(), local(2026, 11, 20, 14, 30).getTime(), 'keeps its minutes');
  assert.equal(canDropAt(post, '2026-11-18', 14, now), true);
  assert.equal(canDropAt(post, '2026-11-20', 9, now), true);
  assert.equal(canDropAt(post, '2026-11-18', 9, now), false, 'its own hour');
  assert.equal(canDropAt(post, '2026-11-15', 14, now), false, 'yesterday');
  assert.equal(canDropAt(post, '2026-11-16', 10, now), true, 'the hour has begun, but 10:30 is still ahead at 10:20');
  assert.equal(canDropAt(post, '2026-11-16', 9, now), false, '09:30 today is gone');
  assert.equal(canDropAt(published(local(2026, 11, 10)), '2026-11-20', 9, now), false, 'a published post stays');
  assert.equal(canDropOn(post, '2026-11-20', now), true);
  assert.equal(canDropOn(post, '2026-11-18', now), false, 'its own day');
  assert.equal(canDropOn(post, '2026-11-15', now), false, 'a day gone');
  assert.equal(canDropOn(post, '2026-11-16', now), true, 'today, the time of day is kept');
  assert.equal(canMovePost({ status: 'scheduled' }), false, 'scheduled without a time');
  assert.equal(moveBlockedReason(post), null);
  assert.match(moveBlockedReason({ status: 'published' }), /already published/);
  assert.match(moveBlockedReason({ status: 'publishing' }), /right now/);
  assert.match(moveBlockedReason({ status: 'draft' }), /Only a scheduled post/);
});

test('the body of a reschedule and the Move dialog check', async () => {
  const { rescheduleBody, moveCheck } = await load();
  const now = TODAY;
  const post = scheduled(local(2026, 11, 18, 9, 30));
  assert.deepEqual(rescheduleBody({ date: '2026-11-20' }), { date: '2026-11-20' });
  assert.deepEqual(rescheduleBody({ date: '2026-11-20', time: '14:00' }), { scheduled_at: local(2026, 11, 20, 14, 0).toISOString() });
  assert.deepEqual(moveCheck(post, '2026-11-20', '09:30', now), {
    ok: true,
    reason: null,
    at: local(2026, 11, 20, 9, 30),
    body: { date: '2026-11-20' },
  });
  assert.deepEqual(moveCheck(post, '2026-11-18', '14:00', now).body, { scheduled_at: local(2026, 11, 18, 14, 0).toISOString() });
  assert.equal(moveCheck(post, '2026-11-18', '09:30', now).reason, 'same');
  assert.equal(moveCheck(post, '2026-11-15', '09:30', now).reason, 'past_day');
  assert.equal(moveCheck(post, '2026-11-16', '09:00', now).reason, 'past_time');
  assert.equal(moveCheck(post, '2026-11-18', '', now).reason, 'invalid');
  assert.equal(moveCheck({ status: 'draft' }, '2026-11-18', '09:30', now).reason, 'locked');
});

test('what "New post" hands to the composer, and the hours that are gone', async () => {
  const { newPostWhen, hourIsPast } = await load();
  const now = TODAY; // 10:20
  assert.equal(newPostWhen('2026-11-20', null, now), '2026-11-20T09:00', 'a later day: nine in the morning');
  assert.equal(newPostWhen('2026-11-16', null, now), '2026-11-16T11:00', 'today: the next full hour');
  assert.equal(newPostWhen('2026-11-15', null, now), null, 'a day gone');
  assert.equal(newPostWhen('2026-11-16', 14, now), '2026-11-16T14:00', 'an hour ahead: the hour itself');
  assert.equal(newPostWhen('2026-11-16', 10, now), '2026-11-16T10:25', 'the hour that has begun: the next round five minutes');
  assert.equal(newPostWhen('2026-11-16', 9, now), null, 'an hour gone');
  assert.equal(newPostWhen('2026-11-16', 23, local(2026, 11, 16, 23, 58)), null, 'the five minutes would fall in tomorrow');
  assert.equal(hourIsPast('2026-11-16', 9, now), true);
  assert.equal(hourIsPast('2026-11-16', 10, now), false, 'the hour that has begun is not gone');
  assert.equal(hourIsPast('2026-11-17', 0, now), false);
});

test('the arrow keys walk the New post buttons of the hour grid', async () => {
  const { moveCursor } = await load();
  const days = ['2026-11-16', '2026-11-17', '2026-11-18'];
  const hours = [7, 8, 9, 23];
  const at = { day: '2026-11-17', hour: 8 };
  assert.deepEqual(moveCursor(at, 'ArrowUp', days, hours), { day: '2026-11-17', hour: 7 });
  assert.deepEqual(moveCursor(at, 'ArrowDown', days, hours), { day: '2026-11-17', hour: 9 });
  assert.deepEqual(moveCursor(at, 'ArrowLeft', days, hours), { day: '2026-11-16', hour: 8 });
  assert.deepEqual(moveCursor(at, 'ArrowRight', days, hours), { day: '2026-11-18', hour: 8 });
  assert.deepEqual(moveCursor(at, 'Home', days, hours), { day: '2026-11-17', hour: 7 });
  assert.deepEqual(moveCursor(at, 'End', days, hours), { day: '2026-11-17', hour: 23 });
  assert.deepEqual(moveCursor({ day: '2026-11-16', hour: 7 }, 'ArrowUp', days, hours), { day: '2026-11-16', hour: 7 }, 'stays at the edge');
  assert.equal(moveCursor(at, 'Enter', days, hours), null);
});
