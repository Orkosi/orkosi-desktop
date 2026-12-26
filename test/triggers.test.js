'use strict';

/**
 * triggers.test.js — a message a tool is started on when something happens: the first look learns what is there,
 * a new event fires once, a tool at work swallows what happens meanwhile, a pause starts over, the pace of each
 * source, and what the person wrote is kept only when it can run.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createTriggers, clean, cleanEvent, wordsOf, aboutOf, EVERY_MS } = require('../src/main/triggers');

const memory = () => {
  const kept = {};
  return { get: (k) => kept[k], set: (v) => Object.assign(kept, v) };
};
const at = (y, mo, d, h, mi, s = 0) => new Date(y, mo - 1, d, h, mi, s, 0);
const tick = () => new Promise((r) => setImmediate(r));

test('what a person wrote is kept only when it can run', () => {
  assert.deepEqual(clean({ message: '  Review it  ', agent: 'claude', event: { kind: 'pull' } }), {
    message: 'Review it',
    agent: 'claude',
    event: { kind: 'pull' },
  });
  assert.deepEqual(clean({ message: 'x', agent: 'codex', event: { kind: 'file', path: ' ./src/pages/ ' }, branch: true }), {
    message: 'x',
    agent: 'codex',
    event: { kind: 'file', path: 'src/pages' },
    branch: true,
  });
  assert.throws(() => clean({ message: ' ', agent: 'claude', event: { kind: 'pull' } }), /Write what the tool is asked/);
  assert.throws(() => clean({ message: 'x', agent: 'claude', event: { kind: 'webhook' } }), /Choose what starts it/);
  assert.throws(() => clean({ message: 'x', agent: '../sh', event: { kind: 'pull' } }), /Choose a coding tool/);
  assert.throws(() => cleanEvent({ kind: 'file', path: '../other' }), /inside this folder/);
  assert.throws(() => cleanEvent({ kind: 'file', path: 'a'.repeat(201) }), /too long/);
  assert.equal(wordsOf({ kind: 'pull' }), 'When a pull request is opened or updated');
  assert.equal(wordsOf({ kind: 'checks' }), 'When a check of this branch’s pull request fails');
  assert.equal(wordsOf({ kind: 'task' }), 'When a new task is assigned in Orkosi');
  assert.equal(wordsOf({ kind: 'file' }), 'When a file changes in this folder');
  assert.equal(wordsOf({ kind: 'file', path: 'src' }), 'When a file changes in src');
  assert.equal(
    aboutOf([
      { words: 'a.js changed.' },
      { words: 'b.js changed.' },
      { words: 'c' },
      { words: 'd' },
      { words: 'e' },
      { words: 'f' },
      { words: 'g' },
    ]),
    'a.js changed. b.js changed. c d e And 2 more.',
  );
});

/** A run of triggers over sources whose answers the test sets. */
function setUp({ clock }) {
  const answers = { pull: [], checks: [], task: [], file: [] };
  const fail = {};
  const ran = [];
  const told = [];
  const open = new Set();
  const folders = new Set(['site', 'shop']);
  const source = (kind) => async (workspaceId, event) => {
    if (fail[kind]) throw new Error(fail[kind]);
    return answers[kind].map((a) => ({ ...a, words: `${a.words} (${workspaceId}${event.path ? `/${event.path}` : ''})` }));
  };
  const triggers = createTriggers({
    store: memory(),
    now: () => clock.now,
    exists: (id) => folders.has(id),
    isOpen: (id) => open.has(id),
    sources: { pull: source('pull'), checks: source('checks'), task: source('task'), file: source('file') },
    run: async (t, message) => {
      ran.push([t.workspaceId, t.agent, message]);
      const id = `term-${ran.length}`;
      open.add(id);
      return { id };
    },
    onFire: (t, last) => told.push([t.event.kind, last.state]),
  });
  return { triggers, answers, fail, ran, told, open, folders };
}

