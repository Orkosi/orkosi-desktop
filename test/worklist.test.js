'use strict';

/**
 * worklist.test.js — what the list at the left of the app is made of, run without Electron: the lines (the work on
 * this computer and the tasks of the product in front, never one twice), the day each stands under, the word for
 * what a task that is not here is doing, and the steps before a first task is built on this computer.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/worklist.js');
const NOW = new Date(2026, 11, 22, 15, 0, 0).getTime();
const ago = (minutes) => new Date(NOW - minutes * 60 * 1000).toISOString();

test('how long ago, in the few letters a line has room for', async () => {
  const { ageOf } = await load();
  assert.equal(ageOf(ago(0.5), NOW), 'now');
  assert.equal(ageOf(ago(7), NOW), '7m');
  assert.equal(ageOf(ago(3 * 60), NOW), '3h');
  assert.equal(ageOf(NOW - 5 * 24 * 60 * 60 * 1000, NOW), '5d');
  assert.equal(ageOf(ago(90 * 24 * 60), NOW), '3mo');
  assert.equal(ageOf('', NOW), '', 'no date: nothing is said');
  assert.equal(ageOf(0, NOW), '', 'no date: nothing is said');
});

test('the lines: a task that is here or waits for its person is never listed twice', async () => {
  const { linesOf, byDay } = await load();
  const workspaces = [
    { id: '1', kind: 'task', taskId: 501, title: 'Opening hours', usedAt: ago(2) },
    { id: '2', kind: 'folder', title: 'my-site', usedAt: ago(26 * 60) },
  ];
  const tasks = [
    { id: '501', status: 'in_progress', updated_at: ago(2) }, // here: its folder is its line
    { id: '502', status: 'in_progress', updated_at: ago(10) },
    { id: '503', status: 'done', updated_at: ago(3 * 24 * 60) },
    { id: '504', status: 'waiting_for_user', updated_at: ago(20) }, // listed under "Waiting for you"
    { id: '505', status: 'cancelled', updated_at: ago(1) }, // over: no line
    { id: '506', status: 'backlog', updated_at: ago(30 * 24 * 60) },
  ];
  const { lines, hidden } = linesOf({ workspaces, tasks, waiting: [504] });
  assert.deepEqual(lines.map((l) => l.key).sort(), ['t502', 't503', 't506', 'w1', 'w2']);
  assert.equal(hidden, 0);
  assert.deepEqual(
    byDay(lines, NOW).map((day) => [day.name, day.list.map((l) => l.key)]),
    [
      ['Today', ['w1', 't502']],
      ['Yesterday', ['w2']],
      ['Last 7 days', ['t503']],
      ['Earlier', ['t506']],
    ],
  );
});

test('the lines: a task that can be taken is always listed, the others the newest first until the list is full', async () => {
  const { linesOf } = await load();
  const tasks = [
    ...Array.from({ length: 12 }, (_, i) => ({ id: String(600 + i), status: 'done', updated_at: ago(i + 1) })),
    { id: '700', status: 'fix_needed', updated_at: ago(60 * 24 * 40) },
    { id: '701', status: 'todo', updated_at: ago(60 * 24 * 50) },
  ];
  const some = linesOf({ tasks, most: 8 });
  assert.deepEqual(
    some.lines.map((l) => l.key),
    ['t700', 't701', 't600', 't601', 't602', 't603', 't604', 't605'],
  );
  assert.equal(some.hidden, 6);
  const every = linesOf({ tasks, most: 8, all: true });
  assert.equal(every.lines.length, 14);
  assert.equal(every.hidden, 0);
});

test('what a task that is not here is doing, in one word', async () => {
  const { farStateOf } = await load();
  const of = (status) => farStateOf({ status });
  assert.equal(farStateOf({ status: 'todo', output_type: 'code' }), 'ready');
  for (const output_type of ['report', 'design', 'infra', 'email', 'data', 'text']) {
    assert.equal(farStateOf({ status: 'todo', output_type }), 'idle');
  }
  assert.deepEqual(['todo', 'backlog', 'fix_needed', 'on_hold'].map(of), ['ready', 'ready', 'ready', 'ready']);
  assert.deepEqual(['in_progress', 'review', 'merging'].map(of), ['working', 'working', 'working']);
  assert.deepEqual(['waiting_for_user', 'pending_approval', 'blocked'].map(of), ['asks', 'asks', 'asks']);
  assert.deepEqual(['done', 'merged', 'failed', 'something_new'].map(of), ['done', 'done', 'failed', 'idle']);
});

test('the steps to a first task built here follow the computer as it is', async () => {
  const { stepsOf } = await load();
  const doneOf = (input) => stepsOf(input).map((s) => [s.id, s.done]);
  const claude = { id: 'claude', name: 'Claude Code', installed: true };
  // signed in, nothing else yet; the tools are still being looked for, so nothing is said to be missing
  const first = stepsOf({
    state: { signedIn: true, connected: false },
    tools: null,
    agents: [],
    products: null,
    workspaces: [],
    built: false,
  });
  assert.deepEqual(
    first.map((s) => [s.id, s.done, s.known]),
    [
      ['account', true, true],
      ['computer', false, true],
      ['tool', false, false],
      ['product', false, true],
      ['task', false, true],
    ],
  );
  // a coding tool without git cannot download the code of a product: the step stays open
  const noGit = {
    state: { signedIn: true, connected: true },
    tools: { git: null },
    agents: [claude],
    products: [{ slug: 'a' }],
    workspaces: [],
  };
  assert.deepEqual(doneOf(noGit).slice(1, 4), [
    ['computer', true],
    ['tool', false],
    ['product', true],
  ]);
  // a chat in a folder is not a task built here; a task's folder is, and so is having built one before
  const ready = { ...noGit, tools: { git: 'git version 2.50' } };
  assert.equal(doneOf({ ...ready, workspaces: [{ kind: 'folder' }] })[4][1], false);
  assert.equal(doneOf({ ...ready, workspaces: [{ kind: 'task' }] })[4][1], true);
  assert.equal(doneOf({ ...ready, built: true })[4][1], true);
});

test('the lines under who does each: you, the agents, a person, Orkosi, nobody', async () => {
  const { linesOf, whoOf, groupsOf, groupLineOf } = await load();
  const workspaces = [{ id: '1', kind: 'task', taskId: 501, title: 'Opening hours', usedAt: ago(2) }];
  const tasks = [
    { id: '501', status: 'in_progress', updated_at: ago(2), built_by: { state: 'with_you' } },
    { id: '502', status: 'in_progress', updated_at: ago(10) },
    { id: '503', status: 'done', updated_at: ago(20) },
    { id: '504', status: 'review', updated_at: ago(5) },
    { id: '505', status: 'todo', updated_at: ago(30) },
    { id: '506', status: 'backlog', updated_at: ago(40) },
    { id: '507', status: 'in_progress', updated_at: ago(50), built_by: { state: 'with_you' } }, // taken on another computer
    { id: '508', status: 'todo', updated_at: ago(60) },
    { id: '509', status: 'waiting_for_user', updated_at: ago(70) },
  ];
  const who = whoOf([
    { id: 502, assignee_actor: { id: 'ai', kind: 'agent', name: 'Nova', persona_id: 'a-1', face_key: 'mascot-1-2-3' } },
    { id: 503, assignee_actor: { id: 'ai', kind: 'agent', name: 'Nova', persona_id: 'a-1' } },
    { id: 504, assignee_actor: { id: 'ai', kind: 'agent', name: 'Left since', persona_id: 'a-9' } }, // an agent the list no longer has
    { id: 505, assigned_user_id: 78 },
    { id: 506, assignee_kind: 'none' },
    { id: 508, assignee_actor: { id: 77, kind: 'human', name: 'Ana' } }, // the person themselves
    { id: 509, assignee_kind: 'ai' }, // nobody named: Orkosi's own builder
    { id: 'not a number', assignee_kind: 'none' },
  ]);
  assert.equal(who.size, 6);
  const { lines } = linesOf({ workspaces, tasks, all: true });
  const groups = groupsOf({
    product: { name: 'Quay Books' },
    lines,
    who,
    agents: [
      { id: 'a-2', name: 'Atlas', role: 'Support agent', status: 'active' },
      { id: 'a-1', name: 'Nova', role: 'Marketing lead', status: 'active', is_primary: true },
      { id: 'a-3', name: 'Gone', status: 'archived' },
    ],
    people: [{ id: 78, name: 'Tomas' }],
    me: { id: 77 },
    workingOf: (line) => line.workspace?.id === '1',
  });
  assert.deepEqual(
    groups.map((g) => [g.kind, g.name, g.lines.map((l) => l.key), g.working]),
    [
      ['you', 'Quay Books', ['w1', 't507', 't508'], 1],
      ['agent', 'Nova', ['t502', 't503'], 1],
      ['agent', 'Atlas', [], 0],
      ['agent', 'Left since', ['t504'], 1],
      ['person', 'Tomas', ['t505'], 0],
      ['orkosi', 'Orkosi', ['t509'], 0],
      ['nobody', 'Nobody yet', ['t506'], 0],
    ],
  );
  assert.deepEqual(
    groups.map((g) => groupLineOf(g, 'Claude Code')),
    ['1 working', '1 working', 'Support agent', '1 working', 'In your workspace', '1 waits for you', 'Not given to anyone'],
  );
  // without a board (a computer connected with a key only): the work here is yours, every task is Orkosi's
  const plain = groupsOf({ lines });
  assert.deepEqual(
    plain.map((g) => [g.name, g.lines.length]),
    [
      ['Unassigned', 2],
      ['Orkosi', 7],
    ],
  );
  assert.equal(groupLineOf(plain[0], ''), 'On this computer');
});

test('what the tools used today: sent and answered per tool, the most used first, nothing when nothing was used', async () => {
  const { usedOf, dayOf } = await import('../src/renderer/src/worklist.js');
  const today = dayOf(new Date(2026, 11, 22, 15, 0).getTime());
  assert.equal(today, '2026-12-22');
  const use = {
    days: [
      {
        day: '2026-12-22',
        tools: {
          codex: { answers: 2, input: 100, output: 50, cacheWrite: 0, cacheRead: 9000 },
          claude: { answers: 5, input: 1000, output: 400, cacheWrite: 600, cacheRead: 90000 },
          gemini: { answers: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0 },
        },
      },
      { day: '2026-12-21', tools: { claude: { answers: 9, input: 9, output: 9, cacheWrite: 9, cacheRead: 9 } } },
    ],
  };
  assert.deepEqual(usedOf(use, today), [
    { tool: 'claude', tokens: 2000, answers: 5 },
    { tool: 'codex', tokens: 150, answers: 2 },
  ]);
  assert.deepEqual(usedOf(use, '2026-12-23'), []);
  assert.deepEqual(usedOf(null, today), []);
});
