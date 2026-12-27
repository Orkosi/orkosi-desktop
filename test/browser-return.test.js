'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { protocolOwner, ensureBrowserReturn } = require('../src/main/protocol-owner');
const { createSession } = require('../src/main/session');
const { createStore } = require('../src/main/store');
const { createBrowserSignIn } = require('../src/main/browser-sign-in');

test('Only the installed production app claims the callback, checking the result before sign-in', () => {
  let owner = false;
  const calls = [];
  const app = {
    isPackaged: true,
    isDefaultProtocolClient: () => owner,
    setAsDefaultProtocolClient: (scheme) => {
      calls.push(scheme);
      owner = true;
    },
  };
  const env = { id: 'production', origin: 'https://orkosi.com' };
  for (const vars of [
    { ORKOSI_DESKTOP_ENV: 'dev' },
    { ORKOSI_DESKTOP_ORIGIN: 'http://localhost' },
    { ORKOSI_DESKTOP_USER_DATA: 'test' },
    { ORKOSI_DESKTOP_DEV_URL: 'http://localhost' },
  ]) {
    assert.equal(protocolOwner(app, env, vars), false);
  }
  assert.equal(protocolOwner({ ...app, isPackaged: false }, env, {}), false);
  assert.equal(protocolOwner(app, { id: 'dev' }, {}), false);
  assert.deepEqual(calls, []);
  assert.equal(protocolOwner(app, env, {}), true);
  ensureBrowserReturn(app, env, {});
  assert.deepEqual(calls, ['orkosi']);
  owner = false;
  assert.throws(() => ensureBrowserReturn({ ...app, setAsDefaultProtocolClient: () => true }, env, {}), /default/);
});

test('A disk-full write leaves the previous settings and sign-in state intact', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createStore({ dir });
  store.set({ tab: 'build' });
  const write = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', (file, ...args) => {
    write(file, ...args);
    throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
  });
  assert.throws(() => store.set({ tab: 'settings' }), /disk space/);
  assert.equal(store.get('tab'), 'build');
  const session = createSession({
    origin: () => 'https://test.invalid',
    read: () => null,
    write: (tokens) => store.setSecret('session', JSON.stringify(tokens)),
    fetch: async () => new Response(JSON.stringify({ token: 'fixture' })),
  });
  await assert.rejects(session.signInProvider('code', 'verifier'), /disk space/);
  assert.equal(session.signedIn(), false);
  assert.deepEqual(fs.readdirSync(dir), ['settings.json']);
});

test('A callback in flight cannot sign in after a stage switch or cancel', async () => {
  for (const change of ['stage', 'cancel']) {
    let origin = 'https://one.invalid';
    const writes = [];
    const session = createSession({
      origin: () => origin,
      read: () => null,
      write: (value) => writes.push(value),
      fetch: async () => new Response(JSON.stringify({ token: 'fixture' })),
    });
    const provider = createBrowserSignIn({
      origin: () => origin,
      openExternal: () => {},
      exchange: (...args) => session.signInProvider(...args),
    });
    await provider.start('github');
    const pending = provider.finish({ code: 'a'.repeat(64) });
    if (change === 'stage') {
      origin = 'https://two.invalid';
      session.forget();
    } else provider.cancel();
    assert.ok(!(await pending).ok);
    assert.deepEqual(writes, []);
  }
});
