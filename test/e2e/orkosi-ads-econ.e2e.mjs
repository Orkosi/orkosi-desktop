/**
 * orkosi-ads-econ.e2e.mjs — the Economics tab of Paid Ads done by hand in the real app: the five figures with
 * their plain words, the one that is not measured saying what would measure it, the change against the period
 * before, the month from payments with CAC, the two charts, the table per campaign sorted by a heading with the
 * best and the worst named, the table per network with its mark, and the period switched.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-ads-econ.e2e.mjs
 *   SHOTS=<dir> keeps the pictures; SCHEME=dark takes them in the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const timeout = { timeout: 240000 };

test('Paid Ads › Economics: the figures, their words, the month, the charts and the tables', timeout, async () => {
  const run = await signedIn({ name: 'ads-econ' });
  try {
    const { shell } = run;
    shell.setDefaultTimeout(8000);
    const place = shell.locator('.ok-place');
    const settled = () =>
      shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, {
        timeout: 15000,
      });
    const look = async (name) => {
      await settled();
      const text = await place.innerText();
      assert.ok(
        !/undefined|\[object|NaN|Infinity|Invalid Date|\d{4}-\d\d-\d\dT/.test(text),
        `${name}: ${text.match(/.{0,60}(undefined|\[object|NaN|Infinity|Invalid Date|\d{4}-\d\d-\d\dT).{0,40}/s)?.[0]}`,
      );
      assert.equal(await place.locator('.ok-failed').count(), 0, `${name}: something was refused`);
      const wide = await place.evaluate((el) => el.scrollWidth - el.clientWidth);
      assert.ok(wide <= 1, `${name}: wider than the window by ${wide}`);
      await run.shot(name);
    };
    const scrollTo = async (words) => {
      await place.getByText(words, { exact: true }).first().scrollIntoViewIfNeeded();
      await shell.waitForTimeout(80);
    };

    await run.open('g-ads', 'ads');
    run.asked();
    await place.getByRole('tab', { name: 'Economics', exact: true }).click();
    await settled();

    // the period and the one before are both read, with the campaigns (for their networks) and the month
    const asked = run.asked();
    assert.equal(asked.filter((r) => r === 'GET /marketing/ads/metrics/overview').length, 2, `the period and the one before: ${asked}`);
    assert.ok(asked.includes('GET /marketing/ads/campaigns') && asked.includes('GET /marketing/ads/business'), String(asked));

    // the five figures, each with its plain words; a figure nobody measured says what would
    const tiles = place.locator('[data-tile]');
    for (const [id, short, plain] of [
      ['cpm_cents', 'CPM', 'cost per 1,000 times shown'],
      ['cpc_cents', 'CPC', 'cost per click'],
      ['ctr_pct', 'CTR', 'click rate'],
      ['cpr_cents', 'Cost per result', 'what one result cost'],
      ['roas', 'ROAS', 'return on ad spend'],
    ]) {
      const tile = place.locator(`[data-tile="${id}"]`);
      await tile.waitFor();
      const words = await tile.innerText();
      assert.ok(words.includes(short) && words.includes(plain), `${id}: ${words}`);
    }
    const roas = await place.locator('[data-tile="roas"]').innerText();
    assert.ok(roas.includes('Not measured yet') && roas.includes('No pixel reports a purchase value yet.'), roas);
    assert.ok(!/\b0\.00|∞/.test(roas), 'never a zero or an infinity for what was not measured');
    const cpm = await place.locator('[data-tile="cpm_cents"]').innerText();
    assert.match(cpm, /€\d/, `CPM is money with its currency: ${cpm}`);
    assert.match(cpm, /against the 30 days before/, `the change against the period before: ${cpm}`);
    assert.match(cpm, /, better$/m, 'a CPM that fell is said to be the good way');
    assert.ok((await tiles.count()) >= 7, 'the period and the month together show at least seven figures');

    // the month from payments: the server's own cost of a new customer, said as CAC with its plain words
    const cac = place.locator('[data-tile="cac"]');
    await cac.waitFor();
    const cacWords = await cac.innerText();
    assert.ok(cacWords.includes('CAC') && cacWords.includes('ad spend for each new customer') && /€6\.72/.test(cacWords), cacWords);
    assert.match(cacWords, /against 1 to \d+ [A-Z][a-z]+/, `the month names the days it is compared with: ${cacWords}`);
    assert.ok((await place.getByText(/Lifetime value is not shown/).count()) === 1, 'LTV is said to be not measured, never made up');
    await look('econ-30');

    // the charts: spend by day and the cost of a view and a click by day
    await scrollTo('Spent and results by day');
    await place.getByRole('img', { name: 'Spent by day' }).waitFor();
    await place.getByRole('img', { name: 'Results by day' }).waitFor();
    await place.getByRole('img', { name: 'CPM by day' }).waitFor();
    await place.getByRole('img', { name: 'CPC by day' }).waitFor();
    await look('econ-charts');

    // the table per campaign: the live campaign with its network mark, the draft counted and left out, sorted by a heading
    await scrollTo('By campaign');
    const table = place.getByRole('table', { name: 'Figures by campaign' });
    await table.waitFor();
    await table.getByText('Spring brunch').waitFor();
    assert.equal(await table.getByText('Christmas tables').count(), 0, 'a draft with nothing counted is not a row');
    await place.getByText(/1 campaign with nothing counted in these days is left out/).waitFor();
    assert.ok((await table.locator('svg').count()) >= 1, 'the network of the campaign has its mark');
    const spent = table.locator('th[aria-sort]').first();
    assert.equal(await spent.getAttribute('aria-sort'), 'descending', 'sorted by what was spent, biggest first');
    await table.getByRole('button', { name: 'CPC' }).click();
    assert.equal(await table.locator('th[aria-sort="descending"]').count(), 1);
    assert.equal(await table.locator('th[aria-sort="descending"]').innerText(), 'CPC');
    await table.getByRole('button', { name: 'CPC' }).click();
    assert.equal(await table.locator('th[aria-sort="ascending"]').innerText(), 'CPC', 'pressed again, the other way');
    // (one row measured: nobody is called best or worst)
    assert.equal(await table.getByText('Best', { exact: true }).count(), 0);

    // the table per network: Google Ads with its mark and the count of its campaigns
    const nets = place.getByRole('table', { name: 'Figures by network' });
    await nets.waitFor();
    await nets.getByText('Google Ads').waitFor();
    await nets.getByText('1 campaign').waitFor();
    await scrollTo('Google Ads');
    await look('econ-tables');

    // the period switched: both windows are read again, the change names the new period
    run.asked();
    await place.getByRole('tab', { name: '7 days', exact: true }).click();
    await settled();
    assert.equal(run.asked().filter((r) => r === 'GET /marketing/ads/metrics/overview').length, 2, 'both windows are read again');
    await place
      .locator('[data-tile="cpm_cents"]')
      .getByText(/against the 7 days before/)
      .waitFor();
    await place.locator('[data-tile="cpm_cents"]').scrollIntoViewIfNeeded();
    await look('econ-7');
    run.clean();
  } finally {
    await run.done();
  }
});
