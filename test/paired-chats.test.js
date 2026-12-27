'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPairedChats, waitsFor, questionOf, isChatAction, ANSWER_MAX } = require('../src/main/paired-chats');

const chat = (id, more = {}) => ({ id, kind: 'agent', workspaceId: 'w1', title: 'Claude Code', activity: 'waiting', why: 'done', ...more });
const items = {
  done: [
    { kind: 'user', id: 'u1', at: '2026-12-26T10:00:00.000Z', text: 'Add the opening hours' },
    { kind: 'tool', id: 't1', at: '2026-12-26T10:00:01.000Z', name: 'Read', input: { file_path: '/work/.env' } },
    { kind: 'result', id: 'r1', at: '2026-12-26T10:00:02.000Z', text: 'SECRET_KEY=hidden-in-a-file' },
    { kind: 'assistant', id: 'a1', at: '2026-12-26T10:00:03.000Z', text: 'Done. Which colour for the header?' },
  ],
};

function fixture({ allowed = true, said = true } = {}) {
  const list = [
    chat('c-done', { topic: 'Opening hours' }),
    chat('c-asks', { why: 'asks', ask: { tool: 'Bash', summary: 'npm test' } }),
    chat('c-question', { why: 'asks', ask: { tool: 'AskUserQuestion', questions: [{ question: 'Blue or green?' }] } }),
    chat('c-working', { activity: 'working', why: null }),
    chat('c-idle', { activity: 'idle', why: null }),
    chat('c-shell', { kind: 'shell' }),
    chat('c-other', { workspaceId: 'w2' }),
  ];
  const says = [];
  const paired = createPairedChats({
    list: (workspaceId) => list.filter((c) => c.workspaceId === workspaceId),
    open: (id) => (id === 'c-done' ? { items: items.done } : { items: [] }),
    say: (id, text, note) => {
      says.push({ id, text, note });
      return said;
    },
    allowed: () => allowed,
  });
  return { paired, says, list };
}

test('what a conversation waits for, and the tool’s question in the device’s words', () => {
  assert.equal(waitsFor(chat('a')), 'answer');
  assert.equal(waitsFor(chat('a', { why: 'asks' })), 'approval');
  assert.equal(waitsFor(chat('a', { activity: 'working' })), null);
  assert.equal(waitsFor(chat('a', { activity: 'working' }), items.done), null);
  assert.equal(waitsFor(chat('a', { activity: 'idle' })), null);
  assert.equal(waitsFor(chat('a', { activity: 'idle' }), items.done), 'answer', 'the tool spoke last: seen, not answered');
  assert.equal(waitsFor(chat('a', { activity: 'idle' }), items.done.slice(0, 1)), null, 'the person spoke last');
  assert.equal(waitsFor(chat('a', { kind: 'shell' })), null);
  assert.equal(waitsFor(chat('a', { kind: 'shell', activity: 'idle' }), items.done), null);
  assert.equal(waitsFor(null), null);
  assert.equal(questionOf(chat('a'), items.done), 'Done. Which colour for the header?');
  assert.equal(questionOf(chat('a'), []), 'Finished. Waits for your next message.');
  assert.equal(questionOf(chat('a', { ask: { tool: 'Bash', summary: 'npm test' } })), 'Bash asks for your yes: npm test');
  assert.equal(questionOf(chat('a', { ask: { tool: 'AskUserQuestion', questions: [{ question: 'Blue or green?' }] } })), 'Blue or green?');
  assert.equal(questionOf(chat('a'), [{ kind: 'assistant', text: `${'x'.repeat(600)}` }]).length, 500);
  assert.ok(isChatAction('chats.list') && isChatAction('chat.read') && isChatAction('chat.reply'));
  assert.ok(!isChatAction('status') && !isChatAction('chat.send'));
});

test('the list has only the waiting agents of the shared folder, each with its question and what it waits for', async () => {
  const { paired } = fixture();
  const out = await paired.run('w1', 'chats.list');
  assert.equal(out.text, '3 conversations wait for you.');
  assert.deepEqual(out.chats, [
    {
      id: 'c-done',
      title: 'Opening hours',
      question: 'Done. Which colour for the header?',
      waits: 'answer',
      since: '2026-12-26T10:00:03.000Z',
    },
    { id: 'c-asks', title: 'Claude Code', question: 'Bash asks for your yes: npm test', waits: 'approval' },
    { id: 'c-question', title: 'Claude Code', question: 'Blue or green?', waits: 'approval' },
  ]);
  assert.deepEqual(await paired.run('w2', 'chats.list'), {
    text: '1 conversation waits for you.',
    chats: [{ id: 'c-other', title: 'Claude Code', question: 'Finished. Waits for your next message.', waits: 'answer' }],
  });
  assert.deepEqual(await paired.run('w3', 'chats.list'), { text: 'No conversation waits for you.', chats: [] });
  // never more rows than the relay takes
  const many = createPairedChats({
    list: () => Array.from({ length: 30 }, (_, n) => chat(`c${n}`)),
    open: () => ({ items: [] }),
    say: () => true,
    allowed: () => true,
  });
  assert.equal((await many.run('w1', 'chats.list')).chats.length, 20);
});

