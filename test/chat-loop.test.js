'use strict';

/**
 * chat-loop.test.js — the loop of a chat beyond one message, run without Electron: the queue of messages written
 * while the tool works (sent one by one as turns end, held after a stop and after a restart, kept in the settings),
 * what "/" offers (the tool's own list, the folders of commands and skills read and never run), the to-do list a
 * tool call keeps, and the figures a turn of Claude Code ends with (the cost, the window its model can hold).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const { registerChatLoopIpc } = require('../src/main/chat-loop-ipc');
const { createChatQueue, MOST_MESSAGES } = require('../src/main/chat-queue');
const { listCommands, frontMatter, firstWords } = require('../src/main/slash-commands');
const { commandsOf, windowOf } = require('../src/main/direct-chat-lines');
const { itemsOf, todosOf } = require('../src/main/transcript');
const { createDirectChats } = require('../src/main/direct-chat');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-loop-')));
const tick = () => new Promise((r) => setImmediate(r));

/** A store that keeps a plain object, as the app's does. */
function memoryStore(initial = {}) {
  let data = { ...initial };
  return {
    get: (key) => data[key],
    set: (patch) => {
      data = { ...data, ...patch };
    },
    data: () => data,
  };
}

/** A queue over a pretend tool: what was sent, whether the tool is at work, what the window was told. */
function queueOf({ kept = {}, failing = false } = {}) {
  const store = memoryStore(kept);
  const sent = [];
  const busy = new Set();
  const told = [];
  let queue = null;
  queue = createChatQueue({
    store,
    send: (id, text) => {
      if (failing) return false;
      sent.push([id, text]);
      // the tool is at work the moment it is given a message, and says so (direct-chat.js: terminal:activity)
      busy.add(id);
      queue.heard({ id, activity: 'working' });
      return true;
    },
    working: (id) => busy.has(id),
    emit: (channel, payload) => told.push([channel, payload]),
    newId: (() => {
      let n = 0;
      return () => `m${(n += 1)}`;
    })(),
  });
  const done = (id) => {
    busy.delete(id);
    queue.heard({ id, activity: 'waiting', why: 'done' });
  };
  return { queue, store, sent, busy, told, done };
}

test('messages written while the tool works wait in order and go one by one as each turn ends', async () => {
  const { queue, sent, busy, done, told } = queueOf();
  busy.add('c1');
  queue.add('c1', 'second thing');
  queue.add('c1', '  third thing  ');
  assert.deepEqual(
    queue.list('c1').list.map((m) => m.text),
    ['second thing', '  third thing  '],
  );
  assert.deepEqual(sent, [], 'nothing goes while the tool works');
  assert.equal(told.at(-1)[0], 'chat:queue');
  done('c1');
  await tick();
  assert.deepEqual(sent, [['c1', 'second thing']]);
  assert.deepEqual(
    queue.list('c1').list.map((m) => m.text),
    ['  third thing  '],
  );
  // the tool is at work again: the second waits for the next end of turn
  queue.heard({ id: 'c1', activity: 'waiting', why: 'done' });
  await tick();
  assert.equal(sent.length, 1, 'the tool is busy with the first: nothing more goes');
  done('c1');
  await tick();
  assert.deepEqual(sent.at(-1), ['c1', '  third thing  ']);
  assert.deepEqual(queue.list('c1').list, []);
});

test('a message added while the tool is at rest goes at once; an empty one or too many are refused', async () => {
  const { queue, sent } = queueOf();
  queue.add('c1', 'now');
  await tick();
  assert.deepEqual(sent, [['c1', 'now']]);
  assert.throws(() => queue.add('c1', '   '), /Write something/);
  const { queue: full, busy } = queueOf();
  busy.add('c2');
  for (let i = 0; i < MOST_MESSAGES; i += 1) full.add('c2', `m ${i}`);
  assert.throws(() => full.add('c2', 'one more'), /at most/);
});

test('a queued message can be changed, moved and removed; one already sent cannot', async () => {
  const { queue, busy, done, sent } = queueOf();
  busy.add('c1');
  const a = queue.add('c1', 'a').list[0];
  const b = queue.add('c1', 'b').list[1];
  queue.add('c1', 'c');
  queue.edit('c1', b.id, 'b, changed');
  assert.throws(() => queue.edit('c1', b.id, ''), /cannot be empty/);
  queue.move('c1', b.id, -1);
  assert.deepEqual(
    queue.list('c1').list.map((m) => m.text),
    ['b, changed', 'a', 'c'],
  );
  queue.move('c1', b.id, -1); // already first: stays
  assert.equal(queue.list('c1').list[0].text, 'b, changed');
  queue.remove('c1', a.id);
  assert.deepEqual(
    queue.list('c1').list.map((m) => m.text),
    ['b, changed', 'c'],
  );
  done('c1');
  await tick();
  assert.deepEqual(sent, [['c1', 'b, changed']]);
  assert.throws(() => queue.edit('c1', b.id, 'late'), /already sent/);
  assert.rejects(queue.sendNow('c1', b.id), /already sent/);
});

