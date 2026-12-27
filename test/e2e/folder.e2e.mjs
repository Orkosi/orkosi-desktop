/**
 * folder.e2e.mjs — the app used on any folder of the computer, with no Orkosi connection: open a repository, start a
 * branch in a folder of its own, let a coding tool work there, see that it waits for the person, save and send.
 * The coding tool is a stand-in (a script named `claude`) and the remote is a bare repository on this disk.
 *
 *   node --test test/e2e/folder.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { posixShell } from '../fixtures/posix-host.cjs';
import { execFileSync } from 'node:child_process';
import { launch, close, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

const FAKE_TOOL = `#!/bin/sh
# a stand-in coding tool: works, then waits for the person as a real one does
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
echo "STAND-IN TOOL started in $(basename "$PWD") on $(git branch --show-current) with $# arguments"
for arg in "$@"; do last="$arg"; done
echo "TOLD: $last"
printf '## Opening hours\\n\\nMonday to Friday 8:00 to 18:00\\n' > hours.md
# a real tool reports its state through the hook the app gave it; this one does the same
say() { printf '{"hook_event_name":"%s","session_id":"sess-4242","tool_name":"%s"}' "$1" "$2" | sh "$ORKOSI_HOOK_SCRIPT"; }
say SessionStart; say UserPromptSubmit; say PreToolUse Write
sleep 2
echo "I wrote hours.md. READY FOR YOU: shall I go on?"
say PermissionRequest Bash
read answer
say PostToolUse Bash
echo "GOT: $answer"
say Stop
# and stays, as a real one does: whatever it is told next is said back
while IFS= read -r more; do echo "HEARD: $more"; done
`;

// a stand-in for GitHub's own command-line tool: the branch has a pull request with three checks, one of them red
const FAKE_GH = `#!/bin/sh
HERE="$(dirname "$0")"
if [ "$1 $2" = "pr create" ]; then
  : > "$HERE/pr-created"
  for arg in "$@"; do printf '%s\\n' "$arg" >> "$HERE/pr-created"; done
  echo "https://github.com/example/my-site/pull/12"
  exit 0
fi
if [ "$1 $2" = "api graphql" ]; then
  cat <<'JSON'
{"data":{"repository":{"pullRequest":{
 "reviewThreads":{"nodes":[
  {"isResolved":false,"isOutdated":false,"path":"hours.md","line":3,"comments":{"nodes":[{"author":{"login":"ana"},"body":"Saturday is missing.","createdAt":"2026-12-22T10:00:00Z"}]}},
  {"isResolved":true,"isOutdated":false,"path":"README.md","line":1,"comments":{"nodes":[{"author":{"login":"ana"},"body":"Answered already.","createdAt":"2026-12-22T10:00:00Z"}]}}]},
 "reviews":{"nodes":[{"author":{"login":"ana"},"state":"CHANGES_REQUESTED","body":"Close, one thing left.","submittedAt":"2026-12-22T10:01:00Z"}]}}}}}
JSON
  exit 0
fi
if [ "$1 $2" = "pr view" ]; then
  if [ ! -f "$HERE/pr-created" ]; then echo 'no pull requests found for branch' >&2; exit 1; fi
  STATE=OPEN; [ -f "$HERE/pr-merged" ] && STATE=MERGED
  cat <<JSON
{"number":12,"title":"Add the opening hours","state":"$STATE","isDraft":false,"url":"https://github.com/example/my-site/pull/12",
 "reviewDecision":"REVIEW_REQUIRED","statusCheckRollup":[
  {"__typename":"CheckRun","name":"lint","status":"COMPLETED","conclusion":"SUCCESS"},
  {"__typename":"CheckRun","name":"tests","status":"COMPLETED","conclusion":"FAILURE"},
  {"__typename":"StatusContext","context":"preview","state":"PENDING"}]}
JSON
  exit 0
fi
if [ "$1 $2" = "pr list" ]; then
  cat <<'JSON'
[{"number":14,"title":"A footer with the address","headRefName":"feat/footer","baseRefName":"main","isCrossRepository":false,"isDraft":true,
  "url":"https://github.com/example/my-site/pull/14","author":{"login":"ana"}}]
JSON
  exit 0
fi
if [ "$1 $2" = "issue list" ]; then
  cat <<'JSON'
[{"number":7,"title":"Show the opening hours on the contact page","labels":[{"name":"bug"}],"url":"https://github.com/example/my-site/issues/7"},
 {"number":9,"title":"A footer with the address","labels":[],"url":"https://github.com/example/my-site/issues/9"}]
JSON
  exit 0
fi
exit 1
`;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

test('any folder: a branch in its own folder, a tool that waits is shown, the work is saved and sent', { timeout: 180000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), FAKE_TOOL, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });

  // a project of the person's own, with a remote
  const repo = path.join(dir, 'my-site');
  const remote = path.join(dir, 'my-site.git');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  // the project says what a new folder needs: a setup script, and an untracked file to bring along
  // (and what goes with removing one, and its own words for a coding tool that is given an issue)
  fs.writeFileSync(
    path.join(repo, 'orca.yaml'),
    [
      'scripts:',
      '  setup: echo "SETUP RAN in $(basename "$ORCA_WORKTREE_PATH")" > setup.log',
      '  archive: echo "ARCHIVED $(basename "$ORCA_WORKTREE_PATH")" >> "$ORCA_ROOT_PATH/../archived.log"',
      'issueCommand: Fix {{artifact_url}} and write a test for it.',
      '',
    ].join('\n'),
  );
  fs.writeFileSync(path.join(repo, '.gitignore'), '.env\nsetup.log\n');
  fs.writeFileSync(path.join(repo, '.worktreeinclude'), '.env\n');
  fs.writeFileSync(path.join(repo, '.env'), 'SITE_KEY=local\n');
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
  // the system's folder window cannot be driven: it answers the project
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);
  const menu = (label) =>
    app.evaluate(({ Menu }, wanted) => {
      const build = Menu.getApplicationMenu().items.find((item) => item.label === 'Build');
      build.submenu.items.find((item) => item.label === wanted).click();
    }, label);

  try {
    // no Orkosi connection is needed for a folder
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    assert.equal(await shell.textContent('.ws .bar-title'), 'my-site');
    assert.equal(await shell.isVisible('.ws .ws-actions >> text=Hand back'), false, 'only a task of an Orkosi product is handed back');
    await shot('11-folder');

    // a branch in a folder of its own
    await shell.click('.ws .ws-actions >> text=New branch');
    await shell.fill('.dialog input >> nth=0', 'feat/hours');
    await shot('12-new-branch');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'my-site · feat/hours');
    const folder = path.join(dir, 'workspaces', 'local', 'my-site', 'feat-hours');
    assert.equal(git(folder, 'branch', '--show-current'), 'feat/hours');
    assert.equal(git(repo, 'branch', '--show-current'), 'main');
    assert.equal(fs.readFileSync(path.join(folder, '.env'), 'utf8'), 'SITE_KEY=local\n', 'the untracked file came along');

    // the project's setup script runs when the person says so, in a terminal of its own
    shell.once('dialog', (dialog) => {
      assert.match(dialog.message(), /SETUP RAN/);
      dialog.accept();
    });
    await shell.click('.ws .bar [aria-label="More"]');
    await shell.click('.menu >> text=Run the project');
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('Setup finished.')), null, { timeout: 20000 });
    assert.equal(fs.readFileSync(path.join(folder, 'setup.log'), 'utf8'), 'SETUP RAN in feat-hours\n');
    await shell.click('.ws .tab:has-text("Setup") .tab-x');

    // the coding tool works there, then waits
    await shell.click('button:has-text("Start Claude Code")');
    // Wait for the complete line, even when the terminal gets it in separate writes or wraps it on screen.
    // The two arguments name the settings file. There is no first message.
    await shell.waitForFunction(
      (line) => window.orkosiScreens().some((text) => text.split('\n').includes(line)),
      'STAND-IN TOOL started in feat-hours on feat/hours with 2 arguments',
      { timeout: 30000 },
    );
    assert.equal(fs.existsSync(path.join(folder, '.orkosi')), false, 'a folder of the person’s own gets no brief');

    // look elsewhere: the folder whose tool waits is marked, and the app's icon counts it
    await shell.click('.rail .ws-row:has(.task-title:text-is("my-site"))');
    // (the tool said so itself, so the mark is there at once, not after a quiet while)
    await shell.waitForSelector('.rail .ws-row .pulse', { timeout: 4000 });
    await shell.waitForSelector('.rail .ws-row .dot-wait[title="Asks for you"]', { timeout: 8000 });
    if (process.platform === 'darwin') assert.equal(await app.evaluate(({ app: a }) => a.getBadgeCount()), 1);
    await shot('13-waiting');

    // come back and answer: it no longer asks
    await shell.click('.rail .ws-row:has-text("Branch in its own folder")');
    await shell.click('.term-pane:not([hidden]) .term-host');
    await shell.keyboard.type('yes\n');
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('GOT: yes')));
    await shell.waitForSelector('.rail .ws-row .dot-wait', { state: 'detached', timeout: 15000 });
    // the conversation is remembered, so it can be continued by its own name later
    const kept = JSON.parse(fs.readFileSync(path.join(dir, 'profile', 'settings.json'), 'utf8'));
    assert.equal(kept.workspaces.find((w) => w.worktree).sessions.claude, 'sess-4242');

    // the Build menu acts on the folder in front
    await menu('New terminal');
    await shell.waitForFunction(() => document.querySelectorAll('.ws .tab').length === 2);
    // from one terminal to the next and back, with the keys of the menu
    const inFront = () => shell.$$eval('.ws .tab [role=tab]', (els) => els.findIndex((el) => el.getAttribute('aria-selected') === 'true'));
    assert.equal(await inFront(), 1);
    await menu('Next terminal');
    await shell.waitForFunction(() => document.querySelector('.ws .tab [role=tab]').getAttribute('aria-selected') === 'true');
    await menu('Previous terminal');
    await shell.waitForFunction(() => document.querySelector('.ws .tab [role=tab]').getAttribute('aria-selected') !== 'true');
    assert.equal(await inFront(), 1);
    // two terminals side by side, then one again
    await menu('Split the terminals');
    await shell.waitForFunction(() => document.querySelectorAll('.term-pane:not([hidden])').length === 2);
    await shot('13b-split');
    // and more: a third takes half of the right side, a fourth makes four equal places; there is no fifth
    const places = () => shell.locator('.term-pane:not([hidden])').count();
    await menu('One more terminal beside these');
    await shell.waitForFunction(() => document.querySelectorAll('.term-pane:not([hidden])').length === 3);
    assert.equal(await shell.locator('.ws .tab').count(), 3, 'no other terminal was open: a new one was started for the place');
    const tall = await shell.evaluate(() => {
      const h = (el) => el.getBoundingClientRect().height;
      const [first, other] = [
        document.querySelector('.term-pane.place-0:not([hidden])'),
        document.querySelector('.term-pane.place-2:not([hidden])'),
      ];
      return h(first) > h(other) * 1.8;
    });
    assert.equal(tall, true, 'the first keeps the whole left side');
    // …or one above the other: the first then takes the whole top, and the choice is back to "beside" with one press
    const wide = () =>
      shell.evaluate(() => {
        const w = (el) => el.getBoundingClientRect().width;
        const [first, other] = [
          document.querySelector('.term-pane.place-0:not([hidden])'),
          document.querySelector('.term-pane.place-2:not([hidden])'),
        ];
        return w(first) > w(other) * 1.8;
      });
    assert.equal(await wide(), false);
    await shell.click('[aria-label="One above the other"]');
    await shell.waitForSelector('.term-stack.is-stacked');
    assert.equal(await wide(), true, 'the first takes the whole top');
    await shell.click('[aria-label="One above the other"]');
    await shell.waitForSelector('.term-stack.is-stacked', { state: 'detached' });
    await menu('One more terminal beside these');
    await shell.waitForFunction(() => document.querySelectorAll('.term-pane:not([hidden])').length === 4);
    await shell.waitForSelector('.term-stack.panes-4');
    await shot('13c-four-terminals');
    await menu('One more terminal beside these');
    assert.equal(await places(), 4);
    assert.equal(await shell.locator('.ws .tab').count(), 4);
    assert.equal(await shell.isVisible('[aria-label="One more beside these"]'), false);
    // closing one leaves the others where they are
    await menu('Close this terminal');
    await shell.waitForFunction(() => document.querySelectorAll('.term-pane:not([hidden])').length === 3);
    await menu('Close this terminal');
    await shell.waitForFunction(() => document.querySelectorAll('.term-pane:not([hidden])').length === 2);
    await shell.waitForFunction(() => document.querySelectorAll('.ws .tab').length === 2);
    await menu('Close this terminal');
    await shell.waitForFunction(() => document.querySelectorAll('.ws .tab').length === 1);
    assert.equal(await shell.locator('.term-pane:not([hidden])').count(), 1);

    // save and send
    await shell.waitForSelector('.files .file', { timeout: 15000 });
    // a second change that is not ready yet: left out of the commit, it stays as it is
    fs.writeFileSync(path.join(folder, 'draft notes.md'), 'not ready\n');
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.waitForSelector('.files .file:has-text("draft notes.md")');
    await shell.click('.ws .ws-actions >> text=Commit');
    await shell.waitForSelector('.commit-files');
    assert.equal(await shell.locator('.commit-file').count(), 2);
    await shell.uncheck('.commit-file:has-text("draft notes.md") input');
    assert.match(await shell.textContent('.dialog p.muted'), /1 of 2 changed files saved as one commit/);
    await shell.fill('.dialog input.input', 'Add the opening hours');
    await shot('14-commit');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForSelector('.commits li');
    assert.match(await shell.textContent('.commits'), /Add the opening hours/);
    assert.equal(git(folder, 'status', '--porcelain'), '?? "draft notes.md"', 'the file left out is still there, in no commit');
    assert.equal(git(folder, 'show', '--name-only', '--format=', 'HEAD').includes('draft notes.md'), false);
    fs.rmSync(path.join(folder, 'draft notes.md'));
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.waitForSelector('.files .file:has-text("draft notes.md")', { state: 'detached' });
    await shell.click('.ws .ws-actions >> text=Push');
    await shell.waitForSelector('.toast-ok');
    assert.equal(git(remote, 'log', '--format=%s', '-1', 'feat/hours'), 'Add the opening hours');
    await shot('15-pushed');

    // a repository of GitHub: the pull request of the branch and what its checks say are shown beside the changes
    assert.equal(await shell.isVisible('.pull'), false, 'a folder that is not on GitHub is never asked about');
    git(folder, 'remote', 'set-url', 'origin', 'https://github.com/example/my-site.git');
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    // none yet: one is opened from here, with the commit's own words as its title
    await shell.waitForSelector('.pull:has-text("This branch has no pull request yet.")');
    await shell.click('.pull button:has-text("Open a pull request")');
    await shell.waitForSelector('.dialog');
    assert.equal(await shell.inputValue('.dialog input.input'), 'Add the opening hours');
    await shell.fill('.dialog textarea', 'The hours of the shop, on a page of their own.');
    await shot('16a-open-a-pull-request');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForSelector('.pull-title');
    assert.deepEqual(fs.readFileSync(path.join(bin, 'pr-created'), 'utf8').trim().split('\n'), [
      'pr',
      'create',
      '--head',
      'feat/hours',
      '--title',
      'Add the opening hours',
      '--body',
      'The hours of the shop, on a page of their own.',
    ]);
    assert.match(await shell.textContent('.pull-title'), /#12 Add the opening hours/);
    assert.match(await shell.textContent('.pull'), /Open.*Waits for a review/);
    assert.match(await shell.textContent('.pull-checks'), /1 of 3 checks failed/);
    assert.deepEqual(await shell.$$eval('.pull-failing li', (els) => els.map((el) => el.textContent)), ['tests']);
    // what the review still asks for is listed (a thread that was resolved is not), and opens the file at its line
    assert.match(await shell.textContent('.ws-side'), /Review asks for \(2\)/);
    assert.deepEqual(await shell.$$eval('.pull-thread', (els) => els.map((el) => el.innerText.replace(/\s+/g, ' ').trim())), [
      'ana Close, one thing left.',
      'hours.md:3 ana Saturday is missing.',
    ]);
    await shot('16-pull-request');
    // with no coding tool at work in the folder there is nobody to hand it to
    assert.equal(await shell.isDisabled('.ws-side button:has-text("Hand them to the tool")'), true);
    await shell.click('.ws-tools button:has-text("Claude Code")');
    await shell.waitForSelector('.ws-side button:has-text("Hand them to Claude Code")');
    // handed to the coding tool at work in the folder: the review, then the check that failed
    await shell.click('.ws-side button:has-text("Hand them to Claude Code")');
    await shell.waitForFunction(() =>
      window.orkosiScreens().some((text) => text.replace(/\s+/g, ' ').includes('HEARD: - In hours.md, line 3: ana: Saturday is missing.')),
    );
    await shell.click('.ws-side button:has-text("Ask Claude Code to fix it")');
    await shell.waitForFunction(() =>
      window
        .orkosiScreens()
        .some((text) => text.replace(/\s+/g, ' ').includes('HEARD: The check tests failed on pull request #12 of this branch.')),
    );
    await shell.click('.pull-where');
    await shell.waitForSelector('.file-pane .cm-content');
    await shell.click('.file-pane [aria-label="Close the file"]');

    // go to anything: something to do here, a file of this folder, another folder, all from the keyboard
    const tabs = () => shell.$$eval('.ws .tab', (els) => els.length);
    const before = await tabs();
    await menu('Go to anything…');
    await shell.waitForSelector('.palette');
    assert.match(await shell.textContent('.palette-item.is-at'), /New Claude Code session/, 'the first thing to do is under the cursor');
    await shell.fill('.palette-input', 'new term');
    assert.deepEqual(await shell.$$eval('.palette-words', (els) => els.map((el) => el.textContent)), ['New terminal']);
    await shell.press('.palette-input', 'Enter');
    await shell.waitForSelector('.palette', { state: 'detached' });
    await shell.waitForFunction((n) => document.querySelectorAll('.ws .tab').length === n + 1, before);

    await menu('Go to anything…');
    await shell.fill('.palette-input', 'hours');
    await shell.waitForSelector('.palette-item:has-text("hours.md")');
    await shot('17-go-to');
    await shell.click('.palette-item:has-text("hours.md")');
    await shell.waitForSelector('.file-pane .cm-content');
    assert.match(await shell.textContent('.file-pane .file-name'), /hours\.md/);
    await shell.click('.file-pane [aria-label="Close the file"]');

    await menu('Go to anything…');
    await shell.fill('.palette-input', 'my-site folder');
    await shell.press('.palette-input', 'ArrowDown'); // one result: the cursor stays on it
    await shell.press('.palette-input', 'Enter');
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'my-site');
    await menu('Go to anything…');
    await shell.press('.palette-input', 'Escape');
    await shell.waitForSelector('.palette', { state: 'detached' });

    // an open issue of the repository is a place to start: its branch, its folder, and the tool told why it is there
    git(repo, 'remote', 'set-url', 'origin', 'https://github.com/example/my-site.git');
    await shell.click('.ws .ws-actions >> text=New branch');
    await shell.waitForSelector('[aria-label="Open issues"] .issue');
    assert.deepEqual(await shell.$$eval('[aria-label="Open issues"] .issue-title', (els) => els.map((el) => el.textContent)), [
      'Show the opening hours on the contact page',
      'A footer with the address',
    ]);
    await shell.click('[aria-label="Open issues"] .issue >> nth=0');
    assert.equal(await shell.inputValue('.dialog input >> nth=0'), 'issue-7-show-the-opening-hours-on-the-contact-pa');
    // the project has its own words for an issue: shown before the branch is made
    assert.match(
      await shell.textContent('.issue-told'),
      /The tool started there is told: Fix https:\/\/github\.com\/example\/my-site\/issues\/7 and write a test for it\./,
    );
    await shot('18-from-an-issue');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent.startsWith('my-site · issue-7'));
    assert.match(await shell.textContent('.ws .empty h2'), /Start Claude Code on issue #7/);
    await shell.click('.ws .empty button:has-text("Start Claude Code")');
    await shell.waitForFunction(
      () =>
        window
          .orkosiScreens()
          .some((text) =>
            text.replace(/\s+/g, ' ').includes('TOLD: Fix https://github.com/example/my-site/issues/7 and write a test for it.'),
          ),
      null,
      { timeout: 20000 },
    );

    // once the pull request of a branch is merged its folder has done its work: said so, and removed with one press
    fs.writeFileSync(path.join(bin, 'pr-merged'), '');
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.waitForSelector('.pull-merged');
    assert.match(await shell.textContent('.pull-merged'), /Merged: this branch.s work is in\./);
    assert.equal(await shell.isVisible('.pull-review'), false, 'a merged pull request asks for nothing more');
    await shot('19-merged');
    const issueFolder = path.join(dir, 'workspaces', 'local', 'my-site', 'issue-7-show-the-opening-hours-on-the-contact-pa');
    assert.equal(fs.existsSync(issueFolder), true);
    shell.once('dialog', (asked) => asked.accept()); // the file the stand-in tool wrote there is in no commit: asked first
    await shell.click('.pull-merged button:has-text("Remove this folder")');
    // the project's own clean-up for a folder that goes: shown as it is, and run first because it was left ticked
    await shell.waitForSelector('.dialog .remove-script');
    assert.match(await shell.textContent('.remove-script'), /ARCHIVED \$\(basename "\$ORCA_WORKTREE_PATH"\)/);
    assert.equal(fs.existsSync(path.join(dir, 'archived.log')), false, 'nothing ran before the person said so');
    await shot('19a-clean-up-first');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForFunction(() => !document.querySelector('.rail')?.textContent.includes('issue-7'));
    assert.equal(fs.existsSync(issueFolder), false);
    assert.equal(fs.readFileSync(path.join(dir, 'archived.log'), 'utf8'), 'ARCHIVED issue-7-show-the-opening-hours-on-the-contact-pa\n');

    // an open pull request is a place to start too: its own branch as it is, in a folder, and the tool asked to read it
    // (the repository the folder came from stands in for GitHub: its place on the disk reads as a GitHub address)
    const hub = path.join(dir, 'github.com', 'example', 'my-site.git');
    fs.mkdirSync(path.dirname(hub), { recursive: true });
    fs.renameSync(remote, hub);
    // Keep the GitHub-shaped path's URL separators on Windows, while all fetches still go to the local repository.
    git(repo, 'remote', 'set-url', 'origin', pathToFileURL(hub).href);
    const other = path.join(dir, 'ana');
    git(dir, 'clone', '-q', hub, other);
    git(other, 'checkout', '-q', '-b', 'feat/footer');
    fs.writeFileSync(path.join(other, 'footer.md'), 'The address\n');
    git(other, 'add', '-A');
    git(other, '-c', 'user.name=Ana', '-c', 'user.email=ana@example.test', 'commit', '-q', '-m', 'A footer');
    git(other, 'push', '-q', 'origin', 'feat/footer');
    fs.rmSync(path.join(bin, 'pr-created'));
    fs.rmSync(path.join(bin, 'pr-merged'));
    await shell.click('.rail .ws-row:has(.task-title:text-is("my-site"))');
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'my-site');
    await shell.click('.ws .ws-actions >> text=New branch');
    await shell.waitForSelector('[aria-label="Open pull requests"] .issue');
    assert.match(await shell.innerText('[aria-label="Open pull requests"] .issue'), /#14\s+A footer with the address\s+draft\s+ana/);
    await shell.click('[aria-label="Open pull requests"] .issue');
    assert.equal(await shell.inputValue('.dialog input >> nth=0'), 'feat/footer');
    assert.equal(await shell.isDisabled('.dialog input >> nth=0'), true, 'the branch of a pull request is the one it has');
    assert.match(await shell.textContent('.issue-told'), /The tool started there is told: Review pull request #14 of this repository/);
    await shot('20-a-pull-request');
    await shell.click('.dialog button[type=submit]:has-text("Open it")');
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent.startsWith('my-site · feat/footer'));
    const pullFolder = path.join(dir, 'workspaces', 'local', 'my-site', 'feat-footer');
    assert.equal(fs.readFileSync(path.join(pullFolder, 'footer.md'), 'utf8'), 'The address\n');
    assert.equal(git(pullFolder, 'branch', '--show-current'), 'feat/footer');
    // what the pull request changes is what the folder shows as changed: measured from the branch it goes into
    await shell.waitForSelector('.ws-side .files .file-path:has-text("footer.md")');
    assert.match(await shell.textContent('.ws-side'), /Commits \(1\)/);
    assert.match(await shell.textContent('.ws .empty h2'), /Start Claude Code on pull request #14/);
    await shell.click('.ws .empty button:has-text("Start Claude Code")');
    await shell.waitForFunction(
      () =>
        window
          .orkosiScreens()
          .some((text) =>
            text.replace(/\s+/g, ' ').includes('TOLD: Review pull request #14 of this repository (A footer with the address).'),
          ),
      null,
      { timeout: 20000 },
    );
    await shot('20a-the-pull-request-in-its-folder');

    // a message the tool is started on at set times: written once, listed with its next time, and run now when asked
    await shell.click('.rail .ws-row:has(.task-title:text-is("my-site"))');
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'my-site');
    await shell.click('.ws:visible [aria-label="On a schedule"]');
    await shell.waitForSelector('.dialog .sched-none');
    assert.equal(await shell.isDisabled('.dialog button[type=submit]'), true, 'nothing to schedule until something is written');
    await shell.fill('.dialog textarea', 'Say which pages have no title.');
    await shell.selectOption('.dialog [aria-label="When"]', 'hours');
    await shell.fill('.dialog [aria-label="Hours between runs"]', '4');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForSelector('.dialog .sched');
    assert.match(
      await shell.innerText('.dialog .sched'),
      /Say which pages have no title\.\s+Every 4 hours · Claude Code · next .+\s+Has not run yet/,
    );
    assert.equal(await shell.inputValue('.dialog textarea'), '', 'the form is ready for one more');
    await shell.click('.dialog .sched input[type=checkbox]');
    await shell.waitForFunction(() => document.querySelector('.dialog .sched')?.textContent.includes('turned off'));
    await shell.click('.dialog .sched input[type=checkbox]');
    await shell.waitForFunction(() => !document.querySelector('.dialog .sched')?.textContent.includes('turned off'));
    await shot('21-on-a-schedule');
    await shell.click('.dialog .sched button:has-text("Run now")');
    await shell.waitForSelector('.dialog', { state: 'detached' });
    await shell.waitForFunction(
      () => window.orkosiScreens().some((text) => text.replace(/\s+/g, ' ').includes('TOLD: Say which pages have no title.')),
      null,
      { timeout: 20000 },
    );
    // its line says it ran; removed, it is gone
    await shell.click('.ws:visible [aria-label="On a schedule"]');
    await shell.waitForFunction(() => document.querySelector('.dialog .sched-last')?.textContent.startsWith('Started just now'));
    await shot('21a-it-ran');
    await shell.click('.dialog .sched [title="Remove"]');
    await shell.waitForSelector('.dialog .sched-none');
    await shell.click('.dialog button:has-text("Close")');

    // one tool starts another: the command of the app's terminals makes a branch in its own folder, starts a tool
    // there on a message, waits for it, answers it and reads what it came to
    const screenHas = (words, timeout = 20000) =>
      shell.waitForFunction((wanted) => window.orkosiScreens().some((text) => text.replace(/\s+/g, ' ').includes(wanted)), words, {
        timeout,
      });
    await menu('New terminal');
    await shell.waitForSelector('.tab.is-active:has-text("Terminal")');
    // the new terminal takes the keys one frame after it is shown: a key typed before that is typed nowhere (seen on
    // Linux, where the first character of the line was lost one run in eight)
    await shell.waitForFunction(() => {
      const at = document.activeElement;
      return !!at && at.classList.contains('xterm-helper-textarea') && at.closest('.term-pane')?.hidden === false;
    });
    if (process.platform === 'win32') {
      // The app starts the system shell. Switch that terminal to Git for Windows' shell before typing any POSIX commands.
      await shell.keyboard.type(`"${posixShell()}" -i\n`);
      await shell.keyboard.type('export PATH="/usr/bin:$PATH"; printf "Orkosi shell %s\\n" ready\n');
      await screenHas('Orkosi shell ready');
    }
    await shell.keyboard.type('"$ORKOSI_DESKTOP_CLI" start part-one Write the footer of the site\n');
    await screenHas('Started Claude Code on part-one in');
    await shell.waitForSelector('.rail .ws-row:has-text("my-site · part-one")');
    assert.match(await shell.textContent('.rail .ws-row:has-text("my-site · part-one")'), /Started by a tool in my-site/);
    const part = path.join(dir, 'workspaces', 'local', 'my-site', 'part-one');
    assert.equal(git(part, 'branch', '--show-current'), 'part-one');
    assert.equal(await shell.textContent('.ws .bar-title'), 'my-site', 'the folder in front stays in front');
    await shell.keyboard.type('"$ORKOSI_DESKTOP_CLI" wait part-one\n');
    await screenHas('Claude Code on part-one asks for leave or an answer.');
    await shell.keyboard.type('"$ORKOSI_DESKTOP_CLI" say part-one yes\n');
    await screenHas('Said to Claude Code on part-one.');
    await shell.keyboard.type('"$ORKOSI_DESKTOP_CLI" wait part-one; "$ORKOSI_DESKTOP_CLI" read part-one\n');
    await screenHas('Claude Code on part-one has finished.');
    await screenHas('GOT: yes');
    await screenHas('TOLD: Write the footer of the site');
    assert.equal(fs.existsSync(path.join(part, 'hours.md')), true, 'the tool worked in the folder of its own branch');
    await shell.keyboard.type('"$ORKOSI_DESKTOP_CLI" list\n');
    await screenHas('part-one Claude Code has finished');
    await shot('22-one-tool-started-another');
    // what it refuses is said in the terminal, for the tool to read
    await shell.keyboard.type('"$ORKOSI_DESKTOP_CLI" start "bad name" x; echo "ended with $?"\n');
    await screenHas('A branch name uses letters, numbers, dots, dashes and slashes.');
    await screenHas('ended with 1');

    // a part of the site in the preview is pointed at, and the tool at work in the folder is told about it
    const site = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(
        '<!doctype html><html><head><title>My site</title></head><body style="margin:40px;font:16px sans-serif">' +
          '<h1 id="top">My site</h1><main><p>Open every day.</p><button class="buy big" style="padding:10px 24px">Buy now</button></main></body></html>',
      );
    });
    await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
    try {
      const address = `http://127.0.0.1:${site.address().port}/`;
      await menu('Point at something in the preview');
      await shell.waitForSelector('.toast:has-text("Open a site of this computer first")');
      // a program of the folder says where it serves the site: the folder offers to open it
      assert.equal(await shell.isVisible('.ws [aria-label="Preview"]'), false);
      await shell.keyboard.type(`echo "Local: ${address}"\n`);
      await shell.waitForSelector('.ws [aria-label="Preview"]');
      assert.equal(await shell.getAttribute('.ws [aria-label="Preview"]', 'title'), `Open ${address} in the preview`);
      const opened = app.waitForEvent('window');
      await shell.click('.ws [aria-label="Preview"]');
      const preview = await opened;
      await preview.waitForSelector('button.buy');
      // Escape leaves, and nothing of the app stays in the page
      await menu('Point at something in the preview');
      await preview.waitForSelector('[data-orkosi-point]', { state: 'attached' });
      await preview.keyboard.press('Escape');
      await preview.waitForSelector('[data-orkosi-point]', { state: 'detached' });
      assert.equal(await shell.isVisible('.dialog'), false);
      // what the mouse is over is framed; a click chooses it and the page itself is not clicked
      await preview.evaluate(() => document.querySelector('button.buy').addEventListener('click', () => (document.title = 'CLICKED')));
      await menu('Point at something in the preview');
      await preview.waitForSelector('[data-orkosi-point]', { state: 'attached' });
      await preview.hover('button.buy');
      const framed = await preview.evaluate(() => {
        const r = (el) => el.getBoundingClientRect();
        const [f, b] = [r(document.querySelector('[data-orkosi-point]')), r(document.querySelector('button.buy'))];
        return Math.abs(f.left - b.left) < 2 && Math.abs(f.top - b.top) < 2 && Math.abs(f.width - b.width) < 2;
      });
      assert.equal(framed, true);
      if (shots) await preview.screenshot({ path: path.join(shots, '23-pointing-in-the-preview.png') });
      await preview.click('button.buy');
      await shell.waitForSelector('.dialog .point-what');
      assert.equal(await shell.innerText('.dialog .point-what'), 'The button that reads “Buy now” at main > button.buy.big');
      assert.equal(await preview.title(), 'My site', 'the page did not take the click');
      assert.equal(await preview.$('[data-orkosi-point]'), null);
      const drawn = await shell.$eval('.dialog .point-picture', (img) => img.complete && img.naturalWidth > 20 && img.naturalHeight > 10);
      assert.equal(drawn, true, 'a picture of the button is shown');
      await shell.fill('.dialog textarea', 'Make it wider.');
      await shot('23-about-this-part-of-the-page');
      await shell.click('.dialog button[type=submit]:has-text("Tell Claude Code")');
      await shell.waitForSelector('.dialog', { state: 'detached' });
      await shell.click('.ws .tab:has-text("Claude Code") [role=tab]');
      // (a terminal breaks a long line where it must: the words are compared without their spaces)
      const screenSays = (words) =>
        shell.waitForFunction(
          (wanted) => window.orkosiScreens().some((text) => text.replace(/\s+/g, '').includes(wanted)),
          words.replace(/\s+/g, ''),
          { timeout: 20000 },
        );
      await screenSays(`About one part of the page ${address}: the <button> at main > button.buy.big, which reads "Buy now".`);
      await screenSays('HEARD: Make it wider.');
      await screenSays('HEARD: <button class="buy big" style="padding:10px 24px">Buy now</button>');
      // the picture is a file of the app the tool can open
      const pictures = fs
        .readdirSync(path.join(dir, 'profile', 'attachments'), { recursive: true })
        .filter((f) => String(f).endsWith('.png'));
      assert.equal(pictures.length > 0, true);
      await shot('23a-the-tool-was-told');
      await preview.close();
    } finally {
      site.close();
    }
    assert.deepEqual(errors, []);
  } catch (err) {
    await shot('failed');
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    removeFixture(dir);
  }
});
