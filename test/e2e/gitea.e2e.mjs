/**
 * gitea.e2e.mjs — Gitea (or a Forgejo, as Codeberg is) in the real window: connected in Settings with an address
 * and a token (one it does not accept is not kept), its issues offered when a branch is started, and what the
 * chosen one says written into the new folder for the coding tool. Gitea is a stand-in on this computer: none is
 * reached.
 *
 *   node --test test/e2e/gitea.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { launch, close } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const TOKEN = 'a1b2c3d4e5'.repeat(4);

/** A stand-in for a Gitea: it knows one token, one person and the open issues assigned to them. */
function startGitea() {
  const asked = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const good = req.headers.authorization === `token ${TOKEN}`;
    asked.push([good ? 'signed in' : 'refused', url.pathname, url.search]);
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (!good) return send(401, { message: 'user does not exist' });
    if (url.pathname === '/api/v1/user') return send(200, { login: 'ana', full_name: 'Ana Silva' });
    if (url.pathname === '/api/v1/repos/issues/search')
      return send(200, [
        {
          number: 12,
          title: 'Opening hours on the contact page',
          body: 'Show them under the address.',
          html_url: 'https://elsewhere.example/ana/site/issues/12',
          pull_request: null,
          repository: { full_name: 'ana/site' },
        },
        { number: 4, title: 'A darker footer', body: '', pull_request: null, repository: { full_name: 'ana/shop' } },
      ]);
    return send(404, { message: 'No such page.' });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve({ site: `http://127.0.0.1:${server.address().port}`, asked, close: () => new Promise((done) => server.close(done)) }),
    );
  });
}

test('Gitea: connected with a token of the person’s own, and an issue of theirs starts a branch', { timeout: 120000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');

  const gitea = await startGitea();
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    env: { ORKOSI_DESKTOP_ORIGIN: standIn.origin, ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces') },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);

  try {
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');

    // a token Gitea does not accept is not kept; the right one connects, and it is in no file as it was written
    await shell.click('button[aria-label="App settings"]');
    // (a test run uses no keychain, and the app says where the token is then kept)
    assert.match(await shell.innerText('[aria-label="Gitea"]'), /kept in a file on this computer that only you can read, not encrypted/);
    await shell.fill('[aria-label="Gitea address"]', `${gitea.site}/ana/site/issues`);
    await shell.fill('[aria-label="Gitea token"]', 'not-the-token-0000');
    await shell.click('[aria-label="Gitea"] button:has-text("Connect")');
    await shell.waitForSelector('.toast:has-text("Gitea does not accept this token")');
    assert.equal(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).giteaSite || '', '');
    await shell.fill('[aria-label="Gitea token"]', TOKEN);
    await shell.click('[aria-label="Gitea"] button:has-text("Connect")');
    await shell.waitForSelector(`[aria-label="Gitea"]:has-text("Connected as Ana Silva to ${gitea.site}")`);
    assert.equal(await shell.isVisible('[aria-label="Gitea token"]'), false);
    const kept = fs.readFileSync(path.join(userData, 'settings.json'), 'utf8');
    assert.equal(JSON.parse(kept).giteaSite, gitea.site);
    assert.equal(kept.includes(TOKEN), false, 'the token is not in the settings: it is kept apart, as a secret');
    // (a file's mode is a POSIX thing; on Windows the person's own folders are theirs by the system's rights)
    if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(userData, 'secrets.json')).mode & 0o777, 0o600);
    await shot('97-gitea-connected');

    // a branch started from an issue of Gitea: named after it, with what the issue says in the folder
    await shell.click('button[aria-label="Build"]');
    await shell.click('.ws .ws-actions >> text=New branch');
    await shell.waitForSelector('[aria-label="Gitea issues"] .issue');
    assert.deepEqual(
      await shell.$$eval('[aria-label="Gitea issues"] .issue', (els) =>
        els.map((el) => [...el.querySelectorAll('span')].map((s) => s.textContent)),
      ),
      [
        ['ana/site#12', 'Opening hours on the contact page'],
        ['ana/shop#4', 'A darker footer'],
      ],
    );
    await shell.click('[aria-label="Gitea issues"] .issue:has-text("ana/site#12")');
    assert.equal(await shell.inputValue('.dialog input.mono'), 'ana-site-12-opening-hours-on-the-contact-page');
    assert.match(
      await shell.textContent('.issue-told'),
      /Work on Gitea issue ana\/site#12 \(Opening hours on the contact page\)\. Read \.orkosi\/ISSUE\.md first/,
    );
    await shot('98-an-issue-of-gitea');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForFunction(
      () => document.querySelector('.ws .bar-title')?.textContent === 'my-site · ana-site-12-opening-hours-on-the-contact-page',
    );
    const made = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).workspaces.find((w) => w.linear);
    assert.deepEqual(made.linear, {
      id: 'ana/site#12',
      title: 'Opening hours on the contact page',
      url: `${gitea.site}/ana/site/issues/12`,
      from: 'Gitea',
    });
    const note = fs.readFileSync(path.join(made.dir, '.orkosi', 'ISSUE.md'), 'utf8');
    assert.match(note, /^# ana\/site#12: Opening hours on the contact page\n\nGitea: http:\/\/127\.0\.0\.1:\d+\/ana\/site\/issues\/12\n/);
    assert.match(note, /Show them under the address\./);
    assert.equal(git(made.dir, 'status', '--porcelain'), '', 'the note is in no commit');

    assert.doesNotMatch(note, /elsewhere\.example/, 'the address is the one of the Gitea that was connected');
    // what Gitea was asked: who the person is, then the open issues assigned to them
    assert.deepEqual(
      gitea.asked.filter(([how]) => how === 'signed in').map(([, where]) => where),
      ['/api/v1/user', '/api/v1/repos/issues/search'],
    );
    assert.equal(gitea.asked.at(-1)[2], '?state=open&type=issues&assigned=true&limit=40');

    // disconnected: the token is gone from this computer and the issues are no longer asked for
    await shell.click('button[aria-label="App settings"]');
    await shell.click('[aria-label="Gitea"] button:has-text("Disconnect")');
    await shell.waitForSelector('[aria-label="Gitea token"]');
    const calls = gitea.asked.length;
    const after = await shell.evaluate(async () => (await window.desktop.invoke('gitea:issues')).value);
    assert.deepEqual([after, gitea.asked.length], [{ connected: false, issues: [] }, calls]);
    assert.deepEqual(errors, []);
  } catch (err) {
    await shot('failed');
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    await gitea.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
