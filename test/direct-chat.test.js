'use strict';

/**
 * direct-chat.test.js — a conversation with Claude Code without a terminal: the program is a stand-in that records
 * what it is given and says what the test makes it say, in the lines of the real tool (read from Claude Code 2.1.354).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createDirectChats, argsOf, envOf, askOf, topicOf, notSignedIn, modeOf, modelsOf, effortOf } = require('../src/main/direct-chat');

/** A stand-in for the tool's process: what was written to it, and a way to make it say a line. */
function standIn() {
  const started = [];
  const spawn = (file, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stdout.setEncoding = () => {};
    child.stderr = new EventEmitter();
    child.stderr.setEncoding = () => {};
    child.written = [];
    child.stdin = new EventEmitter();
    child.stdin.write = (text) =>
      child.written.push(
        ...text
          .trim()
          .split('\n')
          .map((l) => JSON.parse(l)),
      );
    child.stdin.end = () => child.emit('exit', 0);
    child.kill = () => child.emit('exit', null);
    child.says = (...lines) => child.stdout.emit('data', lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
    started.push({ file, args, options, child });
    return child;
  };
  const told = [];
  let n = 0;
  const chats = createDirectChats({
    emit: (channel, payload) => told.push([channel, payload]),
    spawn,
    newId: () => `id-${(n += 1)}`,
    now: () => '2026-12-22T10:00:00.000Z',
  });
  const of = (channel) => told.filter(([c]) => c === channel).map(([, p]) => p);
  return { chats, started, told, of };
}
const START = {
  workspaceId: 'w1',
  cwd: '/work/site',
  file: '/bin/claude',
  env: { PATH: '/bin', ANTHROPIC_API_KEY: 'k', CLAUDECODE: '1' },
  agent: 'claude',
  title: 'Claude Code',
};
const assistant = (uuid, content, more = {}) => ({
  type: 'assistant',
  uuid,
  session_id: 's',
  parent_tool_use_id: null,
  message: { role: 'assistant', model: 'claude-x', content, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 985 } },
  ...more,
});

test('a direct answer and its successful result corroborate the model, not the chosen or initial model', async () => {
  let head = 'a'.repeat(40);
  const answers = require('../src/main/local-answer').localAnswers({ run: async ([cmd]) => (cmd === 'status' ? '' : head) });
  const ws = { id: START.workspaceId, taskId: 7, dir: START.cwd, agent: START.agent };
  await answers.take(ws, {
    task_id: 7,
    built_by: { builder: 'own_tool', tool: 'Claude Code', rounds: 0, state: 'with_you', taken_at: '2026-12-26T14:00:00Z' },
  });
  const { chats, started } = standIn();
  const chat = chats.start({ ...START, answers, model: 'requested', sessionId: 'session-123' });
  const child = started[0].child;
  const session_id = 'session-123';
  child.says({ type: 'system', subtype: 'init', model: 'initial', session_id });
  chats.say(chat.id, 'Help');
  head = 'b'.repeat(40);
  const model = 'claude-opus-4-6';
  child.says({ type: 'assistant', session_id, message: { role: 'assistant', model, content: [{ type: 'text', text: 'Done' }] } });
  assert.equal(await answers.report(ws), undefined);
  child.says({ type: 'result', session_id, subtype: 'success', is_error: false, modelUsage: { [model]: { outputTokens: 20 } } });
  assert.equal((await answers.report(ws)).label, 'Claude Opus 4.6');
  chats.close(chat.id);
});

test('the program is started as the person’s own tool, with its own sign-in', () => {
  const { chats, started } = standIn();
  const made = chats.start({ ...START, mode: 'edits', mcpConfig: '/data/mcp.json' });
  assert.deepEqual(
    [made.kind, made.agent, made.direct, made.chat, made.running, made.mode],
    ['agent', 'claude', true, true, true, 'edits'],
  );
  const [{ file, args, options, child }] = started;
  assert.equal(file, '/bin/claude');
  assert.equal(options.cwd, '/work/site');
  assert.deepEqual(args, [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--input-format',
    'stream-json',
    '--include-partial-messages',
    '--replay-user-messages',
    '--permission-prompt-tool=stdio',
    '--permission-mode',
    'acceptEdits',
    '--mcp-config',
    '/data/mcp.json',
    '--session-id',
    made.session,
  ]);
  // the person's own sign-in settings stay as in a terminal; the marks of another session are not handed on
  assert.equal(options.env.ANTHROPIC_API_KEY, 'k');
  assert.equal(options.env.CLAUDECODE, undefined);
  assert.equal(options.env.PATH, '/bin');
  assert.equal(options.env.CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS, '1');
  // the first line the tool waits for
  assert.equal(child.written[0].type, 'control_request');
  assert.equal(child.written[0].request.subtype, 'initialize');
  // no mode this app does not offer reaches the tool
  assert.equal(modeOf('bypassPermissions'), 'ask');
  assert.ok(!argsOf({ sessionId: 'x', mode: 'bypassPermissions' }).includes('bypassPermissions'));
  assert.deepEqual(argsOf({ sessionId: 'abc', resume: true }).slice(-2), ['--resume', 'abc']);
  assert.ok(!argsOf({ sessionId: 'x', model: 'bad model; rm' }).includes('--model'));
  assert.deepEqual(Object.keys(envOf({ A: '1', ANTHROPIC_AUTH_TOKEN: 't', CLAUDE_CODE_SESSION_ID: 'o', CLAUDE_CODE_ENTRYPOINT: 'cli' })), [
    'A',
    'ANTHROPIC_AUTH_TOKEN',
    'CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS',
  ]);
});

