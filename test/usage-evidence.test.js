'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('only explicit ledger totals can establish the charge, including a confirmed zero', async () => {
  const { chargedCredits, exactCredits } = await import('../src/renderer/src/usage-evidence.mjs');
  for (const total of [undefined, null, '', '  ', 'free', false, -1, 0.11, Infinity, {}, '1e5']) {
    assert.equal(chargedCredits({ credits_cost: 20, charged: { upfront: 30, total }, estimated: { credits: 21 } }), null);
  }
  assert.equal(chargedCredits({ charged: { total: 0 } }), 0);
  assert.equal(chargedCredits({ charged: { total: 0 }, counting: { calls: 1 } }), null);
  assert.equal(exactCredits('12.3'), (12.3).toLocaleString() + ' credits');
  assert.equal(chargedCredits({ charged: { total: '234' } }), 234);
});

test('a reset expires the old figure without inventing a zero or hiding a separate current window', async () => {
  const { currentWindow } = await import('../src/renderer/src/usage-evidence.mjs');
  const at = Date.now();
  const report = {
    at,
    windows: [
      { reset: at + 100, percent: 43 },
      { reset: at + 900, percent: 11 },
    ],
  };
  assert.equal(currentWindow(report, at).percent, 43);
  assert.equal(currentWindow(report, at + 100).percent, 11);
  assert.equal(currentWindow(report, at + 900), undefined);
  assert.equal(currentWindow({ at, windows: [{ percent: 0 }] }, at + 900000), undefined);
  assert.equal(currentWindow({ windows: [{ percent: 20 }] }, at), undefined);
});

test('only explicit per-call provider receipts show amounts at full precision', async () => {
  const { providerReceipt } = await import('../src/renderer/src/usage-evidence.mjs');
  for (const kind of ['estimated', 'list_price', 'missing', null]) assert.equal(providerReceipt({ kind, usd: 0 }), null);
  for (const usd of [undefined, null, '', '0', NaN, Infinity, -1, 1e-9]) assert.equal(providerReceipt({ kind: 'reported', usd }), null);
  assert.match(providerReceipt({ kind: 'reported', usd: 0 }), /USD 0[.,]00 per call/);
  assert.match(providerReceipt({ kind: 'reported', usd: 1e-8 }), /USD 0[.,]00000001 per call/);
});

test('a positive cost estimate never rounds down to a displayed zero', async () => {
  const { apiEstimate } = await import('../src/renderer/src/usage-evidence.mjs');
  assert.equal(apiEstimate(undefined), null);
  assert.equal(apiEstimate(1e-10), 'under USD 0.00000001');
  assert.match(apiEstimate(1e-8), /0[.,]00000001/);
});
