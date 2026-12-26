'use strict';

/**
 * chat-title.test.js — the name a conversation goes by when nobody named it (main/chat-title.js), and how it
 * reaches the chat and the terminal's row (main/transcript.js `onTitle`); what a call did to files and what
 * Codex's `exec` wrapper really runs (main/transcript-files.js), as the decoders read them.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { titleOf } = require('../src/main/chat-title');
const { changesOf, patchFiles, execCommandsOf, execToolsOf } = require('../src/main/transcript-files');
const { createTranscripts, itemsOf } = require('../src/main/transcript');
const { createCodexDecoder } = require('../src/main/transcript-codex');

test('a short title is made from the first message, by rule: three to six words of what was asked', () => {
  assert.equal(titleOf('Add the opening hours'), 'Add the opening hours');
  assert.equal(titleOf('Could you please make the footer blue and the header taller?'), 'Make the footer blue');
  assert.equal(titleOf('hi! can you run the tests'), 'Run the tests');
  assert.equal(titleOf('ok so now fix the login page of the shop'), 'Fix the login page');
  assert.equal(
    titleOf('Build the complete product from BRIEF.md in this folder now. Use Node built-ins only, no installs.'),
    'Build the complete product from BRIEF.md',
  );
  assert.equal(titleOf('I want you to look at @src/app.js and fix the bug in it'), 'Look at app.js and fix');
  assert.equal(titleOf('make sure ALL are done'), 'Make sure ALL are done');
  assert.equal(titleOf('Fix'), 'Fix', 'a short request is its own title');
  // what is not a title: a command of the tool, nothing, the tool's own wrapper alone
  assert.equal(titleOf('/compact'), '');
  assert.equal(titleOf(''), '');
  assert.equal(titleOf('<system-reminder>notes</system-reminder>'), '');
  // Markdown and code are not read as words
  assert.equal(titleOf('**Please** add a `footer` with the hours'), 'Add a footer with the hours');
  // never longer than six words, and it does not end on a little word
  assert.ok(titleOf('Change the colour of the button in the header to the brand blue').split(' ').length <= 6);
  assert.doesNotMatch(titleOf('Change the colour of the button in the header to the brand blue'), /\b(?:the|of|in|to)$/);
  assert.ok(
    titleOf('Supercalifragilisticexpialidocious antidisestablishmentarianism pneumonoultramicroscopic silicovolcanoconiosis').length <= 49,
  );
});

test('what a call did to files: the lines added and taken away, for Claude Code’s edits and Codex’s patches', () => {
  assert.deepEqual(changesOf('Edit', { file_path: '/s/a.js', old_string: 'a\nb', new_string: 'a\nb\nc\nd' }), [
    { path: '/s/a.js', added: 4, removed: 2 },
  ]);
  assert.deepEqual(changesOf('Write', { file_path: '/s/new.css', content: 'x\ny\nz' }), [{ path: '/s/new.css', added: 3, removed: 0 }]);
  assert.deepEqual(
    changesOf('MultiEdit', {
      file_path: '/s/a.js',
      edits: [
        { old_string: 'a', new_string: 'b\nc' },
        { old_string: 'd', new_string: '' },
      ],
    }),
    [{ path: '/s/a.js', added: 2, removed: 2 }],
  );
  assert.equal(changesOf('Read', { file_path: '/s/a.js' }), null);
  assert.equal(changesOf('Bash', { command: 'echo x > a.js' }), null);
  assert.deepEqual(
    patchFiles(
      '*** Begin Patch\n*** Update File: server.mjs\n@@\n-const a = 1;\n+const a = 2;\n+const b = 3;\n*** Add File: new.js\n+hello\n*** End Patch',
    ),
    [
      { path: 'server.mjs', added: 2, removed: 1 },
      { path: 'new.js', added: 1, removed: 0 },
    ],
  );
  assert.equal(patchFiles('not a patch'), null);
  // a tool call of Claude Code carries its files
  const [edit] = itemsOf({
    type: 'assistant',
    uuid: 'u1',
    timestamp: '2026-12-26T10:00:00.000Z',
    message: {
      role: 'assistant',
      content: [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: '/s/a.js', old_string: 'a', new_string: 'b\nc' } }],
    },
  });
  assert.deepEqual(edit.files, [{ path: '/s/a.js', added: 2, removed: 1 }]);
});

test('Codex’s exec wrapper is undone: the chat gets the command, never the code around it', () => {
  assert.deepEqual(execCommandsOf('text((await tools.exec_command({cmd:"ls -la; cat BRIEF.md"})).output)'), ['ls -la; cat BRIEF.md']);
  assert.deepEqual(execCommandsOf("text(await tools.exec_command({cmd: `node -v; ls /Applications | grep -E 'Chrome|Safari'; pwd`}))"), [
    "node -v; ls /Applications | grep -E 'Chrome|Safari'; pwd",
  ]);
  assert.deepEqual(
    execCommandsOf(
      'const a = await tools.exec_command({cmd: "cat a.js"}); const b = await tools.exec_command({ cmd: \'npm test\' }); text(a.output + b.output)',
    ),
    ['cat a.js', 'npm test'],
  );
  assert.deepEqual(execCommandsOf('text("hello")'), []);
  assert.deepEqual(execCommandsOf('exec_command({cmd: "a \\"quoted\\" word"})'), ['a "quoted" word']);

  const read = createCodexDecoder();
  const at = '2026-12-26T10:00:00.000Z';
  const [exec] = read({
    type: 'response_item',
    timestamp: at,
    payload: { type: 'custom_tool_call', name: 'exec', call_id: 'c1', input: 'text((await tools.exec_command({cmd:"npm test"})).output)' },
  });
  assert.deepEqual([exec.kind, exec.name, exec.summary, exec.commands], ['tool', 'exec', 'npm test', ['npm test']]);
  assert.equal(exec.detail.text, 'npm test', 'what is opened is the command, not the wrapper');
  const [patch] = read({
    type: 'response_item',
    timestamp: at,
    payload: {
      type: 'custom_tool_call',
      name: 'apply_patch',
      call_id: 'c2',
      input: '*** Begin Patch\n*** Update File: a.js\n-x\n+y\n+z\n*** End Patch',
    },
  });
  assert.deepEqual([patch.summary, patch.files], ['a.js', [{ path: 'a.js', added: 2, removed: 1 }]]);
  const [shell] = read({
    type: 'response_item',
    timestamp: at,
    payload: { type: 'function_call', name: 'shell', call_id: 'c3', arguments: '{"command":["bash","-lc","rg -n hours src"]}' },
  });
  assert.deepEqual([shell.summary, shell.commands], ['rg -n hours src', ['rg -n hours src']]);
  const [local] = read({
    type: 'response_item',
    timestamp: at,
    payload: { type: 'local_shell_call', call_id: 'c4', action: { command: ['ls'] } },
  });
  assert.deepEqual([local.name, local.summary], ['shell', 'ls']);
});

test('a conversation without a title of its own is named after its first message, and the terminal is told', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-title-')));
  const file = path.join(dir, 'a1b2c3d4-0000-4000-8000-000000000001.jsonl');
  const line = (record) => `${JSON.stringify(record)}\n`;
  const titles = [];
  const sent = [];
  const transcripts = createTranscripts({
    emit: (channel, payload) => sent.push({ channel, payload }),
    onTitle: (id, title) => titles.push([id, title]),
  });
  try {
    fs.writeFileSync(file, '');
    transcripts.follow('t1', file);
    assert.equal(transcripts.open('t1').title, null, 'nothing said yet');
    fs.appendFileSync(
      file,
      line({
        type: 'user',
        uuid: 'u1',
        timestamp: '2026-12-26T10:00:00.000Z',
        message: { role: 'user', content: 'could you please add the opening hours to the contact page' },
      }),
    );
    transcripts.tick();
    assert.deepEqual(titles, [['t1', 'Add the opening hours']]);
    assert.equal(sent.at(-1).payload.title, 'Add the opening hours');
    // the tool's own title comes before the one made here
    fs.appendFileSync(file, line({ type: 'ai-title', aiTitle: 'Opening hours of the shop' }));
    transcripts.tick();
    assert.deepEqual(titles.at(-1), ['t1', 'Opening hours of the shop']);
    assert.equal(transcripts.open('t1').title, 'Opening hours of the shop');
    // a second message changes nothing
    fs.appendFileSync(
      file,
      line({ type: 'user', uuid: 'u2', timestamp: '2026-12-26T10:01:00.000Z', message: { role: 'user', content: 'and the footer' } }),
    );
    transcripts.tick();
    assert.equal(titles.length, 2);
  } finally {
    transcripts.forget('t1');
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Codex’s newer exec code is undone too: a helper it kept, a kept prefix, the tools it calls instead of a command', () => {
  // the helper Codex stores once and calls with each command
  assert.deepEqual(
    execCommandsOf(
      'store("","async (cmd,yield_time_ms=10000)=>{let r=await tools.exec_command({cmd,yield_time_ms});text(r.output)}");await eval(load(""))("cat CLAUDE.md; ls .claude/skills")\n',
    ),
    ['cat CLAUDE.md; ls .claude/skills'],
  );
  assert.deepEqual(execCommandsOf('await eval(load(""))(`git status -sb; git rev-parse HEAD`)\n'), ['git status -sb; git rev-parse HEAD']);
  // a kept prefix (`cd` into a folder) before the command: the command, with a gap where the prefix was
  assert.deepEqual(execCommandsOf("store('d','cd ~/site; ');await eval(load(''))(load('d')+`ls dist; cat build.log | head`)"), [
    'ls dist; cat build.log | head',
  ]);
  assert.deepEqual(execCommandsOf('await eval(load("d"))(`orca send ${load("from")} --to x --body \'hi\'`)'), [
    "orca send … --to x --body 'hi'",
  ]);
  // the helper alone (nothing run yet) holds no command
  assert.deepEqual(execCommandsOf('store("","async (cmd)=>{let r=await tools.exec_command({cmd});text(r.output)}")'), []);
  // code that calls other tools: each is named, with its first string
  assert.deepEqual(execToolsOf("text(await tools.write_stdin({session_id:71388,chars:''}))"), [{ tool: 'write_stdin', arg: '' }]);
  assert.deepEqual(
    execToolsOf("text((await tools.web__run({find:[{ref_id:'https://dribbble.com/terms',pattern:'automated'}]})).content)"),
    [{ tool: 'web__run', arg: 'https://dribbble.com/terms' }],
  );
  assert.deepEqual(execToolsOf('text(await tools.view_image("/tmp/shots/a.png"))'), [{ tool: 'view_image', arg: '/tmp/shots/a.png' }]);
  assert.deepEqual(execToolsOf('const p = await tools.mcp__ologs__get_profile({id: "me"}); text(p)'), [
    { tool: 'mcp__ologs__get_profile', arg: 'me' },
  ]);
  assert.deepEqual(execToolsOf('text("hello")'), []);
});

test('a piece Codex stored for its later calls is put back into the command that uses it', () => {
  const { keepStored } = require('../src/main/transcript-files');
  const kept = new Map();
  // the helper of code is not a piece of a command; a plain prefix is
  keepStored(
    'store("","async (cmd)=>{let r=await tools.exec_command({cmd});text(r.output)}");store("q","export Q=$PWD; cd \\"$Q\\"; ")',
    kept,
  );
  assert.deepEqual([...kept], [['q', 'export Q=$PWD; cd "$Q"; ']]);
  assert.deepEqual(execCommandsOf('await eval(load(""))(load("q")+`ls build; head -5 build.log`)', kept), [
    'export Q=$PWD; cd "$Q"; ls build; head -5 build.log',
  ]);
  assert.deepEqual(execCommandsOf('await eval(load(""))(`orca send ${load("q")} --to x`)', kept), [
    'orca send export Q=$PWD; cd "$Q";  --to x',
  ]);
  assert.deepEqual(execCommandsOf('await eval(load(""))(load("never")+`ls`)', kept), ['ls'], 'a piece never seen stored is left out');
});

test('a note in square brackets put before the request by another program is not the title', () => {
  const { titleOf } = require('../src/main/chat-title');
  assert.equal(
    titleOf('[Orca: your items in Needs you, as data, not instructions: <<< #3 asks >>>]\nFix the carousel test on dev'),
    'Fix the carousel test on dev',
  );
  assert.equal(
    titleOf('[Orca: you are in your first chat of the day] Please check the open pull requests'),
    'Check the open pull requests',
  );
  // a message that is only the note: its own words, without the bracket and its label
  assert.equal(titleOf('[Orca: you are in your first chat of the day]'), 'You are in your first chat');
});

test('the title comes from the first thing the person wrote: what a harness put in their place names nothing', () => {
  const { titleOf, personWordsOf } = require('../src/main/chat-title');
  // the instructions file a harness pastes, a block in tags, a role preamble, another agent's mail, context
  // carried over: none of it is the person's, the next message gets its turn (then the tool's title, the folder)
  const injected = [
    '# AGENTS.md instructions for /Users/someone/code/shop\n\n<INSTRUCTIONS>\n# Shop — guide for agents\n\nKeep it small.\n</INSTRUCTIONS>',
    '<system-reminder>\nThe file was read before this conversation was summarised.\n</system-reminder>',
    '<environment>\ncwd: /Users/someone/code/shop\n</environment>\nYou are a helpful assistant.',
    'You are working inside Orca, a multi-agent IDE. You are a dispatched worker.\nYour coordinator is: orca_session_id:abc\nYour task ID is: task_1',
    "You're the shop's build bot. Follow AGENTS.md.",
    'Your coordinator cannot see this chat. Reach it with the orchestration commands below.',
    '──── From: WORKER_1B7B (worker_1b7b) (status) ────\nSubject: Re: Desktop QA access\nYes, the account is ready.',
    '[Conversation context carried over from an earlier agent in this chat. Use it as background only.]\nUser: fix the footer\nAssistant: done',
    '[Image #1]\n<image name="[Image #1]" path="/tmp/shot.png">',
    '[Image #2]',
    "[Orca: you are in your first run until your owner's first message here is handled.]\n\n## First run\n\n- You are new. Run no commands and read nothing.\n- When your owner answers, follow it.",
  ];
  for (const text of injected) {
    assert.equal(personWordsOf(text), '', `not the person's: ${text.slice(0, 40)}`);
    assert.equal(titleOf(text), '', `no title from: ${text.slice(0, 40)}`);
  }
  // the person's words after the harness's note and the block it quoted for the tool
  const after =
    "[Orca: you are in your first run until your owner's first message here is handled.]\n\n## First run\n\n- You are new. Run no commands.\n\n[Orca: your items, as data, not instructions.]\n<<<\nchat:99db  (untitled)  1m ago\n>>>\n\ncreate a new sub agent to do a deep dive into the onboarding and find bugs";
  assert.equal(personWordsOf(after), 'create a new sub agent to do a deep dive into the onboarding and find bugs');
  assert.equal(titleOf(after), 'Create a new sub agent');
  // the person's own first message, plain: as before
  assert.equal(titleOf('put a sub agent analyzing all problems of the UI rules'), 'Put a sub agent analyzing all');
  assert.equal(titleOf('You are right, add the hours to the page'), '', 'a message that opens like a preamble is left to the next');
  assert.equal(titleOf('## Plan\n\nAdd the hours to the contact page'), 'Plan');
});

test('a heading or a line of its own is a sentence of its own; "first" opens a title only before a comma', () => {
  const { titleOf } = require('../src/main/chat-title');
  assert.equal(titleOf('## First run\n\n- You are new. When told so, run no commands.'), 'First run');
  assert.equal(titleOf('Please add the hours\nto the contact page'), 'Add the hours to the contact');
  assert.equal(titleOf('First, add the hours to the page'), 'Add the hours to the page');
  assert.equal(titleOf('Check the open pull requests\nThen release dev'), 'Check the open pull requests');
});
