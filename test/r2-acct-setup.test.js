'use strict';

/**
 * r2-acct-setup.test.js — where a setup stands (screens/account/r2-acct-setup.js): a paused product is never
 * "Live", the stuck phase reads "Taking longer", the time left ticks down between reads, and what each first task
 * that waits for its owner offers.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/account/r2-acct-setup.js');
const words = { time: (v) => `T(${v})`, day: (v) => `D(${v})`, lasted: (s) => `${s}s` };

test('a finished setup whose site is paused reads Paused, never Live', async () => {
  const { standingOf } = await load();
  const done = { provisioning_status: 'done', setup: { state: 'done' } };
  assert.equal(standingOf(done, words).word, 'Live');
  // the fault: the server names `paused` only on a finished setup, so "done" read first hid every pause
  const paused = standingOf({ ...done, paused: { kind: 'plan_ended', since: '2026-12-20', until: '2027-01-19' } }, words);
  assert.equal(paused.word, 'Paused');
  assert.equal(paused.tone, 'warn');
  assert.equal(paused.line, 'Setup finished, but your site is paused.');
  assert.equal(
    paused.paused.body,
    'Your paid plan ended on D(2026-12-20). Visitors see a holding page instead of your site. Pick a plan and your site comes back. Without a plan, this product and everything in it is deleted on D(2027-01-19).',
  );
  assert.equal(paused.paused.action, 'plan');
  assert.equal(
    standingOf({ ...done, paused: { kind: 'owner' } }, words).paused.body,
    'You paused it. Visitors see a holding page instead of your site. Resume it on the Hosting page.',
  );
  assert.equal(standingOf({ ...done, paused: { kind: 'credits' } }, words).paused.action, 'credits');
  assert.match(
    standingOf({ ...done, paused: { kind: 'admin', note: 'billing dispute' } }, words).paused.body,
    /^Orkosi paused it: billing dispute\./,
  );
  assert.equal(standingOf({ ...done, paused: null }, words).word, 'Live');
});

test('the other readings: cancelled, failed, retrying at a time, taking longer, starting, queued', async () => {
  const { standingOf } = await load();
  assert.equal(
    standingOf({ provisioning_status: 'running', setup: { cancelled: true, message: 'Cancelled by Ana.' } }, words).line,
    'Cancelled by Ana.',
  );
  const failed = standingOf(
    { provisioning_status: 'failed', setup: { state: 'failed', reason: 'The address could not be registered.' } },
    words,
  );
  assert.deepEqual([failed.word, failed.stopped], ['Failed', true]);
  const retry = standingOf({ provisioning_status: 'failed', setup: { state: 'retrying', retry_at: '2026-12-23T10:00:00Z' } }, words);
  assert.equal(retry.line, 'Orkosi retries by itself at T(2026-12-23T10:00:00Z). Nothing to do on your side.');
  assert.equal(retry.moving, true);
  const stuck = standingOf(
    {
      provisioning_status: 'running',
      setup: { state: 'running' },
      setup_phase: {
        phase: 'stuck',
        steps_done: 5,
        steps_total: 9,
        current_step: { number: 6, label: 'Hosting' },
        error_sentence: 'The build has not answered for 20 minutes.',
      },
    },
    words,
  );
  assert.equal(stuck.word, 'Taking longer');
  assert.equal(
    stuck.line,
    'The build has not answered for 20 minutes. Stopped on step 6 of 9 (Hosting). We are on it. You get an e-mail when it is live.',
  );
  const starting = standingOf(
    {
      provisioning_status: 'running',
      setup: { state: 'running' },
      setup_phase: { phase: 'running', steps_done: 0, steps_total: 9, current_step: { number: 1, label: 'Database' } },
      eta: { remaining_seconds: 400 },
    },
    words,
  );
  assert.equal(starting.line, 'Starting setup: working on step 1 of 9 (Database). About 400s left.');
  const running = standingOf(
    {
      provisioning_status: 'running',
      setup: { state: 'running' },
      current_step: { doing: 'Building and deploying your app' },
      eta: { remaining_seconds: 231 },
    },
    words,
  );
  assert.equal(running.line, 'Building and deploying your app. About 231s left.');
  const queued = standingOf({ setup: { state: 'queued' }, queue: { position: 2, wait_seconds: 150 } }, words);
  assert.equal(queued.line, 'Your setup is number 2 in the queue. It should start in about 3 minutes.');
  assert.equal(
    standingOf({ setup: { state: 'queued_stuck' }, queue_position: 4 }, words).line,
    'Waiting for a setup slot, number 4 in line.',
  );
  assert.equal(standingOf({}, words).word, 'Not started');
});

test('the time left: the one sentence, and the clock between reads', async () => {
  const { etaSentence, advanceEta, runningStepWords } = await load();
  const f = { lasted: (s) => `${s}s`, time: (v) => `T(${v})` };
  assert.equal(etaSentence({ remaining_seconds: 231, sample_runs: 12 }, f), 'About 231s left · based on the last 12 setups');
  assert.equal(etaSentence({ remaining_seconds: 300, queue_wait_seconds: 120 }, f), 'About 120s in the queue, then about 180s of setup');
  assert.equal(
    etaSentence({ remaining_seconds: 300, waiting: { reason: 'the DNS limit to reset', until: '2026-12-23T11:00:00Z', seconds: 100 } }, f),
    'Waiting for the DNS limit to reset until T(2026-12-23T11:00:00Z), then about 200s',
  );
  assert.equal(etaSentence({}, f), '');
  const eta = {
    remaining_seconds: 100,
    current_step_elapsed_seconds: 40,
    waiting: { seconds: 30, reason: 'x' },
    next: 'Then the configuration.',
  };
  assert.deepEqual(advanceEta(eta, 25.9), {
    remaining_seconds: 75,
    current_step_elapsed_seconds: 65,
    waiting: { seconds: 5, reason: 'x' },
    next: 'Then the configuration.',
  });
  assert.deepEqual(advanceEta(eta, 1000).remaining_seconds, 0);
  assert.equal(advanceEta(eta, 0), eta);
  assert.equal(advanceEta(null, 5), null);
  assert.equal(
    runningStepWords('Building and deploying your app', { current_step_elapsed_seconds: 95, current_step_expected_seconds: 231 }, f.lasted),
    'Building and deploying your app · 95s so far · usually about 231s',
  );
  assert.equal(runningStepWords('Creating your database', null, f.lasted), 'Creating your database');
});

test('what each first task that waits for its owner offers', async () => {
  const { choiceActionOf, needsFirstSentence, needsFirstOf, splitFirstTasks } = await load();
  assert.equal(choiceActionOf({ covered: true }), 'start');
  assert.equal(choiceActionOf({ covered: null }), 'start');
  assert.equal(choiceActionOf({ covered: false, credit_action: 'buy_credits' }), 'buy');
  assert.equal(choiceActionOf({ covered: false, credit_action: 'subscribe' }), 'upgrade');
  assert.equal(choiceActionOf({ covered: false }), 'wait');
  assert.equal(choiceActionOf({ covered: true, needs_first: [{ label: 'Logo and brand kit' }] }), 'needs');
  assert.equal(
    needsFirstSentence(needsFirstOf({ needs_first: [{ label: 'A' }, { label: ' ' }, { label: 'B' }, { label: 'C' }] })),
    'Start A, B and C first.',
  );
  assert.equal(needsFirstSentence(['A', 'B']), 'Start A and B first.');
  assert.equal(needsFirstSentence([]), '');
  const split = splitFirstTasks({ items: [{ key: 'a', waits_for: 'choice' }, { key: 'b' }, { key: 'c', waits_for: 'credits' }] });
  assert.deepEqual(
    split.choice.map((i) => i.key),
    ['a'],
  );
  assert.deepEqual(
    split.items.map((i) => i.key),
    ['b', 'c'],
  );
  assert.deepEqual(splitFirstTasks(null), { choice: [], items: [] });
});
