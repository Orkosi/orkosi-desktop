'use strict';

/**
 * store-model.test.js — what the Store screen decides without React: stock and picture words, a product's badge, the
 * counts line, the checkout line and body, an order's badge, title and facts, the buyer's address, the confirmation
 * e-mail, what is left to refund and the body of a refund, the words of a refusal.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/comms/store-model.js');
const money = (cents, currency = 'EUR') => `${(cents / 100).toFixed(2)} ${currency}`;

test('stock and pictures in words; sold out wins the badge', async () => {
  const { stockWords, pictureWords, productBadge } = await model();
  assert.equal(stockWords(null), 'Unlimited');
  assert.equal(stockWords(0), 'Sold out');
  assert.equal(stockWords(1), '1 left');
  assert.equal(stockWords(12), '12 left');
  assert.equal(pictureWords(0), 'No picture');
  assert.equal(pictureWords(1), '1 picture');
  assert.equal(pictureWords(2), '2 pictures');
  assert.deepEqual(productBadge({ status: 'active', stock: 0 }), { label: 'Sold out', tone: 'warn' });
  assert.deepEqual(productBadge({ status: 'active', stock: null }), { label: 'For sale', tone: 'ok' });
  assert.deepEqual(productBadge({ status: 'hidden', stock: 4 }), { label: 'Hidden', tone: 'muted' });
});

test('the counts line and the checkout line', async () => {
  const { countsLine, checkoutLine } = await model();
  assert.equal(countsLine({ active: 0, hidden: 0, sold_out: 0 }), 'No products yet.');
  assert.equal(countsLine({ active: 3, hidden: 1, sold_out: 2 }), '3 for sale, 1 hidden, 2 sold out.');
  assert.equal(countsLine({ active: 2, hidden: 1, sold_out: 0 }), '2 for sale, 1 hidden.');
  assert.match(countsLine(null), /^The products your online store sells/);
  assert.equal(checkoutLine({ shipping_cents: 0, tax_percent: 0, currency: 'EUR' }, money), 'Free shipping · no tax added');
  assert.equal(
    checkoutLine({ shipping_cents: 490, tax_percent: 23, currency: 'EUR' }, money),
    'Shipping 4.90 EUR · 23% tax added at checkout',
  );
});

test('the checkout body: a comma or a dot, empty is 0, out of range is refused', async () => {
  const { checkoutBody } = await model();
  assert.deepEqual(checkoutBody({ tax: ' 23 ', shipping: '4,90' }), { body: { tax_percent: 23, shipping_cents: 490 } });
  assert.deepEqual(checkoutBody({ tax: '', shipping: '' }), { body: { tax_percent: 0, shipping_cents: 0 } });
  assert.deepEqual(checkoutBody({ tax: '6,5', shipping: '0' }), { body: { tax_percent: 6.5, shipping_cents: 0 } });
  assert.match(checkoutBody({ tax: '101', shipping: '1' }).error, /between 0 and 100/);
  assert.match(checkoutBody({ tax: '1', shipping: 'free' }).error, /shipping cost/);
});

test('an order: its badge, its title, its facts', async () => {
  const { orderBadge, orderTitle, orderFacts, itemCount } = await model();
  assert.deepEqual(orderBadge({ status: 'paid' }), { label: 'To send', tone: 'info' });
  assert.deepEqual(orderBadge({ status: 'fulfilled' }), { label: 'Fulfilled', tone: 'ok' });
  assert.deepEqual(orderBadge({ status: 'refunded' }), { label: 'Refunded', tone: 'warn' });
  assert.deepEqual(orderBadge({ status: 'cancelled' }), { label: 'Cancelled', tone: 'muted' });
  assert.deepEqual(orderBadge({ status: 'unpaid' }), { label: 'Not paid', tone: 'muted' });
  assert.equal(orderTitle({ number: 12, buyer_name: 'Ana Silva', buyer_email: 'ana@silva.test' }), 'Order #12 · Ana Silva');
  assert.equal(orderTitle({ number: 12, buyer_email: 'ana@silva.test' }), 'Order #12 · ana@silva.test');
  assert.equal(orderTitle({ number: 12 }), 'Order #12');
  assert.equal(itemCount({ items: 3 }), 3);
  assert.equal(itemCount({ lines: [{ quantity: 2 }, { quantity: 1 }] }), 3);
  assert.equal(orderFacts({ items: 3, total_cents: 4674, currency: 'EUR', refunded_cents: 0 }, money), '3 items · 46.74 EUR');
  assert.equal(
    orderFacts({ items: 1, total_cents: 4674, currency: 'EUR', refunded_cents: 900, status: 'paid' }, money),
    '1 item · 46.74 EUR · 9.00 EUR refunded',
  );
  // (a whole refund is said by the badge, not twice)
  assert.equal(
    orderFacts({ items: 1, total_cents: 4674, currency: 'EUR', refunded_cents: 4674, status: 'refunded' }, money),
    '1 item · 46.74 EUR',
  );
});

test('the buyer address, one line each, and the confirmation e-mail', async () => {
  const { addressLines, confirmationWords } = await model();
  assert.deepEqual(
    addressLines({ line1: 'Rua do Cais 12', line2: null, postal_code: '1200-109', city: 'Lisboa', state: '', country: 'PT' }),
    ['Rua do Cais 12', '1200-109 Lisboa', 'PT'],
  );
  assert.deepEqual(addressLines(null), []);
  assert.equal(confirmationWords({ buyer_email: 'a@b.test', confirmation_status: 'sent' }), 'Confirmation e-mail sent to a@b.test.');
  assert.equal(
    confirmationWords({ buyer_email: 'a@b.test', confirmation_status: 'failed' }),
    'The confirmation e-mail to a@b.test could not be sent.',
  );
  assert.equal(confirmationWords({ buyer_email: 'a@b.test', confirmation_status: 'skipped' }), 'No confirmation e-mail was sent.');
  assert.equal(confirmationWords({ buyer_email: null }), 'The buyer gave no e-mail address.');
});

test('what can be done with an order, what is left to refund, and the body of a refund', async () => {
  const { canFulfil, canRefund, refundLeft, refundBody, amountInput } = await model();
  const paid = { status: 'paid', payment_status: 'paid', total_cents: 3900, refunded_cents: 0 };
  assert.equal(canFulfil(paid), true);
  assert.equal(canFulfil({ ...paid, status: 'fulfilled' }), false);
  assert.equal(canRefund(paid), true);
  assert.equal(canRefund({ ...paid, payment_status: 'partially_refunded', refunded_cents: 900 }), true);
  assert.equal(canRefund({ ...paid, payment_status: 'refunded', refunded_cents: 3900 }), false);
  assert.equal(refundLeft({ total_cents: 3900, refunded_cents: 900 }), 3000);
  assert.deepEqual(refundBody('39', 3900), { cents: 3900, body: {} });
  assert.deepEqual(refundBody('9', 3900), { cents: 900, body: { amount_cents: 900 } });
  assert.deepEqual(refundBody('12,50', 3900), { cents: 1250, body: { amount_cents: 1250 } });
  assert.equal(refundBody('abc', 3900).error, 'Write the amount to refund, such as 12 or 12,50.');
  assert.equal(refundBody('0', 3900).error, 'The amount to refund must be above zero.');
  assert.equal(refundBody('50', 3900).error, 'too much');
  assert.equal(amountInput(3900), '39');
  assert.equal(amountInput(4674), '46.74');
});

test('a refusal in the website words where it has them, else the service sentence', async () => {
  const { errorWords } = await model();
  assert.equal(
    errorWords({ code: 'STORE_UNAVAILABLE', message: 'Online stores are not available yet.' }),
    'The online store is not available yet.',
  );
  assert.equal(
    errorWords({ code: 'REFUND_TOO_LARGE', message: 'Only 3000 of this order is left to refund.' }),
    'That is more than what is left to refund.',
  );
  assert.equal(errorWords({ code: 'STRIPE_NOT_CONNECTED' }), 'Connect a Stripe account under Integrations first.');
  assert.equal(
    errorWords({ code: 'SLUG_TAKEN', message: 'Too many products share this name. Give it a name of its own.' }),
    'Too many products share this name. Give it a name of its own.',
  );
  assert.equal(errorWords({}), 'Could not save. Try again.');
});
