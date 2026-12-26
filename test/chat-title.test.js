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
const { changesOf, patchFiles, execCommandsOf } = require('../src/main/transcript-files');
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
