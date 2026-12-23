'use strict';

/**
 * r2-crm-model.test.js — the figures of Bookings › Statistics and of the CRM board (screens/comms/r2-crm-model.js):
 * the periods, the days filled in, the shares that say "nothing yet" instead of 0, the donut's arcs, the win rate,
 * the bars per stage, a card moved before the server answered, and the line under the CRM's title.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/comms/r2-crm-model.js');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

test('a period ends today on the calendar of the business', async () => {
  const { periodDays, periodRange, fillDays } = await load();
  assert.deepEqual(periodDays('7', '2026-12-14'), { first: '2026-12-08', last: '2026-12-14' });
  assert.deepEqual(periodDays('month', '2026-12-14'), { first: '2026-12-01', last: '2026-12-14' });
  assert.deepEqual(periodDays('nonsense', '2026-12-14'), { first: '2026-11-15', last: '2026-12-14' });
  const r = periodRange('7', '2026-12-14', 'Europe/Lisbon');
  assert.equal(r.from, '2026-12-08T00:00:00.000Z');
  assert.equal(r.to, '2026-12-15T00:00:00.000Z');
  assert.deepEqual(fillDays([{ date: '2026-12-09', count: 3 }], '2026-12-08', '2026-12-10'), [
    { date: '2026-12-08', count: 0 },
    { date: '2026-12-09', count: 3 },
    { date: '2026-12-10', count: 0 },
  ]);
});

test('a share with nothing to share is null, never 0', async () => {
  const { sharePercent, noShowPercent, winRate } = await load();
  assert.equal(sharePercent(3, 12), 25);
  assert.equal(sharePercent(0, 12), 0);
  assert.equal(sharePercent(0, 0), null);
  assert.equal(noShowPercent({ confirmed: 2, completed: 8, no_show: 1, cancelled: 5 }), 9);
  assert.equal(noShowPercent({ cancelled: 5 }), null);
  assert.equal(winRate({ won_this_month: { count: 3 }, lost_this_month: { count: 1 } }), 75);
  assert.equal(winRate({ won_this_month: { count: 0 }, lost_this_month: { count: 0 } }), null);
  assert.equal(winRate(null), null);
});

test('how they ended and where they came from: fixed slots, the usual origins even at 0, the arcs of a donut', async () => {
  const { statusSlices, sourceRows, donutArcs, topRows } = await load();
  const ended = statusSlices({ completed: 8, no_show: 1 });
  assert.equal(ended.total, 9);
  assert.deepEqual(
    ended.rows.map((r) => [r.key, r.value, r.slot]),
    [
      ['completed', 8, 1],
      ['confirmed', 0, 0],
      ['no_show', 1, 2],
      ['cancelled', 0, 3],
    ],
  );
  const sources = sourceRows({ backoffice: 9, google: 2 });
  assert.deepEqual(
    sources.rows.map((r) => [r.key, r.value, r.slot]),
    [
      ['online', 0, 0],
      ['backoffice', 9, 1],
      ['google', 2, 2],
    ],
  );
  assert.equal(sources.total, 11);
  const arcs = donutArcs(sources.rows, sources.total);
  assert.equal(arcs.length, 2); // the 0 draws nothing
  assert.equal(arcs[0].key, 'backoffice');
  assert.equal(arcs[0].from, 0);
  assert.ok(Math.abs(arcs[1].from - 9 / 11) < 1e-9);
  assert.deepEqual(donutArcs(sources.rows, 0), []);
  assert.deepEqual(
    topRows([
      { name: 'a', count: 1 },
      { name: 'b', count: 0 },
      { name: 'c', count: 3 },
    ]).map((r) => r.name),
    ['c', 'a'],
  );
});

test('the board: a bar per stage of the open value, the arrows of a card, the card moved at once', async () => {
  const { stageBars, moveTargets, moveCard } = await load();
  const stages = [
    { id: 1, name: 'New' },
    { id: 2, name: 'Talking' },
    { id: 3, name: 'Offer' },
  ];
  const board = {
    columns: [
      { stage: stages[0], count: 2, value: [{ currency: 'EUR', amount: 1800 }], deals: [{ id: 7, stage: stages[0] }] },
      {
        stage: stages[1],
        count: 1,
        value: [
          { currency: 'EUR', amount: 240 },
          { currency: 'USD', amount: 100 },
        ],
        deals: [],
      },
      { stage: stages[2], count: 1, value: [], deals: [] },
    ],
  };
  const bars = stageBars(board);
  assert.equal(bars.top, 1800);
  assert.deepEqual(
    bars.rows.map((r) => [r.name, r.count, r.amount, r.currency, r.more.length]),
    [
      ['New', 2, 1800, 'EUR', 0],
      ['Talking', 1, 240, 'EUR', 1],
      ['Offer', 1, null, null, 0],
    ],
  );
  assert.deepEqual(stageBars(null), { rows: [], top: 0 });
  assert.deepEqual(moveTargets(stages, 1), { prev: null, next: stages[1] });
  assert.deepEqual(moveTargets(stages, 3), { prev: stages[1], next: null });
  assert.deepEqual(moveTargets(stages, 9), { prev: null, next: null });
  const moved = moveCard(board, 7, 2);
  assert.equal(moved.columns[0].deals.length, 0);
  assert.deepEqual(moved.columns[1].deals[0].stage, { id: 2, name: 'Talking' });
  assert.equal(moveCard(board, 7, 1), board); // the same stage: nothing changes
  assert.equal(moveCard(board, 99, 2), board);
});

test('the line under the title and the follow-ups that come later', async () => {
  const { homeLine, laterRows } = await load();
  assert.equal(
    homeLine({ counts: { open_deals: 3, accounts: 1, people: 2 }, due: { overdue: 1, due_today: 1 } }, plural),
    '3 open deals, 1 account, 2 people, 1 follow-up overdue.',
  );
  assert.equal(
    homeLine({ counts: { open_deals: 0 }, due: { overdue: 0, due_today: 2 } }, plural),
    '0 open deals, 0 accounts, 0 people, 2 follow-ups due today.',
  );
  assert.equal(homeLine({}, plural), '0 open deals, 0 accounts, 0 people.');
  const due = { overdue: { items: [{ id: 1 }] }, due_today: { items: [{ id: 2 }] } };
  const later = laterRows(
    [
      { id: 1, state: 'overdue' },
      { id: 2, state: 'today' },
      { id: 3, state: 'upcoming' },
    ],
    due,
  );
  assert.deepEqual(
    later.map((c) => c.id),
    [3],
  );
});