test('a message goes in as one line; what the tool says comes out as the chat’s items', () => {
  const { chats, started, of } = standIn();
  const { id } = chats.start(START);
  const { child } = started[0];
  chats.say(id, '  Add the opening hours  ');
  assert.deepEqual(child.written[1], {
    type: 'user',
    session_id: '',
    message: { role: 'user', content: [{ type: 'text', text: '  Add the opening hours  ' }] },
    parent_tool_use_id: null,
  });
  assert.equal(of('terminal:topic')[0].topic, 'Add the opening hours');
  assert.equal(chats.get(id).activity, 'working');

  child.says(
    { type: 'system', subtype: 'init', model: 'claude-x', apiKeySource: '/login managed key', session_id: 's' },
    {
      type: 'user',
      uuid: 'u1',
      isReplay: true,
      message: { role: 'user', content: [{ type: 'text', text: 'Add the opening hours' }] },
      parent_tool_use_id: null,
    },
    { type: 'stream_event', event: { type: 'message_start' }, parent_tool_use_id: null },
    {
      type: 'stream_event',
      event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'I will ' } },
      parent_tool_use_id: null,
    },
    assistant('a1', [{ type: 'text', text: 'I will edit the page.' }]),
    assistant('a2', [{ type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } }]),
  );
  let chat = chats.open(id);
  assert.deepEqual(
    chat.items.map((i) => [i.kind, i.text || i.name]),
    [
      ['user', 'Add the opening hours'],
      ['assistant', 'I will edit the page.'],
      ['tool', 'Bash'],
    ],
  );
  assert.deepEqual(chat.usage, { model: 'claude-x', tokens: 1000, window: null, cost: null });

  // the tool asks leave: said to the window without the whole input, answered with a line
  child.says({
    type: 'control_request',
    request_id: 'r1',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Bash',
      display_name: 'Bash',
      input: { command: 'npm test', description: 'Run the tests' },
      tool_use_id: 'toolu_1',
    },
  });
  const asked = chats.get(id);
  assert.deepEqual([asked.activity, asked.why], ['waiting', 'asks']);
  assert.deepEqual(asked.ask, { requestId: 'r1', tool: 'Bash', summary: 'npm test', questions: null, plan: null, direct: true });
  assert.equal(chats.answer(id, true), false, 'an answer that names no question goes nowhere');
  assert.equal(chats.answer(id, true, { requestId: 'r0' }), false, 'nor one for a question that is not open');
  assert.equal(chats.answer(id, true, { requestId: 'r1' }), true);
  assert.deepEqual(child.written.at(-1), {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: 'r1',
      response: { behavior: 'allow', updatedInput: { command: 'npm test', description: 'Run the tests' }, toolUseID: 'toolu_1' },
    },
  });
  assert.equal(chats.get(id).ask, null);
  assert.equal(chats.answer(id, true, { requestId: 'r1' }), false, 'nothing is asked any more');

  child.says(
    {
      type: 'user',
      uuid: 'u2',
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '3 tests passed', is_error: false }] },
      parent_tool_use_id: null,
    },
    assistant('a3', [{ type: 'text', text: 'All 3 tests pass.' }]),
    // a helper the tool started keeps its own conversation: not shown here
    assistant('a4', [{ type: 'text', text: 'inner' }], { parent_tool_use_id: 'toolu_9' }),
    { type: 'result', subtype: 'success', is_error: false, result: 'All 3 tests pass.', total_cost_usd: 0.12 },
  );
  chat = chats.open(id);
  assert.deepEqual(
    chat.items.slice(-2).map((i) => [i.kind, i.text, i.toolId || null]),
    [
      ['result', '3 tests passed', 'toolu_1'],
      ['assistant', 'All 3 tests pass.', null],
    ],
  );
  assert.deepEqual([chats.get(id).activity, chats.get(id).why], ['waiting', 'done']);
  chats.seen(id);
  assert.equal(chats.get(id).activity, 'idle');
  assert.deepEqual(of('chat:turn').at(-1), { id, workspaceId: 'w1', cost: 0.12 });
  // every item was told to the window once
  assert.equal(of('chat:items').flatMap((m) => m.items).length, chat.items.length);
  // the same message told twice is shown once
  child.says(assistant('a3', [{ type: 'text', text: 'All 3 tests pass.' }]));
  assert.equal(chats.open(id).items.length, chat.items.length);
});

