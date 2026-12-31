'use strict';

/**
 * self-update.js — the app puts a newer version of itself in place (electron-updater). updates.js says that a newer
 * version is out; this file downloads its file from the release and installs it when the app restarts, with the
 * download's progress for Settings (Updates.jsx) and the line at the foot of the window.
 *
 * A system lets only some copies replace themselves, and the app says which before it offers anything:
 *   - macOS: a copy signed with a Developer ID (Apple's updater refuses a copy that is not; docs/RELEASE.md says how
 *     the certificate is made). The seal of the running copy is read once at start, with `codesign`.
 *   - Windows: a copy put in place by the installer (`.exe`); one unpacked from the `.zip` is not.
 *   - Linux: the AppImage; an app unpacked from the `.tar.gz` is not.
 * A copy that cannot keeps offering the download as before, and says why in one line.
 *
 * The feed is the release page of this repository (`provider: github`), written by `scripts/release-assets.mjs` as
 * `latest-mac.yml`, `latest.yml` and `latest-linux.yml` beside the installers. A test run names a stand-in feed
 * (ORKOSI_DESKTOP_UPDATE_SELF_FEED) and the kind of updater to drive it with (ORKOSI_DESKTOP_UPDATE_SELF_KIND), so the
 * whole path runs on any computer without touching a real release. electron-updater reads its feed from a small
 * file: the app writes that file itself in its data folder (`feedConfig`), so the installers need nothing from the
 * packaging step.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const YAML = require('yaml');
const { orkosiPublisherName } = require('../../package.json');

const OWNER = 'Orkosi';
const REPO_NAME = 'orkosi-desktop';
const CACHE_DIR = 'orkosi-desktop-updater';
const NOBODY = '00000000-0000-0000-0000-000000000000';

/** Why this copy cannot replace itself, by system: one plain line each. */
const WHY = Object.freeze({
  darwin: 'This copy is not signed with a Developer ID, and macOS lets only a signed app replace itself.',
  win32: 'This copy was unpacked from the archive, not put in place by the installer, so it cannot replace itself.',
  linux: 'This copy was unpacked from the archive; only the AppImage build replaces itself.',
  other: 'This system does not let the app replace itself.',
});

/** What went wrong with a download, in plain words and never a code. */
const PROBLEM = Object.freeze({
  checksum:
    'The downloaded file did not match the release’s checksum, so nothing was installed. Try again; if it happens twice, get the file from the download page.',
  signature: 'The downloaded installer is not signed by Orkosi, so nothing was installed. Get the file from the download page.',
  noFile: 'The release has no update file for this computer yet. Get it from the download page.',
  offline: 'The download stopped: this computer seems to be offline, or the release page did not answer. Try again.',
});

/** Whether what `codesign -dv --verbose=2` says of an app bundle names a Developer ID (a local seal says "adhoc"). */
const signedOf = (text) => /^Authority=Developer ID Application: /m.test(String(text || ''));

/** The app bundle of a Mac program: `…/Orkosi.app/Contents/MacOS/Orkosi` → `…/Orkosi.app`. */
const bundleOf = (exe) => path.posix.resolve(exe, '..', '..', '..');

/** What `codesign` says of a bundle (it writes on stderr; a copy with no seal at all answers with an error). */
const codesignOf = (bundle) =>
  new Promise((resolve) => {
    execFile('codesign', ['-dv', '--verbose=2', bundle], { encoding: 'utf8', timeout: 10000 }, (err, stdout, stderr) =>
      resolve(`${stdout || ''}\n${stderr || ''}`),
    );
  });

/**
 * Whether this copy can replace itself, and why not when it cannot.
 * @param {{ platform: string, exe: string, env?: Record<string, string|undefined>, codesign?: (bundle: string) => Promise<string>,
 *   exists?: (file: string) => boolean }} deps
 *   `exe`: the running program; `env`: the process environment (APPIMAGE on Linux); a test feed makes the copy able.
 * @returns {Promise<{ able: boolean, why: string|null, kind: string|null, feed: string|null }>}
 *   `kind`: which of electron-updater's updaters drives it ('mac' | 'nsis' | 'appimage'); `feed`: a stand-in feed
 */
