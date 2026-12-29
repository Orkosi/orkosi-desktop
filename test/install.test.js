'use strict';

/**
 * install.test.js — the one-command install (scripts/install.sh) and the files a release needs for it
 * (scripts/release-assets.mjs). The script is run for real against a folder that stands for one release
 * (ORKOSI_INSTALL_FROM), acting as Linux (ORKOSI_INSTALL_SYSTEM) so the same test runs on every computer, into
 * folders of the test's own. Nothing is downloaded and nothing outside the test's folder is touched.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const script = path.join(root, 'scripts', 'install.sh');
const posix = process.platform !== 'win32';
const windows = process.platform === 'win32';

/**
 * A folder that stands for a release with one Windows build in it (the archive the way `npm run dist -- win
 * --archive` packs it: one folder named after the version, Orkosi.exe inside), made by the real release-assets step.
 * Packed by the system's own tar, which writes a zip on Windows when the name ends in .zip.
 */
const windowsArch = process.arch === 'arm64' ? 'arm64' : 'x64';
async function standInWindowsRelease(t, { version = '9.9.9', arch = windowsArch } = {}) {
  const { prepare } = await import('../scripts/release-assets.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-install-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const release = path.join(dir, 'release');
  const inner = path.join(dir, 'build', `Orkosi-${version}-win-${arch}`);
  fs.mkdirSync(path.join(inner, 'resources'), { recursive: true });
  fs.mkdirSync(release);
  fs.writeFileSync(path.join(inner, 'Orkosi.exe'), 'stand-in orkosi');
  fs.writeFileSync(path.join(inner, 'resources', 'app.asar'), 'not a real archive');
  execFileSync(
    path.join(process.env.SystemRoot, 'System32', 'tar.exe'),
    ['-a', '-cf', path.join('release', `Orkosi-${version}-win-${arch}.zip`), '-C', 'build', path.basename(inner)],
    {
      cwd: dir,
    },
  );
  prepare({ release, version, scripts: path.join(root, 'scripts'), icon: path.join(root, 'build', 'icon.png'), allowMissing: true });
  fs.writeFileSync(path.join(release, 'VERSION'), `${version}\n`);
  return { dir, release, version };
}

/** One run of install.ps1 on this Windows computer, into folders under `home` (the Start menu folder among them). */
function installWindows(release, home, env = {}, args = []) {
  const appData = path.join(home, 'AppData', 'Roaming');
  fs.mkdirSync(path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'), { recursive: true });
  return spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', path.join(root, 'scripts', 'install.ps1'), ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      ORKOSI_INSTALL_FROM: release,
      ORKOSI_DIR: path.join(home, 'Programs', 'Orkosi'),
      ORKOSI_OPEN: 'no',
      APPDATA: appData,
      ...env,
    },
  });
}

/** A folder that stands for a release with one Linux build in it, made by the real release-assets step. */
async function standInRelease(t, { version = '9.9.9', arch = 'x64', launcher = false } = {}) {
  const { prepare } = await import('../scripts/release-assets.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-install-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const release = path.join(dir, 'release');
  const inner = path.join(dir, 'build', `Orkosi-${version}-linux-${arch}`);
  fs.mkdirSync(path.join(inner, 'resources'), { recursive: true });
  fs.mkdirSync(release);
  for (const name of ['locales', 'resources/pty-host']) fs.mkdirSync(path.join(inner, name));
  for (const name of ['resources.pak', 'icudtl.dat', 'resources/pty-host/pty-host.js']) fs.writeFileSync(path.join(inner, name), 'sample');
  fs.writeFileSync(path.join(inner, 'orkosi'), '#!/bin/sh\necho "stand-in orkosi"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(inner, 'resources', 'app.asar'), 'not a real archive');
  if (launcher) require('../scripts/after-pack.cjs').linuxLauncher(inner, 'orkosi');
  // (paths relative to the folder: a Windows path with its drive letter reads as a remote host to GNU tar)
  execFileSync('tar', ['-czf', path.join('release', `Orkosi-${version}-linux-${arch}.tar.gz`), '-C', 'build', path.basename(inner)], {
    cwd: dir,
  });
  const names = prepare({
    release,
    version,
    scripts: path.join(root, 'scripts'),
    icon: path.join(root, 'build', 'icon.png'),
    allowMissing: true,
  });
  fs.writeFileSync(path.join(release, 'VERSION'), `${version}\n`);
  return { dir, release, names, version };
}

/** One run of install.sh as a Linux computer, into folders under `home`. */
function install(release, home, args = [], env = {}) {
  return spawnSync('sh', [script, '--no-open', ...args], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      HOME: home,
      TMPDIR: os.tmpdir(),
      ORKOSI_INSTALL_FROM: release,
      ORKOSI_INSTALL_SYSTEM: 'Linux',
      ORKOSI_INSTALL_MACHINE: 'x86_64',
      ...env,
    },
  });
}

