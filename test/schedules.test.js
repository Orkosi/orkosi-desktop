'use strict';

/**
 * schedules.test.js — a message a tool is started on at set times: when its next time is, what a tick of the clock
 * runs, and what happens to a time that passed while the app was closed.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSchedules, clean, nextOf, wordsOf } = require('../src/main/schedules');

const memory = () => {
  const kept = {};
  return { get: (k) => kept[k], set: (v) => Object.assign(kept, v) };
};
// local times: the schedule is the person's own clock
const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi, 0, 0);

test('the next time of a schedule: later today, tomorrow, the next weekday, so many hours on', () => {
  // Tuesday 22 December 2026
  assert.deepEqual(nextOf({ kind: 'daily', at: '09:00' }, at(2026, 12, 22, 8, 0)), at(2026, 12, 22, 9, 0));
  assert.deepEqual(nextOf({ kind: 'daily', at: '09:00' }, at(2026, 12, 22, 9, 0)), at(2026, 12, 23, 9, 0), 'strictly after');
  assert.deepEqual(nextOf({ kind: 'daily', at: '09:00' }, at(2026, 12, 31, 10, 0)), at(2027, 1, 1, 9, 0));
  // Friday evening: a weekday schedule waits for Monday
  assert.deepEqual(nextOf({ kind: 'weekdays', at: '09:00' }, at(2026, 12, 25, 18, 0)), at(2026, 12, 28, 9, 0));
  assert.deepEqual(nextOf({ kind: 'weekdays', at: '09:00' }, at(2026, 12, 26, 8, 0)), at(2026, 12, 28, 9, 0), 'not on a Saturday');
  assert.deepEqual(nextOf({ kind: 'hours', every: 4 }, at(2026, 12, 22, 22, 30)), at(2026, 12, 23, 2, 30));
  assert.equal(wordsOf({ kind: 'weekdays', at: '09:00' }), 'Every weekday at 09:00');
  assert.equal(wordsOf({ kind: 'daily', at: '18:30' }), 'Every day at 18:30');
  assert.equal(wordsOf({ kind: 'hours', every: 1 }), 'Every hour');
  assert.equal(wordsOf({ kind: 'hours', every: 6 }), 'Every 6 hours');
});

test('what a person wrote is kept only when it can run', () => {
  assert.deepEqual(clean({ message: '  Check the build  ', agent: 'claude', when: { kind: 'daily', at: '07:05', every: 9 } }), {
    message: 'Check the build',
    agent: 'claude',
    when: { kind: 'daily', at: '07:05' },
  });
  assert.throws(() => clean({ message: ' ', agent: 'claude', when: { kind: 'daily', at: '07:05' } }), /Write what the tool is asked/);
  assert.throws(() => clean({ message: 'x', agent: 'claude', when: { kind: 'daily', at: '7:5' } }), /written as 09:00/);
  assert.throws(() => clean({ message: 'x', agent: 'claude', when: { kind: 'yearly' } }), /Choose when/);
  assert.throws(() => clean({ message: 'x', agent: 'claude', when: { kind: 'hours', every: 0 } }), /from 1 to 168/);
  assert.throws(() => clean({ message: 'x', agent: '../bin/sh', when: { kind: 'hours', every: 2 } }), /Choose a coding tool/);
  assert.throws(() => clean({ message: 'x'.repeat(4001), agent: 'claude', when: { kind: 'hours', every: 2 } }), /too long/);
});

test('a tick of the clock runs what is due once, skips what is long overdue, and says how each went', async () => {
  let clock = at(2026, 12, 22, 8, 0);
  const ran = [];
  const told = [];
  const folders = new Set(['site', 'shop']);
  let fail = null;
  const schedules = createSchedules({
    store: memory(),
    now: () => clock,
    exists: (id) => folders.has(id),
    run: async (s) => {
      if (fail) throw new Error(fail);
      ran.push([s.workspaceId, s.agent, s.message]);
      return { id: `term-${ran.length}` };
    },
    onRun: (s, last) => told.push([s.message, last.state]),
  });
  assert.throws(
    () => schedules.add('gone', { message: 'x', agent: 'claude', when: { kind: 'daily', at: '09:00' } }),
    /no longer on this computer/,
  );
  const morning = schedules.add('site', { message: 'Read what changed on main', agent: 'claude', when: { kind: 'weekdays', at: '09:00' } });
  const often = schedules.add('shop', { message: 'Look at the queue', agent: 'codex', when: { kind: 'hours', every: 2 } });
  assert.equal(morning.words, 'Every weekday at 09:00');
  assert.equal(morning.next, at(2026, 12, 22, 9, 0).toISOString());
  assert.equal(often.next, at(2026, 12, 22, 10, 0).toISOString());
  assert.deepEqual(
    schedules.list('site').map((s) => s.message),
    ['Read what changed on main'],
    'a folder sees its own',
  );

  // not yet
  assert.equal(await schedules.tick(), 0);
  assert.deepEqual(ran, []);

  // 09:00:20: the morning one runs, once, and its next time is tomorrow
  clock = at(2026, 12, 22, 9, 0);
  clock.setSeconds(20);
  assert.equal(await schedules.tick(), 1);
  assert.equal(await schedules.tick(), 0, 'the same minute does not run it again');
  assert.deepEqual(ran, [['site', 'claude', 'Read what changed on main']]);
  const [after] = schedules.list('site');
  assert.equal(after.next, at(2026, 12, 23, 9, 0).toISOString());
  assert.deepEqual(after.last, { at: clock.toISOString(), state: 'started', terminal: 'term-1' });
  assert.deepEqual(told, [['Read what changed on main', 'started']]);

  // the app was closed for a day and a half: neither is run for the times it missed, and both say so
  clock = at(2026, 12, 24, 0, 30);
  assert.equal(await schedules.tick(), 2);
  assert.equal(ran.length, 1);
  assert.equal(schedules.list('site')[0].last.state, 'missed');
  assert.equal(schedules.list('site')[0].next, at(2026, 12, 24, 9, 0).toISOString());
  assert.equal(schedules.list('shop')[0].next, at(2026, 12, 24, 2, 30).toISOString());

  // closed for twenty minutes over the morning's time: that one is run on opening (the other is hours late again)
  clock = at(2026, 12, 24, 9, 20);
  assert.equal(await schedules.tick(), 2);
  assert.deepEqual(ran[1], ['site', 'claude', 'Read what changed on main']);
  assert.equal(ran.length, 2);
  assert.equal(schedules.list('shop')[0].last.state, 'missed');

  // a tool that cannot start (not installed any more) is said, and the schedule stays for its next time
  fail = 'Codex is not installed on this computer.';
  clock = at(2026, 12, 24, 9, 21);
  const tried = await schedules.runNow(often.id);
  assert.deepEqual(tried.last, { at: clock.toISOString(), state: 'failed', why: fail });
  assert.equal(tried.next, at(2026, 12, 24, 11, 20).toISOString(), 'run by hand: its times are as they were');
  fail = null;

  // turned off: its time passes and nothing runs; turned on again it counts from now
  schedules.turn(morning.id, false);
  clock = at(2026, 12, 25, 9, 0);
  await schedules.tick();
  assert.equal(ran.filter((r) => r[0] === 'site').length, 2);
  assert.equal(schedules.turn(morning.id, true).next, at(2026, 12, 28, 9, 0).toISOString(), 'Friday 09:00 has passed: Monday');

  // a folder that is gone: nothing starts, and removing a folder takes its schedules along
  folders.delete('shop');
  clock = at(2026, 12, 25, 11, 10);
  const before = ran.length;
  await schedules.tick();
  assert.equal(ran.length, before);
  assert.match(schedules.list('shop')[0].last.why, /no longer on this computer/);
  schedules.forget('shop');
  assert.deepEqual(schedules.list('shop'), []);
  schedules.remove(morning.id);
  assert.deepEqual(schedules.list('site'), []);
  await assert.rejects(schedules.runNow(morning.id), /no longer there/);
});
