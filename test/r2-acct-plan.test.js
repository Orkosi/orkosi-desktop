'use strict';

/**
 * r2-acct-plan.test.js — what the Plan overview works out itself (screens/billing/r2-acct-plan.js): where a product
 * line stands, the plan tile from the product lines, the used window, the balance in credits and the allowance rows.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/billing/r2-acct-plan.js');

const date = (v) => (v ? `D(${v})` : '');
const money = (c) => `$${(c / 100).toFixed(2)}`;
const sub = {
  tier: 'starter',
  tier_name: 'Starter',
  status: 'active',
  stripe_subscription_id: 'sub_1',
  current_period_end: '2026-12-30',
  price_label: '$25 per product a month',
  credits_label: '2,000 credits every month',
  credit_allowance: { label: '4,000 credits every month', products: 2, not_on_plan: [{ customer_app_id: 3, name: 'Quay Books' }] },
};
const live = { live: true, ending: false };

test('where a product line stands', async () => {
  const { lineStanding } = await load();
  assert.equal(lineStanding({ card_trial: { ends_at: '2027-01-01' } }), 'trial');
  assert.equal(lineStanding({ trial_expired: true }), 'paused');
  assert.equal(lineStanding({ paused: { at: '2026-12-01' } }), 'paused');
  assert.equal(lineStanding({ cancel_at: '2026-12-30' }), 'ending');
  assert.equal(lineStanding({ extra: true, billed: false }), 'unbilled');
  assert.equal(lineStanding({ extra: true, billed: false, paid_pending: true }), 'plan');
  assert.equal(lineStanding({ monthly_cents: 2500 }), 'plan');
});

test('the plan in force: live, ending, overdue, ended, a booked move', async () => {
  const { planStatus } = await load();
  const on = planStatus(sub, live, date);
  assert.equal(on.value, 'Starter');
  assert.equal(on.hint, '$25 per product a month · 4,000 credits every month · renews D(2026-12-30)');
  assert.equal(on.then, 'renews D(2026-12-30)');
  const ending = planStatus(sub, { live: true, ending: true }, date);
  assert.equal(ending.state, 'ending');
  assert.equal(ending.tone, 'warn');
  assert.match(ending.hint, /ends D\(2026-12-30\)$/);
  const overdue = planStatus({ ...sub, status: 'past_due' }, live, date);
  assert.equal(overdue.then, 'payment overdue: update your card');
  const ended = planStatus({ ...sub, paid_ended_at: '2026-12-10' }, { live: false, ending: false }, date);
  assert.equal(ended.value, 'No active plan');
  assert.equal(ended.hint, 'Your paid plan ended on D(2026-12-10). Pick a plan to continue.');
  const booked = planStatus({ ...sub, pending_downgrade: { name: 'Free', effective_at: '2026-12-30' } }, live, date);
  assert.equal(booked.then, 'Starter moves to Free on D(2026-12-30)');
  // without a live subscription the allowance's label is not the plan's words
  const free = planStatus({ tier: 'free', credits_label: '1,000 credits on signup' }, { live: false, ending: false }, date);
  assert.equal(free.value, 'Free');
  assert.equal(free.hint, '1,000 credits on signup');
});

test('several products on plans: how many, which, what they cost together', async () => {
  const { severalOnPlans } = await load();
  const lines = {
    lines: [
      { tier_name: 'Starter', monthly_cents: 2500 },
      { tier_name: 'Starter' },
      { tier_name: 'Pro', extra: true, billed: false },
      { trial: true },
    ],
    monthly_total_cents: 5000,
  };
  const several = severalOnPlans(lines, money);
  assert.equal(several.value, '2 products on a plan');
  assert.deepEqual(several.parts, ['2 on Starter', '$50.00 a month in total', '1 on a free trial', '1 not billed yet']);
  assert.equal(severalOnPlans({ lines: [{}] }, money), null);
  assert.deepEqual(severalOnPlans({ lines: [{ tier_name: 'Pro' }, {}] }, money).parts, ['1 on Pro, 1']);
});

test('the plan tile from the product lines', async () => {
  const { planTile } = await load();
  const two = planTile(
    sub,
    {
      plan: 'starter',
      lines: [
        { name: 'Harbor Cafe', tier: 'starter', tier_name: 'Starter' },
        { name: 'Quay Books', tier: 'free', tier_name: 'Free' },
      ],
      monthly_total_cents: 2500,
    },
    live,
    { date, money },
  );
  assert.equal(two.value, '2 products on a plan');
  assert.equal(two.hint, '1 on Starter, 1 on Free · $25.00 a month in total · renews D(2026-12-30)');
  const one = planTile(sub, { plan: 'starter', lines: [{ name: 'Harbor Cafe', tier: 'starter' }] }, live, { date, money });
  assert.equal(one.value, 'Starter');
  assert.match(one.hint, /^Harbor Cafe · \$25 per product a month/);
  const trial = planTile(
    sub,
    { plan: 'starter', lines: [{ name: 'Harbor Cafe', tier_name: 'Pro', card_trial: { ends_at: '2027-01-05' } }] },
    live,
    { date, money },
  );
  assert.deepEqual([trial.value, trial.hint, trial.tone], ['Pro', 'Harbor Cafe · free trial until D(2027-01-05)', 'warn']);
  const none = planTile(sub, null, live, { date, money });
  assert.equal(none.value, 'Starter');
  const ended = planTile({ ...sub, paid_ended_at: '2026-12-10' }, { lines: [{}, {}] }, { live: false, ending: false }, { date, money });
  assert.equal(ended.value, 'No active plan');
});

test('the used window and what the period used', async () => {
  const { periodUsedCents, usedWindow } = await load();
  const since = (from, kind) => `${kind}:${from}`;
  assert.deepEqual(usedWindow({ period_from: '2026-12-11T11:34:00Z', period_kind: 'subscription' }, since), {
    label: 'Used since subscription:2026-12-11T11:34:00Z',
    hint: "Credits used since your plan's current period began",
  });
  assert.equal(
    usedWindow({ period_from: '2026-12-01T00:00:00Z', period_kind: 'month' }, since).hint,
    'Credits used this calendar month (UTC)',
  );
  assert.equal(usedWindow({}, since).label, 'This period');
  assert.equal(periodUsedCents({ current_month_spend_cents: 1840 }), 1840);
  assert.equal(periodUsedCents({ current_month_spend_usd: '18.4' }), 1840);
  assert.equal(periodUsedCents({}), null);
});

test('the balance in credits, with what was received', async () => {
  const { balanceFigures } = await load();
  const f = balanceFigures({ balance_cents: 48200, lifetime_deposited_cents: 52000, credits_per_dollar: 100 });
  assert.deepEqual(f, { perDollar: 100, balanceCents: 48200, balanceCredits: 48200, receivedCredits: 52000 });
  assert.equal(balanceFigures({ balance_cents: 48200 }).balanceCredits, null);
  assert.equal(balanceFigures({ balance_cents: 100, lifetime_deposited_cents: 0, credits_per_dollar: 100 }).receivedCredits, null);
  assert.equal(balanceFigures(null).balanceCents, null);
});

test('the products row names what is and is not on a paid plan', async () => {
  const { productsRow } = await load();
  const row = productsRow({ usage: { products: { current: 2 } } }, sub.credit_allowance);
  assert.equal(row.current, 2);
  assert.deepEqual(row.lines, [
    '2 products are on a paid plan and add monthly credits.',
    'Not on a paid plan, so it adds no monthly credits: Quay Books.',
  ]);
  assert.deepEqual(productsRow(null, null), { current: null, lines: [] });
});

test('open tasks against the plan number', async () => {
  const { openTasksRow } = await load();
  const none = openTasksRow({ current: 3, limit: null, unlimited: true, running: 1, waiting: 1 });
  assert.equal(none.share, null);
  assert.deepEqual(none.lines, [
    'This workspace has no limit on how many agent tasks are open at once. Each task uses credits as it runs.',
    'Open now: 1 running, 1 waiting to start, 1 being checked.',
  ]);
  const some = openTasksRow({ current: 4, limit: 5 });
  assert.equal(some.share, 0.8);
  assert.equal(some.toFinish, 0);
  assert.match(some.lines[0], /^Your plan accepts a task you add while fewer than 5 agent tasks are open\. There is no monthly number/);
  const full = openTasksRow({ current: 6, limit: 5 });
  assert.equal(full.share, 1);
  assert.equal(full.toFinish, 2);
  assert.match(full.lines[0], /6 are open now, so a new task is accepted once 2 of them finish\./);
  assert.match(full.lines[1], /more than 5 can be open/);
  assert.equal(
    openTasksRow({ current: 1, limit: 1 }).lines[0].includes('1 is open now, so a new task is accepted once 1 of them finishes.'),
    true,
  );
});
