/**
 * self-update.e2e.mjs — the app putting a newer version of itself in place, in the real app against a stand-in
 * release (one small server of this run: the release page, the feed file and the file itself; nothing of the real
 * release page is reached). A copy that can: the notice at the foot, "Update now", the download with its progress
 * in Settings, "Restart to update" (the step that would replace the program is the one thing stood in for: the
 * updater's install is replaced, and the run checks what it was handed). A download whose file does not match the
 * release's checksum, the network gone mid download and "Try again", a download stopped by the person. And a copy
 * that cannot (this checkout: on a Mac it carries no Developer ID, on Windows no installer, on Linux no AppImage):
 * it says why in one line and offers the download as before.
 *
 *   node --test test/e2e/self-update.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 *   SCHEME=dark: the pictures in the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

const REPO = 'https://github.com/Orkosi/orkosi-desktop';
const VERSION = '99.1.0';
const FILE = `Orkosi-${VERSION}-win-x64.exe`; // (the kind of file the updater of the run downloads: see KIND)
// The whole path runs through electron-updater's Windows updater on any computer: its last step (the installer) is
// stood in for. The Mac updater's last step needs a copy signed with a Developer ID, which no checkout has.
const KIND = 'nsis';
// (the updater asks for the feed file of the system it runs on, whatever kind drives the download)
const CHANNEL =
  { darwin: 'latest-mac.yml', win32: 'latest.yml' }[process.platform] ||
  `latest-linux${process.arch === 'x64' ? '' : `-${process.arch}`}.yml`;
const NOBODY = '00000000-0000-0000-0000-000000000000';
const MB = 1048576;
const NO_CODES = /ERR_|net::|\b\d{3}\b|sha512|ECONN/;

/** Where electron-updater keeps a downloaded file on this system (it names the folder after the feed file). */
function cacheBase(userData) {
  // Electron inherits the test profile's HOME and LOCALAPPDATA, never the developer's cache.
  const home = path.join(userData, 'fixture-home');
  if (process.platform === 'win32') return home;
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Caches');
  return path.join(home, '.cache');
}

/**
 * The stand-in release: its page (what updates.js reads), its feed file and its file (what the updater reads).
 * The file is 3 MB of noise sent in pieces; the run can hold it after so many bytes, cut the connection there, or
 * publish a checksum that does not match.
 */
async function standInRelease() {
  const bytes = randomBytes(3 * MB);
  const sha512 = createHash('sha512').update(bytes).digest('base64');
  const asked = [];
  const state = { wrongSum: false, holdAt: null, cutAt: null, resume: null };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    asked.push({
      path: url.pathname,
      cookie: req.headers.cookie || null,
      auth: req.headers.authorization || null,
      who: req.headers['x-user-staging-id'] || null,
    });
    if (url.pathname === '/releases/latest') {
      // (the release page names the file of this computer, as the real one does, and the installer of the run)
      const system = { darwin: 'mac', win32: 'win', linux: 'linux' }[process.platform];
      const own = `Orkosi-${VERSION}-${system}-${process.arch}.${system === 'mac' ? 'dmg' : system === 'win' ? 'zip' : 'tar.gz'}`;
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(
        JSON.stringify({
          tag_name: `v${VERSION}`,
          html_url: `${REPO}/releases/tag/v${VERSION}`,
          body: '## What is new\n\n- The app updates itself\n',
          assets: [own, FILE].map((name) => ({ name, browser_download_url: `${REPO}/releases/download/v${VERSION}/${name}` })),
        }),
      );
    }
    if (url.pathname === `/feed/${CHANNEL}`) {
      const sum = state.wrongSum ? createHash('sha512').update('not the file').digest('base64') : sha512;
      res.writeHead(200, { 'content-type': 'text/yaml' });
      return res.end(
        `version: ${VERSION}\nfiles:\n  - url: ${FILE}\n    sha512: ${sum}\n    size: ${bytes.length}\npath: ${FILE}\nsha512: ${sum}\nreleaseDate: '2026-12-26T10:00:00.000Z'\n`,
      );
    }
    if (url.pathname === `/feed/${FILE}`) {
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(bytes.length) });
      let sent = 0;
      const piece = 64 * 1024;
      const next = async () => {
        if (res.destroyed) return;
        if (state.cutAt !== null && sent >= state.cutAt) return res.destroy(); // the network gone
        if (state.holdAt !== null && sent >= state.holdAt) {
          await new Promise((r) => (state.resume = r)); // held until the run lets it go on
          state.holdAt = null;
        }
        if (sent >= bytes.length) return res.end();
        res.write(bytes.subarray(sent, sent + piece));
        sent += piece;
        setTimeout(next, 10);
      };
      return next();
    }
    return res.writeHead(404).end('{}');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    bytes,
    sha512,
    asked,
    state,
    page: `${origin}/releases/latest`,
    feed: `${origin}/feed/`,
    /** Resolves once the file is held at `holdAt` (the request reached it and waits). */
    held: async () => {
      for (let n = 0; n < 300 && !state.resume; n += 1) await new Promise((r) => setTimeout(r, 50));
      if (!state.resume) throw new Error('The download never reached the hold.');
    },
    resume: () => {
      state.resume?.();
      state.resume = null;
    },
    close: () => new Promise((r) => server.close(r)),
  };
}

