'use strict';

/**
 * r2-integ-pay-dash.test.js — the figures over the money of a product's customers (_r2-integ-pay-dash.js): sums per
 * currency, the counts with their bounds, the bars of a period, the Connect rail's meter.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const money = (n, cur) => `${(n / 100).toFixed(2)} ${cur}`;
const load = () => import('../src/renderer/src/orkosi/screens/integrations/_r2-integ-pay-dash.js');

test('sums are per currency, and said only when they can be added', async () => {
  const m = await load();
  const rows = [{ amount: 4200, currency: 'eur' }, { amount: 1900, currency: 'EUR' }, { amount: 0, currency: 'eur' }, { amount: 500 }];
  assert.deepEqual(m.sumByCurrency(rows), { eur: 6100 });
  assert.equal(m.sumText({ eur: 6100 }, money), '61.00 eur');
  assert.equal(m.sumText({ eur: 1, usd: 1 }, money), 'in 2 currencies');
  assert.equal(m.sumText({}, money), null);
  assert.equal(m.oneCurrency({ eur: 1, usd: 1 }), null);
});

test('problems: how many need the owner, and which lists were not read', async () => {
  const m = await load();
  const body = { data: [{ urgent: true }, { urgent: false }], meta: { read: { payouts: true, invoices: false, disputes: true } } };
  assert.deepEqual(m.problemsFigure(body), { total: 2, urgent: 1, unread: ['invoices'], hint: '1 needs you now' });
  assert.equal(m.problemsFigure({ data: [], meta: { read: { payouts: true, invoices: true, disputes: true } } }).hint, 'nothing to do');
  assert.equal(m.problemsFigure({ data: [] }).hint, 'some lists not read');
});

test('payments and refunds: the count the server gives, the sum of what it listed, the cut', async () => {
  const m = await load();
  const body = {
    data: [
      { amount: 4200, amount_refunded: 1200, currency: 'eur' },
      { amount: 1900, amount_refunded: 0, currency: 'eur' },
    ],
    meta: { total: 2, days: 90, truncated: true },
  };
  assert.deepEqual(m.paymentsFigure(body), { count: 2, sums: { eur: 6100 }, truncated: true, days: 90 });
  assert.deepEqual(m.refundedFigure(body), { count: 1, sums: { eur: 1200 } });
  assert.equal(m.paymentsFigure({ data: [{ amount: 1, currency: 'eur' }] }).count, 1, 'no meta: the rows are counted');
});

test('subscriptions, links and codes with their bounds', async () => {
  const m = await load();
  const subs = {
    data: [{ status: 'active' }, { status: 'past_due' }, { status: 'active', cancel_at_period_end: true }],
    meta: { total: 3 },
  };
  assert.deepEqual(m.subscriptionsFigure(subs), { count: 3, ending: 1, late: 1, truncated: false });
  const links = {
    data: [
      { active: true, paid_count: 12 },
      { active: false, paid_count: 3, paid_count_capped: true },
    ],
    page: { has_more: true },
  };
  assert.deepEqual(m.linksFigure(links), { on: 1, read: 2, paid: 15, paidCapped: true, more: true });
  const promos = {
    data: [
      { active: true, times_redeemed: 7 },
      { active: true, ended: 'expired', times_redeemed: 2 },
    ],
    page: { has_more: false },
  };
  assert.deepEqual(m.promosFigure(promos), { on: 1, read: 2, used: 9, more: false });
  assert.equal(m.ofText(1, 2, true), '1 of 2 read');
  assert.equal(m.ofText(1, 2, false), '1 of 2');
});

test('the bars of a period: one per day, week or month, every bucket present, one currency only', async () => {
  const m = await load();
  assert.equal(m.bucketOf(30), 'day');
  assert.equal(m.bucketOf(90), 'week');
  assert.equal(m.bucketOf(365), 'month');
  const now = new Date(2026, 11, 23, 12);
  const rows = [
    { amount: 4200, currency: 'eur', paid_at: new Date(2026, 11, 20).toISOString() },
    { amount: 1900, currency: 'eur', paid_at: new Date(2026, 11, 20, 18).toISOString() },
    { amount: 100, currency: 'eur', paid_at: new Date(2025, 0, 1).toISOString() }, // out of the period
  ];
  const days = m.paymentsByPeriod(rows, 7, now);
  assert.equal(days.currency, 'eur');
  assert.equal(days.bucket, 'day');
  assert.equal(days.points.length, 7);
  assert.equal(days.points[0].x, '2026-12-17');
  assert.equal(days.points[6].x, '2026-12-23');
  assert.equal(days.points.find((p) => p.x === '2026-12-20').y, 6100);
  assert.equal(days.points.filter((p) => p.y === 0).length, 6);
  const weeks = m.paymentsByPeriod(rows, 90, now);
  assert.equal(weeks.bucket, 'week');
  assert.equal(weeks.points[weeks.points.length - 1].x, '2026-12-21', 'the last week starts on its Monday');
  assert.equal(weeks.points[weeks.points.length - 1].y, 0);
  assert.equal(weeks.points[weeks.points.length - 2].y, 6100);
  const months = m.paymentsByPeriod(rows, 365, now);
  assert.equal(months.bucket, 'month');
  assert.equal(months.points.length, 13);
  assert.equal(months.points[12].x, '2026-12-01');
  assert.equal(m.paymentsByPeriod([], 30, now), null, 'nothing paid: nothing to draw');
  assert.equal(m.paymentsByPeriod([...rows, { amount: 5, currency: 'usd', paid_at: now.toISOString() }], 30, now), null, 'two currencies');
});

test('the Connect rail as a meter, only while it is limited', async () => {
  const m = await load();
  assert.equal(m.railFigure(null), null);
  assert.equal(m.railFigure({ limited: false, cap_cents: 100000 }), null);
  assert.deepEqual(m.railFigure({ limited: true, cap_cents: 100000, revenue_cents: 25000, remaining_cents: 70000, capped: false }), {
    cap: 100000,
    sold: 25000,
    left: 70000,
    capped: false,
    share: 0.25,
  });
  assert.equal(m.railFigure({ limited: true, cap_cents: 100, revenue_cents: 150, capped: true }).share, 1);
});
