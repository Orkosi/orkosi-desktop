'use strict';

/**
 * history.test.js — the commits of a branch, in real repositories: pages, who and when, the ones not yet pushed,
 * where the branch left the main one, search by the words of the subject; one commit with its files and both texts;
 * a commit undone as a new commit (refused in words when the lines moved since, or when the person's own changes
 * are in the way); the message of the last unpushed commit changed, a pushed one refused; a root commit; a
 * repository with no commit yet; a detached head.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createGit } = require('../src/main/git');
const { createHistory, wordsOf, PAGE } = require('../src/main/history');

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (dir, name, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
};
const read = (dir, name) => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8') : null);

/** A repository on `main` with a remote that has its first commits, and a branch `feat` with more of its own. */
function repo(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-history-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'site');
  const bare = path.join(dir, 'site.git');
  fs.mkdirSync(root);
  sh(root, 'init', '-q', '-b', 'main');
  sh(root, 'config', 'user.name', 'Ana');
  sh(root, 'config', 'user.email', 'ana@example.test');
  const commit = (name, text, subject) => {
    write(root, name, text);
    sh(root, 'add', '-A');
    sh(root, 'commit', '-q', '-m', subject);
    return sh(root, 'rev-parse', 'HEAD');
  };
  const c1 = commit('README.md', '# Site\n', 'First version');
  const c2 = commit('pages/opening hours.md', 'Mon\n', 'Add the opening hours page');
  sh(dir, 'clone', '-q', '--bare', root, bare);
  sh(root, 'remote', 'add', 'origin', bare);
  sh(root, 'fetch', '-q', 'origin');
  sh(root, 'branch', '-q', '--set-upstream-to=origin/main', 'main');
  sh(root, 'checkout', '-q', '-b', 'feat');
  const c3 = commit('pages/opening hours.md', 'Mon-Fri\n', 'Weekdays on the hours page');
  const c4 = commit('página.md', 'nova\n', 'A new page with a unicode name');
  const git = createGit({ env: async () => process.env });
  return { dir, root, bare, commits: { c1, c2, c3, c4 }, commit, history: createHistory({ git }) };
}

test('the words of a search are a few lowercase words', () => {
  assert.deepEqual(wordsOf('  Opening   HOURS '), ['opening', 'hours']);
  assert.deepEqual(wordsOf(''), []);
  assert.equal(wordsOf('a b c d e f g h i j').length, 8);
});

test('the log of the branch: who, when, not yet pushed, where it left main, in pages, searched', async (t) => {
  const { root, commits, commit, history } = repo(t);
  const page = await history.log(root);
  assert.equal(page.branch, 'feat');
  assert.equal(page.upstream, null, 'feat has no remote copy');
  assert.equal(page.main, 'main');
  assert.equal(page.fork, commits.c2);
  assert.equal(page.more, false);
  assert.deepEqual(
    page.commits.map((c) => [c.subject, c.who, c.unpushed, c.fork, c.parents]),
    [
      ['A new page with a unicode name', 'Ana', true, false, 1],
      ['Weekdays on the hours page', 'Ana', true, false, 1],
      ['Add the opening hours page', 'Ana', true, true, 1],
      ['First version', 'Ana', true, false, 0],
    ],
    'without a remote copy every commit is unpushed',
  );
  assert.equal(page.commits[0].id, commits.c4);
  assert.equal(page.commits[0].short, commits.c4.slice(0, 7));
  assert.ok(Date.now() - Date.parse(page.commits[0].at) < 60000);

  // on main, with a remote copy: only what is ahead of it is unpushed
  sh(root, 'checkout', '-q', 'main');
  const c5 = commit('README.md', '# Site!\n', 'Louder title');
  const main = await history.log(root);
  assert.equal(main.upstream, 'origin/main');
  assert.equal(main.main, null, 'main is the main branch: it left nothing');
  assert.deepEqual(
    main.commits.map((c) => [c.subject, c.unpushed]),
    [
      ['Louder title', true],
      ['Add the opening hours page', false],
      ['First version', false],
    ],
  );
  assert.equal(main.commits[0].id, c5);

  // pages
  for (let i = 0; i < PAGE + 5; i += 1) commit('n.txt', `${i}\n`, `Step ${i}`);
  const first = await history.log(root);
  assert.equal(first.commits.length, PAGE);
  assert.equal(first.more, true);
  const second = await history.log(root, { skip: PAGE });
  assert.equal(second.commits.length, 8);
  assert.equal(second.more, false);
  assert.equal(second.commits[second.commits.length - 1].subject, 'First version');
  const small = await history.log(root, { skip: 0, limit: 3 });
  assert.equal(small.commits.length, 3);
  assert.equal(small.more, true);

  // by words of the subject, in any case and order
  const found = await history.log(root, { query: 'HOURS page' });
  assert.deepEqual(
    found.commits.map((c) => c.subject),
    ['Add the opening hours page'],
  );
  assert.deepEqual((await history.log(root, { query: 'nothing like this' })).commits, []);
  // (each word on its own: "step" and "1" find Step 1, 10 to 19, 21, 31, 41 and 51)
  assert.equal((await history.log(root, { query: 'step 1' })).commits.length, 15);
});

