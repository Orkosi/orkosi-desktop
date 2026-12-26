/**
 * triggers.e2e.mjs — a tool started when something happens, in the real window against a stand-in Gitea: a pull
 * request opened on the folder's repository, then updated, fires the trigger once each time and not again; a check
 * of the branch's pull request going red fires once; a file written in the folder fires; the note under the event
 * says what is read and how often, or why it cannot be (no Orkosi connection, a place outside the folder); a
 * trigger is paused and removed. Gitea is a stand-in on this computer: none is reached, and nothing listens.
 *
 *   node --test test/e2e/triggers.e2e.mjs          SHOTS=<dir> keeps a screenshot of the steps; SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { git, startInFolders } from './folder-helper.mjs';

const TOKEN = 'a1b2c3d4e5'.repeat(4);
const SHA = (n) => String(n).repeat(40).slice(0, 40);

/** A stand-in for a Gitea: one token, one person, the pull requests of ana/site and the statuses of their commits. */
function startGitea() {
  const asked = [];
  const state = {
    pulls: [
      // the folder's own branch (main) has a pull request whose checks are green at first
      { number: 7, title: 'Main into dev', branch: 'main', base: 'dev', sha: SHA(7), updated_at: '2026-12-20T10:00:00Z' },
    ],
    statuses: { [SHA(7)]: [{ context: 'lint', status: 'success', description: 'All good', target_url: '/ana/site/actions/runs/1' }] },
  };
  const pull = (p) => ({
    number: p.number,
    title: p.title,
    state: 'open',
    merged: false,
    draft: false,
    user: { login: 'ana' },
    head: { ref: p.branch, sha: p.sha, repo: { full_name: 'ana/site' } },
    base: { ref: p.base },
    updated_at: p.updated_at,
  });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const good = req.headers.authorization === `token ${TOKEN}`;
    asked.push([good ? 'signed in' : 'refused', url.pathname]);
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (!good) return send(401, { message: 'user does not exist' });
    if (url.pathname === '/api/v1/user') return send(200, { login: 'ana', full_name: 'Ana Silva' });
    if (url.pathname === '/api/v1/repos/ana/site/pulls') return send(200, state.pulls.map(pull));
    const one = /^\/api\/v1\/repos\/ana\/site\/pulls\/(\d+)$/.exec(url.pathname);
    if (one) {
      const found = state.pulls.find((p) => p.number === Number(one[1]));
      return found ? send(200, pull(found)) : send(404, { message: 'Not found' });
    }
    const status = /^\/api\/v1\/repos\/ana\/site\/commits\/([0-9a-f]{40})\/status$/.exec(url.pathname);
    if (status) return send(200, { sha: status[1], statuses: state.statuses[status[1]] || [] });
    return send(404, { message: 'No such page.' });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve({
        site: `http://127.0.0.1:${server.address().port}`,
        asked,
        state,
        close: () => new Promise((done) => server.close(done)),
      }),
    );
  });
}

