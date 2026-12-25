'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPairHost, excerpt } = require('../src/main/paired-computer');

async function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pair-'));
  fs.mkdirSync(path.join(dir, '.git'));
  const ws = { kind: 'folder', dir, repoDir: dir, id: 'local' };
  const user = { id: 'tester', tenant_id: 1 };
  let clock = 100;
  const snapshot = { state: 'pending', device: 'Mobile', expiresAt: new Date(clock + 120000).toISOString() };
  const calls = [],
    commands = [],
    runs = [];
  const host = createPairHost({
    workspaces: { list: () => [ws, { ...ws, id: 'remote', remote: true }, { ...ws, id: 'task', kind: 'task' }] },
    now: () => clock,
    session: {
      signedIn: () => true,
      user: () => user,
      request: async ({ body }) => {
        calls.push(body);
        if (body.op === 'start') return { data: { token: 'host secret', code: 'invite', expiresAt: snapshot.expiresAt } };
        assert.equal(body.token, 'host secret');
        if (body.op === 'approve') snapshot.state = 'connected';
        if (body.op === 'poll') return { data: snapshot };
        if (body.op === 'claim') return { data: { action: snapshot.request.action } };
        if (body.op === 'finish') snapshot.request = null;
        return { data: { ok: true } };
      },
    },
    git: {
      run: async (args, opts) => {
        assert.equal(opts.cwd, dir);
        if (args[0] === 'rev-parse') return dir;
        commands.push(args);
        return 'one change';
      },
    },
    launch: async (pair, valid) => {
      assert(valid());
      runs.push(pair.id);
      return 'started';
    },
  });
  t.after(() => {
    host.close();
    fs.rmSync(dir, { force: true, recursive: true });
  });
  const go = (op, id, owner = 'page') => host.control({ op, id, owner });
  const start = await go('start', 'local');
  assert.equal(start.code, 'invite');
  assert(!JSON.stringify(start).includes('host secret'));
  assert.equal((await go('poll')).code, undefined);
  return {
    dir,
    ws,
    user,
    calls,
    commands,
    runs,
    go,
    snapshot,
    advance: (n) => {
      clock += n;
    },
  };
}

test('sharing is limited to the local repository and approver', async (t) => {
  const { dir, go, calls, snapshot, commands } = await fixture(t);
  assert.deepEqual(await go('folders'), [{ dir, id: 'local' }]);
  await assert.rejects(go('approve', undefined, 'other page'));
  snapshot.state = 'connected';
  snapshot.request = { action: 'status', id: 'r' };
  await assert.rejects(go('poll'), /approved/);
  assert.equal(commands.length, 0);
  assert.equal(calls.at(-1).op, 'disconnect');
});

test('each test run needs a fresh matching local decision', async (t) => {
  const { go, snapshot, calls, runs } = await fixture(t);
  await go('approve');
  snapshot.request = { id: 'a', action: 'test' };
  assert.equal((await go('accept', 'a')).approval, 'a');
  snapshot.request = { id: 'b', action: 'test' };
  assert.equal((await go('accept', 'a')).approval, 'b');
  await go('decline', 'b');
  assert.match(calls.at(-1).text, /declined/);
  assert.deepEqual(runs, []);
  snapshot.request = { id: 'c', action: 'test' };
  await go('poll');
  await Promise.all([go('accept', 'c'), go('accept', 'c')]);
  assert.deepEqual(runs, ['local']);
  assert.equal(calls.filter((c) => c.op === 'claim' && c.id === 'c').length, 1);
});

test('no remote command, folder or argument can override the host policy', async (t) => {
  const { go, snapshot, calls, commands } = await fixture(t);
  await go('approve');
  snapshot.request = { id: 'one', action: 'status', args: ['--other'], cwd: 'elsewhere' };
  await go('poll');
  assert.equal(commands.length, 1);
  assert.equal(commands[0].includes('--other'), false);
  assert.equal(calls.at(-1).text, 'one change');
  snapshot.request = { id: 'two', action: 'unknown' };
  await go('poll');
  assert.match(calls.at(-1).text, /could not/);
  assert.equal(commands.length, 1);
});

for (const [label, invalidate] of [
  ['workspace switch', ({ user }) => user.tenant_id++],
  ['sign-out', ({ user }) => delete user.id],
  ['folder removal', ({ ws }) => (ws.kind = 'task')],
  ['Git metadata removed', ({ dir }) => fs.rmdirSync(path.join(dir, '.git'))],
  ['lost page heartbeat', ({ advance }) => advance(16000)],
])
  test(label + ' invalidates pending test approval', async (t) => {
    const ctx = await fixture(t);
    await ctx.go('approve');
    ctx.snapshot.request = { id: 'a', action: 'test' };
    await ctx.go('poll');
    invalidate(ctx);
    await assert.rejects(ctx.go('accept', 'a'));
    assert.deepEqual(ctx.runs, []);
  });

test('excerpts bound and clean output before transfer', () => {
  const text = excerpt(
    'a'.repeat(10000) + '\n\x1b[31mred\x1b[0m\nBearer hidden-value\nhttps://me:pass@example.org\n-----BEGIN PRIVATE KEY-----\nsensitive',
  );
  assert(text.length <= 7900);
  assert.match(text, /red/);
  assert.doesNotMatch(text, /hidden-value|me:pass|sensitive|31m/);
});
