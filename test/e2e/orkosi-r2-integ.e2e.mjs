/**
 * orkosi-r2-integ.e2e.mjs — the second round of Integrations and Widgets against the local stand-in: the dashboard
 * over the customers' payments (its figures, its bars, the rail meter), Built-in as a catalogue with its marks and
 * figures, the API catalogue beside the keys, the figures and version chips of the widgets, the figures of the tag,
 * and the marks of the channels.
 *
 *   node --test test/e2e/orkosi-r2-integ.e2e.mjs      SHOTS=<dir> keeps the pictures; SCHEME=dark takes them in the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const G = 'g-integrations';

/** The hands of a test: a button by its words, the window in front, and a look at the page that checks its words. */
function hands(run) {
  const { shell, app } = run;
  shell.setDefaultTimeout(10000);
  const place = shell.locator('.ok-place');
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const press = (words) => place.getByRole('button', { name: words, exact: true }).first().click();
  const says = (words) => shell.getByText(words).first().waitFor({ timeout: 10000 });
  const look = async (name) => {
    await settled();
    const text = await place.innerText();
    assert.ok(
      !/undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT/.test(text),
      `${name}: ${text.match(/.{0,60}(undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT).{0,40}/s)?.[0]}`,
    );
    assert.equal(await place.locator('.ok-failed').count(), 0, `${name}: something was refused`);
    const wide = await place.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(wide <= 1, `${name}: wider than the window by ${wide}`);
    await run.shot(name);
    const more = await place.evaluate((el) => {
      const box = [el, ...el.querySelectorAll('*')].find(
        (e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY),
      );
      const held = box || el.closest('main') || el.parentElement;
      const left = held.scrollHeight > held.clientHeight + 200;
      held.scrollTop = held.scrollHeight;
      return left;
    });
    if (more) await run.shot(`${name}-end`);
    await place.evaluate((el) => {
      const box = [el, ...el.querySelectorAll('*')].find((e) => e.scrollTop > 0) || el.closest('main') || el.parentElement;
      if (box) box.scrollTop = 0;
    });
  };
  const tile = async (label) => {
    const one = place.locator('.ok-stat', { has: shell.locator('.ok-stat-label', { hasText: label }) }).first();
    await one.waitFor();
    return one.innerText();
  };
  const quietBrowser = () =>
    app.evaluate(({ shell: system }) => {
      globalThis.opened = [];
      system.openExternal = async (url) => void globalThis.opened.push(url);
    });
  return { shell, place, press, says, look, tile, settled, quietBrowser };
}

test('payments: the dashboard over the customers’ money, its bars and the rail meter', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-pay' });
  const { place, press, says, look, tile, quietBrowser, shell } = hands(run);
  try {
    await quietBrowser();
    await run.open(G, 'payments');
    // not connected yet: no dashboard, the Stripe mark on the panel
    await place.locator('[data-mark="stripe"]').waitFor();
    assert.equal(await place.locator('[data-mark="stripe"]').count(), 1);
    assert.equal(await place.locator('.r2i-dash').count(), 0, 'no account, no dashboard');
    await press('Connect Stripe in the browser');
    await press('I am done, look again');
    await says('Your clients can pay: checkout, subscriptions and invoices work.');
    await place.locator('.r2i-dash[data-state="data"]').waitFor();
    run.asked();

    // the figures, each from its list
    assert.match(await tile('Money problems'), /1\s+1 needs you now/);
    assert.match(await tile('Came in'), /€328\.00\s+9 payments/);
    assert.match(await tile('Went back'), /€84\.00\s+2 payments refunded/);
    assert.match(await tile('Subscriptions'), /1\s+all running/);
    assert.match(await tile('Payment links on'), /1 of 1\s+paid 12 times/);
    assert.match(await tile('Promo codes on'), /1 of 1\s+used 7 times/);
    // the bars: 90 days, one per week, the most recent weeks filled
    const bars = await place.locator('.ok-chart .ok-chart-bar').count();
    assert.ok(bars >= 12 && bars <= 15, `one bar per week of 90 days: ${bars}`);
    // the rail meter: sold against the cap
    await place.locator('[data-testid="rail-meter"]').waitFor();
    assert.match(await place.locator('[data-testid="rail-meter"]').innerText(), /\$250\.00.*sold through.*\$750\.00 left of \$1,000\.00/s);
    assert.equal(await place.locator('[data-testid="rail-meter"] [role="meter"]').getAttribute('aria-valuenow'), '25');
    await look('r2-payments-dash');

    // a shorter period: one bar per day, the sum follows the list the server answers for it
    await place.locator('.r2i-dash [role="radiogroup"][aria-label="Period"]').getByRole('radio', { name: '30 days' }).click();
    await place.locator('.r2i-dash[data-state="data"]').waitFor();
    await shell.waitForTimeout(200);
    assert.equal(await place.locator('.ok-chart .ok-chart-bar').count(), 30, 'one bar per day of 30 days');

    // a refund in the list below moves the figures above
    await shell.getByRole('tab', { name: 'Payments', exact: true }).click();
    await place.getByRole('button', { name: 'Refund', exact: true }).first().click();
    await shell.locator('[role="dialog"]').last().locator('[name="refund"]').fill('12');
    await shell
      .locator('[role="dialog"]')
      .last()
      .getByRole('button', { name: /^Refund .*12/ })
      .click();
    await says('Marta Reis gets the money back in 5 to 10 days.');
    await shell.waitForFunction(() => /3 payments refunded/.test(document.querySelector('.ok-place .r2i-dash')?.innerText || ''));
    assert.match(await tile('Went back'), /€96\.00\s+3 payments refunded/);
    await look('r2-payments-refunded');
    run.clean();
  } finally {
    await run.done();
  }
});