async function abilityOf({ platform, exe, env = {}, codesign = codesignOf, exists = fs.existsSync }) {
  // a test run: a stand-in feed, driven with the updater kind it names (the real one of this system otherwise)
  if (env.ORKOSI_DESKTOP_UPDATE_SELF_FEED) {
    const kind = ['mac', 'nsis', 'appimage'].includes(env.ORKOSI_DESKTOP_UPDATE_SELF_KIND) ? env.ORKOSI_DESKTOP_UPDATE_SELF_KIND : null;
    return { able: true, why: null, kind, feed: env.ORKOSI_DESKTOP_UPDATE_SELF_FEED };
  }
  if (platform === 'darwin') {
    const able = signedOf(await codesign(bundleOf(exe)));
    return { able, why: able ? null : WHY.darwin, kind: 'mac', feed: null };
  }
  if (platform === 'win32') {
    // the installer leaves its uninstaller beside the program; the archive has none
    const able = exists(path.win32.join(path.win32.dirname(exe), 'Uninstall Orkosi.exe'));
    return { able, why: able ? null : WHY.win32, kind: 'nsis', feed: null };
  }
  if (platform === 'linux') {
    const able = Boolean(env.APPIMAGE);
    return { able, why: able ? null : WHY.linux, kind: 'appimage', feed: null };
  }
  return { able: false, why: WHY.other, kind: null, feed: null };
}

/**
 * The small file electron-updater reads its feed from: the release page of this repository, or a stand-in feed.
 * @param {{ feed?: string|null, cacheDir?: string, publisherName?: string }} opts `cacheDir`: the folder name of the downloads in the system's cache
 */
function feedConfig({ feed = null, cacheDir = CACHE_DIR, publisherName = orkosiPublisherName } = {}) {
  const config = feed ? { provider: 'generic', url: feed } : { provider: 'github', owner: OWNER, repo: REPO_NAME };
  // We supply our own feed file. Keep the signer baked into the Windows build so NSIS verifies each update.
  if (publisherName) config.publisherName = [publisherName];
  return YAML.stringify({ ...config, updaterCacheDirName: cacheDir });
}

/** What a failed download is said as. @param {any} err what electron-updater threw or emitted */
function problemOf(err) {
  const text = `${err?.code || ''} ${err?.message || err || ''}`;
  if (/ERR_CHECKSUM_MISMATCH|checksum mismatch/i.test(text)) return PROBLEM.checksum;
  if (/ERR_UPDATER_INVALID_SIGNATURE|not signed by the application owner/i.test(text)) return PROBLEM.signature;
  if (
    /ERR_UPDATER_CHANNEL_FILE_NOT_FOUND|ERR_UPDATER_NO_FILES_PROVIDED|Cannot find channel|No files provided|ERR_UPDATER_LATEST_VERSION_NOT_FOUND/i.test(
      text,
    )
  )
    return PROBLEM.noFile;
  return PROBLEM.offline;
}

/**
 * The updater that drives one copy: electron-updater's own for this system, or the kind a test run names.
 * @param {{ kind: string|null, configPath: string, packaged: boolean }} opts `configPath`: the feed file (`feedConfig`)
 */
function installerFor({ kind, configPath, packaged }) {
  const eu = require('electron-updater');
  const Kind = { mac: eu.MacUpdater, nsis: eu.NsisUpdater, appimage: eu.AppImageUpdater }[kind];
  const updater = Kind ? new Kind() : eu.autoUpdater;
  updater.updateConfigPath = configPath;
  updater.logger = null; // (it would print every step on the console)
  updater.autoDownload = false; // the person presses "Download and install"
  updater.autoInstallOnAppQuit = true; // a downloaded version is put in place when the app quits, restart or not
  updater.disableDifferentialDownload = true; // the whole file, checked against its checksum: no block maps in the release
  updater.disableWebInstaller = true;
  updater.forceDevUpdateConfig = !packaged; // a checkout with a stand-in feed (a test run)
  // electron-updater names each computer to the feed with an id of its own (for staged releases, which this app
  // does not do); it is replaced by the same value for everybody, so nothing about this computer is sent
  updater.requestHeaders = { 'x-user-staging-id': NOBODY };
  return updater;
}