test('a release holds every installer under a name that never changes, the install scripts and their checksums', async (t) => {
  const { plan, namesOf, TARGETS } = await import('../scripts/release-assets.mjs');
  assert.deepEqual(
    TARGETS.map((target) => namesOf(target, '1.2.3').fixed),
    [
      'Orkosi-mac-arm64.dmg',
      'Orkosi-mac-x64.dmg',
      'Orkosi-win-x64.zip',
      'Orkosi-win-arm64.zip',
      'Orkosi-linux-x64.tar.gz',
      'Orkosi-linux-arm64.tar.gz',
    ],
  );
  const some = plan(['Orkosi-1.2.3-mac-arm64.dmg', 'Orkosi-1.2.2-mac-x64.dmg', 'notes.txt'], '1.2.3');
  assert.deepEqual(some.copies, [{ from: 'Orkosi-1.2.3-mac-arm64.dmg', to: 'Orkosi-mac-arm64.dmg' }]);
  assert.equal(some.missing.length, 5, 'a file of another version does not count');

  const { release, names } = await standInRelease(t);
  assert.deepEqual(names, [
    'Orkosi-9.9.9-linux-x64.tar.gz',
    'Orkosi-linux-x64.tar.gz',
    'install.sh',
    'install.ps1',
    'Orkosi-icon.png',
    'SHA256SUMS.txt',
  ]);
  const sums = fs.readFileSync(path.join(release, 'SHA256SUMS.txt'), 'utf8').trim().split('\n');
  assert.equal(sums.length, 5, 'one line per file, the checksum file itself left out');
  for (const line of sums) assert.match(line, /^[0-9a-f]{64} {2}\S+$/);
  assert.equal(sums[0].slice(0, 64), sums[1].slice(0, 64), 'the fixed name is the same file as the versioned one');
});

