'use strict';

/**
 * r2-host-jobs.test.js — the pure part of the Jobs page (screens/hosting/r2-host-jobs.js): a schedule in words, the
 * next run, how long runs are kept, and a background job's row read from the shape the server answers.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/hosting/r2-host-jobs.js');

test('a schedule in words, and its stored form only when the two differ', async () => {
  const { scheduleWords, scheduleExpression, periodWords } = await load();
  assert.equal(scheduleWords({ scheduled: true, schedule_text: 'Every 5 minutes', schedule: 'rate(5 minutes)' }), 'Every 5 minutes');
  assert.equal(scheduleWords({ scheduled: true, schedule: 'cron(0 3 * * ? *)' }), 'cron(0 3 * * ? *)');
  assert.equal(scheduleWords({ scheduled: false, schedule_text: 'Every hour' }), 'Every hour (starts with the next deploy)');
  assert.equal(scheduleWords({ scheduled: false }), 'Not scheduled yet');
  assert.equal(scheduleExpression({ schedule_text: 'Every hour', schedule: 'rate(1 hour)' }), 'rate(1 hour)');
  assert.equal(scheduleExpression({ schedule: 'rate(1 hour)' }), null);
  assert.equal(periodWords(300), '5 minutes');
  assert.equal(periodWords(3600), '1 hour');
  assert.equal(periodWords(172800), '2 days');
  assert.equal(periodWords(45), '45 seconds');
  assert.equal(periodWords(0), null);
});

test('when a job runs next', async () => {
  const { nextRun } = await load();
  assert.deepEqual(nextRun({ scheduled: false }), { text: 'Not scheduled', at: null });
  assert.deepEqual(nextRun({ scheduled: true, enabled: false }), { text: 'Switched off', at: null });
  assert.deepEqual(nextRun({ scheduled: true, enabled: true }, { paused: true }), { text: 'Paused', at: null });
  assert.deepEqual(nextRun({ scheduled: true, enabled: true, next_run_at: '2026-12-24T03:00:00Z' }), {
    text: '',
    at: '2026-12-24T03:00:00Z',
  });
  assert.deepEqual(nextRun({ scheduled: true, enabled: true, next_run_within_sec: 300 }), { text: 'Within 5 minutes', at: null });
  assert.deepEqual(nextRun({ scheduled: true, enabled: true }), { text: 'Not known yet', at: null });
});

test('how long runs are kept: 0 is no limit, unknown says nothing', async () => {
  const { retentionWords } = await load();
  assert.equal(retentionWords(30), 'Runs are kept for 30 days.');
  assert.equal(retentionWords(1), 'Runs are kept for 1 day.');
  assert.equal(retentionWords(0), 'Runs are kept with no time limit.');
  assert.equal(retentionWords(null), '');
  assert.equal(retentionWords(undefined), '');
});

test("a background job's row reads the server's queued_at, never another field", async () => {
  const { backgroundWords, jobStatus } = await load();
  const took = (ms) => `${ms} ms`;
  // the server answers queued_at (app-jobs.js normalizeBackground); a row read from created_at was blank
  const row = {
    status: 'done',
    queued_at: '2026-12-23T10:00:00Z',
    started_at: '2026-12-23T10:00:05Z',
    duration_ms: 1200,
    created_at: 'never read',
  };
  assert.deepEqual(backgroundWords(row, took), { queued: '2026-12-23T10:00:00Z', started: '2026-12-23T10:00:05Z', lasted: '1200 ms' });
  assert.equal(backgroundWords({ status: 'done', created_at: '2026-12-23T10:00:00Z' }, took).queued, null);
  assert.equal(backgroundWords({ status: 'running', queued_at: 'x', started_at: 'y' }, took).lasted, 'Still running');
  assert.deepEqual(backgroundWords({ status: 'queued', queued_at: 'x' }, took), { queued: 'x', started: 'Not started', lasted: '' });
  assert.equal(backgroundWords({ status: 'done', started_at: 'y', duration_ms: null }, took).lasted, '');
  assert.deepEqual(jobStatus('done'), ['Finished', 'ok']);
  assert.deepEqual(jobStatus('toString'), ['Unknown', 'muted']);
});
