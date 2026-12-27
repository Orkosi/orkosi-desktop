'use strict';

/**
 * brief-git.test.js — the files the app writes for the coding tool, in a real git repository: kept out of git through
 * the repository's exclude file, never committed by the hand-back, never pushed; a file the repository itself tracks
 * is left alone; a take after a send-back rewrites the set and removes what is no longer sent.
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

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-brief-')));
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const AS = ['-c', 'user.name=Seed', '-c', 'user.email=seed@example.test'];
const long = (n) => Array.from({ length: n }, (_, i) => `Line ${i + 1}.`).join('\n');

/** A product repository that tracks a skill of its own, and the app's workspaces on it. */
function product(by) {
  const dir = tmp();
  const seed = path.join(dir, 'seed');
  fs.mkdirSync(path.join(seed, '.claude', 'skills', 'orkosi-launch-checklist'), { recursive: true });
  sh(seed, 'init', '-q', '-b', 'dev');
  fs.writeFileSync(path.join(seed, 'app.js'), 'export const name = "Harbor Cafe";\n');
  fs.writeFileSync(
    path.join(seed, '.claude', 'skills', 'orkosi-launch-checklist', 'SKILL.md'),
    '# The product\u2019s own launch checklist\n',
  );
  sh(seed, 'add', '-A');
  sh(seed, ...AS, 'commit', '-q', '-m', 'first version');
  const bare = path.join(dir, 'product.git');
  sh(dir, 'clone', '-q', '--bare', seed, bare);
  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  let brief = null;
  let again = false;
  const api = {
    take: async () => ({
      task_id: 7,
      built_by: by,
      again,
      task: { id: 7, title: 'Opening hours' },
      repository: { full_name: 'Orkosi/product', clone_url: bare },
      branches: { start_from: 'dev', push_to: 'own/task-7', never_push_to: ['dev', 'main'] },
      ...(brief ? { brief } : {}),
    }),
    handBack: async () => ({ commit: sh(bare, 'rev-parse', 'refs/heads/own/task-7') }),
  };
  const workspaces = createWorkspaces({ api, git: createGit({ env: async () => process.env }), store, envId: () => 'dev' });
  return {
    bare,
    api,
    workspaces,
    tell: (next) => {
      brief = next;
    },
    takenAgain: () => (again = true),
  };
}

const OURS = /(^|\/)\.orkosi\/|\.claude\/skills\/orkosi-/;

