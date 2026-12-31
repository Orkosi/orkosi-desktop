'use strict';

/**
 * self-update.test.js — the app putting a newer version of itself in place (src/main/self-update.js), without
 * Electron: which copies can and what the others say, the feed file electron-updater reads, and the download as
 * Settings sees it (progress, downloaded, a refused checksum, the network gone, a stop, the restart), driven through
 * a stand-in of electron-updater's updater.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { abilityOf, signedOf, bundleOf, feedConfig, problemOf, createSelfUpdate, WHY, PROBLEM } = require('../src/main/self-update');

const ADHOC = `Executable=/Applications/Orkosi.app/Contents/MacOS/Orkosi
Identifier=com.orkosi.desktop
Format=app bundle with Mach-O thin (arm64)
CodeDirectory v=20400 size=695 flags=0x2(adhoc) hashes=11+7 location=embedded
Signature=adhoc
Info.plist entries=32
`;
const DEVELOPER_ID = `Executable=/Applications/Orkosi.app/Contents/MacOS/Orkosi
Identifier=com.orkosi.desktop
Format=app bundle with Mach-O thin (arm64)
CodeDirectory v=20500 size=695 flags=0x10000(runtime) hashes=11+7 location=embedded
Signature size=8980
Authority=Developer ID Application: Orkosi Lda (AB12CD34EF)
Authority=Developer ID Certification Authority
Authority=Apple Root CA
Timestamp=26 Dec 2026 at 10:00:00
`;

test('a Mac copy can update itself only when its seal names a Developer ID', async () => {
  assert.equal(signedOf(DEVELOPER_ID), true);
  assert.equal(signedOf(ADHOC), false);
  assert.equal(signedOf(''), false);
  assert.equal(signedOf('Authority=Apple Development: Someone (AB12CD34EF)'), false, 'a development certificate is not a Developer ID');
  assert.equal(bundleOf('/Applications/Orkosi.app/Contents/MacOS/Orkosi'), '/Applications/Orkosi.app');
  const asked = [];
  const mac = (text) =>
    abilityOf({ platform: 'darwin', exe: '/Applications/Orkosi.app/Contents/MacOS/Orkosi', codesign: async (b) => (asked.push(b), text) });
  assert.deepEqual(await mac(DEVELOPER_ID), { able: true, why: null, kind: 'mac', feed: null });
  assert.deepEqual(await mac(ADHOC), { able: false, why: WHY.darwin, kind: 'mac', feed: null });
  assert.deepEqual(asked, ['/Applications/Orkosi.app', '/Applications/Orkosi.app'], 'the bundle is what codesign reads');
  assert.match(WHY.darwin, /Developer ID/);
});

test('a Windows copy can when the installer put it there; a Linux copy when it is the AppImage', async () => {
  const exe = 'C:\\Users\\me\\AppData\\Local\\Programs\\Orkosi\\Orkosi.exe';
  const win = (names) => abilityOf({ platform: 'win32', exe, exists: (file) => names.some((n) => file.endsWith(n)) });
  assert.deepEqual(await win(['Uninstall Orkosi.exe']), { able: true, why: null, kind: 'nsis', feed: null });
  assert.deepEqual(await win([]), { able: false, why: WHY.win32, kind: 'nsis', feed: null });
  assert.match(WHY.win32, /installer/);
  const linux = (env) => abilityOf({ platform: 'linux', exe: '/home/me/.local/share/orkosi-desktop/orkosi', env });
  assert.deepEqual(await linux({ APPIMAGE: '/home/me/Orkosi.AppImage' }), { able: true, why: null, kind: 'appimage', feed: null });
  assert.deepEqual(await linux({}), { able: false, why: WHY.linux, kind: 'appimage', feed: null });
  assert.match(WHY.linux, /AppImage/);
  assert.deepEqual(await abilityOf({ platform: 'sunos', exe: '/x' }), { able: false, why: WHY.other, kind: null, feed: null });
  // a test run: a stand-in feed, driven with the kind it names, on any computer
  const env = { ORKOSI_DESKTOP_UPDATE_SELF_FEED: 'http://127.0.0.1:1/feed/', ORKOSI_DESKTOP_UPDATE_SELF_KIND: 'nsis' };
  assert.deepEqual(await abilityOf({ platform: 'darwin', exe: '/x', env, codesign: async () => ADHOC }), {
    able: true,
    why: null,
    kind: 'nsis',
    feed: 'http://127.0.0.1:1/feed/',
  });
  assert.equal((await abilityOf({ platform: 'darwin', exe: '/x', env: { ...env, ORKOSI_DESKTOP_UPDATE_SELF_KIND: 'odd' } })).kind, null);
});

test('the feed file: the app’s own release page, or the stand-in of a test run', () => {
  assert.equal(feedConfig(), 'provider: github\nowner: Orkosi\nrepo: orkosi-desktop\nupdaterCacheDirName: orkosi-desktop-updater\n');
  assert.equal(
    feedConfig({ feed: 'http://127.0.0.1:1/feed/', cacheDir: 'orkosi-test' }),
    'provider: generic\nurl: http://127.0.0.1:1/feed/\nupdaterCacheDirName: orkosi-test\n',
  );
});

test('the Windows publisher is pinned for the real updater and a local test feed', () => {
  const { parse } = require('yaml');
  const publisherName = 'Orkosi, Lda';
  for (const feed of [null, 'http://127.0.0.1:1/feed/']) {
    assert.deepEqual(parse(feedConfig({ publisherName, feed })).publisherName, [publisherName]);
  }
});

test('what went wrong is said in plain words, never as a code', () => {
  const code = (c, message) => Object.assign(new Error(message), { code: c });
  assert.equal(problemOf(code('ERR_CHECKSUM_MISMATCH', 'sha512 checksum mismatch, expected abc, got def')), PROBLEM.checksum);
  assert.equal(problemOf(new Error('sha512 checksum mismatch, expected abc, got def')), PROBLEM.checksum);
  assert.equal(
    problemOf(code('ERR_UPDATER_INVALID_SIGNATURE', 'New version 1.0.0 is not signed by the application owner: x')),
    PROBLEM.signature,
  );
  assert.equal(problemOf(code('ERR_UPDATER_CHANNEL_FILE_NOT_FOUND', 'Cannot find channel "latest.yml" update info')), PROBLEM.noFile);
  assert.equal(problemOf(code('ERR_UPDATER_NO_FILES_PROVIDED', 'No files provided')), PROBLEM.noFile);
  assert.equal(problemOf(new Error('net::ERR_INTERNET_DISCONNECTED')), PROBLEM.offline);
  assert.equal(problemOf(code('ECONNRESET', 'socket hang up')), PROBLEM.offline);
  assert.equal(problemOf(null), PROBLEM.offline);
  for (const words of Object.values(PROBLEM)) assert.equal(/ERR_|net::|\b\d{3}\b|sha512/.test(words), false, words);
});

/** A stand-in of electron-updater's updater: the feed it answers, the download it plays. */
function fakeUpdater({ version = '99.1.0', available = true } = {}) {
  const updater = new EventEmitter();
  updater.calls = [];
  updater.token = { cancelled: false, cancel: () => (updater.token.cancelled = true) };
  updater.checkForUpdates = async () => {
    updater.calls.push('check');
    return { isUpdateAvailable: available, updateInfo: available ? { version } : null, cancellationToken: updater.token };
  };
  updater.play = null; // what the download does, set by the test
  updater.downloadUpdate = async (token) => {
    updater.calls.push(`download:${token === updater.token}`);
    return updater.play(token);
  };
  updater.quitAndInstall = (...args) => updater.calls.push(`install:${args.join(',')}`);
  return updater;
}
const tick = () => new Promise((r) => setImmediate(r));

