/**
 * azure.e2e.mjs — Azure DevOps in the real window: connected in Settings with an organization and a personal access
 * token (one it does not accept is not kept), its work items offered when a branch is started and the chosen one
 * written into the new folder for the coding tool, the pull request of a folder's branch shown with its checks, the
 * repository's open pull requests offered as places to start from, and the guard that only a work item the last
 * list showed can start a branch. Azure DevOps is a stand-in on this computer: none is reached.
 *
 *   node --test test/e2e/azure.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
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
const TOKEN = `pat${'ab12cd34'.repeat(6)}`;
const ME = 'd6245f20-2af8-44f4-9451-8107cb2767db';
const REPO = '3411ebc1-d5aa-464f-9615-0b527bc66719';
const BRANCH = 'ab-300-opening-hours-on-the-contact-page';

/** A stand-in for an Azure DevOps organization "acme": one token, one person, their work items, a repository's pull requests. */
function startAzure() {
  const asked = [];
  const good = `Basic ${Buffer.from(`:${TOKEN}`).toString('base64')}`;
  const pull = (id, branch, more) => ({
    repository: { id: REPO, name: 'site', url: 'https://elsewhere.example/steal', project: { name: 'Shop' } },
    pullRequestId: id,
    status: 'active',
    sourceRefName: `refs/heads/${branch}`,
    targetRefName: 'refs/heads/main',
    creationDate: `2026-12-${String(id).padStart(2, '0')}T10:00:00Z`,
    ...more,
  });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    asked.push([req.headers.authorization === good ? 'signed in' : 'refused', url.pathname, req.method]);
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (req.headers.authorization !== good) return send(401, { message: 'TF400813: The user is not authorized to access this resource.' });
    if (url.pathname === '/acme/_apis/connectionData')
      return send(200, { authenticatedUser: { id: ME, descriptor: 'aad.YTkz', providerDisplayName: 'Ana Silva' } });
    if (url.pathname === '/acme/_apis/wit/wiql') return send(200, { queryType: 'flat', workItems: [{ id: 300 }, { id: 301 }] });
    if (url.pathname === '/acme/_apis/wit/workitems')
      return send(200, {
        value: [
          {
            id: 300,
            fields: {
              'System.TeamProject': 'Shop',
              'System.Title': 'Opening hours on the contact page',
              'System.State': 'Active',
              'System.Description': '<div>Show them <b>under</b> the address.</div>',
            },
          },
          { id: 301, fields: { 'System.TeamProject': 'Shop', 'System.Title': 'A darker footer', 'System.State': 'New' } },
        ],
      });
    if (url.pathname === '/acme/Shop/_apis/git/repositories/site/pullrequests')
      return send(200, {
        value: [
          pull(22, BRANCH, { title: 'Opening hours', createdBy: { id: ME, displayName: 'Ana Silva' } }),
          pull(23, 'feat/footer', { title: 'A footer with the address', isDraft: true, createdBy: { id: 'other', displayName: 'ana' } }),
        ],
      });
    if (url.pathname === `/acme/Shop/_apis/git/repositories/${REPO}/pullRequests/22/statuses`)
      return send(200, {
        value: [
          {
            id: 1,
            state: 'succeeded',
            description: 'built',
            context: { name: 'build', genre: 'ci' },
            targetUrl: 'https://elsewhere.example',
          },
          { id: 2, state: 'failed', description: 'two errors', context: { name: 'lint', genre: 'ci' } },
        ],
      });
    return send(404, { message: 'No such page.' });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve({
        site: `http://127.0.0.1:${server.address().port}/acme`,
        asked,
        close: () => new Promise((done) => server.close(done)),
      }),
    );
  });
}