test('refused, a question with choices, a plan, and a stop', async () => {
  const { chats, started, of } = standIn();
  const { id } = chats.start(START);
  const { child } = started[0];
  chats.say(id, 'go');
  child.says({
    type: 'control_request',
    request_id: 'r1',
    request: {
      subtype: 'can_use_tool',
      tool_name: 'Write',
      input: { file_path: '/work/site/a.txt', content: 'x'.repeat(50000) },
      tool_use_id: 't1',
    },
  });
  assert.equal(chats.get(id).ask.summary, '/work/site/a.txt');
  assert.ok(!JSON.stringify(chats.get(id)).includes('xxxxx'), 'the content of a file is not sent to the window with the question');
  chats.answer(id, false, { requestId: 'r1', words: 'Not that file.' });
  assert.deepEqual(child.written.at(-1).response.response, { behavior: 'deny', message: 'Not that file.', toolUseID: 't1' });

  const questions = [
    {
      question: 'Which colour?',
      header: 'Colour',
      multiSelect: false,
      options: [{ label: 'Blue', description: 'calm' }, { label: 'Red' }],
    },
  ];
  child.says({
    type: 'control_request',
    request_id: 'r2',
    request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions }, tool_use_id: 't2' },
  });
  assert.deepEqual(chats.get(id).ask.questions, [
    {
      question: 'Which colour?',
      header: 'Colour',
      multi: false,
      options: [
        { label: 'Blue', description: 'calm' },
        { label: 'Red', description: '' },
      ],
    },
  ]);
  chats.answer(id, true, { requestId: 'r2', answers: { 'Which colour?': 'Blue', 'Not asked': 'x' } });
  assert.deepEqual(child.written.at(-1).response.response, {
    behavior: 'allow',
    updatedInput: { questions, answers: { 'Which colour?': 'Blue' } },
    toolUseID: 't2',
  });
  // the conversation keeps a line of what was chosen, kept with the rest over a restart
  assert.deepEqual(of('chat:items').at(-1).items, [
    {
      kind: 'chosen',
      id: 'chosen-r2',
      at: '2026-12-22T10:00:00.000Z',
      skipped: false,
      answers: [{ question: 'Which colour?', answer: 'Blue' }],
    },
  ]);
  assert.equal(chats.open(id).items.at(-1).kind, 'chosen');

  child.says({
    type: 'control_request',
    request_id: 'r3',
    request: { subtype: 'can_use_tool', tool_name: 'ExitPlanMode', input: { plan: '1. Do it' }, tool_use_id: 't3' },
  });
  assert.equal(chats.get(id).ask.plan, '1. Do it');

  // a question this app has no answer for is refused, so the tool goes on
  child.says({ type: 'control_request', request_id: 'r4', request: { subtype: 'elicitation' } });
  assert.deepEqual(child.written.at(-1), {
    type: 'control_response',
    response: { subtype: 'error', request_id: 'r4', error: 'Not supported by this app.' },
  });

  // stop: what it asked is refused first, then the tool is told to stop; its end of turn is "Stopped by you."
  const stopping = chats.interrupt(id);
  const [refusal, stop] = child.written.slice(-2);
  assert.equal(refusal.response.response.behavior, 'deny');
  assert.equal(stop.request.subtype, 'interrupt');
  child.says(
    { type: 'control_response', response: { subtype: 'success', request_id: stop.request_id } },
    { type: 'result', subtype: 'error_during_execution', is_error: true, result: '' },
  );
  assert.equal(await stopping, true);
  assert.deepEqual(chats.open(id).items.at(-1).text, 'Stopped by you.');

  // another mode from now on: asked of the tool itself
  const changing = chats.setMode(id, 'auto');
  const asked = child.written.at(-1);
  assert.deepEqual(asked.request, { subtype: 'set_permission_mode', mode: 'auto' });
  child.says({ type: 'control_response', response: { subtype: 'success', request_id: asked.request_id } });
  assert.equal((await changing).mode, 'auto');
});

test('not signed in, an error of the service, and a program that ends', () => {
  const { chats, started, of } = standIn();
  const { id } = chats.start(START);
  chats.say(id, 'hello');
  started[0].child.says({
    type: 'result',
    subtype: 'success',
    is_error: true,
    result: 'Not logged in · Please run /login',
    api_error_status: null,
  });
  assert.match(chats.open(id).items.at(-1).text, /not signed in on this computer/);
  assert.equal(chats.open(id).items.at(-1).error, true);
  started[0].child.says({ type: 'result', subtype: 'success', is_error: true, result: 'API Error: 529 overloaded', api_error_status: 529 });
  assert.equal(chats.open(id).items.at(-1).text, 'API Error: 529 overloaded');
  assert.equal(notSignedIn('API Error: 529 overloaded', 529), false);
  assert.equal(notSignedIn('', 401), true);

  // the program ends by itself: said, and the next message starts it again where the tool has the conversation
  started[0].child.stderr.emit('data', 'boom\n');
  started[0].child.emit('exit', 1);
  assert.equal(chats.get(id).running, false);
  assert.match(chats.open(id).items.at(-1).text, /Claude Code ended: boom/);
  assert.equal(of('terminal:exit').length, 1);
  chats.say(id, 'again');
  assert.equal(started.length, 2);
  assert.deepEqual(started[1].args.slice(-2), ['--resume', chats.get(id).session]);
  assert.equal(started[1].child.written[1].message.content[0].text, 'again');

  // the tool no longer has the conversation: the next message starts a new one
  const before = chats.get(id).session;
  started[1].child.stderr.emit('data', 'No conversation found with session ID: x\n');
  started[1].child.emit('exit', 1);
  chats.say(id, 'once more');
  assert.equal(started[2].args.at(-2), '--session-id');
  assert.notEqual(started[2].args.at(-1), before);
});

