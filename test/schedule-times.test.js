'use strict';

/**
 * schedule-times.test.js — the more particular times of a schedule: chosen days of the week, cron expressions (after
 * Orca's own tests of its scheduling), the next few times in a row; the runs a schedule keeps; a run in a new branch.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCron, nextCron, closestMinutes } = require('../src/main/schedule-cron');
const { createSchedules, clean, nextOf, nextTimes, wordsOf } = require('../src/main/schedules');
const { createScheduleRun, branchOf } = require('../src/main/schedule-run');

const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0);
const cron = (text) => ({ kind: 'cron', cron: text });

test('chosen days of the week: the next of them, and their words', () => {
  const when = { kind: 'days', days: [1, 4], at: '09:00' }; // Monday and Thursday
  // Tuesday 22 December 2026
  assert.deepEqual(nextTimes(when, at(2026, 12, 22, 12)), [at(2026, 12, 24, 9), at(2026, 12, 28, 9), at(2026, 12, 31, 9)]);
  assert.deepEqual(nextOf({ kind: 'days', days: [2], at: '09:00' }, at(2026, 12, 22, 9)), at(2026, 12, 29, 9), 'strictly after: a week on');
  assert.equal(wordsOf(when), 'Every Monday and Thursday at 09:00');
  assert.equal(wordsOf({ kind: 'days', days: [0, 3, 6], at: '18:30' }), 'Every Wednesday, Saturday and Sunday at 18:30');
  assert.equal(wordsOf({ kind: 'days', days: [1, 2, 3, 4, 5], at: '09:00' }), 'Every weekday at 09:00');
  assert.equal(wordsOf({ kind: 'days', days: [0, 1, 2, 3, 4, 5, 6], at: '09:00' }), 'Every day at 09:00');
  const typed = (days) => clean({ message: 'x', agent: 'claude', when: { kind: 'days', days, at: '09:00' } }).when;
  assert.deepEqual(typed([4, 1, 4, 9, 'x']), when);
  assert.throws(() => typed([]), /at least one day/);
});

test('a cron expression: its next times', () => {
  const from = at(2026, 5, 15, 12); // a Friday
  assert.deepEqual(nextCron('15 10 * * 1-5', from), at(2026, 5, 18, 10, 15));
  assert.deepEqual(nextTimes(cron('*/20 9-10 * * *'), at(2026, 5, 15, 9, 30)), [
    at(2026, 5, 15, 9, 40),
    at(2026, 5, 15, 10),
    at(2026, 5, 15, 10, 20),
  ]);
  assert.deepEqual(nextCron('0 9 */1 * MON', from), at(2026, 5, 18, 9), 'a stepped star restricts nothing');
  assert.deepEqual(nextCron('0 9 20 * MON', from), at(2026, 5, 18, 9), 'both day fields: either one');
  assert.deepEqual(nextCron('0 9 20 * MON', at(2026, 5, 18, 9)), at(2026, 5, 20, 9));
  assert.deepEqual(nextCron('0 0 29 2 *', from), at(2028, 2, 29), 'a leap day');
  assert.deepEqual(nextCron('*/30 * 29 2 *', from), at(2028, 2, 29), 'also when its minutes are walked');
  assert.equal(nextCron('0 9 30 2 *', from), null, 'a day that never comes');
});

test('a cron expression: how its fields are read, and what is refused', () => {
  const days = (field) => parseCron(`0 9 * * ${field}`).daysOfWeek;
  assert.deepEqual(days('SAT-SUN'), new Set([6, 0]));
  assert.deepEqual(days('MON-SUN/2'), new Set([1, 3, 5, 0]));
  assert.deepEqual(days('7'), new Set([0]));
  for (const wrong of ['6-0', 'FRI-MON', '8', 'FUNDAY', '1,,2', '*/8', '1/2/3']) assert.throws(() => days(wrong), /day of the week/, wrong);
  for (const wrong of ['0x10 * * * *', '1e1 * * * *', '+5 * * * *', '60 * * * *', '*/90 * * * *']) {
    assert.throws(() => parseCron(wrong), /minute/, wrong);
  }
  assert.throws(() => parseCron('0 9 * *'), /five fields/);
  assert.throws(() => parseCron('0 9 * * * *'), /five fields/);

  const typed = (text) => clean({ message: 'x', agent: 'claude', when: cron(text) }, at(2026, 12, 22)).when;
  assert.deepEqual(typed('  0  9 * *  1-5 '), cron('0 9 * * 1-5'));
  assert.throws(() => typed(''), /Write the expression/);
  assert.throws(() => typed('0 9 30 2 *'), /never comes/);
  // a tool is never started every minute
  assert.throws(() => typed('* * * * *'), /at least 5 minutes apart/);
  assert.throws(() => typed('0,59 * * * *'), /at least 5 minutes apart/, 'also across the hour');
  assert.deepEqual(typed('0,59 9 * * *'), cron('0,59 9 * * *'));
  assert.equal(closestMinutes('*/10 * * * *'), 10);
});

test('a cron expression in words, when it is a usual one', () => {
  assert.equal(wordsOf(cron('15 * * * *')), 'Every hour at :15');
  assert.equal(wordsOf(cron('5 7 * * *')), 'Every day at 07:05');
  assert.equal(wordsOf(cron('0 9 * * 1-5')), 'Every weekday at 09:00');
  assert.equal(wordsOf(cron('0 9 * * mon,thu')), 'Every Monday and Thursday at 09:00');
  assert.equal(wordsOf(cron('0 9 1 * *')), 'At the times of the cron expression 0 9 1 * *');
  assert.equal(wordsOf(cron('0 9 1 * 1')), 'At the times of the cron expression 0 9 1 * 1');
});

