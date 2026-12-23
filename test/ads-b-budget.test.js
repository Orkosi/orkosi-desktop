'use strict';

/**
 * ads-b-budget.test.js — what the Budget tab of Paid Ads works out itself (_budget-model.js): the share and tone
 * of a bar, the words of a budget event, the cumulative spend, and how the daily ad allowance reads.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const money = (cents, cur) => `${(Number(cents) / 100).toFixed(2)} ${cur}`;

test('a bar: its share, warning past the alert line, bad at the total, none without a total', async () => {
  const { barOf } = await import('../src/renderer/src/orkosi/screens/ads/_budget-model.js');
  assert.equal(barOf(100, 0), null);
  assert.equal(barOf(100, null), null);
  assert.deepEqual(barOf(2500, 10000, 80), { pct: 25, round: 25, tone: undefined });
  assert.equal(barOf(8500, 10000, 80).tone, 'warn');
  assert.equal(barOf(12000, 10000, 80).tone, 'bad');
  assert.equal(barOf(12000, 10000, 80).pct, 100, 'the bar never overflows');
  assert.equal(barOf(12000, 10000, 80).round, 120, 'the figure says how far over');
});

test('a budget event in one line, in the money of the campaign', async () => {
  const { eventSummary, EVENT_LABEL } = await import('../src/renderer/src/orkosi/screens/ads/_budget-model.js');
  assert.equal(
    eventSummary({ kind: 'auto_pause', details: { spent_total_cents: 30000, cap_cents: 30000 } }, 'EUR', money),
    'Paused at the cap: 300.00 EUR of 300.00 EUR spent.',
  );
  assert.match(
    eventSummary(
      { kind: 'alert', details: { pct: 82, basis: 'cap', spent_total_cents: 24600, basis_cents: 30000, threshold_pct: 80 } },
      'EUR',
      money,
    ),
    /^82% of the spend cap used: 246.00 EUR of 300.00 EUR. The line was 80%\.$/,
  );
  assert.equal(
    eventSummary(
      {
        kind: 'cap_changed',
        details: {
          before: { spend_cap_cents: null },
          after: { spend_cap_cents: 40000, budget_alert_pct: 80, auto_pause_at_cap: true },
          actor: 'Ana',
        },
      },
      'EUR',
      money,
    ),
    'Cap none to 400.00 EUR, alert at 80%, pause at the cap on, by Ana.',
  );
  assert.equal(
    eventSummary(
      { kind: 'budget_changed', details: { before: { daily_budget_cents: 1500 }, after: { daily_budget_cents: 2000 } } },
      'EUR',
      money,
    ),
    'Budget 15.00 EUR a day to 20.00 EUR a day.',
  );
  assert.equal(eventSummary({ kind: 'something_else' }, 'EUR', money), 'something else');
  assert.equal(EVENT_LABEL.auto_pause, 'Paused at the cap');
});

test('days and projection read as words; the spend adds up day by day', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_budget-model.js');
  assert.equal(m.daysWords({ days_running: 3, days_remaining: null }), '3 running');
  assert.equal(m.daysWords({ days_running: 3, days_remaining: 12 }), '3 running, 12 left');
  assert.equal(m.projectedLabel({ projection_basis: 'end_at' }), 'Projected to the end');
  assert.equal(m.projectedLabel({ projection_basis: '30d' }), 'Projected over 30 days');
  assert.equal(m.projectedLabel({ projection_basis: null }), 'Projected');
  assert.deepEqual(
    m
      .cumulative([
        { date: '2026-12-01', spend_cents: 100 },
        { date: '2026-12-02', spend_cents: '250' },
        { date: '2026-12-03', spend_cents: null },
      ])
      .map((r) => r.cumulative_cents),
    [100, 350, 350],
  );
  assert.equal(
    m.budgetLine(
      { currency: 'EUR', budget: { type: 'daily', daily_cents: 1500 }, spend_cap_cents: 30000, tracking_pixel_name: 'Site' },
      money,
    ),
    '15.00 EUR a day · cap 300.00 EUR · pixel Site',
  );
  assert.equal(m.budgetLine({ currency: 'EUR', budget: {}, spend_cap_cents: null }, money), 'No budget · no cap');
  const { from, to } = m.rangeOf(7, new Date('2026-12-23T12:00:00Z'));
  assert.deepEqual([from, to], ['2026-12-17', '2026-12-23']);
});

test('the daily ad allowance: nothing on an own account, locked without a paid plan, else the two meters', async () => {
  const { railView } = await import('../src/renderer/src/orkosi/screens/ads/_budget-model.js');
  assert.equal(railView(null), null);
  assert.equal(railView({ caps: {}, on_shared_account: false }), null);
  const locked = railView({ caps: {}, on_shared_account: true, allowed: false, upgrade_name: 'Grow', upgrade_url: '/plans' });
  assert.deepEqual(locked, { state: 'locked', upgrade: 'Upgrade to Grow', upgradeUrl: '/plans' });
  assert.equal(railView({ caps: {}, on_shared_account: true, allowed: true, exempt: 'platform' }).state, 'exempt');
  const meter = railView({
    caps: { ad_spend_day_cents: 5000, ads_per_day: 10 },
    on_shared_account: true,
    allowed: true,
    exempt: null,
    today: { ad_spend_cents: 1200, ads_published: 3, reserved_cents: 1500 },
  });
  assert.deepEqual(meter, {
    state: 'meter',
    budget: { used: 1200, cap: 5000, left: 3800 },
    ads: { used: 3, cap: 10, left: 7 },
    reserved: 1500,
  });
});