test('a conversation of an earlier run is shown as it was and started by its next message', () => {
  const { chats, started } = standIn();
  const had = [
    { kind: 'user', id: 'u1', text: 'Earlier' },
    { kind: 'assistant', id: 'a1:0', text: 'Done earlier.' },
  ];
  const kept = chats.restore({ ...START, id: 'chat-kept', sessionId: 'abc', topic: 'Earlier', items: had });
  assert.deepEqual([kept.id, kept.running, kept.topic, kept.session], ['chat-kept', false, 'Earlier', 'abc']);
  assert.equal(started.length, 0, 'nothing runs until the person writes');
  assert.deepEqual(chats.open('chat-kept').items, had);
  chats.say('chat-kept', 'And now this');
  assert.deepEqual(started[0].args.slice(-2), ['--resume', 'abc']);
  // closing ends the program and forgets the conversation here
  assert.equal(chats.close('chat-kept'), true);
  assert.equal(chats.has('chat-kept'), false);
  assert.deepEqual(chats.list('w1'), []);
});

test('what is asked and what a conversation is called, in a few words', () => {
  assert.equal(topicOf('  Make   the title\nfriendlier '), 'Make the title friendlier');
  assert.equal(topicOf('x'.repeat(100)).length, 58);
  const ask = askOf({
    request_id: 'r',
    request: { subtype: 'can_use_tool', tool_name: 'WebFetch', input: { url: 'https://example.com' } },
  });
  assert.deepEqual([ask.tool, ask.summary, ask.toolUseId, ask.questions, ask.plan], ['WebFetch', 'https://example.com', null, null, null]);
});

test('two questions at once: each answer goes to the question the person saw, and a stop refuses both', async () => {
  const { chats, started, of } = standIn();
  const { id } = chats.start(START);
  const { child } = started[0];
  chats.say(id, 'go');
  const asks = (requestId, command, toolUseId) => ({
    type: 'control_request',
    request_id: requestId,
    request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command }, tool_use_id: toolUseId },
  });
  // the tool runs two things side by side and asks leave for both before either is answered
  child.says(asks('r1', 'ls', 't1'), asks('r2', 'rm -rf build', 't2'));
  assert.equal(chats.get(id).ask.requestId, 'r1', 'the first one asked is the one in front');
  assert.equal(chats.get(id).ask.summary, 'ls');

  // the person says yes to what they see ("ls"): the yes reaches r1 only
  assert.equal(chats.answer(id, true, { requestId: 'r1' }), true);
  const first = child.written.at(-1);
  assert.equal(first.response.request_id, 'r1');
  assert.deepEqual(first.response.response, { behavior: 'allow', updatedInput: { command: 'ls' }, toolUseID: 't1' });
  // the second is now in front, still waiting, and was told to the window
  assert.deepEqual([chats.get(id).activity, chats.get(id).why, chats.get(id).ask.requestId], ['waiting', 'asks', 'r2']);
  assert.equal(of('terminal:activity').at(-1).ask.summary, 'rm -rf build');
  // a second press of the same yes (a window that had not drawn the new question yet) lands nowhere
  assert.equal(chats.answer(id, true, { requestId: 'r1' }), false);
  assert.equal(child.written.at(-1), first);

  // a question the tool takes back is no longer asked
  child.says(asks('r3', 'date', 't3'), { type: 'control_cancel_request', request_id: 'r2' });
  assert.equal(chats.get(id).ask.requestId, 'r3');
  child.says(asks('r4', 'whoami', 't4'));

  // a stop refuses everything still asked, then tells the tool to stop
  const before = child.written.length;
  const stopped = chats.interrupt(id);
  const sent = child.written.slice(before);
  assert.deepEqual(
    sent.map((m) => [m.type, m.response?.request_id || m.request?.subtype, m.response?.response?.behavior || null]),
    [
      ['control_response', 'r3', 'deny'],
      ['control_response', 'r4', 'deny'],
      ['control_request', 'interrupt', null],
    ],
  );
  child.says({ type: 'control_response', response: { subtype: 'success', request_id: sent[2].request_id } });
  assert.equal(await stopped, true);
  assert.equal(chats.get(id).ask, null);

  // a program that ends with a question open, and a stop under way, leaves neither behind
  child.says(asks('r5', 'pwd', 't5'));
  chats.interrupt(id).catch(() => {});
  child.emit('exit', 1);
  assert.equal(chats.get(id).ask, null);
  chats.say(id, 'again');
  started[1].child.says({ type: 'result', subtype: 'error_during_execution', is_error: true, result: '' });
  assert.notEqual(chats.open(id).items.at(-1).text, 'Stopped by you.', 'an error of the next run is not called a stop');
});

