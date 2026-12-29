/**
 * build.e2e.mjs — the whole loop in the real app, against a local stand-in of Orkosi (stand-in.mjs):
 * sign in on the app's own screen (which connects this computer), take a task, let a coding tool work in the
 * task's folder, hand the branch back.
 * The coding tool is a stand-in too (a script named `claude`), so the run spends nobody's subscription.
 *
 *   node --test test/e2e/build.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import { repositoryFolder } from '../../src/main/task-repository.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { signInFixture } from './orkosi-helper.mjs';

const FAKE_TOOL = `#!/bin/sh
# a stand-in coding tool: says what it was started with, does the task of the brief, commits
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
# (asked before a task is taken, ready.js: the options the real one names in its help)
if [ "$1" = "--help" ]; then printf 'Usage: claude [options]\\n\\nOptions:\\n  --mcp-config <c...>  servers\\n  --settings <f>  settings\\n  --strict-mcp-config  strict\\n  -c, --continue  continue\\n  -r, --resume [id]  resume\\n'; exit 0; fi
echo "STAND-IN TOOL started in $(basename "$PWD") on $(git branch --show-current)"
echo "brief: $(head -1 .orkosi/TASK.md)"
# On a second take the original work is already in the branch. Leave it for the person's edit.
if grep -q 'Sent back because' .orkosi/TASK.md; then
  git ls-files --error-unmatch hours.md >/dev/null && echo "REOPENED EXISTING WORK"
  exit
fi
for arg in "$@"; do case "$arg" in *mcp-*.json) echo "connected to Orkosi: $(grep -c orkosi "$arg") server";; esac; done
printf '## Opening hours\\n\\nMonday to Friday 8:00 to 18:00\\nSaturday 9:00 to 14:00\\n' > hours.md
git add -A && git -c user.name=Tool -c user.email=tool@example.test commit -q -m "Add the opening hours" && echo "WORK COMMITTED"
`;

test('a task is taken, built in its own folder and handed back', { timeout: 180000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-'));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), FAKE_TOOL, { mode: 0o755 });
  const standIn = await startStandIn({ dir });
  const { app, shell } = await launch({
    userData: path.join(dir, 'profile'),
    account: true,
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name, page = shell) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });

  try {
    // signing in on the app's own screen connects this computer: no code to copy, no page to approve
    await shell.waitForSelector('.signin');
    await shot('01-sign-in');
    await signInFixture(shell);
    await shell.waitForSelector('.rail');
    assert.equal(standIn.keys.length, 1, 'one key was made for this computer');
    assert.match(standIn.keys[0].name, /Orkosi Desktop/);
    // a first sign-in on this computer starts at the steps to a first task built here; the tasks stand at the top
    // of the left bar, above the pages of Orkosi
    await shell.waitForSelector('[data-screen="welcome"]');
    await shell.waitForSelector('.rail .task-line', { timeout: 20000 });
    assert.equal(
      await shell.evaluate(() =>
        Boolean(document.querySelector('.rail .nav-work').compareDocumentPosition(document.querySelector('.rail nav')) & 4),
      ),
      true,
      'the work is listed above the pages',
    );

    // the tasks that wait for the person are listed apart, with what each waits for
    const waiting = '[aria-label="Tasks waiting for you"] .need-row';
    await shell.waitForFunction((sel) => document.querySelectorAll(sel).length === 3, waiting);
    assert.deepEqual(await shell.$$eval(waiting, (els) => els.map((el) => el.querySelector('.task-meta').textContent)), [
      'Asks you something · harbor-cafe',
      'Waits for credits · harbor-cafe',
      'Waits for your yes · harbor-cafe',
    ]);
    // the work stands under who does it: the person, each agent of the workspace with its tasks, and Orkosi for
    // a task no agent is named for. One line per task (one that waits for the person stands above, not twice), and
    // only the task that waits for a build can be taken
    await shell.waitForSelector('.rail .agent-group[data-name="Nova"] .task-line');
    await shell.waitForSelector('.rail .agent-group[data-name="Harbor Cafe"] .agent-line >> text=Claude Code');
    const groups = await shell.$$eval('.rail .agent-group', (els) =>
      els.map((el) => [
        el.dataset.name,
        el.querySelector('.agent-line').textContent,
        [...el.querySelectorAll('.task-line')].map((row) => [
          row.querySelector('.task-title').textContent,
          Boolean(row.querySelector('.task-take')),
        ]),
      ]),
    );
    assert.deepEqual(groups, [
      ['Harbor Cafe', 'Claude Code on this computer', []],
      ['Nova', '1 working', [['Menu page with prices', false]]],
      ['Atlas', 'Support agent', [['Contact form sends an e-mail', false]]],
      ['Orkosi', 'Builds what no agent is named for', [['Add opening hours to the home page', true]]],
    ]);
    // the same lines by the day they were last touched, the newest first, and back
    await shell.click('.rail [aria-label="List by day"]');
    assert.deepEqual(await shell.$$eval('.rail .nav-day .task-title', (els) => els.map((el) => el.textContent)), [
      'Add opening hours to the home page',
      'Menu page with prices',
      'Contact form sends an e-mail',
    ]);
    await shell.click('.rail [aria-label="List by who does the work"]');
    await shell.waitForSelector('.rail .agent-group[data-name="Nova"]');
    await shot('03-tasks');

    // a question: answered with one of its choices and the person's own words, through Orkosi's own door
    await shell.click(`${waiting}:has-text("A photo for the top")`);
    await shell.waitForSelector('[aria-label="A task waits for you"]');
    assert.equal(
      await shell.textContent('[aria-label="What the task asks"]'),
      'Which photo goes at the top?\nThe harbor at dawn, or the counter with the pastries.',
    );
    assert.equal(await shell.isDisabled('.dialog button[type=submit]'), true);
    await shell.click('[aria-label="The choices"] button:has-text("The harbor at dawn")');
    await shell.fill('[aria-label="Your answer"]', 'but a little lighter');
    await shot('03a-a-task-asks');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForSelector('.toast:has-text("Orkosi has your answer: the task goes on.")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    assert.deepEqual(standIn.calls.find((c) => c.path === '/tasks/504/decide').body, {
      decision: 'answer',
      option_id: 'harbor',
      answer: 'The harbor at dawn: but a little lighter',
    });
    await shell.waitForFunction((sel) => document.querySelectorAll(sel).length === 2, waiting);
    // one that waits for credits is said, not answered; an approve Orkosi does not take is shown in Orkosi's words
    await shell.click(`${waiting}:has-text("A page for private events")`);
    await shell.waitForSelector('.dialog:has-text("The workspace needs 12 more credits.")');
    assert.equal(await shell.isVisible('[aria-label="Your answer"]'), false);
    assert.equal(await shell.isVisible('.dialog button:has-text("Approve")'), false);
    await shell.click('.dialog button:has-text("Close")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    // on the board they stand with what asks for the person on this computer
    await shell.click('.rail [aria-label="All the work at a glance"]');
    await shell.waitForSelector('[aria-label="Ask for you"] .board-need');
    assert.deepEqual(await shell.$$eval('[aria-label="Ask for you"] .board-need .task-title', (els) => els.map((el) => el.textContent)), [
      'A page for private events',
      'Send the autumn newsletter',
    ]);
    // work that waits for a yes: approved from the board
    await shell.click('[aria-label="Ask for you"] .board-need:has-text("Send the autumn newsletter")');
    await shell.waitForSelector('[aria-label="A task waits for you"] button:has-text("Approve")');
    await shell.fill('[aria-label="A note"]', 'Go ahead');
    await shell.click('.dialog button:has-text("Approve")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    assert.deepEqual(standIn.calls.find((c) => c.path === '/tasks/505/decide').body, { decision: 'approve', note: 'Go ahead' });
    assert.equal(standIn.tasks.find((t) => t.id === '505').status, 'todo');
    await shell.waitForFunction((sel) => document.querySelectorAll(sel).length === 1, waiting);

    // take it from its page in Orkosi (a screen of the app): its own folder, on its own branch, with the brief
    await shell.click('.rail [data-nav-id="g-home"]');
    await shell.click('.rail [data-nav-id="tasks"]');
    await shell.click('[data-screen="tasks"] :text("Add opening hours to the home page")');
    await shell.click('button:has-text("Build it on this computer")');
    await shell.waitForSelector('.ws', { timeout: 60000 });
    const folder = path.join(dir, 'workspaces', 'custom', repositoryFolder('harbor-cafe', standIn.bare), 'task-501');
    assert.equal(execFileSync('git', ['branch', '--show-current'], { cwd: folder, encoding: 'utf8' }).trim(), 'own/task-501');
    const brief = fs.readFileSync(path.join(folder, '.orkosi', 'TASK.md'), 'utf8');
    assert.match(brief, /# Task 501: Add opening hours to the home page/);
    assert.match(brief, /Never push to: dev, main/);
    // (the tool is already at work in the folder: whatever it has changed by now, the brief is not among it)
    assert.doesNotMatch(
      execFileSync('git', ['--no-optional-locks', 'status', '--porcelain', '--ignored=no'], { cwd: folder, encoding: 'utf8' }),
      /\.orkosi/,
      'the brief is never part of a commit',
    );
    assert.equal(standIn.calls.find((c) => c.path === '/tasks/501/take').body.tool, 'Claude Code');
    await shot('04-workspace');

    // the person's coding tool starts on the brief by itself, in a terminal of the folder: no second press
    try {
      await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('WORK COMMITTED')), null, {
        timeout: 30000,
      });
    } catch (error) {
      const terminal = await shell.evaluate(() => window.orkosiScreens().join('\n'));
      throw new Error('The stand-in tool did not finish its commit. Terminal output:\n' + terminal, { cause: error });
    }
    const screen = await shell.evaluate(() => window.orkosiScreens().join('\n'));
    assert.match(screen, /STAND-IN TOOL started in task-501 on own\/task-501/);
    assert.match(screen, /brief: # Task 501/);
    assert.match(screen, /connected to Orkosi: 1 server/);
    await shell.waitForSelector('.files .file', { timeout: 15000 });
    assert.deepEqual(await shell.$$eval('.files .file-path', (els) => els.map((el) => el.textContent)), ['hours.md']);
    await shot('05-tool-worked');

    // the change can be read
    await shell.click('.files .file');
    await shell.waitForSelector('.file-pane .cm-content');
    assert.match(await shell.textContent('.file-pane .cm-content'), /Monday to Friday 8:00 to 18:00/);
    assert.equal(await shell.textContent('.file-pane .chip'), 'New file');
    await shot('06-diff');
    await shell.click('.file-pane [aria-label="Close the file"]');

    // hand it back: the branch is pushed and Orkosi reads it from the repository
    // the one filled button of the bar: its icon is drawn in the colour of its words, never in the bar's quiet grey
    const inks = await shell.evaluate(() => {
      const button = [...document.querySelectorAll('.ws .ws-actions .btn-primary')].find((b) => /Hand back/.test(b.textContent));
      const icon = button?.querySelector('.px-icon');
      return icon ? [getComputedStyle(icon).color, getComputedStyle(button).color] : null;
    });
    if (inks) assert.equal(inks[0], inks[1], 'the icon of Hand back reads like its words');
    await shell.click('.ws .ws-actions >> text=Hand back');
    await shell.fill('.dialog textarea', 'Added the opening hours section.');
    await shot('07-hand-back');
    await shell.click('.dialog >> text=Hand back');
    await shell.waitForSelector('.ws .chip-ok', { timeout: 30000 });
    const pushed = execFileSync('git', ['log', '--format=%s', '-1', 'refs/heads/own/task-501'], {
      cwd: standIn.bare,
      encoding: 'utf8',
    }).trim();
    assert.equal(pushed, 'Add the opening hours');
    const handed = standIn.tasks.find((t) => t.id === '501');
    assert.equal(handed.status, 'review');
    const submissions = standIn.calls.filter((c) => c.path === '/tasks/501/hand-back');
    assert.equal(submissions.length, 1);
    assert.equal(Object.hasOwn(submissions[0].body, 'desktop'), false, 'terminal output never supplies a local model');
    assert.equal(handed.own.notes, 'Added the opening hours section.');
    await shot('08-handed-back');

    // the workspace follows the task in Orkosi: in review now
    await shell.waitForFunction(() => document.querySelector('.ws .ws-actions .chip')?.textContent === 'Orkosi: In review');
    assert.equal(await shell.isVisible('.sent-back'), false);
    // the report Orkosi wrote of the task is read here, beside the code
    await shell.click('.ws .ws-actions >> text=Report');
    await shell.waitForSelector('.report .chat-h:has-text("Add opening hours to the home page")');
    assert.equal(await shell.textContent('.report strong'), 'opening hours');
    assert.deepEqual(await shell.$$eval('.report li', (els) => els.map((el) => el.textContent)), ['A heading', 'Readable on a phone']);
    assert.match(await shell.textContent('[aria-label="Report of the task"] .muted'), /Task #501 · In review/);
    await shot('08a-the-report');
    await shell.click('[aria-label="Report of the task"] >> text=Close');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });

    // Orkosi sends it back: a task its owner builds is never rebuilt by Orkosi, so it comes back to its owner and
    // waits (on hold, `built_by.state` sent_back). The workspace says so, and the task is built again in the same
    // folder
    handed.status = 'on_hold';
    handed.own.state = 'sent_back';
    handed.sentBack = 'The hours do not show on a phone.';
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.waitForSelector('.sent-back');
    assert.equal(await shell.textContent('.ws .ws-actions .chip'), 'Orkosi: Sent back');
    assert.match(await shell.textContent('.rail .ws-row.is-active .task-meta'), /#501 · sent back/);
    await shot('09-sent-back');
    const before = await shell.locator('.ws .tab').count();
    await shell.click('.sent-back >> text=Build it again here');
    await shell.waitForSelector('.sent-back', { state: 'detached' });
    await shell.waitForFunction((n) => document.querySelectorAll('.ws .tab').length === n + 1, before);
    assert.match(
      fs.readFileSync(path.join(folder, '.orkosi', 'TASK.md'), 'utf8'),
      /Sent back because\n+The hours do not show on a phone\./,
    );
    assert.equal(handed.own.state, 'with_you', 'the task is with its owner again');
    assert.equal(await shell.isVisible('.ws .ws-actions .chip'), false, 'being built here again: no mark of a hand back');

    // the fix is handed back: Orkosi kept a copy of the first hand-back on the task's own branch and only takes a
    // branch that holds it, so the app merges that copy in by itself; the person is never told to merge by hand
    const keptCopy = execFileSync('git', ['rev-parse', 'refs/heads/task/501'], { cwd: standIn.bare, encoding: 'utf8' }).trim();
    // (a failure here says what the folder and the repository hold, so a run on another computer can be read)
    const picture = () =>
      ['status --porcelain', 'log --graph --oneline --all --decorate', 'config --show-origin --list', 'version']
        .map((words) => `git ${words}:\n${execFileSync('git', words.split(' '), { cwd: folder, encoding: 'utf8' })}`)
        .join('\n');
    // (the join is the last step of the take: a slower computer may still be at it when the tab is already there)
    const behind = () => execFileSync('git', ['rev-list', '--count', `HEAD..${keptCopy}`], { cwd: folder, encoding: 'utf8' }).trim();
    for (let i = 0; i < 100 && behind() !== '0'; i += 1) await new Promise((r) => setTimeout(r, 100));
    assert.equal(behind(), '0', `taken again: what Orkosi kept is in the folder already\n${picture()}`);
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('REOPENED EXISTING WORK')), null, {
      timeout: 30000,
    });
    fs.appendFileSync(path.join(folder, 'hours.md'), '\nOn a phone the hours stand under each other.\n');
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.click('.ws .ws-actions >> text=Hand back');
    await shell.fill('.dialog textarea', 'The hours now show on a phone.');
    await shell.click('.dialog >> text=Hand back');
    await shell.waitForSelector('.ws .chip-ok', { timeout: 30000 });
    assert.equal(handed.own.state, 'handed_back', 'the second hand-back was taken');
    assert.equal(
      execFileSync('git', ['rev-list', '--count', `refs/heads/own/task-501..${keptCopy}`], { cwd: standIn.bare, encoding: 'utf8' }).trim(),
      '0',
      'the branch that was sent holds what Orkosi kept',
    );
    assert.match(
      execFileSync('git', ['show', 'refs/heads/task/501:hours.md'], { cwd: standIn.bare, encoding: 'utf8' }),
      /On a phone the hours stand/,
    );

    // a new task, written here: refused in the door's own words when one like it is open, then created for Orkosi
    await shell.click('.rail .nav-actions >> text=New task');
    await shell.fill('[aria-label="New task"] [aria-label="Title of the task"]', 'Menu page with prices');
    await shell.click('[aria-label="New task"] button:has-text("Create the task")');
    await shell.waitForSelector('[aria-label="New task"] [role=alert]:has-text("A very similar open task already exists")');
    await shell.fill('[aria-label="New task"] [aria-label="Title of the task"]', 'A map on the contact page');
    await shell.fill('[aria-label="New task"] [aria-label="Details of the task"]', 'Under the address, with the harbor marked.');
    // who builds it is asked, and Orkosi is the choice it opens with: the task is created and left to Orkosi
    assert.equal(await shell.isChecked('[aria-label="New task"] input[type=radio][value=orkosi]'), true);
    assert.match(await shell.innerText('[aria-label="New task"] .who-builds'), /Orkosi\s*It starts as soon as the task exists/);
    await shot('10-new-task');
    await shell.click('[aria-label="New task"] button:has-text("Create the task")');
    await shell.waitForSelector('[aria-label="New task"]', { state: 'detached' });
    await shell.waitForSelector('.rail .task-line:has-text("A map on the contact page")');
    const made = standIn.tasks.find((t) => t.title === 'A map on the contact page');
    assert.equal(made.description, 'Under the address, with the harbor marked.');
    assert.equal(made.own, null, 'nobody took it: it is Orkosi’s to build');
    assert.ok(!standIn.calls.some((c) => c.path === `/tasks/${made.id}/take`), 'and the app did not try to');

    // Competing dispatch claims every unreserved task immediately.
    standIn.api.state.startsAtOnce = true;
    await shell.click('.rail .nav-actions >> text=New task');
    await shell.fill('[aria-label="New task"] [aria-label="Title of the task"]', 'A gallery of the terrace');
    await shell.check('[aria-label="New task"] input[type=radio][value=here]');
    assert.match(
      await shell.innerText('[aria-label="New task"] .who-builds'),
      /Claude Code, on this computer\s*The task opens here and your tool starts on it\. The build is not charged/,
    );
    await shot('11-new-task-built-here');
    standIn.api.state.ownToolAsked = true;
    await shell.click('[aria-label="New task"] button:has-text("Create and build here")');
    await shell.waitForSelector('[aria-label="New task"] [role=alert]:has-text("No task was created. Connect GitHub")');
    assert.equal(
      standIn.tasks.some((t) => t.title === 'A gallery of the terrace'),
      false,
    );
    assert.equal(await shell.isChecked('[aria-label="New task"] input[type=radio][value=here]'), true);
    standIn.api.state.bsOwnTool = true;
    await shell.click('[aria-label="New task"] button:has-text("Create and build here")');
    await shell.waitForSelector('[aria-label="New task"]', { state: 'detached' });
    await shell.waitForSelector('.rail .ws-row.is-active:has-text("A gallery of the terrace")', { timeout: 60000 });
    const mine = standIn.tasks.find((t) => t.title === 'A gallery of the terrace');
    assert.equal(mine.own.state, 'with_you', 'the new task is with its owner');
    assert.equal(
      standIn.calls.find((c) => c.method === 'POST' && c.path === '/tasks' && c.body.title === mine.title).body.output_type,
      'code',
      'its writer builds it with a coding tool: the door is told the result is code',
    );
    assert.equal(
      standIn.calls.find((c) => c.method === 'POST' && c.path === '/tasks' && c.body.title === made.title).body.output_type,
      undefined,
    );
    assert.equal(mine.status, 'on_hold');
    const creates = standIn.calls.filter((c) => c.method === 'POST' && c.path === '/tasks');
    const local = creates.filter((c) => c.body.title === mine.title);
    assert.equal(local.length, 2, 'one refusal and one explicit retry');
    assert.deepEqual(local[0].body, local[1].body);
    assert.equal(standIn.tasks.filter((t) => t.title === mine.title).length, 1);
    assert.equal(local[0].body.builder, 'own_tool');
    assert.equal(local[0].body.tool, 'Claude Code');
    const remote = creates.find((c) => c.body.title === made.title);
    assert.equal(remote.body.builder, undefined);
    assert.equal(remote.body.tool, undefined);
    assert.equal(await shell.locator('[role=dialog]').count(), 0, 'chosen in the dialog: not asked a second time');
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('WORK COMMITTED')), null, { timeout: 30000 });
    await shell.click('.ws .ws-actions >> text=Hand back');
    await shell.click('.dialog >> text=Hand back');
    await shell.waitForSelector('.ws .chip-ok', { timeout: 30000 });
    assert.equal(mine.status, 'review');
    assert.deepEqual(
      standIn.asked.filter((a) => a.startsWith(`POST /customer/tasks/${mine.id}/`)),
      [],
      'no pause or resume',
    );

    // "Build here" on a task Orkosi's builder claimed a moment before: asked once, then stopped and taken
    standIn.api.state.startsAtOnce = false;
    await shell.click('.rail .nav-actions >> text=New task');
    await shell.fill('[aria-label="New task"] [aria-label="Title of the task"]', 'A page for the daily specials');
    await shell.click('[aria-label="New task"] button:has-text("Create the task")');
    await shell.waitForSelector('[aria-label="New task"]', { state: 'detached' });
    const raced = standIn.tasks.find((t) => t.title === 'A page for the daily specials');
    standIn.api.state.claimedFirst = raced.id;
    const line = `.rail .task-line[data-task="${raced.id}"]`;
    await shell.waitForSelector(line);
    await shell.hover(line);
    await shell.click(`${line} .task-take`);
    const stop = '[role=dialog][aria-label="Build this task here instead"]';
    await shell.waitForSelector(stop);
    assert.match(
      await shell.innerText(stop),
      /Orkosi has started on this task[\s\S]*A page for the daily specials is being built by Orkosi now/,
    );
    assert.equal(raced.status, 'in_progress', 'nothing is stopped before the yes');
    await shot('12-orkosi-has-started');
    // (its builder holds a paused task for a while before it lets go: the person is told, the line says that the
    // task opens here, nothing else is held up, and the app takes it by itself once it is let go)
    standIn.api.state.heldTakes = 1;
    await shell.click(`${stop} button:has-text("Stop it and build here")`);
    await shell.waitForSelector(stop, { state: 'detached' });
    await shell.waitForSelector(
      '.toast:has-text("It usually lets go within a quarter of an hour, and the task opens here by itself then")',
    );
    await shell.waitForSelector(`${line}[data-coming]`);
    assert.match(await shell.getAttribute(`${line} .ws-row`, 'title'), /Opens here when Orkosi lets go of it/);
    assert.equal(raced.own, null, 'still with Orkosi’s builder');
    // the wait is kept where the app keeps what it must not forget: closed and opened again, it goes on waiting
    assert.deepEqual(
      await shell.evaluate(() =>
        JSON.parse(localStorage.getItem('orkosi.waitingForOrkosi')).map((t) => [Number(t.id), t.letGoBy > Date.now()]),
      ),
      [[Number(raced.id), true]],
    );
    assert.equal(await shell.isEnabled('.rail .nav-actions >> text=New task'), true);
    await shot('13-opens-here-when-let-go');
    await shell.waitForSelector('.rail .ws-row.is-active:has-text("A page for the daily specials")', { timeout: 60000 });
    assert.equal(raced.own.state, 'with_you');
    assert.equal(standIn.calls.filter((c) => c.path === `/tasks/${raced.id}/take`).length, 3, 'refused, refused while held, then taken');
    assert.equal(await shell.evaluate(() => localStorage.getItem('orkosi.waitingForOrkosi')), '[]', 'taken: no longer waited for');
    assert.equal(raced.pausedByOwner, true);
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('WORK COMMITTED')), null, { timeout: 30000 });
    await shell.click('.ws .ws-actions >> text=Hand back');
    await shell.click('.dialog >> text=Hand back');
    await shell.waitForSelector('.ws .chip-ok', { timeout: 30000 });
    assert.equal(raced.status, 'review');
    assert.equal(raced.pausedByOwner, false);
    const order = standIn.asked.filter((a) => a.includes(`/customer/tasks/${raced.id}/`));
    assert.equal(order[0], `POST /customer/tasks/${raced.id}/pause`);
    assert.equal(order.at(-1), `POST /customer/tasks/${raced.id}/resume`);
    assert.deepEqual(errors, []);
  } catch (err) {
    await shot('failed').catch(() => {});
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    removeFixture(dir);
  }
});