test(
  'Azure DevOps: connected with a token of the person’s own; a work item starts a branch; a pull request and its checks',
  { timeout: 150000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
    const shots = process.env.SHOTS || null;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const repo = path.join(dir, 'my-site');
    const remote = path.join(dir, 'my-site.git');
    fs.mkdirSync(repo);
    git(repo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');
    git(dir, 'clone', '-q', '--bare', repo, remote);
    git(repo, 'remote', 'add', 'origin', remote);

    const azure = await startAzure();
    const onAzure = `${azure.site}/Shop/_git/site`; // the repository's address on the stand-in, as a remote would name it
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
    const signedIn = () => azure.asked.filter(([how]) => how === 'signed in').map(([, where]) => where);
    // what the app keeps apart from its settings (a test run has no keychain: the file itself says which secrets it holds)
    const secretsOf = () => {
      const file = path.join(userData, 'secrets.json');
      return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    };

    try {
      await shell.click('button[aria-label="Build"]');
      await shell.click('text=Open a folder without connecting');
      await shell.waitForSelector('.ws');

      // a token Azure does not accept is not kept; the right one connects, and it is in no file as it was written
      await shell.click('button[aria-label="App settings"]');
      assert.match(
        await shell.innerText('[aria-label="Azure DevOps"]'),
        /personal access token of your own, sent to Azure DevOps only and kept in a file on this computer that only you can read/,
      );
      await shell.fill('[aria-label="Azure DevOps organization"]', azure.site);
      await shell.fill('[aria-label="Azure DevOps token"]', 'not-the-token-0000');
      await shell.click('[aria-label="Azure DevOps"] button:has-text("Connect")');
      await shell.waitForSelector('.toast:has-text("Azure DevOps does not accept this token")');
      assert.equal(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).azureSite || '', '');
      assert.equal('azure' in secretsOf(), false, 'a token that does not work is in no file');
      await shell.fill('[aria-label="Azure DevOps token"]', TOKEN);
      await shell.click('[aria-label="Azure DevOps"] button:has-text("Connect")');
      await shell.waitForSelector(`[aria-label="Azure DevOps"]:has-text("Connected as Ana Silva to ${azure.site}")`);
      assert.equal(await shell.isVisible('[aria-label="Azure DevOps token"]'), false);
      const kept = fs.readFileSync(path.join(userData, 'settings.json'), 'utf8');
      assert.equal(JSON.parse(kept).azureSite, azure.site);
      assert.equal(kept.includes(TOKEN), false, 'the token is not in the settings: it is kept apart, as a secret');
      // (a file's mode is a POSIX thing; on Windows the person's own folders are theirs by the system's rights)
      if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(userData, 'secrets.json')).mode & 0o777, 0o600);
      await shot('99-azure-connected');

      // a branch started from a work item: named after it, with what the item says in the folder
      await shell.click('button[aria-label="Build"]');
      await shell.click('.ws .ws-actions >> text=New branch');
      await shell.waitForSelector('[aria-label="Azure DevOps work items"] .issue');
      assert.deepEqual(
        await shell.$$eval('[aria-label="Azure DevOps work items"] .issue', (els) =>
          els.map((el) => [...el.querySelectorAll('span')].map((s) => s.textContent)),
        ),
        [
          ['AB#300', 'Opening hours on the contact page', 'Active'],
          ['AB#301', 'A darker footer', 'New'],
        ],
      );
      assert.equal(await shell.isVisible('[aria-label="Open pull requests"]'), false, 'a folder that is not on Azure is never asked about');
      await shell.click('[aria-label="Azure DevOps work items"] .issue:has-text("AB#300")');
      assert.equal(await shell.inputValue('.dialog input.mono'), BRANCH);
      assert.match(
        await shell.textContent('.issue-told'),
        /Work on Azure DevOps issue AB#300 \(Opening hours on the contact page\)\. Read \.orkosi\/ISSUE\.md first/,
      );
      await shot('99a-a-work-item-of-azure');
      await shell.click('.dialog button[type=submit]');
      await shell.waitForFunction((want) => document.querySelector('.ws .bar-title')?.textContent === want, `my-site · ${BRANCH}`);
      const made = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).workspaces.find((w) => w.linear);
      assert.deepEqual(made.linear, {
        id: 'AB#300',
        title: 'Opening hours on the contact page',
        url: `${azure.site}/Shop/_workitems/edit/300`,
        from: 'Azure DevOps',
      });
      const note = fs.readFileSync(path.join(made.dir, '.orkosi', 'ISSUE.md'), 'utf8');
      assert.match(
        note,
        /^# AB#300: Opening hours on the contact page\n\nAzure DevOps: http:\/\/127\.0\.0\.1:\d+\/acme\/Shop\/_workitems\/edit\/300\nState: Active\n/,
      );
      assert.match(note, /Show them under the address\./, 'the description, as words');
      assert.equal(git(made.dir, 'status', '--porcelain'), '', 'the note is in no commit');
      assert.deepEqual(signedIn(), ['/acme/_apis/connectionData', '/acme/_apis/wit/wiql', '/acme/_apis/wit/workitems']);

      // the repository on Azure: the pull request of this folder's branch and what its checks say, beside the changes
      git(repo, 'remote', 'set-url', 'origin', onAzure);
      await shell.click('.ws-side [aria-label="Refresh changes"]');
      await shell.waitForSelector('.pull-title');
      assert.match(await shell.textContent('.pull-title'), /#22 Opening hours/);
      assert.equal(await shell.getAttribute('.pull-title', 'title'), 'Open it on Azure DevOps');
      assert.match(await shell.textContent('.ws-side'), /Pull request/);
      assert.match(await shell.textContent('.pull-checks'), /1 of 2 checks failed/);
      assert.deepEqual(await shell.$$eval('.pull-failing li', (els) => els.map((el) => el.textContent)), ['lint']);
      assert.equal(await shell.isVisible('.pull-review'), false, 'the review is not read on Azure');
      assert.equal(await shell.isVisible('.pull-none'), false, 'nothing offers to open one: that is done on Azure itself');
      await shot('99b-a-pull-request-of-azure');
      // the repository was asked by its project and name, the statuses by the repository's id; the token went to /acme only
      // (the read the folder started as it opened may still have been under way when its address changed above, and
      // then asks the same once more: what is asked is checked, not how many times)
      assert.deepEqual(
        [...new Set(signedIn().slice(3))],
        [
          '/acme/_apis/connectionData',
          '/acme/Shop/_apis/git/repositories/site/pullrequests',
          `/acme/Shop/_apis/git/repositories/${REPO}/pullRequests/22/statuses`,
        ],
      );
      assert.ok(azure.asked.every(([, where]) => where.startsWith('/acme/')));
      // what the window is told carries no address of the answer, and the review fields it draws are there, empty
      const told = await shell.evaluate(async (id) => (await window.desktop.invoke('ws:pull-request', id)).value, made.id);
      assert.equal(JSON.stringify(told).includes('elsewhere'), false);
      assert.deepEqual(
        [told.host, told.state, told.review, told.threads, told.reviews, told.url],
        ['Azure DevOps', 'OPEN', null, [], [], `${onAzure}/pullrequest/22`],
      );
      // opening a pull request is not done from here: the app only reads them
      const refused = await shell.evaluate(
        async (id) => (await window.desktop.invoke('ws:pr-create', { id, title: 'Hours' })).error.message,
        made.id,
      );
      assert.equal(refused, 'A pull request on Azure DevOps is opened on its own site, not from here; once it exists it is shown here.');

      // its open pull requests are places to start from: one from another branch, opened in a folder of its own
      const other = path.join(dir, 'ana');
      git(dir, 'clone', '-q', remote, other);
      git(other, 'checkout', '-q', '-b', 'feat/footer');
      fs.writeFileSync(path.join(other, 'footer.md'), 'The address\n');
      git(other, 'add', '-A');
      git(other, '-c', 'user.name=Ana', '-c', 'user.email=ana@example.test', 'commit', '-q', '-m', 'A footer');
      git(other, 'push', '-q', 'origin', 'feat/footer');
      await shell.click('.rail .ws-row:has(.task-title:text-is("my-site"))');
      await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'my-site');
      await shell.click('.ws .ws-actions >> text=New branch');
      await shell.waitForSelector('[aria-label="Open pull requests"] .issue');
      assert.match(await shell.textContent('.dialog'), /Or open a pull request of Azure DevOps: its branch as it is/);
      assert.deepEqual(
        await shell.$$eval('[aria-label="Open pull requests"] .issue', (els) => els.map((el) => el.innerText.replace(/\s+/g, ' ').trim())),
        ['#23 A footer with the address draft ana', '#22 Opening hours Ana Silva'],
      );
      await shell.click('[aria-label="Open pull requests"] .issue:has-text("#23")');
      assert.equal(await shell.inputValue('.dialog input >> nth=0'), 'feat/footer');
      assert.equal(await shell.isDisabled('.dialog input >> nth=0'), true, 'the branch of a pull request is the one it has');
      assert.match(
        await shell.textContent('.issue-told'),
        /The tool started there is told: Review pull request #23 of this repository \(A footer with the address\), on Azure DevOps: http:\/\/127\.0\.0\.1:\d+\/acme\/Shop\/_git\/site\/pullrequest\/23\. Its branch is checked out here: read what it changes first with git log and git diff against origin\/main\./,
      );
      await shot('99c-pull-requests-of-azure');
      // (the remote of this test is on this disk: it is given back before git is asked to reach it)
      git(repo, 'remote', 'set-url', 'origin', remote);
      await shell.click('.dialog button[type=submit]:has-text("Open it")');
      await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent.startsWith('my-site · feat/footer'));
      const pullFolder = path.join(dir, 'workspaces', 'local', 'my-site', 'feat-footer');
      assert.equal(fs.readFileSync(path.join(pullFolder, 'footer.md'), 'utf8'), 'The address\n');
      const opened = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).workspaces.find((w) => w.pull);
      assert.deepEqual(opened.pull, { number: 23, title: 'A footer with the address', url: `${onAzure}/pullrequest/23` });

      // connected again (to what may be another organization): a work item listed from the one before starts nothing
      const stale = await shell.evaluate(
        async ([organization, token]) => {
          const listed = (await window.desktop.invoke('azure:items')).value.issues.map((i) => i.id);
          const again = await window.desktop.invoke('azure:connect', { organization, token });
          const from = (await window.desktop.invoke('ws:list')).value.find((w) => w.title === 'my-site').id;
          const made = await window.desktop.invoke('ws:add-worktree', { fromId: from, branch: 'from-a-list-of-before', azure: 'AB#301' });
          return [listed, again.ok, made.ok ? 'made' : made.error.message];
        },
        [azure.site, TOKEN],
      );
      assert.deepEqual(stale, [['AB#300', 'AB#301'], true, 'That work item is no longer in the list.']);

      // disconnected: the token is gone from this computer, and nothing is asked of Azure any more
      await shell.click('button[aria-label="App settings"]');
      await shell.click('[aria-label="Azure DevOps"] button:has-text("Disconnect")');
      await shell.waitForSelector('[aria-label="Azure DevOps token"]');
      git(repo, 'remote', 'set-url', 'origin', onAzure);
      const calls = azure.asked.length;
      const after = await shell.evaluate(
        async (id) => [
          (await window.desktop.invoke('azure:items')).value,
          (await window.desktop.invoke('ws:pull-request', id)).value.found,
        ],
        made.id,
      );
      assert.deepEqual([after, azure.asked.length], [[{ connected: false, issues: [] }, false], calls]);
      assert.equal('azure' in secretsOf(), false, 'the token is gone from this computer');
      assert.deepEqual(errors, []);
    } catch (err) {
      await shot('failed');
      throw err;
    } finally {
      await close(app);
      await standIn.close();
      await azure.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