test('the models are the ones the person’s own tool says it offers, and the choice is told to the tool', async () => {
  const { chats, started, of } = standIn();
  const { id, models } = chats.start(START);
  assert.deepEqual(models, [], 'no list of this app’s own: nothing is offered until the tool has said it');
  const { child } = started[0];
  const first = child.written[0];
  child.says({
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: first.request_id,
      response: {
        models: [
          { value: 'default', displayName: 'Default (recommended)', description: 'The newest one' },
          { value: 'fast-1', displayName: 'Fast 1', description: 'For small things' },
          { value: 'fast-1', displayName: 'Twice' },
          { value: 'bad value; rm -rf', displayName: 'Not a name' },
          { displayName: 'No value' },
        ],
      },
    },
  });
  const offered = [
    { value: 'default', name: 'Default (recommended)', about: 'The newest one', efforts: [] },
    { value: 'fast-1', name: 'Fast 1', about: 'For small things', efforts: [] },
  ];
  assert.deepEqual(of('terminal:models'), [
    // (no model of this list has a fast mode: none is offered)
    {
      id,
      workspaceId: 'w1',
      agent: 'claude',
      models: offered,
      wanted: null,
      effort: null,
      efforts: [],
      fast: { available: false, reason: null },
    },
  ]);
  assert.deepEqual(chats.get(id).models, offered);

  // one the tool does not offer is refused here and never reaches it
  const before = child.written.length;
  await assert.rejects(chats.setModel(id, 'made-up'), /does not offer that model/);
  assert.equal(child.written.length, before);

  // one it offers: the running tool is told, and a later start asks for it
  const changing = chats.setModel(id, 'fast-1');
  const asked = child.written.at(-1);
  assert.deepEqual(asked.request, { subtype: 'set_model', model: 'fast-1' });
  child.says({ type: 'control_response', response: { subtype: 'success', request_id: asked.request_id } });
  assert.equal((await changing).wanted, 'fast-1');
  child.emit('exit', 0);
  chats.say(id, 'again');
  const again = started[1].args;
  assert.equal(again[again.indexOf('--model') + 1], 'fast-1');

  // back to the tool's own choice
  const back = chats.setModel(id, 'default');
  const asked2 = started[1].child.written.at(-1);
  assert.deepEqual(asked2.request, { subtype: 'set_model', model: 'default' });
  started[1].child.says({ type: 'control_response', response: { subtype: 'success', request_id: asked2.request_id } });
  assert.equal((await back).wanted, null);

  // a tool that now offers other models: the earlier choice is dropped, not asked for again
  const kept = chats.restore({ ...START, id: 'kept', sessionId: 's-kept', model: 'gone-9', models: offered });
  assert.deepEqual([kept.wanted, kept.models.length], ['gone-9', 2]);
  chats.say('kept', 'hello');
  const third = started[2].child;
  third.says({
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: third.written[0].request_id,
      response: { models: [{ value: 'new-2', displayName: 'New 2' }] },
    },
  });
  assert.equal(chats.get('kept').wanted, null);
  assert.deepEqual(modelsOf('nothing'), []);
  assert.equal(modelsOf(Array.from({ length: 50 }, (_, i) => ({ value: `m-${i}` }))).length, 30);
});

/** Answers the last thing the app asked of the tool. */
const yes = (child, response = {}) =>
  child.says({ type: 'control_response', response: { subtype: 'success', request_id: child.written.at(-1).request_id, response } });
const init = (child, response) =>
  child.says({ type: 'control_response', response: { subtype: 'success', request_id: child.written[0].request_id, response } });
const tick = () => new Promise((r) => setImmediate(r));

