'use strict';

/**
 * r2-acct-account.test.js — what the account pages work out themselves (screens/account/r2-acct-account.js): who
 * did a thing and what a spend charged and refunded, the product tiles and price lines, the next product's words,
 * and the week of an agent's credits.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/account/r2-acct-account.js');
const credits = (cents) => `${cents} credits`;
const money = (cents) => `$${(cents / 100).toFixed(2)}`;

test('activity: who did it, and what a spend charged and gave back', async () => {
  const { whoOf, chargedSuffix, secondLine } = await load();
  assert.equal(whoOf({ actor_user_id: 77, actor: 'Ana' }, 77), 'You');
  assert.equal(whoOf({ actor_user_id: 78, actor: 'Bruno' }, 77), 'Bruno');
  assert.equal(whoOf({ actor_user_id: 78 }, 77), 'A teammate');
  assert.equal(whoOf({ actor: 'cron' }, 77), 'Orkosi');
  assert.equal(
    chargedSuffix({ amount_cents: -180, spent_cents: 220, refunded_cents: 40 }, credits),
    ' (220 credits charged, 40 credits refunded)',
  );
  assert.equal(chargedSuffix({ amount_cents: -180, spent_cents: 180, refunded_cents: 0 }, credits), '');
  assert.equal(chargedSuffix({ amount_cents: -180, refunded_cents: 40 }, credits), '');
  assert.equal(chargedSuffix(null, credits), '');
  assert.equal(secondLine('2 hours ago', 'Ana', 'Tasks'), '2 hours ago · Ana · Tasks');
  assert.equal(secondLine('2 hours ago', '', 'Credits'), '2 hours ago · Credits');
});

test('products: the tiles, a brand total, the price line', async () => {
  const { productTiles, brandMonthlyUsd, priceLine } = await load();
  const brands = [
    {
      id: 1,
      products: [
        { slug: 'a', price_usd_month: 49, tier_name: 'Pro' },
        { slug: 'b', price_usd_month: '25' },
      ],
    },
    { id: 2, products: [] },
  ];
  assert.deepEqual(productTiles(brands, [{ slug: 'c' }]), { brands: 2, products: 3, monthlyUsd: 74 });
  assert.deepEqual(productTiles([], []), { brands: 0, products: 0, monthlyUsd: null });
  assert.equal(brandMonthlyUsd(brands[0]), 74);
  assert.equal(brandMonthlyUsd(brands[1]), null);
  assert.equal(priceLine({ price_usd_month: 49, tier_name: 'Pro' }, money), '$49.00 a month · Pro plan');
  assert.equal(priceLine({ tier_name: 'Free' }, money), 'Free plan');
  assert.equal(priceLine({ price_usd_month: 0 }, money), '$0.00 a month');
  assert.equal(priceLine({}, money), '');
});

test('the next product: the server sentence first, else the kind of quote', async () => {
  const { startWords } = await load();
  assert.equal(startWords({ kind: 'included', message: 'Nothing more to pay.' }, money), 'Nothing more to pay.');
  assert.equal(
    startWords({ kind: 'billed_line', line: { tier_name: 'Starter', monthly_cents: 2500 } }, money),
    'The next product starts on Starter: $25.00 a month, charged to the card on file the moment it starts.',
  );
  assert.match(
    startWords({ kind: 'billed_line', line: { tier: 'pro' }, charge: { state: 'not_charged' } }, money),
    /^The next product starts on pro\. Nothing is charged for it today/,
  );
  assert.equal(startWords({ kind: 'not_allowed' }, money), 'This workspace pays only for credits. Pick a plan to add a product.');
  assert.equal(
    startWords({ kind: 'included', plan: { paid: true } }, money),
    'Already paid for: the next product adds nothing to what you pay each month.',
  );
  assert.equal(startWords({ kind: 'included' }, money), '');
  assert.equal(startWords(null, money), '');
});

test('agents: the week of credits', async () => {
  const { weekOfCredits } = await load();
  const week = weekOfCredits([
    { day: '2026-12-17', turns: 2, credits_cents: 4 },
    { day: '2026-12-18', turns: 0, credits_cents: 0 },
    { day: '2026-12-19', turns: 3, credits_cents: '11' },
  ]);
  assert.deepEqual(
    week.points.map((p) => [p.x, p.y]),
    [
      ['2026-12-17', 4],
      ['2026-12-18', 0],
      ['2026-12-19', 11],
    ],
  );
  assert.deepEqual([week.totalCents, week.turns, week.days, week.empty], [15, 5, 3, false]);
  assert.equal(weekOfCredits([{ day: '2026-12-17', credits_cents: 0 }]).empty, true);
  assert.equal(weekOfCredits(null).empty, true);
});