test('the files for the tool are never committed, never pushed, and the repository’s own skill is left alone', async () => {
  const { bare, workspaces, tell, takenAgain } = product();
  tell({
    sections: [
      { id: 'product_facts', title: 'Facts', body: '- Quay 12.' },
      { id: 'design_procedure', title: 'The design procedure', body: long(50) },
    ],
    skills: [
      { name: 'finish-in-one-run', description: 'One run', body: '# One run' },
      { name: 'launch-checklist', description: 'Launch', body: '# Orkosi\u2019s launch checklist' },
    ],
  });
  const { workspace } = await workspaces.open({ taskId: 7, agent: 'claude', productSlug: 'product' });
  const folder = workspace.dir;
  const read = (file) => fs.readFileSync(path.join(folder, file), 'utf8');
  // the set is in the folder
  assert.match(read('.orkosi/TASK.md'), /# Task 7: Opening hours/);
  assert.match(read('.orkosi/TASK.md'), /## Facts\n\n- Quay 12\./);
  assert.match(read('.orkosi/design-procedure.md'), /^# The design procedure\n/);
  assert.match(read('.claude/skills/orkosi-finish-in-one-run/SKILL.md'), /^---\nname: orkosi-finish-in-one-run\n/);
  assert.deepEqual(JSON.parse(read('.orkosi/brief.json')).files, [
    '.orkosi/TASK.md',
    '.orkosi/design-procedure.md',
    '.claude/skills/orkosi-finish-in-one-run/SKILL.md',
  ]);
  // the skill the repository tracks is the product's own: untouched, and TASK.md says so
  assert.equal(read('.claude/skills/orkosi-launch-checklist/SKILL.md'), '# The product\u2019s own launch checklist\n');
  assert.match(read('.orkosi/TASK.md'), /orkosi-launch-checklist\/SKILL\.md`: Launch\. \(a skill:[^\n]*Already in this repository/);
  assert.deepEqual(
    workspace.told.map((t) => [t.words, t.path]),
    [
      ['the task', '.orkosi/TASK.md'],
      ["the product's facts", '.orkosi/TASK.md'],
      ['the design procedure', '.orkosi/design-procedure.md'],
      ['2 skills', '.claude/skills/orkosi-finish-in-one-run/SKILL.md'],
    ],
  );
  // out of git: the status shows none of them, and the exclude file (the repository's, shared by the worktree) has both lines
  assert.equal(sh(folder, 'status', '--porcelain', '--untracked-files=all'), '');
  const exclude = fs.readFileSync(path.join(workspace.repoDir, '.git', 'info', 'exclude'), 'utf8').split('\n');
  assert.ok(exclude.includes('.orkosi/') && exclude.includes('.claude/skills/orkosi-*/'));
  assert.equal(exclude.filter((line) => line === '.orkosi/').length, 1, 'written once, however many files');

  // the tool works and leaves a change uncommitted; the hand-back commits what is left: none of ours is in it
  fs.writeFileSync(path.join(folder, 'hours.md'), 'Monday to Friday 8:00 to 18:00\n');
  await workspaces.handBack({ id: workspace.id, message: 'Add the opening hours' });
  const committed = sh(folder, 'show', '--name-only', '--format=', 'HEAD').split('\n');
  assert.deepEqual(committed, ['hours.md']);
  const pushed = sh(bare, 'ls-tree', '-r', '--name-only', 'refs/heads/own/task-7').split('\n');
  assert.ok(pushed.includes('hours.md'));
  assert.deepEqual(
    pushed.filter((file) => OURS.test(file)),
    ['.claude/skills/orkosi-launch-checklist/SKILL.md'],
    'only the repository’s own skill is on the branch, as it was before',
  );
  assert.ok(fs.existsSync(path.join(folder, '.orkosi', 'design-procedure.md')), 'still in the folder for the next round');

  // sent back and taken again with another set: the design procedure and one skill are gone from the answer
  takenAgain();
  tell({
    sections: [{ id: 'product_facts', title: 'Facts', body: '- Quay 12, by the harbor.' }],
    skills: [{ name: 'finish-in-one-run', description: 'One run', body: '# One run, again' }],
  });
  const { workspace: retaken } = await workspaces.open({ taskId: 7, agent: 'claude', productSlug: 'product' });
  assert.match(read('.orkosi/TASK.md'), /Quay 12, by the harbor/);
  assert.equal(read('.claude/skills/orkosi-finish-in-one-run/SKILL.md').includes('again'), true);
  assert.equal(fs.existsSync(path.join(folder, '.orkosi', 'design-procedure.md')), false, 'no longer sent: removed');
  assert.equal(
    fs.existsSync(path.join(folder, '.claude', 'skills', 'orkosi-launch-checklist', 'SKILL.md')),
    true,
    'the repository’s own stays',
  );
  assert.deepEqual(JSON.parse(read('.orkosi/brief.json')).files, ['.orkosi/TASK.md', '.claude/skills/orkosi-finish-in-one-run/SKILL.md']);
  assert.deepEqual(
    retaken.told.map((t) => t.words),
    ['the task', "the product's facts", '1 skill'],
  );
  assert.equal(sh(folder, 'status', '--porcelain', '--untracked-files=all'), '');

  // a server without the brief yet: the one file of before, the others of the earlier set removed
  tell(null);
  const { workspace: plain } = await workspaces.open({ taskId: 7, agent: 'claude', productSlug: 'product' });
  assert.deepEqual(plain.told, [{ words: 'the task', path: '.orkosi/TASK.md' }]);
  assert.equal(
    fs.existsSync(path.join(folder, '.claude', 'skills', 'orkosi-finish-in-one-run')),
    false,
    'the skill and its folder are gone',
  );
  assert.ok(!read('.orkosi/TASK.md').includes('Read these before you start'));
});

test('two products with the same repository name use independent checkouts, including on retake', async (t) => {
  const dir = tmp();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'tasks') });
  const urls = {};
  for (const name of ['north', 'south']) {
    const seed = path.join(dir, name);
    fs.mkdirSync(seed);
    sh(seed, 'init', '-q', '-b', 'dev');
    fs.writeFileSync(path.join(seed, 'owner'), name);
    sh(seed, 'add', 'owner');
    sh(seed, ...AS, 'commit', '-q', '-m', 'seed');
    urls[name] = path.join(seed, 'Shop.git');
    sh(seed, 'clone', '-q', '--bare', seed, urls[name]);
  }
  let replaced = false;
  const api = {
    take: async (id) => {
      const owner = id === 1 && !replaced ? 'north' : 'south';
      return {
        task_id: id,
        task: { title: owner },
        repository: { full_name: owner + '/Shop', clone_url: urls[owner] },
        branches: { start_from: 'dev', push_to: 'own/task-' + id },
      };
    },
  };
  let scope = 'first';
  const workspaces = createWorkspaces({
    api,
    git: createGit({ env: async () => process.env }),
    store,
    envId: () => 'dev',
    scope: () => scope,
  });
  const open = async (taskId) => (await workspaces.open({ taskId, agent: 'stand-in' })).workspace;
  const north = await open(1),
    south = await open(2);
  assert.notEqual(north.repoDir, south.repoDir);
  for (const [ws, owner] of [
    [north, 'north'],
    [south, 'south'],
  ]) {
    assert.equal(fs.readFileSync(path.join(ws.dir, 'owner'), 'utf8'), owner);
    assert.equal(sh(ws.dir, 'remote', 'get-url', 'origin'), urls[owner]);
    assert.equal((await open(ws.taskId)).dir, ws.dir);
  }
  scope = 'another';
  assert.deepEqual(workspaces.list(), []);
  await assert.rejects(workspaces.handBack({ id: north.id }), /workspace that owns/);
  await assert.rejects(workspaces.giveBack(north.id), /workspace that owns/);
  scope = 'first';
  assert.equal(workspaces.list().length, 2);
  replaced = true;
  await assert.rejects(open(1), /different repository/);
  sh(south.repoDir, 'remote', 'set-url', 'origin', urls.north);
  await assert.rejects(open(2), /does not match/);
  sh(north.repoDir, 'remote', 'set-url', '--add', '--push', 'origin', urls.north);
  sh(north.repoDir, 'remote', 'set-url', '--add', '--push', 'origin', urls.south);
  fs.writeFileSync(path.join(north.dir, 'owner'), 'my edits');
  await assert.rejects(workspaces.handBack({ id: north.id }), /does not match/);
  assert.equal(sh(north.dir, 'status', '--porcelain'), 'M owner');
  for (const bare of Object.values(urls)) assert.equal(sh(bare, 'branch', '--list', 'own/*'), '');
});

test('one hand-back binds the local answer to the actual push and never carries the conversation', async () => {
  const taken_at = '2026-12-26T14:00:00Z';
  const { bare, workspaces, api } = product({ builder: 'own_tool', state: 'with_you', tool: 'Claude Code', rounds: 0, taken_at });
  const { workspace: ws } = await workspaces.open({ taskId: 7, agent: 'claude' });
  const observe = workspaces.answers.attach({ workspaceId: ws.id, cwd: ws.dir, agent: 'claude', sessionId: 'current' });
  observe('sent');
  fs.writeFileSync(path.join(ws.dir, 'hours.txt'), 'Nine to five');
  sh(ws.dir, 'add', 'hours.txt');
  sh(ws.dir, ...AS, 'commit', '-qm', 'Hours');
  observe({
    type: 'assistant',
    session_id: 'current',
    message: { model: 'claude-opus-4-6', content: [{ type: 'text', text: 'private' }] },
  });
  observe({
    type: 'result',
    session_id: 'current',
    subtype: 'success',
    is_error: false,
    modelUsage: { 'claude-opus-4-6': { outputTokens: 20 } },
  });
  const calls = [];
  api.handBack = async (...args) => {
    calls.push(args);
    return {};
  };
  await workspaces.handBack({ id: ws.id });
  const head = sh(bare, 'rev-parse', 'refs/heads/own/task-7');
  assert.deepEqual(calls, [[7, undefined, { task_id: 7, round: 1, taken_at, head, tool: 'Claude Code', label: 'Claude Opus 4.6' }]]);
  assert.equal(await workspaces.answers.report(ws), undefined);
});
