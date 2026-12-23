'use strict';

/**
 * own-build-rounds.test.js — a task its owner builds, sent back by Orkosi and handed back again: the branch the app
 * sends must LAND. Orkosi's landing replays the commits of the branch onto the product's dev one at a time (a plain
 * rebase) and keeps the result as its own copy of the task; a later hand-back must hold that copy, and a branch that
 * merged it the usual way has it replayed last, over the fix, where it conflicts (met on 23 December 2026). Here the landing is done with Orkosi's own command on a real repository, round after round.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { createStore } = require('../src/main/store');
const { createGit } = require('../src/main/git');
const { createWorkspaces } = require('../src/main/workspaces');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-rounds-')));
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const AS = (name) => ['-c', `user.name=${name}`, '-c', `user.email=${name.toLowerCase()}@example.test`];

/** A product repository, the app's workspaces on it, and Orkosi's side of a task its owner builds. */
function product() {
  const dir = tmp();
  const seed = path.join(dir, 'seed');
  fs.mkdirSync(seed);
  sh(seed, 'init', '-q', '-b', 'dev');
  fs.writeFileSync(path.join(seed, 'app.js'), 'export const name = "Harbor Cafe";\n');
  sh(seed, 'add', '-A');
  sh(seed, ...AS('Seed'), 'commit', '-q', '-m', 'first version');
  const bare = path.join(dir, 'product.git');
  sh(dir, 'clone', '-q', '--bare', seed, bare);

  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  let again = false;
  const api = {
    take: async () => ({
      task_id: 7,
      again,
      task: { id: 7, title: 'Opening hours' },
      repository: { full_name: 'Orkosi/product', clone_url: bare },
      branches: { start_from: 'dev', push_to: 'own/task-7', never_push_to: ['dev', 'main'] },
    }),
    // Orkosi reads the pushed branch and refuses one that does not hold its own copy
    handBack: async () => {
      const commit = sh(bare, 'rev-parse', 'refs/heads/own/task-7');
      const kept = (() => {
        try {
          return sh(bare, 'rev-parse', '--verify', '--quiet', 'refs/heads/task/7');
        } catch {
          return '';
        }
      })();
      if (kept && sh(bare, 'rev-list', '--count', `own/task-7..${kept}`) !== '0')
        throw new Error('Your branch own/task-7 does not hold the work already on task/7.');
      return { commit };
    },
  };
  const workspaces = createWorkspaces({ api, git: createGit({ env: async () => process.env }), store, envId: () => 'dev' });

  /**
   * Orkosi's landing, as its dispatcher runs it: the branch that was handed back is replayed onto the product's dev
   * and the result is kept as task/7. `moved`: another task landed on dev first. Throws when the replay conflicts.
   */
  let landings = 0;
  const land = ({ moved = false } = {}) => {
    const at = path.join(dir, `landing-${(landings += 1)}`);
    sh(dir, 'clone', '-q', bare, at);
    if (moved) {
      fs.writeFileSync(path.join(at, `other-${landings}.js`), 'export const other = true;\n');
      sh(at, 'add', '-A');
      sh(at, ...AS('Other'), 'commit', '-q', '-m', 'another task landed');
      sh(at, 'push', '-q', 'origin', 'dev');
    }
    sh(at, 'checkout', '-q', '-B', 'task/7', 'origin/own/task-7');
    sh(at, ...AS('Landing'), 'rebase', '--committer-date-is-author-date', 'dev');
    sh(at, 'push', '-q', '--force', 'origin', 'task/7');
    return {
      files: (name) => fs.readFileSync(path.join(at, name), 'utf8'),
      commits: sh(at, 'log', '--format=%s', 'dev..task/7').split('\n'),
    };
  };
  const commit = (folder, file, text, subject) => {
    fs.writeFileSync(path.join(folder, file), text);
    sh(folder, 'add', '-A');
    sh(folder, ...AS('Owner'), 'commit', '-q', '-m', subject);
  };

  return { dir, bare, workspaces, land, commit, takenAgain: () => (again = true) };
}