test('full access is given at the start of the tool only: a running one is started again where it was', async () => {
  const ALLOW = '--allow-dangerously-skip-permissions';
  assert.ok(!argsOf({ sessionId: 'x' }).includes(ALLOW));
  assert.ok(!argsOf({ sessionId: 'x', mode: 'auto' }).includes(ALLOW));
  const full = argsOf({ sessionId: 'x', mode: 'full' });
  assert.ok(full.includes(ALLOW));
  assert.equal(full[full.indexOf('--permission-mode') + 1], 'bypassPermissions');

  const { chats, started, of } = standIn();
  const { id, session } = chats.start(START);
  const first = started[0].child;
  init(first, { models: [], current_permission_mode: 'default' });
  chats.say(id, 'hello');
  first.says({ type: 'result', subtype: 'success', is_error: false, result: 'done' });

  // at work: not now (a program that is ended in the middle of its work loses it)
  chats.say(id, 'more');
  await assert.rejects(chats.setMode(id, 'full'), /finished, or stop it/);
  first.says({ type: 'result', subtype: 'success', is_error: false, result: 'done' });
  assert.equal(started.length, 1);

  // at rest: ended and started again with the flag, in the same conversation; nothing is told as an end
  const now = await chats.setMode(id, 'full');
  assert.equal(now.mode, 'full');
  assert.equal(now.running, true);
  assert.equal(started.length, 2);
  assert.ok(started[1].args.includes(ALLOW));
  assert.deepEqual(started[1].args.slice(-2), ['--resume', session]);
  assert.deepEqual(of('terminal:exit'), []);
  assert.ok(!chats.open(id).items.some((i) => i.kind === 'note'));

  // back to asking, and to full access again: the program that has the flag is only told
  const second = started[1].child;
  init(second, { models: [], current_permission_mode: 'bypassPermissions' });
  const back = chats.setMode(id, 'ask');
  assert.deepEqual(second.written.at(-1).request, { subtype: 'set_permission_mode', mode: 'manual' });
  yes(second);
  assert.equal((await back).mode, 'ask');
  const again = chats.setMode(id, 'full');
  assert.deepEqual(second.written.at(-1).request, { subtype: 'set_permission_mode', mode: 'bypassPermissions' });
  yes(second);
  assert.equal((await again).mode, 'full');
  assert.equal(started.length, 2);

  // a conversation with no message yet has nothing to continue: it starts as a new one
  const fresh = chats.start({ ...START, workspaceId: 'w2' });
  await chats.setMode(fresh.id, 'full');
  const args = started.at(-1).args;
  assert.ok(args.includes(ALLOW) && !args.includes('--resume'));
  assert.notEqual(args.at(-1), fresh.session);

  // a computer whose settings refuse it: the tool says the mode it holds, and the chat says so
  init(started.at(-1).child, { models: [], current_permission_mode: 'default' });
  assert.equal(chats.get(fresh.id).mode, 'ask');
  assert.match(chats.open(fresh.id).items.at(-1).text, /do not allow full access/);
  assert.deepEqual(of('terminal:mode'), [{ id: fresh.id, workspaceId: 'w2', mode: 'ask' }]);
});

test('how hard the tool thinks is one of the levels the tool names for the model in use', async () => {
  assert.deepEqual(argsOf({ sessionId: 'x', effort: 'high' }).slice(-4, -2), ['--effort', 'high']);
  assert.ok(!argsOf({ sessionId: 'x', effort: 'high; rm' }).includes('--effort'));
  assert.equal(effortOf('HIGH'), null);
  const { chats, started, of } = standIn();
  const { id, efforts } = chats.start(START);
  assert.deepEqual(efforts, []);
  const { child } = started[0];
  init(child, {
    models: [
      { value: 'default', displayName: 'Large', supportsEffort: true, supportedEffortLevels: ['low', 'high', 'high', 'Bad One', 7] },
      { value: 'small', displayName: 'Small', supportsEffort: false, supportedEffortLevels: ['low'] },
    ],
  });
  assert.deepEqual(of('terminal:models')[0].efforts, ['low', 'high']);
  await assert.rejects(chats.setEffort(id, 'max'), /does not offer that level/);

  const set = chats.setEffort(id, 'high');
  assert.deepEqual(child.written.at(-1).request, { subtype: 'apply_flag_settings', settings: { effortLevel: 'high' } });
  yes(child);
  assert.equal((await set).effort, 'high');

  // a model that takes no level: the one chosen for the other is taken back
  const model = chats.setModel(id, 'small');
  yes(child);
  await tick();
  assert.deepEqual(child.written.at(-1).request, { subtype: 'apply_flag_settings', settings: { effortLevel: null } });
  yes(child);
  const now = await model;
  assert.deepEqual([now.wanted, now.effort, now.efforts], ['small', null, []]);

  // a conversation that is started again is started with the level kept for it
  const kept = chats.restore({
    ...START,
    id: 'kept',
    sessionId: 's-kept',
    effort: 'low',
    models: [{ value: 'default', name: 'Large', about: '', efforts: ['low', 'high'] }],
  });
  assert.deepEqual([kept.effort, kept.efforts], ['low', ['low', 'high']]);
  chats.say('kept', 'hello');
  const args = started.at(-1).args;
  assert.equal(args[args.indexOf('--effort') + 1], 'low');
});

test('what the tool holds of the conversation is the tool’s own count, asked at the start and after each answer', async () => {
  const { chats, started, of } = standIn();
  const { id } = chats.start(START);
  const { child } = started[0];
  init(child, { models: [] });
  assert.deepEqual(child.written.at(-1).request, { subtype: 'get_context_usage' });
  yes(child, { totalTokens: 27000, rawMaxTokens: 1000000, maxTokens: 200000, model: 'big-1' });
  await tick();
  assert.deepEqual(chats.open(id).usage, { model: 'big-1', tokens: 27000, window: 1000000, cost: null });
  assert.deepEqual(of('chat:items').at(-1), { id, items: [], usage: { model: 'big-1', tokens: 27000, window: 1000000, cost: null } });
  chats.say(id, 'hello');
  child.says({ type: 'result', subtype: 'success', is_error: false, result: 'done' });
  assert.deepEqual(child.written.at(-1).request, { subtype: 'get_context_usage' });
  // a tool that says nothing of it is left be
  yes(child, {});
  await tick();
  assert.equal(chats.open(id).usage.tokens, 27000);
});

