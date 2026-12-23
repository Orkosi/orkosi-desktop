'use strict';

/**
 * review.test.js — reviewing the changes of a folder, run without Electron: the message a batch of notes becomes,
 * the notes kept and followed while the files change, the counts of all the changes, and the order they are read in.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { formatNote, formatNotes } = require('../src/main/review-notes-format');
const { createReviewNotes, placeOf } = require('../src/main/review-notes');
const { createAllChanges } = require('../src/main/all-changes');
const { createFiles } = require('../src/main/files');
const { createGit } = require('../src/main/git');
const { createStore } = require('../src/main/store');
const { createWorkspaces } = require('../src/main/workspaces');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-test-')));
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const gitOf = () => createGit({ env: async () => process.env });

/** A repository with one commit, and the real store, workspaces and files over it. */
async function folder(contents) {
  const dir = tmp();
  const repo = path.join(dir, 'site');
  fs.mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.name', 'Me');
  sh(repo, 'config', 'user.email', 'me@example.test');
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(repo, name)), { recursive: true });
    fs.writeFileSync(path.join(repo, name), text);
  };
  for (const [name, text] of Object.entries(contents)) write(name, text);
  sh(repo, 'add', '-A');
  sh(repo, 'commit', '-q', '-m', 'first version');
  const git = gitOf();
  const open = () => {
    const store = createStore({ dir: path.join(dir, 'profile') });
    const workspaces = createWorkspaces({ api: {}, git, store, envId: () => 'dev' });
    const files = createFiles({ workspaces, git });
    let n = 0;
    return { workspaces, files, notes: createReviewNotes({ workspaces, files, now: () => (n += 1) }) };
  };
  const first = open();
  const { id } = await first.workspaces.addFolder(repo);
  return { ...first, id, repo, write, git, reopen: open };
}

test('the message: each note with its file, its line and the words, safe inside their quotes', () => {
  const note = { filePath: 'pages/hours.js', lineNumber: 3, body: 'Close at 18' };
  assert.equal(formatNote(note), 'File: pages/hours.js\nLine: 3\nUser comment: "Close at 18"');
  assert.match(formatNote({ ...note, startLine: 1 }), /\nLines: 1-3\n/);
  assert.match(formatNote({ ...note, startLine: 3 }), /\nLine: 3\n/);
  assert.match(formatNote({ ...note, lineNumber: 0 }), /\nScope: file\n/);
  assert.match(formatNote({ ...note, body: 'Say "open"\nor C:\\x' }), /User comment: "Say \\"open\\"\\nor C:\\\\x"$/);
  // a line that is not there any more is said by what it was
  assert.equal(
    formatNote({ ...note, state: 'changed', selectedText: 'close: 17,\n};' }),
    'File: pages/hours.js\nLine: 3\nExcerpt:\n> close: 17,\n> };\nUser comment: "Close at 18"',
  );
  assert.equal(formatNote({ ...note, state: 'here', selectedText: 'close: 17,' }), formatNote(note));
  assert.equal(formatNotes([note, { ...note, filePath: 'a.md' }]), `${formatNote(note)}\n\n${formatNote({ ...note, filePath: 'a.md' })}`);
});

test('the place of a note: it follows its lines, and says when they are nowhere', () => {
  const note = { lineNumber: 2, selectedText: 'two' };
  assert.deepEqual(placeOf(note, ['one', 'two']), { state: 'here', lineNumber: 2 });
  assert.deepEqual(placeOf(note, ['zero', 'one', 'two']), { state: 'here', lineNumber: 3 });
  assert.deepEqual(placeOf(note, ['one', 'other']), { state: 'changed', lineNumber: 2 });
  assert.deepEqual(placeOf(note, ['one']), { state: 'gone', lineNumber: 2 });
  assert.deepEqual(placeOf(note, null), { state: 'gone', lineNumber: 2 });
  assert.deepEqual(placeOf(note, ['two', 'x', 'two']), { state: 'changed', lineNumber: 2 }, 'two such lines: neither is guessed');
  const range = { startLine: 1, lineNumber: 2, selectedText: 'one\ntwo' };
  assert.deepEqual(placeOf(range, ['', 'one', 'two']), { state: 'here', startLine: 2, lineNumber: 3 });
  assert.deepEqual(placeOf({ lineNumber: 5 }, ['one']), { state: 'gone', lineNumber: 5 });
});

