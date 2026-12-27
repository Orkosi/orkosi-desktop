'use strict';

/**
 * release-kinds.test.js — a release that holds the installers GitHub's runners make (the Windows .exe, the Linux
 * .AppImage and .deb) beside the six archives every link depends on (scripts/release-assets.mjs). A folder that
 * stands for such a release is made here, with the real release-assets step over it, and install.sh is then run
 * for real against it acting as a Linux computer: the one-command install keeps to the archive and finds its line
 * among the new files. Nothing is downloaded and nothing outside the test's folder is touched.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const posix = process.platform !== 'win32';

const SIX = [
  'Orkosi-mac-arm64.dmg',
  'Orkosi-mac-x64.dmg',
  'Orkosi-win-x64.zip',
  'Orkosi-win-arm64.zip',
  'Orkosi-linux-x64.tar.gz',
  'Orkosi-linux-arm64.tar.gz',
];
const INSTALLERS_FIXED = [
  'Orkosi-win-x64.exe',
  'Orkosi-win-arm64.exe',
  'Orkosi-linux-x64.AppImage',
  'Orkosi-linux-arm64.AppImage',
  'Orkosi-linux-x64.deb',
  'Orkosi-linux-arm64.deb',
];

/** A folder that stands for a complete release: a real Linux x64 archive, every other file a few bytes. */
async function completeRelease(t, version = '9.9.9') {
  const { ALL, namesOf, prepare } = await import('../scripts/release-assets.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-kinds-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const release = path.join(dir, 'release');
  fs.mkdirSync(release);
  const inner = path.join(dir, 'build', `Orkosi-${version}-linux-x64`);
  fs.mkdirSync(path.join(inner, 'resources', 'pty-host'), { recursive: true });
  fs.mkdirSync(path.join(inner, 'locales'));
  for (const name of ['resources.pak', 'icudtl.dat', 'resources/pty-host/pty-host.js']) fs.writeFileSync(path.join(inner, name), 'sample');
  fs.writeFileSync(path.join(inner, 'orkosi'), '#!/bin/sh\necho "stand-in orkosi"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(inner, 'resources', 'app.asar'), 'not a real archive');
  execFileSync(posix ? 'tar' : path.join(process.env.SystemRoot, 'System32', 'tar.exe'), [
    '-czf',
    path.join(release, `Orkosi-${version}-linux-x64.tar.gz`),
    '-C',
    path.join(dir, 'build'),
    path.basename(inner),
  ]);
  for (const target of ALL) {
    const { versioned } = namesOf(target, version);
    if (!fs.existsSync(path.join(release, versioned))) fs.writeFileSync(path.join(release, versioned), `stand-in ${versioned}`);
  }
  for (const arch of ['arm64', 'x64']) fs.writeFileSync(path.join(release, `Orkosi-${version}-mac-${arch}.zip`), arch);
  const names = prepare({
    release,
    version,
    scripts: path.join(root, 'scripts'),
    icon: path.join(root, 'build', 'icon.png'),
    complete: true,
  });
  fs.writeFileSync(path.join(release, 'VERSION'), `${version}\n`);
  return { dir, release, names, version };
}

/** One run of install.sh as a Linux computer, into folders under `home`. */
function install(release, home, args = [], env = {}) {
  return spawnSync('sh', [path.join(root, 'scripts', 'install.sh'), '--no-open', ...args], {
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

test('the six fixed names every link depends on are unchanged, and the installers get fixed names of the same shape', async () => {
  const { TARGETS, INSTALLERS, ALL, namesOf } = await import('../scripts/release-assets.mjs');
  assert.deepEqual(
    TARGETS.map((t) => namesOf(t, '1.2.3').fixed),
    SIX,
    'the download page of orkosi.com, the README and the install scripts use these names',
  );
  assert.deepEqual(
    INSTALLERS.map((t) => namesOf(t, '1.2.3').fixed),
    INSTALLERS_FIXED,
  );
  assert.equal(ALL.length, 12);
  for (const target of ALL) {
    const { versioned, fixed } = namesOf(target, '1.2.3');
    assert.match(versioned, /^Orkosi-1\.2\.3-(mac|win|linux)-(arm64|x64)\.(dmg|zip|tar\.gz|exe|AppImage|deb)$/);
    assert.equal(versioned.replace('-1.2.3', ''), fixed);
  }
});

test('one name scheme: the Linux processor as electron-builder writes it becomes the word every other file uses', async () => {
  const { normalName } = await import('../scripts/release-assets.mjs');
  assert.equal(normalName('Orkosi-1.2.3-linux-amd64.deb'), 'Orkosi-1.2.3-linux-x64.deb');
  assert.equal(normalName('Orkosi-1.2.3-linux-x86_64.AppImage'), 'Orkosi-1.2.3-linux-x64.AppImage');
  assert.equal(normalName('Orkosi-1.2.3-linux-aarch64.AppImage'), 'Orkosi-1.2.3-linux-arm64.AppImage');
  assert.equal(normalName('Orkosi-1.2.3-linux-arm64.deb'), 'Orkosi-1.2.3-linux-arm64.deb');
  assert.equal(normalName('Orkosi-1.2.3-win-x64.exe'), 'Orkosi-1.2.3-win-x64.exe', 'other systems are left alone');
  assert.equal(normalName('Orkosi-1.2.3-linux-x64.tar.gz'), 'Orkosi-1.2.3-linux-x64.tar.gz');
});

test('a release built on a Mac may lack the installers; one built by the runners (--complete) may not', async () => {
  const { plan, ALL, INSTALLERS, namesOf } = await import('../scripts/release-assets.mjs');
  const archives = SIX.map((fixed) => fixed.replace('Orkosi-', 'Orkosi-1.2.3-'));
  const onMac = plan(archives, '1.2.3');
  assert.equal(onMac.copies.length, 6);
  assert.deepEqual(onMac.missing, []);
  assert.deepEqual(
    onMac.absent,
    INSTALLERS.map((t) => namesOf(t, '1.2.3').versioned),
    'said, not refused',
  );
  const onRunners = plan(archives, '1.2.3', { complete: true });
  assert.equal(onRunners.missing.length, 6, 'every installer kind is required');
  assert.match(onRunners.missing.join(' '), /Orkosi-1\.2\.3-win-x64\.exe/);
  assert.match(onRunners.missing.join(' '), /Orkosi-1\.2\.3-linux-arm64\.deb/);
  const whole = plan(
    ALL.map((t) => namesOf(t, '1.2.3').versioned),
    '1.2.3',
    { complete: true },
  );
  assert.deepEqual([whole.copies.length, whole.missing, whole.absent], [12, [], []]);
  // a complete release is never refused when an installer is there and an archive is not
  const noArchive = plan(['Orkosi-1.2.3-win-x64.exe'], '1.2.3', { complete: true });
  assert.ok(noArchive.missing.includes('Orkosi-1.2.3-win-x64.zip'), 'the archive stays required: the install scripts use it');
});

test('a complete release holds every file twice, the scripts, the icon and one checksum line each', async (t) => {
  const { release, names } = await completeRelease(t);
  const feeds = ['latest-mac.yml', 'latest.yml', 'latest-linux.yml', 'latest-linux-arm64.yml'];
  const updates = ['Orkosi-9.9.9-mac-arm64.zip', 'Orkosi-9.9.9-mac-x64.zip'];
  assert.equal(names.length, 12 * 2 + 3 + feeds.length + updates.length + 1);
  for (const file of [...feeds, ...updates]) assert.ok(names.includes(file), file);
  assert.deepEqual(names.slice(0, 2), ['Orkosi-9.9.9-mac-arm64.dmg', 'Orkosi-mac-arm64.dmg'], 'the archives first');
  assert.ok(
    names.includes('Orkosi-win-x64.exe') && names.includes('Orkosi-linux-arm64.deb') && names.includes('Orkosi-linux-x64.AppImage'),
  );
  const sums = fs.readFileSync(path.join(release, 'SHA256SUMS.txt'), 'utf8').trim().split('\n');
  assert.equal(sums.length, 12 * 2 + 3 + feeds.length + updates.length);
  for (const name of names.slice(0, -1))
    assert.ok(
      sums.some((line) => line.endsWith('  ' + name)),
      name,
    );
  for (const line of sums) assert.match(line, /^[0-9a-f]{64} {2}\S+$/);
  const of = (name) => sums.find((l) => l.endsWith(`  ${name}`)).slice(0, 64);
  assert.equal(of('Orkosi-9.9.9-win-x64.exe'), of('Orkosi-win-x64.exe'), 'the fixed name is the same file');
  assert.notEqual(of('Orkosi-win-x64.exe'), of('Orkosi-win-x64.zip'), 'the installer and the archive are two files');
  fs.rmSync(path.join(release, updates[0]));
  const assets = await import('../scripts/release-assets.mjs');
  assert.throws(() => assets.prepare({ release, version: '9.9.9', complete: true }), /Missing update archives: Orkosi-9.9.9-mac-arm64.zip/);
  // the refusal when a runner's job failed: one installer kind is not there
  fs.rmSync(path.join(release, 'Orkosi-9.9.9-linux-arm64.AppImage'));
  const { prepare } = await import('../scripts/release-assets.mjs');
  assert.throws(
    () =>
      prepare({
        release,
        version: '9.9.9',
        scripts: path.join(root, 'scripts'),
        icon: path.join(root, 'build', 'icon.png'),
        complete: true,
      }),
    /does not hold Orkosi-9\.9\.9-linux-arm64\.AppImage/,
  );
});

test('install.sh keeps to the archive and finds its line among the installer files', { skip: !posix }, async (t) => {
  const { release } = await completeRelease(t);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-kinds-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dry = install(release, home, ['--dry-run']);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(
    dry.stdout,
    /Orkosi-linux-x64\.tar\.gz of Orkosi 9\.9\.9/,
    'not the .deb, not the AppImage: the script puts the app in the home folder',
  );
  const run = install(release, home);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Orkosi 9\.9\.9 is in /);
  assert.equal(execFileSync(path.join(home, '.local', 'bin', 'orkosi'), { encoding: 'utf8' }).trim(), 'stand-in orkosi');
  const app = path.join(home, '.local', 'share', 'orkosi-desktop');
  assert.ok(!fs.existsSync(path.join(app, 'Orkosi-linux-x64.deb')), 'no installer file came along');
  // a Windows or a Mac computer keeps to its archive or disk image too
  const as = (system, machine) =>
    install(release, home, ['--dry-run', '--dir', path.join(home, 'apps')], {
      ORKOSI_INSTALL_SYSTEM: system,
      ORKOSI_INSTALL_MACHINE: machine,
    });
  assert.match(as('Darwin', 'arm64').stdout, /Orkosi-mac-arm64\.dmg/);
  assert.match(as('Linux', 'aarch64').stdout, /Orkosi-linux-arm64\.tar\.gz/);
});
