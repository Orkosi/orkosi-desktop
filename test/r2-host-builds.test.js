'use strict';

/**
 * r2-host-builds.test.js — the Builds page's header (screens/hosting/r2-host-builds.js): counted from the rows
 * the server answered, the whole from its page total.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/hosting/r2-host-builds.js');

const rows = [
  { status: 'queued', conclusion: null, updated_at: '2026-12-24T10:00:00Z' },
  { status: 'completed', conclusion: 'failure', updated_at: '2026-12-23T10:00:00Z' },
  { status: 'completed', conclusion: 'success', updated_at: '2026-12-22T10:00:00Z' },
  { status: 'completed', conclusion: 'cancelled', updated_at: '2026-12-21T10:00:00Z' },
  { status: 'completed', conclusion: 'success', updated_at: '2026-12-20T10:00:00Z' },
];

test('the header counts the rows answered and takes the whole from the page total', async () => {
  const { buildsSummary } = await load();
  const s = buildsSummary(rows, 42);
  assert.equal(s.loaded, 5);
  assert.equal(s.total, 42);
  assert.equal(s.active, 1);
  assert.equal(s.passed, 2);
  assert.equal(s.failed, 1);
  assert.equal(s.lastPassedAt, '2026-12-22T10:00:00Z', 'the newest build that passed');
  assert.equal(s.countWords, '42 builds');
  assert.equal(s.failedWords, '1 failed of the last 5', 'a count over a part says so');
  assert.equal(buildsSummary(rows, 5).failedWords, '1 failed');
  assert.equal(buildsSummary(rows.slice(2), null).failedWords, 'None failed');
  assert.deepEqual(buildsSummary([], undefined), {
    loaded: 0,
    total: 0,
    active: 0,
    passed: 0,
    failed: 0,
    lastPassedAt: null,
    countWords: '0 builds',
    failedWords: '',
  });
  assert.equal(buildsSummary([rows[0]], 1).countWords, '1 build');
  assert.equal(buildsSummary(rows, 2).total, 5, 'a total smaller than what was answered is not believed');
});