test('"send now" puts a message first; while the tool works it waits for the stop the caller makes', async () => {
  const { queue, busy, done, sent } = queueOf();
  busy.add('c1');
  queue.add('c1', 'a');
  const b = queue.add('c1', 'b').list[1];
  const got = await queue.sendNow('c1', b.id);
  assert.equal(got.sent, false, 'the tool is at work: not sent by the queue itself');
  assert.deepEqual(
    got.queue.list.map((m) => m.text),
    ['b', 'a'],
  );
  done('c1'); // the caller stopped the tool: its turn ended
  await tick();
  assert.deepEqual(sent, [['c1', 'b']]);
  // at rest: sent at once
  const { queue: q2, sent: s2, busy: b2 } = queueOf();
  b2.add('c2');
  const x = q2.add('c2', 'x').list[0];
  b2.delete('c2');
  assert.equal((await q2.sendNow('c2', x.id)).sent, true);
  assert.deepEqual(s2, [['c2', 'x']]);
});

test('a stop by the person holds the queue; the person releases it; a restart holds what was kept', async () => {
  const { queue, busy, done, sent, store } = queueOf();
  busy.add('c1');
  queue.add('c1', 'later');
  queue.hold('c1');
  assert.equal(queue.list('c1').held, 'stopped');
  done('c1');
  await tick();
  assert.deepEqual(sent, [], 'held: the end of the turn sends nothing');
  await queue.release('c1');
  assert.deepEqual(sent, [['c1', 'later']]);
  assert.equal(queue.list('c1').held, null);
  // kept in the settings, and what is kept waits for the person when the app opens again
  busy.add('c1');
  queue.add('c1', 'kept one');
  const kept = store.data().chatQueues;
  assert.equal(kept.c1.list[0].text, 'kept one');
  const again = queueOf({ kept: { chatQueues: kept } });
  assert.equal(again.queue.list('c1').held, 'restart');
  again.done('c1');
  await tick();
  assert.deepEqual(again.sent, []);
  await again.queue.release('c1');
  assert.deepEqual(again.sent, [['c1', 'kept one']]);
  // a message the tool could not take stays, and the queue says so
  const broken = queueOf({ failing: true });
  broken.queue.add('c3', 'x');
  await tick();
  assert.equal(broken.queue.list('c3').held, 'failed');
  assert.equal(broken.queue.list('c3').list.length, 1);
});

test('a tool that waits for an answer is still in its turn; queues of chats that are gone are dropped', async () => {
  const { queue, busy, sent } = queueOf();
  busy.add('c1');
  queue.add('c1', 'a');
  busy.delete('c1');
  queue.heard({ id: 'c1', activity: 'waiting', why: 'asks' });
  await tick();
  assert.deepEqual(sent, [], 'a question of the tool is not the end of its turn');
  queue.heard({ id: 'c1', activity: 'idle' });
  await tick();
  assert.deepEqual(sent, [['c1', 'a']]);
  busy.add('c9');
  queue.add('c9', 'orphan');
  queue.sweep(['c1']);
  assert.deepEqual(queue.list('c9').list, []);
  queue.forget('c1');
  assert.deepEqual(queue.list('c1').list, []);
});

