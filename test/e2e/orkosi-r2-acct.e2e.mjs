/**
 * orkosi-r2-acct.e2e.mjs — Billing › Credits as a dashboard, in the real app against the local stand-in: the figures
 * of the period and its two charts, where the month is heading, the credits by kind of work, product, teammate and
 * model, and the AI usage with the model calls and where every credit went.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-r2-acct.e2e.mjs      SHOTS=<dir> keeps pictures, SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

/** A picture of the whole page, what is under the fold too. */
async function look(run, name, at = null) {
  if (!process.env.SHOTS) return;
  if (at) await at.scrollIntoViewIfNeeded();
  else await run.shell.evaluate(() => document.querySelector('.ok-page')?.scrollTo(0, 0));
  await run.shot(name);
  const tall = await run.shell.evaluate(() => {
    const page = document.querySelector('.ok-page');
    if (!page || page.scrollHeight <= page.clientHeight + 40) return false;
    page.scrollTo(0, page.scrollHeight);
    return true;
  });
  if (tall) await run.shot(`${name}-below`);
}

/** The route is asked within a moment of a press (a read again keeps what is shown: there is no loading state to wait on). */
async function askedSoon(run, route) {
  const seen = [];
  for (let n = 0; n < 50; n += 1) {
    seen.push(...run.asked());
    if (seen.some((r) => route.test(r))) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.fail(`${route} was asked: ${seen.join(', ')}`);
}

test('credits: the period, where the month is heading, the breakdowns and the AI usage', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-acct' });
  const { shell } = run;
  const says = (words) => shell.getByText(words).first().waitFor({ timeout: 15000 });
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  try {
    const page = await run.open('g-billing', 'credits');

    // the period: its four figures, the two charts, the days switch asks the server again
    const usage = page.getByTestId('credits-usage');
    await usage.getByText('Credits spent').waitFor();
    await usage.getByText('1,840', { exact: true }).first().waitFor();
    await usage.getByRole('img', { name: 'Credits used per day' }).waitFor();
    await usage.getByRole('img', { name: 'Charges per day' }).waitFor();
    assert.ok((await usage.getByText(/days? with usage/).count()) >= 1, 'the active days are said');
    assert.equal(await usage.getByText('Per active day').count(), 1);

    // where the month is heading: the balance, the pace and the days it lasts, from the meter
    const heading = page.getByTestId('credits-heading');
    await heading.getByText('Balance lasts', { exact: true }).waitFor();
    await heading.getByText(/^\d[\d,]* days$/).waitFor();
    await heading.getByText('AI tokens').waitFor();
    assert.ok(/GET \/billing\/meter\/debits/.test(run.asked().join(' ')), 'the meter was read');

    // the breakdowns: shares by kind, "returned" for a refund, the teammate view, the share column
    await usage.getByText('Agent tasks').waitFor();
    await says('60 returned');
    await usage.getByText('bruno@harbor.test').waitFor();
    await usage.getByText('Not tied to one product').waitFor();
    await usage.getByText('81.5%').first().waitFor();
    await look(run, 'credits-usage');

    // seven days: the server is asked with the new window and the page settles again
    await shell.getByRole('tab', { name: '7 days', exact: true }).first().click();
    await askedSoon(run, /GET \/credits\/usage-breakdown/);
    await settled();
    await usage.getByText('Credits spent').waitFor();

    // the AI usage: the four tiles, usage by model with its shares, the refunds line, the latest calls
    await shell.getByRole('tab', { name: 'AI usage', exact: true }).click();
    await settled();
    const ai = page.getByTestId('credits-ai');
    await ai.getByText('Average charge a call').waitFor();
    await ai.getByText('8.22').waitFor();
    await ai.getByText('after refunds', { exact: true }).waitFor();
    await ai.getByText('DeepSeek V4 Pro').first().waitFor();
    await ai.getByText('68.2%').first().waitFor();
    await ai.getByText(/60 credits given back in 2 refunds/).waitFor();
    await ai.getByRole('img', { name: 'AI credits used per day' }).waitFor();
    await ai.getByText('Model call: DeepSeek V4 Pro').waitFor();
    // where every credit went: two views that add up, the refunds line with "returned", the share of what was charged
    await ai.getByText(/^By model and service, last 30 days$/).waitFor();
    await ai.getByText('Image API').first().waitFor();
    assert.ok((await ai.getByText('2 refunds').count()) >= 2, 'the refunds line is in both views');
    await ai.getByText('63.2%').first().waitFor();
    await look(run, 'credits-ai', ai);
    run.clean();
  } finally {
    await run.done();
  }
});

