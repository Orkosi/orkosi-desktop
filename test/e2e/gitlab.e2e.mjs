/**
 * gitlab.e2e.mjs — a folder whose repository is on GitLab, in the real window: its issues and merge requests are
 * places to start a branch from, a merge request is opened for a pushed branch, and what its pipeline and its review
 * say is shown beside the changes and handed to the coding tool. GitLab's own command-line tool is a stand-in
 * (test/glab-stand-in.js), the coding tool too, and the remote is a bare repository on this disk: no GitLab is
 * reached.
 *
 *   node --test test/e2e/gitlab.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import standInGlab from '../glab-stand-in.js';

const FAKE_TOOL = `#!/bin/sh
# a stand-in coding tool: says what it was told, then says back whatever it hears
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
for arg in "$@"; do last="$arg"; done
echo "STAND-IN TOOL started on $(git branch --show-current)"
echo "TOLD: $last"
while IFS= read -r more; do echo "HEARD: $more"; done
`;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const LAB = 'https://gitlab.com/example/my-site.git';

test('GitLab: issues and merge requests to start from, a merge request opened, its pipeline and review', { timeout: 180000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), FAKE_TOOL, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'glab'), standInGlab.FAKE_GLAB, { mode: 0o755 });

  const repo = path.join(dir, 'my-site');
  const remote = path.join(dir, 'my-site.git');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');
  git(dir, 'clone', '-q', '--bare', repo, remote);
  git(repo, 'remote', 'add', 'origin', remote);
  git(repo, 'config', 'user.name', 'Me');
  git(repo, 'config', 'user.email', 'me@example.test');

  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const { app, shell } = await launch({
    userData: path.join(dir, 'profile'),
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);
  // a terminal breaks a long line where it must: the words are compared without their spaces
  const screenSays = (words) =>
    shell.waitForFunction(
      (wanted) => window.orkosiScreens().some((text) => text.replace(/\s+/g, '').includes(wanted)),
      words.replace(/\s+/g, ''),
      { timeout: 20000 },
    );

  try {
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');

    // Settings says which GitLabs the person's own glab is signed in to
    await shell.click('button[aria-label="App settings"]');
    await shell.waitForSelector('[aria-label="GitLab"]:has-text("Signed in to gitlab.com, git.example.org")');
    assert.match(await shell.textContent('[aria-label="GitLab"]'), /Ready/);
    await shot('80-settings-gitlab');
    await shell.click('button[aria-label="Build"]');
    await shell.waitForSelector('.ws');

    // a repository of GitLab: its open issues and its open merge requests are places to start from
    git(repo, 'remote', 'set-url', 'origin', LAB);
    await shell.click('.ws .ws-actions >> text=New branch');
    await shell.waitForSelector('[aria-label="Open issues"] .issue');
    assert.deepEqual(await shell.$$eval('[aria-label="Open issues"] .issue-title', (els) => els.map((el) => el.textContent)), [
      'Show the opening hours on the contact page',
      'A footer with the address',
    ]);
    await shell.waitForSelector('[aria-label="Open merge requests"] .issue');
    assert.match(
      await shell.innerText('[aria-label="Open merge requests"] .issue >> nth=0'),
      /!14\s+A footer with the address\s+draft\s+ana/,
    );
    assert.match(await shell.textContent('.dialog'), /Or open a merge request: its branch as it is/);
    await shell.click('[aria-label="Open merge requests"] .issue >> nth=0');
    assert.match(
      await shell.textContent('.issue-told'),
      /The tool started there is told: Review merge request !14 of this repository \(A footer with the address\)\. Read it first with: glab mr view 14 and glab mr diff 14\./,
    );
    // an issue: the branch is named after it, and the tool is told to read it with GitLab's own tool
    await shell.click('[aria-label="Open issues"] .issue >> nth=0');
    assert.equal(await shell.inputValue('.dialog input >> nth=0'), 'issue-7-show-the-opening-hours-on-the-contact-pa');
    assert.match(
      await shell.textContent('.issue-told'),
      /The tool started there is told: Work on issue #7 of this repository \(Show the opening hours on the contact page\)\. Read it first with: glab issue view 7\./,
    );
    await shot('81-gitlab-places-to-start');
    // (the remote of this test is on this disk: it is given back before git is asked to reach it)
    git(repo, 'remote', 'set-url', 'origin', remote);
    await shell.click('.dialog button[type=submit]');
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent.startsWith('my-site · issue-7'));
    assert.match(await shell.textContent('.ws .empty h2'), /Start Claude Code on issue #7/);
    await shell.click('button:has-text("Start Claude Code")');
    await screenSays(
      'TOLD: Work on issue #7 of this repository (Show the opening hours on the contact page). Read it first with: glab issue view 7.',
    );

    // work on the branch, saved and sent
    const folder = path.join(dir, 'workspaces', 'local', 'my-site', 'issue-7-show-the-opening-hours-on-the-contact-pa');
    fs.writeFileSync(path.join(folder, 'hours.md'), '## Opening hours\n\nMonday to Friday 8:00 to 18:00\n');
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.waitForSelector('.files .file:has-text("hours.md")');
    await shell.click('.ws .ws-actions >> text=Commit');
    await shell.waitForSelector('.dialog input.input');
    await shell.fill('.dialog input.input', 'Add the opening hours');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForSelector('.commits li');
    await shell.click('.ws .ws-actions >> text=Push');
    await shell.waitForSelector('.toast-ok');
    assert.equal(git(remote, 'log', '--format=%s', '-1', 'issue-7-show-the-opening-hours-on-the-contact-pa'), 'Add the opening hours');

    // no merge request yet: one is opened from here, with the commit's own words as its title
    assert.equal(await shell.isVisible('.pull'), false, 'a folder that is on neither GitHub nor GitLab is never asked about');
    git(folder, 'remote', 'set-url', 'origin', LAB);
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.waitForSelector('.pull:has-text("This branch has no merge request yet.")');
    await shell.click('.pull button:has-text("Open a merge request")');
    await shell.waitForSelector('.dialog h2:has-text("Open a merge request")');
    assert.match(
      await shell.textContent('.dialog p.muted'),
      /It is opened on GitLab in your name, with the GitLab tool of this computer\./,
    );
    assert.equal(await shell.inputValue('.dialog input.input'), 'Add the opening hours');
    await shell.fill('.dialog textarea', 'The hours of the shop, on a page of their own.');
    await shot('82-open-a-merge-request');
    // (the stand-in knows the merge request of one branch: the name it is asked for is the one it answers)
    fs.writeFileSync(
      path.join(bin, 'glab'),
      standInGlab.FAKE_GLAB.replaceAll('feat%2Fhours', 'issue-7-show-the-opening-hours-on-the-contact-pa'),
      { mode: 0o755 },
    );
    await shell.click('.dialog button[type=submit]');
    await shell.waitForSelector('.pull-title');
    assert.deepEqual(fs.readFileSync(path.join(bin, 'mr-created'), 'utf8').trim().split('\n'), [
      'mr',
      'create',
      '--source-branch',
      'issue-7-show-the-opening-hours-on-the-contact-pa',
      '--title',
      'Add the opening hours',
      '--description',
      'The hours of the shop, on a page of their own.',
      '--yes',
    ]);
    assert.match(await shell.textContent('.pull-title'), /!12 Add the opening hours/);
    assert.match(await shell.textContent('.ws-side'), /Merge request/);
    assert.match(await shell.textContent('.pull'), /Open.*Changes asked for/);
    // its pipeline failed: the jobs that did are named
    assert.match(await shell.textContent('.pull-checks'), /1 of 1 checks failed/);
    assert.deepEqual(await shell.$$eval('.pull-failing li', (els) => els.map((el) => el.textContent)), ['unit tests', 'lint']);
    // what the review still asks for (the thread that was resolved is not listed)
    assert.match(await shell.textContent('.ws-side'), /Review asks for \(2\)/);
    assert.deepEqual(await shell.$$eval('.pull-thread', (els) => els.map((el) => el.innerText.replace(/\s+/g, ' ').trim())), [
      'ana Close, one thing left.',
      'hours.md:3 ana Saturday is missing.',
    ]);
    await shot('83-merge-request');
    // handed to the coding tool at work in the folder, in GitLab's own words
    await shell.click('.ws-side button:has-text("Hand them to Claude Code")');
    await screenSays('HEARD: The review of merge request !12 of this branch asks for changes:');
    await screenSays('HEARD: - In hours.md, line 3: ana: Saturday is missing.');
    await shell.click('.ws-side button:has-text("Ask Claude Code to fix them")');
    // (the stand-in hears a line when it ends: the second message closes the last line of the first)
    await screenSays(
      'Do not push.These checks unit tests, lint failed on merge request !12 of this branch. Read what they say (glab ci view, then glab ci trace for the job)',
    );

    // every question went to the person's own glab for gitlab.com
    const asked = fs.readFileSync(path.join(bin, 'glab-asked'), 'utf8');
    assert.match(asked, /^gitlab\.com api projects\/example%2Fmy-site\/merge_requests\/12\/discussions\?per_page=100$/m);

    // merged: the folder has done its work
    fs.writeFileSync(path.join(bin, 'mr-merged'), '');
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.waitForSelector('.pull-merged');
    assert.match(await shell.textContent('.pull-merged'), /Merged: this branch.s work is in\./);
    assert.equal(await shell.isVisible('.pull-review'), false, 'a merged merge request asks for nothing more');
    await shot('84-merged');
    assert.deepEqual(errors, []);
  } catch (err) {
    await shot('failed');
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
