/**
 * onboarding.e2e.mjs — the first minutes of a person on a new computer, in the real app against the stand-in of
 * Orkosi: the sign-in screen says what the app is for, a first sign-in lands on the steps to a first task built
 * here, each step is checked against the computer as it is (no coding tool yet: how to install one, then "Look
 * again"), a task is taken from there and the person's own tool starts on it by itself, and the steps go away once
 * they are done. A person whose role may not connect a computer reads why, in Orkosi's own words.
 * The coding tool is a stand-in (a script named `claude`), so the run spends nobody's subscription.
 *
 *   node --test test/e2e/onboarding.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, close } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { windowsFixtures } from './windows-fixtures.mjs';
import { signInFixture } from './orkosi-helper.mjs';
import { signedIn } from './orkosi-helper.mjs';

const FAKE_TOOL = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
# (asked before a task is taken, ready.js: the options the real one names in its help)
if [ "$1" = "--help" ]; then printf 'Usage: claude [options]\\n\\nOptions:\\n  --mcp-config <c...>  servers\\n  --settings <f>  settings\\n  --strict-mcp-config  strict\\n  -c, --continue  continue\\n  -r, --resume [id]  resume\\n'; exit 0; fi
echo "STAND-IN TOOL started in $(basename "$PWD") on $(git branch --show-current)"
echo "brief: $(head -1 .orkosi/TASK.md)"
`;

const stepsOf = (shell) =>
  shell.$$eval('[aria-label="Getting started"] [data-step]', (els) => els.map((el) => [el.dataset.step, el.dataset.done === 'true']));

test('a new computer: the steps to a first task built here, each checked against the computer', { timeout: 180000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-onboarding-'));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin'); // where a coding tool will be installed: empty at first
  fs.mkdirSync(bin);
  const standIn = await startStandIn({ dir });
  const { app, shell } = await launch({
    userData: path.join(dir, 'profile'),
    account: true,
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin'].join(path.delimiter),
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  const signIn = async () => {
    await shell.waitForSelector('.signin');
    await signInFixture(shell);
    await shell.waitForSelector('.rail [data-nav-id="g-home"]');
  };

  try {
    // the sign-in screen says beside the form what the app is for, in the three reasons the website gives, names
    // the two sign-in providers by their own marks, and never speaks of anybody's subscription
    await shell.waitForSelector('.signin');
    assert.equal(await shell.textContent('.signin-side h2'), 'Orkosi on your computer, with the coding tool you already use.');
    assert.deepEqual(await shell.$$eval('.signin-reasons strong', (els) => els.map((el) => el.textContent)), [
      'Your own coding tool does the work',
      'Your tasks beside the code',
      'Reviewed and shipped by Orkosi',
    ]);
    assert.match(await shell.textContent('.signin-reasons'), /signed in as you\. Orkosi never sees that sign-in/);
    assert.equal(await shell.textContent('.signin-line'), 'With the account you use on orkosi.com.');
    assert.equal(await shell.locator('.signin-main .btn .signin-provider').count(), 2);
    assert.doesNotMatch(await shell.innerText('.signin'), /subscription/i);
    await shot('01-sign-in');
    await signIn();

    // a first sign-in lands on the steps: the account and this computer's key are done, the coding tool is next
    await shell.waitForSelector('[data-screen="welcome"]');
    await shell.waitForSelector('[data-step="tool"].is-now');
    assert.equal(await shell.textContent('[data-screen="welcome"] h1'), 'Welcome, Ana');
    assert.deepEqual(await stepsOf(shell), [
      ['account', true],
      ['computer', true],
      ['tool', false],
      ['product', true],
      ['task', false],
    ]);
    // how to install one: the tool's own line, to copy; nothing of Orkosi is installed, no sign-in is asked for
    const installs = await shell.$$eval('[aria-label="Coding tools to install"] .start-install', (els) =>
      els.map((el) => [el.querySelector('strong').textContent, el.querySelector('code')?.textContent || '']),
    );
    assert.deepEqual(installs.map(([name]) => name).slice(0, 2), ['Claude Code', 'Codex']);
    assert.match(installs[0][1], /claude\.ai\/install/);
    assert.match(installs[1][1], /@openai\/codex/);
    assert.match(await shell.textContent('[data-step="tool"]'), /Orkosi brings no coding tool: it starts the one you already use/);
    assert.equal(
      await shell.locator('[aria-label="Ready to build here"]').count(),
      0,
      'nothing is offered to build before the steps are done',
    );
    // the same is told at the foot of the left bar until it is done
    await shell.getByRole('button', { name: /Getting started\s*3\/5\s*Next:/ }).waitFor({ timeout: 5000 });
    assert.equal(await shell.textContent('.start-card-next'), 'Next: Your coding tool');
    await shot('02-no-coding-tool');

    // the steps stay one press away from any page of Orkosi
    await shell.click('.rail [data-nav-id="g-home"]');
    await shell.waitForSelector('[data-screen="dashboard"]');
    await shell.click('.start-card-main');
    await shell.waitForSelector('[data-screen="welcome"]');

    // the tool is installed (here: a stand-in), "Look again" finds it, and the tasks that can be built are offered
    fs.writeFileSync(path.join(bin, 'claude'), FAKE_TOOL, { mode: 0o755 });
    windowsFixtures(bin); // the executable is installed after this app has already started
    await shell.click('[data-step="tool"] button:has-text("Look again")');
    await shell.waitForSelector('[data-step="tool"].is-done');
    assert.match(
      await shell.textContent('[data-step="tool"]'),
      /Claude Code on this computer.*your own tool with your own sign-in: Orkosi never sees it/,
    );
    await shell.waitForSelector('[data-step="task"].is-now');
    await shell.waitForSelector('[aria-label="Ready to build here"] .start-tasks li');
    assert.deepEqual(
      await shell.$$eval('[aria-label="Ready to build here"] .start-tasks strong', (els) => els.map((el) => el.textContent)),
      ['Add opening hours to the home page'],
    );
    await shell.getByRole('button', { name: /Getting started\s*4\/5\s*Next:/ }).waitFor({ timeout: 5000 });
    await shot('03-ready-to-build');

    // the same task in the left bar: one line, "Build here" on it
    await shell.hover('.rail .task-line[data-task="501"]');
    assert.equal(await shell.textContent('.rail .task-line[data-task="501"] .task-take'), 'Build here');
    await shot('04-the-line-of-a-task');

    // taking it from the steps: its folder, and the person's tool at work on the brief without another press
    // (a first product: its owner never said that their own tool may build it, and Orkosi refuses the take. The
    // app asks for what is missing in place, GitHub name then the yes, and takes the task again by itself)
    standIn.api.state.ownToolAsked = true;
    const ask = '[role=dialog][aria-label="Build with your own coding tool"]';
    // (asked over whichever page is in front: the line of the task is in the left bar on every page of Orkosi)
    await shell.click('.rail [data-nav-id="g-home"]');
    await shell.waitForSelector('[data-screen="dashboard"]');
    await shell.hover('.rail .task-line[data-task="501"]');
    await shell.click('.rail .task-line[data-task="501"] .task-take');
    await shell.waitForSelector(`${ask} [data-own-tool="name"]`);
    await shell.click(`${ask} button:has-text("Cancel")`);
    await shell.waitForSelector(ask, { state: 'detached' });
    await shell.click('.start-card-main');
    await shell.waitForSelector('[data-screen="welcome"]');
    await shell.click('[aria-label="Ready to build here"] button:has-text("Build here")');
    await shell.waitForSelector(`${ask} [data-own-tool="name"]`);
    assert.equal(await shell.textContent(`${ask} h2`), 'Let Claude Code build Harbor Cafe?');
    assert.equal(await shell.isDisabled(`${ask} button[type=submit]`), true, 'no name, nothing to save');
    await shot('05a-own-tool-name');
    await shell.fill(`${ask} input`, 'ana-harbor');
    await shell.click(`${ask} button:has-text("Save the name")`);
    await shell.waitForSelector(`${ask} [data-own-tool="switch"]`);
    assert.match(await shell.textContent(`${ask} [data-own-tool="switch"]`), /shared with ana-harbor on GitHub.*start with own\//);
    assert.equal(standIn.api.state.bsOwnTool, false, 'nothing is switched on before the yes');
    await shot('05b-own-tool-yes');
    await shell.click(`${ask} button:has-text("Yes, and take the task")`);
    await shell.waitForSelector(ask, { state: 'detached' });
    assert.equal(standIn.api.state.bsOwnTool, true);
    assert.equal(standIn.calls.filter((c) => c.path === '/tasks/501/take').length, 3, 'refused twice, then taken');
    await shell.waitForSelector('.ws', { timeout: 60000 });
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('brief: # Task 501')), null, { timeout: 30000 });
    assert.match((await shell.evaluate(() => window.orkosiScreens())).join('\n'), /STAND-IN TOOL started in task-501 on own\/task-501/);
    assert.equal(standIn.calls.find((c) => c.path === '/tasks/501/take').body.tool, 'Claude Code');
    assert.equal(await shell.textContent('.rail .ws-row.is-active .task-title'), 'Add opening hours to the home page');
    // every step is done: the card at the foot of the bar is gone
    await shell.waitForSelector('.start-card', { state: 'detached' });
    await shot('05-the-tool-at-work');

    // with no folder in front the place now offers the work, not the steps
    await shell.click('.rail button[aria-label="Build"]');
    await shell.waitForSelector('[data-screen="welcome"]');
    assert.equal(await shell.textContent('[data-screen="welcome"] h1'), 'Build on this computer');
    assert.equal(await shell.locator('[aria-label="Getting started"]').count(), 0);
    assert.match(await shell.textContent('[aria-label="Ready to build here"] .start-tasks'), /#501 · On this computer/);
    await shot('06-all-set');

    // a later sign-in on this computer starts at Orkosi's pages
    await shell.click('.rail [aria-label="Account"]');
    await shell.click('[role=menu][aria-label="Account"] >> text=Sign out');
    await signIn();
    await shell.waitForSelector('[data-screen="dashboard"]');
    assert.deepEqual(errors, []);
  } catch (err) {
    if (shots) await shell.screenshot({ path: path.join(shots, 'failed.png') }).catch(() => {});
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
});

test('a person who may not connect a computer reads why, and can still work in a folder', { timeout: 120000 }, async () => {
  const run = await signedIn({ name: 'onboarding-member', role: 'member' });
  const { shell } = run;
  try {
    await shell.waitForSelector('[data-screen="welcome"]');
    await shell.waitForSelector('[data-step="computer"].is-now');
    assert.equal(await shell.locator('.rail .task-line').count(), 0, 'no task is listed while this computer is not connected');
    await shell.click('[data-step="computer"] button:has-text("Connect this computer")');
    await shell.waitForSelector('[data-step="computer"] [role=alert]');
    assert.match(await shell.textContent('[data-step="computer"] [role=alert]'), /owner|admin/i);
    assert.equal(run.standIn.keys.length, 0, 'no key was made');
    await run.shot('07-may-not-connect');
    // a chat in a folder needs no connection: it is offered on the same screen
    assert.equal(await shell.isVisible('[data-screen="welcome"] button:has-text("New chat in a folder")'), true);
    run.clean();
  } finally {
    await run.done();
  }
});

test('switching to a member workspace drops the previous Build connection and returning obtains a new one', async () => {
  const run = await signedIn({ name: 'build-workspace' });
  const { shell, standIn } = run;
  const switchTo = async (name) => {
    await shell.locator('.nav-account').click();
    await shell.getByRole('menuitemradio', { name }).click();
    await shell.waitForSelector('.nav-account:has-text("' + name + '")');
  };
  try {
    await shell.waitForSelector('.rail .task-line');
    assert.equal(standIn.keys.length, 1);
    await switchTo('Quay Street');
    await shell.waitForSelector('.rail .task-line', { state: 'detached' });
    assert.equal(standIn.keys[0].is_active, false);
    const disconnected = await shell.evaluate(() => window.desktop.invoke('orkosi:products'));
    assert.equal(disconnected.ok, false);
    assert.equal(disconnected.error.code, 'NOT_CONNECTED');
    await switchTo('Harbor');
    await shell.waitForSelector('.rail .task-line');
    assert.equal(standIn.keys.length, 2);
    assert.equal(standIn.keys[1].is_active, true);
    run.clean();
  } finally {
    await run.done();
  }
});