/** A profile, a workspace folder and the names of a run. */
function place() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const userData = path.join(dir, 'profile');
  const cacheName = `orkosi-desktop-e2e-${path.basename(dir).slice(-6)}`;
  return {
    dir,
    shots,
    userData,
    cacheName,
    cacheDir: path.join(cacheBase(userData), cacheName),
    env: (more = {}) => ({
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: ['/usr/bin', '/bin'].join(path.delimiter),
      ...more,
    }),
  };
}

/** The updater's own install step is replaced: the run reads what it was handed instead of the program being replaced. */
async function standInInstall(app) {
  await app.evaluate(async ({ app: a }) => {
    for (let n = 0; n < 200 && !a.orkosiSelfUpdate; n += 1) await new Promise((r) => setTimeout(r, 50));
    if (!a.orkosiSelfUpdate) throw new Error('The app did not decide whether this copy can update itself.');
    global.installed = [];
    const installer = a.orkosiSelfUpdate.installer;
    if (installer) installer.install = (...args) => (global.installed.push(args), false);
  });
}

const card = '.card[aria-label="Updates"]';
const notice = '.update-card';
const noErrors = (shell) => {
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  return errors;
};

test(
  'a copy that can: Update now at the foot, the download with its progress in Settings, Restart to update',
  { timeout: 240000 },
  async () => {
    const at = place();
    const { userData, shots } = at;
    const standIn = await startStandIn({ dir: path.join(at.dir, 'orkosi') });
    const release = await standInRelease();
    const env = at.env({
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_UPDATE_FEED: release.page,
      ORKOSI_DESKTOP_UPDATE_SELF_FEED: release.feed,
      ORKOSI_DESKTOP_UPDATE_SELF_KIND: KIND,
      ORKOSI_DESKTOP_UPDATE_SELF_CACHE: at.cacheName,
    });
    const { app, shell } = await launch({ userData, env });
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    const inView = () => shell.locator(card).scrollIntoViewIfNeeded();
    try {
      const errors = noErrors(shell);
      await standInInstall(app);
      // the notice at the foot: ready to install, not to download
      await shell.click('button[aria-label="Build"]');
      await shell.waitForSelector(`${notice}:has-text("Orkosi ${VERSION} is ready to install.")`);
      assert.match(await shell.innerText(notice), /there when Orkosi opens again as the new version/);
      await shot('su1-ready-to-install');
      // "Update now": the download starts and Settings opens on it, held by the release after 1 MB
      release.state.holdAt = MB;
      await shell.click(`${notice} button:has-text("Update now")`);
      await shell.waitForSelector(`${card} [role="status"]:has-text("Downloading Orkosi ${VERSION}")`);
      assert.equal(await shell.locator(`${card} progress`).count(), 1);
      await inView();
      await shot('su2-downloading');
      // the release lets it go on: the progress says how far, in megabytes, before it is whole
      await release.held();
      await new Promise((r) => setTimeout(r, 1200)); // (the updater says its progress once a second)
      release.resume();
      await shell.waitForSelector(`${card} [role="status"]:has-text("of 3.0 MB")`);
      const words = await shell.innerText(`${card} .updates-progress [role="status"]`);
      const percent = Number(await shell.getAttribute(`${card} progress`, 'value'));
      assert.match(words, /Downloading Orkosi 99\.1\.0… [\d.]+ MB of 3\.0 MB/);
      assert.ok(percent > 0 && percent < 100, `${percent}% while the file is still coming`);
      await shot('su3-progress');
      // downloaded and checked: one press puts it in place
      await shell.waitForSelector(`${card} button:has-text("Restart to update")`);
      assert.match(await shell.innerText(card), new RegExp(`Orkosi ${VERSION} is downloaded\\. It is put in place when Orkosi restarts`));
      assert.equal(await shell.locator(`${card} progress`).count(), 0);
      await shell.waitForSelector(`${notice}:has-text("Orkosi ${VERSION} is downloaded.")`);
      await shell.waitForSelector(`${notice} button:has-text("Restart to update")`);
      await shot('su4-restart-to-update');
      // the file is the release's, whole, where the updater keeps it; the release was asked with nothing about the person
      const kept = path.join(at.cacheDir, 'pending', FILE);
      assert.ok(fs.existsSync(kept), `${kept} is there`);
      assert.equal(createHash('sha512').update(fs.readFileSync(kept)).digest('base64'), release.sha512);
      assert.deepEqual(
        release.asked.map((a) => a.path),
        ['/releases/latest', `/feed/${CHANNEL}`, `/feed/${FILE}`],
      );
      assert.ok(release.asked.every((a) => a.cookie === null && a.auth === null));
      assert.deepEqual(
        release.asked.slice(1).map((a) => a.who),
        [NOBODY, NOBODY],
        'the updater names this computer to the feed as nobody in particular',
      );
      // "Restart to update": handed to the updater, quietly, to open the app again as the new version
      await shell.click(`${card} button:has-text("Restart to update")`);
      await shell.waitForFunction(() => true);
      assert.deepEqual(await app.evaluate(() => global.installed), [[true, true]]);
      assert.deepEqual(errors, []);
    } finally {
      await close(app);
      await standIn.close();
      await release.close();
      fs.rmSync(at.cacheDir, { recursive: true, force: true });
      await hostGone(userData);
    }
  },
);

