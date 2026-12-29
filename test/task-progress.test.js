'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('task progress reads only the current text or a legacy string before the step label', async () => {
  const { progressText } = await import('../src/renderer/src/orkosi/screens/home/_task-progress.mjs');
  const step_label = 'Writing';
  for (const doing_now of [{ kind: 'writing', text: '  Building the form  ', since: '2026-01-01T10:00:00Z' }, ' Building the form ']) {
    assert.equal(progressText({ doing_now, step_label }), 'Building the form');
  }
});

test('missing or malformed progress falls back to a nonempty string or renders nothing', async () => {
  const { progressText } = await import('../src/renderer/src/orkosi/screens/home/_task-progress.mjs');
  for (const doing_now of [undefined, null, false, 0, 5, [], {}, '', '  ', { text: [] }, { text: {} }, { text: '   ' }]) {
    assert.equal(progressText({ doing_now, step_label: '  Checking  ' }), 'Checking');
    assert.equal(progressText({ doing_now, step_label: doing_now }), '');
  }
  assert.equal(progressText(null), '');
  assert.equal(progressText(), '');
});
