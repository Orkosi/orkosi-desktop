'use strict';

/**
 * stash.test.js — changes put aside and brought back, in real repositories: the list says the note, when, how many
 * files and the branch; untracked files go along; one is brought back and kept, or dropped; a bring-back that would
 * run over the person's changes is refused before anything moves; one that conflicts says which files and stays;
 * names with spaces and unicode; a repository with no commit yet cannot stash and says so.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createGit } = require('../src/main/git');
const { createStash, partsOf } = require('../src/main/stash');

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const AS = ['-c', 'user.name=Me', '-c', 'user.email=me@example.test'];
const write = (dir, name, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
};
const read = (dir, name) => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8') : null);

function repo(t, { commit = true } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-stash-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'site');
  fs.mkdirSync(root);
  sh(root, 'init', '-q', '-b', 'main');
  sh(root, 'config', 'user.name', 'Me');
  sh(root, 'config', 'user.email', 'me@example.test');
  write(root, 'README.md', '# Site\n');
  write(root, 'pages/opening hours.md', 'Mon\n');
  if (commit) {
    sh(root, 'add', '-A');
    sh(root, ...AS, 'commit', '-q', '-m', 'first');
  }
  const git = createGit({ env: async () => process.env });
  return { dir, root, stash: createStash({ git }) };
}

test('the words of a stash are read as its branch and note', () => {
  assert.deepEqual(partsOf('On main: a note'), { branch: 'main', note: 'a note' });
  assert.deepEqual(partsOf('On feat/x: with: colons'), { branch: 'feat/x', note: 'with: colons' });
  assert.deepEqual(partsOf('WIP on main: 1a2b3c4 first'), { branch: 'main', note: '' });
  assert.deepEqual(partsOf('WIP on (no branch): 1a2b3c4 first'), { branch: null, note: '' });
  assert.deepEqual(partsOf('something else'), { branch: null, note: 'something else' });
});

test('put aside with a note, listed, seen, brought back and kept, then dropped', async (t) => {
  const { root, stash } = repo(t);
  assert.deepEqual(await stash.list(root), []);
  await assert.rejects(stash.push(root, 'nothing'), { code: 'NOTHING' });
  write(root, 'README.md', '# Site\n\nMore.\n');
  write(root, 'pages/opening hours.md', 'Mon-Fri\n');
  write(root, 'página nova.md', 'nova\n');
  const made = await stash.push(root, '  Half of the   hours page ');
  assert.equal(made.note, 'Half of the hours page');
  assert.equal(made.branch, 'main');
  assert.equal(made.files, 3, 'two changed and one untracked');
  assert.ok(Date.now() - Date.parse(made.at) < 60000);
  assert.equal(sh(root, 'status', '--porcelain'), '', 'the folder is clean');
  assert.equal(read(root, 'página nova.md'), null);

  const seen = await stash.show(root, made.id);
  assert.deepEqual(
    seen.files.map((f) => [f.path, f.status, f.before, f.after]),
    [
      ['README.md', 'M', '# Site\n', '# Site\n\nMore.\n'],
      ['pages/opening hours.md', 'M', 'Mon\n', 'Mon-Fri\n'],
      ['página nova.md', 'A', null, 'nova\n'],
    ],
  );

  // a second one without a note has git's own words as none
  write(root, 'README.md', '# Other\n');
  const second = await stash.push(root, '');
  assert.equal(second.note, '');
  const both = await stash.list(root);
  assert.deepEqual(
    both.map((s) => [s.ref, s.note, s.files]),
    [
      ['stash@{0}', '', 1],
      ['stash@{1}', 'Half of the hours page', 3],
    ],
    'newest first',
  );

  const back = await stash.apply(root, made.id);
  assert.deepEqual(back, { applied: true, dropped: false, conflicts: [] });
  assert.equal(read(root, 'README.md'), '# Site\n\nMore.\n');
  assert.equal(read(root, 'página nova.md'), 'nova\n');
  assert.equal((await stash.list(root)).length, 2, 'kept in the list');
  // brought back a second time with the same changes present: refused before anything moves
  await assert.rejects(stash.apply(root, made.id), (err) => {
    assert.equal(err.code, 'WOULD_OVERWRITE');
    assert.deepEqual(err.files, ['README.md', 'pages/opening hours.md', 'página nova.md']);
    assert.match(err.message, /run over your own changes in README\.md, pages\/opening hours\.md, página nova\.md/);
    return true;
  });
  sh(root, 'checkout', '--', '.');
  fs.rmSync(path.join(root, 'página nova.md'));
  const dropped = await stash.apply(root, second.id, { drop: true });
  assert.equal(dropped.dropped, true);
  assert.equal(read(root, 'README.md'), '# Other\n');
  const left = await stash.list(root);
  assert.equal(left.length, 1);
  assert.equal(left[0].id, made.id);
  assert.equal(left[0].ref, 'stash@{0}', 'the names shifted: found by id, not by name');
  assert.deepEqual(await stash.drop(root, made.id), []);
  await assert.rejects(stash.drop(root, made.id), { code: 'GONE' });
  await assert.rejects(stash.show(root, 'f'.repeat(40)), { code: 'GONE' });
});

test('one that comes back with conflicts says which files and stays in the list; nothing is lost', async (t) => {
  const { root, stash } = repo(t);
  write(root, 'README.md', '# Mine\n');
  const made = await stash.push(root, 'mine');
  // meanwhile the branch moved on the same line, and the folder is clean
  write(root, 'README.md', '# Theirs\n');
  sh(root, 'add', '-A');
  sh(root, ...AS, 'commit', '-q', '-m', 'theirs');
  await assert.rejects(stash.apply(root, made.id, { drop: true }), (err) => {
    assert.equal(err.code, 'CONFLICTS');
    assert.deepEqual(err.files, ['README.md']);
    assert.match(err.message, /conflicts in README\.md/);
    return true;
  });
  assert.match(read(root, 'README.md'), /<<<<<<< Updated upstream[\s\S]*# Theirs[\s\S]*# Mine[\s\S]*>>>>>>> Stashed changes/);
  assert.equal((await stash.list(root)).length, 1, 'not dropped');
  assert.equal(sh(root, 'show', `${made.id}:README.md`), '# Mine');
});

test('a repository with no commit yet, and a detached head', async (t) => {
  const fresh = repo(t, { commit: false });
  await assert.rejects(fresh.stash.push(fresh.root, 'x'), (err) => {
    assert.ok(err.message, 'said in words');
    return true;
  });
  assert.deepEqual(await fresh.stash.list(fresh.root), []);

  const { root, stash } = repo(t);
  sh(root, 'checkout', '-q', '--detach');
  write(root, 'README.md', '# Detached\n');
  const made = await stash.push(root, 'while detached');
  assert.equal(made.branch, null);
  assert.equal(made.note, 'while detached');
  assert.equal(sh(root, 'branch', '--show-current'), '');
});
