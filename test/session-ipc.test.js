'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSessionIpc } = require('../src/main/session-ipc');

/** The handlers as the window would call them, a store in memory, and a session that answers what the test says. */
function world({ role = 'admin', keys = [] } = {}) {
  const handlers = {};
  const kept = {};
  const secrets = {};
  const asked = [];
  let signedIn = false;
  let user = null;
  const session = {
    signedIn: () => signedIn,
    user: () => user,
    me: async () => (user = { id: 1, email: 'ana@example.test', active_tenant_id: 'org-1' }),
    signIn: async (email, password) => {
      if (password !== 'right') throw new Error('Invalid credentials');
      signedIn = true;
      return { signedIn: true, user: null };
    },
    signOut: async () => {
      signedIn = false;
      user = null;
    },
    public: async (path, query) => ({ path, query, meta: { free_plan: { open: true } } }),
    request: async (input) => {
      asked.push(`${input.method || 'GET'} ${input.path}`);
      if (input.path === '/ai-connect/cli/approve') {
        if (role !== 'admin') throw Object.assign(new Error('Only a workspace admin or owner can authorize a tool.'), { status: 403 });
        assert.deepEqual(input.body, { code: 'AAAA-BBBB' });
        return { data: { state: 'authorized' } };
      }
      if (input.path === '/organizations/org-1/api-keys' && (input.method || 'GET') === 'GET') return { data: keys };
      return {};
    },
  };
  const fetched = [];
  const fetch = async (url, init) => {
    fetched.push(`${init?.method || 'GET'} ${new URL(url).pathname}`);
    const body = url.endsWith('/initiate')
      ? { deviceCode: 'dev-1', userCode: 'AAAA-BBBB', browserUrl: 'https://x.test/cli-auth?code=AAAA-BBBB', interval: 5 }
      : { status: 'authorized', apiKey: 'ak_0123456789abcdef0123456789' };
    return { ok: true, status: 200, headers: new Map(), json: async () => body };
  };
  let looked = 0;
  const ipc = registerSessionIpc({
    handle: (channel, fn) => (handlers[channel] = fn),
    session,
    provider: { start: async () => ({ started: true }), cancel: () => {} },
    store: {
      get: (name) => kept[name],
      set: (patch) => Object.assign(kept, patch),
      secret: (name) => secrets[name] ?? null,
      setSecret: (name, value) => (value === null ? delete secrets[name] : (secrets[name] = value)),
    },
    env: () => ({ id: 'dev', origin: 'https://x.test' }),
    keyName: () => 'apiKey:dev',
    onKey: () => (looked += 1),
    fetch,
  });
  return { handlers, kept, secrets, asked, fetched, ipc, looked: () => looked };
}

test('signing in on the app’s own screen also connects this computer: no code to copy, no page to open', async () => {
  const w = world();
  await assert.rejects(() => w.handlers['session:sign-in']({ email: 'ana@example.test', password: 'wrong' }), /Invalid credentials/);
  assert.equal(w.secrets['apiKey:dev'], undefined);
  const out = await w.handlers['session:sign-in']({ email: 'ana@example.test', password: 'right' });
  assert.equal(out.signedIn, true);
  assert.equal(out.connected, true);
  assert.equal(out.user.email, 'ana@example.test');
  assert.ok(!JSON.stringify(out).includes('ak_'), 'the window is not handed the key');
  assert.equal(w.secrets['apiKey:dev'], 'ak_0123456789abcdef0123456789');
  assert.deepEqual(w.fetched, ['POST /api/auth/cli/initiate', 'GET /api/auth/cli/poll']);
  assert.deepEqual(w.asked, ['POST /ai-connect/cli/approve']);
  assert.equal(w.looked(), 1);
  // a second ask makes no second key
  assert.equal(await w.handlers['session:connect'](), true);
  assert.equal(w.fetched.length, 2);
});

test('a role that may not make a key is still signed in, and is told why Build has no key', async () => {
  const w = world({ role: 'member' });
  const out = await w.handlers['session:sign-in']({ email: 'ana@example.test', password: 'right' });
  assert.equal(out.signedIn, true);
  assert.equal(out.connected, false);
  assert.match(out.connectRefused, /Only a workspace admin or owner/);
  assert.equal(w.secrets['apiKey:dev'], undefined);
});

