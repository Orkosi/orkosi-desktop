'use strict';

/**
 * dictation-words.test.js — how the words the recogniser hears join what was typed (renderer/dictation-words.js):
 * partial words are rewritten as more is heard, a final stretch is kept, a pause starts a new stretch after the
 * kept ones, and the stop keeps what was heard but not yet settled.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const words = () => import('../src/renderer/src/dictation-words.js');

test('heard words come after the typed ones, with one space between', async () => {
  const { startDraft, applyResult, composed } = await words();
  let d = startDraft('Please');
  assert.equal(composed(d), 'Please', 'nothing heard yet: the box is as it was');
  d = applyResult(d, 'Add the', false);
  assert.equal(composed(d), 'Please Add the');
  d = applyResult(d, 'Add the opening', false);
  assert.equal(composed(d), 'Please Add the opening', 'partial words replace the last partial words');
  d = applyResult(d, 'Add the opening hours', true);
  assert.equal(composed(d), 'Please Add the opening hours');
  // the recogniser closed that stretch after a pause: the next one comes after it
  d = applyResult(d, 'to the', false);
  assert.equal(composed(d), 'Please Add the opening hours to the');
  d = applyResult(d, 'to the home page.', true);
  assert.equal(composed(d), 'Please Add the opening hours to the home page.');
});

test('an empty box, a box that ends in a space, and empty results', async () => {
  const { startDraft, applyResult, composed } = await words();
  assert.equal(composed(applyResult(startDraft(''), 'Hello', true)), 'Hello', 'no leading space in an empty box');
  assert.equal(composed(applyResult(startDraft('Hello '), 'there', true)), 'Hello there', 'a trailing space is not doubled');
  assert.equal(composed(applyResult(startDraft('Hello\n'), 'there', true)), 'Hello\nthere', 'a new line is kept as the separator');
  const d = applyResult(applyResult(startDraft('x'), '  ', true), '', false);
  assert.deepEqual(d.committed, [], 'a final result of nothing is not kept');
  assert.equal(composed(d), 'x');
});

test('the stop keeps the words heard but not settled', async () => {
  const { startDraft, applyResult, settle, composed } = await words();
  let d = applyResult(startDraft(''), 'Add the opening hours', true);
  d = applyResult(d, 'to the home', false);
  const settled = settle(d);
  assert.deepEqual(settled.committed, ['Add the opening hours', 'to the home']);
  assert.equal(settled.partial, '');
  assert.equal(composed(settled), 'Add the opening hours to the home');
  assert.equal(settle(settled), settled, 'nothing partial: unchanged');
});
