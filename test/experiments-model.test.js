'use strict';

/**
 * experiments-model.test.js — what the Experiments screen decides without React: the verdict's words, a row's state
 * in words, a change and a goal in words, the body of a new experiment and what stops it, the buttons of a row.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/analytics/experiments-model.js');

test('the verdict pill says the four states the service sends, in the website words', async () => {
  const { verdictOf } = await model();
  assert.deepEqual(verdictOf('b_better'), { label: 'B is winning', tone: 'ok' });
  assert.deepEqual(verdictOf('a_better'), { label: 'A is winning', tone: 'ok' });
  assert.deepEqual(verdictOf('no_difference_yet'), { label: 'No clear winner yet', tone: 'warn' });
  assert.deepEqual(verdictOf('not_enough_data'), { label: 'Not enough data', tone: 'muted' });
  assert.deepEqual(verdictOf(undefined), { label: 'Not enough data', tone: 'muted' });
});

test('an experiment is a draft, running, or ended with the version it kept', async () => {
  const { statusWords } = await model();
  assert.deepEqual(statusWords({ status: 'draft' }), { label: 'Draft', tone: 'muted' });
  assert.deepEqual(statusWords({ status: 'running' }), { label: 'Running', tone: 'info' });
  assert.deepEqual(statusWords({ status: 'ended', winner: 'b' }), { label: 'Ended, kept B', tone: 'muted' });
  assert.deepEqual(statusWords({ status: 'ended', winner: 'a' }), { label: 'Ended, kept A', tone: 'muted' });
  assert.equal(statusWords({ status: 'ended' }).label, 'Ended');
});

test('a change and a goal in words', async () => {
  const { changeWords, goalWords } = await model();
  assert.equal(changeWords({ kind: 'text', find: 'Start free', replace: 'Book a call' }), 'Text: "Start free" becomes "Book a call"');
  assert.equal(changeWords({ kind: 'image', find: '/a.jpg', replace: '/b.jpg' }), 'Picture: "/a.jpg" becomes "/b.jpg"');
  assert.equal(goalWords({ name: 'Book a call', kind: 'event', event_name: 'book_click' }), 'Book a call (event book_click)');
  assert.equal(goalWords({ name: 'book_click', kind: 'event', event_name: 'book_click' }), 'book_click');
  assert.equal(goalWords({ name: 'Thanks', kind: 'page', page_path: '/thanks' }), 'Thanks (visits /thanks)');
  assert.equal(goalWords({ name: 'Visit /thanks', kind: 'page', page_path: '/thanks' }), 'Visit /thanks');
  assert.equal(goalWords(null), '');
});

test('the body of a new experiment: trimmed, the goal a number, empty change rows dropped, a name only when given', async () => {
  const { bodyOf } = await model();
  const out = bodyOf({
    page_path: ' /pricing/ ',
    goal_id: '3',
    name: '  ',
    changes: [
      { kind: 'text', find: ' Start free ', replace: 'Book a call' },
      { kind: 'text', find: '', replace: '' },
    ],
  });
  assert.deepEqual(out, {
    body: { page_path: '/pricing', goal_id: 3, changes: [{ kind: 'text', find: 'Start free', replace: 'Book a call' }] },
  });
  assert.equal(
    bodyOf({ page_path: '/', goal_id: 1, name: 'Home words', changes: [{ kind: 'text', find: 'a', replace: 'b' }] }).body.name,
    'Home words',
  );
  assert.equal(bodyOf({ page_path: '/', goal_id: 1, changes: [{ kind: 'text', find: 'a', replace: 'b' }] }).body.page_path, '/');
  assert.equal(
    bodyOf({ page_path: '/', goal_id: 1, changes: [{ kind: 'image', find: '/a.jpg', replace: 'https://x.test/b.jpg' }] }).body.changes[0]
      .kind,
    'image',
  );
});

test('what stops a new experiment, in the service words', async () => {
  const { bodyOf } = await model();
  const change = [{ kind: 'text', find: 'a', replace: 'b' }];
  assert.equal(
    bodyOf({ page_path: 'pricing', goal_id: 1, changes: change }).error,
    'The page is its path on your site, like / or /pricing',
  );
  assert.equal(bodyOf({ page_path: '/p?x=1', goal_id: 1, changes: change }).error, 'The page is its path on your site, like / or /pricing');
  assert.equal(bodyOf({ page_path: '/', goal_id: '', changes: change }).error, 'Pick a goal of this site (Analytics, Goal conversions)');
  assert.equal(bodyOf({ page_path: '/', goal_id: 1, changes: [] }).error, 'Variant B needs at least one change');
  assert.equal(
    bodyOf({ page_path: '/', goal_id: 1, changes: [{ kind: 'text', find: 'a', replace: '' }] }).error,
    'Each change needs the current value and the new one',
  );
  assert.equal(
    bodyOf({ page_path: '/', goal_id: 1, changes: [{ kind: 'text', find: 'a', replace: 'a' }] }).error,
    'The new value is the same as the current one',
  );
  assert.equal(
    bodyOf({ page_path: '/', goal_id: 1, changes: [{ kind: 'image', find: 'hero.jpg', replace: '/b.jpg' }] }).error,
    'An image change takes two addresses: the picture now on the page and the new one',
  );
  assert.equal(
    bodyOf({ page_path: '/', goal_id: 1, changes: Array.from({ length: 11 }, (_, i) => ({ kind: 'text', find: `a${i}`, replace: 'b' })) })
      .error,
    'Variant B takes at most 10 changes',
  );
});

test('the buttons of a row: a draft starts or is deleted, a running one is kept A or B, an ended one is deleted', async () => {
  const { actionsOf } = await model();
  assert.deepEqual(actionsOf({ status: 'draft' }), { start: true, off: false, keep: false, del: true });
  assert.deepEqual(actionsOf({ status: 'draft' }, { enabled: false }), { start: true, off: true, keep: false, del: true });
  assert.deepEqual(actionsOf({ status: 'running' }), { start: false, off: false, keep: true, del: false });
  assert.deepEqual(actionsOf({ status: 'ended', winner: 'b' }), { start: false, off: false, keep: false, del: true });
  assert.deepEqual(actionsOf({ status: 'draft' }, { canEdit: false }), { start: false, off: false, keep: false, del: false });
});