test('plan: the overview tiles and what the plan allows', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-acct-plan' });
  try {
    const page = await run.open('g-billing', 'plan');
    const over = page.getByTestId('plan-overview');
    // the balance in credits, its worth and what was received; the window the "used" tile counts from
    await over.getByText('Credit balance').waitFor();
    await over.getByText('48,200', { exact: true }).waitFor();
    await over.getByText('Worth $482.00 · 52,000 credits received to date').waitFor();
    await over.getByText(/^Used since /).waitFor();
    await over.getByText("Credits used since your plan's current period began").waitFor();
    await over.getByText('1,840', { exact: true }).waitFor();
    // the plan from every product's own line, never one name for two products
    await over.getByText('2 products on a plan').waitFor();
    await over.getByText(/^1 on Starter, 1 on Free · \$25\.00 a month in total · renews /).waitFor();
    await over.getByText('Visa ···· 4242').waitFor();
    await over.getByText('Expires 12/2028').waitFor();
    // what the plan allows: the products on a paid plan and the one that is not; the open tasks against no limit
    const products = over.getByTestId('plan-products');
    await products.getByText('1 product is on a paid plan and adds monthly credits.').waitFor();
    await products.getByText('Not on a paid plan, so it adds no monthly credits: Quay Books.').waitFor();
    const tasks = over.getByTestId('plan-open-tasks');
    await tasks.getByText('3', { exact: true }).waitFor();
    await tasks.getByText(/^This workspace has no limit on how many agent tasks are open at once/).waitFor();
    assert.equal(await tasks.getByRole('meter').count(), 0, 'no meter without a limit');
    await look(run, 'plan-overview');
    run.clean();
  } finally {
    await run.done();
  }
});

test(
  'plan › meter: the alerts of the month dismissed one by one, the hosting spending limit saved and put back',
  { timeout: 240000 },
  async () => {
    const run = await signedIn({ name: 'r2-acct-meter' });
    const { shell } = run;
    const says = (words) => shell.getByText(words).first().waitFor({ timeout: 15000 });
    try {
      const page = await run.open('g-billing', 'plan');
      await page.getByRole('tab', { name: 'Meter' }).click();
      // the alerts: only those the meter has really reached and nobody dismissed; a dismissed one is gone after the press
      const alerts = page.getByTestId('meter-alerts');
      await alerts.getByText('Build minutes: all of what your plan includes this month is used.').waitFor();
      await alerts.getByText('Requests to your site: 80% of what your plan includes this month is used.').waitFor();
      assert.equal(await alerts.getByRole('listitem').count(), 2, 'the acknowledged 50% alert is not said');
      await look(run, 'plan-meter', alerts);
      run.asked();
      await alerts.getByRole('listitem').first().getByRole('button', { name: 'Dismiss' }).click();
      await askedSoon(run, /POST \/billing\/alerts\/acknowledge/);
      await alerts.getByText('Build minutes: all of what your plan includes this month is used.').waitFor({ state: 'detached' });
      assert.equal(await alerts.getByRole('listitem').count(), 1);
      // the spending limit: the plan default, then a limit of the company's own, then the default again, then a wrong word
      await page.getByText('The plan default: $50.00 a month').waitFor();
      const words = page.getByTestId('spend-cap-words');
      await words.getByText('Charged this month: $12.50. Left under the limit: $37.50.').waitFor();
      const field = page.getByLabel('Monthly limit (USD)');
      assert.equal(await field.inputValue(), '50.00');
      await field.fill('20');
      await page.getByRole('button', { name: 'Save limit' }).click();
      await says('Limit saved.');
      await page.getByText('Your limit: $20.00 a month').waitFor();
      await words.getByText('Charged this month: $12.50. Left under the limit: $7.50.').waitFor();
      await look(run, 'plan-spend-cap', page.getByTestId('spend-cap'));
      await page.getByRole('button', { name: 'Use plan default' }).click();
      await says('The plan default applies again.');
      await page.getByText('The plan default: $50.00 a month').waitFor();
      run.asked();
      await field.fill('ten');
      await page.getByRole('button', { name: 'Save limit' }).click();
      await page.getByText('Enter a dollar amount, or leave it empty for the plan default.').waitFor();
      assert.ok(!run.asked().some((r) => /PUT/.test(r)), 'a wrong word is not sent');
      run.clean();
    } finally {
      await run.done();
    }
  },
);