test('a release that lacks an installer is refused unless it is asked for in part', async () => {
  const { prepare } = await import('../scripts/release-assets.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-assets-test-'));
  try {
    assert.throws(
      () => prepare({ release: dir, version: '1.2.3', scripts: path.join(root, 'scripts'), icon: path.join(root, 'build', 'icon.png') }),
      /does not hold Orkosi-1\.2\.3-mac-arm64\.dmg/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('install.sh puts the app, its command and its menu entry in place, and takes them away again', { skip: !posix }, async (t) => {
  const { dir, release } = await standInRelease(t);
  const home = path.join(dir, 'home');
  fs.mkdirSync(home);
  const first = install(release, home);
  assert.equal(first.status, 0, first.stderr);
  const app = path.join(home, '.local', 'share', 'orkosi-desktop');
  assert.match(first.stdout, /Checked Orkosi-linux-x64\.tar\.gz against SHA256SUMS\.txt of 9\.9\.9/);
  assert.match(first.stdout, /Orkosi 9\.9\.9 is in /);
  assert.match(first.stdout, /sandbox.*\.deb.*orkosi\.com\/support/);
  assert.doesNotMatch(first.stdout, /--no-sandbox/);
  assert.equal(execFileSync(path.join(home, '.local', 'bin', 'orkosi'), { encoding: 'utf8' }).trim(), 'stand-in orkosi');
  assert.ok(fs.existsSync(path.join(app, 'resources', 'app.asar')), 'the folder of the archive is not kept as a level');
  const entry = fs.readFileSync(path.join(home, '.local', 'share', 'applications', 'orkosi.desktop'), 'utf8');
  assert.match(entry, /^Name=Orkosi$/m);
  assert.ok(entry.includes(`Exec="${path.join(app, 'orkosi')}" %U`));
  assert.ok(entry.includes(`Icon=${path.join(app, 'orkosi.png')}`));
  assert.match(entry, /^MimeType=x-scheme-handler\/orkosi;$/m);

  // again, over itself: a newer version takes the place of the one that is there
  assert.equal(install(release, home).status, 0);

  const gone = install(release, home, ['--uninstall']);
  assert.equal(gone.status, 0, gone.stderr);
  assert.ok(!fs.existsSync(app));
  assert.ok(!fs.existsSync(path.join(home, '.local', 'bin', 'orkosi')));
  assert.ok(!fs.existsSync(path.join(home, '.local', 'share', 'applications', 'orkosi.desktop')));
});

test(
  'install.ps1 puts the app and its Start menu entry in place, checks the download first, and refuses a folder that holds something else',
  { skip: !windows },
  async (t) => {
    const { dir, release } = await standInWindowsRelease(t);
    const home = path.join(dir, 'home');
    fs.mkdirSync(home);
    const first = installWindows(release, home);
    assert.equal(first.status, 0, `${first.stderr}\n${first.stdout}`);
    const app = path.join(home, 'Programs', 'Orkosi');
    assert.ok(first.stdout.includes(`Checked Orkosi-win-${windowsArch}.zip against SHA256SUMS.txt of 9.9.9`));
    assert.match(first.stdout, /Orkosi 9\.9\.9 is in /);
    assert.equal(
      fs.readFileSync(path.join(app, 'Orkosi.exe'), 'utf8'),
      'stand-in orkosi',
      'the folder of the archive is not kept as a level',
    );
    assert.ok(fs.existsSync(path.join(app, 'resources', 'app.asar')));
    assert.ok(fs.existsSync(path.join(home, 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Orkosi.lnk')));

    // again, over itself: a newer version takes the place of the one that is there
    assert.equal(installWindows(release, home).status, 0);

    // a folder that holds something else is never emptied
    const mine = path.join(dir, 'documents');
    fs.mkdirSync(mine);
    fs.writeFileSync(path.join(mine, 'thesis.txt'), 'years of work');
    const refused = installWindows(release, home, { ORKOSI_DIR: mine });
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr + refused.stdout, /holds something else/);
    assert.equal(fs.readFileSync(path.join(mine, 'thesis.txt'), 'utf8'), 'years of work');

    const ownFile = path.join(app, 'resources', 'notes.txt');
    fs.writeFileSync(ownFile, 'keep this');
    const remove = () => installWindows(release, home, {}, ['-Uninstall']);
    assert.notEqual(remove().status, 0, 'uninstall refuses an extra file');
    assert.notEqual(installWindows(release, home).status, 0, 'upgrade refuses an extra file');
    assert.equal(fs.readFileSync(ownFile, 'utf8'), 'keep this');
    fs.unlinkSync(ownFile);
    const removed = remove();
    assert.equal(removed.status, 0, removed.stderr);
    assert.ok(!fs.existsSync(app));
    assert.ok(!fs.existsSync(path.join(home, 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Orkosi.lnk')));

    // a download that does not match its checksum installs nothing
    fs.appendFileSync(path.join(release, `Orkosi-win-${windowsArch}.zip`), 'changed on the way');
    const bad = installWindows(release, home);
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr + bad.stdout, /does not match its checksum/);
    assert.ok(!fs.existsSync(app), 'nothing was put in place');
  },
);

test('a blocked Linux sandbox leaves an older installation and both shortcuts intact', { skip: !posix }, async (t) => {
  const prior = await standInRelease(t, { version: '0.16.0' });
  const { dir, release } = await standInRelease(t, { launcher: true });
  const home = path.join(dir, 'home');
  const app = path.join(home, '.local', 'share', 'orkosi-desktop');
  const command = path.join(home, '.local', 'bin', 'orkosi');
  const menu = path.join(home, '.local', 'share', 'applications', 'orkosi.desktop');
  const proc = path.join(dir, 'proc');
  const limit = path.join(proc, 'sys', 'user', 'max_user_namespaces');
  fs.mkdirSync(path.dirname(limit), { recursive: true });
  fs.writeFileSync(limit, '0\n');
  const env = { ORKOSI_LAUNCH_PROC: proc };
  const clean = install(release, home, ['--open'], env);
  assert.equal(clean.status, 1, clean.stderr);
  assert.match(clean.stderr, /sandbox.*\.deb/);
  assert.ok(!fs.existsSync(command));
  const staged = install(release, path.join(dir, 'staging'), ['--no-open'], env);
  assert.equal(staged.status, 0, staged.stderr);
  assert.match(staged.stdout, /blocks the Orkosi sandbox/);
  assert.doesNotMatch(staged.stdout, /Start it with/);
  assert.equal(install(prior.release, home, [], env).status, 0);
  const old = [command, menu].map((file) => fs.readFileSync(file, 'utf8'));
  for (const flags of [['--open'], ['--no-open']]) {
    const blocked = install(release, home, flags, env);
    assert.equal(blocked.status, 1, blocked.stderr);
    assert.match(blocked.stderr, /sandbox.*\.deb/);
    assert.doesNotMatch(blocked.stdout, /Orkosi 9\.9\.9 is in/);
    assert.deepEqual(
      [command, menu].map((file) => fs.readFileSync(file, 'utf8')),
      old,
    );
    assert.equal(fs.readlinkSync(command), path.join(app, 'orkosi'));
    assert.equal(fs.existsSync(path.join(app, 'orkosi-bin')), false);
  }
  fs.writeFileSync(limit, '100\n');
  const upgrade = install(release, home, [], env);
  assert.equal(upgrade.status, 0, upgrade.stderr);
  assert.ok(fs.existsSync(path.join(app, 'orkosi-bin')));
});

test('install.sh installs nothing when the download does not match its checksum', { skip: !posix }, async (t) => {
  const { dir, release } = await standInRelease(t);
  const home = path.join(dir, 'home');
  fs.mkdirSync(home);
  fs.appendFileSync(path.join(release, 'Orkosi-linux-x64.tar.gz'), 'changed on the way');
  const run = install(release, home);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /does not match its checksum/);
  assert.ok(!fs.existsSync(path.join(home, '.local', 'share', 'orkosi-desktop')), 'nothing was put in place');

  // and a checksum file that does not name the file cannot vouch for it
  fs.writeFileSync(path.join(release, 'SHA256SUMS.txt'), '');
  assert.match(install(release, home).stderr, /does not name Orkosi-linux-x64\.tar\.gz/);
});

test('install.sh never empties a folder that holds something else', { skip: !posix }, async (t) => {
  const { dir, release } = await standInRelease(t);
  const home = path.join(dir, 'home');
  const mine = path.join(dir, 'documents');
  fs.mkdirSync(home);
  fs.mkdirSync(mine);
  fs.writeFileSync(path.join(mine, 'thesis.txt'), 'years of work');
  for (const args of [
    ['--dir', mine],
    ['--dir', mine, '--uninstall'],
  ]) {
    const run = install(release, home, args);
    assert.equal(run.status, 1, `${args.join(' ')} must be refused`);
    assert.equal(fs.readFileSync(path.join(mine, 'thesis.txt'), 'utf8'), 'years of work');
  }
});

test('install.sh names the file of the computer it runs on, and says no where there is no build', { skip: !posix }, async (t) => {
  const { dir, release } = await standInRelease(t);
  const home = path.join(dir, 'home');
  fs.mkdirSync(home);
  const dry = (system, machine) =>
    install(release, home, ['--dry-run', '--dir', path.join(dir, 'apps')], {
      ORKOSI_INSTALL_SYSTEM: system,
      ORKOSI_INSTALL_MACHINE: machine,
    });
  assert.match(dry('Darwin', 'arm64').stdout, /Orkosi-mac-arm64\.dmg of Orkosi 9\.9\.9/);
  assert.match(dry('Darwin', 'x86_64').stdout, /Orkosi-mac-x64\.dmg/);
  assert.match(dry('Linux', 'aarch64').stdout, /Orkosi-linux-arm64\.tar\.gz/);
  assert.match(dry('Linux', 'x86_64').stdout, /Orkosi-linux-x64\.tar\.gz/);
  assert.ok(!fs.existsSync(path.join(dir, 'apps')), 'a dry run makes nothing');
  assert.match(dry('MINGW64_NT', 'x86_64').stderr, /install\.ps1/);
  assert.match(dry('Linux', 'riscv64').stderr, /no build for a riscv64 processor/);
  assert.match(install(release, home, ['--version', 'newest']).stderr, /is not a version/);
});

test('Linux rejects a command directory, links and mixed installations without removing other files', { skip: !posix }, async (t) => {
  const { dir, release } = await standInRelease(t);
  const home = path.join(dir, 'home');
  const app = path.join(home, '.local', 'share', 'orkosi-desktop');
  const bin = path.join(home, '.local', 'bin');
  assert.equal(install(release, home).status, 0);
  const link = path.join(home, 'other');
  fs.symlinkSync(app, link);
  for (const name of [bin, app, path.join(app, 'resources')]) fs.writeFileSync(path.join(name, 'notes'), 'mine');
  for (const destination of [bin, app, link + '/']) {
    for (const flags of [[], ['--uninstall']]) {
      const result = install(release, home, ['--dir', destination, ...flags]);
      assert.equal(result.status, 1, result.stderr);
      for (const name of [bin, app, path.join(app, 'resources')]) assert.equal(fs.readFileSync(path.join(name, 'notes'), 'utf8'), 'mine');
    }
  }
  fs.unlinkSync(path.join(app, 'notes'));
  assert.equal(install(release, home).status, 1, 'an extra file inside resources also blocks replacement');
  fs.unlinkSync(path.join(app, 'resources', 'notes'));
  fs.unlinkSync(path.join(bin, 'orkosi'));
  fs.symlinkSync(path.join(bin, 'notes'), path.join(bin, 'orkosi'));
  assert.equal(install(release, home).status, 1);
  assert.equal(install(release, home, ['--uninstall']).status, 0);
  assert.equal(fs.readFileSync(path.join(bin, 'orkosi'), 'utf8'), 'mine');
});

test('Linux keeps command and menu folders separate and protects extra files inside legacy builds', { skip: !posix }, async (t) => {
  const { dir, release } = await standInRelease(t);
  const home = path.join(dir, 'home');
  const app = path.join(home, '.local', 'share', 'orkosi-desktop');
  for (const name of ['bin', 'share/applications']) {
    const shared = path.join(home, '.local', name);
    assert.equal(install(release, home, ['--dir', shared]).status, 1);
    assert.ok(!fs.existsSync(shared));
  }
  assert.equal(install(release, home).status, 0);
  fs.unlinkSync(path.join(app, '.orkosi-install'));
  assert.match(install(release, home, ['--uninstall']).stderr, /Upgrade first/);
  const note = path.join(app, 'resources', 'pty-host', '.notes');
  fs.writeFileSync(note, 'mine');
  for (const flags of [[], ['--uninstall']]) {
    assert.equal(install(release, home, flags).status, 1);
    assert.equal(fs.readFileSync(note, 'utf8'), 'mine');
  }
  fs.unlinkSync(note);
  assert.equal(install(release, home).status, 0);
  assert.ok(fs.existsSync(path.join(app, '.orkosi-install')));
});