test('signing out gives up the key this app made, here and at Orkosi; a key the person pasted is only taken off this computer', async () => {
  const keys = [
    { id: 'k-other', key_prefix: 'ak_ffffffff' },
    { id: 'k-mine', key_prefix: 'ak_01234567' },
  ];
  const w = world({ keys });
  await w.handlers['session:sign-in']({ email: 'ana@example.test', password: 'right' });
  w.asked.length = 0;
  const out = await w.handlers['session:sign-out']();
  assert.deepEqual(out, { signedIn: false, user: null, withoutAccount: false });
  assert.equal(w.secrets['apiKey:dev'], undefined);
  assert.deepEqual(w.asked, ['GET /organizations/org-1/api-keys', 'DELETE /organizations/org-1/api-keys/k-mine']);

  const p = world({ keys });
  await p.handlers['session:sign-in']({ email: 'ana@example.test', password: 'right' });
  p.secrets['apiKey:dev'] = 'ak_0123456789abcdef0123456789';
  p.kept['made:apiKey:dev'] = false; // as `connect:paste` leaves it
  p.asked.length = 0;
  await p.handlers['session:sign-out']();
  assert.equal(p.secrets['apiKey:dev'], undefined);
  assert.deepEqual(p.asked, [], 'nothing of the person’s own key is ended at Orkosi');
});

test('working without an account is a choice the app keeps, and signing in ends it', async () => {
  const w = world();
  assert.deepEqual(await w.handlers['session:without-account'](true), { signedIn: false, user: null, withoutAccount: true });
  assert.equal((await w.handlers['session:sign-in']({ email: 'ana@example.test', password: 'right' })).withoutAccount, false);
});

test('the price list a new account is told of is read without a session, by the window', async () => {
  const w = world();
  assert.deepEqual(await w.handlers['session:public']({ path: '/pricing', query: { limit: 5 } }), {
    path: '/pricing',
    query: { limit: 5 },
    meta: { free_plan: { open: true } },
  });
});

test('Build authority is isolated by account, workspace and server, even on a custom stage', () => {
  const { deviceKeyName, stageOf } = require('../src/main/device-scope');
  const a = { id: 'custom', origin: 'https://one.invalid' },
    b = { id: 'custom', origin: 'https://two.invalid' };
  const as = (env, id, active_tenant_id) => deviceKeyName(env, { signedIn: () => true, user: () => ({ id, active_tenant_id }) });
  assert.notEqual(stageOf(a), stageOf(b));
  assert.equal(as(a, 1, null), null);
  assert.equal(as(a, null, 2), null);
  assert.equal(new Set([as(a, 1, 1), as(a, 1, 2), as(a, 2, 1), as(b, 1, 1), deviceKeyName(a, { signedIn: () => false })]).size, 5);
});

test('a late device approval cannot reconnect Build after sign-out', async () => {
  const gate = Promise.withResolvers(),
    pending = Promise.withResolvers();
  const handlers = {},
    secrets = new Map();
  let signed = true;
  const session = {
    signedIn: () => signed,
    user: () => (signed ? { id: 1, active_tenant_id: 1 } : null),
    request: async () => ({}),
    signOut: async () => {
      signed = false;
    },
  };
  registerSessionIpc({
    session,
    handle: (n, f) => (handlers[n] = f),
    provider: { cancel() {} },
    env: () => ({ origin: 'https://fixture.invalid' }),
    store: {
      secret: (name) => secrets.get(name),
      setSecret: (name, v) => (v ? secrets.set(name, v) : secrets.delete(name)),
      get: () => false,
      set() {},
    },
    keyName: () => 'fixture',
    onKey() {},
    fetch: async (url) => {
      if (url.endsWith('/initiate'))
        return {
          ok: true,
          json: async () => ({ deviceCode: 'test', userCode: 'AAAA-BBBB', browserUrl: 'https://fixture.invalid', interval: 1 }),
        };
      pending.resolve();
      await gate.promise;
      return { ok: true, status: 200, json: async () => ({ apiKey: 'fixture' }) };
    },
  });
  const connecting = handlers['session:connect']();
  await pending.promise;
  await handlers['session:sign-out']();
  gate.resolve();
  await assert.rejects(connecting, /workspace changed/);
  assert.equal(secrets.size, 0);
});
