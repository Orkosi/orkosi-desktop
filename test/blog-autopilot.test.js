'use strict';

/**
 * blog-autopilot.test.js — the rules of the blog's autopilot (screens/seo/_blog-autopilot.js): the pace, the hours
 * in the reader's own time, the limits, what a month can come to, and the sentence that says what it is doing.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const rules = () => import('../src/renderer/src/orkosi/screens/seo/_blog-autopilot.js');
const say = (cents) => `${Math.round(cents)} credits`;
const day = () => '3 January';

test('the pace never goes under the floor, the hours follow today', async () => {
  const a = await rules();
  assert.equal(a.paceLabel(7), 'Once a week');
  assert.equal(a.paceLabel(5), 'Every 5 days');
  assert.deepEqual(
    a.paceOptions(2).map((o) => o.value),
    ['4', '5', '7', '14', '30'],
    'a stored pace under the floor is not offered',
  );
  assert.deepEqual(
    a.paceOptions(10).map((o) => o.value),
    ['4', '5', '7', '10', '14', '30'],
  );
  assert.deepEqual(
    a.paceOptions(5, 7).map((o) => o.value),
    ['7', '14', '30'],
  );
  const hours = a.hourOptions(new Date('2026-07-15T12:00:00Z'), (d) => d.toISOString());
  assert.equal(hours.length, 24);
  assert.equal(hours.find((h) => h.value === '9').label, '2026-07-15T09:00:00.000Z', 'built on the date given, not on January');
  assert.equal(a.ownLimitProblem('', 8), null);
  assert.equal(a.ownLimitProblem('1.5', 8), 'Enter a whole number, or leave it empty.');
  assert.equal(a.ownLimitProblem('9', 8), 'Your plan allows 8 articles a month.');
  assert.equal(a.ownLimitProblem('90', a.UNLIMITED), null);
});

test('what a month can come to, and what it costs', async () => {
  const a = await rules();
  assert.deepEqual(a.monthlyMost({ intervalDays: 7, planLimit: a.UNLIMITED, ownLimit: '', priceCents: 52 }), { articles: 5, cents: 260 });
  assert.deepEqual(a.monthlyMost({ intervalDays: 4, planLimit: 6, ownLimit: '3', priceCents: 52 }), { articles: 3, cents: 156 });
  assert.equal(a.costLine({ articles: 0, cents: 0 }, say), 'No article is written.');
  assert.equal(a.costLine({ articles: 1, cents: 52 }, say), 'Up to 1 article a month, 52 credits at most.');
  assert.equal(a.costLine({ articles: 2, cents: 104 }, say, { exact: false }), 'Up to 2 articles a month, about 104 credits.');
  assert.equal(a.usageText({ this_month: 4, limit: a.UNLIMITED, remaining: null }), '4 this month');
  assert.equal(a.usageText({ this_month: 4, limit: 15, remaining: 11 }), '4 of 15 this month');
  assert.equal(a.articleCents({ price_cents: 20, writing_cents: 32 }), 52);
  assert.equal(a.articleCents({ price_cents: 150, all_in: true, writing_cents: 32 }), 150);
  assert.match(
    a.articlePriceLine({ price_cents: 20, writing_cents: 32 }, say),
    /^Each article costs 20 credits, about 32 credits more for the writing\./,
  );
  assert.match(a.articlePriceLine({ price_cents: 150, all_in: true }, say), /^150 credits per article, all in\./);
});

test('what autopilot is doing, in one sentence', async () => {
  const a = await rules();
  const base = {
    settings: {
      enabled: true,
      interval_days: 7,
      publish_hour_utc: 9,
      monthly_limit: null,
      topic_sources: ['keywords'],
      article_types: ['guide'],
    },
    plan: { included: true },
    usage: { this_month: 1, limit: 8, remaining: 7 },
    price_cents: 20,
    writing_cents: 32,
    queue: { next_publication_at: '2026-01-03T09:00:00Z' },
    cadence: { min_days: 4 },
  };
  assert.deepEqual(a.statusOf(base, { say, day }), {
    key: 'on',
    title: 'Autopilot is on',
    detail: 'Once a week, 1 of 8 this month. Next article on 3 January.',
  });
  assert.equal(
    a.statusOf({ ...base, settings: { ...base.settings, enabled: false } }, { say, day }).detail,
    'Turn it on and articles are written and scheduled for you, 52 credits each.',
  );
  assert.equal(a.statusOf({ ...base, paused: { message: 'No credits left.' } }, { say, day }).key, 'paused');
  assert.equal(
    a.statusOf({ ...base, plan: { included: false, tier_name: 'Starter' } }, { say, day }).detail,
    'Autopilot writes and schedules articles for you. It is not included in the Starter plan.',
  );
  assert.equal(
    a.statusOf({ ...base, plan: { included: false, plan_active: false } }, { say, day }).detail.includes('Your plan has ended'),
    true,
  );
  const form = a.formOf({ ...base, settings: { ...base.settings, interval_days: 2 } });
  assert.equal(form.interval_days, '4', 'floored to the cadence');
  assert.equal(form.monthly_limit, '');
  assert.deepEqual(a.bodyOf('harbor-cafe', { ...form, monthly_limit: ' 6 ', tone: ' warm ' }), {
    product_slug: 'harbor-cafe',
    enabled: true,
    interval_days: 4,
    publish_hour_utc: 9,
    monthly_limit: 6,
    topic_sources: ['keywords'],
    article_types: ['guide'],
    tone: 'warm',
  });
  assert.deepEqual(a.toggled(['a'], 'b', true), ['a', 'b']);
  assert.deepEqual(a.toggled(['a', 'b'], 'a', false), ['b']);
});
