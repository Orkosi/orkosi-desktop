'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPairHost, excerpt } = require('../src/main/paired-computer');

async function fixture(t, launch, revoke, runGit, chats = null) {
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
        if (body.op === 'disconnect' && revoke) return revoke(body);
        if (body.op === 'approve') snapshot.state = 'connected';
        if (body.op === 'poll') return { data: snapshot };
        if (body.op === 'claim') {
          const { action, chat, text } = snapshot.request;
          return { data: { action, ...(chat ? { chat } : {}), ...(text !== undefined ? { text } : {}) } };
        }
        if (body.op === 'finish') {
          snapshot.finished = body;
          snapshot.request = null;
        }
        return { data: { ok: true } };
      },
    },
    git: {
      run: async (args, opts) => {
        assert.equal(opts.cwd, dir);
        if (args[0] === 'rev-parse') return dir;
        commands.push(args);
        return runGit ? runGit(args, opts) : 'one change';
      },
    },
    launch:
      launch ||
      (async (pair, valid) => {
        assert(valid());
        runs.push(pair.id);
        return 'started';
      }),
    ...(chats ? { chats } : {}),
  });
  t.after(() => {
    host.close();
    fs.rmSync(dir, { force: true, recursive: true, maxRetries: 10, retryDelay: 100 });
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
  assert.match(text, /^\[Earlier output omitted\]\nred/);
  assert.equal(excerpt('x'.repeat(7900)), 'x'.repeat(7900));
  assert.equal(excerpt('x'.repeat(7901)).length, 7900);
  assert.match(text, /red/);
  assert.doesNotMatch(text, /hidden-value|me:pass|sensitive|31m/);
});

const { startTest, stopTest } = require('../src/main/paired-run');
const { execFileSync, spawn } = require('node:child_process');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function makeProject(dir) {
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'paired', scripts: { test: 'node watch.js' } }));
  fs.writeFileSync(
    path.join(dir, 'watch.js'),
    "const fs=require('node:fs');fs.writeFileSync('pending.pid',String(process.pid));fs.renameSync('pending.pid','running');setTimeout(()=>{},25000);",
  );
}
async function runningTest(dir) {
  const pidfile = path.join(dir, 'running');
  for (let n = 0; n < 200 && !fs.existsSync(pidfile); n++) await wait(50);
  const pid = Number(fs.readFileSync(pidfile, 'utf8'));
  assert(pid > 0);
  process.kill(pid, 0);
  return pid;
}

test('stop reports failure when shutdown cannot be confirmed and allows another attempt', async () => {
  const pair = {
    child: {
      worker: {
        connected: true,
        send() {
          pair.child.stopped(false);
        },
      },
    },
  };
  assert.equal(await stopTest(pair), false);
  assert.match(pair.warning, /Could not confirm/);
  assert(pair.child);
  pair.child.worker.send = () => pair.child.stopped(true);
  assert.equal(await stopTest(pair), true);
});