test('a pending checkpoint respects edits, cancellation and repeated send requests through chat IPC', async () => {
  for (const op of ['edit', 'remove', 'send-now', 'hold', 'release', 'forget', 'busy', 'asks', 'move']) {
    const commands = new Map();
    const sent = [];
    const gate = Promise.withResolvers();
    let working = true;
    let asks = false;
    let checkpoints = 0;
    const ctx = {
      beforeMessage: () => {
        checkpoints += 1;
        return gate.promise;
      },
    };
    registerChatLoopIpc({
      ctx,
      workspaces: { list: () => [{ id: 'w' }] },
      handle: (name, fn) => commands.set(name, fn),
      store: memoryStore(),
      direct: { has: () => false, list: () => [] },
      terminals: {
        list: () => [{ id: 'c', workspaceId: 'w', activity: working ? 'working' : asks ? 'waiting' : 'idle', why: asks ? 'asks' : null }],
        say: (id, text) => {
          sent.push(text);
          return true;
        },
      },
    });
    const invoke = (op, more = {}) => commands.get('chat:queue')({ id: 'c', op, ...more });
    const {
      list: [entry],
    } = await invoke('add', { text: 'first' });
    if (op === 'move') await invoke('add', { text: 'second' });
    working = false;
    ctx.chatQueue.heard({ id: 'c', activity: 'idle' });
    await tick();
    assert.equal(checkpoints, 1);
    let response;
    if (op === 'forget') ctx.chatQueue.forget('c');
    else if (op === 'busy') working = true;
    else if (op === 'asks') asks = true;
    else response = invoke(op, { messageId: entry.id, text: 'edited', by: 1 });
    gate.resolve();
    await response;
    await tick();
    assert.equal(checkpoints, 1, op);
    const expected = { edit: ['edited'], 'send-now': ['first'], release: ['first'], move: ['second'] };
    assert.deepEqual(sent, expected[op] || [], op);
    assert.deepEqual(
      (await invoke('list')).list.map((m) => m.text),
      ['move', 'hold', 'busy', 'asks'].includes(op) ? ['first'] : [],
      op,
    );
  }
});

test('a message handed to a slow tool cannot be recalled or duplicated before acknowledgment', async () => {
  const gate = Promise.withResolvers();
  let calls = 0;
  const queue = createChatQueue({
    store: memoryStore(),
    working: () => false,
    emit: () => {},
    send: () => {
      calls += 1;
      return gate.promise;
    },
  });
  const first = queue.add('c', 'message').list[0];
  const next = queue.add('c', 'next').list[1];
  await tick();
  const again = queue.sendNow('c', first.id);
  assert.throws(() => queue.remove('c', first.id), /already being sent/);
  assert.throws(() => queue.edit('c', first.id, 'late'), /already being sent/);
  assert.throws(() => queue.move('c', next.id, -1), /already being sent/);
  gate.resolve(true);
  assert.equal((await again).sent, true);
  assert.equal(calls, 1);
  assert.deepEqual(queue.list('c').list, [next]);
});

test('the front matter of a command or skill file: name, description and argument hint, quoted or folded', () => {
  assert.deepEqual(frontMatter('---\ndescription: Deploy the site\nargument-hint: "<environment>"\n---\n# Deploy\n'), {
    name: '',
    description: 'Deploy the site',
    hint: '<environment>',
  });
  assert.deepEqual(frontMatter("---\nname: tidy\ndescription: >\n  Tidy the\n  folder\nargument_hint: '[path]'\n---\n"), {
    name: 'tidy',
    description: 'Tidy the folder',
    hint: '[path]',
  });
  assert.deepEqual(frontMatter('# No front matter\n'), { name: '', description: '', hint: '' });
  assert.deepEqual(frontMatter('---\nunfinished: yes\n'), { name: '', description: '', hint: '' });
  assert.equal(firstWords('---\ndescription: x\n---\n\n# Title\nThe first real line.\n'), 'The first real line.');
  assert.equal(firstWords('# Only a title\n'), 'Only a title');
});

