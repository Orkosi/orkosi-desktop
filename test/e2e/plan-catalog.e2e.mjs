import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('the three monthly offers and annual quotes follow the catalog, with Agency sold by call', async () => {
  const run = await signedIn({ name: 'plan-catalog' });
  try {
    await run.open('g-billing', 'plan');
    const page = run.shell.locator('.ok-place');
    await page.getByText('Book a call', { exact: true }).waitFor({ timeout: 8000 });
    assert.match(await page.innerText(), /Starter and Pro are priced per product/);
    const offers = page.locator('.bl-plans');
    assert.deepEqual(await offers.locator('h3').allTextContents(), ['Starter', 'Pro', 'Agency']);
    assert.deepEqual(await offers.locator('.bl-price').allTextContents(), [
      '$25 per product a month',
      '$100 per product a month',
      '$500 a month',
    ]);
    assert.equal(await offers.locator('[aria-label="Agency"] button').getAttribute('title'), run.standIn.origin + '/agency');
    await run.shot('current-pricing');
    if (process.env.SHOTS) await offers.screenshot({ path: process.env.SHOTS + '/offers.png' });
    const period = page.getByRole('tablist', { name: 'Billing period' });
    const monthly = period.getByRole('tab', { name: 'Monthly' });
    const yearly = period.getByRole('tab', { name: 'Yearly' });
    await monthly.focus();
    await run.shell.keyboard.press('ArrowLeft');
    assert.equal(await yearly.evaluate((tab) => tab === document.activeElement), true);
    assert.equal(await monthly.getAttribute('aria-selected'), 'true');
    await run.shell.keyboard.press('Enter');
    assert.equal(await yearly.getAttribute('aria-selected'), 'true');
    await run.shell.keyboard.press('Home');
    await run.shell.keyboard.press('Enter');
    assert.equal(await monthly.getAttribute('aria-selected'), 'true');
    await page.getByText('Yearly', { exact: true }).first().click();
    assert.deepEqual(
      (await offers.locator('.bl-price').allTextContents()).map((s) => s.replace(/[,]/g, '')),
      ['$240.00 per product a year', '$960.00 per product a year', '$4800.00 a year'],
    );
    run.clean();
  } finally {
    await run.done();
  }
});
for (const [seller, name, ending] of [
  ['app_store', 'App Store', 0],
  ['google_play', 'Google Play', 1],
]) {
  test('the subscription sold by ' + name + ' stays managed there', async () => {
    const run = await signedIn({
      name: seller,
      before({ api: { state } }) {
        Object.assign(state.bsSub, {
          seller,
          stripe_subscription_id: null,
          plan_active: true,
          status: 'active',
          cancel_at_period_end: ending,
        });
      },
    });
    try {
      await run.open('g-billing', 'plan');
      const page = run.shell.locator('.ok-place');
      await page.getByText('Manage your plan in ' + name, { exact: true }).waitFor({ timeout: 8000 });
      const sub = page.locator('section[aria-label="Subscription"]');
      await sub.getByText(ending ? 'Ends soon' : 'Active', { exact: true }).waitFor({ timeout: 5000 });
      assert.doesNotMatch(
        await page.innerText(),
        /No paid subscription|Choose Pro|Change card|Cancel subscription|Keep my plan|Billing portal|Available plans/,
      );
      if (process.env.SHOTS) await sub.screenshot({ path: process.env.SHOTS + '/' + seller + '-fixed.png' });
      await run.shot(seller + '-plan');
      await page.getByText('Products', { exact: true }).first().click();
      await page.getByText('Products on this account', { exact: true }).waitFor({ timeout: 5000 });
      assert.equal(await page.locator('[aria-label^="Plan of "], [aria-label^="Cancel the subscription"]').count(), 0);
      run.clean();
    } finally {
      await run.done();
    }
  });
}
