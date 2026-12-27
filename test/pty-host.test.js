'use strict';

/**
 * The terminals' own process, for real: a pseudo-terminal started through it, the app's side leaving, a second
 * app's side finding the terminal still alive with its screen, and the process ending by itself once nothing is
 * left. It runs under the same Node as the tests; nothing here starts a coding tool.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const { connectPtyHost, readState } = require('../src/main/pty-client');
const { createTerminals } = require('../src/main/terminals');
const { createHookServer } = require('../src/main/agent-hooks');

const entry = path.join(__dirname, '..', 'src', 'daemon', 'pty-host.js');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isWindows = process.platform === 'win32';
const shell = isWindows ? process.env.COMSPEC || 'cmd.exe' : '/bin/sh';

async function until(check, words, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await sleep(50);
  }
  throw new Error(`never happened: ${words}`);
}
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const connect = (dir) => connectPtyHost({ dir, entry, version: 'test' });

test('a terminal goes on when the app leaves, and is found again with its screen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-pty-'));
  let hostPid = null;
  t.after(() => {
    if (hostPid && alive(hostPid)) process.kill(hostPid); // this test's own process, by its id
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const first = await connect(dir);
  assert.ok(first, 'the host starts and answers');
  hostPid = first.pid;
  assert.equal(readState(dir).pid, hostPid);
  // (a file's mode is a POSIX thing; on Windows the person's own folders are theirs by the system's rights)
  if (!isWindows) assert.equal(fs.statSync(path.join(dir, 'pty-host.json')).mode & 0o077, 0, 'only this user reads where the host is');
  assert.deepEqual(first.sessions, []);

  // the app's terminals, living in the host
  const seen = [];
  const terminals = createTerminals({ emit: (channel, payload) => seen.push({ channel, ...payload }), host: () => first });
  const made = terminals.start({
    workspaceId: 'ws-1',
    cwd: dir,
    title: 'Terminal',
    kind: 'shell',
    file: shell,
    args: [],
    env: { ...process.env, PS1: '$ ' },
  });
  assert.equal(terminals.kept(), 1);
  // (a line the shell must work on before it answers, so the answer is told from the echo of what was typed: the
  // arithmetic of a POSIX shell, an escaped character on cmd.exe)
  terminals.write(made.id, isWindows ? 'echo first-^42\r' : 'echo first-$((40+2))\r');
  await until(() => seen.some((m) => m.channel === 'terminal:data' && m.data.includes('first-42')), 'the shell answers');
  const numbered = seen.filter((m) => m.channel === 'terminal:data').map((m) => m.n);
  assert.deepEqual(
    numbered,
    [...numbered].sort((a, b) => a - b),
  );
  assert.ok(numbered[0] >= 1, 'every piece of output has its number');
  const shot = await terminals.replay(made.id);
  assert.match(shot.data, /first-42/);
  assert.ok(shot.n >= numbered.at(-1), 'the screen says which piece of output it ends with');
  first.setMeta(made.id, { sessionId: 'sess-1' });

  // the app closes and keeps its terminals
  terminals.leave();
  assert.equal(terminals.list().length, 0);
  first.close();
  await sleep(300);
  assert.ok(alive(hostPid), 'the host stays while a terminal is alive');

  // the app opens again
  const second = await connect(dir);
  assert.equal(second.pid, hostPid, 'the same host is found, not a new one');
  assert.equal(second.sessions.length, 1);
  assert.equal(second.sessions[0].id, made.id);
  assert.equal(second.sessions[0].alive, true);
  // when it was started is kept too: a tool that does not name its conversation file is found by it
  const { startedAt, ...meta } = second.sessions[0].meta;
  assert.ok(Date.now() - startedAt < 60000);
  assert.deepEqual(meta, {
    workspaceId: 'ws-1',
    title: 'Terminal',
    kind: 'shell',
    agent: null,
    startedBy: path.basename(shell),
    remote: false, // it runs on this computer, not through ssh on another
    sessionId: 'sess-1',
  });
  const again = [];
  const reopened = createTerminals({ emit: (channel, payload) => again.push({ channel, ...payload }), host: () => second });
  const back = reopened.adopt(second.sessions);
  assert.equal(back.length, 1);
  assert.deepEqual(
    { id: back[0].id, workspaceId: back[0].workspaceId, kind: back[0].kind, running: back[0].running, sessionId: back[0].sessionId },
    { id: made.id, workspaceId: 'ws-1', kind: 'shell', running: true, sessionId: 'sess-1' },
  );
  assert.match((await reopened.replay(made.id)).data, /first-42/, 'the screen is back');
  reopened.write(made.id, isWindows ? 'echo second-^2\r' : 'echo second-$((1+1))\r');
  await until(() => again.some((m) => m.channel === 'terminal:data' && m.data.includes('second-2')), 'the kept shell still answers');

  // a terminal whose workspace is gone is ended instead of listed
  const third = createTerminals({ emit: () => {}, host: () => second });
  assert.deepEqual(
    third.adopt([{ id: crypto.randomUUID(), alive: true, meta: { workspaceId: 'gone' } }], () => false),
    [],
  );

  // closing the last terminal and leaving: the host ends by itself
  reopened.close(made.id);
  second.close();
  await until(() => !alive(hostPid), 'the host ends once nothing is left', 10000);
  assert.equal(readState(dir), null, 'and tidies where it was');
});

test('stop and quit ends every terminal and the host at once', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-pty-'));
  let hostPid = null;
  t.after(() => {
    if (hostPid && alive(hostPid)) process.kill(hostPid);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const host = await connect(dir);
  hostPid = host.pid;
  const exits = [];
  const terminals = createTerminals({ emit: (channel, payload) => channel === 'terminal:exit' && exits.push(payload), host: () => host });
  const made = terminals.start({
    workspaceId: 'ws-1',
    cwd: dir,
    title: 'Terminal',
    kind: 'shell',
    file: shell,
    args: [],
    env: process.env,
  });
  await until(async () => (await host.list()).some((s) => s.id === made.id && s.pid), 'the terminal is running');
  const childPid = (await host.list())[0].pid;
  assert.ok(alive(childPid));
  await host.shutdown();
  await until(() => !alive(hostPid) && !alive(childPid), 'the host and its terminal are gone');
  assert.equal(host.connected(), false);
});

test('a wrong word is not let in, and a second host for the same folder steps aside', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-pty-'));
  let hostPid = null;
  t.after(() => {
    if (hostPid && alive(hostPid)) process.kill(hostPid);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const host = await connect(dir);
  hostPid = host.pid;

  // a caller that does not know the word of this folder's file is cut off
  const net = require('node:net');
  const state = readState(dir);
  const refused = await new Promise((resolve) => {
    const socket = net.connect(state.endpoint, () =>
      socket.write(`${JSON.stringify({ t: 'hello', token: 'x'.repeat(state.token.length) })}\n`),
    );
    let got = '';
    socket.on('data', (chunk) => (got += chunk));
    socket.on('close', () => resolve(got));
    socket.on('error', () => resolve(got));
  });
  assert.equal(refused, '');

  // a second host started for the same folder finds the first and ends
  const { spawnSync } = require('node:child_process');
  const second = spawnSync(process.execPath, [entry, '--dir', dir], { timeout: 8000 });
  assert.equal(second.status, 0);
  assert.equal(readState(dir).pid, hostPid, 'the first host still owns the folder');
  await host.shutdown();
  await until(() => !alive(hostPid), 'the host ends');
});

test('the listener for tool reports keeps its port and word from run to run', async () => {
  const first = await createHookServer({ onEvent: () => {} });
  first.close();
  await sleep(50);
  const again = await createHookServer({ onEvent: () => {}, port: first.port, token: first.token });
  assert.equal(again.port, first.port);
  assert.equal(again.token, first.token);
  // a port somebody else holds is replaced by a free one instead of failing
  const other = await createHookServer({ onEvent: () => {}, port: again.port, token: 'another-word' });
  assert.notEqual(other.port, again.port);
  again.close();
  other.close();
});