test('"/" lists the tool’s own commands, then the folder’s and the person’s commands and skills; a tool without any lists nothing', async () => {
  const dir = tmp();
  const home = path.join(dir, 'claude-home');
  const cwd = path.join(dir, 'site');
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  write(
    path.join(cwd, '.claude', 'commands', 'deploy.md'),
    '---\ndescription: Deploy the site\nargument-hint: <environment>\n---\nDo it.\n',
  );
  write(path.join(cwd, '.claude', 'commands', 'frontend', 'component.md'), 'Make a component.\n');
  write(path.join(home, 'commands', 'review.md'), '---\ndescription: Review the diff\n---\n');
  write(path.join(home, 'commands', 'deploy.md'), '---\ndescription: The person’s own deploy, shadowed by the folder’s\n---\n');
  write(path.join(home, 'skills', 'tidy', 'SKILL.md'), '---\nname: tidy\ndescription: Tidy a folder\n---\n');
  write(path.join(home, 'skills', 'broken', 'notes.md'), 'no SKILL.md here\n');
  write(path.join(cwd, '.claude', 'skills', 'ship', 'SKILL.md'), '---\ndescription: Ship it\n---\n');
  write(path.join(home, 'commands', 'bad name.md'), 'a name with a space is not a command\n');
  const env = { ORKOSI_DESKTOP_CLAUDE_HOME: home };
  const list = await listCommands({
    agent: 'claude',
    cwd,
    env,
    toolCommands: [
      { name: 'compact', description: 'Keep a summary', hint: '<instructions>' },
      { name: 'deploy' },
      { name: 'not valid name' },
    ],
  });
  assert.deepEqual(
    list.map((c) => [c.name, c.kind, c.from]),
    [
      ['compact', 'builtin', 'tool'],
      ['deploy', 'command', 'project'],
      ['frontend:component', 'command', 'project'],
      ['review', 'command', 'you'],
      ['ship', 'skill', 'project'],
      ['tidy', 'skill', 'you'],
    ],
  );
  const deploy = list.find((c) => c.name === 'deploy');
  assert.equal(deploy.description, 'Deploy the site', 'the tool named it too: the file’s words');
  assert.equal(deploy.hint, '<environment>');
  assert.equal(list.find((c) => c.name === 'frontend:component').description, 'Make a component.');
  // a tool without commands, or a folder without any: nothing
  assert.deepEqual(await listCommands({ agent: 'gemini', cwd, env }), []);
  assert.deepEqual(
    await listCommands({ agent: 'claude', cwd: path.join(dir, 'empty'), env: { ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'none') } }),
    [],
  );
  // Codex: its prompts folder
  write(path.join(dir, 'codex-home', 'prompts', 'fix.md'), '---\ndescription: Fix the failing test\n---\n');
  assert.deepEqual(
    (await listCommands({ agent: 'codex', cwd, env: { ORKOSI_DESKTOP_CODEX_HOME: path.join(dir, 'codex-home') } })).map((c) => c.name),
    ['fix'],
  );
});

test('the tool’s own command list: names from its first line, words from its first answer, nothing odd kept', () => {
  const names = commandsOf(['compact', '/clear', 'has space', 'x'.repeat(200), 42]);
  assert.deepEqual(
    names.map((c) => c.name),
    ['compact', 'clear'],
  );
  const withWords = commandsOf(
    [{ name: 'compact', description: 'Keep a summary', argumentHint: '<instructions>' }, { name: 'new' }],
    names,
  );
  assert.deepEqual(withWords, [
    { name: 'compact', description: 'Keep a summary', hint: '<instructions>' },
    { name: 'clear', description: '', hint: '' },
    { name: 'new', description: '', hint: '' },
  ]);
  assert.deepEqual(commandsOf('not a list', names), names);
});

test('how much the model can hold, from the turn’s own figures: the model in use, else the largest named', () => {
  const usage = { 'claude-x': { contextWindow: 200000, costUSD: 0.1 }, 'claude-x[1m]': { contextWindow: 1000000 } };
  assert.equal(windowOf(usage, 'claude-x'), 200000);
  assert.equal(windowOf(usage, 'other'), 1000000);
  assert.equal(windowOf({ 'claude-x': { contextWindow: 'big' } }, 'claude-x'), null);
  assert.equal(windowOf(null, 'claude-x'), null);
});

test('a tool call that keeps a to-do list carries it, in the window’s words; one that keeps none does not', () => {
  assert.deepEqual(
    todosOf({
      todos: [
        { content: 'Read  the\nhome page', status: 'completed' },
        { content: 'Add the hours', status: 'in_progress' },
        { content: 'Run the tests', status: 'pending' },
        { content: 'Odd', status: 'weird' },
        'not an item',
      ],
    }),
    [
      { text: 'Read the home page', status: 'done' },
      { text: 'Add the hours', status: 'doing' },
      { text: 'Run the tests', status: 'todo' },
      { text: 'Odd', status: 'todo' },
    ],
  );
  assert.equal(todosOf({ command: 'ls' }), null);
  assert.deepEqual(todosOf({ todos: [] }), []);
  const line = {
    type: 'assistant',
    uuid: 'u1',
    timestamp: '2026-12-25T10:00:00.000Z',
    message: {
      role: 'assistant',
      content: [{ type: 'tool_use', id: 't1', name: 'TodoWrite', input: { todos: [{ content: 'A', status: 'pending' }] } }],
    },
  };
  const [item] = itemsOf(line);
  assert.deepEqual(item.todos, [{ text: 'A', status: 'todo' }]);
  assert.equal(item.detail.text, '[ ] A');
  const [plain] = itemsOf({
    ...line,
    message: { role: 'assistant', content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'ls' } }] },
  });
  assert.equal('todos' in plain, false);
});

