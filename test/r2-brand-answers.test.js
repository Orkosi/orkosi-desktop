'use strict';

/**
 * r2-brand-answers.test.js — the answer of a DELETE route is told apart from the whole it removed from, so the ads'
 * look desk is read again after a file is removed instead of being replaced by `{ id }`.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

test("the server's deleted() answer, and the older shapes, are a removal", async () => {
  const { isDeleted } = await import('../src/renderer/src/orkosi/screens/brand/r2-brand-answers.js');
  assert.equal(isDeleted({ data: { id: 'tenants/harbor/look/gull.png' }, meta: { deleted: true } }), true);
  assert.equal(isDeleted({ data: { deleted: true } }), true);
  assert.equal(isDeleted({ deleted: true }), true);
  assert.equal(isDeleted({ ok: true, id: '7', key: 'tenants/harbor/brand/og.svg' }), true);
});

test('the desk itself, or nothing, is not a removal', async () => {
  const { isDeleted } = await import('../src/renderer/src/orkosi/screens/brand/r2-brand-answers.js');
  assert.equal(isDeleted({ data: { product: 'harbor-cafe', files: [], choices: {}, file_kinds: [] } }), false);
  assert.equal(isDeleted({ data: { id: '7', files: [] } }), false, 'an id beside the whole is the whole');
  assert.equal(isDeleted(null), false);
  assert.equal(isDeleted(undefined), false);
  assert.equal(isDeleted('gone'), false);
  assert.equal(isDeleted({}), false);
});