test('the first look learns what is there, a new event fires once, and a tool at work swallows what happens', async () => {
  const clock = { now: at(2026, 12, 22, 9, 0) };
  const { triggers, answers, fail, ran, told, open, folders } = setUp({ clock });
  assert.throws(() => triggers.add('gone', { message: 'x', agent: 'claude', event: { kind: 'pull' } }), /no longer on this computer/);

  answers.pull = [{ key: '7@abc', words: 'Pull request #7 was opened' }];
  const review = triggers.add('site', { message: 'Review it', agent: 'claude', event: { kind: 'pull' } });
  assert.equal(review.words, 'When a pull request is opened or updated');
  assert.equal(review.pace, 'looks every 2 minutes');
  await tick();
  let [t] = triggers.list('site');
  assert.equal(t.looked.at, clock.now.toISOString(), 'looked as soon as it was made');
  assert.equal(t.looked.why, null);
  assert.deepEqual(ran, [], 'what was there already is not an event');
  assert.equal(t.seen, undefined, 'the keys it knows are not shown');

  // the same answer: nothing; a pull request updated (another key): the tool starts, told why
  clock.now = at(2026, 12, 22, 9, 2);
  await triggers.lookNow(review.id);
  assert.deepEqual(ran, []);
  answers.pull = [
    { key: '7@def', words: 'Pull request #7 was updated' },
    { key: '8@aaa', words: 'Pull request #8 was opened' },
  ];
  clock.now = at(2026, 12, 22, 9, 4);
  t = await triggers.lookNow(review.id);
  assert.equal(ran.length, 1);
  assert.deepEqual(ran[0], [
    'site',
    'claude',
    'Review it\n\nYou were started because: Pull request #7 was updated (site) Pull request #8 was opened (site)',
  ]);
  assert.equal(t.last.state, 'started');
  assert.equal(t.last.terminal, 'term-1');
  assert.equal(t.last.about, 'Pull request #7 was updated (site) Pull request #8 was opened (site)');
  assert.deepEqual(
    t.fires.map((f) => f.open),
    [true],
  );
  assert.deepEqual(told, [['pull', 'started']]);

  // its tool is still at work: a pull request opened now is taken as seen, and nothing new starts
  answers.pull.push({ key: '9@bbb', words: 'Pull request #9 was opened' });
  clock.now = at(2026, 12, 22, 9, 6);
  await triggers.lookNow(review.id);
  assert.equal(ran.length, 1, 'nothing new while the tool works');
  // the tool finished: the next new one fires, the one it swallowed does not
  triggers.heard({ id: 'term-1', activity: 'waiting', why: 'done' });
  assert.equal(triggers.list('site')[0].last.came, 'finished');
  await triggers.lookNow(review.id);
  assert.equal(ran.length, 1);
  answers.pull.push({ key: '10@ccc', words: 'Pull request #10 was opened' });
  t = await triggers.lookNow(review.id);
  assert.equal(ran.length, 2);
  assert.match(ran[1][2], /because: Pull request #10 was opened \(site\)$/);
  assert.equal(t.fires.length, 2);

  // a terminal that ended counts as not at work too
  open.delete('term-2');
  triggers.heard({ id: 'term-2', exitCode: 0 });
  assert.equal(triggers.list('site')[0].last.came, 'ended');

  // a source that cannot be read says why, and keeps what it knew
  fail.pull = 'gh is not signed in to GitHub on this computer (gh auth login).';
  clock.now = at(2026, 12, 22, 9, 10);
  t = await triggers.lookNow(review.id);
  assert.deepEqual(t.looked, { at: clock.now.toISOString(), why: fail.pull });
  fail.pull = null;
  await triggers.lookNow(review.id);
  assert.equal(ran.length, 2, 'the pull requests it knew are still known');

  // a tool that cannot start is said, and the event is not tried again
  answers.pull.push({ key: '11@ddd', words: 'Pull request #11 was opened' });
  const broken = createTriggers({
    store: memory(),
    now: () => clock.now,
    exists: () => true,
    sources: { pull: async () => answers.pull },
    run: async () => {
      throw new Error('Claude Code is not installed on this computer.');
    },
  });
  const other = broken.add('site', { message: 'x', agent: 'claude', event: { kind: 'pull' } });
  await tick();
  answers.pull.push({ key: '12@eee', words: 'Pull request #12 was opened' });
  const tried = await broken.lookNow(other.id);
  assert.equal(tried.last.state, 'failed');
  assert.match(tried.last.why, /not installed/);
  assert.equal((await broken.lookNow(other.id)).fires.length, 1, 'once per event, even one that could not start');

  // a folder that is gone: said, nothing starts; removing a folder takes its triggers along
  folders.delete('site');
  t = await triggers.lookNow(review.id);
  assert.match(t.looked.why, /no longer on this computer/);
  triggers.forget('site');
  assert.deepEqual(triggers.list('site'), []);
  await assert.rejects(triggers.lookNow(review.id), /no longer there/);
});

test('a pause starts over, a removed file is an event, and the tick keeps the pace of each source', async () => {
  const clock = { now: at(2026, 12, 22, 9, 0) };
  const { triggers, answers, ran } = setUp({ clock });
  answers.file = [
    { key: 'src/a.js@1:10', words: 'src/a.js changed.' },
    { key: 'src/b.js@1:10', words: 'src/b.js changed.' },
  ];
  const files = triggers.add('shop', {
    message: 'Run the tests, then finish at once',
    agent: 'codex',
    event: { kind: 'file', path: 'src' },
  });
  assert.equal(files.words, 'When a file changes in src');
  assert.equal(files.pace, 'looks every 30 seconds');
  answers.task = [{ key: '501', words: 'Task 501 was assigned.' }];
  const tasks = triggers.add('shop', { message: 'Read the task', agent: 'claude', event: { kind: 'task' } });
  await tick();
  assert.equal(triggers.list('shop').length, 2);

  // a file written, one removed: one run, told both
  answers.file = [{ key: 'src/a.js@2:12', words: 'src/a.js changed.' }];
  clock.now = at(2026, 12, 22, 9, 1);
  let t = await triggers.lookNow(files.id);
  assert.equal(ran.length, 1);
  assert.equal(t.last.about, 'src/a.js changed. (shop/src) src/b.js was removed.');
  triggers.heard({ id: 'term-1', activity: 'waiting', why: 'done' });

  // paused: nothing is looked at; turned on again, it starts from what is there then
  triggers.turn(files.id, false);
  assert.equal(triggers.list('shop').find((x) => x.id === files.id).on, false);
  answers.file = [{ key: 'src/a.js@3:14', words: 'src/a.js changed.' }];
  clock.now = at(2026, 12, 22, 9, 3);
  assert.equal(await triggers.tick(), 1, 'the task trigger alone is due');
  assert.equal(ran.length, 1);
  triggers.turn(files.id, true);
  await tick();
  assert.equal(ran.length, 1, 'what changed while it was paused is not an event');
  answers.file = [{ key: 'src/a.js@4:16', words: 'src/a.js changed.' }];
  clock.now = at(2026, 12, 22, 9, 4);
  await triggers.lookNow(files.id);
  assert.equal(ran.length, 2);
  triggers.heard({ id: 'term-2', activity: 'waiting', why: 'done' });

  // the tick: the file trigger every 30 seconds, the task one every minute; a new task fires
  assert.equal(await triggers.tick(), 1, 'a minute since the task trigger looked: it alone is due');
  assert.equal(await triggers.tick(), 0, 'both were looked at this minute');
  clock.now = new Date(clock.now.getTime() + EVERY_MS.file);
  assert.equal(await triggers.tick(), 1, 'half a minute on: the file trigger alone');
  clock.now = new Date(clock.now.getTime() + EVERY_MS.file);
  answers.task.push({ key: '502', words: 'Task 502 was assigned.' });
  assert.equal(await triggers.tick(), 2);
  assert.equal(ran.length, 3);
  assert.match(ran[2][2], /^Read the task\n\nYou were started because: Task 502 was assigned\. \(shop\)$/);
  t = triggers.list('shop').find((x) => x.id === tasks.id);
  assert.equal(t.last.terminal, 'term-3');

  // a preview says what a source reads now, or why it cannot
  assert.deepEqual(await triggers.preview('shop', { kind: 'task' }), {
    ok: true,
    words: 'When a new task is assigned in Orkosi',
    pace: 'looks every minute',
    count: 2,
  });
  const { fail } = setUp({ clock });
  fail.task = 'Connect this computer to Orkosi first.';
  await assert.rejects(triggers.preview('shop', { kind: 'nothing' }), /Choose what starts it/);

  // at most ten in a folder; removed one by one
  for (let i = 0; i < 8; i += 1) triggers.add('shop', { message: `m${i}`, agent: 'claude', event: { kind: 'pull' } });
  assert.throws(() => triggers.add('shop', { message: 'one more', agent: 'claude', event: { kind: 'pull' } }), /10 triggers at most/);
  triggers.remove(files.id);
  assert.equal(triggers.list('shop').length, 9);
});

test('what it knows is kept on the disk, so an app opened again fires on nothing it saw before', async () => {
  const clock = { now: at(2026, 12, 22, 9, 0) };
  const store = memory();
  const answers = [{ key: '7@abc', words: 'Pull request #7 was opened' }];
  const make = (ran) =>
    createTriggers({
      store,
      now: () => clock.now,
      exists: () => true,
      sources: { pull: async () => answers },
      run: async () => {
        ran.push(1);
        return { id: 'term' };
      },
    });
  const before = [];
  const first = make(before);
  const made = first.add('site', { message: 'Review it', agent: 'claude', event: { kind: 'pull' } });
  await tick();
  assert.deepEqual(store.get('triggers')[0].seen, ['7@abc']);

  // the app opened again: the same trigger, from the disk; the pull request it knew is no event, a new one is
  const after = [];
  const second = make(after);
  await second.lookNow(made.id);
  assert.deepEqual(after, []);
  answers.push({ key: '8@def', words: 'Pull request #8 was opened' });
  await second.lookNow(made.id);
  assert.deepEqual(after, [1]);

  // more keys than are kept on the disk (a folder of many files): none are, and an app opened again learns them anew
  for (let i = 0; i < 400; i += 1) answers.push({ key: `f${i}@1`, words: `f${i} changed.` });
  await second.lookNow(made.id);
  assert.equal(store.get('triggers')[0].seen, null, 'a part of the set would make the rest look new');
  const third = [];
  await make(third).lookNow(made.id);
  assert.deepEqual(third, [], 'learnt again, nothing fired');
});