test('built-in as a catalogue: the figures, the marks, a row opens its page', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-builtin' });
  const { place, tile, look, shell } = hands(run);
  try {
    await run.open(G, 'integrations');
    assert.match(await tile('Services on'), /4 of 6\s+2 need setup/);
    assert.match(await tile('Built-in platforms'), /14\s+/);
    assert.match(await tile('Fee on a use'), /10%/);
    assert.equal(await place.locator('[data-status="services-on"]').innerText(), '4 of 6 on');
    // Stripe's real mark on the payments row; a platform with a mark has it, one without gets its letter
    assert.equal(await place.locator('[data-service="payments"] [data-mark="stripe"]').count(), 1);
    assert.equal(await place.locator('[data-platform="openai"] [data-mark="openai"]').count(), 1);
    assert.equal(await place.locator('[data-platform="elevenlabs"] [data-mark="letter"]').innerText(), 'E');
    assert.equal(await place.locator('.r2i-catalogue [role="button"]').count(), 6, 'every service opens its page');
    await look('r2-builtin');
    await place.locator('[data-service="payments"]').click();
    await shell.waitForSelector('[data-screen="payments"]');
    run.clean();
  } finally {
    await run.done();
  }
});

test(
  'the API catalogue beside the keys, the widgets and the tag with their figures, the channels with their marks',
  { timeout: 240000 },
  async () => {
    const run = await signedIn({ name: 'r2-rest' });
    const { place, tile, look, says, press } = hands(run);
    try {
      await run.open(G, 'api-keys');
      await says('13 areas you can call today and 3 coming soon.');
      assert.equal(await place.locator('[data-testid="api-live"] [data-area]').count(), 13);
      assert.equal(await place.locator('[data-testid="api-soon"] [data-status="soon"]').count(), 3);
      assert.match(await place.locator('[data-area="tasks"]').innerText(), /Uses credits.*Permissions: tasks:read, tasks:write/s);
      assert.match(await place.locator('[data-area="tools"]').innerText(), /No credits/);
      assert.equal(
        await place
          .locator('[data-area="creative-images"]')
          .innerText()
          .then((t) => /Permissions/.test(t)),
        false,
        'a soon area names no permission yet',
      );
      await look('r2-api');

      await run.open('g-widgets', 'widgets');
      assert.match(await tile('On'), /8 of 9/);
      assert.match(await tile('Live on your site'), /1\s+seen by a visitor/);
      assert.match(await tile('To set up'), /1\s+on, nothing on the site yet/);
      assert.match(await tile('Not installed'), /0\s+every widget is in/);
      assert.equal(await place.locator('[data-widget="blog"] [data-status="version"]').innerText(), 'built in');
      assert.equal(await place.locator('[data-widget="messenger"] [data-status="version"]').innerText(), 'v2.0.0');
      run.asked();
      await press('Refresh');
      await place.locator('[data-widget="messenger"]').waitFor();
      assert.ok(
        run.asked().some((r) => /GET .*\/widgets$/.test(r)),
        'Refresh reads the list again',
      );
      await look('r2-widgets');

      // the cookie banner's own page opens from its card, in the same screen; the bar has no row for it
      assert.equal(await run.shell.locator('.rail .nav-sub[data-nav-id="widget-cookie-consent"]').count(), 0, 'no row of its own');
      await place.getByRole('button', { name: 'Open Cookie banner' }).click();
      await place.getByRole('heading', { name: 'Cookie banner' }).waitFor();
      assert.equal(await place.locator('[data-status="version"]').first().innerText(), 'v1.0.0');
      await look('r2-widget-cookie');
      // the way back is the cards again
      await place.getByRole('button', { name: 'All widgets' }).click();
      await place.locator('[data-widget="messenger"]').waitFor();

      await run.open(G, 'install');
      assert.match(await tile('Tag seen on'), /1 of 1\s+every website/);
      assert.match(await tile('Room for websites'), /9\s+of 10 in all/);
      assert.match(await tile('Parts on'), /2 of 4/);
      await look('r2-install');

      await run.open(G, 'settings:channels');
      assert.equal(await place.locator('[data-mark="telegram"]').count(), 2, 'Telegram and the own bot');
      assert.equal(await place.locator('[data-mark="whatsapp"]').count(), 1);
      await says('The workspace’s');
      await look('r2-channels');
      run.clean();
    } finally {
      await run.done();
    }
  },
);