test('sent back and handed back again, twice: every branch the app sends is replayed cleanly by Orkosi’s landing', async () => {
  const { dir, bare, workspaces, land, commit, takenAgain } = product();

  // round 1: built, handed back, replayed by the landing under a name of its own, then sent back
  const { workspace } = await workspaces.open({ taskId: 7, agent: 'claude', productSlug: 'product' });
  const folder = workspace.dir;
  commit(folder, 'hours.js', 'export const hours = (day) => day.open;\n', 'the opening hours');
  await workspaces.handBack({ id: workspace.id });
  land();
  assert.notEqual(sh(bare, 'rev-parse', 'task/7'), sh(bare, 'rev-parse', 'own/task-7'), 'Orkosi’s copy is a commit of its own');

  // round 2: taken again (the app joins Orkosi's copy in), the fix changes the very line of round 1, handed back
  takenAgain();
  await workspaces.open({ taskId: 7, agent: 'claude', productSlug: 'product' });
  assert.equal(sh(folder, 'rev-list', '--count', 'HEAD..origin/task/7'), '0', 'taken again: the folder holds what Orkosi kept');
  assert.equal(
    sh(folder, 'rev-parse', 'HEAD^1'),
    sh(bare, 'rev-parse', 'task/7'),
    'Orkosi’s copy is the first parent: it is replayed first',
  );
  commit(folder, 'hours.js', 'export const hours = (day) => day.open ?? "closed";\n', 'closed days say so');
  await workspaces.handBack({ id: workspace.id });
  const second = land();
  assert.match(second.files('hours.js'), /\?\? "closed"/, 'the landing replayed the branch and holds the fix');
  assert.deepEqual(second.commits, ['closed days say so', 'the opening hours']);

  // round 3: the person's tool fixed first and the join is made at the hand-back, after another task moved dev
  commit(folder, 'hours.js', 'export const hours = (day) => day.open ?? "closed today";\n', 'say closed today');
  land({ moved: true }); // (Orkosi lands the second hand-back on the moved dev and sends the task back once more)
  const pushedBefore = sh(bare, 'rev-parse', 'own/task-7');
  await workspaces.handBack({ id: workspace.id });
  // the branch carries two earlier rounds, which no join replays cleanly: the new work goes as one commit on
  // Orkosi's copy, and that line stands in for the one that was pushed
  assert.equal(sh(bare, 'rev-parse', 'own/task-7^'), sh(bare, 'rev-parse', 'task/7'), 'the new work sits on Orkosi’s copy');
  assert.equal(sh(bare, 'rev-list', '--count', '--merges', 'task/7..own/task-7'), '0');
  assert.notEqual(sh(bare, 'merge-base', pushedBefore, 'own/task-7'), pushedBefore, 'the pushed branch was replaced, with a lease');
  const third = land();
  assert.match(third.files('hours.js'), /closed today/);
  assert.equal(third.files('other-3.js'), 'export const other = true;\n', 'what landed on dev meanwhile is there');
  assert.equal(third.commits[0], 'say closed today');

  // lines changed on both sides are the person's to settle: refused in words, the folder left as it was
  fs.writeFileSync(path.join(folder, 'hours.js'), 'export const hours = () => "always";\n');
  sh(folder, 'add', '-A');
  sh(folder, ...AS('Owner'), 'commit', '-q', '-m', 'always open');
  const scratch = path.join(dir, 'reviewer');
  sh(dir, 'clone', '-q', bare, scratch);
  sh(scratch, 'checkout', '-q', '-B', 'task/7', 'origin/task/7');
  fs.writeFileSync(path.join(scratch, 'hours.js'), 'export const hours = () => "never";\n');
  sh(scratch, 'add', '-A');
  sh(scratch, ...AS('Reviewer'), 'commit', '-q', '-m', 'a change of Orkosi’s own');
  sh(scratch, 'push', '-q', 'origin', 'task/7');
  const before = sh(folder, 'rev-parse', 'HEAD');
  await assert.rejects(
    workspaces.handBack({ id: workspace.id }),
    (err) => err.code === 'TASK_BRANCH_CONFLICT' && /changed the same lines/.test(err.message),
  );
  assert.equal(sh(folder, 'rev-parse', 'HEAD'), before, 'nothing was moved');
  assert.equal(sh(folder, 'status', '--porcelain'), '', 'and nothing is left half done');
});

test('a branch that merged Orkosi’s copy the way the refusal asks for is put in an order the landing replays', async () => {
  const { bare, workspaces, land, commit } = product();
  const { workspace } = await workspaces.open({ taskId: 7, agent: 'claude', productSlug: 'product' });
  const folder = workspace.dir;
  commit(folder, 'hours.js', 'export const hours = (day) => day.open;\n', 'the opening hours');
  await workspaces.handBack({ id: workspace.id });
  land();

  // the fix, then "Merge task/7 into it" done by hand, pushed, and kept by Orkosi as it stands
  commit(folder, 'hours.js', 'export const hours = (day) => day.open ?? "closed";\n', 'closed days say so');
  sh(folder, 'fetch', '-q', 'origin', '+refs/heads/task/7:refs/remotes/origin/task/7');
  sh(folder, ...AS('Owner'), 'merge', '-q', '-s', 'ours', '-m', 'merge task/7', 'origin/task/7');
  sh(folder, 'push', '-q', 'origin', 'HEAD:refs/heads/own/task-7', '+HEAD:refs/heads/task/7');
  assert.throws(() => land(), /could not apply|CONFLICT/, 'as it stands the landing replays the copy over the fix');
  const stuck = sh(folder, 'rev-parse', 'HEAD');

  await workspaces.handBack({ id: workspace.id });
  assert.equal(sh(bare, 'merge-base', stuck, 'own/task-7'), stuck, 'the branch only moved forward: nothing was replaced');
  const landed = land();
  assert.match(landed.files('hours.js'), /\?\? "closed"/, 'the landing holds the fix');
});
