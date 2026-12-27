'use strict';

/**
 * needs.test.js — the tasks of a person's Orkosi products that wait for the person, without Electron and without
 * Orkosi: which rows are taken for one, what a person may answer, and what is said of the answer.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createNeeds, needOf, needsOf, optionsOf } = require('../src/main/needs');
const { createApi } = require('../src/main/api');

const row = (more) => ({ id: 7, title: 'A photo for the home page', status: 'waiting_for_user', product_slug: 'harbor-cafe', ...more });

test('a task that waits: what it asks, its choices, and what kind of answer moves it', () => {
  assert.deepEqual(
    needOf(
      row({
        waiting_for_user_question: ' Which photo?\r\nThe harbor, or the counter.\x1b[2J ',
        waiting_for_user_options: '[{"id":"a","label":"The harbor"},{"id":"b"},{"label":"no id"},null]',
      }),
    ),
    {
      id: 7,
      title: 'A photo for the home page',
      product: 'harbor-cafe',
      status: 'waiting_for_user',
      kind: 'question',
      question: 'Which photo?\nThe harbor, or the counter.[2J',
      options: [
        { id: 'a', label: 'The harbor' },
        { id: 'b', label: 'b' },
      ],
      credits: null,
    },
  );
  assert.deepEqual(optionsOf([{ id: 'x', label: 'X' }]), [{ id: 'x', label: 'X' }]);
  assert.deepEqual(optionsOf('not json'), []);
  // the shape the service sends ([{ id, label, recommended, free_text }], a description when it has one): the
  // marks stay, so the window can draw the recommended answer and keep the words box for a choice that asks
  // for them; anything else on an option is left behind
  assert.deepEqual(
    optionsOf([
      {
        id: 'use_checklist',
        label: 'Keep the firm rule (recommended)',
        recommended: true,
        description: ' What the build would do.\n',
        weight: 3,
      },
      { id: 'change_request', label: 'Tell me exactly what you mean', free_text: true },
      { id: 'stop', label: 'Stop', recommended: false, free_text: 'yes', description: '' },
    ]),
    [
      { id: 'use_checklist', label: 'Keep the firm rule (recommended)', recommended: true, description: 'What the build would do.' },
      { id: 'change_request', label: 'Tell me exactly what you mean', free_text: true },
      { id: 'stop', label: 'Stop' },
    ],
  );
  // work that waits for a yes has no choices; a blocked reason is what it says when it has no question
  const yes = needOf(
    row({
      id: '8',
      status: 'pending_approval',
      blocked_reason: 'Sends an e-mail to 420 people.',
      waiting_for_user_options: [{ id: 'a', label: 'A' }],
    }),
  );
  assert.deepEqual([yes.id, yes.kind, yes.question, yes.options], [8, 'approval', 'Sends an e-mail to 420 people.', []]);
  // one that waits for a payment or a limit is said, with what it needs, and never offered an answer
  assert.deepEqual(
    [needOf(row({ held_for_credits: true, needed_credits: 12 })).kind, needOf(row({ held_for_credits: true, needed_credits: 12 })).credits],
    ['credits', 12],
  );
  assert.equal(needOf(row({ budget_hold: { limit: 5 } })).kind, 'budget');
  // not one of them: another state, a task its owner builds with their own tool, a row with no number
  assert.equal(needOf(row({ status: 'in_progress' })), null);
  assert.equal(needOf(row({ status: 'on_hold' })), null);
  assert.equal(needOf(row({ built_by: { state: 'with_you', tool: 'Claude Code' } })), null);
  assert.equal(needOf(row({ id: 'x' })), null);
  assert.equal(needOf(null), null);
  assert.deepEqual(
    needsOf([row({}), row({}), row({ id: 9 }), row({ id: 10, status: 'done' })]).map((n) => n.id),
    [7, 9],
    'each task once',
  );
});

test('asked once a minute: a task that newly waits is news once, and one that asks again is news again', async () => {
  let rows = [];
  const asked = [];
  let connected = true;
  const api = {
    listTasks: async (q) => {
      asked.push(q.status);
      return rows.filter((r) => r.status === q.status);
    },
    decide: async () => ({}),
  };
  const changes = [];
  const needs = createNeeds({
    api,
    connected: () => connected,
    onChange: (c) => changes.push({ ids: c.needs.map((n) => n.id), fresh: c.fresh.map((n) => n.id) }),
  });

  // what waits when the app opens is listed, not announced: the person did not just miss it
  rows = [row({ waiting_for_user_question: 'Blue or green?' })];
  assert.deepEqual(
    (await needs.look()).map((n) => n.id),
    [7],
  );
  assert.deepEqual(asked, ['waiting_for_user', 'pending_approval']);
  assert.deepEqual(changes, [{ ids: [7], fresh: [] }]);
  // nothing new: nothing is said
  await needs.look();
  assert.equal(changes.length, 1);
  // another task starts to wait: news
  rows.push(row({ id: 8, status: 'pending_approval' }));
  await needs.look();
  assert.deepEqual(changes[1], { ids: [7, 8], fresh: [8] });
  // the first asks something else: news again
  rows[0] = row({ waiting_for_user_question: 'Which shade of green?' });
  await needs.look();
  assert.deepEqual(changes[2], { ids: [7, 8], fresh: [7] });
  // answered elsewhere: gone from the list, and no news
  rows = [rows[1]];
  await needs.look();
  assert.deepEqual(changes[3], { ids: [8], fresh: [] });
  // Orkosi cannot be reached: what was known stays
  api.listTasks = async () => {
    throw new Error('offline');
  };
  assert.deepEqual(
    (await needs.look()).map((n) => n.id),
    [8],
  );
  assert.equal(changes.length, 4);
  // the computer is disconnected: nothing waits here any more, and connecting again announces nothing old
  connected = false;
  assert.deepEqual(await needs.look(), []);
  assert.deepEqual(changes[4], { ids: [], fresh: [] });
});

test('the answer: a choice of the task, words, or both; a yes or a no; and what Orkosi says when nothing moved', async () => {
  const sent = [];
  let answer = { status: 'todo', resumed: true };
  const rows = [
    row({ waiting_for_user_question: 'Which photo?', waiting_for_user_options: [{ id: 'harbor', label: 'The harbor at dawn' }] }),
    row({ id: 8, status: 'pending_approval' }),
    row({ id: 9, held_for_credits: true, needed_credits: 12 }),
  ];
  const api = {
    listTasks: async (q) => rows.filter((r) => r.status === q.status),
    decide: async (id, body) => {
      sent.push([id, body]);
      return answer;
    },
  };
  const needs = createNeeds({ api, connected: () => true, onChange: () => {} });
  await needs.look();

  assert.deepEqual(await needs.decide(7, { decision: 'answer', option: 'harbor' }), { status: 'todo', moved: true, said: null });
  assert.deepEqual(sent.at(-1), [7, { decision: 'answer', option_id: 'harbor', answer: 'The harbor at dawn' }]);
  // a task that moved waits no more: it leaves the list at once, before Orkosi is asked again
  assert.deepEqual(
    needs.list().map((n) => n.id),
    [9, 8],
  );
  // (this stand-in never moves a task: asked again, it lists them all as before)
  await needs.look();
  await needs.decide('7', { decision: 'answer', option: 'harbor', answer: '  but lighter\x07 ' });
  assert.deepEqual(sent.at(-1)[1], { decision: 'answer', option_id: 'harbor', answer: 'The harbor at dawn: but lighter' });
  await needs.look();
  await needs.decide(7, { decision: 'answer', answer: 'Neither: use the terrace.' });
  assert.deepEqual(sent.at(-1)[1], { decision: 'answer', answer: 'Neither: use the terrace.' });
  await needs.look();
  // a choice in front of long words is cut as a whole to what Orkosi takes
  await needs.decide(7, { decision: 'answer', option: 'harbor', answer: 'x'.repeat(4000) });
  assert.equal(sent.at(-1)[1].answer.length, 4000);
  assert.equal(sent.at(-1)[1].answer.startsWith('The harbor at dawn: xxx'), true);
  await needs.look();
  // a choice the task does not offer is not sent as one
  await assert.rejects(needs.decide(7, { decision: 'answer', option: 'made-up' }), /Write an answer, or choose one/);
  await assert.rejects(needs.decide(7, { decision: 'answer', answer: '   ' }), /Write an answer, or choose one/);
  await assert.rejects(needs.decide(7, { decision: 'delete' }), /not an answer a task takes/);
  await assert.rejects(needs.decide(99, { decision: 'approve' }), /no longer waits for you/);
  await assert.rejects(needs.decide(8, { decision: 'answer', answer: 'yes' }), /does not wait for an answer in words/);

  answer = { status: 'todo' };
  assert.deepEqual(await needs.decide(8, { decision: 'approve', note: ' go\nahead ' }), { status: 'todo', moved: true, said: null });
  assert.deepEqual(sent.at(-1), [8, { decision: 'approve', note: 'go ahead' }]);
  await needs.look();
  answer = { status: 'cancelled', cancelled: true };
  assert.deepEqual(await needs.decide(8, { decision: 'reject' }), { status: 'cancelled', moved: true, said: null });
  assert.deepEqual(sent.at(-1), [8, { decision: 'reject' }]);
  await needs.look();

  // Orkosi took the words and moved nothing: its reason is what the person reads
  answer = { status: 'waiting_for_user', resumed: false, refused: true, reason: 'This task waits for credits, not for an answer.' };
  assert.deepEqual(await needs.decide(9, { decision: 'approve' }), {
    status: 'waiting_for_user',
    moved: false,
    said: 'This task waits for credits, not for an answer.',
  });
  // an answer that was kept as a comment and did not start the task again
  answer = { status: 'waiting_for_user', resumed: false, comment_id: 4 };
  assert.deepEqual(await needs.decide(7, { decision: 'answer', answer: 'hm' }), { status: 'waiting_for_user', moved: false, said: null });

  assert.equal(
    needs.list().some((n) => n.id === 7),
    true,
    'a task that did not move still waits',
  );

  // a list Orkosi was asked for before an answer is not shown after it: it is asked for anew
  let release = null;
  let hang = false;
  let answered = false;
  const slow = {
    listTasks: async (q) => {
      const before = !answered; // what Orkosi would say at the moment it is asked
      if (hang) await new Promise((resolve) => (release = resolve));
      return rows.filter((r) => r.status === q.status && (before || r.id !== 7));
    },
    decide: async () => {
      answered = true;
      return { status: 'todo', resumed: true };
    },
  };
  const racing = createNeeds({ api: slow, connected: () => true, onChange: () => {} });
  await racing.look();
  hang = true;
  const hanging = racing.look(); // asked before the answer, answered after it
  await new Promise((resolve) => setImmediate(resolve));
  hang = false;
  await racing.decide(7, { decision: 'answer', answer: 'ok' });
  release();
  await hanging;
  assert.equal(
    racing.list().some((n) => n.id === 7),
    false,
    'the list from before the answer did not bring the task back',
  );

  // the request as Orkosi gets it
  const calls = [];
  const real = createApi({
    base: () => 'https://orkosi.test/api/v1/public',
    key: () => 'ak_test',
    fetch: async (url, init) => {
      calls.push([init.method, url, JSON.parse(init.body)]);
      return { ok: true, status: 200, text: async () => JSON.stringify({ data: { task_id: 7, status: 'todo', resumed: true } }) };
    },
  });
  assert.deepEqual(await real.decide(7, { decision: 'answer', answer: 'x' }), { task_id: 7, status: 'todo', resumed: true });
  assert.deepEqual(calls, [['POST', 'https://orkosi.test/api/v1/public/tasks/7/decide', { decision: 'answer', answer: 'x' }]]);
});

test('a late task list from the previous workspace cannot recreate its notifications after disconnect', async () => {
  let connected = true;
  const gate = Promise.withResolvers();
  const changes = [];
  const needs = createNeeds({
    api: {
      listTasks: async ({ status }) => {
        await gate.promise;
        return status === 'waiting_for_user' ? [row({ waiting_for_user_question: 'A question from the previous workspace' })] : [];
      },
    },
    connected: () => connected,
    onChange: (event) => changes.push(event),
  });
  const old = needs.look();
  connected = false;
  await needs.look();
  gate.resolve();
  await old;
  assert.deepEqual(needs.list(), []);
  assert.deepEqual(changes, []);
  await assert.rejects(needs.decide(7, { decision: 'answer', answer: 'yes' }), /no longer waits/);
});
