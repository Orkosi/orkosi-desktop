// The Linux launcher (build/linux-launcher.sh) and what puts it into a build (scripts/after-pack.cjs): on a system
// that does not let an unpacked program build its sandbox, the app still starts, and says how to turn the sandbox on.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { linuxLauncher } = require('../scripts/after-pack.cjs');

const posix = process.platform !== 'win32';
const root = path.resolve(__dirname, '..');

/** An unpacked Linux build with a stand-in program that says how it was started, and a stand-in for /proc. */
function standIn(t, said = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-launcher-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const app = path.join(dir, 'app');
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
  linuxLauncher(app, 'orkosi');
  const start = (args = [], env = {}) =>
    spawnSync(path.join(app, 'orkosi'), args, { encoding: 'utf8', env: { ...process.env, ORKOSI_LAUNCH_PROC: proc, ...env } });
  return { dir, app, proc, start };
}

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
  }
});

test('where the system does not let it, the app starts without the sandbox and says how to turn it on', { skip: !posix }, (t) => {
  for (const said of [
    { 'sys/kernel/apparmor_restrict_unprivileged_userns': 1 }, // Ubuntu 24.04 and later
    { 'sys/kernel/unprivileged_userns_clone': 0 }, // older Debian
    { 'sys/user/max_user_namespaces': 0 },
  ]) {
    const { start, app } = standIn(t, said);
    const run = start(['orkosi://open/x']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, 'started: [--no-sandbox] [orkosi://open/x]\n');
    assert.match(run.stderr, /starts without it/);
    assert.ok(run.stderr.includes(`sudo chown root:root "${fs.realpathSync(app)}/chrome-sandbox"`), run.stderr);
    assert.match(run.stderr, /chmod 4755/);
    assert.equal(start([], { ORKOSI_LAUNCH_SAYS: '1' }).stdout, 'no-sandbox\n');
    // a person who already asked for it is not told, and the flag is not doubled
    const asked = start(['--no-sandbox', 'x']);
    assert.equal(asked.stdout, 'started: [--no-sandbox] [x]\n');
    assert.equal(asked.stderr, '');
  }
});

test('the launcher is found through a link to it (the command in ~/.local/bin)', { skip: !posix }, (t) => {
  const { dir, app, proc } = standIn(t, { 'sys/kernel/apparmor_restrict_unprivileged_userns': 1 });
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.symlinkSync(path.join(app, 'orkosi'), path.join(bin, 'orkosi'));
  const run = spawnSync(path.join(bin, 'orkosi'), ['a b'], { encoding: 'utf8', env: { ...process.env, ORKOSI_LAUNCH_PROC: proc } });
  assert.equal(run.stdout, 'started: [--no-sandbox] [a b]\n');
});

test('a checkout starts Electron the same way (npm run dev, the end-to-end runs)', async (t) => {
  const { sandboxArgs } = await import('../scripts/linux-sandbox.mjs');
  const { proc } = standIn(t, { 'sys/kernel/apparmor_restrict_unprivileged_userns': 1 });
  assert.deepEqual(sandboxArgs({ platform: 'linux', proc }), ['--no-sandbox']);
  assert.deepEqual(sandboxArgs({ platform: 'linux', proc: path.join(proc, 'nothing-here') }), []);
  assert.deepEqual(sandboxArgs({ platform: 'darwin', proc }), []);
  assert.deepEqual(sandboxArgs({ platform: 'win32', proc }), []);
});
