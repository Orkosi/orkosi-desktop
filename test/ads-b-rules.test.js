// The words and numbers of the Rules panel (screens/ads/_rules-model.js), without the screen.
const test = require('node:test');
const assert = require('node:assert/strict');

const money = (cents, currency) => `${currency || '?'} ${(Number(cents || 0) / 100).toFixed(2)}`;

test('the form becomes the body the server takes, amounts in cents', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_rules-model.js');
  const form = { ...m.emptyForm(), name: 'Stop at thirty', threshold: '30', min_spend: '20.50', cooldown_hours: '48' };
  const { body, errors } = m.toBody(form);
  assert.deepEqual(errors, {});
  assert.equal(body.threshold, 3000);
  assert.equal(body.min_spend_cents, 2050);
  assert.equal(body.cooldown_hours, 48);
  assert.equal(body.campaign_id, null);
  assert.equal(body.network, null);
  // a raise needs its ceiling; a percent line stays a percent
  const raise = m.toBody({ ...form, action: 'raise_budget', change_pct: '10' });
  assert.equal(raise.body, null);
  assert.match(raise.errors.max_daily_budget, /maximum/);
  const ctr = m.toBody({ ...form, metric: 'ctr', threshold: '1.5' });
  assert.equal(ctr.body.threshold, 1.5);
  // and back: a stored rule fills the form with amounts
  const back = m.formFromRule({ ...body, id: 1 });
  assert.equal(back.threshold, '30.00');
  assert.equal(back.min_spend, '20.50');
});

test('the state of a rule and the actions its network allows', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_rules-model.js');
  assert.equal(m.ruleState({ enabled: true }), 'on');
  assert.equal(m.ruleState({ enabled: false, confirmed_at: '2026-01-01' }), 'off');
  assert.equal(m.ruleState({ enabled: false, confirmed_at: null }), 'unconfirmed');
  assert.equal(m.STATE_LABELS.unconfirmed, 'Waiting for your OK');
  const options = {
    networks: [
      { id: 'meta', label: 'Meta', actions: m.ALL_ACTIONS },
      { id: 'google', label: 'Google Ads', actions: ['notify'] },
    ],
  };
  assert.deepEqual(m.actionsFor(options, 'google'), ['notify']);
  assert.deepEqual(m.actionsFor(options, 'all'), m.ALL_ACTIONS);
  assert.deepEqual(m.notifyOnlyNetworks(options), ['Google Ads']);
  assert.deepEqual(m.controlledNetworks(options), ['Meta']);
  assert.equal(m.sharedCurrency([{ currency: 'EUR' }, { currency: 'EUR' }]), 'EUR');
  assert.equal(m.sharedCurrency([{ currency: 'EUR' }, { currency: 'USD' }]), null);
});

test('a check-now row and a history row in plain words, money with its currency', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_rules-model.js');
  const nothing = m.describeDryRun(
    { would: 'nothing', metric: 'cpa', metric_value: 1034, currency: 'EUR', reason: 'condition_not_met', why: null },
    money,
  );
  assert.equal(nothing.acts, false);
  assert.equal(nothing.title, 'Would do nothing');
  assert.equal(nothing.detail, 'Cost per result EUR 10.34. The condition is not true right now.');
  const raise = m.describeDryRun(
    { would: 'raise_budget', metric: 'roas', metric_value: 3.5, currency: 'EUR', before_cents: 1500, after_cents: 1800 },
    money,
  );
  assert.equal(raise.title, 'Would raise the daily budget from EUR 15.00 to EUR 18.00');
  assert.equal(raise.detail, 'Return on ad spend 3.5x.');
  const noResult = m.describeDryRun(
    { would: 'nothing', metric: 'cpa', metric_value: null, currency: 'EUR', no_results_yet: true, totals: { spend_cents: 4200 } },
    money,
  );
  assert.match(noResult.detail, /^Cost per result unknown: no result yet, EUR 42.00 spent\./);
  const failed = m.describeRun(
    { outcome: 'failed', action: 'pause', metric: 'cpa', metric_value: 2500, details: { currency: 'EUR' }, error: 'Token expired.' },
    money,
  );
  assert.equal(failed.tone, 'bad');
  assert.equal(failed.detail, 'Cost per result EUR 25.00. Token expired.');
  const done = m.describeRun(
    { outcome: 'executed', action: 'pause', metric: 'cpa', metric_value: 2500, details: { currency: 'EUR' } },
    money,
  );
  assert.equal(done.title, 'Paused the campaign');
});

test('the footnote of a rule: never a check nobody made', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_rules-model.js');
  const ago = () => '2 hours ago';
  assert.equal(m.rowFootnote({ last_fired_at: null, last_check: null }, ago), 'Has not triggered yet.');
  assert.equal(
    m.rowFootnote(
      { last_fired_at: '2026-12-23T10:00:00Z', last_check: { at: '2026-12-23T12:00:00Z', campaigns: 2, executed: 0, stale: 1, failed: 0 } },
      ago,
    ),
    'Last triggered 2 hours ago. Last check 2 hours ago: 2 campaigns checked, nothing to do, 1 skipped because the numbers were out of date.',
  );
  assert.equal(m.lastCheckFailed({ last_check: { failed: 1 } }), true);
  assert.equal(m.hoursAsSpan(72), '3 days');
  assert.equal(m.hoursAsSpan(24), '1 day');
  assert.equal(m.hoursAsSpan(36), '36 hours');
});

test('the ready-made rules: their intro from the baseline, and whether one is in use', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_rules-model.js');
  assert.equal(
    m.tacticsIntro({ days: 30, currency: 'EUR', usual: { cost_per_result_cents: 1034, click_rate_pct: 2.1, return: 3.5 } }, money),
    'Worked out from your own numbers of the last 30 days: a result costs you EUR 10.34, your ads are clicked 2.1% of the times they are shown and they bring back 3.5x what they cost.',
  );
  assert.match(m.tacticsIntro({ days: 30, currency: 'EUR', usual: {} }, money), /too few results in the last 30 days/);
  assert.equal(m.tacticUse({ rules: 1, switched_on: 1 }), 'on');
  assert.equal(m.tacticUse({ rules: 1, switched_on: 0 }), 'saved');
  assert.equal(m.tacticUse({ rules: 0 }), null);
});
