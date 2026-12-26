'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { which } = require('../src/main/shell-env');

test('a provider fixture cannot discover an unrelated provider or inherit its login', async (t) => {
  const { fixtureEnv } = await import('./e2e/fixture-env.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-fixture-env-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const profile = path.join(root, 'profile');
  const bin = path.join(root, 'bin');
  const other = path.join(root, 'ambient');
  const extension = process.platform === 'win32' ? '.exe' : '';
  for (const [dir, tool] of [
    [bin, 'claude'],
    [other, 'codex'],
  ]) {
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, tool + extension), 'stand-in', { mode: 0o700 });
  }
  const host = {
    HOME: other,
    PATH: other,
    OPENAI_API_KEY: 'fake',
    ANTHROPIC_API_KEY: 'fake',
    CODEX_HOME: other,
    CLAUDE_CONFIG_DIR: other,
    ORKOSI_DESKTOP_TOOL_PATH: other,
  };
  const env = { ORKOSI_DESKTOP_TOOL_PATH: [bin, other].join(path.delimiter) };
  const fixture = fixtureEnv(profile, env, host);
  assert.equal(which('claude', fixture.ORKOSI_DESKTOP_TOOL_PATH), path.join(bin, 'claude' + extension));
  assert.equal(which('codex', fixture.ORKOSI_DESKTOP_TOOL_PATH), null);
  assert.ok(fixture.HOME.startsWith(profile + path.sep));
  assert.equal(fixture.PATH, fixture.ORKOSI_DESKTOP_TOOL_PATH);
  for (const key of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR']) assert.equal(fixture[key], undefined);
  assert.deepEqual(fixtureEnv(profile, env, host), fixture);
  assert.throws(() => fixtureEnv(profile, {}, { ORKOSI_DESKTOP_DEV_URL: 'https://localhost.invalid' }), /loopback/);
  assert.equal(
    fixtureEnv(profile, {}, { ORKOSI_DESKTOP_DEV_URL: 'http://127.0.0.1:5000/' }).ORKOSI_DESKTOP_DEV_URL,
    'http://127.0.0.1:5000/',
  );
  assert.throws(() => fixtureEnv(profile, { ORKOSI_DESKTOP_DEV_URL: 'https://localhost.invalid' }, {}), /loopback/);
  const noTools = fixtureEnv(profile, {}, host);
  assert.equal(which('claude', noTools.PATH), null);
  assert.equal(which('codex', noTools.PATH), null);
});

test('save dialogs use a temporary fixture folder and reject unrelated or linked destinations', async (t) => {
  const { fixtureEnv } = await import('./e2e/fixture-env.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-saved-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const profile = path.join(root, 'profile');
  const save = { ORKOSI_DESKTOP_SAVE_DIR: root };
  assert.equal(fixtureEnv(profile, {}, save).ORKOSI_DESKTOP_SAVE_DIR, root);
  assert.throws(() => fixtureEnv(profile, {}, { ORKOSI_DESKTOP_SAVE_DIR: profile }), /temporary test folder/);
  const link = root.replace('orkosi-saved-', 'orkosi-linked-');
  fs.symlinkSync(root, link, 'junction');
  t.after(() => fs.unlinkSync(link));
  assert.throws(() => fixtureEnv(profile, { ORKOSI_DESKTOP_SAVE_DIR: link }, {}), /temporary test folder/);
});
