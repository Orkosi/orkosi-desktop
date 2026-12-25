'use strict';

/**
 * chat-marks-ui.test.js — the rules of the pinned and named chats as the window applies them (renderer/chat-marks.js),
 * without React: which lines stand in the "Pinned" group and in what order, the name something goes by, the words
 * of a fork, the pins of tasks that are over, and the branch a fork gets.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/chat-marks.js');

test('the pinned lines stand in the person’s order; a pin without a line shows nothing', async () => {
  const { splitPinned, lineKey } = await load();
  const lines = [
    { key: 'w1', workspace: { id: '1' } },
    { key: 't501', task: { id: 501 } },
    { key: 'w2', workspace: { id: 'folder:/a b/é' } },
  ];
  assert.equal(lineKey(lines[2]), 'wfolder:/a b/é');
  assert.equal(lineKey(lines[1]), 't501');
  const { pinned, rest } = splitPinned(lines, ['t501', 'wgone', 'w1', 't501']);
  assert.deepEqual(
    pinned.map((l) => l.key),
    ['t501', 'w1'],
    'in pin order, a ghost left out, a repeated pin once',
  );
  assert.deepEqual(
    rest.map((l) => l.key),
    ['w2'],
  );
  assert.deepEqual(splitPinned([], ['w1']), { pinned: [], rest: [] });
  assert.deepEqual(splitPinned(lines, []).rest.length, 3);
  assert.deepEqual(splitPinned(lines).pinned, [], 'no pins at all');
});

test('the name something goes by: the person’s, else a fork’s automatic one, else what the tool calls it', async () => {
  const { shownName, forkWords } = await load();
  const names = { 's:claude:abc12345': 'Shop work' };
  const forks = { 's:claude:def12345': { from: 's:claude:abc12345', fromName: 'Opening hours' }, 's:claude:ghi12345': { from: 'x' } };
  assert.equal(shownName({ key: 's:claude:abc12345', names, forks, fallback: 'first words' }), 'Shop work');
  assert.equal(shownName({ key: 's:claude:def12345', names, forks, fallback: 'first words' }), 'Opening hours · fork');
  assert.equal(shownName({ key: 's:claude:ghi12345', names, forks, fallback: 'first words' }), 'A conversation · fork');
  assert.equal(shownName({ key: 's:claude:zzz12345', names, forks, fallback: 'first words' }), 'first words');
  assert.equal(shownName({ key: 'w1', fallback: 'my-site' }), 'my-site', 'nothing kept at all');
  assert.equal(forkWords(forks['s:claude:def12345']), 'from Opening hours');
  assert.equal(forkWords(forks['s:claude:ghi12345']), 'from another conversation');
  assert.equal(forkWords(null), '');
});

test('a pinned task that is over leaves the pinned group; one still going, or unknown, stays', async () => {
  const { stalePins } = await load();
  const tasks = [
    { id: 1, status: 'done' },
    { id: '2', status: 'in_progress' },
    { id: 3, status: 'archived' },
    { id: 4, status: 'failed' },
  ];
  assert.deepEqual(stalePins(['t1', 't2', 't3', 't4', 't9', 'w1'], tasks), ['t1', 't3', 't4']);
  assert.deepEqual(stalePins([], tasks), []);
  assert.deepEqual(stalePins(['t1'], []), [], 'nothing known about the tasks yet: nothing is dropped');
});

test('a fork’s branch is named after the conversation, in the letters a branch takes, and never empty', async () => {
  const { forkBranchName, cleanName, nameMatches } = await load();
  const at = new Date(2026, 11, 25, 9, 7).getTime();
  assert.equal(forkBranchName('Opening hours', at), 'fork/opening-hours-1225-0907');
  assert.equal(forkBranchName('  Café   do   Zé!!  ', at), 'fork/café-do-zé-1225-0907');
  assert.equal(forkBranchName('', at), 'fork/chat-1225-0907');
  assert.equal(forkBranchName('x'.repeat(200), at), `fork/${'x'.repeat(40)}-1225-0907`);
  assert.match(forkBranchName('a---b', at), /^fork\/a-b-/);
  assert.equal(cleanName('  Shop\n\twork\u0007  '), 'Shop work');
  assert.equal(cleanName(null), '');
  assert.equal(cleanName('y'.repeat(300)).length, 120);
  assert.equal(nameMatches('Shop work', ['shop', 'wo']), true);
  assert.equal(nameMatches('Shop work', ['shop', 'x']), false);
  assert.equal(nameMatches('', ['a']), false);
});
