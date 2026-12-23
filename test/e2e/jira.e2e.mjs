/**
 * jira.e2e.mjs — Jira in the real window: connected in Settings with an address, an e-mail and a token (a sign-in
 * it does not accept is not kept), its issues offered when a branch is started, and what the chosen one says
 * written into the new folder for the coding tool. Jira is a stand-in on this computer: no Jira is reached.
 *
 *   node --test test/e2e/jira.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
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
const EMAIL = 'ana@example.test';
const TOKEN = `jira-token-${'ab12'.repeat(6)}`;

/** A stand-in for a Jira a company runs itself: it knows one sign-in, one person and the issues assigned to them. */
function startJira() {
  const asked = [];
  const good = `Basic ${Buffer.from(`${EMAIL}:${TOKEN}`).toString('base64')}`;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    asked.push([req.headers.authorization === good ? 'signed in' : 'refused', url.pathname, url.searchParams.get('jql')]);
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (req.headers.authorization !== good) return send(401, { errorMessages: ['You are not authenticated.'] });
    if (url.pathname === '/rest/api/2/myself') return send(200, { displayName: 'Ana Silva' });
    if (url.pathname === '/rest/api/2/search')
      return send(200, {
        issues: [
          {
            key: 'SHOP-12',
            fields: {
              summary: 'Opening hours on the contact page',
              status: { name: 'In Progress' },
              description: 'Show them under the address.',
            },
          },
          { key: 'SHOP-13', fields: { summary: 'A darker footer', status: { name: 'To Do' }, description: null } },
        ],
      });
    return send(404, { errorMessages: ['No such page.'] });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve({ site: `http://127.0.0.1:${server.address().port}`, asked, close: () => new Promise((done) => server.close(done)) }),
    );
  });
}

test('Jira: connected with a sign-in of the person’s own, and an issue of theirs starts a branch', { timeout: 120000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');

  const jira = await startJira();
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

    // a sign-in Jira does not accept is not kept; the right one connects, and its token is in no file as it was written
    await shell.click('button[aria-label="App settings"]');
    await shell.fill('[aria-label="Jira address"]', jira.site);
    await shell.fill('[aria-label="Jira e-mail"]', EMAIL);
    await shell.fill('[aria-label="Jira token"]', 'not-the-token-0000');
    await shell.click('[aria-label="Jira"] button:has-text("Connect")');
    await shell.waitForSelector('.toast:has-text("Jira does not accept this sign-in")');
    assert.equal(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).jiraSite || '', '');
    await shell.fill('[aria-label="Jira token"]', TOKEN);
    await shell.click('[aria-label="Jira"] button:has-text("Connect")');
    await shell.waitForSelector(`[aria-label="Jira"]:has-text("Connected as Ana Silva to ${jira.site}")`);
    assert.equal(await shell.isVisible('[aria-label="Jira token"]'), false);
    const kept = fs.readFileSync(path.join(userData, 'settings.json'), 'utf8');
    assert.equal(JSON.parse(kept).jiraSite, jira.site);
    assert.equal(kept.includes(TOKEN), false, 'the token is kept by the keychain, not written as it is');
    await shot('95-jira-connected');

    // a branch started from an issue of Jira: named after it, with what the issue says in the folder
    await shell.click('button[aria-label="Build"]');
    await shell.click('.ws .ws-actions >> text=New branch');
    await shell.waitForSelector('[aria-label="Jira issues"] .issue');
    assert.deepEqual(
      await shell.$$eval('[aria-label="Jira issues"] .issue', (els) =>
        els.map((el) => [...el.querySelectorAll('span')].map((s) => s.textContent)),
      ),
      [
        ['SHOP-12', 'Opening hours on the contact page', 'In Progress'],
        ['SHOP-13', 'A darker footer', 'To Do'],
      ],
    );
    await shell.click('[aria-label="Jira issues"] .issue:has-text("SHOP-12")');
    assert.equal(await shell.inputValue('.dialog input.mono'), 'shop-12-opening-hours-on-the-contact-page');
    assert.match(
      await shell.textContent('.issue-told'),
      /Work on Jira issue SHOP-12 \(Opening hours on the contact page\)\. Read \.orkosi\/ISSUE\.md first/,
    );
    await shot('96-an-issue-of-jira');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForFunction(
      () => document.querySelector('.ws .bar-title')?.textContent === 'my-site · shop-12-opening-hours-on-the-contact-page',
    );
    const made = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).workspaces.find((w) => w.linear);
    assert.deepEqual(made.linear, {
      id: 'SHOP-12',
      title: 'Opening hours on the contact page',
      url: `${jira.site}/browse/SHOP-12`,
      from: 'Jira',
    });
    const note = fs.readFileSync(path.join(made.dir, '.orkosi', 'ISSUE.md'), 'utf8');
    assert.match(
      note,
      /^# SHOP-12: Opening hours on the contact page\n\nJira: http:\/\/127\.0\.0\.1:\d+\/browse\/SHOP-12\nState: In Progress\n/,
    );
    assert.match(note, /Show them under the address\./);
    assert.equal(git(made.dir, 'status', '--porcelain'), '', 'the note is in no commit');

    // what Jira was asked: who the person is, then the issues assigned to them that are not done
    assert.deepEqual(
      jira.asked.filter(([how]) => how === 'signed in').map(([, where]) => where),
      ['/rest/api/2/myself', '/rest/api/2/search'],
    );
    assert.equal(jira.asked.at(-1)[2], 'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC');

    // connected again (to what may be another Jira): an issue listed from the one before starts nothing
    const stale = await shell.evaluate(
      async ([site, email, token]) => {
        const listed = (await window.desktop.invoke('jira:issues')).value.issues.map((i) => i.id);
        const again = await window.desktop.invoke('jira:connect', { site, email, token });
        const from = (await window.desktop.invoke('ws:list')).value[0].id;
        const made = await window.desktop.invoke('ws:add-worktree', { fromId: from, branch: 'from-a-list-of-before', jira: 'SHOP-13' });
        return [listed, again.ok, made.ok ? 'made' : made.error.message];
      },
      [jira.site, EMAIL, TOKEN],
    );
    assert.deepEqual(stale, [['SHOP-12', 'SHOP-13'], true, 'That issue is no longer in the list.']);

    // disconnected: the token is gone from this computer and the issues are no longer asked for
    await shell.click('button[aria-label="App settings"]');
    await shell.click('[aria-label="Jira"] button:has-text("Disconnect")');
    await shell.waitForSelector('[aria-label="Jira token"]');
    const calls = jira.asked.length;
    const after = await shell.evaluate(async () => (await window.desktop.invoke('jira:issues')).value);
    assert.deepEqual([after, jira.asked.length], [{ connected: false, issues: [] }, calls]);
    assert.deepEqual(errors, []);
  } catch (err) {
    await shot('failed');
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    await jira.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
