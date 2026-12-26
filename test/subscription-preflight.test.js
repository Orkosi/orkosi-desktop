'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { subscriptionPreflight } = require('../src/main/subscription-preflight');

const claude = {
  loggedIn: true,
  authMethod: 'claude.ai',
  apiProvider: 'firstParty',
  subscriptionType: 'max',
  email: 'private@example.test',
};
const codex = 'Logged in using ChatGPT';
const request = (id) => ({
  tool: { id, path: process.execPath },
  model: id === 'codex' ? 'gpt-6.3-astra' : 'claude-opus',
  provider: id === 'codex' ? 'openai' : 'anthropic',
  mode: 'local',
  fallback: false,
  envNames: ['PATH'],
});
const verify = (route, status) => ({
  ...route,
  ...status,
  plan: status.plan || 'plus',
  billing: 'included',
  paidUsageDisabled: true,
  overridesDisabled: true,
  stopAtLimit: true,
  expiresAt: Date.now() + 10000,
});
const run = async () => ({ code: 0, stdout: codex });
const check = async (id, output, proof = verify) => subscriptionPreflight(request(id), { run: async () => output, verify: proof });
const reject = (result) => {
  assert.equal(result.allowed, false);
  assert.deepEqual(Object.keys(result), ['allowed', 'reason']);
  assert.doesNotMatch(JSON.stringify(result), /private|example|fixture-secret/);
};

for (const id of ['claude', 'codex']) {
  test(id + ' uses only the exact status command in an isolated fake process', async () => {
    const calls = [];
    const fake = async (file, args, options) => {
      calls.push([file, args, options]);
      const script =
        id === 'claude' ? 'console.log(' + JSON.stringify(JSON.stringify(claude)) + ')' : 'console.error("Logged in using ChatGPT")';
      const out = await promisify(execFile)(file, ['-e', script, '--', ...args], { ...options, env: {} });
      return { code: 0, ...out };
    };
    const answer = await subscriptionPreflight(request(id), { run: fake, verify });
    assert.equal(answer.allowed, true);
    assert.equal(answer.billing, 'included');
    assert.doesNotMatch(JSON.stringify(answer), /private|example/);
    assert.deepEqual(calls, [[process.execPath, id === 'claude' ? ['auth', 'status', '--json'] : ['login', 'status'], { timeout: 15000 }]]);
  });
  test(id + ' sign-in alone never proves included usage', async () => {
    const status = { code: 0, stdout: id === 'claude' ? JSON.stringify(claude) : codex };
    assert.deepEqual(await subscriptionPreflight(request(id), { run: async () => status }), { allowed: false, reason: 'unknown-billing' });
    for (const patch of [
      { code: null },
      { code: 1 },
      { failed: true },
      { signal: 'SIGTERM' },
      { timedOut: true },
      { stderr: 'fixture-secret' },
      { stdout: '{' },
      { stdout: 'x'.repeat(16385) },
    ])
      reject(await check(id, { ...status, ...patch }));
  });
}

test('rejects key, helper, token, alternate provider, unknown plans and contradictory Claude output', async () => {
  for (const patch of [
    { authMethod: 'api_key', subscriptionType: null },
    { authMethod: 'api_key_helper' },
    { authMethod: 'oauth_token' },
    { apiProvider: 'bedrock' },
    { apiKeySource: 'fixture-secret' },
    { subscriptionType: null },
    { subscriptionType: 'new' },
    { loggedIn: false },
    { fallback: true },
    { loginExpiresAt: '2000-01-01' },
  ])
    reject(await check('claude', { code: 0, stdout: JSON.stringify({ ...claude, ...patch }) }));
  reject(await check('claude', { code: 0, stdout: JSON.stringify(claude) }, (...args) => ({ ...verify(...args), plan: 'team' })));
});
test('Codex rejects mixed messages, key mode, unknown account and partial matches', async () => {
  for (const stdout of [
    '',
    'Logged in using an API key: fixture-secret',
    'ChatGPT',
    'not ' + codex,
    codex + '\nUsing fallback',
    codex + ' Free',
  ])
    reject(await check('codex', { code: 0, stdout }));
});
test('unsafe routes or environment never reach the runner', async () => {
  let called = false;
  const deps = {
    run: () => {
      called = true;
      return run();
    },
    verify,
  };
  for (const patch of [
    { mode: 'remote' },
    { tool: { id: 'other' } },
    { tool: { id: 'codex', path: 'codex' } },
    { provider: 'openrouter' },
    { model: '' },
    { fallback: undefined },
    { fallback: true },
    { envNames: undefined },
    { envNames: [] },
    ...['OPENAI_API_KEY', 'codex_api_key', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_VERTEX', 'openai_base_url', 'NODE_OPTIONS'].map(
      (name) => ({ envNames: [name] }),
    ),
  ])
    reject(await subscriptionPreflight({ ...request('codex'), ...patch }, deps));
  assert.equal(called, false);
});
test('missing, expired, metered or mismatched proof always blocks', async () => {
  for (const patch of [
    { expiresAt: Date.now() - 1 },
    { expiresAt: Infinity },
    { provider: 'other' },
    { id: 'claude' },
    { path: 'different' },
    { model: 'other' },
    { auth: 'api_key' },
    { plan: 'free' },
    { billing: 'credits' },
    { stopAtLimit: undefined },
    { overridesDisabled: false },
    { paidUsageDisabled: false },
    { fallback: true },
  ]) {
    reject(await subscriptionPreflight(request('codex'), { run, verify: (...args) => ({ ...verify(...args), ...patch }) }));
  }
});
test('runner and verifier failures stay private', async () => {
  const fail = async () => {
    throw Error('fixture-secret');
  };
  for (const deps of [{}, { run: fail, verify }, { run, verify: fail }, { run, verify: async () => null }])
    reject(await subscriptionPreflight(request('codex'), deps));
});
test('duplicate status keys and unrecognized launch switches fail closed', async () => {
  const stdout = '{"authMethod":"api_key",' + JSON.stringify(claude).slice(1);
  reject(await check('claude', { code: 0, stdout }));
  for (const patch of [{ envNames: ['PATH', 'NEW_PROVIDER_SWITCH'] }, { model: 'auto' }, { model: 'default' }])
    reject(await subscriptionPreflight({ ...request('codex'), ...patch }, { run, verify }));
});

test('isolated starts and resumes require fresh proof before exposing only synthetic project capabilities', async () => {
  const { isolatedPreflight } = require('../src/main/local-isolation');
  const entries = [{ path: 'app.js', kind: 'file', text: 'demo' }];
  let probes = 0;
  const boundary = {
    request: request('codex'),
    entries,
    run: () => {
      probes++;
      return run();
    },
    verify,
  };
  reject(isolatedPreflight());
  reject(isolatedPreflight({ ...boundary, verify: undefined }));
  reject(await isolatedPreflight({ ...boundary, entries: [{ ...entries[0], kind: 'link' }] }));
  reject(await isolatedPreflight({ ...boundary, request: { ...boundary.request, envNames: ['MCP_CONFIG'] } }));
  assert.equal(probes, 0);
  const snapshot = await isolatedPreflight(boundary);
  assert.equal(snapshot.allowed, true);
  const read = { op: 'read', path: 'app.js' };
  assert.equal(snapshot.access(read).text, 'demo');
  assert.throws(() => snapshot.access({ ...read, op: 'mcp' }));
  snapshot.close();
  assert.throws(() => snapshot.access(read));
  reject(await isolatedPreflight({ ...boundary, verify: () => null }));
  assert.equal(probes, 2);
});