test('a closing desktop IPC pipe ends the whole approved test after the parent dies', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paired-owner-'));
  makeProject(dir);
  const runner = JSON.stringify(require.resolve('../src/main/paired-run'));
  const parent = spawn(process.execPath, ['-e', `require(${runner}).startTest({dir:process.cwd()},()=>true);`], {
    cwd: dir,
    stdio: 'ignore',
    env: { ...process.env, ORKOSI_DESKTOP_TOOL_PATH: process.env.PATH },
  });
  t.after(() => {
    if (!parent.killed) parent.kill();
    // Windows can still hold the project's working directory briefly after the child has exited.
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const pid = await runningTest(dir);
  parent.kill('SIGKILL');
  for (let n = 0; n < 100; n++) {
    try {
      process.kill(pid, 0);
    } catch (error) {
      assert.equal(error.code, 'ESRCH');
      return;
    }
    await wait(50);
  }
  assert.fail('the approved test outlived its parent');
});

for (const why of ['disconnect', 'expiry', 'remote stop'])
  test(why + ' stops the approved project before acknowledging completion', async (t) => {
    const ctx = await fixture(t, startTest);
    const { dir, snapshot, go, calls } = ctx;
    makeProject(dir);
    await go('approve');
    snapshot.request = { action: 'test', id: 'run' };
    await go('poll');
    assert.equal((await go('accept', 'run')).running, true);
    const pid = await runningTest(dir);
    if (why === 'disconnect') {
      assert.equal(await go('close'), null);
      assert.equal(calls.at(-1).op, 'disconnect');
    } else if (why === 'expiry') {
      ctx.advance(130000);
      await assert.rejects(go('poll'), /Connection ended/);
    } else {
      snapshot.request = { action: 'stop', id: 'stop' };
      assert.equal((await go('poll')).running, false);
      assert.equal(calls.at(-1).text, 'Tests stopped.');
    }
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  });

test('group shutdown waits for proof of exit if macOS reports a transient permission error', async () => {
  const { groupExited } = require('../src/daemon/paired-group');
  const gone = (code) => Object.assign(new Error(code), { code });
  const signals = [];
  let waits = 0;
  const wait = async () => {
    waits++;
  };
  const kill = (pid, signal) => {
    assert.equal(pid, -77);
    signals.push(signal);
    if (waits === 0) return true;
    throw gone(waits === 1 ? 'EPERM' : 'ESRCH');
  };
  assert.equal(await groupExited(77, kill, wait), true);
  assert.deepEqual(signals, [0, 'SIGKILL', 0, 0]);
  assert.equal(waits, 2);
  assert.equal(
    await groupExited(
      77,
      () => {
        throw gone('EPERM');
      },
      wait,
    ),
    false,
  );
  assert.equal(await groupExited(77, () => true, wait), false);
});

test('disconnect retries the old token and recognizes a lost acknowledgment', async (t) => {
  let tries = 0;
  const { go, calls } = await fixture(t, null, () => {
    if (++tries === 1) throw new Error('dropped response');
    throw Object.assign(new Error('already disconnected'), { status: 404 });
  });
  assert.equal(await go('close'), null);
  assert.equal(tries, 2);
  assert.deepEqual(calls.at(-1), calls.at(-2));
});

test('a failed disconnect reports the service delay and leaves the local host closed', async (t) => {
  const { go, calls } = await fixture(t, null, () => {
    throw Object.assign(new Error('offline'), { status: 503 });
  });
  assert.match(await go('close'), /Sharing stopped here.*Wait a minute/);
  assert.equal(calls.filter((c) => c.op === 'disconnect').length, 2);
  await assert.rejects(go('poll'), /ended/);
});

test('a hanging disconnect never delays stopping the project or waits forever', async (t) => {
  const ended = Promise.withResolvers();
  const { go, snapshot } = await fixture(
    t,
    async (pair) => {
      pair.child = {
        worker: {
          connected: true,
          send() {
            pair.child.stopped(true);
            ended.resolve();
          },
        },
      };
      return 'started';
    },
    () => new Promise(() => {}),
  );
  await go('approve');
  snapshot.request = { action: 'test', id: 'ok' };
  await go('poll');
  await go('accept', 'ok');
  const closing = go('close');
  assert.equal(await Promise.race([ended.promise.then(() => true), wait(1000).then(() => false)]), true);
  assert.match(await closing, /Could not confirm disconnection/);
});

test('changed files agrees with status before and after the first commit and reveals only paths', async (t) => {
  const { createGit } = require('../src/main/git');
  const { dir, snapshot, go, calls } = await fixture(t, null, null, createGit({ env: async () => process.env }).run);
  const git = (...args) => execFileSync('git', args, { cwd: dir });
  git('init', '-q');
  await go('approve');
  let sequence = 0;
  async function check(expected) {
    for (const action of ['status', 'changes']) {
      snapshot.request = { action, id: String(++sequence) };
      await go('poll');
      const { text } = calls.at(-1);
      const paths = action === 'status' ? text.split('\n').slice(1) : text === 'No changes.' ? [] : text.split('\n');
      assert.deepEqual(paths.sort(), [...expected].sort());
    }
  }
  const write = (file) => fs.writeFileSync(path.join(dir, file), 'sample content');
  write('first.md');
  await check(['?? first.md']);
  git('add', 'first.md');
  await check(['A  first.md']);
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'initial');
  await check([]);
  fs.mkdirSync(path.join(dir, 'docs'));
  write('docs/new.md');
  await check(['?? docs/new.md']);
  fs.appendFileSync(path.join(dir, '.git', 'info', 'exclude'), '\nignored.md\n');
  write('ignored.md');
  fs.appendFileSync(path.join(dir, 'first.md'), ' more');
  write('added.md');
  git('add', 'added.md');
  await check(['A  added.md', ' M first.md', '?? docs/new.md']);
});

test('Stop can overtake a claimed Git read and stale output cannot overwrite it', async (t) => {
  const read = Promise.withResolvers();
  let stopped = 0;
  const { go, snapshot, calls } = await fixture(
    t,
    async (pair) => {
      pair.child = {
        worker: {
          connected: true,
          send() {
            stopped++;
            const child = pair.child;
            pair.child = null;
            child.stopped(true);
          },
        },
      };
      return 'started';
    },
    null,
    () => read.promise,
  );
  await go('approve');
  snapshot.request = { id: 'run', action: 'test' };
  await go('poll');
  await go('accept', 'run');
  snapshot.request = { id: 'second', action: 'test' };
  assert.equal((await go('poll')).approval, null);
  assert.match(calls.at(-1).text, /already running/);
  snapshot.request = { id: 'read', action: 'status' };
  assert.equal((await go('poll')).running, true);
  assert.equal(calls.at(-1).op, 'claim');
  snapshot.request = { id: 'halt', action: 'stop' };
  assert.equal((await go('poll')).running, false);
  assert.equal(stopped, 1);
  read.resolve('stale status');
  await wait(0);
  assert.equal(calls.at(-1).id, 'halt');
  assert.equal(calls.at(-1).text, 'Tests stopped.');
  assert(!calls.some((c) => c.id === 'read' && c.op === 'finish'));
});

