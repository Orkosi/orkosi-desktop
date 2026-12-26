'use strict';

/**
 * chat-steps.test.js — the words the chat gives the work of a coding tool (renderer/chat-steps.js), without React:
 * the kind of each call, a run of calls in one line, a thought with its time, the files a run changed, what the
 * tool does right now, how a turn ended, and a path a tool wrote as the file pane wants it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/chat-steps.js');

const call = (name, summary, more = {}) => ({ kind: 'tool', id: `${name}-${summary}`, name, summary, ...more });
const done = (step, text = 'ok') => ({ ...step, result: { kind: 'result', text, error: false } });

test('each call is one of a few kinds, for Claude Code’s names and for Codex’s', async () => {
  const { kindOf } = await load();
  assert.equal(kindOf(call('Read', '/site/server.mjs')), 'read');
  assert.equal(kindOf(call('Grep', 'opening')), 'search');
  assert.equal(kindOf(call('Glob', '**/*.css')), 'search');
  assert.equal(kindOf(call('Edit', '/site/server.mjs')), 'edit');
  assert.equal(kindOf(call('Write', '/site/new.css')), 'edit');
  assert.equal(kindOf(call('Bash', 'npm test')), 'run');
  assert.equal(kindOf(call('WebFetch', 'https://example.com/docs')), 'web');
  assert.equal(kindOf(call('TodoWrite', '')), 'other');
  assert.equal(kindOf({ kind: 'thinking', text: 'hm' }), 'think');
  // Codex: its shell is a command; one that only looks at files is a read, one that only looks for words a search
  assert.equal(kindOf(call('shell', 'npm test', { commands: ['npm test'] })), 'run');
  assert.equal(kindOf(call('exec', 'ls -la; cat BRIEF.md', { commands: ['ls -la; cat BRIEF.md'] })), 'read');
  assert.equal(kindOf(call('exec', "sed -n '1,40p' app.js", { commands: ["sed -n '1,40p' app.js"] })), 'read');
  assert.equal(kindOf(call('shell', 'rg -n hours src', { commands: ['rg -n hours src'] })), 'search');
  assert.equal(kindOf(call('shell', "cat > server.mjs <<'EOF'", { commands: ["cat > server.mjs <<'EOF'\nx\nEOF"] })), 'run');
  assert.equal(kindOf(call('apply_patch', 'server.mjs', { files: [{ path: 'server.mjs', added: 3, removed: 1 }] })), 'edit');
});

test('a call in words, and a run of calls in one line', async () => {
  const { stepWords, groupWords, whatOf } = await load();
  assert.equal(stepWords(call('Read', '/site/server.mjs')), 'Read server.mjs');
  assert.equal(stepWords(call('Bash', 'npm test')), 'Ran npm test');
  assert.equal(stepWords(call('Bash', 'npm test'), 'now'), 'Running npm test');
  assert.equal(stepWords(call('Grep', 'opening hours')), 'Searched for opening hours');
  assert.equal(stepWords(call('shell', 'rg -n hours src', { commands: ['rg -n hours src'] })), 'Searched the code');
  assert.equal(
    stepWords(call('Edit', '/site/server.mjs', { files: [{ path: '/site/server.mjs', added: 2, removed: 1 }] })),
    'Edited server.mjs',
  );
  assert.equal(stepWords(call('WebFetch', 'https://example.com/docs/a')), 'Looked up example.com');
  assert.equal(stepWords(call('TodoWrite', '')), 'Used TodoWrite');
  assert.equal(whatOf(call('exec', 'ls -la; cat BRIEF.md', { commands: ['ls -la; cat BRIEF.md'] })), 'BRIEF.md');
  assert.equal(stepWords(call('exec', 'cat a.js; cat b.js', { commands: ['cat a.js; cat b.js'] })), 'Read 2 files');
  // Codex's wrapper is never shown: the words come from the command it runs
  const wrapped = call('exec', 'npm test', {
    commands: ['npm test'],
    detail: { text: 'text((await tools.exec_command({cmd:"npm test"})).output)' },
  });
  assert.equal(stepWords(wrapped), 'Ran npm test');

  const run = [
    done(call('Read', '/site/a.js')),
    done(call('Read', '/site/b.js')),
    done(call('Read', '/site/c.js')),
    done(call('Bash', 'npm test')),
    done(call('Bash', 'npm run lint')),
  ];
  assert.equal(groupWords(run), 'Read 3 files and ran 2 commands');
  assert.equal(
    groupWords([done(call('Grep', 'a')), done(call('Glob', 'b')), done(call('Edit', '/s/x.js', { files: [{ path: '/s/x.js' }] }))]),
    'Searched the code 2 times and edited x.js',
  );
  assert.equal(groupWords([done(call('Bash', 'npm test'))]), 'Ran npm test', 'one call says itself');
  assert.equal(groupWords([done(call('Read', '/s/a.js')), done(call('Read', '/s/a.js'))]), 'Read a.js', 'the same file twice is one file');
  assert.equal(groupWords([done(call('TodoWrite', '')), done(call('Task', 'x'))]), 'Used 2 tools');
});