test('one commit with its files and both texts; a root commit; a merge', async (t) => {
  const { root, commits, history } = repo(t);
  const one = await history.commit(root, commits.c3);
  assert.equal(one.subject, 'Weekdays on the hours page');
  assert.equal(one.who, 'Ana');
  assert.equal(one.short, commits.c3.slice(0, 7));
  assert.equal(one.unpushed, true);
  assert.equal(one.merge, false);
  assert.deepEqual(one.files, [{ path: 'pages/opening hours.md', status: 'M', before: 'Mon\n', after: 'Mon-Fri\n' }]);
  const byShort = await history.commit(root, commits.c4.slice(0, 7));
  assert.deepEqual(byShort.files, [{ path: 'página.md', status: 'A', before: null, after: 'nova\n' }]);
  const first = await history.commit(root, commits.c1);
  assert.deepEqual(first.files, [{ path: 'README.md', status: 'A', before: null, after: '# Site\n' }]);
  await assert.rejects(history.commit(root, 'deadbeef'), { code: 'NO_COMMIT' });
  await assert.rejects(history.commit(root, '../x'), { code: 'NO_COMMIT' });

  sh(root, 'checkout', '-q', 'main');
  sh(root, 'merge', '-q', '--no-ff', '-m', 'Merge feat', 'feat');
  const merged = await history.commit(root, sh(root, 'rev-parse', 'HEAD'));
  assert.equal(merged.merge, true);
  assert.deepEqual(
    merged.files.map((f) => f.path),
    ['pages/opening hours.md', 'página.md'],
    'against its first parent',
  );
  assert.equal((await history.log(root)).commits[0].parents, 2);
});

test('a commit is undone as a new commit; refused when lines moved since or the person’s changes are in the way', async (t) => {
  const { root, commits, history } = repo(t);
  const done = await history.revert(root, commits.c4);
  assert.equal(done.reverted, commits.c4);
  assert.equal(read(root, 'página.md'), null);
  assert.match(sh(root, 'log', '-1', '--format=%s'), /^Revert "A new page with a unicode name"/);
  assert.equal(done.commit, sh(root, 'rev-parse', 'HEAD'));

  // the person changed the file the undo would touch: refused before anything moves
  write(root, 'pages/opening hours.md', 'Mon-Fri 8-18\n');
  await assert.rejects(history.revert(root, commits.c3), { code: 'WOULD_OVERWRITE', files: ['pages/opening hours.md'] });
  assert.equal(read(root, 'pages/opening hours.md'), 'Mon-Fri 8-18\n');
  sh(root, 'checkout', '--', '.');

  // the same lines were changed by a later commit: the undo conflicts, is taken back whole, and says which file
  write(root, 'pages/opening hours.md', 'Mon-Sat\n');
  sh(root, 'add', '-A');
  sh(root, 'commit', '-q', '-m', 'Saturdays too');
  const before = sh(root, 'rev-parse', 'HEAD');
  await assert.rejects(history.revert(root, commits.c3), { code: 'CONFLICTS', files: ['pages/opening hours.md'] });
  assert.equal(sh(root, 'rev-parse', 'HEAD'), before, 'no commit was made');
  assert.equal(sh(root, 'status', '--porcelain'), '', 'nothing half done is left');
  assert.equal(read(root, 'pages/opening hours.md'), 'Mon-Sat\n');
});

test('the message of the last unpushed commit is changed; a pushed one, or an earlier one, is refused', async (t) => {
  const { root, commits, history } = repo(t);
  write(root, 'README.md', '# Edited but not committed\n');
  const changed = await history.reword(root, commits.c4, 'A new page\n\nWith a unicode name.\n');
  assert.equal(changed.subject, 'A new page');
  assert.equal(changed.body, 'With a unicode name.');
  assert.equal(sh(root, 'log', '-1', '--format=%B').trim(), 'A new page\n\nWith a unicode name.');
  assert.equal(read(root, 'README.md'), '# Edited but not committed\n', 'the working tree is left alone');
  assert.equal(
    sh(root, '-c', 'core.quotepath=false', 'show', '--format=', '--name-only', 'HEAD'),
    'página.md',
    'nothing uncommitted went into it',
  );
  await assert.rejects(history.reword(root, commits.c3, 'x'), { code: 'NOT_LAST' });
  await assert.rejects(history.reword(root, changed.id, '   '), { code: 'EMPTY' });

  sh(root, 'checkout', '-q', '--', '.');
  sh(root, 'checkout', '-q', 'main');
  await assert.rejects(history.reword(root, commits.c2, 'x'), { code: 'PUSHED' });
});

test('a repository with no commit yet, and a detached head', async (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-history-empty-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  sh(dir, 'init', '-q', '-b', 'main');
  const history = createHistory({ git: createGit({ env: async () => process.env }) });
  assert.deepEqual(await history.log(dir), { commits: [], more: false, branch: null, upstream: null, main: null, fork: null, empty: true });

  const { root, commits } = repo(t);
  sh(root, 'checkout', '-q', commits.c3);
  const detached = await history.log(root);
  assert.equal(detached.branch, null);
  assert.equal(detached.commits.length, 3);
  assert.equal(detached.fork, commits.c2);
});