test('an answer from a paired device is given like any message, and the conversation says where it came from', () => {
  const { chats, started, of } = standIn();
  const { id } = chats.start(START);
  const { child } = started[0];
  chats.say(id, 'Blue, please.', 'Answered from your phone.');
  assert.deepEqual(child.written[1].message, { role: 'user', content: [{ type: 'text', text: 'Blue, please.' }] });
  const shown = of('chat:items').flatMap((m) => m.items);
  assert.deepEqual(
    shown.map((i) => [i.kind, i.text]),
    [['note', 'Answered from your phone.']],
  );
  assert.deepEqual(
    chats.open(id).items.map((i) => i.kind),
    ['note'],
  );
  // a message of this window carries no such note
  chats.say(id, 'And green for the footer.');
  assert.equal(of('chat:items').flatMap((m) => m.items).length, 1);
  const follow = 'And green for the footer.';
  assert.equal(
    child.written[2].message.content[0].text,
    [
      follow,
      require('../src/main/ui-guidance').defaults(),
      require('../src/main/design-lessons.cjs').selectLessons({ query: follow }).brief,
    ].join('\n\n'),
  );
});

test('a recommended choice: the tool gets its own label back whole, tail included, and a skipped question leaves its line', () => {
  const { chats, started, of } = standIn();
  const { id } = chats.start(START);
  const { child } = started[0];
  chats.say(id, 'go');
  const questions = [
    {
      question: 'How do you want to take payments?',
      header: 'Payments',
      multiSelect: false,
      options: [
        { label: 'Stripe Checkout (Recommended)', description: 'A hosted page' },
        { label: 'PayPal', description: 'Their buttons' },
      ],
    },
    { question: 'Which pages?', header: 'Pages', multiSelect: true, options: [{ label: 'Home' }, { label: 'Menu' }] },
  ];
  child.says({
    type: 'control_request',
    request_id: 'r1',
    request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions }, tool_use_id: 't1' },
  });
  // the window is given the label as the tool wrote it: taking the tail off is the window's own reading
  assert.equal(chats.get(id).ask.questions[0].options[0].label, 'Stripe Checkout (Recommended)');
  assert.equal(chats.get(id).ask.questions[1].multi, true);
  chats.answer(id, true, {
    requestId: 'r1',
    answers: { 'How do you want to take payments?': 'Stripe Checkout (Recommended)', 'Which pages?': 'Home, Menu, and a blog' },
  });
  assert.deepEqual(child.written.at(-1).response.response, {
    behavior: 'allow',
    updatedInput: {
      questions,
      answers: { 'How do you want to take payments?': 'Stripe Checkout (Recommended)', 'Which pages?': 'Home, Menu, and a blog' },
    },
    toolUseID: 't1',
  });
  assert.deepEqual(of('chat:items').at(-1).items[0].answers, [
    { question: 'How do you want to take payments?', answer: 'Stripe Checkout (Recommended)' },
    { question: 'Which pages?', answer: 'Home, Menu, and a blog' },
  ]);
  // skipped: the tool is told in words, and the conversation says the question was skipped
  child.says({
    type: 'control_request',
    request_id: 'r2',
    request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions: questions.slice(0, 1) }, tool_use_id: 't2' },
  });
  chats.answer(id, false, { requestId: 'r2', words: 'The person did not answer the question.' });
  assert.deepEqual(child.written.at(-1).response.response, {
    behavior: 'deny',
    message: 'The person did not answer the question.',
    toolUseID: 't2',
  });
  const line = of('chat:items').at(-1).items[0];
  assert.deepEqual(
    [line.kind, line.id, line.skipped, line.answers],
    ['chosen', 'chosen-r2', true, [{ question: 'How do you want to take payments?', answer: '' }]],
  );
  // a tool's leave to run a command leaves no such line
  child.says({
    type: 'control_request',
    request_id: 'r3',
    request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls' }, tool_use_id: 't3' },
  });
  const before = of('chat:items').length;
  chats.answer(id, true, { requestId: 'r3' });
  assert.equal(of('chat:items').length, before);
});

test('Claude receives UI defaults once in each relevant stream-json turn without rewriting the topic', () => {
  const { defaults } = require('../src/main/ui-guidance');
  const { chats, started, of } = standIn();
  const { id } = chats.start(START);
  const first = 'Let customers book a lesson';
  chats.say(id, first);
  chats.say(id, 'Move it below the total');
  chats.say(id, 'Add a database index');
  const inputs = started[0].child.written.slice(1).map((l) => l.message.content[0].text);
  const { selectLessons, parseContext } = require('../src/main/design-lessons.cjs');
  const firstLesson = selectLessons({ query: first }).brief;
  const follow = 'Move it below the total';
  const next = selectLessons({ ...parseContext(firstLesson), query: follow }).brief;
  assert.deepEqual(inputs, [
    [first, defaults(), firstLesson].join('\n\n'),
    [follow, defaults(), next].join('\n\n'),
    'Add a database index',
  ]);
  assert.equal(of('terminal:topic')[0].topic, first);
});