test('the download as Settings sees it: progress, downloaded, the restart', async () => {
  const said = [];
  const updater = fakeUpdater();
  let clock = 1000;
  const self = createSelfUpdate({ updater, able: true, emit: (s) => said.push(s), now: () => clock });
  assert.deepEqual(self.state(), {
    able: true,
    why: null,
    status: 'idle',
    version: null,
    percent: 0,
    transferred: 0,
    total: null,
    problem: null,
  });
  assert.throws(() => self.restart(), /Nothing is downloaded yet/);
  updater.play = async () => {
    clock += 200;
    updater.emit('download-progress', { percent: 12.7, transferred: 1_200_000, total: 9_500_000 });
    clock += 20;
    updater.emit('download-progress', { percent: 25, transferred: 2_400_000, total: 9_500_000 }); // (too soon: not said)
    clock += 200;
    updater.emit('download-progress', { percent: 100, transferred: 9_500_000, total: 9_500_000 });
    updater.emit('update-downloaded', { version: '99.1.0', downloadedFile: '/tmp/x' });
  };
  const pending = self.download();
  assert.equal(self.state().status, 'downloading');
  const end = await pending;
  assert.deepEqual(updater.calls, ['check', 'download:true']);
  assert.equal(end.status, 'downloaded');
  assert.deepEqual([end.version, end.percent, end.transferred, end.total, end.problem], ['99.1.0', 100, 9_500_000, 9_500_000, null]);
  const statuses = said.map((s) => `${s.status}:${s.percent}`);
  assert.deepEqual(statuses, ['downloading:0', 'downloading:0', 'downloading:12', 'downloading:100', 'downloaded:100']);
  // a second press changes nothing; the restart hands over to the updater, quietly, and opens the app again
  assert.equal((await self.download()).status, 'downloaded');
  assert.equal(updater.calls.length, 2);
  assert.equal(self.restart(), true);
  assert.equal(updater.calls.at(-1), 'install:true,true');
});

