'use strict';

/**
 * r2-home-model.test.js — the pure part of the Home dashboards (screens/home/r2-home-model.js): the five task states
 * that sum to the total, the health word, the month chart of visitors and sales, the payments facts, the setup count
 * and the strip of the journey.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/home/r2-home-model.js');

test('every task is in exactly one of five states and the states sum to the total', async () => {
  const { taskBuckets } = await load();
  const out = taskBuckets({ done: 3, in_progress: 1, review: 1, todo: 2, waiting_for_user: 1, failed: 1, cancelled: 2 }, 11);
  assert.equal(out.total, 11);
  assert.deepEqual(
    out.buckets.map((b) => [b.key, b.count, b.pct]),
    [
      ['done', 3, 27.3],
      ['running', 2, 18.2],
      ['waiting', 2, 18.2],
      ['attention', 2, 18.2],
      ['cancelled', 2, 18.2],
    ],
  );
  assert.equal(out.buckets.find((b) => b.key === 'attention').failed, 1);
  assert.equal(
    out.buckets.reduce((s, b) => s + b.count, 0),
    out.total,
  );
});

test('a total the statuses do not explain waits; the board columns win when the server sent them', async () => {
  const { taskBuckets } = await load();
  assert.equal(taskBuckets({ done: 2 }, 5).buckets.find((b) => b.key === 'waiting').count, 3);
  const byBoard = taskBuckets({ done: 9 }, 4, { queued: 1, running: 1, needs_you: 1, done: 1, stopped: 0 });
  assert.deepEqual(
    byBoard.buckets.map((b) => b.count),
    [1, 1, 1, 1, 0],
  );
  assert.equal(taskBuckets({}, null).total, 0);
  assert.equal(taskBuckets({ unheard_of: 2 }).buckets.find((b) => b.key === 'waiting').count, 2);
});

test('the health word is the server status in words, and says when nothing reported', async () => {
  const { healthWords, uptimeTone, tasksCounted } = await load();
  assert.deepEqual(healthWords({ status: 'green' }), { label: 'Live', tone: 'ok' });
  assert.deepEqual(healthWords({ status: 'yellow' }), { label: 'Degraded', tone: 'warn' });
  assert.deepEqual(healthWords({ status: 'red' }), { label: 'Down', tone: 'bad' });
  assert.deepEqual(healthWords(null), { label: 'No signal', tone: 'muted' });
  assert.equal(healthWords({ status: 'unknown' }, { status: 'not_deployed' }).label, 'Not deployed');
  assert.equal(healthWords({ status: 'unknown' }, { status: 'building' }).label, 'Building');
  assert.equal(healthWords({ status: 'healthy' }).label, 'Live');
  assert.equal(uptimeTone(99.9), 'ok');
  assert.equal(uptimeTone(97), 'warn');
  assert.equal(uptimeTone(80), 'bad');
  assert.equal(uptimeTone(null), 'muted');
  assert.equal(tasksCounted({ board: {}, counted: false }), false);
  assert.equal(tasksCounted({ board: { done: 1 } }), true);
  assert.equal(tasksCounted(null), false);
});

test('the month chart has one row a day, null until a thing is counted and 0 when it counted nothing', async () => {
  const { homeChartSeries, monthDays } = await load();
  const now = new Date('2026-12-05T10:00:00Z');
  assert.deepEqual(monthDays(now), ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  const nothing = homeChartSeries({ traffic: null, revenue: null, now });
  assert.equal(nothing.rows.length, 5);
  assert.deepEqual(nothing.rows[0], { day: '2026-12-01', visitors: null, sales_cents: null });
  assert.equal(nothing.visitorsKnown, false);
  assert.equal(nothing.paymentsCta, 'Connect payments');
  assert.equal(nothing.visitors7d, null);
  const both = homeChartSeries({
    traffic: { tracking_installed: true, visitors_7d: 41, daily: [{ day: '2026-12-03', visitors: 7 }] },
    revenue: {
      stripe: { connected: true, can_pay: true },
      income: { status: 'ok', currency: 'eur', month_cents: 4200, daily_month: [{ day: '2026-12-05', cents: 4200 }] },
    },
    now,
  });
  assert.deepEqual(both.rows[2], { day: '2026-12-03', visitors: 7, sales_cents: 0 });
  assert.deepEqual(both.rows[4], { day: '2026-12-05', visitors: 0, sales_cents: 4200 });
  assert.equal(both.salesKnown, true);
  assert.equal(both.currency, 'eur');
  assert.equal(both.salesMonthCents, 4200);
  const unfinished = homeChartSeries({ traffic: null, revenue: { stripe: { connected: true, can_pay: false, state: 'onboarding' }, income: { status: 'ok', daily_month: [] } }, now }); // prettier-ignore
  assert.equal(unfinished.salesKnown, true, 'an account that is there has its figures');
  assert.equal(unfinished.paymentsConnected, false, 'but no client can pay yet');
  assert.equal(unfinished.paymentsCta, 'Finish in Stripe');
  // the seven-day fact comes with the page's one read; the month's days from the traffic route, which has none
  const split = homeChartSeries({
    traffic: { tracking_installed: true, daily: [] },
    revenue: null,
    insights: { traffic: { visitors_7d: 412, tracking_installed: true } },
    now,
  });
  assert.equal(split.visitors7d, 412);
  assert.equal(split.visitorsKnown, true);
});

test('payments facts: connected is not "clients can pay"', async () => {
  const { paymentsFacts } = await load();
  assert.equal(paymentsFacts(null).canPay, false);
  assert.equal(paymentsFacts({ connected: true }).canPay, true, 'an answer without can_pay reads as before');
  const waiting = paymentsFacts({ connected: true, can_pay: false, state: 'in_review' });
  assert.equal(waiting.waiting, true);
  assert.equal(waiting.label, 'Under review by Stripe');
  assert.equal(waiting.cta, 'Manage Stripe');
  assert.equal(paymentsFacts({ connected: true, can_pay: true }).cta, 'Manage Stripe');
});

test('the setup count is the one count of the workspace, and the strip lays the road flat', async () => {
  const { setupCount, countLine, journeyStrip, stepTarget, stepLook } = await load();
  assert.equal(setupCount(null), null);
  assert.deepEqual(setupCount({ done: 3, total: 7, percent: 43 }), {
    done: 3,
    total: 7,
    left: 4,
    percent: 43,
    complete: false,
    known: true,
  });
  assert.equal(setupCount({ done: 3, total: 7, setup: { done: 5, total: 16 } }).total, 16, 'the server`s setup count wins');
  assert.equal(countLine({ done: 3, total: 16 }), '3 of 16 setup steps done');
  assert.equal(countLine({ done: 16, total: 16 }), 'All 16 setup steps done');
  assert.equal(setupCount({ done: 0, total: 0 }).known, false);
  const journey = {
    done: 1,
    total: 3,
    next: 'logo',
    waves: [
      {
        id: 'idea',
        number: 1,
        title: 'Idea',
        status: 'done',
        steps: [{ key: 'name', title: 'Pick the name', status: 'done', section: 'brand' }],
      },
      {
        id: 'identity',
        number: 2,
        title: 'Identity',
        status: 'current',
        steps: [
          { key: 'logo', title: 'Set the logo', status: 'todo', section: 'brand' },
          { key: 'socials', title: 'Connect your socials', status: 'in_progress', task_id: 12, section: 'marketing/social' },
          { key: 'ads', title: 'Ads', status: 'attention', section: 'marketing/ads' },
        ],
      },
    ],
  };
  const strip = journeyStrip(journey);
  assert.equal(strip.next.key, 'logo');
  assert.deepEqual(
    strip.waves.map((w) => w.state),
    ['done', 'current'],
  );
  assert.deepEqual(
    strip.waves[1].stops.map((s) => s.look),
    ['next', 'running', 'attention'],
  );
  assert.equal(strip.waves[0].stops[0].look, 'done');
  assert.equal(stepLook({ status: 'skipped' }), 'skipped');
  assert.deepEqual(stepTarget(strip.waves[1].stops[1]), { kind: 'task', id: 12 });
  assert.deepEqual(stepTarget(strip.waves[1].stops[0]), { kind: 'section', section: 'brand' });
  assert.equal(stepTarget(null), null);
  assert.deepEqual(journeyStrip(null), { waves: [], next: null, count: null });
});

const notices = () => import('../src/renderer/src/orkosi/screens/home/r2-home-notices.js');

test('the notices of the overview: a paused site by its kind, a late payment with its last day', async () => {
  const { sitePausedNotice, paymentOverdueNotice, headerStatus, siteUrls } = await notices();
  assert.equal(sitePausedNotice(null), null);
  assert.equal(sitePausedNotice({ kind: null }), null);
  const owner = sitePausedNotice({ kind: 'owner' });
  assert.equal(owner.title, 'Your site is paused');
  assert.match(owner.body, /^You paused it\./);
  assert.deepEqual(owner.action, { label: 'Open Hosting', page: 'hosting' });
  assert.equal(sitePausedNotice({ kind: 'credits' }).action.page, 'credits');
  assert.equal(sitePausedNotice({ kind: 'plan', cause: 'cancelled' }).action.page, 'plan');
  assert.match(sitePausedNotice({ kind: 'plan_ended', until: '2027-01-15T00:00:00Z' }).body, /deleted on/);
  assert.equal(sitePausedNotice({ kind: 'archived' }).action, null);
  assert.match(sitePausedNotice({ kind: 'admin', note: 'a complaint' }).body, /Orkosi paused it: a complaint\./);

  const now = Date.parse('2026-12-23T10:00:00Z');
  const sub = { stripe_subscription_id: 'sub_1', status: 'past_due', tier_name: 'Starter', grace_until: '2026-12-26T10:00:00Z' };
  const late = paymentOverdueNotice(sub, now);
  assert.equal(late.title, 'Payment overdue');
  assert.match(late.body, /your Starter plan/);
  assert.match(late.body, /\(3 days left\)/);
  assert.equal(late.action.page, 'plan');
  assert.match(paymentOverdueNotice({ ...sub, grace_until: '2026-12-23T10:00:00Z' }, now).body, /today is the last day/);
  assert.match(paymentOverdueNotice({ ...sub, grace_until: null }, now).body, /while the card is tried again/);
  assert.equal(paymentOverdueNotice({ ...sub, status: 'active' }, now), null);
  assert.equal(paymentOverdueNotice({ ...sub, plan_active: false }, now), null);
  assert.equal(paymentOverdueNotice(null, now), null);

  assert.equal(headerStatus(null), null);
  assert.equal(headerStatus({ app: {} }), null);
  assert.deepEqual(headerStatus({ app: { status: 'active' } }), { word: 'Active', tone: 'ok', status: 'active' });
  assert.deepEqual(headerStatus({ app: { status: 'active' }, environments: { production: { paused: { kind: 'owner' } } } }), {
    word: 'Paused',
    tone: 'muted',
    status: 'paused',
  });
  assert.equal(headerStatus({ app: { status: 'self_heal' } }).word, 'Self heal');
  assert.deepEqual(siteUrls({ environments: { production: { url: 'https://a' }, dev: { url: null } } }), { live: 'https://a', test: null });
  assert.deepEqual(siteUrls(undefined), { live: null, test: null });
});

test('the journey hero: the rank, the one count, the XP read and the one next step with its door', async () => {
  const { journeyHero, rankLine, stepCta } = await load();
  assert.equal(journeyHero(null), null);
  const socials = {
    key: 'socials',
    title: 'Connect your socials',
    status: 'todo',
    xp: 100,
    section: 'marketing/social',
    cta: 'Connect a channel',
  };
  const journey = {
    waves: [
      { id: 'idea', number: 1, title: 'Idea', status: 'done', steps: [{ key: 'name', title: 'Pick the name', status: 'done', xp: 50 }] },
      { id: 'identity', number: 2, title: 'Identity', status: 'current', steps: [{ key: 'logo', status: 'done', xp: 100 }, socials] },
    ],
    done: 2,
    total: 3,
    percent: 67,
    xp: 150,
    xp_total: 1000,
    next: 'socials',
    rank: { id: 'swell', title: 'Swell', number: 2, of: 3, next: { id: 'breaker', title: 'Breaker', xp_needed: 250 } },
    ranks: [
      { id: 'ripple', title: 'Ripple', xp: 0, reached: true },
      { id: 'swell', title: 'Swell', xp: 150, reached: true },
      { id: 'breaker', title: 'Breaker', xp: 400, reached: false },
    ],
  };
  const hero = journeyHero(journey);
  assert.deepEqual(hero.rank, { id: 'swell', title: 'Swell', number: 2, of: 3 });
  assert.equal(hero.countLine, '2 of 3 setup steps done');
  assert.equal(hero.count.percent, 67);
  assert.equal(hero.complete, false);
  assert.equal(hero.xp, 150);
  assert.equal(hero.xpTotal, 1000);
  assert.equal(hero.rankLine, '250 XP to Breaker');
  assert.deepEqual(
    hero.ranks.map((r) => [r.id, r.reached, r.current]),
    [
      ['ripple', true, false],
      ['swell', true, true],
      ['breaker', false, false],
    ],
  );
  assert.equal(hero.next.key, 'socials');
  assert.equal(hero.next.cta, 'Connect a channel');
  assert.equal(hero.next.waiting, false);
  // a step a task runs: the door follows the task
  assert.equal(stepCta({ status: 'in_progress', task_id: 12 }), 'Follow the task');
  assert.equal(stepCta({ status: 'done', cta: 'Design the logo' }), 'Open');
  assert.equal(stepCta({ status: 'todo' }), 'Open');
  // the top rank, the whole road done, an XP nobody counted
  const top = journeyHero({
    ...journey,
    done: 3,
    percent: 100,
    next: null,
    rank: { id: 'breaker', title: 'Breaker', number: 3, of: 3 },
    xp: undefined,
  });
  assert.equal(top.complete, true);
  assert.equal(top.next, null);
  assert.equal(top.rankLine, 'The top rank. The whole journey is behind you.');
  assert.equal(top.xp, null);
  assert.equal(rankLine({}), 'The top rank. The whole journey is behind you.');
});

const mission = () => import('../src/renderer/src/orkosi/screens/home/r2-home-mission.js');

test('the mission: its pace, its limits with the one that holds it, and what it is at', async () => {
  const { paceOf, spendingRows, allowanceOf, atWork, spanWords, heldBy } = await mission();
  const now = Date.parse('2026-12-23T12:00:00Z');
  const at = (h) => new Date(now - h * 3600000).toISOString();
  // by the hour under two days, by the day after; nothing of less than an hour, of no spend, of an undated pause
  assert.deepEqual(paceOf({ state: 'running', started_at: at(3), spent_credits: 3600 }, now), { cents: 1200, per: 'hour', over: '3 h' });
  assert.deepEqual(paceOf({ state: 'running', started_at: at(120), spent_credits: 20000 }, now), {
    cents: 4000,
    per: 'day',
    over: '5 days',
  });
  assert.equal(paceOf({ state: 'running', started_at: at(0.5), spent_credits: 900 }, now), null);
  assert.equal(paceOf({ state: 'running', started_at: at(3), spent_credits: 0 }, now), null);
  assert.equal(paceOf({ state: 'paused', started_at: at(3), spent_credits: 300 }, now), null);
  assert.equal(paceOf({ state: 'paused', started_at: at(3), state_since: at(1), spent_credits: 400 }, now).cents, 200);
  assert.equal(paceOf({ state: 'stopped', started_at: at(4), ended_at: at(2), spent_credits: 100 }, now).cents, 50);
  assert.equal(spanWords(80 * 60000), '1 h 20 min');
  assert.equal(spanWords(45 * 60000), '45 min');

  const m = {
    state: 'running',
    waiting_on: { kind: 'limit', period: 'day', resumes_at: '2026-12-24T00:00:00Z' },
    allowance_credits: 5000,
    spent_credits: 1944,
    planner_credits: 60,
    held_credits: 320,
    left_credits: 2736,
    spending: { day: { limit_credits: 2500, used_credits: 2500, resets_at: '2026-12-24T00:00:00Z' }, month: { limit_credits: 0 } },
  };
  assert.equal(heldBy(m), 'day');
  const rows = spendingRows(m);
  assert.equal(rows.length, 1, 'a period without a limit is no row');
  assert.deepEqual(rows[0], {
    key: 'day',
    label: 'In one day',
    used: 2500,
    limit: 2500,
    percent: 100,
    full: true,
    holds: true,
    resets_at: '2026-12-24T00:00:00Z',
  });
  assert.equal(spendingRows({ ...m, state: 'paused' })[0].holds, false);
  assert.deepEqual(spendingRows({}), []);
  assert.deepEqual(allowanceOf(m), { allowance: 5000, spent: 1944, percent: 39, work: 1884, planning: 60, held: 320, left: 2736 });
  assert.equal(allowanceOf({ spent_credits: 50, planner_credits: 90 }).planning, 50, 'the planner never took more than was spent');
  assert.equal(allowanceOf({}).percent, 0);

  const view = {
    mission: m,
    waiting_for_you: [
      { task_id: 507, title: 'Which price is right?' },
      { task_id: 508, title: 'Which photo?' },
    ],
    running: [
      { task_id: 1, title: 'Held one', held_on_our_side: true },
      { task_id: 505, title: 'A page for private events' },
    ],
  };
  assert.deepEqual(atWork(view), {
    asks: { title: 'Which price is right?', task_id: 507, more: 1 },
    now: { title: 'A page for private events', task_id: 505, more: 0 },
  });
  assert.deepEqual(atWork({ ...view, mission: { ...m, state: 'stopped' } }), { asks: null, now: null });
  assert.deepEqual(atWork({ mission: m }), { asks: null, now: null });
});

test('traffic and growth: counted or not, and the sign-ups a product reports', async () => {
  const { visitorCounting, hostedOnOrkosi, trafficEmptyWords, trafficFacts, growthFacts } = await load();
  const hosted = { environments: { production: { hosting: { type: 'orkosi' } } } };
  assert.equal(visitorCounting(null), 'unknown');
  assert.equal(visitorCounting({ traffic: { tracking_installed: true } }), 'counting');
  assert.equal(visitorCounting({ ...hosted, traffic: { tracking_installed: false } }), 'built_in');
  assert.equal(visitorCounting({ traffic: { tracking_installed: false } }), 'needs_tag');
  assert.equal(hostedOnOrkosi({ environments: { production: { hosting: { type: 'none' } } } }), false);
  assert.equal(trafficEmptyWords({ ...hosted, traffic: {} }).cta, 'See visitors');
  assert.equal(trafficEmptyWords({ traffic: {} }).cta, 'Connect analytics');
  // a figure nobody counted is null, never 0
  const none = trafficFacts({ traffic: { tracking_installed: false, visitors_7d: 0 } });
  assert.equal(none.visitors7d, null);
  const some = trafficFacts({
    traffic: {
      tracking_installed: true,
      visitors_7d: 412,
      pageviews_7d: 1190,
      daily: [{ day: '2026-12-20T00:00:00Z', visitors: 40, pageviews: '120' }],
      top_pages: [{ path: '/', views: 640 }],
    },
  });
  assert.equal(some.visitors7d, 412);
  assert.deepEqual(some.daily, [{ day: '2026-12-20', visitors: 40, pageviews: 120 }]);
  assert.deepEqual(some.topPages, [{ path: '/', views: 640 }]);
  assert.deepEqual(growthFacts(hosted, undefined), { reporting: null, signups30d: null, activeUsers: null });
  assert.deepEqual(growthFacts(hosted, { total: 0, totals: { users: { d30: 0 } } }), { reporting: true, signups30d: 0, activeUsers: 0 });
  assert.deepEqual(growthFacts({}, { total: 0, totals: null }), { reporting: false, signups30d: 0, activeUsers: 0 });
  assert.equal(growthFacts({}, { total: 3, totals: { users: { d30: 1 } } }).reporting, true);
});

const revenue = () => import('../src/renderer/src/orkosi/screens/home/r2-home-revenue.js');

test('revenue: the recurring figure only when a client can pay, the steps count, the rail against its limit', async () => {
  const { revenueFigure, stepsProgress, railMeter } = await revenue();
  const paying = {
    stripe: { connected: true, can_pay: true, state: 'enabled' },
    income: { currency: 'eur', mrr_cents: 28800 },
    mrr_cents: 28800,
  };
  assert.equal(revenueFigure(paying).mrr, 28800);
  assert.equal(revenueFigure(paying).caption, 'Monthly recurring revenue');
  assert.equal(
    revenueFigure({ ...paying, mrr_cents: null, income: { currency: 'eur', mrr_cents: null } }).mrr,
    null,
    'not reported is null, never 0',
  );
  assert.equal(
    revenueFigure({ ...paying, mrr_cents: null, income: { currency: 'eur' } }).caption,
    'Payments connected · recurring revenue not reported yet',
  );
  const opened = revenueFigure({ stripe: { connected: true, can_pay: false, state: 'onboarding' }, mrr_cents: 500 });
  assert.equal(opened.mrr, null, 'an account that cannot take a payment reports no revenue');
  assert.equal(opened.caption, 'Stripe account opened, form not finished');
  assert.equal(opened.cta, 'Finish in Stripe');
  assert.equal(revenueFigure(null).caption, 'No payments connected yet');
  assert.equal(revenueFigure(null).currency, 'USD');

  assert.deepEqual(stepsProgress([{ done: true }, { done: null }, { done: false }]), { done: 1, total: 3, pct: 33, complete: false });
  assert.deepEqual(stepsProgress([{ done: true }, { done: true }]), { done: 2, total: 2, pct: 100, complete: true });
  assert.deepEqual(stepsProgress(undefined), { done: 0, total: 0, pct: 0, complete: false });

  const rail = {
    rail: 'stripe_connect',
    allowed: true,
    cap_cents: 100000,
    revenue_cents: 91250,
    held_cents: 500,
    limited: true,
    capped: false,
  };
  assert.equal(railMeter({ mode: 'keys', rail }), null, 'own keys carry no limit');
  assert.equal(railMeter({ mode: 'express', rail: null }), null);
  assert.deepEqual(railMeter({ mode: 'express', rail }), {
    allowed: true,
    unlimited: false,
    capped: false,
    used: 91250,
    cap: 100000,
    held: 500,
    left: 8250,
    pct: 91,
  });
  assert.equal(railMeter({ mode: 'connect', rail: { ...rail, exempt: true } }).unlimited, true);
  assert.equal(railMeter({ mode: 'express', rail: { ...rail, cap_cents: 0 } }).left, null);
  assert.equal(railMeter({ mode: 'express', rail: { ...rail, allowed: false } }).allowed, false);
});