test('Claude receives the connected task pointer once and retains the UI context for an edit', () => {
  const { FIRST_MESSAGE } = require('../src/main/agents');
  const { defaults } = require('../src/main/ui-guidance');
  const { chats, started } = standIn();
  const { id } = chats.start({ ...START, uiWork: true });
  chats.say(id, FIRST_MESSAGE);
  chats.say(id, 'Move it after the price');
  const inputs = started[0].child.written.slice(1).map((l) => l.message.content[0].text);
  const query = 'Move it after the price';
  assert.deepEqual(inputs, [
    FIRST_MESSAGE,
    [query, defaults(), require('../src/main/design-lessons.cjs').selectLessons({ query }).brief].join('\n\n'),
  ]);
});

test('Claude stream input carries distinct business lessons per conversation, including edits', () => {
  const { selectLessons } = require('../src/main/design-lessons.cjs');
  const { defaults } = require('../src/main/ui-guidance');
  const { chats, started } = standIn();
  const queries = [
    'Build a home page where a shopper can buy shoes',
    'Build the seller dashboard for a marketplace for used cars',
    'Create onboarding for an admin using accounting software',
    'Add a section for a reader of our city guide website',
  ];
  const ids = queries.map((query, i) => {
    const { id } = chats.start({ ...START, workspaceId: 'project-' + i });
    chats.say(id, query);
    return id;
  });
  for (const [i, id] of ids.entries()) {
    const query = queries[i];
    const { typeId, role, surface, brief } = selectLessons({ query });
    const follow = 'Edit the button';
    chats.say(id, follow);
    const next = selectLessons({ typeId, role, surface, query: follow });
    const inputs = started[i].child.written.slice(1).map((l) => l.message.content[0].text);
    assert.deepEqual(inputs, [[query, defaults(), brief].join('\n\n'), [follow, defaults(), next.brief].join('\n\n')]);
    assert.deepEqual(chats.get(id).uiWork, { typeId, role, surface: 'component' });
  }
});

test('reports the answer rather than the requested alias and scopes rate windows to the tool account', () => {
  const { chats, started } = standIn();
  const { id } = chats.start({ ...START, env: { ORKOSI_ACCOUNT_CLAUDE: 'work' }, model: 'sonnet' });
  const { child } = started[0];
  child.says(
    { type: 'system', subtype: 'init', model: 'other', apiKeySource: 'none' },
    { type: 'rate_limit_event', rate_limit_info: { rateLimitType: 'five_hour', utilization: 0.3 } },
    assistant('a1', [{ type: 'text', text: 'Done' }]),
  );
  assert.equal(chats.get(id).execution.actual, 'claude-x');
  assert.equal(chats.get(id).execution.requested, 'sonnet');
  assert.equal(chats.get(id).execution.apiKey, false);
  assert.equal(chats.open(id).execution.actual, 'claude-x');
  assert.equal(chats.report('work').windows[0].percent, 30);
  assert.deepEqual(chats.report('personal').windows, []);
  chats.close(id);
});

test('only an identified API key can contribute to the tool-reported API estimate', () => {
  for (const [source, expected] of [
    ['none', null],
    ['unknown', null],
    ['ANTHROPIC_API_KEY', 0.02],
  ]) {
    const { chats, started } = standIn();
    const { id } = chats.start({ ...START, env: { ORKOSI_ACCOUNT_CLAUDE: 'work' } });
    started[0].child.says({ type: 'system', subtype: 'init', apiKeySource: source }, assistant('a1', [{ type: 'text', text: 'Done' }]), {
      type: 'result',
      subtype: 'success',
      total_cost_usd: 0.02,
    });
    assert.equal(chats.report('work').apiCost, expected);
    assert.equal(chats.report('other').apiCost, null);
    chats.close(id);
  }
});

test('one multi-window Claude report updates both the plan meter and the originating account', () => {
  const { chats, started, of } = standIn();
  const { id } = chats.start({ ...START, env: { ORKOSI_ACCOUNT_CLAUDE: 'work' } });
  const info = { unifiedWindows: { five_hour: { utilization: 0.31 }, seven_day: { utilization: 0.09 } } };
  started[0].child.says({ type: 'rate_limit_event', rate_limit_info: info }, { type: 'rate_limit_event', rate_limit_info: null });
  assert.deepEqual(of('chat:limits'), [{ id, agent: 'claude', info, account: 'work' }]);
  assert.deepEqual(
    chats.report('work').windows.map((w) => w.percent),
    [31, 9],
  );
  assert.deepEqual(chats.report('personal').windows, []);
  chats.close(id);
});
