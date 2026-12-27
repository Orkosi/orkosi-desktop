/**
 * orkosi-store.e2e.mjs — Communications › Store as a screen of the app: the catalogue with its counts, a product
 * added with a picture, one hidden; an order opened, marked fulfilled with its tracking, part of another refunded by
 * the button that names the amount; the checkout settings and the store switched off; and the screen while the
 * service keeps stores closed.
 *
 *   node --test test/e2e/orkosi-store.e2e.mjs      (SCHEME=dark, CONTRAST=<file>, SHOTS=<dir> as the others)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const dialog = () => shell.getByRole('dialog').last();
  const box = (label, within = dialog()) =>
    within.locator(`.ok-field:has(> .ok-field-label:text-is("${label}")) :is(input, select, textarea)`).first();
  const press = (name, within = place) => within.getByRole('button', { name, exact: true }).first().click();
  const says = (words, within = place) => within.getByText(words).first().waitFor();
  const asked = (route) => {
    const all = run.asked();
    assert.ok(
      all.some((r) => route.test(r)),
      `${route} was asked: ${JSON.stringify(all.slice(-12))}`,
    );
  };
  const look = async (name) => {
    await shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, {
      timeout: 15000,
    });
    const text = await place.innerText();
    assert.ok(
      !/undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT/.test(text),
      `${name}: ${text.match(/.{0,60}(undefined|\[object|NaN|Invalid Date).{0,40}/s)?.[0]}`,
    );
    assert.equal(await place.locator('.ok-failed').count(), 0, `${name}: something was refused`);
    const wide = await place.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(wide <= 1, `${name}: wider than the window by ${wide}`);
    await run.shot(name);
  };
  return { shell, place, dialog, box, press, says, asked, look };
}

test('Store as a screen of the app', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'store' });
  const { place, dialog, box, press, says, asked, look } = hands(run);
  try {
    await run.open('g-comms', 'store');
    run.asked();
    await says('2 for sale, 1 hidden, 1 sold out.');
    await look('store-products');

    // ── the catalogue: price, stock and state of each product ───────────────────────────────────────────────────
    const mug = place.getByRole('row', { name: /Mug/ }).first();
    await mug.getByText('€12.50').waitFor();
    await mug.getByText('3 left').waitFor();
    await mug.getByText('1 picture').waitFor();
    await place
      .getByRole('row', { name: /Tote bag/ })
      .getByText('Sold out')
      .first()
      .waitFor();
    await place
      .getByRole('row', { name: /Harbor blend/ })
      .getByText('Unlimited')
      .waitFor();

    // ── a product added, with a picture chosen before it is saved ───────────────────────────────────────────────
    await press('New product');
    await dialog().waitFor();
    await box('Name').fill('Blue ceramic mug');
    await box('Price (EUR)').fill('14.50');
    await dialog().getByRole('switch', { name: 'Limited' }).click({ force: true });
    await box('Stock').fill('10');
    await dialog().getByRole('switch', { name: 'For sale' }).click({ force: true });
    await dialog().locator('input[type="file"]').setInputFiles({ name: 'mug-2.png', mimeType: 'image/png', buffer: PIXEL });
    await says('1 picture is sent when you save.', dialog());
    await run.shot('store-product-new');
    await dialog().getByRole('button', { name: 'Add product' }).click();
    const added = place.getByRole('row', { name: /Blue ceramic mug/ });
    await added.waitFor();
    await added.getByText('€14.50').waitFor();
    await added.getByText('10 left').waitFor();
    await added.getByText('1 picture').waitFor();
    await added.getByText('For sale').waitFor();
    // (one read of what was asked: the product, then its picture in its own call)
    const sent = run.asked();
    assert.ok(
      sent.some((r) => /^POST \/customer-apps\/[^/]+\/store\/products$/.test(r)),
      `the product was sent: ${JSON.stringify(sent)}`,
    );
    assert.ok(
      sent.some((r) => /^POST \/customer-apps\/[^/]+\/store\/products\/[^/]+\/images$/.test(r)),
      `its picture was sent: ${JSON.stringify(sent)}`,
    );
    await says('3 for sale, 1 hidden, 1 sold out.');

    // ── one hidden from buyers ──────────────────────────────────────────────────────────────────────────────────
    await press('Hide Blue ceramic mug');
    await added.getByText('Hidden').waitFor();
    asked(/^PATCH \/customer-apps\/[^/]+\/store\/products\/[^/]+$/);
    await place.getByRole('button', { name: 'Put Blue ceramic mug for sale' }).waitFor();

    // ── the orders: one opened on its lines, marked fulfilled with its tracking ─────────────────────────────────
    await place.getByRole('tab', { name: 'Orders' }).click();
    await look('store-orders');
    const first = place.getByRole('row', { name: /Order #12/ });
    await first.getByText('To send').waitFor();
    await first.getByText(/3 items · €47\.72/).waitFor();
    await first.click();
    await dialog().getByText('Total paid').waitFor();
    await dialog().getByText('2 × Mug').waitFor();
    await dialog().getByText('Confirmation e-mail sent to ana@silva.test.').waitFor();
    await run.shot('store-order');
    await press('Mark as fulfilled', dialog());
    await box('Carrier').fill('CTT');
    await box('Tracking number').fill('RR123');
    await dialog().getByRole('button', { name: 'Mark as fulfilled' }).click();
    await dialog().getByText('Fulfilled', { exact: true }).first().waitFor();
    await dialog().getByText('CTT · RR123').waitFor();
    asked(/^POST \/customer-apps\/[^/]+\/store\/orders\/[^/]+\/fulfil$/);

    // ── part of it refunded: the button names the amount ───────────────────────────────────────────────────────
    await press('Refund', dialog());
    const refund = dialog();
    await refund.getByText('€47.72 is left to refund.').waitFor();
    assert.equal(await refund.locator('.ok-field input').inputValue(), '47.72', 'everything left is offered');
    await refund.locator('.ok-field input').fill('9');
    await refund.getByRole('button', { name: 'Refund €9.00' }).waitFor();
    await run.shot('store-refund');
    await refund.getByRole('button', { name: 'Refund €9.00' }).click();
    asked(/^POST \/customer-apps\/[^/]+\/store\/orders\/[^/]+\/refund$/);
    await dialog().getByText('Refunded €9.00').first().waitFor();
    await dialog().getByRole('button', { name: 'Close' }).click();
    await first.getByText(/€9\.00 refunded/).waitFor();
    await first.getByText('Fulfilled').waitFor();

    // ── the checkout: what is added, and the store switched off ────────────────────────────────────────────────
    await place.getByRole('tab', { name: 'Checkout' }).click();
    await says('Shipping €4.90 · 23% tax added at checkout');
    await look('store-checkout');
    await place.getByRole('switch', { name: /The store is on/ }).click({ force: true });
    await says('The store is off');
    asked(/^PUT \/customer-apps\/[^/]+\/store\/shop$/);
    run.clean();
  } catch (err) {
    await run.shot('zz-store-failed');
    throw err;
  } finally {
    await run.done();
  }
});

test('Store while the service keeps stores closed: the card, nothing to press', { timeout: 120000 }, async () => {
  const run = await signedIn({
    name: 'store-off',
    before: (s) => {
      s.api.state.stOn = false;
    },
  });
  const { place, says, look } = hands(run);
  try {
    const screen = await run.open('g-comms', 'store');
    await says('The online store is not available yet.');
    await says(
      'When it opens, this page keeps the products you sell, your site shows them to buyers, and they pay on your own Stripe account.',
    );
    assert.equal(await screen.getByRole('button').count(), 0, 'nothing to press');
    assert.equal(await place.getByRole('tab').count(), 0, 'no tabs');
    await look('store-off');
    run.clean();
  } catch (err) {
    await run.shot('zz-store-off-failed');
    throw err;
  } finally {
    await run.done();
  }
});
