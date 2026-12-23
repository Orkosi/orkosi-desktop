'use strict';

/**
 * cleanup.test.js — which folders are finished and may go together, with real git and without Electron: a branch
 * whose commits are in the main line, one whose pull request was merged, one nothing was done in, a shipped task;
 * and never one with work in it, a terminal running, or one the person opened themselves.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { createCleanup } = require('../src/main/cleanup');
const { createStore } = require('../src/main/store');
const { createGit } = require('../src/main/git');
const { createWorkspaces } = require('../src/main/workspaces');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-cleanup-')));
const sh = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', ...args], { cwd, encoding: 'utf8' }).trim();

test('finished folders: why each is one, which are never one, and that a folder goes while its branch stays', async () => {
  const dir = tmp();
  // a repository with a remote, as a person's project has
  const origin = path.join(dir, 'origin.git');
  const repo = path.join(dir, 'my-site');
  sh(dir, 'init', '-q', '--bare', '-b', 'main', origin);
  sh(dir, 'clone', '-q', origin, repo);
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  sh(repo, 'add', '-A');
  sh(repo, 'commit', '-q', '-m', 'first');
  sh(repo, 'push', '-q', '-u', 'origin', 'main');
  sh(repo, 'remote', 'set-head', 'origin', 'main');

  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  const git = createGit({ env: async () => process.env });
  const workspaces = createWorkspaces({ api: {}, git, store, envId: () => 'dev' });
  const folder = await workspaces.addFolder(repo);
  const branch = async (name, work) => {
    const ws = await workspaces.addWorktree({ fromId: folder.id, branch: name });
    if (work) {
      fs.writeFileSync(path.join(ws.dir, `${name}.txt`), `${name}\n`);
      sh(ws.dir, 'add', '-A');
      sh(ws.dir, 'commit', '-q', '-m', name);
    }
    return ws;
  };
  const landed = await branch('landed', true); // merged as it is: its commits are in the main line
  sh(repo, 'merge', '-q', '--ff-only', 'landed');
  sh(repo, 'push', '-q', 'origin', 'main');
  const squashed = await branch('squashed', true); // its pull request was merged by squashing: only GitHub knows
  const open = await branch('open', true); // work that is nowhere else yet
  const fresh = await branch('fresh', false); // nothing done in it
  const dirty = await branch('dirty', false);
  fs.writeFileSync(path.join(dirty.dir, 'half.txt'), 'not saved\n');
  const busy = await branch('busy', false);
  const scripted = await branch('scripted', false);
  // files git ignores are in no commit: the folder is still finished, and they are named, since they go with it
  fs.writeFileSync(path.join(repo, '.git', 'info', 'exclude'), '.env.local\nbuild/\n');
  fs.writeFileSync(path.join(landed.dir, '.env.local'), 'KEY=local\n');
  fs.mkdirSync(path.join(landed.dir, 'build'));
  fs.writeFileSync(path.join(landed.dir, 'build', 'out.js'), '1\n');

  const asked = [];
  const forgotten = [];
  const cleanup = createCleanup({
    workspaces,
    git,
    exists: (d) => fs.existsSync(d),
    running: (id) => id === busy.id,
    pullState: async (id) => {
      asked.push(id);
      return id === squashed.id ? 'MERGED' : id === open.id ? 'OPEN' : null;
    },
    hasScript: (id) => id === scripted.id,
    forget: (id) => forgotten.push(id),
  });
  assert.equal(await cleanup.mainLineOf(repo), 'origin/main');

  const found = await cleanup.look();
  assert.equal(found.partial, false);
  assert.deepEqual(
    found.folders.map((f) => [path.basename(f.dir), f.why, f.chosen, f.script]).sort(),
    [
      ['fresh', 'untouched', false, false],
      ['landed', 'in-main', true, false],
      ['scripted', 'untouched', false, true],
      ['squashed', 'merged-pr', true, false],
    ],
    'the folder the person opened, the one with open work, the dirty one and the busy one are never offered',
  );
  assert.equal(found.folders.find((f) => f.id === landed.id).words, 'Every commit of it is in the main line');
  assert.deepEqual(found.folders.find((f) => f.id === landed.id).ignored, ['.env.local', 'build/']);
  assert.deepEqual(found.folders.find((f) => f.id === fresh.id).ignored, []);
  // GitHub is asked only about a branch whose commits are not in the main line
  assert.deepEqual(asked.sort(), [open.id, squashed.id].sort());

  // removing: the chosen that are still finished go; the rest stay, each with its reason
  fs.writeFileSync(path.join(fresh.dir, 'started.txt'), 'the person began meanwhile\n');
  const done = await cleanup.remove([landed.id, squashed.id, fresh.id, scripted.id, open.id, folder.id, 'no-such-folder']);
  assert.deepEqual(done.removed.sort(), [landed.id, squashed.id].sort());
  assert.deepEqual(
    done.kept.map((k) => [k.id, k.why.split(':')[0]]).sort(),
    [
      [fresh.id, 'It is no longer finished'],
      [scripted.id, 'Its project has a clean-up script'],
      [open.id, 'It is no longer finished'],
      [folder.id, 'It is no longer finished'],
    ].sort(),
  );
  assert.deepEqual(forgotten.sort(), [landed.id, squashed.id].sort());
  assert.deepEqual(
    [fs.existsSync(landed.dir), fs.existsSync(squashed.dir), fs.existsSync(fresh.dir), fs.existsSync(open.dir)],
    [false, false, true, true],
  );
  assert.equal(fs.existsSync(repo), true);
  // the branches are still in the repository, with their commits
  assert.deepEqual(sh(repo, 'branch', '--list', 'landed', 'squashed', '--format=%(refname:short)').split('\n').sort(), [
    'landed',
    'squashed',
  ]);
  assert.equal(sh(repo, 'log', '--format=%s', '-1', 'squashed'), 'squashed');
  assert.deepEqual(
    workspaces
      .list()
      .map((w) => path.basename(w.dir))
      .sort(),
    ['busy', 'dirty', 'fresh', 'my-site', 'open', 'scripted'],
  );

  // a task's folder: finished once Orkosi shipped the task, never while it is being built or reviewed
  const task = { ...fresh, id: 'task-1', kind: 'task', worktree: undefined, state: 'handed_back' };
  const stand = { list: () => [task], status: async () => ({ uncommitted: 0, ahead: 2 }), remove: async () => {} };
  const tasks = (orkosiStatus) =>
    createCleanup({
      workspaces: stand,
      git,
      exists: () => true,
      running: () => false,
      pullState: async () => null,
      hasScript: () => false,
    }).whyOf({
      ...task,
      orkosiStatus,
    });
  assert.deepEqual(
    [await tasks('merged'), await tasks('done'), await tasks('cancelled'), await tasks('review'), await tasks(undefined)],
    ['shipped', 'shipped', 'cancelled', null, null],
  );
});
