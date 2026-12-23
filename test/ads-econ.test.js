'use strict';

/**
 * ads-econ.test.js — what the Economics tab of Paid Ads says itself (_econ-model.js): the two windows, each ratio
 * with every zero and missing case, the tiles with their change and its direction, the month from payments, the
 * day series, the rows per campaign and per network, the sort, the best and the worst, the empty words.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const money = (cents, cur) => (cents === null || cents === undefined ? '—' : `${(Number(cents) / 100).toFixed(2)} ${cur || ''}`.trim());
const load = () => import('../src/renderer/src/orkosi/screens/ads/_econ-model.js');

const totals = { impressions: 15330, clicks: 540, conversions: 13, spend_cents: 13440, conversion_value_cents: 0 };

test('the windows: the period ending today and the same number of days just before it', async () => {
  const m = await load();
  const w = m.windowsOf(7, new Date('2026-12-23T12:00:00Z'));
  assert.deepEqual(w.current, { from: '2026-12-17', to: '2026-12-23' });
  assert.deepEqual(w.previous, { from: '2026-12-10', to: '2026-12-16' });
  assert.deepEqual(m.windowsOf(0, new Date('2026-12-23T12:00:00Z')).current, { from: '2026-12-23', to: '2026-12-23' });
});

test('a ratio with a zero or missing bottom is null, never 0 or infinity', async () => {
  const m = await load();
  assert.equal(m.ratio(100, 0), null);
  assert.equal(m.ratio(100, null), null);
  assert.equal(m.ratio(100, undefined), null);
  assert.equal(m.ratio(100, ''), null);
  assert.equal(m.ratio(100, 'x'), null);
  assert.equal(m.ratio(100, 4), 25);
  assert.equal(m.ratio(0, 4), 0);
});

test('the five ratios of a row of sums, and each of their missing cases', async () => {
  const m = await load();
  const r = m.ratiosOf(totals);
  assert.equal(r.cpm_cents, Math.round((13440 / 15330) * 1000));
  assert.equal(r.cpc_cents, Math.round(13440 / 540));
  assert.ok(Math.abs(r.ctr_pct - (540 / 15330) * 100) < 1e-9);
  assert.equal(r.cpr_cents, Math.round(13440 / 13));
  assert.equal(r.roas, null, 'no purchase value: no return');
  assert.equal(m.ratiosOf({ ...totals, conversion_value_cents: 40320 }).roas, 3);
  const none = m.ratiosOf({ impressions: 0, clicks: 0, conversions: 0, spend_cents: 0 });
  assert.deepEqual(none, { cpm_cents: null, cpc_cents: null, ctr_pct: null, cpr_cents: null, roas: null });
  const shownOnly = m.ratiosOf({ impressions: 100, clicks: 0, conversions: 0, spend_cents: 500 });
  assert.equal(shownOnly.cpm_cents, 5000);
  assert.equal(shownOnly.ctr_pct, 0, 'shown and never clicked is a measured rate of zero');
  assert.equal(shownOnly.cpc_cents, null);
  assert.equal(shownOnly.cpr_cents, null);
  assert.deepEqual(m.ratiosOf(undefined), { cpm_cents: null, cpc_cents: null, ctr_pct: null, cpr_cents: null, roas: null });
  assert.equal(m.ratiosOf({ spend_cents: 0, conversion_value_cents: 500 }).roas, null, 'value without spend is not a return');
});

test('the tiles: the words an owner can read, the value, the change and whether it is the good way', async () => {
  const m = await load();
  const before = { ...totals, spend_cents: Math.round(13440 * 1.18) };
  const tiles = m.tilesOf(totals, before, 'EUR', money);
  assert.deepEqual(
    tiles.map((t) => [t.id, t.short, t.plain]),
    [
      ['cpm_cents', 'CPM', 'cost per 1,000 times shown'],
      ['cpc_cents', 'CPC', 'cost per click'],
      ['ctr_pct', 'CTR', 'click rate'],
      ['cpr_cents', 'Cost per result', 'what one result cost'],
      ['roas', 'ROAS', 'return on ad spend'],
    ],
  );
  const cpm = tiles[0];
  assert.equal(cpm.value, '8.77 EUR');
  assert.ok(cpm.measured);
  assert.ok(cpm.delta < 0, 'the period before cost more per view');
  assert.equal(cpm.good, true, 'a lower CPM is the good way');
  assert.match(m.deltaText(cpm.delta, 'the 30 days before'), /^−\d+(\.\d)?% against the 30 days before$/);
  const ctr = tiles[2];
  assert.equal(ctr.value, '3.52%');
  assert.equal(ctr.delta, 0);
  assert.equal(ctr.good, null, 'no change has no direction');
  const roas = tiles[4];
  assert.equal(roas.value, 'Not measured yet');
  assert.equal(roas.measured, false);
  assert.equal(roas.needs, 'No pixel reports a purchase value yet.');
  assert.equal(roas.delta, null);
  // (a period with nothing spent says so on every tile)
  const idle = m.tilesOf({ impressions: 0, clicks: 0, conversions: 0, spend_cents: 0 }, {}, 'EUR', money);
  assert.ok(idle.every((t) => !t.measured && t.value === 'Not measured yet'));
  assert.equal(idle[0].needs, 'Nothing was spent in these days.');
  assert.equal(idle[2].needs, 'The networks reported no view yet.');
  // (spent and never clicked: the click figures say what would measure them)
  const unclicked = m.tilesOf({ impressions: 100, clicks: 0, conversions: 0, spend_cents: 500 }, {}, 'EUR', money);
  assert.equal(unclicked[1].needs, 'Nobody clicked an ad yet.');
  assert.equal(unclicked[3].needs, 'No result was counted yet. The pixel or a conversion event reports one.');
  assert.equal(unclicked[0].delta, null, 'nothing before: nothing to compare with');
  assert.equal(m.deltaText(null, 'the 7 days before'), '');
  assert.equal(m.deltaText(0, 'the 7 days before'), '0% against the 7 days before');
  assert.equal(m.deltaText(12.5, '1 to 23 November'), '+12.5% against 1 to 23 November');
  // (a return gets its factor, a higher one is the good way)
  const paid = m.tilesOf({ ...totals, conversion_value_cents: 40320 }, { ...totals, conversion_value_cents: 26880 }, 'EUR', money);
  assert.equal(paid[4].value, '3.00x');
  assert.equal(paid[4].good, true);
});

test('the month from payments: the server’s own cost of a new customer and the blended return', async () => {
  const m = await load();
  const business = {
    currency: 'EUR',
    payments: { status: 'ok' },
    revenue: { cents: 218000, new_customers: 20 },
    spend: { cents: 13440 },
    blended: { return_ratio: 16.2, cost_per_new_customer_cents: 672, previous: { return_ratio: 16.7, cost_per_new_customer_cents: 480 } },
  };
  const [cac, ret] = m.monthTilesOf(business, money);
  assert.equal(cac.short, 'CAC');
  assert.equal(cac.value, '6.72 EUR');
  assert.equal(cac.good, false, 'a new customer cost more than in the month before');
  assert.equal(ret.value, '16.20x');
  assert.equal(ret.good, false);
  // (no payments connected: nothing is called a customer)
  const [noCac, noRet] = m.monthTilesOf(
    { currency: 'EUR', payments: { status: 'no_account' }, revenue: null, spend: { cents: 13440 }, blended: {} },
    money,
  );
  assert.equal(noCac.value, 'Not measured yet');
  assert.equal(noCac.needs, 'Connect the product’s payments to count the customers the ads won.');
  assert.equal(noRet.measured, false);
  // (payments connected, nobody new paid yet)
  const [zero] = m.monthTilesOf(
    { ...business, revenue: { cents: 0, new_customers: 0 }, blended: { return_ratio: 0, cost_per_new_customer_cents: null } },
    money,
  );
  assert.equal(zero.needs, 'No new customer paid this month yet.');
  const [noSpend] = m.monthTilesOf({ ...business, spend: { cents: 0 }, blended: { cost_per_new_customer_cents: null } }, money);
  assert.equal(noSpend.needs, 'No ad spend is on record this month.');
  assert.equal(m.monthTilesOf(undefined, money)[0].measured, false);
});

test('the day series: a day with no view has no CPM, a day with no click has no CPC', async () => {
  const m = await load();
  const s = m.daySeries([
    { date: '2026-12-01', spend_cents: 1000, impressions: 1000, clicks: 10, conversions: 1, conversion_value_cents: 0 },
    { date: '2026-12-02', spend_cents: 0, impressions: 0, clicks: 0, conversions: 0, conversion_value_cents: 0 },
  ]);
  assert.deepEqual(s.cpm, [
    { x: '2026-12-01', y: 1000 },
    { x: '2026-12-02', y: null },
  ]);
  assert.deepEqual(s.cpc, [
    { x: '2026-12-01', y: 100 },
    { x: '2026-12-02', y: null },
  ]);
  assert.deepEqual(s.results, [
    { x: '2026-12-01', y: 1 },
    { x: '2026-12-02', y: 0 },
  ]);
  assert.equal(s.anyValue, false);
  assert.equal(s.anySpend, true);
  assert.deepEqual(m.daySeries(null).spend, []);
});

const overview = {
  campaigns: [
    { id: 201, name: 'Spring brunch', status: 'active', impressions: 15330, clicks: 540, conversions: 13, spend_cents: 13440 },
    { id: 202, name: 'Christmas tables', status: 'draft', impressions: 0, clicks: 0, conversions: 0, spend_cents: 0 },
    {
      id: 203,
      name: 'Lunch deal',
      status: 'paused',
      impressions: 4000,
      clicks: 80,
      conversions: 0,
      spend_cents: 2000,
      conversion_value_cents: 0,
    },
  ],
};
const campaigns = [
  { id: '201', provider: 'google', currency: 'EUR' },
  { id: '202', provider: 'google', currency: 'EUR' },
  { id: '203', provider: 'meta', currency: 'EUR' },
];

test('the rows per campaign carry the network and the ratios; a campaign with nothing counted is counted, not listed', async () => {
  const m = await load();
  const { rows, quiet } = m.campaignRows(overview, campaigns);
  assert.equal(quiet, 1);
  assert.deepEqual(
    rows.map((r) => [r.id, r.name, r.provider, r.currency, r.cpc_cents, r.cpr_cents]),
    [
      ['201', 'Spring brunch', 'google', 'EUR', 25, 1034],
      ['203', 'Lunch deal', 'meta', 'EUR', 25, null],
    ],
  );
  assert.deepEqual(m.campaignRows(undefined, undefined), { rows: [], quiet: 0 });
  const nets = m.networkRows(rows);
  assert.deepEqual(
    nets.map((r) => [r.id, r.campaigns, r.spend_cents, r.cpc_cents]),
    [
      ['google', 1, 13440, 25],
      ['meta', 1, 2000, 25],
    ],
  );
  assert.equal(
    m.networkRows([
      { provider: 'meta', spend_cents: 100 },
      { provider: 'meta', spend_cents: 200, impressions: 300 },
    ])[0].cpm_cents,
    1000,
  );
});

test('the sort puts a row without the figure last whichever way; the best and the worst are named only when they differ', async () => {
  const m = await load();
  const { rows } = m.campaignRows(overview, campaigns);
  assert.deepEqual(
    m.sortRows(rows, 'cpr_cents', 'asc').map((r) => r.id),
    ['201', '203'],
  );
  assert.deepEqual(
    m.sortRows(rows, 'cpr_cents', 'desc').map((r) => r.id),
    ['201', '203'],
  );
  assert.deepEqual(
    m.sortRows(rows, 'spend_cents').map((r) => r.id),
    ['201', '203'],
  );
  assert.deepEqual(
    m.sortRows(rows, 'spend_cents', 'asc').map((r) => r.id),
    ['203', '201'],
  );
  assert.deepEqual(m.standingOf(rows, 'cpm_cents'), { best: '203', worst: '201' }, 'a lower CPM is the best');
  assert.deepEqual(m.standingOf(rows, 'ctr_pct'), { best: '201', worst: '203' }, 'a higher click rate is the best');
  assert.deepEqual(m.standingOf(rows, 'cpc_cents'), { best: null, worst: null }, 'the same CPC: nobody is best');
  assert.deepEqual(m.standingOf(rows, 'cpr_cents'), { best: null, worst: null }, 'one measured row: nobody is best');
  assert.deepEqual(m.standingOf(rows, 'spend_cents'), { best: null, worst: null }, 'a count has no best');
  assert.deepEqual(m.standingOf([], 'cpm_cents'), { best: null, worst: null });
  assert.ok(m.SORTABLE.cpm_cents.lowerIsBetter && !m.SORTABLE.ctr_pct.lowerIsBetter && !m.SORTABLE.spend_cents.lowerIsBetter);
});

test('the currency and the empty words', async () => {
  const m = await load();
  assert.equal(m.currencyOf(campaigns, null), 'EUR');
  assert.equal(m.currencyOf([], { currency: 'gbp' }), 'GBP');
  assert.equal(m.currencyOf(undefined, undefined), 'USD');
  assert.equal(m.hasNumbers({ spend_cents: 0, impressions: 0 }), false);
  assert.equal(m.hasNumbers({ spend_cents: 0, impressions: 5 }), true);
  assert.equal(m.hasNumbers(undefined), false);
  assert.equal(m.emptyOf([], 30).title, 'No campaign yet');
  assert.equal(m.emptyOf([{ status: 'draft' }], 30).title, 'No campaign has spent yet');
  assert.equal(m.emptyOf([{ status: 'active' }], 7).title, 'Nothing counted in the last 7 days');
  assert.equal(m.figureText(m.FIGURES[0], null, 'EUR', money), 'Not measured yet');
  assert.equal(m.figureText(m.FIGURES[4], 2.5, 'EUR', money), '2.50x');
  assert.equal(m.figureText(m.FIGURES[2], 3.5, 'EUR', money), '3.50%');
});