test('a read is what was said, never what a tool read from a file, and the oldest lines go first when it is long', async () => {
  const { paired } = fixture();
  const text = (await paired.run('w1', 'chat.read', { chat: 'c-done' })).text;
  assert.equal(text, 'You: Add the opening hours\n\nTool: Done. Which colour for the header?');
  assert.doesNotMatch(text, /hidden-in-a-file|\.env/);
  assert.equal((await paired.run('w1', 'chat.read', { chat: 'c-other' })).text, 'That conversation is not on the shared folder.');
  assert.equal((await paired.run('w1', 'chat.read', { chat: 'c-asks' })).text, 'Nothing was said in this conversation yet.');
  const long = createPairedChats({
    list: () => [chat('c')],
    open: () => ({ items: Array.from({ length: 40 }, (_, n) => ({ kind: 'assistant', id: `a${n}`, text: `${n} ${'word '.repeat(80)}` })) }),
    say: () => true,
    allowed: () => true,
  });
  const cut = (await long.run('w1', 'chat.read', { chat: 'c' })).text;
  assert.ok(cut.startsWith('Earlier messages are not shown.\n\n'));
  assert.ok(cut.length <= 7100);
  assert.match(cut, /Tool: 39 word/);
  assert.doesNotMatch(cut, /Tool: 0 word/);
});

test('an answer goes only into a conversation that waits for words, only while allowed, and says where it came from', async () => {
  const off = fixture({ allowed: false });
  const refused = await off.paired.run('w1', 'chat.reply', { chat: 'c-done', text: 'Blue', device: 'Mobile' });
  assert.match(refused.text, /off on the computer/);
  assert.deepEqual(off.says, []);
  assert.equal(refused.chats.length, 3, 'the waiting list comes with the answer');

  const { paired, says } = fixture();
  const words = async (id, text = 'Blue') => (await paired.run('w1', 'chat.reply', { chat: id, text, device: 'Mobile' })).text;
  assert.equal(await words('c-other'), 'That conversation is not on the shared folder.');
  assert.equal(await words('c-asks'), 'This conversation asks for a yes or no on the computer. Answer it there.');
  assert.equal(await words('c-working'), 'This conversation is not waiting for an answer.');
  assert.equal(await words('c-idle'), 'This conversation is not waiting for an answer.');
  // a quiet conversation takes an answer only when the tool spoke last (seen on the computer, never answered);
  // one where the person spoke last, or nobody yet, takes nothing from a device
  const quiet = (items) =>
    createPairedChats({
      list: () => [chat('q', { activity: 'idle', why: null })],
      open: () => ({ items }),
      say: () => true,
      allowed: () => true,
    });
  assert.equal(await quiet(items.done).reply('w1', 'q', 'Blue', 'Web'), 'Answer sent.');
  assert.equal(await quiet(items.done.slice(0, 1)).reply('w1', 'q', 'Blue', 'Web'), 'This conversation is not waiting for an answer.');
  assert.equal(await quiet([]).reply('w1', 'q', 'Blue', 'Web'), 'This conversation is not waiting for an answer.');
  assert.equal((await quiet(items.done).run('w1', 'chats.list')).chats[0].waits, 'answer');
  assert.deepEqual((await quiet([]).run('w1', 'chats.list')).chats, []);
  assert.equal(await words('c-done', '  \u0007 \u200b '), 'Write something first.');
  // one character over the limit is refused whole, never cut to fit (a cut answer could say something else)
  assert.equal(await words('c-done', 'a'.repeat(ANSWER_MAX + 1)), 'The answer is too long: at most 2,000 characters.');
  assert.equal(
    await words('c-done', `  Blue,\nplease. ${'a'.repeat(ANSWER_MAX)}\u0007`),
    'The answer is too long: at most 2,000 characters.',
  );
  assert.deepEqual(says, []);
  // the limit counts the words as they are given to the tool: blanks around and marks that are not written do not
  assert.equal(await words('c-done', `  Blue,\nplease.\u0007 ${'a'.repeat(ANSWER_MAX - 14)}  `), 'Answer sent.');
  assert.equal(says.length, 1);
  assert.equal(says[0].id, 'c-done');
  assert.equal(says[0].note, 'Answered from your phone.');
  assert.ok(says[0].text.startsWith('Blue,\nplease. '));
  assert.equal(says[0].text.length, ANSWER_MAX);
  assert.ok(!says[0].text.includes('\u0007'));
  const web = await paired.run('w1', 'chat.reply', { chat: 'c-done', text: 'Green', device: 'Web' });
  assert.equal(says[1].note, 'Answered from your browser.');
  assert.equal(web.text, 'Answer sent.');

  const failing = fixture({ said: false });
  assert.match(await failing.paired.reply('w1', 'c-done', 'Blue', 'Web'), /could not be given/);
  const throwing = createPairedChats({
    list: () => [chat('c')],
    open: () => ({ items: [] }),
    say: () => {
      throw new Error('gone');
    },
    allowed: () => true,
  });
  assert.match(await throwing.reply('w1', 'c', 'Blue', 'Web'), /could not be given/);
  await assert.rejects(paired.run('w1', 'chat.send', { chat: 'c-done', text: 'Blue' }), /Unknown action/);
});
