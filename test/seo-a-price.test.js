'use strict';

/**
 * seo-a-price.test.js — the one price gate of the SEO screens (screens/seo/_price-words.js): the words of a price,
 * where a button stands with it, and the cost of the question it asks. Nothing in SEO spends unless the person
 * pressed a button that states its price.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/seo/_price-words.js');

test('a price is said as the server qualifies it: exact, about, from, at most, free, or not at all', async () => {
  const { priceText, priceLine } = await load();
  assert.equal(priceText({ credits: 50, exact: true }), '50 credits');
  assert.equal(priceText({ credits: 1, exact: true }), '1 credit');
  assert.equal(priceText({ credits: 51, exact: false }), 'about 51 credits');
  assert.equal(priceText({ credits: 3, open: true }), 'from 3 credits');
  assert.equal(priceText({ credits: 6, ceiling: true }), 'at most 6 credits', 'a ceiling is never read as a flat price');
  assert.equal(priceText({ credits: 1, ceiling: true }), 'at most 1 credit');
  assert.equal(priceText({ credits: 0, free: true }), 'free');
  assert.equal(priceText({ credits: 1200, exact: true }), `${(1200).toLocaleString()} credits`);
  assert.equal(priceText(null), '');
  assert.equal(priceText({ credits: null }), '', 'no figure is not a price of 0');
  assert.equal(priceText({ credits: null, unpriced: true }), '');
  assert.equal(priceLine({ credits: 6, ceiling: true }), 'At most 6 credits');
  assert.equal(priceLine({ free: true }), 'Free');
});

test('the gate: priced, reading, unpriced, unread', async () => {
  const { priceGate } = await load();
  assert.equal(priceGate({ credits: 50 }), 'priced');
  assert.equal(priceGate({ credits: 0, free: true }), 'priced', 'free is a price that was read');
  assert.equal(priceGate(null, true), 'reading');
  assert.equal(priceGate(undefined, true), 'reading');
  assert.equal(priceGate(null, false), 'unread');
  assert.equal(priceGate({ credits: null }, false), 'unread');
  assert.equal(priceGate({ credits: null, unpriced: true }, false), 'unpriced');
  assert.equal(priceGate({ credits: null, unpriced: true }, true), 'unpriced', 'no price to wait for');
});

test('the words of a button: the label, then the price as one piece; or why there is none', async () => {
  const { buttonParts, unreadPriceText, NO_PRICE } = await load();
  assert.deepEqual(buttonParts('Run audit', { credits: 51, exact: false }), { label: 'Run audit', after: '· about 51 credits' });
  assert.deepEqual(buttonParts('Run audit', { free: true }), { label: 'Run audit', after: '· free' });
  assert.deepEqual(buttonParts('Run audit', null), { label: 'Run audit', after: null });
  assert.deepEqual(buttonParts('Run audit', null, unreadPriceText(true)), { label: 'Run audit', after: '· price not read, trying again' });
  assert.deepEqual(buttonParts('Run audit', null, unreadPriceText()), { label: 'Run audit', after: '· price not read' });
  for (const words of Object.values(NO_PRICE)) assert.match(words, /^[A-Z].*\.$/, 'a plain sentence');
});

test('several prices paid by one press, and one price n times', async () => {
  const { sumPrices, times } = await load();
  assert.deepEqual(
    sumPrices([
      { credits: 4, exact: true },
      { credits: 4, exact: true },
    ]),
    { credits: 8, open: false, exact: true, free: false },
  );
  assert.deepEqual(
    sumPrices([
      { credits: 4, exact: true },
      { credits: 2, open: true },
    ]),
    { credits: 6, open: true, exact: false, free: false },
  );
  assert.equal(sumPrices([{ credits: 4 }, null]), null, 'a sum with a hole is a wrong price');
  assert.equal(sumPrices([]), null);
  assert.deepEqual(times({ credits: 9, exact: true }, 3), { credits: 27, exact: true, free: false });
  assert.equal(times({ credits: 9 }, 0).free, true);
  assert.equal(times(null, 3), null);
});

test('the cost of the question: estimate, balance, whether it is short, and the line', async () => {
  const { askCost, balanceWords, UNKNOWN_PRICE } = await load();
  assert.deepEqual(askCost({ credits: 50, exact: true }, 900), {
    free: false,
    estimate: 50,
    balance: 900,
    short: false,
    words: '50 credits',
  });
  assert.deepEqual(askCost({ credits: 50, exact: true }, 20), { free: false, estimate: 50, balance: 20, short: true, words: '50 credits' });
  assert.deepEqual(askCost({ credits: 6, ceiling: true }, null), {
    free: false,
    estimate: 6,
    balance: null,
    short: false,
    words: 'At most 6 credits',
  });
  assert.deepEqual(askCost({ free: true }, 5), { free: true, estimate: 0, balance: 5, short: false, words: 'Free' });
  assert.deepEqual(askCost(null, 5), { free: false, estimate: null, balance: 5, short: false, words: UNKNOWN_PRICE });
  assert.equal(balanceWords(900), 'You have 900 credits');
  assert.equal(balanceWords(1), 'You have 1 credit');
  assert.equal(balanceWords(null), '');
});
