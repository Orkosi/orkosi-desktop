const test = require('node:test');
const assert = require('node:assert/strict');

test('the checks of a pull request in one line; on GitLab the pipeline is the one check', async () => {
  const { checksWords } = await import('../src/renderer/src/pull-words.js');
  assert.equal(checksWords({ passed: 0, failed: 0, running: 0, total: 0 }), 'No checks on it');
  assert.equal(checksWords({ passed: 1, failed: 0, running: 0, total: 1 }), 'The check passed');
  assert.equal(checksWords({ passed: 0, failed: 1, running: 0, total: 1 }), 'The check failed');
  assert.equal(checksWords({ passed: 2, failed: 1, running: 0, total: 3 }), '1 of 3 checks failed');
  assert.equal(checksWords({ passed: 2, failed: 0, running: 1, total: 3 }), '2 of 3 checks passed, 1 still running');
  assert.equal(checksWords({ passed: 3, failed: 0, running: 0, total: 3 }), 'All 3 checks passed');
  const lab = { gitlab: true };
  assert.equal(checksWords({ passed: 0, failed: 1, running: 0, total: 1 }, lab), 'The pipeline failed', 'never "1 of 1" over its jobs');
  assert.equal(checksWords({ passed: 1, failed: 0, running: 0, total: 1 }, lab), 'The pipeline passed');
  assert.equal(checksWords({ passed: 0, failed: 0, running: 0, total: 0 }, lab), 'No pipelines on it');
});

test('once merged the card shows the merged state alone', async () => {
  const { pullCard } = await import('../src/renderer/src/pull-words.js');
  const open = { state: 'OPEN', review: 'REVIEW_REQUIRED', failing: ['tests'] };
  assert.deepEqual(pullCard(open), { merged: false, review: true, checks: true, failing: ['tests'], ask: true });
  assert.deepEqual(pullCard({ ...open, state: 'MERGED' }), { merged: true, review: false, checks: false, failing: [], ask: false });
  assert.deepEqual(pullCard({ state: 'CLOSED', review: null, failing: ['tests'] }), {
    merged: false,
    review: false,
    checks: true,
    failing: ['tests'],
    ask: false,
  });
  assert.equal(pullCard({ state: 'OPEN' }).ask, false, 'nothing to ask the tool to fix');
});
