'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launchOf } = require('../src/main/agents');
const { storeOf, continuation, launchContext } = require('../src/main/chat-continuation');
const { cursorFolder } = require('../src/main/transcript-cursor');
const { writeCursorStore } = require('./transcripts/make-stores');
const { createTerminals } = require('../src/main/terminals');

test('Cursor can resume an empty store but never guesses between chats or follows a later one', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-continue-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const cwd = fs.realpathSync(home);
  const make = (name, createdAtMs, dir = cwd) =>
    writeCursorStore(path.join(home, 'chats', cursorFolder(cwd), name), { cwd: dir, createdAtMs, messages: [] });
  const tool = { agent: 'cursor', startedAt: 100, endedAt: 200 };
  make('before-001', 99);
  make('after-0001', 201);
  make('other-0001', 110, cwd + '/other');
  assert.equal(storeOf(tool, cwd, home), null);
  make('right-0001', 120);
  const original = storeOf(tool, cwd, home);
  assert.equal(original.id, 'right-0001');
  make('another-01', 180);
  assert.equal(storeOf(tool, cwd, home), null);
  assert.equal(storeOf({ ...tool, sessionId: original.id }, cwd, home).id, original.id);
  assert.equal(storeOf({ ...tool, sessionId: original.id }, cwd, home, 'other.db'), null);
});

test('restart supplies the bound ID and the new text as a single argument with original model preferences', () => {
  const text = '--help\n$(echo hello) && exit';
  const chosen = 'bound-session';
  for (const [agent, expected] of Object.entries({
    cursor: ['--model', 'auto', '--resume', chosen, '--', text],
    claude: ['--resume', chosen, '--', text],
    codex: ['-m', 'auto', 'resume', chosen, '--', text],
    gemini: ['-m', 'auto', '--resume', chosen, '--prompt-interactive', text],
    opencode: ['--model', 'auto', '--session', chosen, '--prompt', text],
  }))
    assert.deepEqual(
      launchOf(agent, { file: agent, chosen, sessionId: chosen, restarting: true, resume: true, model: 'auto', message: text }).args,
      expected,
    );
});

test('only an ended local agent associated with the same account and active take can restart', () => {
  const ws = { id: 'ws', dir: process.cwd(), revision: 'one', product: 'cafe', taskId: 10, kind: 'task', state: 'building' };
  let exit;
  const terminals = createTerminals({
    emit: () => {},
    pty: () => ({
      spawn: () => ({
        onData() {},
        onExit(cb) {
          exit = cb;
        },
      }),
    }),
  });
  const deps = { terminals, workspaces: { list: () => [ws], byId: () => ws }, accounts: { current: () => null } };
  for (const [kind, remote] of [
    ['shell', false],
    ['agent', true],
    ['agent', false],
  ]) {
    const made = terminals.start({
      workspaceId: ws.id,
      revision: ws.revision,
      kind,
      remote,
      cwd: ws.dir,
      context: launchContext(ws, {}),
      agent: 'claude',
      file: 'fixture',
    });
    const request = { ...made, product: ws.product };
    assert.throws(() => continuation(deps, request));
    exit({ exitCode: 0 });
    if (remote || kind === 'shell') assert.throws(() => continuation(deps, request));
    else {
      assert.equal(continuation(deps, request).session, null);
      assert.throws(() => continuation({ ...deps, accounts: { current: () => ({ id: 'another' }) } }, request), /account/);
      ws.state = 'handed_back';
      assert.throws(() => continuation(deps, request), /task/);
    }
  }
});
