'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { method } = require('../src/main/plan-auth');
test('Codex reports ChatGPT separately from API and ambiguous sign-ins', () => {
  assert.equal(method('codex', 0, '', 'Logged in using ChatGPT\n'), 'account');
  assert.equal(method('codex', 0, 'Logged in using ChatGPT', 'unexpected'), 'unknown');
  assert.equal(method('codex', 0, '', 'Logged in using an API key'), 'key');
  assert.equal(method('codex', 1, '', 'Not logged in'), 'out');
  assert.equal(method('codex', 1, '', 'Logged in using ChatGPT'), 'unknown');
});
test('Claude API credentials cannot be mistaken for Claude subscription sign-in', () => {
  const read = (other) =>
    method(
      'claude',
      0,
      JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max', apiProvider: 'firstParty', ...other }),
      '',
    );
  assert.equal(read({}), 'account');
  const current = {
    analyticsDisabled: false,
    projectsDirectory: '/fixture',
    consoleProfileSignInOffered: true,
    consoleProfileSignInFirst: true,
    storedClaudeAiLogin: true,
    planTier: 'max_20x',
    storedLoginOrganizationUuid: 'fixture',
    loginExpiresAt: new Date(Date.now() + 3600000).toISOString(),
  };
  assert.equal(read(current), 'account');
  assert.equal(read({ ...current, storedClaudeAiLogin: false }), 'unknown');
  assert.equal(read({ ...current, apiKeySource: 'environment' }), 'key');
  assert.equal(read({ ...current, unknownField: true }), 'unknown');
  assert.equal(read({ ...current, loginExpiresAt: '2000-01-01' }), 'unknown');
  assert.equal(read({ apiKeySource: 'environment' }), 'key');
  assert.equal(read({ authMethod: 'api_key' }), 'key');
  assert.equal(read({ apiProvider: 'other' }), 'unknown');
  assert.equal(read({ loggedIn: false }), 'out');
  assert.equal(method('claude', 0, 'invalid', ''), 'unknown');
});
test('Claude chat requires a known subscription and rejects alternate provider settings', async () => {
  const { requireClaudePlan } = require('../src/main/plan-auth');
  for (const subscriptionType of [null, 'free', 'unknown'])
    assert.equal(
      method('claude', 0, JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType }), ''),
      'unknown',
    );
  for (const status of ['key', 'unknown', 'out'])
    await assert.rejects(
      requireClaudePlan('/tool', {}, '/folder', async () => status),
      /No message/,
    );
  for (const key of ['ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK'])
    await assert.rejects(
      requireClaudePlan('/tool', { [key]: 'example' }, '/folder', async () => 'account'),
      /No message/,
    );
  await requireClaudePlan('/tool', {}, '/folder', async (...args) => {
    assert.deepEqual(args, ['claude', '/tool', {}, '/folder']);
    return 'account';
  });
});
test('Cursor requires an authenticated CLI and a named paid tier', async () => {
  const { cursorMethod, check } = require('../src/main/plan-auth');
  const ok = JSON.stringify({ status: 'authenticated', isAuthenticated: true, hasAccessToken: true });
  assert.equal(cursorMethod(ok, 'Subscription Tier   Pro'), 'account');
  for (const plan of ['Free', 'Hobby', 'unknown', '']) assert.equal(cursorMethod(ok, 'Subscription Tier   ' + plan), 'unknown');
  assert.equal(cursorMethod('{"isAuthenticated":false}', 'Subscription Tier   Pro'), 'out');
  assert.equal(cursorMethod('invalid', 'Subscription Tier   Pro'), 'unknown');
  assert.equal(await check('cursor', '/missing', { CURSOR_API_KEY: 'fixture' }, '/'), 'key');
});
test('named profiles override inherited API routing without changing the system account', () => {
  const { profileEnv } = require('../src/main/plan-auth');
  const base = {
    anthropic_api_key: 'dummy',
    ANTHROPIC_BASE_URL: 'https://example.invalid',
    CLAUDE_CODE_USE_BEDROCK: '1',
    CLAUDE_CODE_OAUTH_TOKEN: 'dummy',
    CLAUDE_CONFIG_DIR: '/system',
    PATH: '/bin',
  };
  const clean = profileEnv(base, { dir: '/work' });
  assert.deepEqual(clean, { CLAUDE_CONFIG_DIR: '/work', ORKOSI_ACCOUNT_CLAUDE: '/work', PATH: '/bin' });
  assert.equal(profileEnv(base, null), base);
  assert.equal(base.CLAUDE_CONFIG_DIR, '/system');
  const valid = JSON.stringify({
    loggedIn: true,
    authMethod: 'claude.ai',
    apiProvider: 'firstParty',
    subscriptionType: 'max',
    configDirectory: '/work',
  });
  assert.equal(method('claude', 0, valid, '', '/other'), 'unknown');
  assert.equal(method('claude', 0, valid, '', '/work'), 'account');
});

test(
  'status names the tier only of a verified subscription, from the tool’s own answer',
  { skip: process.platform === 'win32' },
  async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const { status, check } = require('../src/main/plan-auth');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-auth-'));
    const tool = (name, body) => {
      const file = path.join(dir, name);
      fs.writeFileSync(file, `#!/bin/sh\ncat <<'EOF'\n${body}\nEOF\n`, { mode: 0o755 });
      return file;
    };
    const answer = (more) => JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', ...more });
    const env = { PATH: process.env.PATH };
    try {
      for (const tier of ['pro', 'max', 'team', 'enterprise'])
        assert.deepEqual(await status('claude', tool('c-' + tier, answer({ subscriptionType: tier })), env, dir), {
          method: 'account',
          plan: tier,
        });
      const not = [
        [answer({ subscriptionType: 'free' }), 'unknown'], // no paid tier
        [answer({ subscriptionType: 'max', loginExpiresAt: '2001-01-01T00:00:00Z' }), 'unknown'], // expired
        [answer({ subscriptionType: 'max', apiKeySource: 'ANTHROPIC_API_KEY' }), 'key'],
        [JSON.stringify({ loggedIn: false }), 'out'],
        ['not json', 'unknown'],
      ];
      for (const [body, method] of not)
        assert.deepEqual(await status('claude', tool('c-not', body), env, dir), { method, plan: null }, body);
      // another profile's answer is never taken for this one
      assert.deepEqual(
        await status(
          'claude',
          tool('c-other', answer({ subscriptionType: 'max', configDirectory: '/other' })),
          { ...env, ORKOSI_ACCOUNT_CLAUDE: dir },
          dir,
        ),
        { method: 'unknown', plan: null },
      );
      assert.deepEqual(await status('codex', tool('codex', 'Logged in using ChatGPT'), env, dir), { method: 'account', plan: null });
      assert.deepEqual(await status('codex', tool('codex-key', 'Logged in using an API key'), env, dir), { method: 'key', plan: null });
      assert.deepEqual(await status('claude', path.join(dir, 'missing'), env, dir), { method: 'unknown', plan: null });
      assert.equal(await check('claude', tool('c-max', answer({ subscriptionType: 'max' })), env, dir), 'account');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
