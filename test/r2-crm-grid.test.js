'use strict';

/**
 * r2-crm-grid.test.js — the maths of the Bookings agenda (screens/comms/r2-crm-grid.js): a day on the clock of the
 * business, the hours the grid shows, where an appointment sits, lanes when two overlap, the closed bands, the
 * columns of a day and a week, and the start a new appointment is offered.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/comms/r2-crm-grid.js');
const TZ = 'Europe/Lisbon';

test('an instant reads on the clock of the business, and back', async () => {
  const { zonedParts, zonedIso, todayIn, isKnownTimeZone } = await load();
  // 10:00 UTC in July is 11:00 in Lisbon (summer time)
  const p = zonedParts('2026-07-14T10:00:00Z', TZ);
  assert.equal(p.date, '2026-07-14');
  assert.equal(p.minutes, 11 * 60);
  assert.equal(zonedIso('2026-07-14', 11 * 60, TZ), '2026-07-14T10:00:00.000Z');
  // in December there is no offset
  assert.equal(zonedIso('2026-12-14', 9 * 60, TZ), '2026-12-14T09:00:00.000Z');
  assert.equal(todayIn(TZ, new Date('2026-12-14T23:30:00Z')), '2026-12-14');
  assert.equal(isKnownTimeZone('Mars/Olympus'), false);
  assert.equal(zonedParts('2026-12-14T09:00:00Z', 'Mars/Olympus').minutes, 9 * 60); // read as UTC, never a throw
  assert.equal(zonedParts('not a date', TZ), null);
});

test('days are counted on the calendar: weekday, the Monday of a week, a run of days for the API', async () => {
  const { addDays, weekdayOf, weekStart, weekDates, rangeIso } = await load();
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(weekdayOf('2026-12-14'), 1); // a Monday
  assert.equal(weekStart('2026-12-20'), '2026-12-14'); // a Sunday belongs to the week that began on Monday
  assert.deepEqual(weekDates('2026-12-16').slice(0, 2), ['2026-12-14', '2026-12-15']);
  assert.deepEqual(rangeIso('2026-12-14', '2026-12-14', TZ), { from: '2026-12-14T00:00:00.000Z', to: '2026-12-15T00:00:00.000Z' });
});

test('the hours shown come from the working hours, widened for what is drawn, on whole hours', async () => {
  const { gridRange, gridRows, DEFAULT_RANGE, minutesLabel } = await load();
  assert.deepEqual(gridRange([]), DEFAULT_RANGE);
  const nine = [{ start_minute: 9 * 60 + 30, end_minute: 18 * 60 }];
  assert.deepEqual(gridRange([nine]), { startMinute: 9 * 60, endMinute: 18 * 60 });
  assert.deepEqual(gridRange([nine], [{ startMinute: 7 * 60 + 15, endMinute: 8 * 60 }]), { startMinute: 7 * 60, endMinute: 18 * 60 });
  // a block of a whole day does not widen the hours
  assert.deepEqual(gridRange([nine], [{ startMinute: 0, endMinute: 1440 }]), { startMinute: 9 * 60, endMinute: 18 * 60 });
  assert.deepEqual(gridRows({ startMinute: 540, endMinute: 660 }, 30), [540, 570, 600, 630]);
  assert.equal(minutesLabel(570), '09:30');
  assert.equal(minutesLabel(1440), '24:00');
});

test('a row follows the slot interval; an appointment sits by its minutes and keeps a line of text', async () => {
  const { rowHeightPx, pxPerMinute, blockBox, MIN_BLOCK_PX, daySegment } = await load();
  assert.equal(rowHeightPx(5), 20);
  assert.equal(rowHeightPx(30), 36);
  assert.equal(rowHeightPx(120), 88);
  const range = { startMinute: 8 * 60, endMinute: 20 * 60 };
  const box = blockBox({ startMinute: 10 * 60, endMinute: 11 * 60 }, range, 30);
  assert.equal(box.top, Math.round(120 * pxPerMinute(30)));
  assert.equal(box.height, Math.round(60 * pxPerMinute(30)));
  assert.equal(blockBox({ startMinute: 10 * 60, endMinute: 10 * 60 + 5 }, range, 30).height, MIN_BLOCK_PX);
  assert.equal(blockBox({ startMinute: 21 * 60, endMinute: 22 * 60 }, range, 30), null);
  // an appointment of the day, its minutes on the clock of the business
  const a = { starts_at: '2026-12-14T10:00:00Z', ends_at: '2026-12-14T11:00:00Z' };
  assert.deepEqual(daySegment(a, '2026-12-14', TZ), { startMinute: 600, endMinute: 660 });
  assert.equal(daySegment(a, '2026-12-15', TZ), null);
  // a block over two days is cut at midnight on each
  const b = { starts_at: '2026-12-14T22:00:00Z', ends_at: '2026-12-15T02:00:00Z' };
  assert.deepEqual(daySegment(b, '2026-12-14', TZ), { startMinute: 1320, endMinute: 1440 });
  assert.deepEqual(daySegment(b, '2026-12-15', TZ), { startMinute: 0, endMinute: 120 });
});

test('appointments that overlap share the width; the closed bands are what is not worked', async () => {
  const { layoutLanes, closedBands } = await load();
  const lanes = layoutLanes([
    { id: 'a', startMinute: 600, endMinute: 660 },
    { id: 'b', startMinute: 630, endMinute: 690 },
    { id: 'c', startMinute: 700, endMinute: 760 },
  ]);
  assert.deepEqual(
    lanes.map((l) => [l.id, l.lane, l.lanes]),
    [
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 0, 1],
    ],
  );
  const range = { startMinute: 480, endMinute: 1200 };
  const work = [
    { start_minute: 540, end_minute: 780 },
    { start_minute: 840, end_minute: 1080 },
  ];
  assert.deepEqual(closedBands(work, range), [
    { startMinute: 480, endMinute: 540 },
    { startMinute: 780, endMinute: 840 },
    { startMinute: 1080, endMinute: 1200 },
  ]);
  assert.deepEqual(closedBands([], range), [{ startMinute: 480, endMinute: 1200 }]);
});

test('the columns: one per person on a day, the seven days of a week for one person; a person with no own hours follows the business', async () => {
  const { agendaColumns, agendaDays, stepDate, staffWeek, workingIntervals, agendaStaff } = await load();
  const staff = [
    { id: 'p1', name: 'Lena' },
    { id: 'p2', name: 'Rute' },
  ];
  assert.deepEqual(
    agendaColumns({ mode: 'day', date: '2026-12-14', staff, staffId: 'p1' }).map((c) => c.key),
    ['p1|2026-12-14', 'p2|2026-12-14'],
  );
  assert.deepEqual(
    agendaColumns({ mode: 'day', date: '2026-12-14', staff, staffId: 'p2', single: true }).map((c) => c.key),
    ['p2|2026-12-14'],
  );
  const week = agendaColumns({ mode: 'week', date: '2026-12-16', staff, staffId: 'p2' });
  assert.equal(week.length, 7);
  assert.equal(week[0].key, 'p2|2026-12-14');
  assert.deepEqual(agendaColumns({ mode: 'day', date: '2026-12-14', staff: [] }), []);
  assert.deepEqual(agendaDays('week', '2026-12-16'), { first: '2026-12-14', last: '2026-12-20' });
  assert.equal(stepDate('week', '2026-12-14', 1), '2026-12-21');
  assert.equal(stepDate('day', '2026-12-14', -1), '2026-12-13');
  const hours = {
    business: [{ weekday: 1, intervals: [{ start_minute: 540, end_minute: 1080 }] }],
    staff: { p2: [{ weekday: 1, intervals: [{ start_minute: 600, end_minute: 900 }] }], p3: [{ weekday: 1, intervals: [] }] },
  };
  assert.equal(staffWeek(hours, 'p1'), hours.business);
  assert.equal(staffWeek(hours, 'p2'), hours.staff.p2);
  assert.equal(staffWeek(hours, 'p3'), hours.business); // rows with no interval: they follow the business
  assert.deepEqual(workingIntervals(hours, 'p2', '2026-12-14'), [{ start_minute: 600, end_minute: 900 }]);
  assert.deepEqual(workingIntervals(hours, 'p2', '2026-12-15'), []);
  // someone inactive keeps a column while an appointment of theirs is on screen
  const all = [...staff, { id: 'p9', name: 'Gone', active: false }];
  assert.equal(agendaStaff(all, []).length, 2);
  assert.equal(agendaStaff(all, [{ staff: { id: 'p9' } }]).length, 3);
});

test('what falls in a column, and the start offered to a new appointment', async () => {
  const { columnAppointments, columnBlocks, defaultStart, nowOffset } = await load();
  const column = { key: 'p1|2026-12-14', staffId: 'p1', date: '2026-12-14' };
  const rows = [
    { id: 'a1', staff: { id: 'p1' }, status: 'confirmed', starts_at: '2026-12-14T10:00:00Z', ends_at: '2026-12-14T11:00:00Z' },
    { id: 'a2', staff: { id: 'p1' }, status: 'cancelled', starts_at: '2026-12-14T12:00:00Z', ends_at: '2026-12-14T13:00:00Z' },
    { id: 'a3', staff: { id: 'p2' }, status: 'confirmed', starts_at: '2026-12-14T10:00:00Z', ends_at: '2026-12-14T11:00:00Z' },
  ];
  assert.deepEqual(
    columnAppointments(rows, column, TZ).map((i) => i.id),
    ['a1'],
  );
  assert.deepEqual(
    columnAppointments(rows, column, TZ, { withCancelled: true }).map((i) => i.id),
    ['a1', 'a2'],
  );
  const blocks = [
    { id: 'b1', staff_id: 'p2', starts_at: '2026-12-14T09:00:00Z', ends_at: '2026-12-14T12:00:00Z' },
    { id: 'b2', staff_id: null, starts_at: '2026-12-14T15:00:00Z', ends_at: '2026-12-14T16:00:00Z' },
  ];
  assert.deepEqual(
    columnBlocks(blocks, column, TZ).map((i) => i.id),
    ['b2'],
  );
  // another day: the first working minute, else 09:00; today: the next slot from now
  assert.equal(defaultStart({ date: '2026-12-15', timeZone: TZ, interval: 30, intervals: [{ start_minute: 600, end_minute: 900 }] }), 600);
  assert.equal(defaultStart({ date: '2026-12-15', timeZone: TZ, interval: 30, intervals: [] }), 540);
  const now = new Date('2026-12-14T10:20:00Z');
  assert.equal(defaultStart({ date: '2026-12-14', timeZone: TZ, interval: 30, intervals: [], now }), 630);
  const range = { startMinute: 480, endMinute: 1200 };
  assert.equal(nowOffset({ date: '2026-12-14', minutes: 540 }, column, range, 30), 72);
  assert.equal(nowOffset({ date: '2026-12-15', minutes: 540 }, column, range, 30), null);
  assert.equal(nowOffset({ date: '2026-12-14', minutes: 60 }, column, range, 30), null);
});