test('notes are kept with the folder, followed, changed, removed and sent once', async () => {
  const at = await folder({ 'a.js': 'one\ntwo\nthree\n', 'b.js': 'b\r\nbb\r\n' });
  const { id, notes, write } = at;
  assert.deepEqual(notes.list(id), { notes: [], message: '' });
  notes.add(id, { filePath: 'b.js', lineNumber: 2, startLine: 1, selectedText: 'b\nbb', body: 'Both lines' });
  const both = notes.add(id, { filePath: 'a.js', lineNumber: 2, selectedText: 'two', body: '  Say 2  ' }).notes;
  assert.deepEqual(
    both.map((n) => [n.filePath, n.startLine, n.lineNumber, n.body, n.state]),
    [
      ['a.js', undefined, 2, 'Say 2', 'here'],
      ['b.js', 1, 2, 'Both lines', 'here'],
    ],
  );
  assert.throws(() => notes.add(id, { filePath: 'a.js', lineNumber: 1, body: '  ' }), /Write the note first/);
  assert.throws(() => notes.add(id, { filePath: 'a.js', lineNumber: 0, body: 'x' }), /Choose the line/);
  assert.throws(() => notes.add(id, { filePath: '../out.js', lineNumber: 1, body: 'x' }), /outside the workspace/);

  // the app starts again: they are read from the disk
  const again = at.reopen().notes;
  assert.deepEqual(
    again.list(id).notes.map((n) => n.body),
    ['Say 2', 'Both lines'],
  );

  // the file is written: the note goes with its line, then says that the line is not there, and is never lost
  write('a.js', 'zero\none\ntwo\nthree\n');
  assert.equal(again.list(id).notes[0].lineNumber, 3);
  write('a.js', 'zero\none\n2\nthree\n');
  assert.deepEqual([again.list(id).notes[0].state, again.list(id).notes[0].lineNumber], ['changed', 3], 'where it was last');
  fs.rmSync(path.join(at.repo, 'a.js'));
  assert.deepEqual([again.list(id).notes[0].state, again.list(id).notes[0].fileMissing], ['gone', true]);
  assert.equal(again.edit(id, both[0].id, 'Say two').notes[0].body, 'Say two');
  assert.throws(() => again.edit(id, 'nobody', 'x'), /no longer there/);

  // a tool that did not take the message: everything stays
  assert.throws(() => again.send(id, () => false), /The notes are kept/);
  assert.equal(again.list(id).notes.length, 2);
  const told = [];
  const after = again.send(id, (message) => told.push(message));
  assert.deepEqual([after.sent, after.notes, told.length], [2, [], 1]);
  assert.equal(
    told[0],
    'File: a.js\nLine: 3\nExcerpt:\n> two\nUser comment: "Say two"\n\nFile: b.js\nLines: 1-2\nUser comment: "Both lines"',
  );
  assert.throws(() => again.send(id, () => true), /no note to send/);
  const one = again.add(id, { filePath: 'b.js', lineNumber: 1, body: 'x' }).notes[0];
  assert.deepEqual(again.remove(id, [one.id]).notes, []);
});

