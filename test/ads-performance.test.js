'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const model = import('../src/renderer/src/orkosi/screens/ads/_performance-model.js');
const date = '2026-03-02';
const first = {
  date,
  level: 'campaign',
  campaign_id: '1',
  currency: 'EUR',
  spend_cents: 1200,
  clicks: 10,
  impressions: 100,
  revenue_cents: 3000,
  actions: { lead: 2, purchase: 1 },
};
const second = { ...first, date: '2026-03-03', spend_cents: 800, clicks: 10, impressions: 900, actions: { lead: 0, purchase: 3 } };
const inventory = {
  accounts: [{ id: 'one' }],
  campaigns: [{ id: '1', currency: 'EUR', account_id: 'one', icp_id: 'a' }],
  ads: [{ id: 'ad', creative_id: 'cr', campaign_id: '1', set_id: 'set' }],
  sets: [{ id: 'set', campaign_id: '1', icp_id: 'b' }],
  icps: [{ id: 'a' }, { id: 'b' }],
  creatives: [{ id: 'cr' }, { id: 'idle' }],
  tests: [
    {
      id: 'test',
      variants: [
        { id: 'a', ad_id: 'ad' },
        { id: 'b', ad_id: 'ad' },
      ],
    },
  ],
};
test('campaign spend never implies creative, profile or test delivery', async () => {
  const { explore } = await model;
  const { overview, groups } = explore(
    { ...inventory, rows: [first, { ...second, level: 'ad', ad_id: 'ad' }, { ...second, level: 'ad_set', set_id: 'set' }] },
    date,
    second.date,
  );
  assert.equal(overview.rows.length, 1);
  assert.equal(groups.accounts.get('one').rows.length, 1);
  assert.equal(groups.creatives.get('cr').rows[0].date, second.date);
  assert.equal(groups.creatives.get('idle').rows.length, 0);
  assert.equal(groups.icps.get('a').rows.length, 0);
  assert.equal(groups.icps.get('b').rows.length, 1);
  assert.equal(groups.tests.get('test').rows.length, 1);
  const only = explore({ ...inventory, rows: [first] }, date, date);
  assert.equal(only.groups.creatives.get('cr').rows.length, 0);
  assert.equal(only.overview.rows[0].spend_cents, 1200);
});
test('weekly and monthly ratios use totals, keep currencies separate and preserve sparse reports', async () => {
  const { historyOf, measures } = await model;
  for (const interval of ['Week', 'Month']) {
    const [{ values }] = historyOf([first, second, { ...first, currency: 'USD' }], 'EUR', interval, date, second.date);
    assert.equal(values.CTR.value, 2);
    assert.equal(values.CPC.value, 100);
    assert.equal(values.CPM.value, 2000);
    assert.equal(values.CPL.value, 1000);
    assert.equal(values['CPA · purchase'].value, 500);
    assert.equal(values.ROAS.value, 3);
  }
  const days = historyOf([{ ...first, spend_cents: 0, fetched_at: date + 'T12:00:00Z' }], 'EUR', 'Day', date, second.date);
  assert.equal(days[0].values.Spend.value, 0);
  assert.equal(days[0].partial, true);
  assert.equal(days[1].values.Spend.value, null);
  assert.equal(measures([first, { ...second, actions: {} }], 'EUR').CPL.value, null);
});
test('free and paying, organic and unmatched events stay distinct from linked paid costs', async () => {
  const { explore, measures } = await model;
  const paid = { level: 'event', source: 'paid', date, campaign_id: '1', signups: 6, payers: 2 };
  const { overview, groups } = explore(
    {
      ...inventory,
      rows: [
        first,
        paid,
        { ...paid, source: 'organic', campaign_id: null },
        { ...paid, campaign_id: null },
        { level: 'event', date, source: 'paid', campaign_id: '1', actions: { 'site.View': 3 } },
      ],
    },
    date,
    date,
  );
  const m = measures(overview.rows, 'EUR');
  assert.equal(m.CAC.value, 600);
  assert.equal(m['Cost per signup'].value, 200);
  assert.equal(m['Free signups · paid'].value, 12);
  assert.equal(m['First paying customers · organic'].value, 2);
  assert.equal(m['CPA · site.View'].value, 400);
  assert.equal(groups.creatives.get('cr').rows.length, 0);
});
test('named tests and unambiguous campaign profiles keep campaign totals even without creative history', async () => {
  const { explore } = await model;
  const single = {
    ...inventory,
    sets: [],
    ads: [],
    creatives: [],
    tests: [{ id: 'named', campaign_id: '1', variants: [] }],
    rows: [first],
  };
  const { groups, campaignOnly } = explore(single, date, date);
  assert.equal(groups.tests.get('named').rows[0].spend_cents, 1200);
  assert.equal(groups.icps.get('a').rows.length, 1);
  assert.equal(campaignOnly.length, 1);
  const result = explore({ ...inventory, rows: [first, { ...first, level: 'ad', ad_id: 'ad', spend_cents: 400 }] }, date, date);
  assert.equal(result.incomplete.length, 1);
  assert.equal(result.campaignOnly.length, 0);
});
