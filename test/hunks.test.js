'use strict';

/**
 * hunks.test.js — a change kept or discarded one block at a time, in real repositories: the hunks of a file as git
 * cuts them, one kept (staged) while the other stays, one discarded while the rest of the file's edits stay, the last
 * discard undone, a new file, a deleted file, a renamed file, a binary file, names with spaces and unicode, a file
 * without a final newline, a repository with no commit yet, and the count of what is left to look at.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createGit } = require('../src/main/git');
const { createHunks, parseDiff, patchOf, unquote } = require('../src/main/hunks');

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const AS = ['-c', 'user.name=Me', '-c', 'user.email=me@example.test'];
const lines = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`);
const write = (dir, name, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
};
const read = (dir, name) => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8') : null);

function repo(t, { commit = true } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-hunks-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'site');
  fs.mkdirSync(root);
  sh(root, 'init', '-q', '-b', 'main');
  write(root, 'm.txt', `${lines(12, 'l').join('\n')}\n`);
  write(root, 'gone.md', 'gone\n');
  write(root, 'pic.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]));
  if (commit) {
    sh(root, 'add', '-A');
    sh(root, ...AS, 'commit', '-q', '-m', 'first');
  }
  const git = createGit({ env: async () => process.env });
  return { dir, root, hunks: createHunks({ git }) };
}
const twoHunks = (root) => write(root, 'm.txt', `${lines(12, 'l').with(1, 'L 2').with(10, 'L 11').join('\n')}\n`);

test('a diff is cut into files and hunks, and a hunk alone makes a patch', () => {
  const text = [
    'diff --git a/m.txt b/m.txt',
    'index 1b2a1c5..9597317 100644',
    '--- a/m.txt',
    '+++ b/m.txt',
    '@@ -1,5 +1,5 @@',
    ' l1',
    '-l2',
    '+L2',
    ' l3',
    ' l4',
    ' l5',
    '@@ -8,5 +8,6 @@ l7',
    ' l8',
    ' l9',
    ' l10',
    '-l11',
    '+L11',
    '+L11b',
    ' l12',
    'diff --git a/pic.png b/pic.png',
    'index 1234567..89abcde 100644',
    'Binary files a/pic.png and b/pic.png differ',
    'diff --git "a/p\\303\\241gina nova.md" "b/p\\303\\241gina nova.md"',
    'new file mode 100644',
    'index 0000000..e69de29',
    '--- /dev/null',
    '+++ "b/p\\303\\241gina nova.md"',
    '@@ -0,0 +1 @@',
    '+hi',
    '',
  ].join('\n');
  const files = parseDiff(text);
  assert.equal(files.length, 3);
  const [m, pic, nova] = files;
  assert.equal(m.path, 'm.txt');
  assert.equal(m.hunks.length, 2);
  assert.deepEqual(
    m.hunks.map((h) => [h.oldStart, h.oldLines, h.newStart, h.newLines, h.added, h.removed]),
    [
      [1, 5, 1, 5, 1, 1],
      [8, 5, 8, 6, 2, 1],
    ],
  );
  assert.match(m.hunks[0].id, /^1:[0-9a-f]{8}$/);
  assert.match(m.hunks[1].id, /^8:[0-9a-f]{8}$/);
  assert.equal(patchOf(m, m.hunks[1]), `${text.split('\n').slice(0, 4).join('\n')}\n${text.split('\n').slice(11, 19).join('\n')}\n`);
  assert.equal(pic.binary, true);
  assert.equal(pic.hunks.length, 0);
  assert.equal(nova.path, 'página nova.md');
  assert.equal(nova.isNew, true);
  assert.equal(nova.hunks[0].oldLines, 0);
  assert.equal(unquote('"a/with \\"quotes\\".md"'), 'with "quotes".md');
  assert.equal(unquote('/dev/null'), '/dev/null');
  assert.deepEqual(parseDiff(''), []);
});

test('one hunk is kept while the other stays, one is discarded while the rest stays, and the discard is undone', async (t) => {
  const { root, hunks } = repo(t);
  twoHunks(root);
  const was = await hunks.fileHunks(root, 'm.txt');
  assert.equal(was.kind, 'text');
  assert.equal(was.hunks.length, 2);
  assert.equal(was.left, 2);
  assert.equal(was.kept, 0);
  assert.equal(was.indexText, `${lines(12, 'l').join('\n')}\n`);
  assert.equal(await hunks.left(root), 2);

  const kept = await hunks.keep(root, 'm.txt', was.hunks[0].id);
  assert.equal(kept.hunks.length, 1, 'the other hunk is still to look at');
  assert.equal(kept.kept, 2, 'one line added and one removed are staged');
  assert.match(sh(root, 'diff', '--cached'), /\+L 2/);
  assert.doesNotMatch(sh(root, 'diff', '--cached'), /L 11/);
  assert.match(kept.indexText, /L 2/);
  assert.equal(await hunks.left(root), 1);

  // the id of the hunk left is the same as before: it did not move
  assert.equal(kept.hunks[0].id, was.hunks[1].id);
  assert.equal(hunks.undoable(root), null);
  const gone = await hunks.discard(root, 'm.txt', kept.hunks[0].id);
  assert.equal(gone.hunks.length, 0);
  assert.equal(read(root, 'm.txt'), `${lines(12, 'l').with(1, 'L 2').join('\n')}\n`, 'the kept hunk is still in the file');
  assert.deepEqual(hunks.undoable(root), { path: 'm.txt', what: 'a block (1 added, 1 removed)' });
  const back = await hunks.undo(root);
  assert.equal(back.hunks.length, 1);
  assert.match(read(root, 'm.txt'), /L 11/);
  assert.equal(hunks.undoable(root), null);
  await assert.rejects(hunks.undo(root), { code: 'NOTHING' });
  await assert.rejects(hunks.keep(root, 'm.txt', 'stale:1:1:00000000'), { code: 'HUNK_GONE' });

  // the kept file back to be looked at: both hunks again, nothing of the file lost
  const again = await hunks.unkeep(root, 'm.txt');
  assert.equal(again.hunks.length, 2);
  assert.equal(again.kept, 0);
  assert.equal(sh(root, 'diff', '--cached'), '');
});

test('a whole file: kept, discarded back to the index, a new file removed and brought back, a deleted one back', async (t) => {
  const { root, hunks } = repo(t);
  twoHunks(root);
  write(root, 'pages/opening hours.md', 'new\n');
  write(root, 'página.md', 'nova\n');
  fs.rmSync(path.join(root, 'gone.md'));
  assert.equal(await hunks.left(root), 2 + 2 + 1, 'two hunks, two new files, one deletion');

  assert.equal((await hunks.fileHunks(root, 'pages/opening hours.md')).kind, 'new');
  const keptNew = await hunks.keep(root, 'pages/opening hours.md');
  assert.equal(keptNew.kind, 'none');
  assert.equal(keptNew.left, 0);
  assert.match(sh(root, 'status', '--porcelain'), /^A {2}"?pages\/opening hours\.md"?$/m);
  const other = await hunks.discard(root, 'página.md');
  assert.equal(read(root, 'página.md'), null);
  assert.equal(other.kind, 'none');
  assert.deepEqual(hunks.undoable(root), { path: 'página.md', what: 'the whole file' });
  await hunks.undo(root);
  assert.equal(read(root, 'página.md'), 'nova\n');

  assert.equal((await hunks.fileHunks(root, 'gone.md')).kind, 'deleted');
  const restored = await hunks.discard(root, 'gone.md');
  assert.equal(restored.kind, 'none');
  assert.equal(read(root, 'gone.md'), 'gone\n');
  assert.deepEqual(hunks.undoable(root), { path: 'gone.md', what: 'the file' });
  await hunks.undo(root);
  assert.equal(read(root, 'gone.md'), null, 'undone: deleted again');

  // a changed file as a whole: back to what the index holds, which includes what was kept of it
  const first = (await hunks.fileHunks(root, 'm.txt')).hunks[0].id;
  await hunks.keep(root, 'm.txt', first);
  await hunks.discard(root, 'm.txt');
  assert.equal(read(root, 'm.txt'), `${lines(12, 'l').with(1, 'L 2').join('\n')}\n`);
  assert.equal((await hunks.fileHunks(root, 'm.txt')).left, 0);
  await hunks.undo(root);
  assert.match(read(root, 'm.txt'), /L 11/);
  await assert.rejects(hunks.discard(root, 'pages'), { code: 'IS_FOLDER' });
});

test('a binary file, a renamed file, a file without a final newline, and a repository with no commit yet', async (t) => {
  const { root, hunks } = repo(t);
  write(root, 'pic.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9, 9, 9]));
  const pic = await hunks.fileHunks(root, 'pic.png');
  assert.equal(pic.kind, 'binary');
  assert.equal(pic.left, 1);
  assert.equal(await hunks.left(root), 1);
  await hunks.discard(root, 'pic.png');
  assert.deepEqual([...fs.readFileSync(path.join(root, 'pic.png'))], [0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]);
  await hunks.undo(root);
  assert.deepEqual([...fs.readFileSync(path.join(root, 'pic.png'))], [0x89, 0x50, 0x4e, 0x47, 9, 9, 9, 9]);
  await hunks.keep(root, 'pic.png');
  assert.equal((await hunks.fileHunks(root, 'pic.png')).left, 0);

  sh(root, 'mv', 'gone.md', 'moved.md');
  const moved = await hunks.fileHunks(root, 'moved.md');
  assert.equal(moved.kind, 'renamed');
  assert.equal(moved.left, 0);

  write(root, 'm.txt', `${lines(12, 'l').join('\n')}\nno newline at the end`);
  const tail = await hunks.fileHunks(root, 'm.txt');
  assert.equal(tail.hunks.length, 1);
  await hunks.keep(root, 'm.txt', tail.hunks[0].id);
  assert.match(sh(root, 'diff', '--cached', '--', 'm.txt'), /\\ No newline at end of file/);

  const fresh = repo(t, { commit: false });
  const first = await fresh.hunks.fileHunks(fresh.root, 'm.txt');
  assert.equal(first.kind, 'new');
  await fresh.hunks.keep(fresh.root, 'm.txt');
  assert.equal((await fresh.hunks.fileHunks(fresh.root, 'm.txt')).kind, 'none');
  const back = await fresh.hunks.unkeep(fresh.root, 'm.txt');
  assert.equal(back.kind, 'new', 'unstaged without a HEAD to reset to');
  assert.equal(read(fresh.root, 'm.txt'), `${lines(12, 'l').join('\n')}\n`);
});
