'use strict';

/**
 * r2-ana-model.test.js — the arithmetic of the Analytics number pages: a change against the period before, the
 * headline tiles of Visitors, the shares of a breakdown, what Stripe's income answer allows, the groups of the
 * subscriptions, the sum of the payments and where the sign-ups came from. A figure nobody measured stays null.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/analytics/r2-ana-model.js');

test('a change is a percent of the period before, and nothing without one', async () => {
  const { changeOf } = await model();
  assert.equal(changeOf(120, 100), 20);
  assert.equal(changeOf(80, 100), -20);
  assert.equal(changeOf(1, 3), -66.7);
  assert.equal(changeOf(10, 0), null);
  assert.equal(changeOf(10, null), null);
  assert.equal(changeOf(undefined, 10), null);
});

test('the Visitors tiles: counts from traffic, engagement and every change from the overview', async () => {
  const { visitorTiles } = await model();
  const traffic = {
    daily: [
      { visitors: 10, pageviews: 30 },
      { visitors: 5, pageviews: 12 },
    ],
    sessions: 19,
  };
  const plain = visitorTiles(traffic, null);
  assert.deepEqual(
    plain.map((t) => [t.key, t.value, t.delta]),
    [
      ['visitors', 15, null],
      ['pageviews', 42, null],
      ['sessions', 19, null],
      ['bounce_rate', null, null],
      ['visit_duration', null, null],
    ],
  );
  const overview = {
    totals: { bounce_rate: 41.5, visit_duration: 168 },
    delta: { visitors: 12.4, pageviews: 15, visits: 9.1, bounce_rate: -3.2, visit_duration: null },
  };
  const tiles = visitorTiles(traffic, overview);
  assert.equal(tiles[0].delta, 12.4);
  assert.equal(tiles[2].delta, 9.1); // sessions move with the server's visits
  assert.equal(tiles[3].value, 41.5);
  assert.equal(tiles[3].bad, true);
  assert.equal(tiles[4].value, 168);
  assert.equal(tiles[4].delta, null);
});

test('shares add up to one and come biggest first', async () => {
  const { shares } = await model();
  const out = shares([
    { value: 'desktop', visitors: 25 },
    { value: 'mobile', visitors: 75 },
  ]);
  assert.deepEqual(
    out.map((r) => [r.value, r.share]),
    [
      ['mobile', 0.75],
      ['desktop', 0.25],
    ],
  );
  assert.deepEqual(shares([]), []);
  assert.equal(shares([{ value: 'x', visitors: 0 }])[0].share, 0);
});

test("Stripe's income: this month against last, the twelve months, each customer's share, the cut", async () => {
  const { incomeFacts, monthBefore } = await model();
  assert.equal(monthBefore('2026-01'), '2025-12');
  assert.equal(monthBefore('2026-12'), '2026-11');
  assert.equal(monthBefore('nope'), null);
  assert.equal(incomeFacts(null), null);
  assert.equal(incomeFacts({ status: 'no_account' }), null);
  const facts = incomeFacts({
    status: 'ok',
    currency: 'eur',
    month_cents: 91250,
    mrr_cents: 28800,
    paying_customers: 24,
    first_payment_at: '2026-06-02T10:00:00Z',
    truncated: false,
    monthly_12m: [
      { month: '2026-10', cents: 50000 },
      { month: '2026-11', cents: 73000 },
      { month: '2026-12', cents: 91250 },
    ],
  });
  assert.equal(facts.thisMonth, 91250);
  assert.equal(facts.lastMonth, 73000);
  assert.equal(facts.change, 25);
  assert.equal(facts.total12m, 214250);
  assert.equal(facts.perCustomer, 1200);
  assert.equal(facts.firstPaymentAt, '2026-06-02T10:00:00Z');
  assert.equal(facts.truncated, false);
  // nobody paying: no "per customer"; a month before with nothing: no change said
  const first = incomeFacts({
    status: 'ok',
    month_cents: 500,
    mrr_cents: 0,
    paying_customers: 0,
    monthly_12m: [{ month: '2026-12', cents: 500 }],
  });
  assert.equal(first.perCustomer, null);
  assert.equal(first.lastMonth, null);
  assert.equal(first.change, null);
});

test('subscriptions: running, new in the window, ending at the period end, and the unknown starts', async () => {
  const { subscriptionGroups } = await model();
  const now = Date.parse('2026-12-23T12:00:00Z');
  const day = 86400000;
  const rows = [
    {
      id: 'a',
      status: 'active',
      amount: 1900,
      interval: 'month',
      started_at: new Date(now - 3 * day).toISOString(),
      cancel_at_period_end: false,
    },
    {
      id: 'b',
      status: 'active',
      amount: 1900,
      interval: 'month',
      started_at: new Date(now - 90 * day).toISOString(),
      cancel_at_period_end: true,
    },
    {
      id: 'c',
      status: 'trialing',
      amount: 9900,
      interval: 'year',
      started_at: new Date(now - 1 * day).toISOString(),
      cancel_at_period_end: false,
    },
    { id: 'd', status: 'active', amount: 500, interval: 'month', cancel_at_period_end: false },
  ];
  const g = subscriptionGroups(rows, { days: 30, now });
  assert.deepEqual(
    g.running.map((s) => s.id),
    ['a', 'b', 'c', 'd'],
  );
  assert.deepEqual(
    g.fresh.map((s) => s.id),
    ['a', 'c'],
  );
  assert.deepEqual(
    g.ending.map((s) => s.id),
    ['b'],
  );
  assert.equal(g.unknownStart, 1);
  assert.equal(g.mrr, 2400); // monthly, not ending: a and d
  assert.deepEqual(subscriptionGroups(undefined).running, []);
});

test('payments are summed per currency, refunds and disputes beside', async () => {
  const { paymentsFacts } = await model();
  const out = paymentsFacts([
    { amount: 4200, amount_refunded: 0, currency: 'eur', disputed: false },
    { amount: 1000, amount_refunded: 1000, currency: 'eur', disputed: true },
    { amount: 700, amount_refunded: 0, currency: 'USD' },
  ]);
  assert.deepEqual(out, [
    { currency: 'eur', count: 2, gross: 5200, refunded: 1000, disputed: 1 },
    { currency: 'usd', count: 1, gross: 700, refunded: 0, disputed: 0 },
  ]);
  assert.deepEqual(paymentsFacts(null), []);
});

test('where the sign-ups came from: only sources that brought one, most first, with the share of visits', async () => {
  const { signupSources } = await model();
  const out = signupSources([
    { source: 'google.com', kind: 'referrer', visits: 664, signups: 19 },
    { source: 'direct', kind: 'direct', visits: 412, signups: 0 },
    { source: 'autumn-menu', kind: 'utm', visits: 125, signups: 25 },
  ]);
  assert.deepEqual(
    out.map((s) => s.source),
    ['autumn-menu', 'google.com'],
  );
  assert.equal(out[0].rate, 0.2);
  assert.deepEqual(signupSources(undefined), []);
});
