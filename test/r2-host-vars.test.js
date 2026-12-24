'use strict';

/**
 * r2-host-vars.test.js — the pure part of the Config vars page (screens/hosting/r2-host-vars.js): which secret can
 * be shown on request, and what the value cell says before and after.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/hosting/r2-host-vars.js');

test('a reveal button stands only by a custom secret with a value of its own, for an owner or admin', async () => {
  const { revealable } = await load();
  assert.equal(revealable({ is_secret: true, managed: false, source: 'literal' }, true), true);
  assert.equal(revealable({ is_secret: true, managed: false }, true), true, 'an older row has no source');
  assert.equal(revealable({ is_secret: true, managed: false }, false), false, 'a member or a viewer cannot ask');
  assert.equal(revealable({ is_secret: true, managed: true }, true), false, 'a secret Orkosi manages is never revealed');
  assert.equal(revealable({ is_secret: false, managed: false }, true), false, 'a plain value is shown already');
  assert.equal(revealable({ is_secret: true, source: 'reference', reference: 'app.url' }, true), false);
  assert.equal(revealable({ is_secret: true, source: 'generated' }, true), false);
  assert.equal(revealable({ is_secret: true, component: 'worker' }, true), false, "a part's secret is not read back");
});

test('the value cell: dots until asked, the value once revealed, (empty) for a blank one', async () => {
  const { valueCell, revealKey } = await load();
  assert.deepEqual(valueCell({ is_secret: true, value: null }, undefined), { kind: 'dots', text: '••••••••' });
  assert.deepEqual(valueCell({ is_secret: true, value: null }, 'nl_live_7f3a'), { kind: 'clear', text: 'nl_live_7f3a' });
  assert.deepEqual(valueCell({ is_secret: true, value: null }, ''), { kind: 'empty', text: '(empty)' });
  assert.deepEqual(valueCell({ is_secret: false, value: '12' }, undefined), { kind: 'plain', text: '12' });
  assert.deepEqual(valueCell({ source: 'reference', reference: 'app.url' }, undefined), { kind: 'reference', text: 'from app.url' });
  assert.deepEqual(valueCell({ source: 'generated', generated: 'minted' }, undefined), { kind: 'generated', text: 'Generated' });
  assert.equal(revealKey({ key: 'MAIL_SECRET' }), ':MAIL_SECRET');
  assert.equal(revealKey({ key: 'MAIL_SECRET', component: 'worker' }), 'worker:MAIL_SECRET');
});
