'use strict';

/**
 * checkpoints.test.js — snapshots of a folder before each message, in real repositories: kept without touching the
 * index, the working tree or the branch; listed with what changed since; restored with "before the restore" kept
 * first; a file the tool made goes only when a snapshot holds it; old ones trimmed; a repository with no commit, a
 * detached head, a merge in progress, names with spaces and unicode, a nested repository and a submodule, and a very
 * large untracked file left out and said so.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createGit } = require('../src/main/git');
const { createCheckpoints, seriesName, wordsOf, factsOf, REFS, MAX_FILE, MAX_IN_SERIES } = require('../src/main/checkpoints');

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const AS = ['-c', 'user.name=Me', '-c', 'user.email=me@example.test'];
const write = (dir, name, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
};
const read = (dir, name) => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8') : null);

/** A repository with one commit, and the checkpoints of it. */
function repo(t, { commit = true } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-checkpoints-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'site');
  fs.mkdirSync(root);
  sh(root, 'init', '-q', '-b', 'main');
  write(root, '.gitignore', '*.log\n');
  write(root, 'README.md', '# Site\n');
  if (commit) {
    sh(root, 'add', '-A');
    sh(root, ...AS, 'commit', '-q', '-m', 'first');
  }
  const git = createGit({ env: async () => process.env });
  return { dir, root, git, points: createCheckpoints({ git }) };
}
const refsIn = (root) => sh(root, 'for-each-ref', '--format=%(refname)', `${REFS}/`).split('\n').filter(Boolean);

test('a series name is ref-safe, the words of a message are one short line, a body is read as facts', () => {
  assert.equal(seriesName('t-1234'), 't-1234');
  assert.equal(seriesName('a b/c..d@{e}.lock'), 'a-b-c.d-e--lock');
  assert.equal(seriesName('.hidden.'), 'hidden');
  assert.throws(() => seriesName(''), { code: 'NO_SERIES' });
  assert.throws(() => seriesName('...'), { code: 'NO_SERIES' });
  assert.equal(wordsOf('  Add the\n\nopening   hours '), 'Add the opening hours');
  assert.equal(wordsOf('x'.repeat(200)).length, 120);
  assert.equal(wordsOf('x'.repeat(200)).endsWith('…'), true);
  assert.deepEqual(factsOf('Kind: message\nWords: a: b\nAt: 2026-01-01T00:00:00.000Z'), {
    Kind: 'message',
    Words: 'a: b',
    At: '2026-01-01T00:00:00.000Z',
  });
});

test('a snapshot keeps tracked and untracked files and touches nothing of the person’s own', async (t) => {
  const { root, points } = repo(t);
  write(root, 'README.md', '# Site\n\nMore.\n');
  write(root, 'new.md', 'new\n');
  write(root, 'debug.log', 'ignored\n');
  const before = sh(root, 'status', '--porcelain');
  const made = await points.capture(root, { series: 't-1', message: 'Add the opening hours' });
  assert.equal(made.ref, `${REFS}/t-1/0001`);
  assert.deepEqual(made.skipped, []);
  assert.equal(sh(root, 'status', '--porcelain'), before, 'the index and the working tree are as they were');
  assert.equal(sh(root, 'branch', '--show-current'), 'main');
  assert.equal(sh(root, 'log', '--format=%s', '-n', '5'), 'first', 'no commit of the branch');
  const held = sh(root, 'ls-tree', '-r', '--name-only', made.commit).split('\n');
  assert.deepEqual(held, ['.gitignore', 'README.md', 'new.md'], 'the ignored file is not in it');
  assert.equal(sh(root, 'show', `${made.commit}:README.md`), '# Site\n\nMore.');
  assert.equal(sh(root, 'log', '-1', '--format=%an <%ae>', made.commit), 'Orkosi <checkpoints@orkosi.com>');
  const { snapshots, base } = await points.list(root, 't-1');
  assert.equal(base, sh(root, 'rev-parse', 'HEAD'));
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].words, 'Add the opening hours');
  assert.equal(snapshots[0].kind, 'message');
  assert.equal(snapshots[0].changed, 0);
  assert.ok(Date.now() - Date.parse(snapshots[0].at) < 60000);

  // a second one, after the tool wrote: what changed since each is counted
  write(root, 'hours.md', 'Mon-Fri\n');
  write(root, 'README.md', '# Site\n\nEven more.\n');
  await points.capture(root, { series: 't-1', message: 'Now the footer' });
  const two = (await points.list(root, 't-1')).snapshots;
  assert.deepEqual(
    two.map((s) => [s.ref.split('/').pop(), s.words, s.changed]),
    [
      ['0002', 'Now the footer', 0],
      ['0001', 'Add the opening hours', 2],
    ],
    'newest first',
  );
  const d = await points.diff(root, two[1].commit);
  assert.deepEqual(
    d.files.map((f) => [f.path, f.status, f.before, f.after]),
    [
      ['README.md', 'M', '# Site\n\nMore.\n', '# Site\n\nEven more.\n'],
      ['hours.md', 'A', null, 'Mon-Fri\n'],
    ],
  );
  assert.equal(d.more, 0);
});

