'use strict';

/**
 * r2-acct-usage.test.js — what the Credits dashboard works out itself (screens/billing/r2-acct-usage.js): the days
 * of a period filled in, the figures of the period, a row's share and its words, where the month is heading, and the
 * totals of a billing summary.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/billing/r2-acct-usage.js');

test('the days of a period: every day is there, a day the server did not name used nothing', async () => {
  const { dailySeries } = await load();
  const out = dailySeries({
    days: 4,
    from: '2026-12-01T00:00:00.000Z',
    to: '2026-12-04T00:00:00.000Z',
    credits_per_dollar: 100,
    by_day: [
      { day: '2026-12-01', cents: 150, credits: 150, count: 3 },
      { day: '2026-12-03', cents: 20, count: 1 },
    ],
  });
  assert.deepEqual(
    out.map((d) => [d.day, d.credits, d.count]),
    [
      ['2026-12-01', 150, 3],
      ['2026-12-02', 0, 0],
      ['2026-12-03', 20, 1],
      ['2026-12-04', 0, 0],
    ],
  );
});

test('without bounds the period is the days count ending today, in UTC', async () => {
  const { dailySeries } = await load();
  const now = Date.UTC(2026, 11, 23, 15);
  const out = dailySeries({ days: 3, credits_per_dollar: 100, by_day: [{ day: '2026-12-23', credits: 7, count: 1 }] }, now);
  assert.deepEqual(
    out.map((d) => d.day),
    ['2026-12-21', '2026-12-22', '2026-12-23'],
  );
  assert.equal(out[2].credits, 7, 'a row without cents keeps its own credits');
  assert.deepEqual(dailySeries(null), []);
});

test('the figures of the period: spent, cost, charges, and the credits of an average active day', async () => {
  const { periodFigures } = await load();
  const breakdown = {
    days: 3,
    from: '2026-12-01',
    to: '2026-12-03',
    credits_per_dollar: 100,
    totals: { cents: 300, credits: 300, count: 6 },
    by_day: [
      { day: '2026-12-01', cents: 200, count: 4 },
      { day: '2026-12-03', cents: 100, count: 2 },
    ],
  };
  const f = periodFigures(breakdown);
  assert.equal(f.spent, 300);
  assert.equal(f.cents, 300);
  assert.equal(f.count, 6);
  assert.equal(f.activeDays, 2);
  assert.equal(f.perActiveDay, 150);
  assert.equal(f.empty, false);
  const none = periodFigures({ days: 3, totals: { cents: 0, credits: 0, count: 0 }, by_day: [] });
  assert.equal(none.empty, true);
  assert.equal(none.perActiveDay, null, 'no average over no day');
});

test('shares: of the positive rows together, largest first, none on a row that gave credits back', async () => {
  const { shareRows, shareWords } = await load();
  const rows = shareRows(
    [
      { category: 'chat', label: 'Chat', cents: 300, count: 30 },
      { category: 'tasks', label: 'Tasks', cents: 699, count: 9 },
      { category: 'refunds', label: 'Refunds', cents: -50, count: 2 },
      { category: 'wizard', label: 'Wizard', cents: 1, count: 1 },
    ],
    100,
    (r) => r.label,
  );
  assert.deepEqual(
    rows.map((r) => [r.name, r.credits, r.pct === null ? null : Number(r.pct.toFixed(1))]),
    [
      ['Tasks', 699, 69.9],
      ['Chat', 300, 30],
      ['Wizard', 1, 0.1],
      ['Refunds', -50, null],
    ],
  );
  assert.equal(shareWords(69.9), '69.9%');
  assert.equal(shareWords(0.04), '<0.1%', 'a share that is not zero never reads as zero');
  assert.equal(shareWords(99.97), '>99.9%');
  assert.equal(shareWords(0), '0%');
  assert.equal(shareWords(null), '');
});

test('the words of a credit cell: returned, under 1, else the count', async () => {
  const { creditsCellWords } = await load();
  assert.equal(creditsCellWords(-2), '2 returned');
  assert.equal(creditsCellWords(0.3), 'under 1');
  assert.equal(creditsCellWords(0), '0');
  assert.equal(
    creditsCellWords(1240, (n) => n.toLocaleString('en-US')),
    '1,240',
  );
});

test('where the month is heading: no spend, today, days left with a tone', async () => {
  const { headingWords } = await load();
  assert.equal(headingWords({ projected_days_left: null, credits_per_day: 0, window_days: 30 }).words, 'No spend yet');
  assert.equal(headingWords(null).words, 'No spend yet');
  assert.deepEqual(headingWords({ projected_days_left: 0, credits_per_day: 12, window_days: 7 }).tone, 'bad');
  const soon = headingWords({ projected_days_left: 5, credits_per_day: 12, window_days: 30 });
  assert.equal(soon.words, '5 days');
  assert.equal(soon.tone, 'bad');
  assert.equal(headingWords({ projected_days_left: 20, credits_per_day: 12, window_days: 30 }).tone, 'warn');
  const long = headingWords({ projected_days_left: 1, credits_per_day: 12, window_days: 30, partial: true });
  assert.equal(long.words, '1 day');
  assert.match(long.hint, /at least/);
  assert.equal(headingWords({ projected_days_left: 400, credits_per_day: 1, window_days: 90 }).tone, 'ok');
});

test('the buckets of the meter as shares; an estimate without credits is left out', async () => {
  const { sourceShares } = await load();
  const out = sourceShares([
    { source: 'tokens', label: 'AI tokens', credits: 750, estimate_usd: 0, lines: 40 },
    { source: 'aws_estimate', label: 'Other hosting use', credits: 0, estimate_usd: 1.2, lines: 3 },
    { source: 'third_party', label: 'Services and hosting', credits: 250, estimate_usd: 0, lines: 5 },
  ]);
  assert.deepEqual(
    out.map((b) => [b.name, b.credits, b.pct]),
    [
      ['AI tokens', 750, 75],
      ['Services and hosting', 250, 25],
    ],
  );
});

test('the totals of a billing summary view and a row share of what was charged', async () => {
  const { viewTotals, shareOfCharged, rangeWords } = await load();
  const rows = [
    { label: 'Claude', total_cents: 800, refund: false },
    { label: 'Image API', total_cents: 200 },
    { label: 'Refunds', total_cents: -100, refund: true },
  ];
  assert.deepEqual(viewTotals(rows), { netCents: 900, chargedCents: 1000, hasRefunds: true });
  assert.equal(shareOfCharged(rows[0], 1000), 80);
  assert.equal(shareOfCharged(rows[2], 1000), null);
  assert.equal(shareOfCharged(rows[0], 0), null);
  assert.deepEqual(viewTotals(null), { netCents: 0, chargedCents: 0, hasRefunds: false });
  const words = (d) => d;
  assert.equal(rangeWords({ from: '2026-12-01T00:00:00Z', to: '2026-12-30T00:00:00Z' }, words), '2026-12-01 to 2026-12-30');
  assert.equal(rangeWords({ days: 7 }, words), 'Last 7 days');
});
