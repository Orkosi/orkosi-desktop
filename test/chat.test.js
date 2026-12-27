'use strict';

/**
 * chat.test.js — a coding tool's conversation as messages, run without Electron: what each line of the tool's own
 * file becomes, the file followed while it grows, and a message of the chat typed into the tool's terminal.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createTranscripts, itemsOf, parseChunk, transcriptFile, personText, summaryOf } = require('../src/main/transcript');
const { createTerminals } = require('../src/main/terminals');
const { createCodexDecoder, findCodexSession, sessionMeta } = require('../src/main/transcript-codex');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-chat-')));
const SESSION = '0f2a9c1e-5b7d-4e3a-9f10-aa11bb22cc33';
let n = 0;
const line = (record) =>
  `${JSON.stringify({ uuid: `u-${(n += 1)}`, timestamp: `2026-12-22T10:00:${String(n).padStart(2, '0')}.000Z`, ...record })}\n`;
const person = (content, more = {}) => line({ type: 'user', message: { role: 'user', content }, ...more });
const tool = (content, more = {}) => line({ type: 'assistant', message: { role: 'assistant', content }, ...more });

test('a line of the tool’s file becomes the messages a person reads, and the tool’s own notes become nothing', () => {
  const kinds = (record) => itemsOf(JSON.parse(record)).map((i) => i.kind);
  const one = (record) => itemsOf(JSON.parse(record))[0];

  // what the person wrote, as a string or as text blocks; what the tool wrapped around it is left out
  assert.equal(one(person('Add the opening hours')).text, 'Add the opening hours');
  assert.equal(
    one(person([{ type: 'text', text: '<system-reminder>\nnotes to itself\n</system-reminder>\nMake the footer blue' }])).text,
    'Make the footer blue',
  );
  assert.equal(personText('<command-name>/compact</command-name>\n<command-args>keep the plan</command-args>'), '/compact keep the plan');
  assert.deepEqual(kinds(person('<local-command-stdout>Compacted</local-command-stdout>')), []);
  assert.deepEqual(kinds(person('a note to itself', { isMeta: true })), []);
  assert.deepEqual(kinds(person('from a helper', { isSidechain: true })), []);
  assert.deepEqual(kinds(person('the summary', { isCompactSummary: true })), []);
  assert.deepEqual(one(person('[Request interrupted by user]')).text, 'Stopped by you.');

  // what the tool said, thought and did, in the order of the line
  const said = itemsOf(
    JSON.parse(
      tool([
        { type: 'thinking', thinking: 'The hours belong on the contact page.' },
        { type: 'text', text: 'I will add them to **contact.html**.' },
        {
          type: 'tool_use',
          id: 'toolu_1',
          name: 'Edit',
          input: { file_path: '/site/contact.html', old_string: '<p>Hours</p>', new_string: '<p>8 to 18</p>' },
        },
        { type: 'tool_use', id: 'toolu_2', name: 'Bash', input: { command: 'npm test\necho done', description: 'Run the tests' } },
      ]),
    ),
  );
  assert.deepEqual(
    said.map((i) => i.kind),
    ['thinking', 'assistant', 'tool', 'tool'],
  );
  assert.deepEqual(
    [said[2].name, said[2].summary, said[2].detail],
    ['Edit', '/site/contact.html', { before: '<p>Hours</p>', after: '<p>8 to 18</p>' }],
  );
  assert.deepEqual([said[3].summary, said[3].detail.text], ['npm test', 'npm test\necho done']);
  assert.equal(new Set(said.map((i) => i.id)).size, 4, 'every message has a name of its own');
  assert.equal(summaryOf('Grep', { pattern: 'opening', path: '/site' }), 'opening', 'a search is said by what it looks for');
  assert.deepEqual(kinds(tool([{ type: 'thinking', thinking: '' }])), [], 'a thought that was not kept is not shown');

  // what a tool answered belongs to its call; a failure is said
  const back = one(
    person([{ type: 'tool_result', tool_use_id: 'toolu_2', is_error: true, content: [{ type: 'text', text: '1 test failed' }] }]),
  );
  assert.deepEqual([back.kind, back.toolId, back.error, back.text], ['result', 'toolu_2', true, '1 test failed']);

  // a message written while the tool worked, the summary that made room, the name of the conversation
  assert.equal(
    one(line({ type: 'attachment', attachment: { type: 'queued_command', prompt: 'and the footer too', commandMode: 'prompt' } })).text,
    'and the footer too',
  );
  assert.deepEqual(
    kinds(line({ type: 'attachment', attachment: { type: 'queued_command', prompt: 'x', commandMode: 'task-notification' } })),
    [],
  );
  assert.deepEqual(kinds(line({ type: 'system', subtype: 'compact_boundary' })), ['note']);
  assert.deepEqual(itemsOf({ type: 'ai-title', aiTitle: 'Opening hours' }), [
    { kind: 'title', id: 'title', at: null, text: 'Opening hours' },
  ]);
  assert.deepEqual(kinds(line({ type: 'api-request', params: {} })), []);
  assert.deepEqual(itemsOf(null), []);

  // a piece of the file that ends in the middle of a line keeps that line for the next piece
  const whole = person('first') + person('second');
  const cutAt = whole.length - 20;
  const head = parseChunk(whole.slice(0, cutAt));
  assert.deepEqual(
    head.items.map((i) => i.text),
    ['first'],
  );
  assert.deepEqual(
    parseChunk(whole.slice(cutAt), head.rest).items.map((i) => i.text),
    ['second'],
  );
});

test('only the file a session names is followed', () => {
  const file = path.join(os.tmpdir(), 'projects', `${SESSION}.jsonl`);
  assert.equal(transcriptFile(file, SESSION), file);
  assert.equal(transcriptFile(path.join(os.tmpdir(), 'rollout-7.jsonl'), SESSION), path.join(os.tmpdir(), 'rollout-7.jsonl'));
  assert.equal(transcriptFile(path.join(os.tmpdir(), 'notes.txt'), SESSION), null);
  assert.equal(transcriptFile(`projects/${SESSION}.jsonl`, SESSION), null, 'a relative path');
  assert.equal(transcriptFile(file, '../x'), null);
  assert.equal(transcriptFile(undefined, SESSION), null);
});

test('a conversation is followed while it grows; a long one is read from its end; a new session starts the chat again', () => {
  const dir = tmp();
  const file = path.join(dir, `${SESSION}.jsonl`);
  const sent = [];
  const chats = createTranscripts({ emit: (channel, payload) => sent.push([channel, payload]), everyMs: 1000000 });

  // a terminal whose tool named no file yet: nothing to show, and it says so
  assert.deepEqual(chats.open('t1'), { known: false, items: [], title: null, usage: null, cutStart: false });
  chats.close('t1');

  fs.writeFileSync(file, person('Add the opening hours') + tool([{ type: 'text', text: 'On it.' }]));
  assert.equal(chats.follow('t1', file), true);
  assert.equal(chats.follow('t1', file), false, 'the same file again changes nothing');
  const first = chats.open('t1');
  assert.deepEqual([first.known, first.cutStart, first.items.map((i) => i.text)], [true, false, ['Add the opening hours', 'On it.']]);

  // nothing new: nothing is sent; then half a line, then its end and a title
  chats.tick();
  assert.equal(sent.length, 0);
  const next = tool([{ type: 'text', text: 'Done — the hours are on the contact page. ✔' }]);
  fs.appendFileSync(file, next.slice(0, 40));
  chats.tick();
  assert.equal(sent.length, 0, 'an unfinished line waits');
  fs.appendFileSync(file, next.slice(40) + JSON.stringify({ type: 'ai-title', aiTitle: 'Opening hours' }) + '\n');
  chats.tick();
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0][0], sent[0][1].id, sent[0][1].title], ['chat:items', 't1', 'Opening hours']);
  assert.deepEqual(
    sent[0][1].items.map((i) => i.text),
    ['Done — the hours are on the contact page. ✔'],
  );

  // a window that does not show the chat is not sent anything, and finds everything when it opens again
  chats.close('t1');
  fs.appendFileSync(file, person('Thanks'));
  chats.tick();
  assert.equal(sent.length, 1);
  assert.equal(chats.open('t1').items.length, 4);

  // the tool starts a new conversation (/clear): another file, the chat starts again and says so
  const other = path.join(dir, 'aaaaaaaa-0000-4000-8000-000000000001.jsonl');
  fs.writeFileSync(other, person('A new start'));
  chats.follow('t1', other);
  const reset = sent.at(-1)[1];
  assert.deepEqual([reset.reset, reset.known, reset.items.map((i) => i.text)], [true, true, ['A new start']]);
  chats.close('t1');

  // a very long file: only its end is read, starting at a whole line
  const long = path.join(dir, 'bbbbbbbb-0000-4000-8000-000000000002.jsonl');
  const filler = line({ type: 'api-request', params: { blob: 'x'.repeat(64 * 1024) } });
  const fd = fs.openSync(long, 'w');
  fs.writeSync(fd, person('The very first message'));
  for (let i = 0; i < 110; i += 1) fs.writeSync(fd, filler);
  fs.writeSync(fd, person('The latest message'));
  fs.closeSync(fd);
  chats.follow('t2', long);
  const tail = chats.open('t2');
  assert.deepEqual([tail.cutStart, tail.items.map((i) => i.text)], [true, ['The latest message']]);
  chats.close('t2');
  chats.forget('t2');
  assert.equal(chats.fileOf('t2'), null);
});

test('a message of the chat is typed into the tool’s terminal; the tool is answered and stopped with its own keys', async () => {
  const procs = [];
  const fakePty = () => ({
    spawn: () => {
      const proc = {
        wrote: [],
        onData: (fn) => (proc.data = fn),
        onExit: (fn) => (proc.exit = fn),
        write: (d) => proc.wrote.push(d),
        kill: () => {},
      };
      procs.push(proc);
      return proc;
    },
  });
  const events = [];
  const terminals = createTerminals({ emit: (channel, payload) => events.push([channel, payload]), pty: fakePty, sayDelayMs: 20 });
  const t = terminals.start({
    workspaceId: 'w1',
    cwd: '/',
    title: 'Claude Code',
    kind: 'agent',
    agent: 'claude',
    file: '/bin/claude',
    env: {},
  });
  const wrote = () => procs[0].wrote.splice(0);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // a short line is typed as it is; Enter is a write of its own, a moment later
  assert.equal(terminals.say(t.id, 'Add the opening hours'), true);
  assert.deepEqual(wrote(), ['Add the opening hours']);
  await wait(60);
  assert.deepEqual(wrote(), ['\r']);

  // several lines go in as one paste; an escape character in the text cannot end the paste
  for (const text of ['line one\r\nline two\x1b[201~', 'x'.repeat(99999) + '👩🏽‍💻', '\ud800'])
    assert.throws(() => terminals.say(t.id, text), /Message not sent/);
  await wait(60);
  assert.deepEqual(wrote(), []);
  const valid = 'line one\nline two 👩🏽‍💻';
  terminals.say(t.id, valid);
  assert.deepEqual(wrote(), ['\x1b[200~' + valid + '\x1b[201~']);
  await wait(60);
  assert.deepEqual(wrote(), ['\r']);
  assert.equal(terminals.say(t.id, '   '), false, 'nothing to say');

  // the tool names its conversation file once; the window is told the terminal has a chat
  assert.equal(t.chat, false);
  assert.equal(terminals.setTranscript(t.id, '/tmp/x.jsonl'), true);
  assert.equal(terminals.setTranscript(t.id, '/tmp/x.jsonl'), false);
  assert.deepEqual(events.find(([channel]) => channel === 'terminal:chat')[1], { id: t.id, workspaceId: 'w1', chat: true });
  assert.equal(terminals.list('w1')[0].chat, true);
  assert.equal(terminals.transcriptOf(t.id), '/tmp/x.jsonl');

  // an answer is typed only while the tool says it waits for one
  assert.equal(terminals.answer(t.id, true), false);
  terminals.report(t.id, { activity: 'waiting', why: 'asks', sessionId: null });
  terminals.setAsk(t.id, { tool: 'Bash', summary: 'npm test' });
  assert.deepEqual(terminals.list('w1')[0].ask, { tool: 'Bash', summary: 'npm test', question: false });
  assert.deepEqual(events.at(-1)[1].ask, { tool: 'Bash', summary: 'npm test', question: false });
  assert.equal(terminals.answer(t.id, true), true);
  assert.deepEqual(wrote(), ['1']);
  terminals.report(t.id, { activity: 'working', why: null, sessionId: null });
  assert.equal(terminals.list('w1')[0].ask, null, 'answered: the request is gone');
  terminals.report(t.id, { activity: 'waiting', why: 'asks', sessionId: null });
  assert.equal(terminals.answer(t.id, false), true);
  assert.deepEqual(wrote(), ['\x1b']);

  // a question with choices is answered in the terminal, where the choices are: no key is typed for it
  terminals.report(t.id, { activity: 'working', why: null, sessionId: null });
  terminals.report(t.id, { activity: 'waiting', why: 'asks', sessionId: null });
  terminals.setAsk(t.id, { question: true, tool: 'a question', summary: 'Which page?' });
  assert.equal(terminals.answer(t.id, true), false);
  assert.deepEqual(wrote(), []);
  // looked at, it still asks: the tool itself says when it has its answer
  terminals.seen(t.id);
  assert.deepEqual([terminals.list('w1')[0].activity, terminals.list('w1')[0].ask.summary], ['waiting', 'Which page?']);

  // stop: the Escape key; nothing is typed into a terminal that has ended
  assert.equal(terminals.interrupt(t.id), true);
  assert.deepEqual(wrote(), ['\x1b']);
  procs[0].exit({ exitCode: 0 });
  assert.equal(terminals.say(t.id, 'hello'), false);
  assert.equal(terminals.interrupt(t.id), false);
});

test('Codex: the records of its session file become the same messages, each shown once', () => {
  const read = createCodexDecoder();
  const rec = (type, payload) => read({ type, timestamp: '2026-12-22T10:00:00.000Z', payload });
  const texts = (items) => items.map((i) => [i.kind, i.text]);

  assert.deepEqual(rec('session_meta', { id: 's1', cwd: '/site' }), []);
  // what Codex wraps around the conversation for itself is not a message of the person
  assert.deepEqual(
    rec('response_item', {
      type: 'message',
      role: 'user',
      content: [{ type: 'input_text', text: '<environment_context>\n<cwd>/site</cwd>\n</environment_context>' }],
    }),
    [],
  );
  // the person's message is written twice (the model's item, and the event of the screen): shown once
  assert.deepEqual(
    texts(rec('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Add the opening hours' }] })),
    [['user', 'Add the opening hours']],
  );
  assert.deepEqual(rec('event_msg', { type: 'user_message', message: 'Add the opening hours' }), []);
  assert.deepEqual(
    texts(rec('response_item', { type: 'reasoning', summary: [{ type: 'summary_text', text: 'The hours belong on the contact page.' }] })),
    [['thinking', 'The hours belong on the contact page.']],
  );

  // a command: the part that runs is what is said; its answer belongs to it, a failed one is said
  const [call] = rec('response_item', {
    type: 'function_call',
    name: 'shell',
    call_id: 'call_1',
    arguments: JSON.stringify({ command: ['bash', '-lc', 'npm test'], workdir: '/site' }),
  });
  assert.deepEqual(
    [call.kind, call.id, call.name, call.summary, call.detail],
    ['tool', 'call_1', 'shell', 'npm test', { text: 'npm test' }],
  );
  const [out] = rec('response_item', {
    type: 'function_call_output',
    call_id: 'call_1',
    output: JSON.stringify({ output: '1 test failed', metadata: { exit_code: 1 } }),
  });
  assert.deepEqual([out.kind, out.toolId, out.error, out.text], ['result', 'call_1', true, '1 test failed']);
  const [plain] = rec('response_item', { type: 'function_call_output', call_id: 'call_1', output: '3 tests passed' });
  assert.deepEqual([plain.error, plain.text], [false, '3 tests passed']);
  // a change: the file it touches
  const patch = '*** Begin Patch\n*** Update File: contact.html\n@@\n-<p>Hours</p>\n+<p>8 to 18</p>\n*** End Patch';
  const [edit] = rec('response_item', { type: 'custom_tool_call', name: 'apply_patch', call_id: 'call_2', input: patch });
  assert.deepEqual([edit.name, edit.summary, edit.detail.text], ['apply_patch', 'contact.html', patch]);

  // the answer, also written twice; a stop and a summary are notes
  assert.deepEqual(texts(rec('event_msg', { type: 'agent_message', message: 'The hours are on the contact page.' })), [
    ['assistant', 'The hours are on the contact page.'],
  ]);
  assert.deepEqual(
    rec('response_item', {
      type: 'message',
      role: 'assistant',
      content: [{ type: 'output_text', text: 'The hours are on the contact page.' }],
    }),
    [],
  );
  assert.deepEqual(texts(rec('event_msg', { type: 'turn_aborted', reason: 'interrupted' })), [['note', 'Stopped by you.']]);
  assert.equal(rec('event_msg', { type: 'context_compacted' })[0].kind, 'note');
  // the newer way Codex writes a finished message
  assert.deepEqual(
    texts(
      rec('event_msg', {
        type: 'item_completed',
        item: { type: 'AgentMessage', id: 'i1', content: [{ type: 'Text', text: 'All done.' }] },
      }),
    ),
    [['assistant', 'All done.']],
  );
  assert.deepEqual(rec('event_msg', { type: 'token_count', info: {} }), []);
  assert.deepEqual(read(null), []);
  // the same words said again later are a new message
  for (let i = 0; i < 9; i += 1) rec('event_msg', { type: 'agent_message', message: `step ${i}` });
  assert.equal(rec('event_msg', { type: 'user_message', message: 'Add the opening hours' }).length, 1);
});

test('Codex: its session file is found by the folder it runs in and the moment the terminal started', () => {
  const home = tmp();
  const site = tmp();
  const other = tmp();
  const since = Date.now();
  const d = new Date(since);
  const day = path.join(
    home,
    'sessions',
    String(d.getFullYear()),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  );
  fs.mkdirSync(day, { recursive: true });
  const write = (name, cwd, mtime) => {
    const file = path.join(day, name);
    fs.writeFileSync(file, `${JSON.stringify({ type: 'session_meta', timestamp: d.toISOString(), payload: { id: name, cwd } })}\n`);
    fs.utimesSync(file, mtime / 1000, mtime / 1000);
    return file;
  };
  assert.equal(findCodexSession({ cwd: site, since, home }), null, 'no session yet');
  write('rollout-old.jsonl', site, since - 3600 * 1000); // an earlier session of the same folder
  write('rollout-elsewhere.jsonl', other, since + 1000); // another folder, now
  fs.writeFileSync(path.join(day, 'notes.txt'), 'not a session');
  assert.equal(findCodexSession({ cwd: site, since, home }), null);
  const mine = write('rollout-mine.jsonl', site, since + 2000);
  assert.equal(findCodexSession({ cwd: site, since, home }), mine);
  assert.deepEqual(sessionMeta(mine), { id: 'rollout-mine.jsonl', cwd: site });
  // a later session of the same folder (the tool was started again in this terminal's place) wins
  const later = write('rollout-later.jsonl', site, since + 9000);
  assert.equal(findCodexSession({ cwd: site, since, home }), later);

  // read with Codex's own records
  fs.appendFileSync(
    later,
    `${JSON.stringify({ type: 'event_msg', timestamp: d.toISOString(), payload: { type: 'user_message', message: 'Hello' } })}\n`,
  );
  const chats = createTranscripts({ emit: () => {}, everyMs: 1000000 });
  chats.follow('t9', later, 'codex');
  assert.deepEqual(
    chats.open('t9').items.map((i) => [i.kind, i.text]),
    [['user', 'Hello']],
  );
  chats.close('t9');
});

test('how much of the conversation the tool holds is read from what the tool itself counted', () => {
  const dir = tmp();
  const file = path.join(dir, `${SESSION}.jsonl`);
  const sent = [];
  const transcripts = createTranscripts({ emit: (channel, payload) => sent.push(payload), everyMs: 1000000 });
  const answer = (text, usage, model = 'claude-test-1') =>
    line({ type: 'assistant', message: { role: 'assistant', model, usage, content: [{ type: 'text', text }] } });
  fs.writeFileSync(
    file,
    person('Add the opening hours') +
      answer('Done.', { input_tokens: 12, cache_read_input_tokens: 40000, cache_creation_input_tokens: 5000, output_tokens: 188 }),
  );
  transcripts.follow('t1', file);
  const first = transcripts.open('t1');
  assert.deepEqual(first.usage, { tokens: 45200, model: 'claude-test-1', window: null, effort: null });
  assert.deepEqual(
    first.items.map((i) => i.kind),
    ['user', 'assistant'],
    'the count is not a message',
  );

  // the next answer says more; an answer the tool made up itself (an error it reports) counts nothing
  fs.appendFileSync(file, answer('More.', { input_tokens: 20, cache_read_input_tokens: 45000, output_tokens: 80 }));
  transcripts.tick();
  assert.equal(sent.at(-1).usage.tokens, 45100);
  fs.appendFileSync(file, answer('The service is busy.', { input_tokens: 0, output_tokens: 0 }, '<synthetic>'));
  transcripts.tick();
  assert.equal(sent.at(-1).usage.tokens, 45100);
  assert.equal(sent.at(-1).usage.model, 'claude-test-1');

  // Codex says it in a record of its own, with how much its model can hold
  const read = createCodexDecoder();
  const counted = read({
    type: 'event_msg',
    timestamp: '2026-12-22T10:00:00.000Z',
    payload: {
      type: 'token_count',
      info: { last_token_usage: { input_tokens: 9000, output_tokens: 500, total_tokens: 9500 }, model_context_window: 272000 },
    },
  });
  assert.deepEqual(counted, [{ kind: 'usage', id: 'usage', at: '2026-12-22T10:00:00.000Z', tokens: 9500, model: null, window: 272000 }]);
  assert.deepEqual(read({ type: 'event_msg', payload: { type: 'token_count', info: null } }), []);
});

test('Codex: exec code that runs no command is said by what it does, a sealed thought keeps its time, a shortening is a note', () => {
  const read = createCodexDecoder();
  const rec = (type, payload) => read({ type, timestamp: '2026-12-26T10:00:00.000Z', payload });
  const callOf = (input, name = 'exec') =>
    rec('response_item', { type: 'custom_tool_call', name, call_id: `c-${Math.random()}`, input })[0];
  // the helper and a command through it: the command
  const ran = callOf('store("","async (cmd)=>{let r=await tools.exec_command({cmd});text(r.output)}");await eval(load(""))("npm test")');
  assert.deepEqual([ran.name, ran.summary, ran.commands], ['exec', 'npm test', ['npm test']]);
  // a wait on a command started before, a look at the web, a picture, a patch, a tool of a server, a bare script
  const wait = callOf("text(await tools.write_stdin({session_id:71388,chars:''}))");
  assert.deepEqual([wait.name, wait.summary], ['wait', '']);
  const web = callOf("text((await tools.web__run({find:[{ref_id:'https://dribbble.com/terms',pattern:'automated'}]})).content)");
  assert.deepEqual([web.name, web.summary], ['web_search', 'https://dribbble.com/terms']);
  const picture = callOf('text(await tools.view_image("/tmp/shots/a.png"))');
  assert.deepEqual([picture.name, picture.summary], ['view_image', '/tmp/shots/a.png']);
  const patch = callOf(
    'text(await tools.apply_patch("*** Begin Patch\\n*** Update File: server.mjs\\n@@\\n-a\\n+b\\n+c\\n*** End Patch"))',
  );
  assert.deepEqual([patch.name, patch.summary, patch.files], ['apply_patch', 'server.mjs', [{ path: 'server.mjs', added: 2, removed: 1 }]]);
  const mcp = callOf('const p = await tools.mcp__ologs__get_profile({id: "me"}); text(JSON.stringify(p))');
  assert.equal(mcp.name, 'mcp__ologs__get_profile');
  const script = callOf('store("q","export Q=$PWD; ")');
  assert.deepEqual([script.name, script.summary], ['script', 'q = "export Q=$PWD; "'], 'a piece kept reads as kept');
  // a script of its own says what it did on its first line, the wrapper read out of it: never two blank lines in a row
  const helper = callOf("await eval(load('p'))(65431)\n");
  assert.deepEqual([helper.name, helper.summary], ['script', 'p(65431)']);
  const loop = callOf('// @exec: {"yield_time_ms": 1}\nfor(let q of ["hotel","spa"]) await eval(load("v"))(q)');
  assert.deepEqual([loop.name, loop.summary], ['script', 'for(let q of ["hotel","spa"]) v(q)']);
  const shown = callOf('text(JSON.stringify(load("cpu")).slice(0,600))\n');
  assert.equal(shown.summary, 'text(JSON.stringify(cpu).slice(0,600))');
  for (const c of [ran, wait, web, picture, patch, mcp, script, helper, loop, shown])
    assert.doesNotMatch(c.summary, /tools\.|await eval|load\(|store\(/, 'never the code');
  // a wait of Codex's own, and a question for the person with its choices
  const [w] = rec('response_item', { type: 'function_call', name: 'wait', call_id: 'w1', arguments: '{"cell_id":"3"}' });
  assert.equal(w.name, 'wait');
  const [q] = rec('response_item', {
    type: 'function_call',
    name: 'request_user_input_async',
    call_id: 'q1',
    arguments: JSON.stringify({ questions: [{ title: 'Which library?', options: ['Both', 'A private one'] }] }),
  });
  assert.deepEqual(
    [q.name, q.summary, q.detail],
    ['request_user_input_async', 'Which library?', { text: 'Which library?\n  - Both\n  - A private one' }],
  );
  // a thought Codex keeps sealed is still a thought (its time is drawn, nothing opens)
  assert.deepEqual(
    rec('response_item', { type: 'reasoning', summary: [], encrypted_content: 'gAAAA' }).map((i) => [i.kind, i.text]),
    [['thinking', '']],
  );
  assert.deepEqual(rec('response_item', { type: 'reasoning', summary: [] }), [], 'no thought at all: nothing');
  assert.deepEqual(
    rec('compacted', { message: '', replacement_history: [] }).map((i) => [i.kind, i.text]),
    [['note', 'The conversation so far was summarised to make room.']],
  );
});

test('Claude Code: a sub-agent started in the background is known by its id until the tool hears it finished', () => {
  const line = (r) => itemsOf({ uuid: 'u1', timestamp: '2026-12-26T10:00:00.000Z', ...r });
  const [result] = line({
    type: 'user',
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'toolu_a',
          content: 'Async agent launched successfully.\nagentId: a5e34b05dc75c5b32 (internal ID)\nThe agent is working in the background.',
        },
      ],
    },
  });
  assert.deepEqual([result.kind, result.toolId, result.agentId, result.background], ['result', 'toolu_a', 'a5e34b05dc75c5b32', true]);
  const [plain] = line({
    type: 'user',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't2', content: '3 tests passed' }] },
  });
  assert.equal(plain.agentId, undefined);
  // the note the tool gets when the sub-agent finished: a `done` item, never a message of the person
  assert.deepEqual(
    line({
      type: 'user',
      message: {
        role: 'user',
        content:
          '<task-notification>\n<task-id>a5e34b05dc75c5b32</task-id>\n<status>completed</status>\n<summary>Agent "Fix the test" finished</summary>\n</task-notification>',
      },
    }),
    [{ kind: 'done', id: 'u1', at: '2026-12-26T10:00:00.000Z', taskId: 'a5e34b05dc75c5b32', status: 'completed' }],
  );
  // a question for the person: its first question is the summary
  const [ask] = line({
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: 'q1',
          name: 'AskUserQuestion',
          input: { questions: [{ question: 'Which colour?', options: [{ label: 'Blue' }] }] },
        },
      ],
    },
  });
  assert.deepEqual([ask.name, ask.summary], ['AskUserQuestion', 'Which colour?']);
});

test('Codex: a piece stored by one call is remembered for the calls that come after it', () => {
  const read = createCodexDecoder();
  const callOf = (input) =>
    read({
      type: 'response_item',
      timestamp: '2026-12-26T10:00:00.000Z',
      payload: { type: 'custom_tool_call', name: 'exec', call_id: `k-${Math.random()}`, input },
    })[0];
  callOf('store("","async (cmd)=>{let r=await tools.exec_command({cmd});text(r.output)}");store("d","cd ~/site; ")');
  const later = callOf('await eval(load(""))(load("d")+`npm test`)');
  assert.deepEqual([later.summary, later.commands], ['cd ~/site; npm test', ['cd ~/site; npm test']]);
});

test('chat sessions cannot send after a retake or account switch, including delayed Enter', async () => {
  const { verifyRevision } = require('../src/main/chat-input');
  const { createDirectChats } = require('../src/main/direct-chat');
  const options = { workspaceId: 'task', revision: 'a', kind: 'agent', file: 'fake', agent: 'claude', cwd: process.cwd(), title: 'fake' };
  let active = [{ id: 'task', revision: 'a' }];
  const verifyChat = (s) => verifyRevision(s, { list: () => active }, s.revision);
  const writes = [];
  const terminals = createTerminals({
    verifyChat,
    emit() {},
    sayDelayMs: 10,
    pty: () => ({ spawn: () => ({ onData() {}, onExit() {}, write: (text) => writes.push(text) }) }),
  });
  const direct = createDirectChats({
    verifyChat,
    emit() {},
    spawn() {
      assert.fail('provider started');
    },
  });
  const t = terminals.start(options);
  const d = direct.restore({ ...options, id: 'saved' });
  terminals.say(t.id, 'one');
  active = [];
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(writes, ['one']);
  for (const list of [[], [{ id: 'task', revision: 'b' }]]) {
    active = list;
    for (const op of [
      () => terminals.start(options),
      () => direct.start(options),
      () => terminals.say(t.id, 'stale'),
      () => direct.say(d.id, 'stale'),
    ])
      assert.throws(op, { code: 'STALE_TASK' });
  }
  assert.deepEqual(writes, ['one']);
});