/**
 * The download of a newer version and its install, as Settings sees it.
 * @param {{ updater: any, able: boolean, why?: string|null, emit?: (state: object) => void, now?: () => number }} deps
 *   `updater`: electron-updater's updater (its events `download-progress`, `update-downloaded`, `update-cancelled`,
 *   `error`; `checkForUpdates`, `downloadUpdate`, `quitAndInstall`), or null for a copy that cannot;
 *   `emit`: told at every change (progress at most every 150 ms)
 */
function createSelfUpdate({ updater, able, why = null, emit = () => {}, now = Date.now }) {
  let status = 'idle'; // 'idle' | 'downloading' | 'downloaded' | 'failed'
  let version = null; // the version being downloaded, or downloaded
  let percent = 0;
  let transferred = 0;
  let total = null;
  let problem = null;
  let token = null;
  let stopping = false; // "Cancel" pressed before the feed had answered: the download does not start
  let said = 0;

  const state = () => ({
    able: Boolean(able && updater),
    why: able && updater ? null : why,
    status,
    version,
    percent,
    transferred,
    total,
    problem,
  });
  const say = (always) => {
    if (!always && now() - said < 150) return;
    said = now();
    emit(state());
  };
  const fail = (err) => {
    if (status !== 'downloading') return;
    status = 'failed';
    problem = problemOf(err);
    say(true);
  };

  if (updater) {
    updater.on('download-progress', (p) => {
      if (status !== 'downloading') return;
      percent = Math.max(0, Math.min(100, Math.floor(Number(p?.percent) || 0)));
      transferred = Number(p?.transferred) || 0;
      total = Number(p?.total) || null;
      say(false);
    });
    updater.on('update-downloaded', (info) => {
      status = 'downloaded';
      version = typeof info?.version === 'string' ? info.version : version;
      percent = 100;
      if (total) transferred = total;
      problem = null;
      say(true);
    });
    updater.on('update-cancelled', () => {
      if (status !== 'downloading') return;
      status = 'idle';
      say(true);
    });
    updater.on('error', fail); // (an unheard 'error' would end the app)
  }

  /** The newer version's file, downloaded and checked; said as it goes. A second press while it runs changes nothing. */
  async function download() {
    if (!able || !updater) throw new Error(why || WHY.other);
    if (status === 'downloading' || status === 'downloaded') return state();
    status = 'downloading';
    stopping = false;
    token = null;
    problem = null;
    percent = 0;
    transferred = 0;
    total = null;
    say(true);
    try {
      const found = await updater.checkForUpdates();
      if (status !== 'downloading') return state();
      if (stopping) {
        status = 'idle';
        say(true);
        return state();
      }
      if (!found?.isUpdateAvailable || !found.updateInfo) {
        status = 'failed';
        problem = PROBLEM.noFile;
        say(true);
        return state();
      }
      version = found.updateInfo.version;
      token = found.cancellationToken || null;
      say(true);
      await updater.downloadUpdate(token || undefined);
    } catch (err) {
      fail(err);
    }
    return state();
  }
  /** The download is stopped and its part thrown away. */
  function cancel() {
    if (status !== 'downloading') return state();
    if (token) token.cancel?.();
    else stopping = true;
    return state();
  }
  /** The downloaded version is put in place and the app opens again as it. */
  function restart() {
    if (status !== 'downloaded') throw new Error('Nothing is downloaded yet.');
    updater.quitAndInstall(true, true);
    return true;
  }
  return { state, download, cancel, restart, installer: updater };
}

module.exports = {
  abilityOf,
  signedOf,
  bundleOf,
  feedConfig,
  problemOf,
  installerFor,
  createSelfUpdate,
  WHY,
  PROBLEM,
  CACHE_DIR,
  NOBODY,
};