test('a refused checksum, the network gone, and a download stopped by the person', async () => {
  const updater = fakeUpdater();
  const said = [];
  const self = createSelfUpdate({ updater, able: true, emit: (s) => said.push(s) });
  // the file did not match: electron-updater says so and throws; nothing was installed
  updater.play = async () => {
    const err = Object.assign(new Error('sha512 checksum mismatch, expected AAA, got BBB'), { code: 'ERR_CHECKSUM_MISMATCH' });
    updater.emit('error', err);
    throw err;
  };
  let end = await self.download();
  assert.deepEqual([end.status, end.problem], ['failed', PROBLEM.checksum]);
  assert.equal(said.filter((s) => s.status === 'failed').length, 1, 'said once, not once per way it was heard');
  // offline mid download: the error comes without a code
  updater.play = async () => {
    updater.emit('download-progress', { percent: 40, transferred: 4, total: 10 });
    throw new Error('net::ERR_INTERNET_DISCONNECTED');
  };
  end = await self.download();
  assert.deepEqual([end.status, end.problem, end.percent], ['failed', PROBLEM.offline, 40]);
  // "Try again" works: a new download starts from nothing
  updater.play = async () => updater.emit('update-downloaded', { version: '99.1.0' });
  end = await self.download();
  assert.deepEqual([end.status, end.problem], ['downloaded', null]);

  // stopped by the person: the token is cancelled, electron-updater says 'update-cancelled', and it is idle again
  const stopped = fakeUpdater();
  const quiet = createSelfUpdate({ updater: stopped, able: true });
  assert.equal(quiet.cancel().status, 'idle', 'nothing to stop');
  stopped.play = (token) =>
    new Promise((resolve, reject) => {
      const look = setInterval(() => {
        if (!token.cancelled) return;
        clearInterval(look);
        stopped.emit('update-cancelled');
        reject(Object.assign(new Error('cancelled'), { name: 'CancellationError' }));
      }, 5);
    });
  const pending = quiet.download();
  await tick();
  assert.equal(quiet.state().status, 'downloading');
  quiet.cancel();
  assert.equal((await pending).status, 'idle');
  assert.equal(quiet.state().problem, null);
});

test('no newer file in the feed, and a copy that cannot update itself', async () => {
  const none = createSelfUpdate({ updater: fakeUpdater({ available: false }), able: true });
  const end = await none.download();
  assert.deepEqual([end.status, end.problem], ['failed', PROBLEM.noFile]);
  // the feed could not be read at all: said as offline, once
  const broken = fakeUpdater();
  broken.checkForUpdates = async () => {
    const err = new Error('net::ERR_NAME_NOT_RESOLVED');
    broken.emit('error', err);
    throw err;
  };
  const dark = createSelfUpdate({ updater: broken, able: true });
  assert.deepEqual([(await dark.download()).status, dark.state().problem], ['failed', PROBLEM.offline]);
  // a copy that cannot: says why, downloads nothing
  const cannot = createSelfUpdate({ updater: null, able: false, why: WHY.darwin });
  assert.deepEqual([cannot.state().able, cannot.state().why], [false, WHY.darwin]);
  await assert.rejects(cannot.download(), new RegExp(WHY.darwin.slice(0, 30)));
});

test('"Cancel" pressed before the feed answered: the download does not start', async () => {
  const updater = fakeUpdater();
  let answer = null;
  updater.checkForUpdates = () => new Promise((resolve) => (answer = resolve));
  updater.play = async () => {
    throw new Error('the download must not start');
  };
  const self = createSelfUpdate({ updater, able: true });
  const pending = self.download();
  await tick();
  assert.equal(self.cancel().status, 'downloading');
  answer({ isUpdateAvailable: true, updateInfo: { version: '99.1.0' }, cancellationToken: updater.token });
  assert.equal((await pending).status, 'idle');
  assert.deepEqual(updater.calls, []);
});
