'use strict';

/**
 * branches.test.js — the branches of a folder, in real repositories: the current one marked and the recent ones
 * first, the remote ones not yet local, a switch, a new branch from here or from a commit, a remote branch taken as
 * local; a switch with uncommitted changes refused until the person chooses (taken along, or put aside first), one
 * that git cannot take along said in words; a branch checked out in another folder says where; a bad name; a
 * detached head; a repository with no commit yet.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createGit } = require('../src/main/git');
const { createBranches, recentOf } = require('../src/main/branches');

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (dir, name, text) => fs.writeFileSync(path.join(dir, name), text);
const read = (dir, name) => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8') : null);

function repo(t) {
  // (the native real path: on Windows the temporary folder is named in the short 8.3 form, which git never writes)
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-branches-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'site');
  const bare = path.join(dir, 'site.git');
  fs.mkdirSync(root);
  sh(root, 'init', '-q', '-b', 'main');
  sh(root, 'config', 'user.name', 'Me');
  sh(root, 'config', 'user.email', 'me@example.test');
  write(root, 'README.md', '# Site\n');
  sh(root, 'add', '-A');
  sh(root, 'commit', '-q', '-m', 'first');
  sh(root, 'branch', 'old-work');
  sh(root, 'checkout', '-q', '-b', 'feat/hours');
  write(root, 'hours.md', 'Mon\n');
  sh(root, 'add', '-A');
  sh(root, 'commit', '-q', '-m', 'hours');
  sh(root, 'checkout', '-q', 'main');
  sh(dir, 'clone', '-q', '--bare', root, bare);
  sh(bare, 'branch', 'from-remote', 'main');
  sh(root, 'remote', 'add', 'origin', bare);
  sh(root, 'fetch', '-q', 'origin');
  const git = createGit({ env: async () => process.env });
  return { dir, root, bare, branches: createBranches({ git }) };
}

test('a background status read leaves the index untouched while a coding tool works', async (t) => {
  const { root } = repo(t);
  const index = path.join(root, '.git', 'index');
  const before = fs.readFileSync(index);
  // Same content, different stat data. A normal status rewrites the cached entry.
  const changed = new Date(Date.now() - 60000);
  fs.utimesSync(path.join(root, 'README.md'), changed, changed);
  const git = createGit({ env: async () => process.env });
  assert.equal(await git.run(['status', '--porcelain'], { cwd: root }), '');
  assert.deepEqual(fs.readFileSync(index), before);
  write(root, 'README.md', '# New site\n');
  assert.match(await git.run(['status', '--porcelain'], { cwd: root }), / M README.md/);
  assert.deepEqual(fs.readFileSync(index), before);
});

test('the recent branches come out of git’s own log of checkouts, most recent first', () => {
  const reflog = [
    'commit: x',
    'checkout: moving from main to feat/hours',
    'checkout: moving from old-work to main',
    'checkout: moving from main to old-work',
  ];
  assert.deepEqual(recentOf(reflog.join('\n')), ['feat/hours', 'main', 'old-work']);
  assert.deepEqual(recentOf(''), []);
});

test('the list: the current branch first, the recent ones next, remote branches not yet local', async (t) => {
  const { root, branches } = repo(t);
  const all = await branches.list(root);
  assert.equal(all.current, 'main');
  assert.equal(all.detached, false);
  assert.deepEqual(
    all.locals.map((b) => [b.name, b.current, b.elsewhere]),
    [
      ['main', true, null],
      ['feat/hours', false, null],
      ['old-work', false, null],
    ],
    'main (current), then the ones moved to and from, most recent first',
  );
  assert.equal(all.locals[0].upstream, null);
  assert.match(all.locals[1].short, /^[0-9a-f]{7,}$/);
  assert.deepEqual(all.remotes, [{ name: 'origin/from-remote', short: 'from-remote' }], 'the ones that are local already are not repeated');
});

test('switch, a new branch from here and from a commit, a remote branch taken as local', async (t) => {
  const { root, branches } = repo(t);
  assert.deepEqual(await branches.switchTo(root, { name: 'feat/hours' }), { branch: 'feat/hours', aside: false, carried: 0 });
  assert.equal(sh(root, 'branch', '--show-current'), 'feat/hours');
  assert.equal(read(root, 'hours.md'), 'Mon\n');
  assert.deepEqual(
    await branches.switchTo(root, { name: 'feat/hours' }),
    { branch: 'feat/hours', aside: false, carried: 0 },
    'already there',
  );

  await branches.switchTo(root, { name: 'feat/footer', create: true });
  assert.equal(sh(root, 'branch', '--show-current'), 'feat/footer');
  assert.equal(sh(root, 'rev-parse', 'HEAD'), sh(root, 'rev-parse', 'feat/hours'), 'from here');
  await branches.switchTo(root, { name: 'fix/typo', create: true, from: 'main' });
  assert.equal(sh(root, 'rev-parse', 'HEAD'), sh(root, 'rev-parse', 'main'));
  await assert.rejects(branches.switchTo(root, { name: 'main', create: true }), { code: 'EXISTS' });
  await assert.rejects(branches.switchTo(root, { name: 'nowhere' }), { code: 'NO_BRANCH' });
  await assert.rejects(branches.switchTo(root, { name: 'x', create: true, from: 'nowhere' }), { code: 'NO_FROM' });
  await assert.rejects(branches.switchTo(root, { name: 'bad name' }), { code: 'BAD_NAME' });
  await assert.rejects(branches.switchTo(root, { name: 'a..b', create: true }), { code: 'BAD_NAME' });
  await assert.rejects(branches.switchTo(root, { name: '' }), { code: 'NO_NAME' });

  await branches.switchTo(root, { name: 'from-remote', remote: 'origin/from-remote' });
  assert.equal(sh(root, 'branch', '--show-current'), 'from-remote');
  assert.equal(sh(root, 'rev-parse', '--abbrev-ref', '@{upstream}'), 'origin/from-remote');
  await assert.rejects(branches.switchTo(root, { name: 'x', remote: 'origin/nowhere' }), { code: 'NO_BRANCH' });
  const now = await branches.list(root);
  assert.deepEqual(now.remotes, []);
  assert.equal(now.locals[0].name, 'from-remote');
  assert.equal(now.locals[0].upstream, 'origin/from-remote');
});

test('uncommitted changes: asked about, taken along, put aside first, or refused in words when git cannot', async (t) => {
  const { root, branches } = repo(t);
  write(root, 'README.md', '# Site\n\nMore.\n');
  write(root, 'notes.md', 'untracked\n');
  await assert.rejects(branches.switchTo(root, { name: 'old-work' }), (err) => {
    assert.equal(err.code, 'UNCOMMITTED');
    assert.deepEqual(err.details, { files: 1 });
    assert.equal(err.message, '1 file has changes that are in no commit.');
    return true;
  });
  assert.equal(sh(root, 'branch', '--show-current'), 'main', 'nothing moved');

  const carried = await branches.switchTo(root, { name: 'old-work', changes: 'carry' });
  assert.deepEqual(carried, { branch: 'old-work', aside: false, carried: 1 });
  assert.equal(read(root, 'README.md'), '# Site\n\nMore.\n', 'the change came along');
  assert.equal(read(root, 'notes.md'), 'untracked\n');

  const aside = await branches.switchTo(root, { name: 'main', changes: 'aside' });
  assert.deepEqual(aside, { branch: 'main', aside: true, carried: 0 });
  assert.equal(read(root, 'README.md'), '# Site\n', 'clean');
  assert.equal(read(root, 'notes.md'), null, 'the untracked file went aside too');
  assert.match(sh(root, 'stash', 'list'), /On old-work: Before switching to main/);

  // a change git cannot take along: the file differs on the other branch
  write(root, 'hours.md', 'Sat\n');
  sh(root, 'add', 'hours.md');
  sh(root, 'commit', '-q', '-m', 'saturday on main');
  write(root, 'hours.md', 'Sun\n');
  await assert.rejects(branches.switchTo(root, { name: 'feat/hours', changes: 'carry' }), { code: 'WOULD_OVERWRITE' });
  assert.equal(sh(root, 'branch', '--show-current'), 'main');
  assert.equal(read(root, 'hours.md'), 'Sun\n', 'nothing lost');
});

test('a branch checked out in another folder says where; a detached head; no commit yet', async (t) => {
  const { dir, root, branches } = repo(t);
  const other = path.join(dir, 'elsewhere');
  sh(root, 'worktree', 'add', '-q', other, 'feat/hours');
  const all = await branches.list(root);
  assert.equal(all.locals.find((b) => b.name === 'feat/hours').elsewhere, other);
  await assert.rejects(branches.switchTo(root, { name: 'feat/hours' }), (err) => {
    assert.equal(err.code, 'ELSEWHERE');
    assert.equal(err.message, `“feat/hours” is checked out in ${other}. Open that folder instead.`);
    assert.deepEqual(err.details, { dir: other });
    return true;
  });

  sh(root, 'checkout', '-q', '--detach');
  const detached = await branches.list(root);
  assert.equal(detached.current, null);
  assert.equal(detached.detached, true);
  assert.match(detached.head, /^[0-9a-f]{7,}$/);
  assert.equal(
    detached.locals.some((b) => b.current),
    false,
  );
  await branches.switchTo(root, { name: 'main' });
  assert.equal(sh(root, 'branch', '--show-current'), 'main');

  const empty = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-branches-empty-')));
  t.after(() => fs.rmSync(empty, { recursive: true, force: true }));
  sh(empty, 'init', '-q', '-b', 'main');
  const none = await branches.list(empty);
  assert.deepEqual(none, { current: 'main', head: null, detached: false, locals: [], remotes: [] });
  await assert.rejects(branches.list(path.join(dir, 'nowhere')), { code: 'NOT_A_REPO' });
});
