'use strict';

/**
 * chat-every-tool.test.js — the conversations of Gemini CLI, Cursor Agent and opencode read as the same messages
 * Claude Code's and Codex's become, from recorded samples of each tool's own files (test/transcripts); each
 * tool's session found by the folder it runs in; and a tool's file on another computer read through ssh, piece by
 * piece, into a mirror here. Run without Electron.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { remotePath, posixShell } = require('./fixtures/posix-host.cjs');

const { createGeminiDecoder, findGeminiSession, geminiProjectDirs, projectHash } = require('../src/main/transcript-gemini');
const {
  readCursorStore,
  createCursorReader,
  cursorSessions,
  findCursorSession,
  cursorFolder,
  personText,
} = require('../src/main/transcript-cursor');
const {
  readOpencodeSession,
  createOpencodeReader,
  opencodeSessions,
  findOpencodeSession,
  splitKey,
} = require('../src/main/transcript-opencode');
const { createStoreReader } = require('../src/main/transcript-store');
const { parseChunk, decoderOf, STORES, createTranscripts } = require('../src/main/transcript');
const { listSessions, aboutSession, findSession, formatOf, CHAT_AGENTS } = require('../src/main/sessions');
const { remoteChatLine, remoteChatOf, createRemoteChats, cleanPath } = require('../src/main/remote-chat');
const { AGENTS } = require('../src/main/agents');
const { writeCursorStore, writeOpencodeDb, samples } = require('./transcripts/make-stores');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-every-tool-')));
const kinds = (items) => items.map((i) => i.kind);
const aged = (file, minutesAgo) => {
  const at = new Date(Date.now() - minutesAgo * 60000);
  fs.utimesSync(file, at, at);
};

test('Gemini CLI: its session file becomes the same messages; a call is shown once and its answer when the patch arrives', () => {
  const site = path.join(tmp(), 'site');
  const { gemini } = samples(site);
  const items = parseChunk(gemini, '', createGeminiDecoder()).items;
  assert.deepEqual(kinds(items), [
    'user',
    'thinking',
    'assistant',
    'tool',
    'tool',
    'usage',
    'result',
    'result',
    'assistant',
    'tool',
    'result',
    'tool',
    'result',
    'usage',
    'title',
    'note',
    'note',
  ]);
  const [user, thought, said, read, run, usage, readBack, runBack] = items;
  assert.equal(user.text, 'Add the opening hours to the contact page');
  assert.equal(thought.text, 'Finding the page\nThe hours belong on the contact page; I read it before I change it.');
  assert.equal(said.text, 'I will read the contact page first.');
  // its tools under the names the window knows, with the file under the key the window reads
  assert.deepEqual([read.name, read.summary, read.id, read.at], ['Read', '/site/contact.html', 'call-1', '2026-12-22T10:00:03.000Z']);
  assert.deepEqual([run.name, run.summary, run.detail], ['Bash', 'npm test', { text: 'npm test' }]);
  assert.deepEqual([usage.tokens, usage.model], [1960, 'gemini-2.5-pro']);
  // the answers: the first came in the first patch, the second (a failure) in the second; neither call twice
  assert.deepEqual([readBack.toolId, readBack.error, readBack.text], ['call-1', false, '<h1>Contact</h1>']);
  assert.deepEqual([runBack.toolId, runBack.error, runBack.text], ['call-2', true, '1 test failed']);
  assert.equal(items.filter((i) => i.kind === 'tool' && i.id === 'call-1').length, 1);
  // a replace is a card of the file with its lines; a to-do list is read as one
  const edit = items.find((i) => i.name === 'Edit');
  assert.deepEqual(edit.files, [{ path: '/site/contact.html', added: 2, removed: 1 }]);
  assert.deepEqual(edit.detail, { before: '<p>Hours</p>', after: '<p>8 to 18</p>\n<p>Saturday 9 to 13</p>' });
  const todos = items.find((i) => i.name === 'TodoWrite');
  assert.deepEqual(todos.todos, [
    { text: 'Hours on the contact page', status: 'done' },
    { text: 'Hours in the footer', status: 'todo' },
  ]);
  // the name Gemini gave the conversation, a note it wrote, and the conversation taken back
  assert.equal(items.find((i) => i.kind === 'title').text, 'Opening hours');
  assert.deepEqual(
    items.slice(-2).map((i) => i.text),
    ['Context compacted.', 'The conversation was taken back to an earlier message.'],
  );
  assert.equal(
    new Set(items.filter((i) => i.kind !== 'usage' && i.kind !== 'title').map((i) => i.id)).size,
    14,
    'every message has a name of its own',
  );
  assert.deepEqual(createGeminiDecoder()({ type: 'user', content: 'no id' }), [], 'a record without an id is none of the messages');
  assert.deepEqual(createGeminiDecoder()(null), []);
});

test('Gemini CLI: its session is found by the project folder its registry names, or by the hash of the path', () => {
  const home = tmp();
  const site = path.join(tmp(), 'my site');
  const other = path.join(tmp(), 'other');
  fs.mkdirSync(site);
  fs.mkdirSync(other);
  const { gemini } = samples(site);
  // the registry of its newer versions: the folder's path → a short id; its earlier versions: the hash
  fs.writeFileSync(path.join(home, 'projects.json'), JSON.stringify({ projects: { [site]: 'my-site', [other]: 'other' } }));
  const byId = path.join(home, 'tmp', 'my-site', 'chats');
  const byHash = path.join(home, 'tmp', projectHash(site), 'chats');
  assert.deepEqual(geminiProjectDirs(home, site), [byId, byHash]);
  fs.mkdirSync(byId, { recursive: true });
  fs.mkdirSync(byHash, { recursive: true });
  fs.mkdirSync(path.join(home, 'tmp', 'other', 'chats'), { recursive: true });
  const write = (dir, name, text, minutesAgo) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, text);
    aged(file, minutesAgo);
    return file;
  };
  const older = write(
    byHash,
    'session-2026-12-22T09-00-1a2b3c4d.jsonl',
    gemini.replace('7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f', '1a2b3c4d-0000-4000-8000-000000000001'),
    60,
  );
  const newer = write(byId, 'session-2026-12-22T10-00-7c1d2e3f.jsonl', gemini, 2);
  write(path.join(home, 'tmp', 'other', 'chats'), 'session-2026-12-22T10-30-99999999.jsonl', gemini, 1);
  // a helper's session (a subagent) is not a conversation of the person
  write(byId, 'session-2026-12-22T10-10-sub.jsonl', gemini.replace('"kind":"main"', '"kind":"subagent"'), 1);
  write(byId, 'notes.txt', 'not a session', 1);

  const since = Date.now() - 10 * 60000;
  assert.equal(findGeminiSession({ cwd: site, since, home }), newer, 'the newest written since the start');
  assert.equal(findGeminiSession({ cwd: site, since: Date.now() + 60000, home }), null, 'nothing written since: not yet');
  assert.equal(findSession('gemini', { cwd: site, since, env: { ORKOSI_DESKTOP_GEMINI_HOME: home } }), newer);
  // the earlier conversations of the folder: both, newest first, named by the first words and Gemini's own title
  const list = listSessions({ cwd: site, agents: ['gemini'], env: { ORKOSI_DESKTOP_GEMINI_HOME: home } });
  assert.deepEqual(
    list.map((s) => [s.agent, s.id, s.title, s.first, s.file]),
    [
      ['gemini', '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f', 'Opening hours', 'Add the opening hours to the contact page', newer],
      ['gemini', '1a2b3c4d-0000-4000-8000-000000000001', 'Opening hours', 'Add the opening hours to the contact page', older],
    ],
  );
  assert.deepEqual(aboutSession(newer, 'gemini'), { first: 'Add the opening hours to the contact page', title: 'Opening hours' });
});

test('Cursor Agent: its store becomes the same messages, in the order of its root; what Cursor writes for itself is left out', () => {
  const home = tmp();
  const site = path.join(tmp(), 'site');
  fs.mkdirSync(site);
  const { cursor } = samples(site);
  const dir = path.join(home, 'chats', cursorFolder(site), 'd4158f57-150a-41c5-b4db-fd86e7654678');
  writeCursorStore(dir, { cwd: site, name: cursor.name, messages: cursor.messages });

  const read = readCursorStore(path.join(dir, 'store.db'));
  assert.equal(read.title, 'Opening hours');
  assert.deepEqual(kinds(read.items), ['user', 'assistant', 'tool', 'tool', 'result', 'result', 'thinking', 'tool', 'result', 'assistant']);
  const [user, said, readCall, shell, readBack, shellBack, thought, edit, refused, last] = read.items;
  // the person's words without what Cursor wraps around them; its system message, its folder notes and the
  // query it writes for itself after a notification are not messages of the person
  assert.equal(user.text, 'Add the opening hours to the contact page');
  assert.equal(
    personText('<timestamp>now</timestamp>\n<system_notification>done</system_notification>\n<user_query>Briefly inform</user_query>'),
    '',
  );
  assert.equal(personText('<user_info>\nOS: darwin\n</user_info>'), '');
  assert.equal(personText('plain words'), 'plain words');
  assert.equal(said.text, "I'll read the contact page, then add the hours.");
  // its tools under the names the window knows (Shell is a command, StrReplace a change with its lines)
  assert.deepEqual([readCall.name, readCall.summary, readCall.id], ['Read', '/site/contact.html', 'call-1\nfc_1']);
  assert.deepEqual([shell.name, shell.summary, shell.detail], ['Bash', 'npm test', { text: 'npm test' }]);
  assert.deepEqual([readBack.toolId, readBack.error, readBack.text], ['call-1\nfc_1', false, '<h1>Contact</h1>']);
  assert.deepEqual([shellBack.toolId, shellBack.error], ['call-2\nfc_2', false]);
  assert.match(shellBack.text, /sent to the background/);
  // an empty thought (Cursor keeps only its signature) is not shown; a written one is
  assert.equal(thought.text, 'The command went to the background; I wait for it.');
  assert.deepEqual([edit.name, edit.files], ['Edit', [{ path: '/site/contact.html', added: 2, removed: 1 }]]);
  assert.deepEqual([refused.toolId, refused.error, refused.text], ['call-3\nfc_3', true, 'Rejected: the person said no']);
  assert.equal(last.text, 'The tests passed. The hours are on the **contact page** now.');
  assert.equal(new Set(read.items.map((i) => i.id)).size, read.items.length, 'every message has a name of its own');

  // followed while it grows: a look answers only what was added; the chat is read by the reader transcript.js uses
  const reader = createCursorReader(path.join(dir, 'store.db'));
  assert.equal(reader.look().items.length, 11, 'the messages and the name');
  assert.deepEqual(
    reader.look().items.map((i) => i.kind),
    ['title'],
    'nothing new: only the name is said again',
  );
  writeCursorStore(dir, {
    cwd: site,
    name: cursor.name,
    messages: [...cursor.messages, { role: 'user', content: [{ type: 'text', text: '<user_query>And the footer</user_query>' }] }],
  });
  const grown = reader.look();
  assert.deepEqual(
    grown.items.filter((i) => i.kind !== 'title').map((i) => i.text),
    ['And the footer'],
  );
  assert.equal(grown.reset, undefined);
  // the conversation taken back (a message gone): the chat starts again with what is there
  writeCursorStore(dir, { cwd: site, name: cursor.name, messages: cursor.messages.slice(0, 4) });
  const back = reader.look();
  assert.equal(back.reset, true);
  assert.deepEqual(kinds(back.items.filter((i) => i.kind !== 'title')), ['user', 'assistant', 'tool', 'tool']);
  assert.equal(readCursorStore(path.join(home, 'none.db')), null, 'a store that is not there cannot be read now');
  assert.equal(STORES.cursor, createCursorReader);
});

test('Cursor Agent: its chat is found by the folder it runs in and the moment the terminal started', () => {
  const home = tmp();
  const site = path.join(tmp(), 'site');
  const other = path.join(tmp(), 'other');
  fs.mkdirSync(site);
  fs.mkdirSync(other);
  const { cursor } = samples(site);
  const now = Date.now();
  const chat = (dir, id, cwd, createdAtMs, name = 'New Agent') => {
    const folder = path.join(home, 'chats', cursorFolder(dir), id);
    writeCursorStore(folder, { cwd, name, messages: cursor.messages, createdAtMs, updatedAtMs: createdAtMs + 1000 });
    return path.join(folder, 'store.db');
  };
  const old = chat(site, 'e93668e3-d118-4985-9e5c-a0ab57c7cae7', site, now - 3600000);
  const fresh = chat(site, '374f40f8-0088-4194-ac84-4c77c22fa8d2', site, now - 2000, 'Opening hours');
  chat(other, '6404a32d-ae48-4005-9f7f-ddaea3162e65', other, now - 1000);
  // a folder whose meta names another cwd (the same hash cannot happen, but the meta is what is trusted)
  const stray = path.join(home, 'chats', cursorFolder(site), '65e2b21d-0d7c-4a55-9e2f-93af931c8cfb');
  writeCursorStore(stray, { cwd: other, messages: cursor.messages, createdAtMs: now });

  assert.equal(findCursorSession({ cwd: site, since: now - 10000, home }), fresh);
  assert.equal(findCursorSession({ cwd: site, since: now + 60000, home }), null);
  assert.deepEqual(
    cursorSessions({ cwd: site, home }).map((s) => [s.id, s.file]),
    [
      ['374f40f8-0088-4194-ac84-4c77c22fa8d2', fresh],
      ['e93668e3-d118-4985-9e5c-a0ab57c7cae7', old],
    ],
  );
  const env = { ORKOSI_DESKTOP_CURSOR_HOME: home };
  assert.equal(findSession('cursor', { cwd: site, since: now - 10000, env }), fresh);
  const list = listSessions({ cwd: site, agents: ['cursor'], env });
  assert.deepEqual(
    list.map((s) => [s.agent, s.id, s.title, s.first]),
    [
      ['cursor', '374f40f8-0088-4194-ac84-4c77c22fa8d2', 'Opening hours', 'Add the opening hours to the contact page'],
      ['cursor', 'e93668e3-d118-4985-9e5c-a0ab57c7cae7', null, 'Add the opening hours to the contact page'],
    ],
  );
  assert.deepEqual(aboutSession(fresh, 'cursor'), { first: 'Add the opening hours to the contact page', title: 'Opening hours' });
});

test('opencode: its database becomes the same messages; a call still running has no answer yet, one that failed says so', () => {
  const home = tmp();
  const site = path.join(tmp(), 'site');
  fs.mkdirSync(site);
  const { opencode } = samples(site);
  const file = path.join(home, 'opencode.db');
  writeOpencodeDb(file, opencode);
  const key = `${file}#${opencode.session.id}`;
  assert.deepEqual(splitKey(key), { db: file, session: opencode.session.id });
  assert.equal(splitKey('/x/opencode.db'), null);

  const read = readOpencodeSession(key);
  assert.equal(read.title, 'Opening hours');
  assert.deepEqual(kinds(read.items), [
    'user',
    'thinking',
    'assistant',
    'tool',
    'result',
    'tool',
    'result',
    'tool',
    'result',
    'tool',
    'assistant',
    'usage',
    'note',
    'note',
  ]);
  const [user, thought, said, readCall, readBack, edit, editBack, bash, bashBack, todos, last, usage, compacted, stopped] = read.items;
  assert.deepEqual([user.text, user.at], ['Add the opening hours to the contact page', '2026-12-22T10:20:01.000Z']);
  assert.equal(thought.text, 'The hours belong on the contact page.');
  assert.equal(said.text, 'I will read the contact page first.');
  // its tools under the names the window knows, its keys under the window's
  assert.deepEqual([readCall.name, readCall.summary, readCall.id], ['Read', '/site/contact.html', 'call_r1']);
  assert.deepEqual([readBack.toolId, readBack.text, readBack.error], ['call_r1', '<h1>Contact</h1>', false]);
  assert.deepEqual(
    [edit.name, edit.files, edit.detail],
    [
      'Edit',
      [{ path: '/site/contact.html', added: 2, removed: 1 }],
      { before: '<p>Hours</p>', after: '<p>8 to 18</p>\n<p>Saturday 9 to 13</p>' },
    ],
  );
  assert.equal(editBack.toolId, 'call_e1');
  assert.deepEqual([bash.name, bash.summary, bashBack.error, bashBack.text], ['Bash', 'npm test', true, '1 test failed']);
  // a to-do list still being written: the call, no answer yet
  assert.deepEqual(todos.todos, [
    { text: 'Hours on the contact page', status: 'done' },
    { text: 'Hours in the footer', status: 'todo' },
  ]);
  assert.equal(read.items.filter((i) => i.kind === 'result' && i.toolId === 'call_t1').length, 0);
  assert.equal(last.text, 'The hours are on the **contact page** now.');
  assert.deepEqual([usage.tokens, usage.model], [2570, 'claude-sonnet-4-5']);
  assert.equal(compacted.text, 'The conversation so far was summarised to make room.');
  assert.equal(stopped.text, 'Stopped by you.');
  assert.equal(new Set(read.items.filter((i) => i.kind !== 'usage').map((i) => i.id)).size, 13, 'every message has a name of its own');

  // followed while it grows: the call that was running gets its answer, and only that is new
  const reader = createOpencodeReader(key);
  assert.equal(reader.look().items.length, 15);
  const done = structuredClone(opencode);
  const part = done.messages[1].parts[5];
  part.data.state = { status: 'completed', input: part.data.state.input, content: [{ type: 'text', text: 'ok' }] };
  writeOpencodeDb(file, done);
  const grown = reader.look();
  assert.deepEqual(
    grown.items.filter((i) => i.kind !== 'title' && i.kind !== 'usage').map((i) => [i.kind, i.toolId, i.text]),
    [['result', 'call_t1', 'ok']],
  );
  assert.equal(readOpencodeSession(`${file}#ses_none`).items.length, 0, 'a session that is not there has no messages');
  assert.equal(readOpencodeSession(`${home}/none.db#ses_1`), null);
  assert.equal(STORES.opencode, createOpencodeReader);
});

test('opencode: its session is found by the folder it runs in and the moment the terminal started', () => {
  const home = tmp();
  const site = path.join(tmp(), 'site');
  const other = path.join(tmp(), 'other');
  fs.mkdirSync(site);
  fs.mkdirSync(other);
  const { opencode } = samples(site);
  const file = path.join(home, 'opencode.db');
  const now = Date.now();
  const session = (id, directory, time_created, title = null, parent_id = null) => ({
    session: { ...opencode.session, id, directory, title, parent_id, time_created, time_updated: time_created + 500 },
    messages: opencode.messages.map((m) => ({ ...m, id: `${id}-${m.id}` })),
  });
  writeOpencodeDb(file, session('ses_old00000000000000000000000000', site, now - 3600000, 'Earlier'));
  writeOpencodeDb(file, session('ses_new00000000000000000000000000', site, now - 2000));
  writeOpencodeDb(file, session('ses_other0000000000000000000000000', other, now - 1000, 'Elsewhere'));
  writeOpencodeDb(file, session('ses_child000000000000000000000000', site, now - 500, 'A helper', 'ses_new00000000000000000000000000'));

  assert.equal(findOpencodeSession({ cwd: site, since: now - 10000, home }), `${file}#ses_new00000000000000000000000000`);
  assert.equal(findOpencodeSession({ cwd: site, since: now + 60000, home }), null);
  assert.equal(findOpencodeSession({ cwd: site, since: 0, home: tmp() }), null, 'no database: nothing');
  const env = { ORKOSI_DESKTOP_OPENCODE_HOME: home };
  assert.equal(findSession('opencode', { cwd: site, since: now - 10000, env }), `${file}#ses_new00000000000000000000000000`);
  assert.deepEqual(
    opencodeSessions({ cwd: site, home }).map((s) => [s.id, s.title]),
    [
      ['ses_new00000000000000000000000000', null],
      ['ses_old00000000000000000000000000', 'Earlier'],
    ],
    'the folder’s own, newest first; a helper’s session under another is not listed',
  );
  const list = listSessions({ cwd: site, agents: ['opencode'], env });
  assert.deepEqual(
    list.map((s) => [s.agent, s.id, s.title, s.first]),
    [
      ['opencode', 'ses_new00000000000000000000000000', null, 'Add the opening hours to the contact page'],
      ['opencode', 'ses_old00000000000000000000000000', 'Earlier', 'Add the opening hours to the contact page'],
    ],
  );
  // OPENCODE_DB names another database
  const elsewhere = path.join(tmp(), 'mine.db');
  writeOpencodeDb(elsewhere, session('ses_mine0000000000000000000000000', site, now - 100));
  assert.equal(
    findOpencodeSession({ cwd: site, since: now - 10000, home, env: { OPENCODE_DB: elsewhere } }),
    `${elsewhere}#ses_mine0000000000000000000000000`,
  );
});

test('every tool whose conversation is read is followed by its own format; the others are not a chat', () => {
  assert.deepEqual(CHAT_AGENTS, ['claude', 'codex', 'gemini', 'cursor', 'opencode']);
  for (const agent of CHAT_AGENTS) assert.equal(formatOf(agent), agent);
  assert.equal(formatOf('aider'), 'claude');
  assert.equal(findSession('claude', { cwd: '/x', since: 0 }), null, 'Claude Code names its own file');
  assert.equal(findSession('aider', { cwd: '/x', since: 0 }), null);
  const byId = Object.fromEntries(AGENTS.map((a) => [a.id, a]));
  for (const id of CHAT_AGENTS) assert.equal(byId[id].canChat, true, `${id} can be a chat`);
  // on another computer, only a tool whose file of lines can be read through ssh
  assert.deepEqual(
    CHAT_AGENTS.filter((id) => byId[id].remoteChat),
    ['claude', 'codex', 'gemini'],
  );
  assert.equal(byId.aider.canChat, undefined);
  assert.equal(typeof decoderOf('gemini'), 'function');
  assert.notEqual(decoderOf('gemini'), decoderOf('gemini'), 'a decoder of its own each time: it keeps what it saw');

  // a reader over a store: only what was not told yet, and a start again when something told is gone
  let all = [{ kind: 'user', id: 'a', text: 'one' }];
  const reader = createStoreReader(() => all);
  assert.deepEqual(reader.look(), { items: all });
  all = [...all, { kind: 'assistant', id: 'b', text: 'two' }];
  assert.deepEqual(
    reader.look().items.map((i) => i.id),
    ['b'],
  );
  all = [all[1]];
  assert.deepEqual(reader.look(), { items: [all[0]], reset: true });
  const failing = createStoreReader(() => {
    throw new Error('locked');
  });
  assert.deepEqual(failing.look(), { items: [] }, 'a store that cannot be read now: nothing, and no failure');
});

test('a store is followed by transcript.js like a file: the chat is told what was added, with the tool’s name for it', () => {
  const home = tmp();
  const site = path.join(tmp(), 'site');
  fs.mkdirSync(site);
  const { cursor } = samples(site);
  const dir = path.join(home, 'chats', cursorFolder(site), 'd4158f57-150a-41c5-b4db-fd86e7654678');
  writeCursorStore(dir, { cwd: site, name: 'New Agent', messages: cursor.messages.slice(0, 3) });
  const told = [];
  const titles = [];
  const transcripts = createTranscripts({
    emit: (channel, payload) => told.push(payload),
    everyMs: 100000,
    onTitle: (id, title) => titles.push(title),
  });
  const opened = transcripts.open('t1');
  assert.deepEqual([opened.known, opened.items], [false, []]);
  transcripts.follow('t1', path.join(dir, 'store.db'), 'cursor');
  assert.equal(told.length, 1);
  assert.deepEqual([told[0].reset, told[0].known, kinds(told[0].items), told[0].title], [true, true, ['user'], 'Add the opening hours']);
  assert.deepEqual(titles, ['Add the opening hours'], 'named from the first message while Cursor gives no name');
  writeCursorStore(dir, { cwd: site, name: 'Opening hours', messages: cursor.messages.slice(0, 4) });
  transcripts.tick();
  assert.equal(told.length, 2);
  assert.deepEqual([kinds(told[1].items), told[1].title], [['assistant', 'tool', 'tool'], 'Opening hours']);
  assert.deepEqual(titles.at(-1), 'Opening hours', 'Cursor named it: the name is taken');
  transcripts.tick();
  assert.equal(told.length, 2, 'nothing new: nothing said');
  transcripts.close('t1');
  transcripts.forget('t1');
});

test('on another computer: one sh line finds the tool’s file there and hands over what it gained; the pieces fill a mirror here', async () => {
  const home = tmp();
  const cwd = path.join(home, 'code', 'site');
  const site = remotePath(cwd);
  fs.mkdirSync(cwd, { recursive: true });
  const since = Date.now() - 60000;
  // (the other computer's shell: its home, and none of the tool folders this computer's own session may name)
  const env = { ...process.env, HOME: remotePath(home) };
  delete env.CLAUDE_CONFIG_DIR;
  delete env.CODEX_HOME;
  const shell = posixShell();
  const run = (line) => execFileSync(shell, ['-c', 'PATH=/usr/bin:/bin; ' + line], { env, encoding: 'buffer', cwd });

  // Claude Code there: the newest file of the project's folder written since the start
  const projects = path.join(home, '.claude', 'projects', site.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(projects, { recursive: true });
  const stale = path.join(projects, 'old.jsonl');
  fs.writeFileSync(stale, '{"type":"user","uuid":"u0","message":{"role":"user","content":"before"}}\n');
  aged(stale, 30);
  const live = path.join(projects, 'live.jsonl');
  fs.writeFileSync(live, '{"type":"user","uuid":"u1","message":{"role":"user","content":"héllo"}}\n');
  let got = remoteChatOf(run(remoteChatLine({ dir: site, agent: 'claude', since })));
  assert.equal(got.file, remotePath(live));
  assert.equal(got.size, fs.statSync(live).size);
  assert.equal(got.bytes.toString('utf8'), fs.readFileSync(live, 'utf8'));
  // the next look names the file and reads from where it was: only what was added
  fs.appendFileSync(live, '{"type":"assistant","uuid":"u2","message":{"role":"assistant","content":[{"type":"text","text":"hi"}]}}\n');
  const more = remoteChatOf(run(remoteChatLine({ dir: site, agent: 'claude', since, file: remotePath(live), offset: got.bytes.length })));
  assert.equal(more.file, remotePath(live));
  assert.match(more.bytes.toString('utf8'), /^\{"type":"assistant"/);
  assert.equal(more.bytes.length, fs.statSync(live).size - got.bytes.length);
  // nothing written since the start: no file
  assert.deepEqual(remoteChatOf(run(remoteChatLine({ dir: site, agent: 'claude', since: Date.now() + 3600000 }))), {
    file: null,
    size: 0,
    bytes: Buffer.alloc(0),
  });

  // Codex there: the session that names the folder on its first line, among the files of the day
  const d = new Date();
  const day = path.join(
    home,
    '.codex',
    'sessions',
    String(d.getFullYear()),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  );
  fs.mkdirSync(day, { recursive: true });
  fs.writeFileSync(
    path.join(day, 'rollout-a.jsonl'),
    `${JSON.stringify({ type: 'session_meta', payload: { id: 'a', cwd: '/elsewhere' } })}\n`,
  );
  const codex = path.join(day, 'rollout-b.jsonl');
  fs.writeFileSync(codex, `${JSON.stringify({ type: 'session_meta', payload: { id: 'b', cwd: site } })}\n`);
  got = remoteChatOf(run(remoteChatLine({ dir: site, agent: 'codex', since })));
  assert.equal(got.file, remotePath(codex));
  // Gemini CLI there: the session whose first line carries the hash of the folder's path
  const chats = path.join(home, '.gemini', 'tmp', 'site', 'chats');
  fs.mkdirSync(chats, { recursive: true });
  fs.writeFileSync(
    path.join(chats, 'session-2026-12-22T10-00-other.jsonl'),
    `${JSON.stringify({ sessionId: 'x', projectHash: 'ffff' })}\n`,
  );
  const gem = path.join(chats, 'session-2026-12-22T10-01-mine.jsonl');
  fs.writeFileSync(gem, `${JSON.stringify({ sessionId: 'y', projectHash: projectHash(site) })}\n`);
  got = remoteChatOf(run(remoteChatLine({ dir: site, agent: 'gemini', since })));
  assert.equal(got.file, remotePath(gem));
  // a file named back to that computer is a plain path, never words its shell reads
  assert.equal(cleanPath("/tmp/it's"), null);
  assert.equal(cleanPath('/tmp/a b.jsonl'), '/tmp/a b.jsonl');
  assert.equal(cleanPath('relative.jsonl'), null);
  assert.deepEqual(remoteChatOf(Buffer.from('a login banner\n')), { file: null, size: 0, bytes: Buffer.alloc(0) });
  assert.deepEqual(remoteChatOf(Buffer.from(`banner\norkosi-chat:${remotePath(live)}\n`)), {
    file: remotePath(live),
    size: 0,
    bytes: Buffer.alloc(0),
  });

  // the mirror: each piece is appended, the chat follows the mirror, and the terminal's end stops the looks
  const pieces = [];
  let running = true;
  const mirrors = path.join(tmp(), 'remote-chats');
  const followed = [];
  const remoteChats = createRemoteChats({
    remote: {
      chatPiece: async (host, dir, agent, at) => (
        pieces.push({ host, dir, agent, at }),
        remoteChatOf(run(remoteChatLine({ dir, agent, ...at })))
      ),
    },
    transcripts: { follow: (id, file, format) => followed.push([id, file, format]) },
    terminals: { startOf: () => ({ agent: 'claude', startedAt: since, workspaceId: 'w1', running }), setTranscript: () => true },
    workspaces: { byId: () => ({ id: 'w1', remote: { host: 'dev', dir: site } }) },
    formatOf,
    dir: mirrors,
    everyMs: 100000,
  });
  assert.equal(remoteChats.has('t1'), true);
  assert.equal(remoteChats.open('t1'), null, 'not found yet: nothing to read');
  await remoteChats.look('t1');
  const mirror = remoteChats.fileOf('t1');
  assert.ok(mirror && mirror.startsWith(mirrors));
  assert.deepEqual(followed, [['t1', mirror, 'claude']]);
  assert.equal(fs.readFileSync(mirror, 'utf8'), fs.readFileSync(live, 'utf8'));
  assert.deepEqual(
    [pieces[0].host, pieces[0].dir, pieces[0].agent, pieces[0].at.file, pieces[0].at.offset],
    ['dev', site, 'claude', null, 0],
  );
  fs.appendFileSync(live, '{"type":"user","uuid":"u3","message":{"role":"user","content":"more"}}\n');
  running = false;
  await remoteChats.look('t1');
  assert.equal(fs.readFileSync(mirror, 'utf8'), fs.readFileSync(live, 'utf8'), 'the piece added went into the mirror');
  assert.equal(pieces[1].at.file, remotePath(live), 'the second look names the file: no search');
  assert.equal(followed.length, 1, 'followed once');
  remoteChats.forget('t1');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(fs.existsSync(mirror), false, 'the mirror goes with its terminal');
  const none = createRemoteChats({
    remote: {},
    transcripts: {},
    terminals: { startOf: () => ({ agent: 'cursor', workspaceId: 'w1' }) },
    workspaces: { byId: () => ({ remote: { host: 'dev', dir: site } }) },
    formatOf,
    dir: mirrors,
  });
  assert.equal(none.has('t2'), false, 'Cursor Agent keeps a database there: not read from here');
});
