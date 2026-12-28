'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { GIT_ISOLATION } = require('./git-isolation.cjs');
const { createGit } = require('../src/main/git');
const { checkedCommit, checkTree } = require('../src/main/check-tree');

async function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-required-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = createGit({ env: async () => ({ ...process.env, ...GIT_ISOLATION }) });
  const run = async (...args) => (await git.run(args, { cwd: dir })).trim();
  const write = (file, body) => fs.writeFileSync(path.join(dir, file), body);
  const commit = async () => {
    await run('add', '-A');
    await run('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-m', 'test');
    return run('rev-parse', 'HEAD');
  };
  await run('init', '-b', 'dev');
  write('package.json', JSON.stringify({ scripts: { typecheck: 'exit 1' }, orkosi: { ciMirror: ['.:typecheck'] } }));
  await run('update-ref', 'refs/remotes/origin/dev', await commit());
  const ws = { id: 'one', startFrom: 'dev', dir };
  const green = {
    workspaceId: ws.id,
    tree: await checkTree(git, dir),
    items: [{ kind: 'check', dir: '.', script: 'typecheck', state: 'passed' }],
  };
  const check = (record) => checkedCommit(git, ws, record);
  return { run, write, commit, green, check, tree: () => checkTree(git, dir) };
}

test('only a complete passing run from this task can authorize its commit', async (t) => {
  const { check, green, run } = await fixture(t);
  for (const record of [
    null,
    { ...green, running: true },
    { ...green, stopped: true },
    { ...green, workspaceId: 'other' },
    { ...green, items: [] },
    ...['failed', 'could_not_run', 'waiting', 'running'].map((state) => ({ ...green, items: [{ ...green.items[0], state }] })),
    { ...green, items: [{ ...green.items[0], script: 'lint' }] },
  ]) {
    await assert.rejects(check(record), /required checks/);
  }
  assert.equal(await check(green), await run('rev-parse', 'HEAD'));
});

test('the snapshot includes untracked and unstaged work without modifying the index or leaving objects', async (t) => {
  const { check, green, run, write, commit, tree } = await fixture(t);
  write('added', 'first');
  await run('add', 'added');
  write('added', 'second');
  write('untracked', 'third');
  const index = await run('write-tree');
  const before = await run('count-objects');
  const snapshot = await tree();
  assert.equal(await run('write-tree'), index);
  assert.equal(await run('count-objects'), before);
  const id = await commit();
  await assert.rejects(check(green), /files changed/);
  assert.equal(await check({ ...green, tree: snapshot }), id);
  write('package.json', '{}');
  await commit();
  await assert.rejects(check(null), /Restore/);
});
