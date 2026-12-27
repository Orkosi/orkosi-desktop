/**
 * installers.e2e.mjs — a release as GitHub's runners publish it (the Windows installer, the Linux AppImage and
 * .deb beside the six archives, each under its name with the version and its fixed name) and what the real app
 * offers for this computer: one file, the installer kind this computer takes, in the status line's card and in
 * Settings, with the words that say how it is used. Asked of a stand-in release page: the run never reaches the
 * real one and downloads nothing (the system's "open" is caught and read).
 *
 *   node --test test/e2e/installers.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

const REPO = 'https://github.com/Orkosi/orkosi-desktop';
const VERSION = '99.2.0';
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

/** The file this computer should be offered, by the same rule the app follows (installer first; Linux as installed). */
function expectedFile() {
  const system = { darwin: 'mac', win32: 'win', linux: 'linux' }[process.platform];
  const kind = system === 'mac' ? 'dmg' : system === 'win' ? 'exe' : 'tar.gz';
  return { name: `Orkosi-${VERSION}-${system}-${process.arch}.${kind}`, kind: kind === 'tar.gz' ? 'archive' : 'installer' };
}

/** A stand-in for the app's release page: a complete release, the files in an order that does not help. */
async function releasePage() {
  const asked = [];
  const assets = ENDS.flatMap((end) => [`Orkosi-${end}`, `Orkosi-${VERSION}-${end}`]).map((name) => ({
    name,
    browser_download_url: `${REPO}/releases/download/v${VERSION}/${name}`,
  }));
  const latest = {
    tag_name: `v${VERSION}`,
    html_url: `${REPO}/releases/tag/v${VERSION}`,
    body: '- Installers for Windows and Linux.',
    assets,
  };
  const server = http.createServer((req, res) => {
    asked.push({
      url: req.url,
      agent: req.headers['user-agent'],
      cookie: req.headers.cookie || null,
      auth: req.headers.authorization || null,
    });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(latest));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { feed: `http://127.0.0.1:${server.address().port}/releases/latest`, asked, close: () => new Promise((r) => server.close(r)) };
}

test('a release with installers and archives: the app offers the one file for this computer', { timeout: 180000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const page = await releasePage();
  const want = expectedFile();
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_UPDATE_FEED: page.feed,
    },
  });
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  try {
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    await app.evaluate(({ shell: system }) => {
      global.opened = [];
      system.openExternal = async (url) => void global.opened.push(url);
    });
    await shell.click('button[aria-label="Build"]');
    await shell.waitForSelector('.status-bar');

    // the card at the foot of the window: the version, and Download opens the one file for this computer
    const card = '.update-card';
    await shell.waitForSelector(`${card}:has-text("Orkosi ${VERSION} is ready to download.")`);
    assert.equal(
      await shell.innerText(`${card} button:has-text("Download")`).then((t) => t.trim()),
      'Download',
      'a file was found: not "Open the release"',
    );
    await shot('i1-card');
    await shell.click(`${card} button:has-text("Download")`);
    await shell.waitForFunction(() => true);
    assert.deepEqual(await app.evaluate(() => global.opened), [`${REPO}/releases/download/v${VERSION}/${want.name}`]);
    assert.equal(page.asked.length, 1, 'one read of the release page');
    assert.deepEqual([page.asked[0].cookie, page.asked[0].auth], [null, null], 'nothing about the person went with it');
    await shell.click(`${card} [aria-label="Not now"]`);
    await shell.waitForSelector(card, { state: 'detached' });

    // Settings says which file it is and what kind, with the one-line install where that is the way
    await shell.click('button[aria-label="App settings"]');
    const updates = '.card[aria-label="Updates"]';
    await shell.waitForSelector(`${updates}:has-text("Orkosi ${VERSION} is out.")`);
    await shell.locator(updates).scrollIntoViewIfNeeded();
    const said = await shell.innerText(updates);
    assert.ok(
      said.includes(`The file for this computer is ${want.name} (${want.kind === 'installer' ? 'an installer' : 'the app as it is'}).`),
      said,
    );
    assert.match(said, /Installers for Windows and Linux/, 'the notes of the release');
    assert.match(
      said,
      process.platform === 'win32' ? /install\.ps1 \| iex/ : /install\.sh \| sh/,
      'this copy was not installed from a .deb or an AppImage',
    );
    await shot('i2-settings');
    await shell.click(`${updates} button:has-text("Download")`);
    await shell.waitForFunction(() => true);
    assert.deepEqual(
      await app.evaluate(() => global.opened),
      [`${REPO}/releases/download/v${VERSION}/${want.name}`, `${REPO}/releases/download/v${VERSION}/${want.name}`],
      'the same file from Settings',
    );
    assert.deepEqual(errors, []);
  } finally {
    await close(app);
    await standIn.close();
    await page.close();
    await hostGone(userData);
  }
});
