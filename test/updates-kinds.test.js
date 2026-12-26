'use strict';

/**
 * updates-kinds.test.js — which file of a release the app offers once a release holds an installer AND the archive
 * for one computer, each under two names (src/main/updates.js): the installer on Windows, the disk image on a Mac,
 * and on Linux the kind this copy was installed as, so a new version never sits beside the old one.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { releaseOf, installLineOf, installedAs, kindsFor, createUpdates, REPO } = require('../src/main/updates');

const ENDS = [
  'mac-arm64.dmg',
  'mac-x64.dmg',
  'win-x64.zip',
  'win-arm64.zip',
  'linux-x64.tar.gz',
  'linux-arm64.tar.gz',
  'win-x64.exe',
  'win-arm64.exe',
  'linux-x64.AppImage',
  'linux-arm64.AppImage',
  'linux-x64.deb',
  'linux-arm64.deb',
];
/** A release as the runners publish it: twelve files, each under its name with the version and its fixed name. */
const complete = (version, ends = ENDS) => ({
  tag_name: `v${version}`,
  html_url: `${REPO}/releases/tag/v${version}`,
  assets: ends.flatMap((end) =>
    [`Orkosi-${end}`, `Orkosi-${version}-${end}`].map((name) => ({
      name,
      browser_download_url: `${REPO}/releases/download/v${version}/${name}`,
    })),
  ),
});
const here = (platform, arch, installed = null) => ({ version: '0.15.3', platform, arch, installed });
const offered = (platform, arch, installed, release = complete('0.16.0')) => releaseOf(release, here(platform, arch, installed));

test('the kinds a computer is offered, best first', () => {
  assert.deepEqual(kindsFor('win32'), ['exe', 'zip']);
  assert.deepEqual(kindsFor('darwin'), ['dmg', 'zip']);
  assert.deepEqual(kindsFor('linux', null), ['tar.gz', 'AppImage', 'deb']);
  assert.deepEqual(kindsFor('linux', 'appimage'), ['AppImage', 'tar.gz', 'deb']);
  assert.deepEqual(kindsFor('linux', 'deb'), ['deb', 'tar.gz', 'AppImage']);
  assert.deepEqual(kindsFor('freebsd'), []);
});

test('Windows is offered the installer, with the name that carries the version', () => {
  const win = offered('win32', 'x64');
  assert.equal(win.file, 'Orkosi-0.16.0-win-x64.exe');
  assert.equal(win.download, `${REPO}/releases/download/v0.16.0/Orkosi-0.16.0-win-x64.exe`);
  assert.equal(win.kind, 'installer');
  assert.match(win.how, /Download the installer and open it/);
  assert.equal(offered('win32', 'arm64').file, 'Orkosi-0.16.0-win-arm64.exe');
  assert.equal(installLineOf('win32'), `irm ${REPO}/releases/latest/download/install.ps1 | iex`, 'the one-command install still works too');
  // a release made before the installers: the archive, as before
  const old = offered('win32', 'x64', null, complete('0.16.0', ENDS.slice(0, 6)));
  assert.deepEqual([old.file, old.kind, old.how], ['Orkosi-0.16.0-win-x64.zip', 'archive', null]);
});

test('a Mac is offered the disk image; the order of the files on the page does not matter', () => {
  const mac = offered('darwin', 'arm64');
  assert.deepEqual([mac.file, mac.kind, mac.how], ['Orkosi-0.16.0-mac-arm64.dmg', 'installer', null]);
  const shuffled = complete('0.16.0');
  shuffled.assets.reverse();
  assert.equal(offered('darwin', 'x64', null, shuffled).file, 'Orkosi-0.16.0-mac-x64.dmg');
  // only the fixed names on the page: that one is taken
  const fixedOnly = { ...complete('0.16.0'), assets: complete('0.16.0').assets.filter((a) => !a.name.includes('0.16.0')) };
  assert.equal(offered('darwin', 'arm64', null, fixedOnly).file, 'Orkosi-mac-arm64.dmg');
});

test('Linux is offered the kind it was installed as, and the one-line install only when that is the way', () => {
  const archive = offered('linux', 'x64', null);
  assert.deepEqual([archive.file, archive.kind, archive.how], ['Orkosi-0.16.0-linux-x64.tar.gz', 'archive', null]);
  assert.equal(installLineOf('linux', null), `curl -fsSL ${REPO}/releases/latest/download/install.sh | sh`);

  const deb = offered('linux', 'arm64', 'deb');
  assert.equal(deb.file, 'Orkosi-0.16.0-linux-arm64.deb');
  assert.equal(deb.kind, 'installer');
  assert.equal(deb.how, 'Download the package and open it, or install it with: sudo apt install ./Orkosi-0.16.0-linux-arm64.deb');
  assert.equal(installLineOf('linux', 'deb'), null, 'the line would put a second copy in the home folder');

  const appImage = offered('linux', 'x64', 'appimage');
  assert.deepEqual([appImage.file, appImage.kind], ['Orkosi-0.16.0-linux-x64.AppImage', 'installer']);
  assert.match(appImage.how, /use it in place of the one you have/);
  assert.equal(installLineOf('linux', 'appimage'), null);

  // a release without that kind falls back to the archive rather than saying nothing
  const archivesOnly = complete('0.16.0', ENDS.slice(0, 6));
  assert.equal(offered('linux', 'x64', 'deb', archivesOnly).file, 'Orkosi-0.16.0-linux-x64.tar.gz');
  // no file for this computer at all: the page is what opens
  assert.equal(offered('linux', 'x64', null, complete('0.16.0', ['mac-arm64.dmg'])).file, null);
});

test('how this copy was installed is read from what the system says, on Linux only', () => {
  assert.equal(installedAs('linux', { APPIMAGE: '/home/me/Orkosi.AppImage' }, '/tmp/.mount_x/orkosi'), 'appimage');
  assert.equal(installedAs('linux', {}, '/opt/Orkosi/orkosi-bin'), 'deb');
  assert.equal(installedAs('linux', {}, '/home/me/.local/share/orkosi-desktop/orkosi-bin'), null);
  assert.equal(installedAs('darwin', { APPIMAGE: 'x' }, '/opt/Orkosi'), null);
  assert.equal(installedAs('win32', {}, 'C:\\opt\\Orkosi.exe'), null);
});

test('what Settings is told carries the kind and the words, and the line is left out for a .deb copy', async () => {
  const updates = createUpdates({
    get: async () => complete('0.16.0'),
    version: '0.15.3',
    platform: 'linux',
    arch: 'x64',
    installed: 'deb',
    wanted: () => true,
    emit: () => {},
    feed: 'https://feed.test/latest',
    timers: { set: () => ({ unref() {} }), clear: () => {} },
  });
  await updates.check();
  const state = updates.state();
  assert.equal(state.install, null);
  assert.equal(state.found.file, 'Orkosi-0.16.0-linux-x64.deb');
  assert.equal(state.found.kind, 'installer');
  assert.match(state.found.how, /sudo apt install/);
});
