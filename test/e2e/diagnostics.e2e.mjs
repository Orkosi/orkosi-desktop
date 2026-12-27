/**
 * diagnostics.e2e.mjs — the log the app keeps on this computer and its export, in the real app: an error of the
 * window is a redacted line of the log; the Diagnostics card of Settings says how big the log is and exports one
 * zip that holds no planted secret; the window's process forced to crash is written down, the window opens again
 * and a quiet card offers the export; "Not now" puts the card away for good.
 *
 *   node --test test/e2e/diagnostics.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { readZip } from './zip-read.mjs';

/** Secrets planted where a careless export would pick them up: the settings file, and an error of the window. */
const PLANTED = {
  key: `ak_${'ab12'.repeat(12)}`,
  email: 'planted.person@example.test',
  openai: 'sk-PLANTEDSECRETKEY0000000000',
  password: 'Hunter2planted',
  title: 'Planted task title',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Waits for `fn` to answer something true, a little at a time. */
async function until(fn, { ms = 15000, every = 150, what = 'the condition' } = {}) {
  const end = Date.now() + ms;
  for (;;) {
    const got = await fn();
    if (got) return got;
    if (Date.now() > end) throw new Error(`Waited ${ms} ms for ${what}.`);
    await sleep(every);
  }
}

test(
  'diagnostics: an error logged and redacted, the export without a secret, a crash written down and offered',
  { timeout: 180000 },
  async (t) => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
    const shots = process.env.SHOTS || null;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
    // The stand-in belongs to both launches. Release it even if the first one fails before the restart.
    t.after(() => standIn.close());
    const userData = path.join(dir, 'profile');
    // the settings file holds things an export must never carry: a note, an account's e-mail, a folder's title
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(
      path.join(userData, 'settings.json'),
      `${JSON.stringify({
        toolOpens: 'terminal',
        withoutAccount: true,
        tab: 'build',
        appearance: 'dark',
        plantedNote: PLANTED.openai,
        accounts: [{ id: 'work', email: PLANTED.email }],
        workspaces: [{ id: 'w-planted', kind: 'task', title: PLANTED.title, dir: path.join(dir, 'nowhere') }],
      })}\n`,
    );
    const { app, shell } = await launch({
      userData,
      env: { ORKOSI_DESKTOP_ORIGIN: standIn.origin, ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces') },
    });
    const shot = async (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
    const logFile = path.join(userData, 'logs', 'app.log');
    const readLog = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '');
    const lines = () =>
      readLog()
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l));
    const noSecret = (text, where) => {
      for (const [name, secret] of Object.entries(PLANTED)) assert.equal(text.includes(secret), false, `${name} is not in ${where}`);
    };
    // Compare the literal native path. In a CSS selector, Windows backslashes escape the next character.
    const exportedZip = async (page, file) => {
      const zip = file + '.zip';
      await page
        .locator('.toast-ok')
        .filter({ hasText: `Diagnostics saved: ${zip}` })
        .waitFor();
      return readZip(fs.readFileSync(zip));
    };
    try {
      const errors = [];
      shell.on('pageerror', (e) => errors.push(e.message));
      // the save dialog answers a file of this run; the folder is "shown" by remembering what was asked
      const firstPath = path.join(dir, 'export-1');
      await app.evaluate(({ dialog, shell: system }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
        global.opened = [];
        system.openPath = async (p) => void global.opened.push(p);
      }, firstPath);
      const version = await app.evaluate(({ app: a }) => a.getVersion());
      await shell.waitForSelector('.rail');

      // the app wrote that it started, and the terminals' process wrote beside it
      await until(() => lines().some((l) => l.message.startsWith(`Orkosi for desktop ${version} started.`)), { what: 'the start line' });
      await until(() => fs.existsSync(path.join(userData, 'logs', 'terminals.log')), { what: 'the terminals’ log' });

      // an error of the window, with a key, an e-mail and a password in its words: one redacted line
      await shell.evaluate(
        ({ key, email, password }) => {
          setTimeout(() => {
            throw new Error(`planted window error: key ${key} of ${email}, password=${password}`);
          }, 0);
        },
        { key: PLANTED.key, email: PLANTED.email, password: PLANTED.password },
      );
      const planted = await until(() => lines().find((l) => l.message.startsWith('planted window error')), { what: 'the planted line' });
      assert.deepEqual([planted.level, planted.source, planted.detail.kind], ['error', 'window', 'error']);
      assert.equal(planted.message, 'planted window error: key [token] of [e-mail], password=[redacted]');
      assert.match(planted.detail.stack, /^Error: planted window error/);
      noSecret(readLog(), 'the log on the disk');
      // (the run hears the same error from the page itself, a moment later; nothing else went wrong)
      await until(() => errors.length, { what: 'the page error heard' });
      assert.deepEqual(errors, [`planted window error: key ${PLANTED.key} of ${PLANTED.email}, password=${PLANTED.password}`]);

      // Settings: the Diagnostics card says what the log holds, and exports it
      await shell.click('button[aria-label="App settings"]');
      const card = '.card[aria-label="Diagnostics"]';
      await shell.waitForSelector(`${card}:has-text("Nothing in it leaves this computer")`);
      await shell.waitForSelector(`${card} .diag-words:has-text("KB in 2 files"), ${card} .diag-words:has-text("bytes in 2 files")`);
      assert.match(await shell.innerText(`${card} .diag-words`), /Last line .*planted window error/);
      assert.equal(await shell.locator(`${card} [aria-label="Send crash reports to Orkosi"]`).count(), 0, 'no route yet: no switch');
      await shell.locator(card).scrollIntoViewIfNeeded();
      await shot(shell, 'd1-settings-diagnostics');
      await shell.click(`${card} button:has-text("Export diagnostics")`);
      const first = await exportedZip(shell, firstPath);
      assert.deepEqual([...first.keys()], ['README.txt', 'about.json', 'settings.json', 'logs/app.log', 'logs/terminals.log']);
      const whole = [...first.values()].map((b) => b.toString('utf8')).join('\n');
      noSecret(whole, 'the export');
      assert.equal(whole.includes(os.homedir()), false, 'the home folder is not in the export');
      const about = JSON.parse(first.get('about.json').toString());
      assert.equal(about.version, version);
      assert.equal(about.platform, process.platform);
      assert.equal(typeof about.electron, 'string');
      const settings = JSON.parse(first.get('settings.json').toString());
      assert.deepEqual(settings.folders, { count: 1, task: 1 });
      assert.equal(settings.appearance, 'dark');
      assert.equal('plantedNote' in settings, false);
      assert.equal('accounts' in settings, false);
      assert.match(first.get('logs/app.log').toString(), /planted window error: key \[token\] of \[e-mail\], password=\[redacted\]/);
      assert.match(first.get('logs/terminals.log').toString(), /The terminals’ process started\./);
      // the folder of the log, shown
      await shell.click(`${card} button:has-text("Show the folder")`);
      await until(async () => (await app.evaluate(() => global.opened)).length, { what: 'the folder shown' });
      assert.deepEqual(await app.evaluate(() => global.opened), [path.join(userData, 'logs')]);

      // the window's process forced to crash: written down, the window opened again, the card offers the export
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.getTitle() === 'Orkosi')
          .webContents.forcefullyCrashRenderer();
      });
      const gone = await until(() => lines().find((l) => l.message === 'The window stopped working.'), { what: 'the crash line' });
      // (the system names the forced crash 'crashed' or 'killed', by its own rules; a plain close is never one)
      assert.deepEqual([gone.level, gone.source, gone.detail.kind], ['error', 'app', 'window']);
      assert.match(gone.detail.reason, /^(crashed|killed)$/);
      assert.equal(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).lastCrash.seen, false);
      // the window was opened again by the app, and shows the card (read through the app itself: the page object of
      // the run does not survive the crash of its process, the window does)
      const crashCard = '.crash-card';
      const shown = await until(
        () =>
          app.evaluate(({ BrowserWindow }, selector) => {
            const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'Orkosi');
            if (!w || w.webContents.isCrashed() || w.webContents.isLoading()) return null;
            return w.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(selector)})?.innerText || null`);
          }, crashCard),
        { ms: 30000, what: 'the window back with the crash card' },
      );
      assert.match(shown, /The window stopped working[\s\S]*It was opened again[\s\S]*export the diagnostics/);
    } finally {
      await close(app);
      await hostGone(userData);
    }

    // the app opened again after that: the same card, until the export (or "Not now") puts it away
    const again = await launch({
      userData,
      env: { ORKOSI_DESKTOP_ORIGIN: standIn.origin, ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces') },
    });
    const back = again.shell;
    try {
      const secondPath = path.join(dir, 'export-2');
      await again.app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
      }, secondPath);
      const crashCard = '.crash-card';
      const card = '.card[aria-label="Diagnostics"]';
      const gone = lines().find((l) => l.message === 'The window stopped working.');
      await back.waitForSelector(crashCard);
      assert.match(await back.innerText(crashCard), /The window stopped working[\s\S]*It was opened again[\s\S]*export the diagnostics/);
      await shot(back, 'd2-crash-card');
      await back.click(`${crashCard} button:has-text("Export diagnostics")`);
      const second = await exportedZip(back, secondPath);
      assert.deepEqual(
        [...second.keys()],
        ['README.txt', 'about.json', 'settings.json', 'logs/app.log', 'logs/terminals.log', 'crash.json'],
      );
      const crash = JSON.parse(second.get('crash.json').toString());
      assert.deepEqual([crash.kind, crash.reason, crash.seen], ['window', gone.detail.reason, false]);
      noSecret([...second.values()].map((b) => b.toString('utf8')).join('\n'), 'the second export');
      // exported: the card is put away, and stays away after the window is drawn again
      await back.waitForSelector(crashCard, { state: 'detached' });
      const kept = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8'));
      assert.equal(kept.lastCrash.seen, true);
      await back.reload();
      await back.waitForSelector('.rail');
      await sleep(500);
      assert.equal(await back.locator(crashCard).count(), 0);
      // Settings says when the window last stopped working
      await back.click('button[aria-label="App settings"]');
      await back.waitForSelector(`${card} .diag-words:has-text("The window last stopped working")`);
      // the log emptied
      await back.click(`${card} button:has-text("Empty the log")`);
      await back.waitForSelector(`${card} .diag-words:has-text("Nothing written yet.")`);
      assert.equal(readLog(), '');
      await shot(back, 'd3-settings-after');
    } finally {
      await close(again.app);
      await hostGone(userData);
    }
  },
);