test('a change of the clock neither skips a fixed time nor runs it twice', { skip: process.platform === 'win32' }, () => {
  const was = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    const next = (text, from) => nextCron(text, new Date(from)).toISOString();
    assert.equal(next('30 2 * * *', '2027-03-13T12:00:00-05:00'), '2027-03-14T07:30:00.000Z', '02:30 is skipped: an hour later');
    assert.equal(next('30 2 * * *', '2027-03-14T07:30:00Z'), '2027-03-15T06:30:00.000Z');
    assert.equal(next('30 1 * * *', '2027-11-06T12:00:00-04:00'), '2027-11-07T05:30:00.000Z', '01:30 comes twice: the first');
    assert.equal(next('30 1 * * *', '2027-11-07T05:30:00Z'), '2027-11-08T06:30:00.000Z');
    assert.equal(next('30 * * * *', '2027-11-07T05:30:00Z'), '2027-11-07T06:30:00.000Z', 'every hour: both passes');
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
});

test('a schedule keeps its last runs and what became of each', async () => {
  const kept = {};
  let clock = at(2026, 12, 22, 8);
  let n = 0;
  let fail = false;
  const open = new Set();
  const schedules = createSchedules({
    store: { get: (k) => kept[k], set: (v) => Object.assign(kept, v) },
    now: () => clock,
    exists: () => true,
    canBranch: (id) => id === 'site',
    isOpen: (id) => open.has(id),
    run: async (s) => {
      if (fail) throw new Error('Codex is not installed on this computer.');
      n += 1;
      open.add(`t${n}`);
      return { id: `t${n}`, ...(s.branch ? { folder: `folder-${n}`, branch: `runs/x-${n}` } : {}) };
    },
  });
  const input = { message: 'Look', agent: 'codex', when: cron('0 * * * *'), branch: true };
  assert.throws(() => schedules.add('plain', input), /has no branches/);
  const { id, runs } = schedules.add('site', input);
  assert.deepEqual(runs, []);
  const now = () => schedules.list('site')[0];

  clock = at(2026, 12, 22, 9);
  await schedules.tick();
  assert.deepEqual(now().runs, [
    { at: clock.toISOString(), state: 'started', terminal: 't1', folder: 'folder-1', branch: 'runs/x-1', open: true },
  ]);
  schedules.heard({ id: 'other', activity: 'waiting', why: 'done' });
  schedules.heard({ id: 't1', activity: 'working', why: null });
  assert.equal(now().last.came, undefined);
  schedules.heard({ id: 't1', activity: 'waiting', why: 'asks' });
  assert.equal(now().last.came, 'asks');
  schedules.heard({ id: 't1', activity: 'waiting', why: 'done' });
  // what the person goes on to do in that terminal is no longer the run
  schedules.heard({ id: 't1', activity: 'waiting', why: 'asks' });
  schedules.heard({ id: 't1', exitCode: 0 });
  assert.equal(now().last.came, 'finished');
  assert.equal(now().runs[0].came, 'finished');

  fail = true;
  await schedules.runNow(id);
  clock = at(2026, 12, 22, 20);
  await schedules.tick();
  open.clear();
  assert.deepEqual(
    now().runs.map((r) => [r.state, r.came || r.why || null, r.open]),
    [
      ['missed', null, false],
      ['failed', 'Codex is not installed on this computer.', false],
      ['started', 'finished', false],
    ],
  );
  fail = false;
  for (let i = 0; i < 40; i += 1) await schedules.runNow(id);
  assert.equal(now().runs.length, 30, 'the oldest go');
  assert.equal(now().runs[0].terminal, 't41');

  assert.deepEqual(schedules.preview({ kind: 'daily', at: '09:00' }), {
    words: 'Every day at 09:00',
    next: [at(2026, 12, 23, 9), at(2026, 12, 24, 9), at(2026, 12, 25, 9)].map((d) => d.toISOString()),
  });
  assert.throws(() => schedules.preview(cron('nonsense')), /five fields/);
});

test('a run in a new branch: named by its message and time, and no folder for a tool that is not there', async () => {
  const when = new Date(2026, 11, 22, 9, 5, 7);
  assert.equal(branchOf('Read what changed on main, and tell me!', when), 'runs/read-what-changed-on-main-20261222-090507');
  assert.equal(branchOf('日本語', when), 'runs/schedule-20261222-090507');
  const did = [];
  let there = true;
  const run = createScheduleRun({
    addWorktree: async (a) => (did.push(['folder', a.fromId, a.branch]), { id: 'new', branch: a.branch }),
    startTool: async (where, message) => (did.push(['tool', where.workspaceId, message]), { id: 't1' }),
    installed: async () => there,
    nameOf: () => 'Codex',
    now: () => when,
  });
  const schedule = { workspaceId: 'site', agent: 'codex', message: 'Look' };
  assert.deepEqual(await run(schedule), { id: 't1' });
  assert.deepEqual(await run({ ...schedule, branch: true }), { id: 't1', folder: 'new', branch: 'runs/look-20261222-090507' });
  assert.deepEqual(did, [
    ['tool', 'site', 'Look'],
    ['folder', 'site', 'runs/look-20261222-090507'],
    ['tool', 'new', 'Look'],
  ]);
  there = false;
  await assert.rejects(run({ ...schedule, branch: true }), /Codex is not installed/);
  assert.equal(did.length, 3);
});
