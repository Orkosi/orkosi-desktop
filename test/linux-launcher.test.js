// The Linux launcher must not let an archive or its AppRun wrapper silently turn off Electron's sandbox.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const YAML = require('yaml');
const { linuxLauncher } = require('../scripts/after-pack.cjs');

const posix = process.platform !== 'win32';
const root = path.resolve(__dirname, '..');

/** An unpacked Linux build with a stand-in program that says how it was started, and a stand-in for /proc. */
function standIn(t, said = {}, namespaceAllowed = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-launcher-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const app = path.join(dir, 'app with spaces');
  fs.mkdirSync(app);
  fs.writeFileSync(path.join(app, 'orkosi'), '#!/bin/sh\nprintf \'started:\'; for a in "$@"; do printf \' [%s]\' "$a"; done; echo\n', {
    mode: 0o755,
  });
  fs.writeFileSync(path.join(app, 'chrome-sandbox'), '', { mode: 0o755 });
  const proc = path.join(dir, 'proc');
  for (const [file, value] of Object.entries(said)) {
    fs.mkdirSync(path.dirname(path.join(proc, file)), { recursive: true });
    fs.writeFileSync(path.join(proc, file), `${value}\n`);
  }
  // Never probe the host's actual namespace configuration or send a desktop notification.
  fs.writeFileSync(path.join(dir, 'unshare'), `#!/bin/sh\n[ "$*" = "-Ur true" ] || exit 2\nexit ${namespaceAllowed ? 0 : 1}\n`, {
    mode: 0o755,
  });
  const base = { HOME: dir, PATH: dir + path.delimiter + process.env.PATH, ORKOSI_LAUNCH_PROC: proc };
  linuxLauncher(app, 'orkosi');
  const start = (args = [], env = {}) => spawnSync(path.join(app, 'orkosi'), args, { encoding: 'utf8', env: { ...base, ...env } });
  return { dir, app, proc, base, start };
}

test('the AppImage desktop entry overrides the builder default that disables sandboxing', () => {
  const config = YAML.parse(fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8'));
  assert.deepEqual(config.appImage.executableArgs, []);
});

test('a Linux build gets the launcher as "orkosi" and keeps the program beside it', { skip: !posix }, (t) => {
  const { app } = standIn(t);
  assert.equal(fs.readFileSync(path.join(app, 'orkosi'), 'utf8'), fs.readFileSync(path.join(root, 'build', 'linux-launcher.sh'), 'utf8'));
  assert.ok(fs.statSync(path.join(app, 'orkosi')).mode & 0o111, 'the launcher can be run');
  assert.match(fs.readFileSync(path.join(app, 'orkosi-bin'), 'utf8'), /started:/);
  // a second pass over the same folder changes nothing (the program is not replaced by the launcher)
  linuxLauncher(app, 'orkosi');
  assert.match(fs.readFileSync(path.join(app, 'orkosi-bin'), 'utf8'), /started:/);
});

test('where the sandbox can be built the app starts as it is, with what it was given', { skip: !posix }, (t) => {
  for (const said of [{}, { 'sys/kernel/apparmor_restrict_unprivileged_userns': 0 }, { 'sys/kernel/unprivileged_userns_clone': 1 }]) {
    const { start } = standIn(t, said);
    const run = start(['orkosi://open/x', '--flag']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, 'started: [orkosi://open/x] [--flag]\n');
    assert.equal(run.stderr, '');
    assert.equal(start([], { ORKOSI_LAUNCH_SAYS: '1' }).stdout, 'sandbox\n');
    const appRun = start(['--no-sandbox', 'a b', '--disable-renderer-sandbox', '', '--no-sandbox=1', 'orkosi://open/x?q=--no-sandbox']);
    assert.equal(appRun.status, 0, appRun.stderr);
    assert.equal(appRun.stdout, 'started: [a b] [] [orkosi://open/x?q=--no-sandbox]\n');
  }
  const permitted = standIn(t, { 'sys/kernel/apparmor_restrict_unprivileged_userns': 1 }, true);
  assert.equal(permitted.start(['--no-sandbox', 'ok']).stdout, 'started: [ok]\n', 'the .deb can have a working AppArmor profile');
});

test('restricted hosts stop before the app starts, including when AppRun adds a switch', { skip: !posix }, (t) => {
  for (const said of [
    { 'sys/kernel/apparmor_restrict_unprivileged_userns': 1 }, // Ubuntu 24.04 and later
    { 'sys/kernel/unprivileged_userns_clone': 0 }, // older Debian
    { 'sys/user/max_user_namespaces': 0 },
  ]) {
    const { start, dir } = standIn(t, said);
    const debug = ['--inspect=0', '--remote-debugging-port=0'];
    const fixture = { ORKOSI_DESKTOP_USER_DATA: dir, HOME: path.join(dir, 'fixture-home') };
    for (const run of [
      start(['orkosi://open/x']),
      start(['--no-sandbox', 'x'], { CI: 'true', APPIMAGE: '/app' }),
      start([...debug, '--no-sandbox']),
      start(['--no-sandbox', ...debug], fixture),
      start(debug, fixture),
    ]) {
      assert.equal(run.status, 1, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(run.stderr, /sandbox.*\.deb.*orkosi\.com\/support/);
      assert.doesNotMatch(run.stderr, /sudo|chmod|--no-sandbox/);
    }
    assert.equal(start([], { ORKOSI_LAUNCH_SAYS: '1' }).stdout, 'blocked\n');
    const playwright = start([...debug, '--no-sandbox', '--lang=en-GB'], fixture);
    assert.equal(playwright.status, 0, playwright.stderr);
    assert.equal(playwright.stdout, 'started: [--inspect=0] [--remote-debugging-port=0] [--no-sandbox] [--lang=en-GB]\n');
    assert.match(playwright.stderr, /Playwright fixture/);
  }
});

test('the launcher is found through a link to it (the command in ~/.local/bin)', { skip: !posix }, (t) => {
  const { dir, app, base, proc } = standIn(t);
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.symlinkSync(path.join(app, 'orkosi'), path.join(bin, 'orkosi'));
  const run = spawnSync(path.join(bin, 'orkosi'), ['a b', '-no-sandbox'], { encoding: 'utf8', env: base });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, 'started: [a b]\n');
  fs.mkdirSync(path.join(proc, 'sys', 'kernel'), { recursive: true });
  fs.writeFileSync(path.join(proc, 'sys', 'kernel', 'apparmor_restrict_unprivileged_userns'), '1\n');
  const blocked = spawnSync(path.join(bin, 'orkosi'), ['a b'], { encoding: 'utf8', env: base });
  assert.equal(blocked.status, 1, blocked.stderr);
  assert.equal(blocked.stdout, '');
  assert.match(blocked.stderr, /sandbox/);
});

test('only the end-to-end fixtures request the restricted-host argument', async (t) => {
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'scripts', 'dev.mjs'), 'utf8'), /sandboxArgs|--no-sandbox/);
  const { sandboxArgs } = await import('../scripts/linux-sandbox.mjs');
  const { proc } = standIn(t, { 'sys/kernel/apparmor_restrict_unprivileged_userns': 1 });
  assert.deepEqual(sandboxArgs({ platform: 'linux', proc }), ['--no-sandbox']);
  assert.deepEqual(sandboxArgs({ platform: 'linux', proc: path.join(proc, 'nothing-here') }), []);
  assert.deepEqual(sandboxArgs({ platform: 'darwin', proc }), []);
  assert.deepEqual(sandboxArgs({ platform: 'win32', proc }), []);
});
