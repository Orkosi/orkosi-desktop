'use strict';

/**
 * ads-b-results.test.js — what the Results tab of Paid Ads says itself (_results-model.js): the month in a sentence,
 * the four figures with their change, the standing and pace of a goal, the shares per network, the verdict of a
 * group of creatives and the words of the best one.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const money = (cents, cur) => (cents === null || cents === undefined ? '—' : `${(Number(cents) / 100).toFixed(2)} ${cur || ''}`.trim());
const month = {
  month: '2026-11',
  period: { from: '2026-11-01', to: '2026-11-19', complete: false },
  previous: { from: '2026-10-01', to: '2026-10-19' },
  currency: 'EUR',
  payments: { status: 'ok' },
  revenue: { cents: 218000, payments: 64, new_customers: 20, previous: { cents: 200000, new_customers: 25 } },
  spend: {
    cents: 13440,
    previous_cents: 12000,
    by_network: [
      { provider: 'google', cents: 10000 },
      { provider: 'meta', cents: 3440 },
    ],
  },
  blended: { return_ratio: 16.2, cost_per_new_customer_cents: 672, after_ads_cents: 204560, previous: { return_ratio: 16.7 } },
  progress: [
    { id: 'revenue_cents', kind: 'at_least', goal: 500000, value: 218000, projected: 344000, pct: 43.6, state: 'off_track' },
    { id: 'ad_spend_cents', kind: 'at_most', goal: 40000, value: 13440, projected: 21200, pct: 33.6, state: 'on_track' },
    { id: 'return_ratio', kind: 'at_least', goal: 20, value: 16.2, projected: null, pct: 81, state: 'off_track' },
  ],
};

test('the month: its sentence, its period and what it is compared with', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_results-model.js');
  assert.match(m.periodText(month), /^1 to 19 November 2026$/);
  assert.match(m.comparedText(month), /^1 to 19 October$/);
  assert.match(
    m.summaryOf(month, money),
    /^November 2026 so far: 2180.00 EUR came in and the ads cost 134.40 EUR, which leaves 2045.60 EUR after ads\.$/,
  );
  assert.equal(m.summaryOf({ ...month, revenue: null }, money), null, 'no revenue read: no sentence');
  assert.match(m.summaryOf({ ...month, spend: { cents: 0 } }, money), /no ad spend is on record\.$/);
  assert.match(m.summaryOf({ ...month, blended: { after_ads_cents: -500 } }, money), /5.00 EUR more than came in\.$/);
  assert.equal(m.hasNumbers(month), true);
  assert.equal(m.hasNumbers({ revenue: { cents: 0, payments: 0 }, spend: { cents: 0 }, progress: [] }), false);
});

test('the four figures carry their change against the same days before', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_results-model.js');
  assert.equal(m.changePct(110, 100), 10);
  assert.equal(m.changePct(100, 0), null);
  assert.equal(m.changePct(null, 5), null);
  const tiles = m.tilesOf(month, money);
  assert.deepEqual(
    tiles.map((t) => t.id),
    ['revenue', 'spend', 'return', 'customers'],
  );
  assert.equal(tiles[0].value, '2180.00 EUR');
  assert.equal(tiles[0].delta, 9);
  assert.equal(tiles[1].sub, '120.00 EUR in 1 to 19 October');
  assert.equal(tiles[2].value, '16.20x');
  assert.equal(tiles[2].delta, -3);
  assert.equal(tiles[3].value, '20');
  assert.equal(tiles[3].sub, '6.72 EUR of ads for each');
  assert.equal(tiles[3].delta, -20);
  const unread = m.tilesOf({ ...month, revenue: null }, money);
  assert.equal(unread[0].value, 'Not read');
  assert.equal(unread[3].value, 'Not read');
});

test('the notices say what the figures leave out', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_results-model.js');
  assert.deepEqual(m.noticesOf(month, money), []);
  assert.equal(m.noticesOf({ payments: { status: 'no_account' } }, money)[0].id, 'no_account');
  assert.equal(m.noticesOf({ payments: { status: 'error' } }, money)[0].id, 'unread');
  const ids = m
    .noticesOf(
      {
        ...month,
        revenue: { ...month.revenue, partial: true, unidentified_payments: 2 },
        spend: { ...month.spend, other_currencies: [{ cents: 500, currency: 'usd' }] },
      },
      money,
    )
    .map((n) => n.id);
  assert.deepEqual(ids, ['partial', 'spend_currency', 'unidentified']);
});

test('a goal stands and paces; the networks share the spend', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_results-model.js');
  const rows = m.goalRows(month, money);
  assert.equal(rows[0].target, 'At least 5000.00 EUR');
  assert.deepEqual(rows[0].standing, ['warn', 'Behind']);
  assert.equal(rows[0].pace, 'At this pace the month ends at 3440.00 EUR.');
  assert.deepEqual(rows[1].standing, ['ok', 'On track']);
  assert.equal(rows[1].over, false);
  assert.deepEqual(rows[2].standing, ['warn', 'Below the goal'], 'a goal with no pace says where it is');
  assert.equal(rows[2].pace, '');
  assert.equal(rows[2].now, '16.20x');
  const over = m.goalRows(
    { ...month, progress: [{ id: 'ad_spend_cents', kind: 'at_most', goal: 100, value: 150, projected: 200, pct: 150, state: 'missed' }] },
    money,
  )[0];
  assert.equal(over.over, true);
  assert.deepEqual(over.standing, ['bad', 'Over the limit']);
  const nets = m.networkRows(month, money);
  assert.deepEqual(
    nets.map((n) => [n.id, n.share]),
    [
      ['google', 74.4],
      ['meta', 25.6],
    ],
  );
});

test('the creatives: wear, the verdict of a kind, and the words of the best one', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_results-model.js');
  assert.deepEqual(m.wearOf({ state: 'fatigued' }), ['warn', 'Wearing out']);
  assert.deepEqual(m.wearOf({ state: 'watch' }), ['muted', 'Keep an eye on it']);
  assert.equal(m.wearOf({ state: 'fresh' }), null);
  assert.equal(m.groupVerdict({ spend_share_pct: 30, result_share_pct: 33 }), null, 'a close call gets no word');
  assert.deepEqual(m.groupVerdict({ spend_share_pct: 30, result_share_pct: 50 }), ['ok', 'Brings more than it costs']);
  assert.deepEqual(m.groupVerdict({ spend_share_pct: 60, result_share_pct: 40 }), ['warn', 'Costs more than it brings']);
  assert.equal(m.valueText('SHOP_NOW'), 'Shop now');
  assert.equal(m.returnText(3.2), '3.20x');
  assert.equal(m.returnText(null), '—');
  assert.equal(m.seenText(2.345), '2.3');
  assert.equal(m.shareText(12.0), '12%');
  assert.equal(m.shareText(12.5), '12.5%');
  assert.equal(m.runningText(1), 'Running in 1 ad');
  assert.equal(m.runningText(0), 'Not running now');
  assert.equal(
    m.bestText({ currency: 'EUR', roas: 3.5, results: 12, spend_cents: 9800 }, money),
    'Every 1.00 EUR spent on it brought back 3.50 EUR. 12 results from 98.00 EUR.',
  );
  assert.equal(
    m.bestText({ currency: 'EUR', roas: null, cost_per_result_cents: 816, results: 1, spend_cents: 816 }, money),
    'A result costs 8.16 EUR with it. 1 result from 8.16 EUR.',
  );
});
