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
    APPIMAGE: other,
    APPIMAGE_EXTRACT_AND_RUN: '1',
  };
  const env = { ORKOSI_DESKTOP_TOOL_PATH: [bin, other].join(path.delimiter) };
  const fixture = fixtureEnv(profile, env, host);
  assert.equal(which('claude', fixture.ORKOSI_DESKTOP_TOOL_PATH), path.join(bin, 'claude' + extension));
  assert.equal(which('codex', fixture.ORKOSI_DESKTOP_TOOL_PATH), null);
  assert.ok(fixture.HOME.startsWith(profile + path.sep));
  assert.equal(fixture.PATH, fixture.ORKOSI_DESKTOP_TOOL_PATH);
  for (const key of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR']) assert.equal(fixture[key], undefined);
  assert.equal(fixture.APPIMAGE, undefined);
  assert.equal(fixture.APPIMAGE_EXTRACT_AND_RUN, process.platform === 'linux' ? '1' : undefined);
  if (process.platform === 'linux') {
    assert.ok(which('true', fixture.PATH), 'unshare needs an external true executable to check the Linux sandbox');
    assert.ok(which('ss', fixture.PATH) || which('lsof', fixture.PATH), 'port discovery needs a system listener utility');
  }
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

test('a tool installed after onboarding starts receives input, quoted arguments and Git', async (t) => {
  const { fixtureEnv } = await import('./e2e/fixture-env.mjs');
  const { windowsFixtures } = await import('./e2e/windows-fixtures.mjs');
  const { spawnSync } = require('node:child_process');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi new tool-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  const env = fixtureEnv(path.join(root, 'profile'), { ORKOSI_DESKTOP_TOOL_PATH: bin });
  assert.equal(which('claude', env.PATH), null);
  fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nread -r line\nprintf "%s|%s|%s\\n" "$1" "$2" "$line"\ngit --version\n', {
    mode: 0o755,
  });
  windowsFixtures(bin);
  const file = which('claude', env.PATH);
  assert.ok(file, 'stand-in located through the original PATH');
  const child = spawnSync(file, ['hello world', ''], { cwd: root, env, input: 'received\n', encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr || child.error?.message);
  assert.match(child.stdout, /^hello world\|\|received\r?\ngit version /);
});

test('the isolated SSH shell discovers the same Git branch and Gemini transcript as the app', async (t) => {
  const { fixtureEnv } = await import('./e2e/fixture-env.mjs');
  const { remoteEnvironment } = await import('./e2e/remote-fixture.mjs');
  const { execFileSync } = require('node:child_process');
  const { createHash } = require('node:crypto');
  const { remotePath } = require('./fixtures/posix-host.cjs');
  const { forSh, createRemote } = require('../src/main/remote');
  const { remoteChatLine } = require('../src/main/remote-chat');
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi ssh-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const bin = path.join(root, 'bin');
  const home = path.join(root, 'home');
  const site = path.join(home, 'site');
  const folder = remotePath(site);
  for (const dir of [bin, path.join(home, 'bin'), site]) fs.mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: site });
  fs.writeFileSync(
    path.join(bin, 'ssh'),
    `#!/bin/sh
if [ "$1" = --echo-args ]; then shift; printf '%s\\000' "$@"; exit; fi
while [ "$1" = -o ]; do shift 2; done
shift
${remoteEnvironment(home)}
exec /bin/sh -c "$*"
`,
    { mode: 0o755 },
  );
  const env = fixtureEnv(path.join(root, 'profile'), { ORKOSI_DESKTOP_TOOL_PATH: bin });
  const ssh = which('ssh', env.PATH);
  assert.equal(path.dirname(ssh), bin);
  const remote = createRemote({ find: async () => ssh, env: async () => env });
  const probe = (line) => execFileSync(ssh, ['host', forSh(line)], { env, encoding: 'utf8' }).trim();
  assert.equal(probe('cd ~/site && git symbolic-ref --short HEAD'), 'main');
  assert.deepEqual(await remote.check('host', '~/site'), { host: 'host', dir: folder, branch: 'main' });
  const hash = createHash('sha256').update(folder).digest('hex');
  const dir = path.join(home, '.gemini', 'tmp', hash, 'chats');
  fs.mkdirSync(dir, { recursive: true });
  const data = JSON.stringify({ projectHash: hash }) + '\n';
  const file = path.join(dir, 'session-example.jsonl');
  fs.writeFileSync(file, data);
  const since = Date.now();
  const command = forSh(remoteChatLine({ dir: folder, agent: 'gemini', since }));
  const argv = ['-o', 'BatchMode=yes', 'host', command, '', '"two words" \\ end\nsecond line'];
  assert.equal(execFileSync(ssh, ['--echo-args', ...argv], { env, encoding: 'utf8' }), argv.join('\0') + '\0');
  const part = await remote.chatPiece('host', folder, 'gemini', { since });
  assert.equal(part.file, remotePath(file));
  assert.equal(part.bytes.toString(), data);
  const machine = await remote.machine('host');
  assert.ok(machine.cores && machine.cpu !== null && machine.memory?.total, JSON.stringify(machine));
});
