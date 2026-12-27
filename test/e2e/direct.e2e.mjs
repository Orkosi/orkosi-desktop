/**
 * direct.e2e.mjs — a chat of the app, in the real app: Claude Code is driven without a terminal. The person writes,
 * the words arrive as they are written, what the tool asks leave for (a command, a question with choices, a plan)
 * is answered in the chat, a long answer is stopped, the mode is changed, and after the app is closed and opened
 * again the conversation is there and goes on where it was.
 * The coding tool is a stand-in that speaks the same lines (direct-tool.mjs), so the run spends nobody's
 * subscription.
 *
 *   node --test test/e2e/direct.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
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

test('Claude Code as a chat of the app: no terminal, answered in the chat, kept over a restart', { timeout: 240000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  writeDirectTool(bin);
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');

  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const env = {
    ORKOSI_DESKTOP_ORIGIN: standIn.origin,
    ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
    ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'claude-home'),
    ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
    // a key the person keeps in their environment is theirs and reaches their tool, as in a terminal of the app;
    // the mark of another session of the tool (the app may have been started from one) does not
    ANTHROPIC_API_KEY: 'sk-of-the-person',
    CLAUDECODE: '1',
  };
  const chat = '.chat.is-direct:not([hidden])';
  const said = (shell, kind) => shell.$$eval(`${chat} .chat-msg.is-${kind}:not(.is-live)`, (els) => els.map((el) => el.textContent.trim()));
  const write = async (shell, text) => {
    await shell.fill(`${chat} .chat-input`, text);
    await shell.press(`${chat} .chat-input`, 'Enter');
  };

  let first = await launch({ userData, env, opens: 'chat' });
  try {
    const { app, shell } = first;
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);

    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    // the tool can also be started as the program it is
    await shell.waitForSelector('button:has-text("In its terminal")');
    await shell.click('button:has-text("Start Claude Code")');
    await shell.waitForSelector(`${chat} .chat-hello`);
    // a chat of the app: no terminal is drawn for it, and nothing offers to switch to one
    assert.equal(await shell.locator('.term-stack .xterm').count(), 0);
    assert.equal(await shell.locator('.tabs .seg').count(), 0);
    // (the tool is named by the model button of the box; under it the folder and its branch)
    assert.equal(await shell.getAttribute(`${chat} button.chat-model`, 'data-tool'), 'claude');
    assert.match(await shell.innerText(`${chat} .chat-under`), /main/);
    await shot('d1-new');

    // a message: the words arrive, then the message itself; the tab is named by what was asked
    await write(shell, 'Add the opening hours');
    await shell.waitForFunction((sel) => document.querySelectorAll(`${sel} .chat-msg.is-assistant:not(.is-live)`).length === 1, chat, {
      timeout: 20000,
    });
    assert.deepEqual(await said(shell, 'user'), ['Add the opening hours']);
    assert.deepEqual(await said(shell, 'assistant'), ['You said: Add the opening hours']);
    // Read the first focused frame, before a fade could finish.
    await shell.mouse.move(0, 0);
    const copy = shell.locator(`${chat} .chat-msg.is-user .chat-msg-copy`);
    const opacity = await copy.evaluate((button) => {
      button.focus();
      return getComputedStyle(button).opacity;
    });
    assert.equal(opacity, '1', 'Copy this message is fully visible on focus');
    await shell.focus(`${chat} .chat-input`);
    assert.equal(await shell.locator(`${chat} .is-live`).count(), 0, 'what was being written is the message now');
    await shell.waitForSelector('.tab .tab-words:has-text("Add the opening hours")');
    await shell.waitForSelector(`${chat} .chat-ring[title*="stand-in-1"]`);
    // (the ring says how full the conversation is: no sentence repeats it under the box)
    assert.equal(await shell.locator(`${chat} .chat-meta`).count(), 0);
    // how it was started: without a terminal, asking first, without the marks of another session of the tool, and
    // with the person's own sign-in settings as a terminal of the app has them
    let notes = directNotes(bin);
    assert.equal(notes.starts.length, 1);
    const started = notes.starts[0];
    assert.ok(started.args.includes('--input-format') && started.args.includes('stream-json'));
    assert.equal(started.args[started.args.indexOf('--permission-mode') + 1], 'manual');
    assert.ok(!started.args.some((a) => /dangerously|bypass/i.test(a)), 'never started so that it asks nothing');
    assert.deepEqual(started.leaked, []);
    assert.deepEqual(started.own, ['ANTHROPIC_API_KEY']);
    assert.equal(started.cwd, repo);
    assert.equal(started.resumed, false);

    // leave to run a command: asked in the chat, allowed once
    await write(shell, 'Run the tests');
    await shell.waitForSelector(`${chat} .chat-ask:has-text("npm test")`);
    assert.match(await shell.innerText(`${chat} .chat-ask`), /Claude Code asks to use Bash/);
    assert.equal(await shell.locator(`${chat} .chat-ask button:has-text("terminal")`).count(), 0);
    await shot('d2-asks');
    await shell.click(`${chat} .chat-ask button:has-text("Allow once")`);
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("All 3 tests pass.")`);
    assert.equal(await shell.locator(`${chat} .chat-ask`).count(), 0);
    // refused: the tool is told, and says so
    await write(shell, 'Run the tests again');
    await shell.click(`${chat} .chat-ask button:has-text("Refuse")`);
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("I did not run them.")`);

    // a question with choices: answered in the chat with one press (the card itself is question-card.e2e.mjs)
    await write(shell, 'Ask me which colour');
    await shell.waitForSelector(`${chat} .chat-card:has-text("Which colour should the button have?")`);
    assert.equal(await shell.isDisabled(`${chat} .chat-card button:has-text("Send")`), true);
    await shot('d3-question');
    await shell.click(`${chat} .chat-option:has-text("Green")`);
    await shell.waitForSelector(`${chat} .chat-chosen:has-text("You chose: Green")`);
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You chose: Green")`);
    assert.equal(await shell.locator(`${chat} .chat-card`).count(), 0);

    // a plan: shown, sent back with what to change, then agreed
    await write(shell, 'Make a plan');
    await shell.waitForSelector(`${chat} .chat-plan:has-text("Add the opening hours to the home page")`);
    await shot('d4-plan');
    await shell.fill(`${chat} .chat-ask-box input`, 'Also the footer');
    await shell.click(`${chat} .chat-ask-box button:has-text("Keep planning")`);
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("I keep planning: Also the footer")`);
    await write(shell, 'Make a plan again');
    await shell.click(`${chat} .chat-ask-box button:has-text("Go ahead")`);
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("The plan was agreed: I start.")`);

    // a long answer is seen while it is written, and stopped
    await write(shell, 'Be slow');
    await shell.waitForSelector(`${chat} .chat-msg.is-live:has-text("step 3")`);
    await shell.waitForSelector('.rail .ws-row .pulse');
    await shot('d5-live');
    await shell.click(`${chat} button[aria-label="Stop"]`);
    await shell.waitForSelector(`${chat} .chat-note:has-text("Stopped by you.")`);
    assert.equal(await shell.locator(`${chat} .is-live`).count(), 0);
    await shell.waitForSelector(`${chat} button[aria-label="Send"]`);

    // the mode: told to the tool at once, and kept for the next conversation
    const mode = `${chat} button.chat-mode`;
    assert.equal(await shell.getAttribute(mode, 'data-mode'), 'ask');
    await shell.click(mode);
    assert.deepEqual(await shell.$$eval(`${chat} .chat-mode-menu [role="menuitemradio"]`, (els) => els.map((el) => el.dataset.mode)), [
      'ask',
      'edits',
      'auto',
      'plan',
      'full',
    ]);
    await shot('d5b-modes');
    await shell.click(`${chat} .chat-mode-menu [data-mode="plan"]`);
    await shell.waitForSelector(`${mode}[data-mode="plan"]:has-text("Plan only")`);
    notes = directNotes(bin);
    assert.deepEqual(
      notes.asked.map((a) => a.subtype),
      ['interrupt', 'set_permission_mode'],
    );
    assert.equal(notes.asked[1].mode, 'plan');

    // how hard it thinks: a slider with one stop per level the tool's own list gives the model in use; the choice is
    // told to the tool at once
    const panel = `${chat} .model-panel`;
    await shell.click(`${chat} button.chat-model`);
    await shell.waitForSelector(`${panel} .model-range`);
    assert.equal(await shell.getAttribute(`${panel} .model-range`, 'aria-valuetext'), 'Auto');
    assert.equal(await shell.locator(`${panel} .model-dots i`).count(), 4, 'Auto, low, medium, high');
    await shell.focus(`${panel} .model-range`);
    await shell.fill(`${panel} .model-range`, '3');
    // (the button says the model and the level, as one)
    await shell.waitForSelector(`${chat} button.chat-model[data-effort="high"]`);
    assert.equal((await shell.innerText(`${chat} button.chat-model`)).replace(/\s+/g, ' ').trim(), 'Default (recommended) High');
    notes = directNotes(bin);
    assert.deepEqual(notes.asked.at(-1), { subtype: 'apply_flag_settings', settings: { effortLevel: 'high' } });
    await shell.keyboard.press('Escape');
    await shell.waitForSelector(panel, { state: 'detached' });
    // how full the conversation is: the tool's own figures, as a ring beside the arrow
    assert.match(
      await shell.getAttribute(`${chat} .chat-ring`, 'aria-label'),
      /^\d\d% of what the tool can hold is in use \(\d\dk of 200k tokens\)$/,
    );

    // the model: the list is the tool's own (what it said as it started), with the tool's mark beside it; the
    // choice is told to the tool at once
    await shell.click(`${chat} button.chat-model`);
    await shell.waitForSelector(`${panel} .model-row[data-model="stand-in-small"]`);
    await shot('d5a-model');
    assert.deepEqual(
      await shell.$$eval(`${panel} .model-row[data-model]`, (els) =>
        els.map((el) => [el.dataset.model, el.querySelector('.model-row-name').textContent]),
      ),
      [
        ['default', 'Default (recommended)'],
        ['stand-in-small', 'Stand-in Small'],
      ],
    );
    assert.equal(await shell.locator(`${panel} .model-rail-tool.is-chosen[data-tool="claude"] .tool-icon`).count(), 1);
    assert.equal(await shell.locator(`${panel} .model-row[data-model="default"] .model-row-tick`).count(), 1, 'the one in use is ticked');
    await shell.click(`${panel} .model-row[data-model="stand-in-small"]`);
    await shell.waitForFunction((sel) => document.querySelector(`${sel} button.chat-model`).title.includes('Quick'), chat);
    notes = directNotes(bin);
    // (the smaller model takes no level of effort: the one chosen for the other is taken back, and no slider is shown)
    assert.deepEqual(notes.asked.slice(-2), [
      { subtype: 'set_model', model: 'stand-in-small' },
      { subtype: 'apply_flag_settings', settings: { effortLevel: null } },
    ]);
    await shell.click(`${chat} button.chat-model`);
    await shell.waitForSelector(`${panel} .model-row[data-model="stand-in-small"] .model-row-tick`);
    assert.equal(await shell.locator(`${panel} .model-range`).count(), 0);
    await shell.keyboard.press('Escape');
    await shell.waitForSelector(panel, { state: 'detached' });
    assert.deepEqual(errors, []);
    await close(app);
    first = null;
    assert.equal(await hostGone(userData), true);

    // opened again: the conversation is there as it was, and the next message goes on in it
    const second = await launch({ userData, env, opens: 'chat' });
    first = second;
    await second.shell.click('.rail .ws-row:has-text("my-site")');
    await second.shell.waitForSelector('.tab .tab-words:has-text("Add the opening hours")');
    await second.shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You chose: Green")`);
    assert.equal(directNotes(bin).starts.length, 1, 'nothing is started until the person writes');
    assert.equal(await second.shell.getAttribute(`${chat} button.chat-mode`, 'data-mode'), 'plan');
    assert.equal(
      await second.shell.getAttribute(`${chat} button.chat-model`, 'data-model'),
      'stand-in-small',
      'the choice is there before the tool runs again',
    );
    await write(second.shell, 'And the footer');
    await second.shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You said: And the footer")`);
    notes = directNotes(bin);
    assert.equal(notes.starts.length, 2);
    assert.equal(notes.starts[1].resumed, true);
    assert.equal(notes.starts[1].session, started.session);
    assert.equal(notes.starts[1].args[notes.starts[1].args.indexOf('--permission-mode') + 1], 'plan');
    assert.equal(notes.starts[1].args[notes.starts[1].args.indexOf('--model') + 1], 'stand-in-small');
    const report = second.shell.locator('.rail .ws-row.is-active .ws-execution');
    // The stand-in streams the whole UI guidance word by word before sending the model report.
    await report.filter({ hasText: 'Used stand-in-1' }).waitFor({ timeout: 45000 });
    assert.match(await report.innerText(), /Local · Used stand-in-1 · Requested stand-in-small · Billing unavailable/);
    await second.shell.getByText(/Served stand-in-1 · Requested stand-in-small · Billing unavailable/).waitFor({ timeout: 5000 });
    await second.shell.keyboard.press('Tab');
    await second.shell.locator('.rail .ws-row.is-active').focus();
    assert.ok(await report.evaluate((el) => el.scrollWidth <= el.clientWidth));
    if (shots) await second.shell.screenshot({ path: path.join(shots, 'd6-again.png') });

    // closed: its program ends and it is not there the next time
    await second.shell.click('.tab .tab-x');
    await second.shell.waitForSelector('.tab', { state: 'detached' });
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).directChats, []);
  } finally {
    if (first) await close(first.app);
    await standIn.close();
    await hostGone(userData);
  }
});

test('a Claude Code that is not signed in says so in the chat, and the setting sends it to its terminal', { timeout: 120000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const bin = path.join(dir, 'bin');
  writeDirectTool(bin);
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const chat = '.chat.is-direct:not([hidden])';
  const { app, shell } = await launch({
    userData,
    opens: 'chat',
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
      STAND_IN_SIGNED_OUT: '1',
    },
  });
  try {
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    await shell.click('button:has-text("Start Claude Code")');
    await shell.fill(`${chat} .chat-input`, 'Hello');
    await shell.press(`${chat} .chat-input`, 'Enter');
    await shell.waitForSelector(`${chat} .chat-msg.is-error:has-text("Claude Code is not signed in on this computer")`);
    // the app never asks for the sign-in itself: no field for a password or a key anywhere in the chat
    assert.equal(await shell.locator(`${chat} input[type=password]`).count(), 0);
    // signed in since (by the person, in a terminal): the next message is answered
    fs.writeFileSync(path.join(dir, 'signed-in'), '');
    await shell.click('.tab .tab-x');
    await shell.click('button:has-text("Start Claude Code")');
    await shell.fill(`${chat} .chat-input`, 'Hello again');
    await shell.press(`${chat} .chat-input`, 'Enter');
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You said: Hello again")`);

    // the person's choice in Settings: the tool in its own terminal, as before
    await shell.evaluate(() => window.desktop.invoke('settings:set', { toolOpens: 'terminal' }));
    const ws = await shell.evaluate(async () => (await window.desktop.invoke('ws:list')).value[0].id);
    const made = await shell.evaluate(
      async (id) => (await window.desktop.invoke('chat:start', { workspaceId: id, agent: 'amp' })).error?.message || null,
      ws,
    );
    assert.match(String(made), /works in its terminal here/);
  } finally {
    await close(app);
    await standIn.close();
    await hostGone(userData);
  }
});
