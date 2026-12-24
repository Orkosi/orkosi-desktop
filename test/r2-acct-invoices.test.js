'use strict';

/**
 * r2-acct-invoices.test.js — the tokens block of an invoice (screens/billing/r2-acct-invoices.js): shown only when
 * tokens were used or went over, with what the plan included.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/billing/r2-acct-invoices.js');

test('an invoice that counts no tokens has no tokens block', async () => {
  const { tokenRows } = await load();
  assert.deepEqual(tokenRows({ tokens_included: 0, tokens_used: 0, tokens_overage: 0 }), []);
  assert.deepEqual(tokenRows({}), []);
  assert.deepEqual(tokenRows(null), []);
});

test('the tokens used, what the plan included and what went over', async () => {
  const { tokenRows } = await load();
  const num = (n) => n.toLocaleString('en-US');
  assert.deepEqual(tokenRows({ tokens_included: 500000, tokens_used: 620000, tokens_overage: 120000 }, num), [
    ['Included in the plan', '500,000'],
    ['Used', '620,000'],
    ['Over the plan', '120,000'],
  ]);
  // within the plan: no "over" row; an older payload without the included figure says only what was used
  assert.deepEqual(tokenRows({ tokens_included: 500000, tokens_used: 1200, tokens_overage: 0 }, num), [
    ['Included in the plan', '500,000'],
    ['Used', '1,200'],
  ]);
  assert.deepEqual(tokenRows({ tokens_used: '1200' }, num), [['Used', '1,200']]);
});