test(
  'a file that does not match its checksum, the network gone mid download, a download stopped: said in plain words',
  { timeout: 240000 },
  async () => {
    const at = place();
    const { userData, shots } = at;
    const standIn = await startStandIn({ dir: path.join(at.dir, 'orkosi') });
    const release = await standInRelease();
    const env = at.env({
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_UPDATE_FEED: release.page,
      ORKOSI_DESKTOP_UPDATE_SELF_FEED: release.feed,
      ORKOSI_DESKTOP_UPDATE_SELF_KIND: KIND,
      ORKOSI_DESKTOP_UPDATE_SELF_CACHE: at.cacheName,
    });
    const { app, shell } = await launch({ userData, env });
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    const inView = () => shell.locator(card).scrollIntoViewIfNeeded();
    const download = `${card} button:has-text("Download and install")`;
    const problem = `${card} [role="alert"]`;
    try {
      const errors = noErrors(shell);
      await standInInstall(app);
      await shell.click('button[aria-label="App settings"]');
      await shell.waitForSelector(`${card}:has-text("Orkosi ${VERSION} is out.")`);
      await shell.waitForSelector(download);
      assert.match(await shell.innerText(card), /Orkosi downloads it and puts it in place when it restarts/);
      // the release publishes a checksum its file does not match: nothing is installed, and the person is told why
      release.state.wrongSum = true;
      await shell.click(download);
      await shell.waitForSelector(`${problem}:has-text("did not match the release’s checksum, so nothing was installed")`);
      assert.doesNotMatch(await shell.innerText(problem), NO_CODES);
      await shell.waitForSelector(`${card} button:has-text("Try again")`);
      await shell.waitForSelector(`${card} button:has-text("Open the download page")`);
      assert.ok(!fs.existsSync(path.join(at.cacheDir, 'pending', FILE)), 'the file that did not match was not kept');
      await inView();
      await shot('su5-checksum-refused');
      // the network gone mid download: said so, and "Try again" starts over
      release.state.wrongSum = false;
      release.state.cutAt = MB;
      await shell.click(`${card} button:has-text("Try again")`);
      await shell.waitForSelector(`${problem}:has-text("The download stopped: this computer seems to be offline")`);
      assert.doesNotMatch(await shell.innerText(problem), NO_CODES);
      await inView();
      await shot('su6-offline');
      release.state.cutAt = null;
      // stopped by the person: back to the offer
      release.state.holdAt = MB;
      await shell.click(`${card} button:has-text("Try again")`);
      await shell.waitForSelector(`${card} [role="status"]:has-text("Downloading Orkosi ${VERSION}")`);
      await release.held();
      await shell.click(`${card} button:has-text("Cancel")`);
      await shell.waitForSelector(download);
      assert.equal(await shell.locator(problem).count(), 0, 'a stop is no problem');
      release.resume();
      // and the whole file, at last
      await shell.click(download);
      await shell.waitForSelector(`${card} button:has-text("Restart to update")`);
      assert.equal(
        createHash('sha512')
          .update(fs.readFileSync(path.join(at.cacheDir, 'pending', FILE)))
          .digest('base64'),
        release.sha512,
      );
      assert.deepEqual(errors, []);
    } finally {
      await close(app);
      await standIn.close();
      await release.close();
      fs.rmSync(at.cacheDir, { recursive: true, force: true });
      await hostGone(userData);
    }
  },
);