test('a restore puts the files back, keeps the present first, removes only what a snapshot holds, and is undone', async (t) => {
  const { root, points } = repo(t);
  write(root, 'about.md', 'about\n');
  sh(root, 'add', '-A');
  sh(root, ...AS, 'commit', '-q', '-m', 'about');
  write(root, 'README.md', '# Site v1\n');
  const first = await points.capture(root, { series: 't-2', message: 'one' });
  // the tool worked: changed, added, deleted a tracked file, and made one that no snapshot ever sees (too large)
  // and one git ignores
  write(root, 'README.md', '# Site v2\n');
  write(root, 'made/by/tool.md', 'tool\n');
  write(root, 'big.bin', Buffer.alloc(MAX_FILE + 1));
  write(root, 'trace.log', 'ignored\n');
  fs.rmSync(path.join(root, 'about.md'));
  const second = await points.capture(root, { series: 't-2', message: 'two' });
  assert.deepEqual(second.skipped, ['big.bin']);
  write(root, 'after/last.md', 'after the last message\n');

  const done = await points.restore(root, { series: 't-2', commit: first.commit });
  assert.equal(read(root, 'README.md'), '# Site v1\n');
  assert.equal(read(root, 'made/by/tool.md'), null, 'made by the tool after the snapshot: in a later snapshot, so it goes');
  assert.equal(fs.existsSync(path.join(root, 'made')), false, 'its empty folders go too');
  assert.equal(read(root, 'after/last.md'), null, 'made after the last message: in the snapshot kept before the restore, so it goes');
  assert.equal(fs.existsSync(path.join(root, 'big.bin')), true, 'never in a snapshot: never removed');
  assert.equal(read(root, 'trace.log'), 'ignored\n', 'ignored: never removed');
  assert.equal(read(root, 'about.md'), 'about\n', 'a tracked file the tool deleted is back');
  assert.deepEqual(done.removed, ['after/last.md', 'made/by/tool.md']);
  assert.equal(sh(root, 'branch', '--show-current'), 'main');
  const list = (await points.list(root, 't-2')).snapshots;
  assert.deepEqual(
    list.map((s) => [s.kind, s.words]),
    [
      ['before-restore', 'Before the restore'],
      ['message', 'two'],
      ['message', 'one'],
    ],
  );
  assert.equal(list[0].commit, done.before.commit);

  // undo: the restore point brings everything back as it was the moment before
  await points.restore(root, { series: 't-2', commit: done.before.commit });
  assert.equal(read(root, 'README.md'), '# Site v2\n');
  assert.equal(read(root, 'made/by/tool.md'), 'tool\n');
  assert.equal(read(root, 'after/last.md'), 'after the last message\n');
  assert.equal(read(root, 'about.md'), null);
  await assert.rejects(points.restore(root, { series: 't-2', commit: 'f'.repeat(40) }), { code: 'NO_SNAPSHOT' });
  await assert.rejects(points.restore(root, { series: 't-other', commit: first.commit }), { code: 'NO_SNAPSHOT' });
});

