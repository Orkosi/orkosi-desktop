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
