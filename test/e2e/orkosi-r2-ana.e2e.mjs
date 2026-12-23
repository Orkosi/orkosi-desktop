/**
 * orkosi-r2-ana.e2e.mjs — the four number pages of Analytics at the website's level, against the local stand-in:
 * Visitors with every tile's change against the period before, bounce rate and visit duration, devices and
 * browsers; Users with where the sign-ups came from; Revenue without an account (no money moves, no ARPU) and with
 * one (this month against last, revenue per customer, the latest payments, the subscriptions in their groups, the
 * line about churn); Performance with its deploys by environment.
 *
 *   node --test test/e2e/orkosi-r2-ana.e2e.mjs      SHOTS=<dir> keeps the pictures; SCHEME=dark takes them dark
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const A = '/customer-apps/0a1b2c3d-0000-4000-8000-000000000101';

test('number pages: changes, devices, sign-up sources, money moves', { timeout: 150000 }, async () => {
  const run = await signedIn({ name: 'r2-ana' });
  const { shell } = run;
  shell.setDefaultTimeout(12000);
  const { state } = run.standIn.api;
  const says = (page, words) => page.getByText(words).first().waitFor();
  /** Waits until each route was asked (a screen may ask a moment after the press). */
  const was = async (...routes) => {
    const seen = [];
    for (let i = 0; i < 50; i += 1) {
      seen.push(...run.asked());
      if (routes.every((r) => seen.some((a) => a.startsWith(r)))) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.fail(`not asked: ${routes.filter((r) => !seen.some((a) => a.startsWith(r))).join(', ')}; asked: ${seen.join(', ')}`);
  };
  try {
    // Visitors: six tiles, each with its change; the overview and two breakdowns are asked beside the traffic
    let page = await run.open('g-analytics', 'analytics-visitors');
    await was(`GET ${A}/insights/traffic`, `GET ${A}/insights/stats/overview`, `GET ${A}/insights/stats/breakdown`);
    await says(page, 'against the 30 days before');
    await says(page, 'Bounce rate');
    await says(page, '41.5%');
    await says(page, '2m 48s'); // the visit duration, 168 s
    await page.getByLabel('Devices').locator('li').first().waitFor();
    await says(page, 'Mobile');
    await page.getByLabel('Browsers').locator('li').first().waitFor();
    await says(page, 'Safari');
    await run.shot('r2-ana-visitors');
    await page.getByLabel('Period').selectOption({ label: 'Last 7 days' });
    await says(page, 'against the 7 days before');
    await says(page, 'Per day, last 7 days');

    // Users: where the sign-ups came from, beside the windows
    page = await run.open('g-analytics', 'analytics-users');
    await says(page, 'Where sign-ups came from');
    await says(page, '19 sign-ups');
    await says(page, 'Portugal');
    await run.shot('r2-ana-users');

    // Revenue without an account: the tile says nobody pays yet, no payments and no subscriptions are asked for
    page = await run.open('g-analytics', 'analytics-revenue');
    run.asked();
    await says(page, 'Revenue per customer');
    await says(page, 'No account');
    assert.equal(await page.getByText('Latest payments').count(), 0);
    assert.ok(!run.asked().some((r) => r.includes('seller-payments')));

    // Performance: the deploys by where they went, done and stopped under the success rate
    page = await run.open('g-analytics', 'analytics-performance');
    await says(page, 'Deploys by environment');
    await says(page, 'Live site');
    await says(page, '24 tasks done, 2 stopped or waiting for you');
    await run.shot('r2-ana-performance');

    // Revenue with an account: this month against last, each customer's share, the money as it moves
    state.anEarning = true;
    state.integSubs.push({
      id: 'sub_2',
      customer: { id: 'cus_2', name: 'Tom Hale', email: 'tom@quay.test' },
      plan: 'Coffee club',
      amount: 1900,
      currency: 'eur',
      interval: 'month',
      current_period_end: new Date(Date.now() + 9 * 86400000).toISOString(),
      cancel_at_period_end: true,
      status: 'active',
      started_at: new Date(Date.now() - 4 * 86400000).toISOString(),
    });
    page = await run.open('g-analytics', 'analytics-revenue');
    await was(`GET ${A}/seller-payments/payments`, `GET ${A}/seller-payments/subscriptions`);
    await says(page, 'against last month'); // 91,250 against 78,250: up 16.6%
    await says(page, '16.6%');
    await says(page, '€12.00'); // 28,800 of MRR over 24 paying customers
    await says(page, 'Latest payments');
    await says(page, 'Coffee box');
    await says(page, 'Marta Reis');
    await says(page, /^Ends /);
    await says(page, 'Lost when the paid period ends');
    await says(page, 'Churn and lifetime value (LTV) are not shown');
    await run.shot('r2-ana-revenue');
    await page.getByText('Churn and lifetime value (LTV) are not shown').scrollIntoViewIfNeeded();
    await run.shot('r2-ana-revenue-moves');
    run.clean();
  } finally {
    await run.done();
  }
});
