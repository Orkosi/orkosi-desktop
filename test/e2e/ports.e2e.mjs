/**
 * ports.e2e.mjs — the ports the programs of a folder listen on, in the real window: a small site started in the
 * folder shows in the list, opens in the preview from there, and is stopped from there. The program is a real one
 * (node, serving one page from the folder); the system's own tools say that it listens. Then a note is kept on
 * the folder.
 *
 *   node --test test/e2e/ports.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch, close } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const SITE = `const s = require('http').createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  r.end('<title>My site</title><h1>Opening hours</h1>');
});
s.listen(0, '127.0.0.1', () => console.log(s.address().port));`;

test(
  'ports: a site started in a folder is listed, opened in the preview and stopped',
  { skip: process.platform === 'win32', timeout: 120000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
    const shots = process.env.SHOTS || null;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const repo = path.join(dir, 'my-site');
    fs.mkdirSync(repo);
    git(repo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');

    const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
    const { app, shell } = await launch({
      userData: path.join(dir, 'profile'),
      env: { ORKOSI_DESKTOP_ORIGIN: standIn.origin, ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces') },
    });
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    let site = null;

    try {
      await shell.click('button[aria-label="Build"]');
      await shell.click('text=Open a folder without connecting');
      await shell.waitForSelector('.ws');
      await shell.click('.side-tabs [role=tab]:has-text("Ports")');
      await shell.waitForSelector('.ws-side:has-text("No program of this folder listens on a port now.")');

      // a program of the folder starts to listen: it is in the list within a few seconds, by its port and its name
      site = spawn(process.execPath, ['-e', SITE], { cwd: repo, stdio: ['ignore', 'pipe', 'inherit'] });
      const [first] = await once(site.stdout, 'data');
      const port = Number(String(first).trim());
      await shell.waitForSelector(`.port-row:has-text("localhost:${port}")`, { timeout: 20000 });
      assert.equal(await shell.locator('.port-row').count(), 1, 'only the programs of this folder');
      assert.match(await shell.innerText('.port-row'), new RegExp(`localhost:${port}\\s+node`, 'i'));
      await shot('90-ports');

      // it opens in the preview
      const opened = app.waitForEvent('window');
      await shell.click('.port-open');
      const preview = await opened;
      await preview.waitForSelector('h1:has-text("Opening hours")');
      assert.equal(new URL(preview.url()).port, String(port));
      await preview.close();

      // and its program is stopped from the list
      const gone = once(site, 'exit');
      await shell.click(`[aria-label="Stop the program on port ${port}"]`);
      await gone;
      await shell.waitForSelector('.port-row', { state: 'detached' });
      await shell.waitForSelector('.ws-side:has-text("No program of this folder listens on a port now.")');

      // a note of the person's own on the folder: written from its menu, shown under its name, kept
      await shell.click('.ws .bar [aria-label="More"]');
      await shell.click('.menu >> text=Write a note');
      await shell.fill('[aria-label="The note"]', 'Waits for the new logo');
      await shell.click('.dialog button[type=submit]');
      await shell.waitForSelector('.rail .ws-row .ws-note:has-text("Waits for the new logo")');
      await shot('91-a-note');
      const kept = JSON.parse(fs.readFileSync(path.join(dir, 'profile', 'settings.json'), 'utf8')).workspaces[0];
      assert.equal(kept.note, 'Waits for the new logo');
      await shell.click('.ws .bar [aria-label="More"]');
      await shell.click('.menu >> text=Change the note');
      assert.equal(await shell.inputValue('[aria-label="The note"]'), 'Waits for the new logo');
      await shell.fill('[aria-label="The note"]', '');
      await shell.click('.dialog button[type=submit]');
      await shell.waitForSelector('.rail .ws-row .ws-note', { state: 'detached' });
      assert.deepEqual(errors, []);
    } catch (err) {
      await shot('failed');
      throw err;
    } finally {
      if (site && site.exitCode === null && site.signalCode === null) site.kill('SIGKILL');
      await close(app);
      await standIn.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