test('a thought says how long it took; a span of time in words', async () => {
  const { thoughtWords, durationWords, msBetween } = await load();
  assert.equal(thoughtWords(null), 'Thought briefly');
  assert.equal(thoughtWords(900), 'Thought briefly');
  assert.equal(thoughtWords(11000), 'Thought for 11s');
  assert.equal(thoughtWords(235000), 'Thought for 3m 55s');
  assert.equal(durationWords(3725000), '1h 2m');
  assert.equal(msBetween({ at: '2026-12-26T10:00:00.000Z' }, { at: '2026-12-26T10:00:11.000Z' }), 11000);
  assert.equal(msBetween({ at: '2026-12-26T10:00:00.000Z' }, { at: null }), null);
  assert.equal(
    msBetween({ at: '2026-12-26T10:00:11.000Z' }, { at: '2026-12-26T10:00:00.000Z' }),
    null,
    'a clock that went back says nothing',
  );
});

test('the rows of a conversation are folded for reading: messages, thoughts with their time, runs of calls', async () => {
  const { foldRows, changedFiles, doingWords, turnEndOf } = await load();
  const at = (s) => `2026-12-26T10:00:${String(s).padStart(2, '0')}.000Z`;
  const rows = [
    { kind: 'user', id: 'u1', at: at(0), text: 'Add the hours' },
    { kind: 'thinking', id: 't1', at: at(1), text: 'The hours belong on the contact page.' },
    { ...done(call('Read', '/s/contact.html')), at: at(4) },
    { ...done(call('Edit', '/s/contact.html', { files: [{ path: '/s/contact.html', added: 4, removed: 1 }] })), at: at(5) },
    { ...done(call('Edit', '/s/contact.html', { files: [{ path: '/s/contact.html', added: 1, removed: 0 }] })), at: at(6) },
    { kind: 'assistant', id: 'a1', at: at(9), text: 'Done.' },
  ];
  const folded = foldRows(rows);
  assert.deepEqual(
    folded.map((r) => r.kind),
    ['user', 'thought', 'steps', 'assistant'],
  );
  assert.equal(folded[1].ms, 3000, 'a thought lasts until the next thing the tool did');
  assert.equal(folded[2].steps.length, 3);
  assert.deepEqual(changedFiles(folded[2].steps), [{ path: '/s/contact.html', name: 'contact.html', added: 5, removed: 1 }]);
  // a thought between two calls cuts the run in two
  assert.deepEqual(
    foldRows([rows[2], rows[1], rows[3]]).map((r) => r.kind),
    ['steps', 'thought', 'steps'],
  );

  // while it works: the call that has no answer yet, else the last thought
  const running = [rows[0], rows[1], rows[2], { ...call('Bash', 'npm test'), at: at(7) }];
  assert.equal(doingWords(running), 'Running npm test');
  assert.equal(doingWords([rows[0], rows[1]]), 'Thinking');
  assert.equal(doingWords([rows[0]]), '');
  assert.equal(doingWords(rows), '', 'nothing to say once it has answered');

  // how the turn ended
  assert.deepEqual(turnEndOf(rows, false), { state: 'done', ms: 9000 });
  assert.equal(turnEndOf(rows, true), null, 'not while it works');
  assert.equal(turnEndOf([rows[0]], false), null, 'not before it has answered');
  assert.deepEqual(turnEndOf([rows[0], { kind: 'assistant', id: 'a2', at: at(3), text: 'x', error: true }], false), { state: 'failed' });
  assert.deepEqual(turnEndOf([rows[0], { kind: 'note', id: 'n1', at: at(3), text: 'Stopped by you.' }], false), { state: 'stopped' });
  assert.equal(turnEndOf([], false), null);
});

test('a link to a file is told from a link to the web; a path a tool wrote is read as a file of the folder', async () => {
  const { isFileLink, insideFolder } = await load();
  assert.equal(isFileLink('./README.md'), true);
  assert.equal(isFileLink('src/app.js'), true);
  assert.equal(isFileLink('https://orkosi.com'), false);
  assert.equal(isFileLink('mailto:a@b.c'), false);
  assert.equal(isFileLink('#top'), false);
  assert.equal(isFileLink(''), false);
  assert.equal(insideFolder('/Users/me/site/src/app.js', '/Users/me/site'), 'src/app.js');
  assert.equal(insideFolder('/Users/me/site/', '/Users/me/site'), null);
  assert.equal(insideFolder('/Users/me/other/app.js', '/Users/me/site'), null, 'a file of another folder is not opened');
  assert.equal(insideFolder('/Users/me/site-2/app.js', '/Users/me/site'), null, 'a folder whose name begins the same is another folder');
  assert.equal(insideFolder('./README.md', '/Users/me/site'), 'README.md');
  assert.equal(insideFolder('README.md', null), 'README.md');
  assert.equal(insideFolder('../secret', '/Users/me/site'), null);
  assert.equal(insideFolder('C:\\work\\site\\app.js', 'C:\\work\\site'), 'app.js');
});

test('a file card says where the file is inside the folder, nothing at the root, the disk folder outside it', async () => {
  const { whereOf } = await load();
  const card = (p) => ({ path: p, name: p.split(/[/\\]/).pop() });
  assert.equal(whereOf(card('/Users/me/site/server.mjs'), '/Users/me/site'), '', 'at the root: no place to say');
  assert.equal(whereOf(card('/Users/me/site/src/pages/Home.jsx'), '/Users/me/site'), 'src/pages');
  assert.equal(whereOf(card('src/pages/Home.jsx'), '/Users/me/site'), 'src/pages', 'a path the tool wrote from the root');
  assert.equal(whereOf(card('/Users/me/other/app.js'), '/Users/me/site'), '/Users/me/other', 'outside: the folder on the disk');
  assert.equal(whereOf(card('C:\\work\\site\\app\\main.js'), 'C:\\work\\site'), 'app');
});
