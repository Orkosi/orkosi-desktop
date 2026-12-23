'use strict';

/**
 * r2-msg-im.test.js — the pure rules of the iMessage screen (screens/comms/r2-msg-im.js): a count nobody measured
 * is never 0, a line's use today against its limit, a number written for reading.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/comms/r2-msg-im.js');

test('the audience tiles say what the server counted, and "Not counted yet" for the rest', async () => {
  const { audienceTiles, countWords } = await load();
  assert.equal(countWords(0), '0', 'a counted zero is a zero');
  assert.equal(countWords(1200), (1200).toLocaleString());
  assert.equal(countWords(undefined), 'Not counted yet');
  assert.deepEqual(
    audienceTiles({ active: 2, pending: 0, total: 2 }).map((t) => t.value),
    ['2', '0', 'Not counted yet', '2'],
  );
  assert.deepEqual(
    audienceTiles(null).map((t) => t.value),
    ['Not counted yet', 'Not counted yet', 'Not counted yet', 'Not counted yet'],
  );
});

test("a line's use today is said against its limit", async () => {
  const { usedOf } = await load();
  assert.deepEqual(usedOf(3, 50), { used: 3, limit: 50, words: '3 of 50 today', none: false });
  assert.deepEqual(usedOf(undefined, 50), { used: 0, limit: 50, words: '0 of 50 today', none: false });
  assert.deepEqual(usedOf(4, 0), { used: 4, limit: 0, words: 'None allowed', none: true });
  assert.deepEqual(usedOf(4, null), { used: 4, limit: null, words: 'No limit set', none: false });
});

test('a US number is written with spaces; anything else as it is', async () => {
  const { prettyAddress } = await load();
  assert.equal(prettyAddress('+16313610274'), '+1 631 361 0274');
  assert.equal(prettyAddress('+351912000000'), '+351912000000');
  assert.equal(prettyAddress('ana@icloud.com'), 'ana@icloud.com');
  assert.equal(prettyAddress(null), '');
});