test('a paired device sees the waiting conversations of the shared folder and answers one, as the claim named it', async (t) => {
  const says = [];
  let allowed = false;
  const chats = {
    list: (workspaceId) =>
      workspaceId === 'local'
        ? [
            { id: 'chat-1', kind: 'agent', workspaceId, title: 'Claude Code', topic: 'Opening hours', activity: 'waiting', why: 'done' },
            { id: 'chat-2', kind: 'agent', workspaceId, title: 'Claude Code', activity: 'working', why: null },
          ]
        : [],
    open: (id) => ({
      items: id === 'chat-1' ? [{ kind: 'assistant', id: 'a1', at: '2026-12-26T10:00:03.000Z', text: 'Which colour?' }] : [],
    }),
    say: (id, text, note) => {
      says.push({ id, text, note });
      return true;
    },
    allowed: () => allowed,
  };
  const { go, snapshot, calls } = await fixture(t, null, null, null, chats);
  await go('approve');
  snapshot.request = { id: 'list', action: 'chats.list' };
  assert.equal((await go('poll')).last, 'chats.list');
  assert.deepEqual(snapshot.finished, {
    op: 'finish',
    token: 'host secret',
    id: 'list',
    text: '1 conversation waits for you.',
    chats: [{ id: 'chat-1', title: 'Opening hours', question: 'Which colour?', waits: 'answer', since: '2026-12-26T10:00:03.000Z' }],
  });
  snapshot.request = { id: 'read', action: 'chat.read', chat: 'chat-1' };
  await go('poll');
  assert.equal(snapshot.finished.text, 'Tool: Which colour?');
  assert.equal(snapshot.finished.chats, undefined);
  // the switch is off: nothing reaches the tool, the device is told in words
  snapshot.request = { id: 'no', action: 'chat.reply', chat: 'chat-1', text: 'Blue' };
  await go('poll');
  assert.match(snapshot.finished.text, /off on the computer/);
  assert.deepEqual(says, []);
  allowed = true;
  snapshot.request = { id: 'yes', action: 'chat.reply', chat: 'chat-1', text: 'Blue, please.' };
  // (a poll that said more than the claim does is not believed: the claim names the conversation and the words)
  assert.equal((await go('poll')).last, 'chat.reply');
  assert.deepEqual(says, [{ id: 'chat-1', text: 'Blue, please.', note: 'Answered from your phone.' }]);
  assert.equal(snapshot.finished.text, 'Answer sent.');
  assert.equal(snapshot.finished.chats.length, 1);
  snapshot.request = { id: 'busy', action: 'chat.reply', chat: 'chat-2', text: 'Now' };
  await go('poll');
  assert.equal(snapshot.finished.text, 'This conversation is not waiting for an answer.');
  assert.equal(says.length, 1);
  assert.equal(calls.filter((c) => c.op === 'claim').length, 5);
});

test('after Stop sharing every request of the device is refused: nothing is read, nothing is typed, the relay is not asked', async (t) => {
  const says = [];
  const chats = {
    list: () => [{ id: 'chat-1', kind: 'agent', workspaceId: 'local', title: 'Claude Code', activity: 'waiting', why: 'done' }],
    open: () => ({ items: [{ kind: 'assistant', id: 'a1', at: '2026-12-26T10:00:03.000Z', text: 'Which colour?' }] }),
    say: (id, text, note) => {
      says.push({ id, text, note });
      return true;
    },
    allowed: () => true,
  };
  const { go, snapshot, calls, commands } = await fixture(t, null, null, null, chats);
  await go('approve');
  snapshot.request = { id: 'yes', action: 'chat.reply', chat: 'chat-1', text: 'Blue' };
  await go('poll');
  assert.equal(says.length, 1, 'while sharing, the answer goes in');
  assert.equal(await go('close'), null);
  assert.equal(calls.at(-1).op, 'disconnect');
  const before = calls.length;
  for (const request of [
    { id: 'r1', action: 'chat.reply', chat: 'chat-1', text: 'Green' },
    { id: 'r2', action: 'chats.list' },
    { id: 'r3', action: 'chat.read', chat: 'chat-1' },
    { id: 'r4', action: 'status' },
    { id: 'r5', action: 'test' },
  ]) {
    snapshot.request = request;
    await assert.rejects(go('poll'), /Connection ended/);
    await assert.rejects(go('accept', request.id), /Connection ended/);
  }
  assert.equal(says.length, 1, 'nothing more is typed');
  assert.equal(commands.length, 0, 'no Git read');
  assert.equal(calls.length, before, 'the relay is not asked again: no poll, no claim, no finish');
  assert.equal(await go('close'), null, 'a second Stop sharing is nothing');
});

test('without the conversations of the app, a chat request is answered as unknown and nothing is typed', async (t) => {
  const { go, snapshot } = await fixture(t);
  await go('approve');
  snapshot.request = { id: 'r', action: 'chat.reply', chat: 'chat-1', text: 'Blue' };
  await go('poll');
  assert.match(snapshot.finished.text, /could not be completed/);
});