test('names with spaces and unicode, a nested repository and a submodule', async (t) => {
  const { dir, root, points } = repo(t);
  write(root, 'pages/opening hours.md', 'spaces\n');
  write(root, 'pages/horário é ünïcödé.md', 'unicode\n');
  // a nested repository the person made inside the folder: its own history, not ours
  const nested = path.join(root, 'vendor', 'lib');
  fs.mkdirSync(nested, { recursive: true });
  sh(nested, 'init', '-q');
  write(nested, 'lib.js', 'nested\n');
  // a submodule: kept as the commit it points at
  const sub = path.join(dir, 'sub');
  fs.mkdirSync(sub);
  sh(sub, 'init', '-q', '-b', 'main');
  write(sub, 's.txt', 's\n');
  sh(sub, 'add', '-A');
  sh(sub, ...AS, 'commit', '-q', '-m', 'sub');
  sh(root, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'deps/sub');
  sh(root, ...AS, 'commit', '-q', '-m', 'with submodule');

  const made = await points.capture(root, { series: 't-3', message: 'names' });
  assert.deepEqual(made.nested, ['vendor/lib']);
  const held = sh(root, '-c', 'core.quotepath=false', 'ls-tree', '-r', '--name-only', made.commit).split('\n');
  assert.ok(held.includes('pages/opening hours.md'));
  assert.ok(held.includes('pages/horário é ünïcödé.md'));
  assert.ok(!held.some((p) => p.startsWith('vendor/')), 'the nested repository is not in it');
  assert.match(sh(root, 'ls-tree', made.commit, 'deps/sub'), /^160000 commit/, 'the submodule is its commit');

  write(root, 'pages/opening hours.md', 'changed\n');
  write(root, 'pages/horário é ünïcödé.md', 'changed\n');
  write(nested, 'lib.js', 'changed\n');
  const d = await points.diff(root, made.commit);
  assert.deepEqual(
    d.files.map((f) => f.path),
    ['pages/horário é ünïcödé.md', 'pages/opening hours.md'],
  );
  await points.restore(root, { series: 't-3', commit: made.commit });
  assert.equal(read(root, 'pages/opening hours.md'), 'spaces\n');
  assert.equal(read(root, 'pages/horário é ünïcödé.md'), 'unicode\n');
  assert.equal(read(nested, 'lib.js'), 'changed\n', 'the nested repository is left alone');
  assert.equal(read(root, 'deps/sub/s.txt'), 's\n', 'the submodule is left alone');
});

