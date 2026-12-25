'use strict';

/**
 * chat-loop-ui.test.js — the window's side of the loop of a chat, run without a browser: where words stand in a
 * conversation and which folded steps hold them (chat-find.js), what "/" lists and writes (slash-filter.js), the
 * conversation as Markdown (chat-markdown.js), the tool's to-do list (chat-todos.js) and the meter's words
 * (chat-meter.js).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const find = () => import('../src/renderer/src/chat-find.js');
const slash = () => import('../src/renderer/src/slash-filter.js');
const markdown = () => import('../src/renderer/src/chat-markdown.js');
const todos = () => import('../src/renderer/src/chat-todos.js');
const meter = () => import('../src/renderer/src/chat-meter.js');

test('the pattern of a search: plain words, capitals or not, a pattern, nothing for what cannot be looked for', async () => {
  const { patternOf, matchesIn } = await find();
  assert.equal(patternOf(''), null);
  assert.equal(patternOf('a(', { regex: true }), null, 'a half-written pattern is not one yet');
  assert.deepEqual(matchesIn('Pelican, pelican. PELICAN', patternOf('pelican')), [
    { start: 0, end: 7 },
    { start: 9, end: 16 },
    { start: 18, end: 25 },
  ]);
  assert.equal(matchesIn('Pelican, pelican', patternOf('pelican', { caseSensitive: true })).length, 1);
  assert.equal(matchesIn('a.b axb', patternOf('a.b')).length, 1, 'a dot is a dot unless it is a pattern');
  assert.equal(matchesIn('a.b axb', patternOf('a.b', { regex: true })).length, 2);
  assert.deepEqual(matchesIn('abc', patternOf('x*', { regex: true })), [], 'an empty match is no match');
  assert.deepEqual(matchesIn('', patternOf('a')), []);
  assert.equal(matchesIn('日本語の日本', patternOf('日本')).length, 2);
  assert.equal(matchesIn('a'.repeat(20000), patternOf('a')).length, 5000, 'counted up to a limit');
});

test('the steps whose folded words hold the search are named, so they are opened before the words are marked', async () => {
  const { stepsHolding, textOfItem, patternOf } = await find();
  const items = [
    { kind: 'user', id: 'u1', text: 'Run the tests' },
    { kind: 'tool', id: 't1', name: 'Bash', summary: 'npm test', detail: { text: 'npm test' } },
    { kind: 'result', id: 'u2:0', toolId: 't1', text: '3 tests passed' },
    { kind: 'thinking', id: 'th1', text: 'A simple request.' },
    { kind: 'tool', id: 't2', name: 'Edit', summary: 'README.md', detail: { before: 'old words', after: 'new words' } },
    { kind: 'assistant', id: 'a1', text: 'All **3 tests** pass.' },
  ];
  assert.deepEqual([...stepsHolding(items, patternOf('3 tests passed'))], ['t1'], 'the answer of a call opens the call');
  assert.deepEqual([...stepsHolding(items, patternOf('simple'))], ['th1']);
  assert.deepEqual([...stepsHolding(items, patternOf('new words'))], ['t2']);
  assert.deepEqual([...stepsHolding(items, patternOf('pass'))], ['t1'], 'a message is not a step: it is in the page already');
  assert.deepEqual([...stepsHolding(items, null)], []);
  assert.equal(textOfItem(items[1]), 'Bash\nnpm test\nnpm test');
  assert.equal(textOfItem(null), '');
});

test('going from match to match wraps round; the first one is the one nearest what is in view; the count in words', async () => {
  const { step, nearest, countWords } = await find();
  assert.equal(step(-1, 3, 1), 0);
  assert.equal(step(-1, 3, -1), 2);
  assert.equal(step(2, 3, 1), 0);
  assert.equal(step(0, 3, -1), 2);
  assert.equal(step(0, 0, 1), -1);
  assert.equal(nearest([10, 200, 400], 150), 1);
  assert.equal(nearest([10, 200], 500), 1, 'none under: the last');
  assert.equal(nearest([], 0), -1);
  assert.equal(countWords(-1, 0), 'No results');
  assert.equal(countWords(1, 7), '2 of 7');
  assert.equal(countWords(-1, 4), '4');
});

test('"/" at the start of the message is a command being typed; later in a sentence it is a word', async () => {
  const { slashQuery } = await slash();
  assert.deepEqual(slashQuery('/', 1), { from: 0, to: 1, q: '' });
  assert.deepEqual(slashQuery('/dep', 4), { from: 0, to: 4, q: 'dep' });
  assert.deepEqual(slashQuery('/frontend:comp', 14), { from: 0, to: 14, q: 'frontend:comp' });
  assert.equal(slashQuery('/deploy now', 11), null, 'a space ends the command');
  assert.deepEqual(slashQuery('/deploy now', 3), { from: 0, to: 7, q: 'deploy' }, 'the caret back in the command');
  assert.equal(slashQuery('a /b', 4), null);
  assert.equal(slashQuery('/', 0), null, 'the caret before it');
  assert.equal(slashQuery('', 0), null);
  assert.equal(slashQuery(' /x', 3), null);
});

test('the commands that fit the letters, best first; what choosing one writes, its hint selected', async () => {
  const { filterCommands, chosen, fromWords } = await slash();
  const list = [
    { name: 'compact', description: 'Keep a summary', kind: 'builtin', from: 'tool' },
    { name: 'clear', description: 'Clear the conversation', kind: 'builtin', from: 'tool' },
    { name: 'deploy', description: 'Deploy the site', hint: '<environment>', kind: 'command', from: 'project' },
    { name: 'frontend:component', description: 'Make a component', kind: 'command', from: 'you' },
    { name: 'tidy', description: 'Tidy a folder, compact it', kind: 'skill', from: 'you' },
  ];
  assert.deepEqual(
    filterCommands(list, '').map((c) => c.name),
    ['compact', 'clear', 'deploy', 'frontend:component', 'tidy'],
  );
  assert.deepEqual(
    filterCommands(list, 'comp').map((c) => c.name),
    ['compact', 'frontend:component', 'tidy'],
    'the name, a part of the name, then a description',
  );
  assert.deepEqual(
    filterCommands(list, 'CLEAR').map((c) => c.name),
    ['clear'],
  );
  assert.deepEqual(filterCommands(list, 'zzz'), []);
  assert.equal(
    filterCommands(
      Array.from({ length: 40 }, (_, i) => ({ name: `c${i}` })),
      '',
    ).length,
    12,
  );
  const span = { from: 0, to: 4, q: 'dep' };
  assert.deepEqual(chosen('/dep', span, list[2]), { text: '/deploy <environment>', select: [8, 21] });
  assert.deepEqual(chosen('/dep and more', span, list[2]), { text: '/deploy <environment> and more', select: [8, 21] });
  assert.deepEqual(chosen('/cl', { from: 0, to: 3, q: 'cl' }, list[1]), { text: '/clear ', select: [7, 7] });
  assert.equal(fromWords(list[0]), 'Built in');
  assert.equal(fromWords(list[2]), 'Command of this folder');
  assert.equal(fromWords(list[3]), 'Your command');
  assert.equal(fromWords(list[4]), 'Your skill');
  assert.equal(fromWords({ kind: 'skill', from: 'project' }), 'Skill of this folder');
});

test('a conversation as Markdown: the title and the tool, who said what, code fenced, steps as short lines', async () => {
  const { conversationMarkdown, messageMarkdown, stepLine, fileNameOf, fenceFor } = await markdown();
  const items = [
    { kind: 'user', id: 'u1', at: '2026-12-25T10:00:00.000Z', text: 'Run the tests' },
    { kind: 'thinking', id: 'th1', text: 'A simple request.\nMore thought.' },
    { kind: 'tool', id: 't1', name: 'Bash', summary: 'npm test' },
    { kind: 'result', id: 'u2:0', toolId: 't1', text: 'failed', error: true },
    { kind: 'usage', id: 'usage', tokens: 10 },
    { kind: 'assistant', id: 'a1', at: '2026-12-25T10:00:05.000Z', text: 'All pass:\n\n```sh\nnpm test\n```' },
    { kind: 'note', id: 'n1', text: 'Stopped by you.' },
  ];
  const text = conversationMarkdown({ title: 'Opening hours', toolName: 'Claude Code', items });
  const lines = text.split('\n');
  assert.equal(lines[0], '# Opening hours');
  assert.match(lines[2], /^Claude Code · /);
  assert.match(text, /\*\*You\*\* · .*\n\nRun the tests\n/);
  assert.match(text, /- Thought: A simple request\.\n- Bash: npm test \(failed\)\n/);
  assert.match(text, /\*\*Claude Code\*\* · .*\n\nAll pass:\n\n```sh\nnpm test\n```\n/);
  assert.match(text, /_Stopped by you\._\n$/);
  assert.ok(!text.includes('usage'), 'the tool’s figures are not part of the conversation');
  assert.ok(!/\n{3}/.test(text), 'never more than one empty line');
  assert.equal(conversationMarkdown({ title: null, toolName: 'Codex', items: [] }), '# Conversation with Codex\n\nCodex\n');
  assert.equal(messageMarkdown(items[5]), items[5].text);
  assert.equal(messageMarkdown(null), '');
  assert.equal(stepLine({ kind: 'tool', name: 'Read', summary: '' }), '- Read');
  assert.equal(stepLine({ kind: 'tool', name: 'Bash', summary: `${'x'.repeat(300)}\nsecond line` }).length, 8 + 160);
  assert.equal(fileNameOf('Opening hours of the shop!'), 'opening-hours-of-the-shop.md');
  assert.equal(fileNameOf('  '), 'conversation.md');
  assert.equal(fileNameOf('Ça va? 日本'), 'ça-va-日本.md');
  assert.equal(fenceFor('no fence'), '```');
  assert.equal(fenceFor('has ```` inside'), '`````');
});

test('the to-do list the tool keeps: the latest one, its count, gone when there is none or all is done and the person moved on', async () => {
  const { todoListOf, progressWords } = await todos();
  const list = (todosOf) => ({ kind: 'tool', id: `t${Math.random()}`, name: 'TodoWrite', todos: todosOf });
  const a = [
    { text: 'Read', status: 'done' },
    { text: 'Add', status: 'doing' },
    { text: 'Test', status: 'todo' },
  ];
  assert.equal(todoListOf([]), null);
  assert.equal(
    todoListOf([
      { kind: 'user', text: 'hi' },
      { kind: 'tool', name: 'Bash' },
    ]),
    null,
  );
  const got = todoListOf([{ kind: 'user', text: 'plan' }, list([{ text: 'Read', status: 'todo' }]), list(a)]);
  assert.deepEqual(got, { todos: a, done: 1, total: 3, doing: 'Add' });
  assert.equal(progressWords(got), '1 of 3');
  assert.equal(todoListOf([list(a), list([])]), null, 'an empty list is none');
  const all = a.map((t) => ({ ...t, status: 'done' }));
  assert.equal(todoListOf([list(all)]).done, 3, 'all done: still shown in this turn');
  assert.equal(todoListOf([list(all), { kind: 'user', text: 'next thing' }]), null, 'all done and the person moved on: gone');
  assert.equal(todoListOf([list(a), { kind: 'user', text: 'next thing' }]).total, 3, 'unfinished: stays after a message');
  assert.equal(todoListOf([list(all), { kind: 'user', text: 'x' }, list(a)]).doing, 'Add', 'a new list after the move is shown');
});

test('the meter’s words: the share of the context, and the cost as the tool reports it (nothing when it gives none)', async () => {
  const { contextWords, costWords, short } = await meter();
  assert.equal(contextWords(null), null);
  assert.equal(contextWords({ tokens: 10, window: null }), null, 'no limit from the tool: no meter');
  assert.equal(contextWords({ tokens: null, window: 200000 }), null);
  const got = contextWords({ tokens: 45000, window: 200000 });
  assert.equal(got.percent, 23);
  assert.equal(got.tone, '');
  assert.equal(got.words, '23% of what the tool can hold is in use (45k of 200k tokens)');
  assert.equal(contextWords({ tokens: 150000, window: 200000 }).tone, 'high');
  assert.equal(contextWords({ tokens: 250000, window: 200000 }).percent, 100, 'never over the top');
  assert.equal(costWords(null), null);
  assert.equal(costWords(undefined), null);
  assert.equal(costWords(-1), null);
  assert.equal(costWords('0.5'), null, 'a figure is a number');
  assert.match(costWords(0.0246), /0\.02/);
  assert.match(costWords(0.004), /^under .*0\.01/);
  assert.match(costWords(0), /0\.00/);
  assert.match(costWords(12.5), /12\.50/);
  assert.equal(short(45200), '45k');
  assert.equal(short(999), '999');
});
