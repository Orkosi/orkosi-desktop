'use strict';

/**
 * r2-integ-api-catalogue.test.js — the one list of what the API offers (_r2-integ-api-catalogue.js): every area is
 * whole, live and soon are told apart, the creative access is read only when the server opens it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/integrations/_r2-integ-api-catalogue.js');

test('every area has its words, and live and soon are told apart', async () => {
  const m = await load();
  for (const a of m.API_AREAS) {
    assert.ok(a.id && a.name && a.summary && a.useCase, `${a.id} is whole`);
    assert.ok(['live', 'soon'].includes(a.status), `${a.id} has a status`);
    assert.ok(Array.isArray(a.scopes), `${a.id} names its permissions`);
    if (a.charge) assert.ok(m.API_CHARGE_LABELS[a.charge], `${a.id} is paid a known way`);
  }
  assert.equal(m.areasByStatus('live').length + m.areasByStatus('soon').length, m.API_AREAS.length);
  assert.ok(m.areasByStatus('live').length >= 10);
  assert.equal(m.API_AREA_BY_ID.tasks.charge, 'credits');
  assert.equal(new Set(m.API_AREAS.map((a) => a.id)).size, m.API_AREAS.length, 'no id twice');
});

test('the creative access is only what the server opened with its permissions', async () => {
  const m = await load();
  assert.equal(m.creativeAccessOf(null), null);
  assert.equal(m.creativeAccessOf({ creative: { open: true, scopes: [] } }), null);
  assert.equal(m.creativeAccessOf({ creative: { open: false, scopes: ['creative:read'] } }), null);
  assert.deepEqual(m.creativeAccessOf({ creative: { open: true, scopes: ['creative:read', 7] } }).scopes, ['creative:read']);
});

test('the summary line counts the two lists', async () => {
  const m = await load();
  const live = m.areasByStatus('live').length;
  const soon = m.areasByStatus('soon').length;
  assert.equal(m.summaryLine(), `${live} areas you can call today and ${soon} coming soon.`);
  assert.equal(m.summaryLine(true), `${live} areas you can call today and ${soon} in early access.`);
});