test('a repository with no commit yet, a detached head and a merge in progress', async (t) => {
  const empty = repo(t, { commit: false });
  const made = await empty.points.capture(empty.root, { series: 't-4', message: 'first words' });
  assert.deepEqual(sh(empty.root, 'ls-tree', '-r', '--name-only', made.commit).split('\n'), ['.gitignore', 'README.md']);
  assert.equal(sh(empty.root, 'log', '--format=%P', '-1', made.commit), '', 'no parent: there is no commit to hang it on');
  write(empty.root, 'README.md', 'changed\n');
  assert.equal((await empty.points.list(empty.root, 't-4')).base, null);
  await empty.points.restore(empty.root, { series: 't-4', commit: made.commit });
  assert.equal(read(empty.root, 'README.md'), '# Site\n');
  assert.equal(sh(empty.root, 'status', '--porcelain').includes('??'), true, 'still no commit, still untracked');

  const { root, points } = repo(t);
  write(root, 'a.md', 'a\n');
  sh(root, 'add', '-A');
  sh(root, ...AS, 'commit', '-q', '-m', 'second');
  sh(root, 'checkout', '-q', 'HEAD~1');
  const detached = await points.capture(root, { series: 't-5', message: 'detached' });
  assert.equal(sh(root, 'log', '--format=%P', '-1', detached.commit), sh(root, 'rev-parse', 'HEAD'));
  assert.equal(sh(root, 'branch', '--show-current'), '', 'still detached');
  sh(root, 'checkout', '-q', 'main');

  // a merge that stopped on a conflict: the snapshot holds the file with its markers, and restoring it is no change
  sh(root, 'checkout', '-q', '-b', 'other', 'HEAD~1');
  write(root, 'README.md', '# Other\n');
  sh(root, 'add', '-A');
  sh(root, ...AS, 'commit', '-q', '-m', 'other');
  sh(root, 'checkout', '-q', 'main');
  write(root, 'README.md', '# Main\n');
  sh(root, 'add', '-A');
  sh(root, ...AS, 'commit', '-q', '-m', 'main side');
  assert.throws(() => sh(root, ...AS, 'merge', 'other'));
  assert.equal(fs.existsSync(path.join(root, '.git', 'MERGE_HEAD')), true, 'the merge is in progress');
  const merging = await points.capture(root, { series: 't-6', message: 'in a merge' });
  assert.match(sh(root, 'show', `${merging.commit}:README.md`), /<<<<<<< HEAD/);
  assert.equal(fs.existsSync(path.join(root, '.git', 'MERGE_HEAD')), true, 'the merge is still in progress');
  write(root, 'README.md', '# Resolved\n');
  await points.restore(root, { series: 't-6', commit: merging.commit });
  assert.match(read(root, 'README.md'), /<<<<<<< HEAD/);
  assert.equal(fs.existsSync(path.join(root, '.git', 'MERGE_HEAD')), true);
});

test('old snapshots are trimmed, series are forgotten with the folder, and a sibling folder has its own', async (t) => {
  const { dir, root, points } = repo(t);
  for (let i = 0; i < MAX_IN_SERIES + 3; i += 1) await points.capture(root, { series: 't-7', message: `m${i}` });
  const kept = refsIn(root);
  assert.equal(kept.length, MAX_IN_SERIES);
  assert.equal(kept[0], `${REFS}/t-7/0004`, 'the oldest three went');
  assert.equal(kept[kept.length - 1], `${REFS}/t-7/${String(MAX_IN_SERIES + 3).padStart(4, '0')}`);

  // a branch folder beside this one sees none of them and keeps its own, which go with the folder
  const other = path.join(dir, 'feat');
  sh(root, 'worktree', 'add', '-q', '-b', 'feat', other);
  assert.deepEqual(refsIn(other), []);
  await points.capture(other, { series: 't-8', message: 'there' });
  assert.equal(refsIn(other).length, 1);
  assert.equal(refsIn(root).length, MAX_IN_SERIES);
  sh(root, 'worktree', 'remove', '--force', other);
  assert.equal(refsIn(root).length, MAX_IN_SERIES, 'nothing of the sibling was ever here');

  assert.equal(await points.forget(root), MAX_IN_SERIES);
  assert.deepEqual(refsIn(root), []);
  assert.equal(await points.forget(path.join(dir, 'nowhere')), 0);
  await assert.rejects(points.capture(dir, { series: 't-9', message: 'not a repo' }), { code: 'NOT_A_REPO' });
  assert.deepEqual(await points.list(root, 't-7'), { snapshots: [], base: sh(root, 'rev-parse', 'HEAD') });
});

test('restore protects files now ignored, even when a prior checkpoint tracked them', async (t) => {
  const { root, points } = repo(t);
  const series = 'protect';
  const base = await points.capture(root, { series });
  write(root, 'private.txt', 'first');
  const middle = await points.capture(root, { series });
  write(root, '.gitignore', '*.log\nprivate.txt\n');
  write(root, 'private.txt', 'keep this');
  await assert.rejects(points.restore(root, { series, commit: middle.commit }), { code: 'UNSAVED' });
  assert.equal(read(root, 'private.txt'), 'keep this');
  await points.restore(root, { series, commit: base.commit });
  assert.equal(read(root, 'private.txt'), 'keep this');
});
