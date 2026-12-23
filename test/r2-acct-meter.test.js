'use strict';

/**
 * r2-acct-meter.test.js — what the Meter tab works out itself (screens/billing/r2-acct-meter.js): which alerts are
 * said and how, the spending limit's words, and the dollar field read back as cents.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/billing/r2-acct-meter.js');
const money = (c) => `$${(c / 100).toFixed(2)}`;

test('alerts: acknowledged ones are kept quiet, a threshold the meter has not reached is not said', async () => {
  const { alertRows } = await load();
  const meters = {
    build_minutes: { label: 'Build minutes', used: 330, included: 300 },
    lambda_invocations: { label: 'Requests to your site', used: 412000, included: 500000 },
    ai_credits: { label: 'Credits', percentage: 100, ledger_priced: true },
  };
  const rows = alertRows(
    [
      { metric: 'build_minutes', threshold_pct: 100 },
      { metric: 'lambda_invocations', threshold_pct: 80 },
      { metric: 'lambda_invocations', threshold_pct: 90 },
      { metric: 'lambda_invocations', threshold_pct: 50, acknowledged: true },
      { metric: 'ai_credits', threshold_pct: 100 },
      { metric: 'storage_gb', label: 'Storage', threshold_pct: 80 },
    ],
    meters,
  );
  assert.deepEqual(
    rows.map((r) => [r.metric, r.threshold_pct, r.plan, r.words]),
    [
      ['build_minutes', 100, true, 'Build minutes: all of what your plan includes this month is used.'],
      ['lambda_invocations', 80, true, 'Requests to your site: 80% of what your plan includes this month is used.'],
      ['ai_credits', 100, false, "This month's plan credits are used. Work goes on with the credits in your balance."],
      ['storage_gb', 80, true, 'Storage: 80% of what your plan includes this month is used.'],
    ],
  );
  assert.deepEqual(alertRows(null, meters), []);
  assert.match(
    alertRows([{ metric: 'ai_credits', threshold_pct: 80 }], { ai_credits: { percentage: 85, ledger_priced: true } })[0].words,
    /^80% of this month's plan credits are used/,
  );
});

test('the spending limit: the plan default, your own, reached, not applied, zero', async () => {
  const { capWords } = await load();
  const base = {
    cap_cents: 5000,
    source: 'tier',
    settled_cents: 1250,
    remaining_cents: 3750,
    reached: false,
    paused_environments: 0,
    enforced: true,
  };
  const tier = capWords(base, money);
  assert.equal(tier.badge, 'The plan default: $50.00 a month');
  assert.deepEqual(tier.lines, ['Charged this month: $12.50.', 'Left under the limit: $37.50.']);
  assert.equal(tier.tone, undefined);
  assert.equal(capWords({ ...base, source: 'tenant' }, money).badge, 'Your limit: $50.00 a month');
  const reached = capWords({ ...base, reached: true, paused_environments: 2, remaining_cents: 0 }, money);
  assert.equal(reached.badge, 'Limit reached: environments paused');
  assert.equal(reached.tone, 'bad');
  assert.equal(reached.lines[2], '2 environments are paused for the limit.');
  const off = capWords({ ...base, reached: true, enforced: false }, money);
  assert.equal(off.reached, false);
  assert.equal(off.badge, 'The plan default: $50.00 a month');
  assert.match(off.lines.at(-1), /not applied today/);
  assert.match(capWords({ ...base, cap_cents: 0 }, money).lines.at(-1), /^A limit of \$0\.00 is reached at once/);
  const none = capWords({ cap_cents: null, source: 'none', settled_cents: 0, remaining_cents: null }, money);
  assert.equal(none.badge, 'No limit');
  assert.deepEqual(none.lines, ['Charged this month: $0.00.']);
});

test('the dollar field: cents on the wire, empty is the plan default, the bound is the server one', async () => {
  const { fieldDollars, parseCap } = await load();
  assert.equal(fieldDollars(5000), '50.00');
  assert.equal(fieldDollars(null), '');
  assert.deepEqual(parseCap(' 12.5 ', 1000000), { cents: 1250 });
  assert.deepEqual(parseCap('', 1000000), { cents: null });
  assert.deepEqual(parseCap('0', 1000000), { cents: 0 });
  assert.match(parseCap('ten', 1000000).error, /dollar amount/);
  assert.match(parseCap('-1', 1000000).error, /dollar amount/);
  assert.match(parseCap('20000', 1000000).error, /largest limit/);
  assert.deepEqual(parseCap('20000', null), { cents: 2000000 });
});
