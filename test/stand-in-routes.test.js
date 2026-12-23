/**
 * stand-in-routes.test.js — the stand-in of Orkosi the end-to-end tests run against: every file of test/e2e/api loads,
 * and no route is answered by two of them (the second would be silently unused, and the screen written against it
 * would be tested against another file's answer).
 */
const test = require('node:test');
const assert = require('node:assert/strict');

test('every stand-in file loads and no route is declared twice', async () => {
  const { loadApi } = await import('./e2e/api/index.mjs');
  const api = await loadApi();
  assert.deepEqual(api.broken, [], 'a stand-in file that does not load');
  assert.deepEqual(api.twice, [], 'a route two stand-in files answer: keep it in one');
});