test(
  'on an event: a pull request, a failing check and a file start the tool once each; the note says what is read',
  { timeout: 180000 },
  async () => {
    const run = await startInFolders();
    const { shell, shot, onScreen, open } = run;
    const gitea = await startGitea();
    // my-site's repository is on the connected Gitea
    git(run.repos[0], 'remote', 'add', 'origin', `${gitea.site}/ana/site.git`);
    const line = (words) => `.dialog .trig:has-text("${words}")`;
    const note = (words) =>
      shell.waitForFunction((wanted) => document.querySelector('.dialog .trig-note')?.textContent === wanted, words, { timeout: 15000 });
    // (the line of a trigger, found by the words of its message: the browser's own querySelector knows no :has-text)
    const lastOf = (words, pattern) =>
      shell.waitForFunction(
        ([wanted, re]) => {
          const found = [...document.querySelectorAll('.dialog .trig')].find((el) =>
            el.querySelector('.sched-message')?.textContent.includes(wanted),
          );
          return new RegExp(re).test(found?.querySelector('.trig-last')?.textContent || '');
        },
        [words, pattern],
        { timeout: 15000 },
      );
    const openDialog = async () => {
      await shell.click('.ws:visible [aria-label="On a schedule"]');
      await shell.waitForSelector('.dialog .sched-mode');
    };
    try {
      // Gitea connected in Settings, with a token of the person's own (as gitea.e2e.mjs does)
      await shell.click('button[aria-label="App settings"]');
      await shell.fill('[aria-label="Gitea address"]', gitea.site);
      await shell.fill('[aria-label="Gitea token"]', TOKEN);
      await shell.click('[aria-label="Gitea"] button:has-text("Connect")');
      await shell.waitForSelector(`[aria-label="Gitea"]:has-text("Connected as Ana Silva")`);
      await shell.click('button[aria-label="Build"]');
      await open('my-site');

      // one more, on an event: the note says what the event would read now, and how often it looks
      await openDialog();
      await shell.click('.dialog .sched-mode button:has-text("On an event")');
      assert.equal(await shell.isVisible('.dialog [aria-label="When"]'), false, 'the times give way to the events');
      await note(
        'It looks every 2 minutes; 1 open pull request now. What is there when it is kept does not start it; what comes after does.',
      );
      await shell.fill('.dialog textarea', 'Review it, then finish at once');
      await shot('74-on-an-event');
      await shell.click('.dialog button:has-text("Watch for it")');
      await lastOf('Review it', '^Looked just now · has not fired yet$');
      assert.match(
        await shell.innerText(line('Review it')),
        /When a pull request is opened or updated · Claude Code · looks every 2 minutes/,
      );
      assert.equal(await shell.inputValue('.dialog textarea'), '', 'the form is ready for one more');

      // a pull request opened on Gitea: looked at now, the tool starts in this folder and is told why
      gitea.state.pulls.push({
        number: 8,
        title: 'A new footer',
        branch: 'feature/footer',
        base: 'main',
        sha: SHA(8),
        updated_at: '2026-12-26T09:00:00Z',
      });
      await shell.click(`${line('Review it')} button:has-text("Look now")`);
      await shell.waitForSelector('.dialog', { state: 'detached' });
      await onScreen('told: Review it, then finish at once');
      await onScreen('Pull request #8 (A new footer) was opened or updated on Gitea');
      await openDialog();
      await lastOf('Review it', '^Looked just now · fired just now, finished$');
      await shell.click(`${line('Review it')} button:has-text("Its runs (1)")`);
      assert.match(
        await shell.textContent('.dialog .trig-fires .trig-about'),
        /Pull request #8 \(A new footer\) was opened or updated on Gitea: .+\/ana\/site\/pulls\/8\./,
      );
      await shot('75-it-fired');

      // the same pull request again: nothing new; updated (another commit at its head): once more
      await shell.click(`${line('Review it')} button:has-text("Look now")`);
      await shell.waitForSelector('.toast:has-text("Looked: nothing new since the last look.")');
      assert.equal((await shell.$$(`${line('Review it')} .trig-fires li`)).length, 1, 'the same pull request is not an event twice');
      gitea.state.pulls[1].sha = SHA(9);
      await shell.click(`${line('Review it')} button:has-text("Look now")`);
      await shell.waitForSelector('.dialog', { state: 'detached' });
      await openDialog();
      await shell.waitForSelector(`${line('Review it')} button:has-text("Its runs (2)")`);

      // a check of this branch's pull request: green now, so nothing; red, the tool starts once, told which check
      await shell.click('.dialog .sched-mode button:has-text("On an event")');
      await shell.selectOption('.dialog [aria-label="Event"]', 'checks');
      await note('It looks every 2 minutes; no check fails now. What is there when it is kept does not start it; what comes after does.');
      await shell.fill('.dialog textarea', 'Fix what the check says, then finish at once');
      await shell.click('.dialog button:has-text("Watch for it")');
      await lastOf('Fix what the check', '^Looked just now · has not fired yet$');
      gitea.state.statuses[SHA(7)] = [
        { context: 'lint', status: 'failure', description: '3 problems', target_url: '/ana/site/actions/runs/2' },
      ];
      await shell.click(`${line('Fix what the check')} button:has-text("Look now")`);
      await shell.waitForSelector('.dialog', { state: 'detached' });
      await onScreen('The check lint failed on pull request #7 of this branch');
      await openDialog();
      await lastOf('Fix what the check', '^Looked just now · fired just now');
      await shell.click(`${line('Fix what the check')} button:has-text("Look now")`);
      await shell.waitForSelector('.toast:has-text("Looked: nothing new since the last look.")');
      assert.equal(await shell.isVisible(`${line('Fix what the check')} button:has-text("Its runs (1)")`), true, 'still red: not again');

      // Orkosi's tasks need the connection this run does not have: the note says so, in red
      await shell.click('.dialog .sched-mode button:has-text("On an event")');
      await shell.selectOption('.dialog [aria-label="Event"]', 'task');
      await note('Connect this computer to Orkosi first (Settings).');
      assert.equal(await shell.getAttribute('.dialog .trig-note', 'class'), 'sched-next trig-note is-wrong');
      await shot('76-needs-orkosi');
      await shell.click('.dialog button:has-text("Close")');

      // a file changing, in another folder: a place outside it is refused; one written fires, with its name
      await open('my-shop');
      await openDialog();
      await shell.click('.dialog .sched-mode button:has-text("On an event")');
      await shell.selectOption('.dialog [aria-label="Event"]', 'file');
      await shell.fill('.dialog [aria-label="Folder or file to watch"]', '../my-site');
      await note('Name a folder or a file inside this folder, like src or docs/notes.md.');
      await shell.fill('.dialog [aria-label="Folder or file to watch"]', '');
      await note('It looks every 30 seconds; 1 file watched. What is there when it is kept does not start it; what comes after does.');
      await shell.fill('.dialog textarea', 'Tell me what changed, then finish at once');
      await shell.click('.dialog button:has-text("Watch for it")');
      await lastOf('Tell me what changed', '^Looked just now · has not fired yet$');
      fs.writeFileSync(path.join(run.repos[1], 'notes.txt'), 'Call the supplier.\n');
      await shell.click(`${line('Tell me what changed')} button:has-text("Look now")`);
      await shell.waitForSelector('.dialog', { state: 'detached' });
      await onScreen('notes.txt changed.');
      await openDialog();
      await lastOf('Tell me what changed', '^Looked just now · fired just now');

      // paused: said so, and nothing is looked at; removed, it is gone
      await shell.click(`${line('Tell me what changed')} input[type=checkbox]`);
      await shell.waitForFunction(() => document.querySelector('.dialog .trig')?.textContent.includes('· paused'));
      await shot('77-paused');
      const kept = run.kept().triggers;
      assert.equal(kept.length, 3);
      assert.deepEqual(
        kept.map((t) => [t.event.kind, t.on]),
        [
          ['pull', true],
          ['checks', true],
          ['file', false],
        ],
      );
      assert.equal(kept[2].seen, null, 'paused: it starts from what is there when it is turned on again');
      await shell.click(`${line('Tell me what changed')} [title="Remove"]`);
      await shell.waitForSelector('.dialog .trig', { state: 'detached' });
      assert.equal(run.kept().triggers.length, 2);
      await shell.click('.dialog button:has-text("Close")');

      // Gitea was asked only for what it has (the person, the pull requests, their statuses): nothing else, no webhook
      assert.deepEqual([...new Set(gitea.asked.map(([how]) => how))], ['signed in']);
      assert.deepEqual(
        [
          ...new Set(
            gitea.asked.map(([, where]) => where.replace(/\/pulls\/\d+$/, '/pulls/N').replace(/\/commits\/[0-9a-f]+\//, '/commits/SHA/')),
          ),
        ].sort(),
        ['/api/v1/repos/ana/site/commits/SHA/status', '/api/v1/repos/ana/site/pulls', '/api/v1/repos/ana/site/pulls/N', '/api/v1/user'],
      );
      assert.deepEqual(run.errors, []);
    } catch (err) {
      await shot('triggers-failed');
      throw err;
    } finally {
      await run.end();
      await gitea.close();
    }
  },
);
