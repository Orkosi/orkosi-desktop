'use strict';

/**
 * social-acct-autopilot.test.js — the rules of the social autopilot's strip (screens/comms/_social-autopilot.js):
 * the status sentence, the figures, why it waits, what "Run now" answered, and the dialog's form.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/comms/_social-autopilot.js');

const state = (more = {}) => ({
  settings: { enabled: true, mode: 'approve', posts_per_day: null, account_ids: null },
  platform_enabled: true,
  limits: { posts_per_day: 1, default_posts_per_day: 1, max_posts_per_day: 3 },
  plan: { tier: 'pro', tier_name: 'Pro', plan_active: true, monthly_limit: 30, included: true },
  usage: { today: 0, this_month: 4, waiting: 1 },
  accounts: [
    { id: 11, network: 'instagram', handle: 'harborcafe', chosen: true },
    { id: 16, network: 'facebook', handle: 'harborcafe', chosen: false },
  ],
  next_post: { scheduled_at: '2026-12-24T09:00:00Z', networks: ['instagram'], waiting_for_approval: true },
  paused: null,
  prices: { caption_cents: 2, publish_cents: 1 },
  ...more,
});

test('the status sentence follows the plan, the platform switch, the owner’s switch and a pause', async () => {
  const m = await model();
  assert.equal(m.statusOf(state()).key, 'on');
  assert.match(m.statusOf(state()).detail, /waits for your approval/);
  assert.equal(
    m.statusOf(state({ settings: { enabled: true, mode: 'publish' } })).detail,
    'It writes posts and publishes them at their time, without a click.',
  );
  const off = m.statusOf(state({ settings: { enabled: false } }));
  assert.equal(off.key, 'off');
  assert.match(off.detail, /Each post costs \$0\.02 to write and \$0\.01 when it is published/);
  assert.equal(m.statusOf(state({ platform_enabled: false })).key, 'platform_off');
  const plan = m.statusOf(state({ plan: { tier: 'free', tier_name: 'Free', included: false, monthly_limit: 0 } }));
  assert.equal(plan.key, 'plan');
  assert.match(plan.detail, /not included in the Free plan/);
  assert.equal(plan.actions[0].kind, 'plans');
  const ended = m.statusOf(state({ plan: { tier: 'pro', tier_name: 'Pro', plan_active: false, included: false, monthly_limit: 0 } }));
  assert.match(ended.detail, /Your plan has ended/);
  const paused = m.statusOf(state({ paused: { reason: 'no_credits', message: null } }));
  assert.equal(paused.key, 'paused');
  assert.match(paused.detail, /not enough credits/);
  assert.equal(m.statusOf(null).key, 'off');
});

test('the figures count against the limits and name the next post in the reader’s words', async () => {
  const m = await model();
  const f = { num: (n) => Number(n).toLocaleString('en-US'), money: (c) => `$${(c / 100).toFixed(2)}`, time: () => '24 Dec, 09:00' };
  const facts = m.factsOf(state(), f);
  assert.deepEqual(
    facts.map((x) => [x.id, x.value]),
    [
      ['mode', 'Drafts wait for your approval'],
      ['per-day', 'Up to 1'],
      ['today', '0 of 1'],
      ['month', '4 of 30'],
      ['next', '24 Dec, 09:00 on Instagram, waits for your approval'],
    ],
  );
  assert.equal(m.factsOf(state({ plan: { included: true, monthly_limit: -1 } }), f)[3].value, '4');
  assert.deepEqual(m.factsOf(state({ settings: { enabled: false } })), []);
  assert.equal(m.nextPostText(null), 'Nothing planned yet');
});

test('a pause has a title, the server’s sentence or the standing one, and what clears it', async () => {
  const m = await model();
  const known = m.pausedOf({ reason: 'no_accounts', message: null });
  assert.equal(known.title, 'No account can take a post');
  assert.deepEqual(
    known.actions.map((a) => a.kind),
    ['connections', 'settings'],
  );
  assert.equal(m.pausedOf({ reason: 'plan', message: 'Said by the server.' }).message, 'Said by the server.');
  assert.equal(m.pausedOf({ reason: 'something_else' }).title, 'The autopilot is waiting');
  assert.equal(m.pausedOf(null), null);
});

test('what "Run now" answered becomes one line: written, drawing, paused or nothing this time', async () => {
  const m = await model();
  assert.equal(m.outcomeOf(null), null);
  const made = m.outcomeOf(
    { created: true, needs_approval: true, network: 'instagram', scheduled_at: '2026-12-24T09:00:00Z' },
    {},
    { time: () => '24 Dec, 09:00' },
  );
  assert.equal(made.key, 'approval');
  assert.equal(made.tone, 'ok');
  assert.equal(made.detail, 'It is planned on Instagram at 24 Dec, 09:00 and goes out only after you approve it.');
  assert.equal(
    m.outcomeOf({ created: true, needs_approval: false }, { dryRun: true }).detail,
    'It goes out without a click. Dry run is on: it will not reach the network.',
  );
  assert.equal(m.outcomeOf({ drawing: true, network: 'x' }).title, 'The post for X is being written and its picture drawn');
  const paused = m.outcomeOf({ created: false, paused: 'no_credits', message: null });
  assert.equal(paused.tone, 'warn');
  assert.equal(paused.actions[0].kind, 'credits');
  assert.equal(m.outcomeOf({ created: false, message: 'Not due yet.' }).detail, 'Not due yet.');
  const before = state();
  assert.deepEqual(m.afterDrawing(before, null), { settled: false, result: null });
  assert.deepEqual(m.afterDrawing(before, state({ usage: { today: 1 } }), { network: 'x' }), {
    settled: true,
    result: { created: true, needs_approval: true, network: 'x' },
  });
  assert.deepEqual(m.afterDrawing(before, state({ paused: { reason: 'picture_failed' } })), { settled: true, result: null });
  assert.equal(m.afterDrawing(before, state()).settled, false);
});

test('the form starts from the state, is held to the ceiling, and sends what the server takes', async () => {
  const m = await model();
  const s = state();
  const form = m.formOf(s);
  assert.deepEqual(form, { enabled: true, mode: 'approve', posts_per_day: '1', account_ids: [11] });
  assert.deepEqual(
    m.perDayOptions(s).map((o) => o.label),
    ['1 post a day', '2 posts a day', '3 posts a day'],
  );
  assert.equal(m.ceilingOf({}), 1);
  assert.equal(m.formProblem({ ...form, account_ids: [] }, s), 'Tick at least one account, or switch the autopilot off.');
  assert.equal(m.formProblem({ ...form, enabled: false, account_ids: [] }, s), null);
  // the owner never set a number and keeps the platform's: null goes on following it
  assert.deepEqual(m.bodyOf('shop', form, s), {
    product_slug: 'shop',
    enabled: true,
    mode: 'approve',
    posts_per_day: null,
    account_ids: [11],
  });
  assert.equal(m.bodyOf('shop', { ...form, posts_per_day: '2' }, s).posts_per_day, 2);
  assert.equal(m.bodyOf('shop', { ...form, account_ids: [11, 16] }, s).account_ids, null, 'every account ticked and never narrowed: null');
  assert.deepEqual(m.heldTo({ ...form, posts_per_day: '9', account_ids: [11, 99] }, s), { ...form, posts_per_day: '3', account_ids: [11] });
  assert.equal(m.heldTo(form, s), form);
  assert.equal(
    m.saveProblemOf({ code: 'ABOVE_DAILY_CEILING', details: { limit: 2 } }).message,
    'The autopilot posts at most 2 times a day for one product. Posts a day was set to that: save again to keep it.',
  );
  assert.equal(m.saveProblemOf({ code: 'AUTOPILOT_NOT_IN_PLAN', message: 'Not in Free.' }).kind, 'plan');
  assert.equal(m.saveProblemOf({ code: 'ACCOUNT_NOT_OF_PRODUCT' }).kind, 'accounts');
  assert.equal(m.saveProblemOf({ code: 'OTHER' }), null);
});
