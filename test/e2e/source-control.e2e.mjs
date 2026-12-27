/**
 * source-control.e2e.mjs — from a change to a merged pull request without leaving the app: the coding tool drafts the
 * commit message and the pull request, the log of a failed check is read and handed over, a review is answered, and
 * the merge is asked for and confirmed. The coding tool and GitHub's `gh` are stand-ins (scripts of those names).
 *
 *   node --test test/e2e/source-control.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

// `claude -p` answers once, from what it is given to read; without it, it stays and says back what it hears
const FAKE_TOOL = `#!/bin/sh
HERE="$(dirname "$0")"
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
if [ "$1" = "-p" ]; then
  cat > "$HERE/asked"
  if [ -f "$HERE/signed-out" ]; then echo "Not logged in · Please run /login"; exit 1; fi
  if [ -f "$HERE/slow" ]; then sleep 60; fi
  if grep -q "pull request details" "$HERE/asked"; then
    printf '%s' '{"title":"Add the opening hours","body":"## Problem\\n\\nNobody knew when the shop is open.\\n\\n## Solution\\n\\nA page says it.","draft":false}'
  else
    printf 'Add the opening hours.\\n\\n- The shop had them on the door only\\n'
  fi
  exit 0
fi
stty -echo 2>/dev/null || true
echo "STAND-IN TOOL"
# Keep the failing line visible even on short terminals. The rest of the log fills several screens.
while IFS= read -r more; do
  printf '%s\\n' "$more" >> "$HERE/received"
  case "$more" in *AssertionError:*) printf '\\nHEARD: %s\\n' "$more" ;; esac
done
`;

const FAKE_GH = `#!/bin/sh
HERE="$(dirname "$0")"
for arg in "$@"; do printf '%s\\n' "$arg"; done >> "$HERE/gh-calls"
SHA="$(cat "$HERE/sha" 2>/dev/null)"
case "$1 $2" in
"auth status") exit 0 ;;
"pr create") : > "$HERE/created"; echo "https://github.com/example/my-site/pull/12" ;;
"pr view")
  [ -f "$HERE/created" ] || { echo 'no pull requests found for branch' >&2; exit 1; }
  STATE=OPEN; [ -f "$HERE/merged" ] && STATE=MERGED
  RESULT=FAILURE; [ -f "$HERE/green" ] && RESULT=SUCCESS
  cat <<JSON
{"number":12,"title":"Add the opening hours","state":"$STATE","isDraft":false,"url":"https://github.com/example/my-site/pull/12",
 "reviewDecision":"","headRefName":"feat/hours","headRefOid":"$SHA","baseRefName":"main","mergeable":"MERGEABLE","mergeStateStatus":"CLEAN",
 "statusCheckRollup":[{"__typename":"CheckRun","name":"tests","status":"COMPLETED","conclusion":"$RESULT",
  "detailsUrl":"https://github.com/example/my-site/actions/runs/55/job/77"}]}
JSON
  ;;
"api graphql")
  cat <<'JSON'
{"data":{"repository":{"pullRequest":{"reviewThreads":{"nodes":[
 {"isResolved":false,"isOutdated":false,"path":"hours.md","line":1,"comments":{"nodes":[{"databaseId":501,"author":{"login":"ana"},"body":"Saturday is missing."}]}}]},
 "reviews":{"nodes":[]}}}}}
JSON
  ;;
"api -X") echo '{}' ;;
"run view")
  i=0; while [ $i -lt 90 ]; do printf 'tests\\tRun tests\\t2026-12-22T10:00:00.0000000Z ok %s - a page opens\\n' $i; i=$((i+1)); done
  printf 'tests\\tRun tests\\t2026-12-22T10:00:01.0000000Z AssertionError: the page has no Saturday\\n'
  printf 'tests\\tRun tests\\t2026-12-22T10:00:01.0000000Z     at hours.test.js:3:1\\n'
  i=0; while [ $i -lt 40 ]; do printf 'tests\\tRun tests\\t2026-12-22T10:00:02.0000000Z cleaning up %s\\n' $i; i=$((i+1)); done
  printf 'tests\\tRun tests\\t2026-12-22T10:00:03.0000000Z ##[error]Process completed with exit code 1.\\n'
  ;;
"repo view") echo '{"squashMergeAllowed":true,"mergeCommitAllowed":true,"rebaseMergeAllowed":false,"viewerDefaultMergeMethod":"SQUASH"}' ;;
"pr merge")
  if [ -f "$HERE/refuse" ]; then rm "$HERE/refuse"; echo 'X Pull request example/my-site#12 is not mergeable: the merge commit cannot be cleanly created.' >&2; exit 1; fi
  : > "$HERE/merged" ;;
*) exit 1 ;;
esac
`;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

test(
  'a change becomes a merged pull request: drafted words, a failed check read, a reply, the merge confirmed',
  { timeout: 150000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
    const shots = process.env.SHOTS || null;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'claude'), FAKE_TOOL, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
    const mark = (name) => fs.writeFileSync(path.join(bin, name), '');
    const unmark = (name) => fs.rmSync(path.join(bin, name));
    const ghCalls = () => fs.readFileSync(path.join(bin, 'gh-calls'), 'utf8');

    const repo = path.join(dir, 'my-site');
    fs.mkdirSync(repo);
    git(repo, 'init', '-q', '-b', 'main');
    git(repo, 'config', 'user.name', 'Me');
    git(repo, 'config', 'user.email', 'me@example.test');
    fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'first version');
    // the branch follows main as GitHub has it, so its commits are the ones a pull request is about
    git(repo, 'remote', 'add', 'origin', 'https://github.com/example/my-site.git');
    git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(repo, 'checkout', '-q', '-b', 'feat/hours', '--track', 'origin/main');
    fs.writeFileSync(path.join(repo, 'hours.md'), 'Monday to Friday 8:00 to 18:00\n');
    fs.writeFileSync(path.join(repo, 'notes.md'), 'not ready\n');

    const userData = path.join(dir, 'profile');
    const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
    const { app, shell } = await launch({
      userData,
      env: {
        ORKOSI_DESKTOP_ORIGIN: standIn.origin,
        ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
        ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin'].join(path.delimiter),
      },
    });
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    const refresh = () => shell.click('.ws-side [aria-label="Refresh changes"]');

    try {
      await shell.click('button[aria-label="Build"]');
      await shell.click('text=Open a folder without connecting');
      await shell.waitForSelector('.files .file');

      // the message of a commit, drafted from the ticked files only
      await shell.click('.ws .ws-actions >> text=Commit');
      await shell.uncheck('.commit-file:has-text("notes.md") input');
      const draft = '.dialog button:has-text("Draft it with Claude Code")';
      // a tool that is not signed in is said plainly; one that takes long is stopped
      mark('signed-out');
      await shell.click(draft);
      await shell.waitForSelector('.dialog [role=alert]:has-text("Claude Code is not signed in on this computer")');
      unmark('signed-out');
      mark('slow');
      await shell.click(draft);
      await shell.waitForSelector('.dialog button:has-text("Claude Code is writing")');
      await shell.click('.dialog button:has-text("Stop")');
      await shell.waitForSelector(draft);
      unmark('slow');
      await shell.fill('.dialog input.input', 'my own words');
      await shell.click(draft);
      await shell.waitForSelector('.dialog textarea');
      assert.equal(await shell.inputValue('.dialog textarea'), 'Add the opening hours\n\n- The shop had them on the door only');
      const asked = fs.readFileSync(path.join(bin, 'asked'), 'utf8');
      assert.match(asked, /\+Monday to Friday 8:00 to 18:00/);
      assert.doesNotMatch(asked, /not ready/, 'the file left out is not told');
      await shot('50-drafted-commit');
      // the person's own words come back when they want them, and the draft is there to be edited
      await shell.click('.dialog button:has-text("Put my words back")');
      assert.equal(await shell.inputValue('.dialog input.input'), 'my own words');
      await shell.click(draft);
      await shell.waitForSelector('.dialog textarea');
      await shell.fill('.dialog textarea', 'Add the opening hours\n\n- The shop had them on its door only');
      await shell.click('.dialog button[type=submit]');
      await shell.waitForSelector('.commits li');
      assert.equal(git(repo, 'log', '-1', '--format=%B'), 'Add the opening hours\n\n- The shop had them on its door only');
      assert.equal(git(repo, 'status', '--porcelain'), '?? notes.md');
      fs.writeFileSync(path.join(bin, 'sha'), git(repo, 'rev-parse', 'HEAD'));

      // the title and the text of the pull request
      await shell.click('.pull button:has-text("Open a pull request")');
      await shell.click(draft);
      await shell.waitForFunction(() => document.querySelector('.dialog textarea')?.value.includes('## Solution'));
      assert.match(fs.readFileSync(path.join(bin, 'asked'), 'utf8'), /Commits:\n- Add the opening hours/);
      await shot('51-drafted-pull-request');
      await shell.click('.dialog button[type=submit]');
      await shell.waitForSelector('.pull-title');
      assert.match(ghCalls(), /pr\ncreate\n--head\nfeat\/hours\n--title\nAdd the opening hours\n--body\n## Problem/);

      // a check failed: nothing to merge yet; its log opens at the line that says why
      assert.equal(await shell.isVisible('.pull button:has-text("Merge")'), false);
      await shell.click('[aria-label="Read the log of tests"]');
      await shell.waitForSelector('.check-log .is-error');
      assert.equal(await shell.textContent('.check-log .is-error'), 'AssertionError: the page has no Saturday');
      assert.equal(
        await shell.evaluate(() => {
          const box = document.querySelector('.check-log').getBoundingClientRect();
          const line = document.querySelector('.check-log .is-error').getBoundingClientRect();
          return line.top >= box.top && line.bottom <= box.bottom;
        }),
        true,
        'the line is in sight',
      );
      assert.equal(await shell.isDisabled('.dialog button:has-text("Hand it to the tool")'), true, 'nobody is at work here');
      await shell.click('.dialog button:has-text("Close")');
      await shell.click('button:has-text("Start Claude Code")');
      await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('STAND-IN TOOL')));
      await shell.click('[aria-label="Read the log of tests"]');
      await shell.waitForSelector('.check-log .is-error');
      await shot('52-check-log');
      await shell.click('.dialog button:has-text("Hand it to Claude Code")');
      await shell.waitForSelector('.dialog', { state: 'detached' });
      await shell.waitForFunction(() =>
        window.orkosiScreens().some((text) => text.includes('HEARD: AssertionError: the page has no Saturday')),
      );

      assert.match(fs.readFileSync(path.join(bin, 'received'), 'utf8'), /AssertionError: the page has no Saturday/);

      // the review is answered from here
      await shell.click('.pull-thread button:has-text("Reply")');
      await shell.fill('[aria-label="Your reply"]', 'Added: 9 to 13.');
      await shot('53-reply');
      await shell.click('.thread-reply button[type=submit]');
      await shell.waitForSelector('.toast-ok:has-text("Your reply is on GitHub.")');
      assert.match(ghCalls(), /repos\/example\/my-site\/pulls\/12\/comments\/501\/replies\n--raw-field\nbody=Added: 9 to 13\.\n/);

      // green: the merge names the branch, is refused in gh's own words, then done
      mark('green');
      mark('refuse');
      await refresh();
      await shell.click('.pull button:has-text("Merge")');
      await shell.waitForSelector('.dialog select');
      assert.match(await shell.textContent('.dialog'), /feat\/hours goes into main on GitHub/);
      assert.deepEqual(await shell.$$eval('.dialog option', (els) => els.map((el) => el.value)), ['squash', 'merge']);
      assert.doesNotMatch(ghCalls(), /pr\nmerge/, 'nothing is merged before the person says so');
      await shot('54-merge');
      await shell.click('.dialog button[type=submit]');
      await shell.waitForSelector('.dialog [role=alert]:has-text("is not mergeable: the merge commit cannot be cleanly created.")');
      await shot('55-merge-refused');
      await shell.selectOption('.dialog select', 'merge');
      await shell.click('.dialog button[type=submit]');
      await shell.waitForSelector('.pull-merged');
      assert.match(
        ghCalls(),
        new RegExp(
          `pr\nmerge\nhttps://github.com/example/my-site/pull/12\n--merge\n--match-head-commit\n${git(repo, 'rev-parse', 'HEAD')}\n`,
        ),
      );
      assert.equal(await shell.isVisible('.dialog'), false);
      await shot('56-merged');
      assert.deepEqual(errors, []);
    } catch (err) {
      await shot('failed').catch(() => {});
      const tape = path.join(bin, 'received');
      if (fs.existsSync(tape)) console.error('Tool input:', fs.readFileSync(tape, 'utf8').slice(-1700));
      throw err;
    } finally {
      await close(app);
      await standIn.close();
      assert.equal(await hostGone(userData), true, 'nothing keeps running after the app closed');
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