/** A stand-in for the tool's process, as direct-chat.test.js has it. */
function standIn() {
  const started = [];
  const spawn = (file, args) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stdout.setEncoding = () => {};
    child.stderr = new EventEmitter();
    child.stderr.setEncoding = () => {};
    child.written = [];
    child.stdin = new EventEmitter();
    child.stdin.write = (text) => child.written.push(JSON.parse(text.trim()));
    child.stdin.end = () => {};
    child.kill = () => child.emit('exit', 0);
    child.say = (line) => child.stdout.emit('data', `${JSON.stringify(line)}\n`);
    started.push({ file, args, child });
    return child;
  };
  const told = [];
  const chats = createDirectChats({ emit: (channel, payload) => told.push([channel, payload]), spawn });
  return { chats, started, told, of: (channel) => told.filter((t) => t[0] === channel).map((t) => t[1]) };
}
const START = { workspaceId: 'w1', cwd: '/tmp/site', file: '/bin/claude', env: {}, agent: 'claude', title: 'Claude Code' };

test('a turn of Claude Code ends with its cost and its window, told to the window; a new run starts the cost again', async () => {
  const { chats, started, of } = standIn();
  const { id } = chats.start(START);
  const { child } = started[0];
  const first = child.written[0];
  child.say({
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: first.request_id,
      response: { models: [], commands: [{ name: 'compact', description: 'Keep a summary', argumentHint: '<instructions>' }] },
    },
  });
  child.say({ type: 'system', subtype: 'init', model: 'claude-x', slash_commands: ['compact', 'clear'] });
  assert.deepEqual(
    chats.commandsOf(id).map((c) => [c.name, c.description, c.hint]),
    [
      ['compact', 'Keep a summary', '<instructions>'],
      ['clear', '', ''],
    ],
  );
  assert.deepEqual(chats.whereOf(id), { cwd: '/tmp/site', agent: 'claude' });
  chats.say(id, 'hello');
  child.say({
    type: 'result',
    subtype: 'success',
    is_error: false,
    total_cost_usd: 0.0246,
    usage: { input_tokens: 10 },
    modelUsage: { 'claude-x': { contextWindow: 200000 } },
  });
  await tick();
  assert.deepEqual(chats.open(id).usage, { model: 'claude-x', tokens: null, window: 200000, cost: 0.0246 });
  assert.deepEqual(of('chat:items').at(-1).usage, { model: 'claude-x', tokens: null, window: 200000, cost: 0.0246 });
  // a result without figures leaves them as they were
  child.say({ type: 'result', subtype: 'success', is_error: false });
  assert.equal(chats.open(id).usage.cost, 0.0246);
  // the program ends and is started again by the next message: the cost is that run's, so it starts over
  child.emit('exit', 0);
  chats.say(id, 'again');
  assert.equal(chats.open(id).usage.cost, null);
  assert.equal(chats.open(id).usage.window, 200000, 'the window is the model’s: it stays');
  // what the tool has no figure for is never made up
  const { chats: other, started: more } = standIn();
  const o = other.start(START);
  more[0].child.say({ type: 'result', subtype: 'success', is_error: false });
  assert.equal(other.open(o.id).usage, null);
  assert.deepEqual(other.commandsOf(o.id), []);
  assert.deepEqual(other.commandsOf('nobody'), []);
});

test('revision is required at admission and rechecked after preparation and restart', async () => {
  const store = memoryStore(),
    sent = [];
  let revision = 'first';
  const register = () => {
    const ctx = {
      beforeMessage: async () => {
        revision = 'second';
      },
    };
    let invoke;
    registerChatLoopIpc({
      ctx,
      store,
      workspaces: { list: () => [{ id: 'w', revision }] },
      direct: { has: () => false, list: () => [] },
      terminals: { list: () => [{ id: 't', workspaceId: 'w', revision: 'first', activity: 'idle' }], say: (id, text) => sent.push(text) },
      handle: (name, fn) => {
        if (name === 'chat:queue') invoke = fn;
      },
    });
    return { queue: ctx.chatQueue, invoke };
  };
  const { queue, invoke } = register();
  const item = { id: 't', op: 'add', text: '  👩🏽‍💻  ' };
  await assert.rejects(invoke(item), /task changed/);
  await assert.rejects(invoke({ ...item, revision, text: 'a'.repeat(99999) + '👩🏽‍💻' }), /Message not sent/);
  await invoke({ ...item, revision });
  await queue.kick('t');
  assert.equal(queue.list('t').held, 'stale');
  const restored = register().queue;
  assert.equal(restored.list('t').list[0].text, item.text);
  assert.equal((await restored.release('t')).held, 'stale');
  assert.deepEqual(sent, []);
});
