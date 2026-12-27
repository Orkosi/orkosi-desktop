'use strict';

/**
 * plan-limits.test.js — what the app works out from the limits answer and the price list (orkosi/plan-limits.js):
 * the answer read or refused by its shape, the two meters of the frame at none used, near the end and all used,
 * the rows of Billing, the wall of each limit's refusal (with a button, with none, from the code alone), what an
 * older server leaves untouched, "look again", and the words a new account is told while the plan is open.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/plan-limits.js');

const ACTION = { kind: 'upgrade', label: 'See the Starter plan', url: '/app/billing?tab=plans', plan: 'starter', plan_name: 'Starter' };
const limit = (key, label, more = {}) => ({
  key,
  label,
  unit: null,
  period: null,
  figure: 1,
  used: 0,
  remaining: 1,
  reached: false,
  resets_at: null,
  value_label: '',
  refusal: { code: `${key.toUpperCase()}_LIMIT`, message: `The ${label.toLowerCase()} of your plan are used.`, action: ACTION },
  ...more,
});
const FREE = {
  data: {
    plan: { slug: 'free', name: 'Free forever', free: true, lifted_by: { slug: 'starter', name: 'Starter' } },
    limits: [
      limit('chat_messages', 'Chat messages today', {
        period: 'day',
        figure: 50,
        used: 12,
        remaining: 38,
        resets_at: '2026-12-25T00:00:00.000Z',
        value_label: '12 of 50',
        refusal: { code: 'CHAT_DAILY_LIMIT', message: 'You have sent the 50 chat messages your plan has for today.', action: ACTION },
      }),
      limit('credits', 'Credits', {
        period: 'month',
        figure: 150,
        used: null,
        remaining: 212,
        value_label: '212 left',
        refusal: { code: 'INSUFFICIENT_CREDITS', message: 'Your credits are used up.', action: ACTION },
      }),
      limit('products', 'Products', {
        figure: 1,
        used: 1,
        remaining: 0,
        reached: true,
        value_label: '1 of 1',
        refusal: { code: 'PLAN_PRODUCT_LIMIT', message: 'Your plan has one product, and it is started.', action: ACTION },
      }),
      limit('social_accounts', 'Social accounts', {
        figure: 2,
        used: 1,
        remaining: 1,
        value_label: '1 of 2',
        refusal: {
          code: 'SOCIAL_ACCOUNTS_LIMIT',
          message: 'Your plan connects 2 social accounts, and they are connected.',
          action: ACTION,
        },
      }),
      limit('own_domain', 'Your own domain', {
        figure: 0,
        used: null,
        remaining: null,
        reached: true,
        value_label: 'Not on your plan',
        refusal: { code: 'PLAN_CUSTOM_DOMAINS_LIMIT', message: 'Your own domain is not on your plan.', action: ACTION },
      }),
      limit('video', 'Video', {
        figure: 0,
        used: null,
        remaining: null,
        reached: true,
        value_label: 'Not on your plan',
        refusal: { code: 'OPTION_NOT_IN_PLAN', message: 'Video is not on your plan.', action: null },
      }),
      limit('ai_models', 'AI models', { figure: 2, used: null, remaining: null, value_label: 'DeepSeek only', refusal: null }),
    ],
  },
};
const PAID = {
  data: {
    plan: { slug: 'starter', name: 'Starter', free: false, lifted_by: null },
    limits: FREE.data.limits.map((l) => ({
      ...l,
      figure: null,
      used: null,
      remaining: null,
      reached: false,
      value_label: 'No limit',
      refusal: null,
    })),
  },
};

test('the limits answer is read by its shape, and anything else is no answer at all', async () => {
  const { limitsAnswer, isFree, limitOf } = await load();
  const free = limitsAnswer(FREE);
  assert.equal(free.plan.name, 'Free forever');
  assert.equal(free.plan.lifted_by.name, 'Starter');
  assert.equal(isFree(free), true);
  assert.equal(free.limits.length, 7);
  assert.equal(limitOf(free, 'chat_messages').remaining, 38);
  assert.equal(limitOf(free, 'nothing'), null);
  // a paid plan: the same shape, the limits lifted
  assert.equal(isFree(limitsAnswer(PAID)), false);
  assert.equal(limitOf(limitsAnswer(PAID), 'credits').figure, null);
  // an older server, or another shape, gives nothing to draw from
  assert.equal(limitsAnswer(undefined), null);
  assert.equal(limitsAnswer(null), null);
  assert.equal(limitsAnswer({ data: { balance_cents: 100 } }), null);
  assert.equal(limitsAnswer({ data: [] }), null);
  assert.equal(limitsAnswer({ data: { plan: { slug: 'free' } } }), null);
  assert.equal(limitsAnswer({ error: { code: 'NOT_FOUND' } }), null);
  // a limit without a label is still a row; a reached flag the server left out is worked out from the figures
  const bare = limitsAnswer({ data: { plan: { slug: 'free', free: true }, limits: [{ key: 'ai_employees', figure: 1, used: 1 }] } });
  assert.equal(bare.plan.name, 'Free');
  assert.deepEqual([bare.limits[0].label, bare.limits[0].remaining, bare.limits[0].reached], ['Ai employees', 0, true]);
});

test('the meters of the frame: none used, near the end, all used; none on a paid plan; none without an answer', async () => {
  const { limitsAnswer, frameMeters } = await load();
  const fresh = frameMeters(limitsAnswer(FREE));
  assert.deepEqual(
    fresh.map((m) => [m.key, m.label, m.words, m.tone, m.reached]),
    [
      ['chat_messages', 'Chat messages today', '12 of 50', null, false],
      ['credits', 'Credits', '212 left', null, false],
    ],
  );
  const near = limitsAnswer({
    data: {
      ...FREE.data,
      limits: FREE.data.limits.map((l) => (l.key === 'chat_messages' ? { ...l, used: 41, remaining: 9, value_label: '41 of 50' } : l)),
    },
  });
  assert.equal(frameMeters(near)[0].tone, 'warn');
  const all = limitsAnswer({
    data: {
      ...FREE.data,
      limits: FREE.data.limits.map((l) =>
        l.key === 'chat_messages' ? { ...l, used: 50, remaining: 0, reached: true, value_label: '50 of 50' } : l,
      ),
    },
  });
  assert.deepEqual([frameMeters(all)[0].tone, frameMeters(all)[0].reached], ['bad', true]);
  assert.deepEqual(frameMeters(limitsAnswer(PAID)), []);
  assert.deepEqual(frameMeters(null), []);
  // the words without a value_label: the figures the server gave, plainly
  const plain = limitsAnswer({ data: { plan: { free: true }, limits: [{ key: 'credits', label: 'Credits', figure: 150, remaining: 7 }] } });
  assert.equal(frameMeters(plain)[0].words, '7 of 150 left');
});

test('the rows of Billing: every limit, its share, its tone, and the wall of a reached one', async () => {
  const { limitsAnswer, limitRows, meterWords, shareOf } = await load();
  const rows = limitRows(limitsAnswer(FREE));
  assert.deepEqual(
    rows.map((r) => [r.key, r.words, r.share, r.reached, Boolean(r.wall)]),
    [
      ['chat_messages', '12 of 50', 0.24, false, false],
      ['credits', '212 left', null, false, false],
      ['products', '1 of 1', 1, true, true],
      ['social_accounts', '1 of 2', 0.5, false, false],
      ['own_domain', 'Not on your plan', null, true, true],
      ['video', 'Not on your plan', null, true, true],
      ['ai_models', 'DeepSeek only', null, false, false],
    ],
  );
  assert.equal(rows[2].wall.message, 'Your plan has one product, and it is started.');
  assert.equal(rows[5].wall.action, null, 'a refusal without an action is a wall without a button');
  // a paid plan reads as lifted
  const paid = limitRows(limitsAnswer(PAID));
  assert.equal(
    paid.every((r) => r.words === 'No limit' && !r.reached && r.share === null),
    true,
  );
  assert.deepEqual(limitRows(null), []);
  // the words and the share from figures alone
  assert.equal(meterWords({ figure: null, value_label: '' }), 'No limit');
  assert.equal(meterWords({ figure: 0, value_label: '' }), 'Not on your plan');
  assert.equal(meterWords({ figure: 10, used: 3, remaining: null, value_label: '' }), '3 of 10');
  assert.equal(shareOf({ figure: 10, used: null, remaining: 2 }), 0.8);
  assert.equal(shareOf({ figure: 0 }), null);
});

test('a refusal that names its limit opens the wall: the sentence, the button, the hour, for each kind of action', async () => {
  const { limitsAnswer, wallOf, hrefOf } = await load();
  const answer = limitsAnswer(FREE);
  const refused = (code, limit, more = {}) => ({
    status: 403,
    code,
    message: `The server's sentence about ${limit}.`,
    details: [{ limit, figure: 2, used: 2, resets_at: null, action: ACTION, ...more }],
  });
  const social = wallOf(refused('SOCIAL_ACCOUNTS_LIMIT', 'social_accounts'), answer);
  assert.deepEqual(
    [social.limit, social.title, social.message, social.action.label, social.action.url, social.resetsAt],
    [
      'social_accounts',
      'Social accounts',
      "The server's sentence about social_accounts.",
      'See the Starter plan',
      '/app/billing?tab=plans',
      null,
    ],
  );
  assert.equal(hrefOf(social.action, 'https://dev.orkosi.com'), 'https://dev.orkosi.com/app/billing?tab=plans');
  assert.equal(hrefOf(social.action, 'https://dev.orkosi.com/'), 'https://dev.orkosi.com/app/billing?tab=plans');
  // the daily count: the hour it starts again rides with the refusal
  const chat = wallOf(
    {
      status: 429,
      code: 'CHAT_DAILY_LIMIT',
      message: 'No more today.',
      details: [{ limit: 'chat_messages', resets_at: '2026-12-25T00:00:00.000Z', action: ACTION }],
    },
    answer,
  );
  assert.deepEqual([chat.title, chat.resetsAt], ['Chat messages today', '2026-12-25T00:00:00.000Z']);
  // credits: the button buys credits; its address is the server's
  const credits = wallOf(
    refused('INSUFFICIENT_CREDITS', 'credits', { action: { kind: 'credits', label: 'Buy credits', url: '/app/billing?tab=credits' } }),
    answer,
  );
  assert.deepEqual([credits.title, credits.action.kind, credits.action.label], ['Credits', 'credits', 'Buy credits']);
  // nothing to buy: a wall with the sentence alone
  const wait = wallOf(refused('FREE_PLAN_DAY_STOP', 'free_day_stop', { action: { kind: 'wait', label: '' } }), answer);
  assert.deepEqual([wait.title, wait.action], ['Free use today', null]);
  assert.equal(hrefOf(null, 'https://dev.orkosi.com'), null);
  // action null: no button, and the limits answer's own button is not borrowed
  const silent = wallOf(refused('AI_EMPLOYEES_LIMIT', 'ai_employees', { action: null }), answer);
  assert.deepEqual([silent.title, silent.action], ['AI employees', null]);
  // a limit the answer does not know still has a title
  assert.equal(wallOf(refused('X', 'hosting_requests'), answer).title, 'Requests to your site');
  assert.equal(wallOf(refused('X', 'something_new'), answer).title, 'Your plan stops here');
  // the other kinds of action: one that names only a plan, one with an address elsewhere
  assert.equal(hrefOf({ kind: 'upgrade', label: 'See plans', url: null }, 'https://o.test'), null);
  assert.equal(
    hrefOf({ kind: 'upgrade', label: 'See plans', url: 'https://orkosi.com/pricing' }, 'https://o.test'),
    'https://orkosi.com/pricing',
  );
  assert.equal(hrefOf({ kind: 'upgrade', label: 'See plans', url: 'javascript:alert(1)' }, 'https://o.test'), null);
});

test('a refusal without details[0].limit opens no wall, whatever its code or status: the server decides, never the app', async () => {
  const { limitsAnswer, wallOf } = await load();
  const answer = limitsAnswer(FREE);
  // the codes of the contract, alone: a toast or the form's note, as before, even with a limits answer in hand
  assert.equal(wallOf({ status: 403, code: 'PLAN_PRODUCT_LIMIT', message: 'One product.' }, answer), null);
  assert.equal(wallOf({ status: 403, code: 'HOSTING_REQUESTS_LIMIT', message: 'Paused.' }, answer), null);
  assert.equal(wallOf({ status: 429, code: 'CHAT_DAILY_LIMIT', message: 'Tomorrow.' }, answer), null);
  // an older server, or a paid plan's credits: its refusals are what they were
  assert.equal(wallOf({ status: 402, code: 'INSUFFICIENT_CREDITS', message: 'You need 13 credits.' }, null), null);
  assert.equal(wallOf({ status: 402, code: 'INSUFFICIENT_CREDITS', message: 'You need 13 credits.' }, undefined), null);
  assert.equal(wallOf({ status: 402, code: 'INSUFFICIENT_CREDITS', message: 'You need 13 credits.' }, answer), null);
  // only the server's own word opens one, with or without the limits answer
  assert.equal(
    wallOf({ status: 402, code: 'INSUFFICIENT_CREDITS', message: 'Used up.', details: [{ limit: 'credits' }] }, null).limit,
    'credits',
  );
  assert.equal(wallOf({ status: 409, code: 'DUPLICATE_TASK', message: 'Already asked.' }, answer), null);
  assert.equal(wallOf({ status: 403, code: 'FORBIDDEN', message: 'Not your role.', details: [{ field: 'x' }] }, answer), null);
  assert.equal(wallOf(null, answer), null);
  assert.equal(wallOf({ message: '', details: [{ limit: 'video', action: null }] }, null), null, 'a wall needs a sentence');
});

test('a door’s flat body opens the wall too: the key is details[0].limit, never the body’s own figure `limit`', async () => {
  const { limitsAnswer, wallOf } = await load();
  const answer = limitsAnswer(FREE);
  // what the main process hands the window for a flat body: the sentence, the code, and everything beside them as
  // one object, the route's own list inside it (session.js refusalOf)
  const product = {
    status: 402,
    code: 'PLAN_PRODUCT_LIMIT',
    message: 'Your plan has one product, and it is started. The Starter plan lets you start more.',
    details: {
      plan: 'free',
      limit: 1,
      count: 1,
      upgrade_to: 'starter',
      upgrade_name: 'Starter',
      details: [{ limit: 'products', figure: 1, used: 1, resets_at: null, action: ACTION }],
    },
  };
  const wall = wallOf(product, answer);
  assert.deepEqual(
    [wall.limit, wall.title, wall.action.label, wall.action.url, wall.resetsAt, wall.code],
    ['products', 'Products', 'See the Starter plan', '/app/billing?tab=plans', null, 'PLAN_PRODUCT_LIMIT'],
  );
  assert.equal(wall.message, product.message);
  const domain = {
    status: 403,
    code: 'PLAN_CUSTOM_DOMAINS_LIMIT',
    message: 'Your own domain is not on your plan.',
    details: {
      limit: 0,
      used: 0,
      plan: 'free',
      upgrade_to: 'starter',
      upgrade_name: 'Starter',
      upgrade_url: '/app/billing?tab=plans',
      details: [{ limit: 'own_domain', figure: 0, used: 0, resets_at: null, action: null }],
    },
  };
  assert.deepEqual([wallOf(domain, answer).limit, wallOf(domain, answer).action], ['own_domain', null], 'action null: no button');
  assert.equal(wallOf(domain, null).limit, 'own_domain', 'with no limits answer in hand too');
  // the same flat bodies before the list was added to them: a figure where a key would stand is no key, no wall
  assert.equal(wallOf({ ...product, details: { plan: 'free', limit: 1, count: 1, upgrade_to: 'starter' } }, answer), null);
  assert.equal(wallOf({ ...domain, details: { limit: 0, used: 0, plan: 'free', upgrade_url: '/app/billing?tab=plans' } }, answer), null);
  assert.equal(wallOf({ ...domain, details: { limit: 0, used: 0, details: [] } }, answer), null);
  assert.equal(wallOf({ ...domain, details: { limit: 0, details: [{ limit: 7 }] } }, answer), null);
});

test('look again: lifted when the limit is no longer reached, or the plan is no longer free', async () => {
  const { limitsAnswer, lifted } = await load();
  const free = limitsAnswer(FREE);
  assert.equal(lifted(free, 'products'), false);
  assert.equal(lifted(free, 'social_accounts'), true);
  assert.equal(lifted(limitsAnswer(PAID), 'products'), true);
  assert.equal(lifted(null, 'products'), false);
  assert.equal(lifted(free, 'unknown'), false);
});

test('a new account is told of the free plan only while the list says it is open, in the list’s own words', async () => {
  const { freeOffer } = await load();
  const rows = [
    {
      slug: 'free',
      name: 'Free forever',
      billing_model: 'free',
      price_cents: 0,
      credits_label: '300 credits once, then 150 a month',
      features: ['One product', 'DeepSeek'],
    },
    { slug: 'starter', name: 'Starter', billing_model: 'subscription', price_cents: 2500, credits_label: '2,000 credits every month' },
  ];
  const offer = freeOffer({ data: rows, meta: { free_plan: { open: true } } });
  assert.deepEqual(offer, {
    slug: 'free',
    name: 'Free forever',
    price_label: '',
    credits_label: '300 credits once, then 150 a month',
    features: ['One product', 'DeepSeek'],
  });
  // the switch off, or an older list without the word: nothing is said
  assert.equal(freeOffer({ data: rows, meta: { free_plan: { open: false } } }), null);
  assert.equal(freeOffer({ data: rows, meta: {} }), null);
  assert.equal(freeOffer({ data: rows }), null);
  assert.equal(freeOffer(null), null);
  // a free row the server did not name is not offered: the app has no plan name of its own to put there
  const unnamed = [{ ...rows[0], name: '' }, rows[1]];
  assert.equal(freeOffer({ data: unnamed, meta: { free_plan: { open: true } } }), null);
  // before the plan's own row: the trial row at no price stands for it
  const old = [{ slug: 'free', name: 'Free', billing_model: 'trial', price_cents: 0, credits_label: '1,000 credits on signup' }];
  assert.equal(freeOffer({ data: old, meta: { free_plan: { open: true } } }).credits_label, '1,000 credits on signup');
  // open, but no free row to speak of
  assert.equal(freeOffer({ data: [rows[1]], meta: { free_plan: { open: true } } }), null);
});

test('invalid usage is unavailable instead of becoming a measured zero', async () => {
  const { limitsAnswer, shareOf } = await load();
  for (const used of [' ', false, [], {}]) {
    const report = limitsAnswer({ plan: { name: 'Test' }, limits: [{ key: 'messages', figure: 50, used }] });
    assert.equal(shareOf(report.limits[0]), null);
  }
});
