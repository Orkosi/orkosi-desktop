/**
 * status.e2e.mjs — the line at the foot of the window, in the real app: what is at work and what waits, the computer
 * kept awake, how busy this computer is, the ports of the folder in front, and a newer version of the app when one
 * is out (asked of a stand-in release page: the run never reaches the real one).
 *
 *   node --test test/e2e/status.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { writeDirectTool } from './direct-tool.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const REPO = 'https://github.com/Orkosi/orkosi-desktop';

/** A stand-in for the app's release page: says the latest release it is told to say. */
async function releasePage() {
  const asked = [];
  let latest = null;
  const server = http.createServer((req, res) => {
    asked.push({
      url: req.url,
      agent: req.headers['user-agent'],
      cookie: req.headers.cookie || null,
      auth: req.headers.authorization || null,
    });
    if (!latest) return res.writeHead(404).end('{}');
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(latest));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    feed: `http://127.0.0.1:${server.address().port}/releases/latest`,
    asked,
    say(version) {
      const system = { darwin: 'mac', win32: 'win', linux: 'linux' }[process.platform];
      const name = `Orkosi-${version}-${system}-${process.arch}.${system === 'mac' ? 'dmg' : system === 'win' ? 'zip' : 'tar.gz'}`;
      latest = {
        tag_name: `v${version}`,
        html_url: `${REPO}/releases/tag/v${version}`,
        assets: [{ name, browser_download_url: `${REPO}/releases/download/v${version}/${name}` }],
      };
      return name;
    },
    close: () => new Promise((r) => server.close(r)),
  };
}

test('the status line: the work, the computer kept awake, how busy it is, the ports, a newer version', { timeout: 180000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  writeDirectTool(bin);
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const page = await releasePage();
  const file = page.say('99.1.0');
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    opens: 'chat',
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'claude-home'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
      ORKOSI_DESKTOP_UPDATE_FEED: page.feed,
    },
  });
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  const bar = '.status-bar';
  const settings = () => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8'));
  try {
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    await app.evaluate(({ dialog, shell: system }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
      global.opened = [];
      system.openExternal = async (url) => void global.opened.push(url);
    }, repo);
    const version = await app.evaluate(({ app: a }) => a.getVersion());
    await shell.click('button[aria-label="Build"]');
    await shell.waitForSelector(bar);
    assert.match(await shell.innerText(`${bar} .status-version`), new RegExp(`^v${version.replace(/\./g, '\\.')}$`));
    assert.match(await shell.innerText(bar), /0 at work/);
    // no folder in front: its ports are not asked for
    assert.equal(await shell.isDisabled(`${bar} [aria-label="Ports"]`), true);

    // a newer version is out: said once, with its notes and the file for this computer; nothing about the person
    // was sent to the release page
    const card = '.update-card';
    await shell.waitForSelector(`${card}:has-text("Orkosi 99.1.0 is ready to download.")`);
    assert.match(await shell.innerText(card), /Your folders and conversations are kept/);
    assert.equal(page.asked.length, 1);
    assert.deepEqual(
      [page.asked[0].url, page.asked[0].agent, page.asked[0].cookie, page.asked[0].auth],
      ['/releases/latest', 'orkosi-desktop', null, null],
    );
    await shot('s1-update');
    await shell.click(`${card} button:has-text("Release notes")`);
    await shell.click(`${card} button:has-text("Download")`);
    await shell.waitForFunction(() => true);
    assert.deepEqual(await app.evaluate(() => global.opened), [
      `${REPO}/releases/tag/v99.1.0`,
      `${REPO}/releases/download/v99.1.0/${file}`,
    ]);
    // "not now": the card goes, the line keeps saying it, and a press on it shows the card again
    await shell.click(`${card} [aria-label="Not now"]`);
    await shell.waitForSelector(card, { state: 'detached' });
    await shell.click(`${bar} [aria-label="A newer version"]`);
    await shell.waitForSelector(card);
    await shell.click(`${card} [aria-label="Not now"]`);

    // a folder and its coding tool at work: counted on the line
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    await shell.click('button:has-text("Start Claude Code")');
    const chat = '.chat.is-direct:not([hidden])';
    await shell.waitForSelector(`${chat} .chat-hello`);
    await shell.fill(`${chat} .chat-input`, 'a slow piece of work');
    await shell.press(`${chat} .chat-input`, 'Enter');
    await shell.waitForSelector(`${bar} :text("1 at work")`);
    // the computer kept awake: one press on the line, kept as the setting, and held while the tool works
    const awake = `${bar} [aria-label="Keep the computer awake while a coding tool works"]`;
    assert.equal(await shell.getAttribute(awake, 'aria-pressed'), 'false');
    await shell.click(awake);
    await shell.waitForSelector(`${awake}[aria-pressed="true"]`);
    assert.equal(settings().keepAwake, true);
    assert.equal(await app.evaluate(({ powerSaveBlocker }) => [0, 1, 2, 3, 4, 5].some((id) => powerSaveBlocker.isStarted(id))), true);
    await shell.click(`${chat} button[aria-label="Stop"]`);
    await shell.waitForSelector(`${bar} :text("0 at work")`);
    // (the conversation is in front of the person: it does not also count as waiting for them)
    assert.equal(await shell.locator(`${bar} .status-you`).count(), 0);
    assert.equal(await app.evaluate(({ powerSaveBlocker }) => [0, 1, 2, 3, 4, 5].some((id) => powerSaveBlocker.isStarted(id))), false);
    await shell.click(awake);
    await shell.waitForSelector(`${awake}[aria-pressed="false"]`);

    // how busy this computer is: its processors and its memory, read from the system, with the last minutes of both
    await shell.click(`${bar} [aria-label="Computers"]`);
    const here = '.computers .computer';
    await shell.waitForSelector(`${here}:has-text("This computer")`);
    const said = await shell.innerText(here);
    assert.match(said, new RegExp(`${os.cpus().length} cores`));
    assert.match(said, /PROCESSORS\s+\d{1,3}%/i);
    assert.match(said, /MEMORY\s+\d{1,3}%\s+[\d.]+ \/ [\d.]+ GB/i);
    assert.match(said, new RegExp(`Orkosi ${version.replace(/\./g, '\\.')}`));
    assert.equal(await shell.locator(`${here} svg.spark`).count(), 2);
    assert.match(await shell.innerText('.computers'), /No other computer yet/);
    await shot('s2-computers');
    await shell.keyboard.press('Escape');
    await shell.waitForSelector('.computers', { state: 'detached' });

    // the ports of the folder in front
    assert.equal(await shell.isDisabled(`${bar} [aria-label="Ports"]`), false);
    await shell.click(`${bar} [aria-label="Ports"]`);
    await shell.waitForSelector('[role="dialog"][aria-label="Ports"]:has-text("Ports of this folder")');
    await shell.keyboard.press('Escape');

    // the count of the work opens all the work on this computer
    await shell.click(`${bar} button:has-text("at work")`);
    await shell.waitForSelector('[role="dialog"][aria-label="All the work on this computer"]');
    await shell.keyboard.press('Escape');

    // turned off in the settings: the release page is not asked any more, and nothing is said
    await shell.click('button[aria-label="App settings"]');
    await shell.click('[aria-label="Say when a newer version of this app is out"]'); // (kept first, then shown: a plain press)
    await shell.waitForSelector(`${bar} [aria-label="A newer version"]`, { state: 'detached' });
    assert.equal(settings().updates, false);
    assert.equal(page.asked.length, 1);
    assert.deepEqual(errors, []);
  } finally {
    await close(app);
    await standIn.close();
    await page.close();
    await hostGone(userData);
  }
});