test('all the changes: every changed file with its counts, against the commit its change is drawn against', async () => {
  const at = await folder({ 'a.js': 'one\ntwo\n', 'gone.md': 'x\ny\n', 'old name.md': 'same\n', 'pic.bin': 'a\0b' });
  const changes = createAllChanges({ workspaces: at.workspaces, git: at.git, files: at.files });
  assert.deepEqual(await changes(at.id), []);
  at.write('a.js', 'one\n2\nthree\n');
  at.write('dir/café, new.md', 'first\nsecond');
  at.write('pic.bin', 'a\0c');
  fs.rmSync(path.join(at.repo, 'gone.md'));
  sh(at.repo, 'mv', 'old name.md', 'new name.md');
  const now = await changes(at.id);
  assert.deepEqual(
    now.map((f) => [f.path, f.status, f.added, f.removed]),
    [
      ['a.js', 'M', 2, 1],
      ['dir/café, new.md', 'A', 2, 0],
      ['gone.md', 'D', 0, 2],
      ['new name.md', 'A', 1, 0],
      ['old name.md', 'D', 0, 1],
      ['pic.bin', 'M', null, null],
    ],
  );
  at.write('a.js', 'one\n2\nthree more\n');
  const later = await changes(at.id);
  assert.notEqual(later[0].stamp, now[0].stamp, 'a file written again is read again');
  assert.equal(later[2].stamp, now[2].stamp);
});

test('all the changes of a repository without a commit: every file is new', async () => {
  const dir = tmp();
  sh(dir, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'a.md'), 'a\n');
  fs.writeFileSync(path.join(dir, 'b.md'), 'b\n');
  sh(dir, 'add', 'a.md');
  const workspaces = { byId: () => ({ dir }), baseOf: async () => null };
  const git = gitOf();
  const changes = await createAllChanges({ workspaces, git, files: createFiles({ workspaces, git }) })('w');
  assert.deepEqual(
    changes.map((f) => [f.path, f.status, f.added]),
    [
      ['a.md', 'A', 1],
      ['b.md', 'A', 1],
    ],
  );
});

test('the lines of a note: a range, how it is said, and a draft carried through a change of the file', async () => {
  const { orderLineRange, toLineTarget, getSelectionEndLine, lineLabel, remapDraft } = await import('../src/renderer/src/review-lines.js');
  assert.deepEqual(toLineTarget(orderLineRange(5, 2)), { lineNumber: 5, startLine: 2 });
  assert.deepEqual(toLineTarget(orderLineRange(2, 2)), { lineNumber: 2, startLine: undefined });
  assert.equal(getSelectionEndLine({ startLineNumber: 1, endLineNumber: 3, endColumn: 1 }), 2);
  assert.equal(getSelectionEndLine({ startLineNumber: 1, endLineNumber: 3, endColumn: 2 }), 3);
  assert.deepEqual(
    [lineLabel({ lineNumber: 4 }), lineLabel({ startLine: 2, lineNumber: 4 }), lineLabel({ startLine: 2, lineNumber: 4 }, true)],
    ['line 4', 'lines 2-4', 'L2-L4'],
  );
  assert.deepEqual(remapDraft({ lineNumber: 2 }, ['a', 'b'], ['new', 'a', 'b']), { lineNumber: 3 });
  assert.deepEqual(remapDraft({ lineNumber: 1 }, ['a', 'b'], ['a', 'b', 'c']), { lineNumber: 1 });
  assert.deepEqual(remapDraft({ startLine: 1, lineNumber: 3 }, ['a', 'b', 'c'], ['x']), { startLine: 1, lineNumber: 1 });
});

test('files are read a few at a time, what is on screen first, and not what was scrolled past', async () => {
  const { createLoadScheduler, startsFolded } = await import('../src/renderer/src/load-scheduler.js');
  assert.equal(startsFolded({ added: 1500, removed: 501 }), true);
  assert.equal(startsFolded({ added: null, removed: null }), false);
  const started = [];
  const finish = new Map();
  let onScreen = new Set(['a', 'b', 'c']);
  const scheduler = createLoadScheduler({
    load: (key) => (started.push(key), new Promise((resolve) => finish.set(key, resolve))),
    rendered: () => onScreen,
    maxConcurrent: 2,
  });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  for (const key of ['a', 'b', 'c', 'far']) scheduler.request(key, { viewportOnly: true });
  await settle();
  assert.deepEqual(started, ['a', 'b']);
  onScreen = new Set(['d']);
  scheduler.request('d', { viewportOnly: true });
  finish.get('a')();
  await settle();
  assert.deepEqual(started, ['a', 'b', 'd'], 'c was scrolled past before its turn');
  scheduler.dispose();
  finish.get('b')();
  await settle();
  assert.equal(started.length, 3);
});
