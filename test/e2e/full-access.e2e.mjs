/**
 * full-access.e2e.mjs — how much Claude Code asks before it acts, in the real app: the menu of the message box, and
 * full access behind a second yes. A new conversation always asks first; full access is the person's choice in one
 * conversation, said twice; the tool is then started again where it was with its own flag for it, runs a command
 * without asking, and goes back to asking when the person says so. A computer whose settings refuse full access
 * keeps asking, and the chat says why.
 * The coding tool is a stand-in that speaks the same lines (direct-tool.mjs), so the run spends nobody's
 * subscription.
 *
 *   node --test test/e2e/full-access.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { writeDirectTool, directNotes } from './direct-tool.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const chat = '.chat.is-direct:not([hidden])';
const mode = `${chat} button.chat-mode`;
const ALLOW = '--allow-dangerously-skip-permissions';
const ASKS = `${chat} button:has-text("Allow once")`;
/** The stand-in writes how it was started as it starts: a moment after the app started it. */
const starts = async (bin, n) => {
  for (let i = 0; i < 100 && directNotes(bin).starts.length < n; i += 1) await new Promise((r) => setTimeout(r, 50));
  return directNotes(bin).starts;
};

async function open(more = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const bin = path.join(dir, 'bin');
  writeDirectTool(bin);
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const env = {
    ORKOSI_DESKTOP_ORIGIN: standIn.origin,
    ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
    ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'claude-home'),
    ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
    ...more,
  };
  const { app, shell } = await launch({ userData, env, opens: 'chat' });
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);
  await shell.click('button[aria-label="Build"]');
  await shell.click('text=Open a folder without connecting');
  await shell.waitForSelector('.ws');
  await shell.click('button:has-text("Start Claude Code")');
  await shell.waitForSelector(`${chat} .chat-hello`);
  const write = async (text) => {
    await shell.fill(`${chat} .chat-input`, text);
    await shell.press(`${chat} .chat-input`, 'Enter');
  };
  const done = async () => {
    await close(app);
    await standIn.close();
    await hostGone(userData);
  };
  return { app, shell, bin, write, done, userData, env };
}

test('full access is chosen in one conversation, said twice, and can be taken back', { timeout: 180000 }, async () => {
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const { shell, bin, write, done } = await open();
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  try {
    // a new conversation asks first, and was started without the tool's flag for full access
    assert.equal(await shell.getAttribute(mode, 'data-mode'), 'ask');
    await write('Add the opening hours');
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You said: Add the opening hours")`);
    let notes = directNotes(bin);
    assert.equal(notes.starts.length, 1);
    assert.ok(!notes.starts[0].args.some((a) => /dangerously|bypass/i.test(a)));

    // the menu: the fifth choice is marked; choosing it asks first, and "Cancel" changes nothing
    await shell.click(mode);
    await shell.waitForSelector(`${chat} .chat-mode-menu [data-mode="full"].is-full:has-text("Full access")`);
    await shot('f1-menu');
    await shell.click(`${chat} .chat-mode-menu [data-mode="full"]`);
    await shell.waitForSelector('[role="dialog"][aria-label="Full access"]');
    assert.match(
      await shell.innerText('[role="dialog"][aria-label="Full access"]'),
      /without asking you first[\s\S]*this conversation only/,
    );
    await shot('f2-ask');
    await shell.click('[role="dialog"][aria-label="Full access"] button:has-text("Cancel")');
    await shell.waitForSelector('[role="dialog"][aria-label="Full access"]', { state: 'detached' });
    assert.equal(await shell.getAttribute(mode, 'data-mode'), 'ask');
    assert.equal(directNotes(bin).starts.length, 1);
    assert.deepEqual(directNotes(bin).asked, []);

    // said yes: the tool is started again where it was, with its own flag, and the box says so in the warning colour
    await shell.click(mode);
    await shell.click(`${chat} .chat-mode-menu [data-mode="full"]`);
    await shell.click('[role="dialog"][aria-label="Full access"] button:has-text("Give full access")');
    await shell.waitForSelector(`${mode}.is-full[data-mode="full"]:has-text("Full access")`);
    assert.equal((await starts(bin, 2)).length, 2);
    notes = directNotes(bin);
    assert.ok(notes.starts[1].args.includes(ALLOW));
    assert.equal(notes.starts[1].args[notes.starts[1].args.indexOf('--permission-mode') + 1], 'bypassPermissions');
    assert.equal(notes.starts[1].resumed, true);
    assert.equal(notes.starts[1].session, notes.starts[0].session, 'the same conversation goes on');
    assert.equal(await shell.locator(`${chat} .chat-note`).count(), 0, 'nothing ended for the person');
    // a command is now run without a question
    await write('Run the tests');
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("All 3 tests pass.")`);
    assert.equal(await shell.locator(ASKS).count(), 0);
    await shot('f3-full');

    // taken back: the running tool is told, nothing is started again, and the next command is asked for
    await shell.click(mode);
    await shell.click(`${chat} .chat-mode-menu [data-mode="ask"]`);
    await shell.waitForSelector(`${mode}[data-mode="ask"]:not(.is-full)`);
    notes = directNotes(bin);
    assert.equal(notes.starts.length, 2);
    assert.deepEqual(notes.asked.at(-1), { subtype: 'set_permission_mode', mode: 'manual' });
    await write('Run the tests again');
    await shell.waitForSelector(ASKS);

    // another conversation in the same folder starts by asking, without the flag
    await shell.click('.ws-tools button:has-text("Claude Code")');
    await shell.waitForFunction(
      (sel) => document.querySelector(sel)?.dataset.mode === 'ask' && document.querySelectorAll('.tab').length === 2,
      mode,
    );
    assert.equal((await starts(bin, 3)).length, 3);
    notes = directNotes(bin);
    assert.ok(!notes.starts[2].args.some((a) => /dangerously|bypass/i.test(a)));
  } finally {
    await done();
  }
});

test('a computer whose settings refuse full access keeps asking, and the chat says why', { timeout: 120000 }, async () => {
  const { shell, bin, write, done } = await open({ STAND_IN_NO_FULL: '1' });
  try {
    await write('Add the opening hours');
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You said: Add the opening hours")`);
    await shell.click(mode);
    await shell.click(`${chat} .chat-mode-menu [data-mode="full"]`);
    await shell.click('[role="dialog"][aria-label="Full access"] button:has-text("Give full access")');
    await shell.waitForSelector(`${chat} .chat-note:has-text("do not allow full access")`);
    await shell.waitForSelector(`${mode}[data-mode="ask"]:not(.is-full)`);
    assert.equal((await starts(bin, 2)).length, 2);
    await write('Run the tests');
    await shell.waitForSelector(ASKS);
  } finally {
    await done();
  }
});