test('a copy that cannot update itself says why in one line and offers the download as before', { timeout: 240000 }, async () => {
  const at = place();
  const { userData, shots } = at;
  const standIn = await startStandIn({ dir: path.join(at.dir, 'orkosi') });
  const release = await standInRelease();
  // (no stand-in feed: the app reads this copy as it is; a checkout is signed by nobody, installed by nothing)
  const env = at.env({ ORKOSI_DESKTOP_ORIGIN: standIn.origin, ORKOSI_DESKTOP_UPDATE_FEED: release.page });
  const { app, shell } = await launch({ userData, env });
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  try {
    const errors = noErrors(shell);
    await standInInstall(app);
    assert.equal(await app.evaluate(({ app: a }) => a.orkosiSelfUpdate.installer), null, 'no updater is made for it');
    await shell.click('button[aria-label="App settings"]');
    await shell.waitForSelector(`${card}:has-text("Orkosi ${VERSION} is out.")`);
    const why = `${card} [aria-label="Why this copy does not update itself"]`;
    await shell.waitForSelector(why);
    const line = await shell.innerText(why);
    const expected = {
      darwin: /not signed with a Developer ID, and macOS lets only a signed app replace itself\.$/,
      win32: /not put in place by the installer, so it cannot replace itself\.$/,
      linux: /only the AppImage build replaces itself\.$/,
    }[process.platform];
    assert.match(line, expected);
    assert.equal(line.split('\n').length, 1, 'one line');
    // the download as before: the install line, the page; nothing that would not work
    const words = await shell.innerText(card);
    assert.match(words, /How to get it/);
    assert.match(words, /Quit Orkosi, then run this line in a terminal/);
    assert.equal(await shell.locator(`${card} [aria-label="The one-line install"]`).count(), 1);
    assert.equal(await shell.locator(`${card} button:has-text("Download and install")`).count(), 0);
    assert.equal(await shell.locator(`${card} button:has-text("Restart to update")`).count(), 0);
    await shell.locator(card).scrollIntoViewIfNeeded();
    await shot('su7-cannot-update-itself');
    await shell.click('button[aria-label="Build"]');
    await shell.waitForSelector(`${notice}:has-text("Orkosi ${VERSION} is ready to download.")`);
    await shell.waitForSelector(`${notice} button:has-text("Download")`);
    assert.equal(await shell.locator(`${notice} button:has-text("Update now")`).count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await close(app);
    await standIn.close();
    await release.close();
    await hostGone(userData);
  }
});
