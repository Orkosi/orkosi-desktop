/**
 * dictation.e2e.mjs — dictation by voice, in the real app: a microphone in the message box and in the New task
 * dialog. Press, speak, the words appear, press again to stop. The first press explains in plain words what the
 * system will ask; while it listens the button shows the level of the voice; one microphone listens at a time; a
 * computer without a recogniser shows no microphone at all. The recogniser is a stand-in that speaks the helper's
 * lines (speech-stand-in.mjs), so the run asks the system for nothing and works on every computer.
 *
 *   node --test test/e2e/dictation.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { writeDirectTool } from './direct-tool.mjs';
import { writeSpeechStandIn, speechStarts } from './speech-stand-in.mjs';
import { signInFixture } from './orkosi-helper.mjs';
import { lowContrast, said as unreadable } from './contrast.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const chat = '.chat:not([hidden])';
const mic = `${chat} .mic`;

/** A folder with a repository, a stand-in coding tool and a stand-in recogniser, for one run. */
function prepare() {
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
  const speechDir = path.join(dir, 'speech');
  const helper = writeSpeechStandIn(speechDir);
  const env = {
    ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
    ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'claude-home'),
    ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
    ORKOSI_DESKTOP_SPEECH_HELPER: helper,
  };
  return { dir, shots, repo, speechDir, env };
}

/** The --level of a button, as its style says it. */
const levelOf = (shell, selector) => shell.$eval(selector, (el) => Number(el.style.getPropertyValue('--level')));

test(
  'the message box: the first press explains, then press, speak, the words appear, press again to stop',
  { timeout: 180000 },
  async () => {
    const { dir, shots, repo, speechDir, env } = prepare();
    const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
    const userData = path.join(dir, 'profile');
    // the system has not been asked for the microphone yet on this computer
    const { app, shell } = await launch({
      userData,
      env: { ...env, ORKOSI_DESKTOP_ORIGIN: standIn.origin, ORKOSI_DESKTOP_SPEECH_MIC: 'not-determined' },
      opens: 'chat',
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
      await shell.click('button:has-text("Start Claude Code")');
      await shell.waitForSelector(`${chat} .chat-hello`);
      // the microphone stands in the row of the box, beside the ring and the arrow, and says what it does
      await shell.waitForSelector(mic);
      assert.equal(await shell.getAttribute(mic, 'aria-label'), 'Dictate the message');
      assert.equal(await shell.getAttribute(mic, 'aria-pressed'), 'false');
      assert.ok(await shell.$(`${mic} svg.px-icon`), 'the microphone is drawn with the app’s own pixel icon');
      await shell.fill(`${chat} .chat-input`, 'Please');
      await shot('v1-mic-in-the-box');

      // the first press: what the system will ask, in plain words, and the choice to not do it
      await shell.click(mic);
      const asks = '[role=dialog][aria-label="Use the microphone"]';
      await shell.waitForSelector(asks);
      assert.match(
        await shell.innerText(asks),
        /turns the sound into words on this computer\. Nothing is sent anywhere and no sound is kept\./,
      );
      assert.match(await shell.innerText(asks), /ask you once to allow the microphone, and once to allow speech recognition/);
      assert.equal(unreadable(await lowContrast(shell)), '', 'every word of the question can be read');
      await shot('v2-first-press-asks');
      await shell.click(`${asks} button:has-text("Not now")`);
      await shell.waitForSelector(asks, { state: 'detached' });
      assert.deepEqual(speechStarts(speechDir), [], 'nothing listened');
      assert.equal(await shell.getAttribute(mic, 'aria-pressed'), 'false');
      // asked again on the next press (the system was never asked), and this time allowed
      await shell.click(mic);
      await shell.waitForSelector(asks);
      await shell.click(`${asks} button:has-text("Allow and start")`);
      await shell.waitForSelector(asks, { state: 'detached' });

      // listening: the button is pressed, filled, and its bars follow the voice
      await shell.waitForSelector(`${mic}.is-listening`);
      assert.equal(await shell.getAttribute(mic, 'aria-pressed'), 'true');
      assert.equal(await shell.getAttribute(mic, 'aria-label'), 'Stop dictating');
      await shell.waitForSelector(`${mic} .mic-level i`);
      await shell.waitForFunction((sel) => Number(document.querySelector(sel).style.getPropertyValue('--level')) > 0, mic);
      const first = await levelOf(shell, mic);
      await shell.waitForFunction(
        ([sel, was]) => Number(document.querySelector(sel).style.getPropertyValue('--level')) !== was,
        [mic, first],
      );
      assert.deepEqual(
        speechStarts(speechDir).map((s) => s.args),
        [['--lang', 'en-GB']],
        'the recogniser was started once, for the language of the interface',
      );
      // the words appear as they are heard, after what was typed, and are rewritten as more is heard
      await shell.waitForFunction((sel) => document.querySelector(sel).value === 'Please Add the opening', `${chat} .chat-input`);
      await shell.waitForFunction(
        (sel) => document.querySelector(sel).value === 'Please Add the opening hours to the home page',
        `${chat} .chat-input`,
      );
      assert.equal(unreadable(await lowContrast(shell)), '', 'the listening button and its bars can be read');
      await shot('v3-listening-words-appear');

      // pressed again: the listening stops, the last words settle, and the message is sent as any other
      await shell.click(mic);
      await shell.waitForSelector(`${mic}:not(.is-listening)`);
      assert.equal(await shell.getAttribute(mic, 'aria-pressed'), 'false');
      assert.equal(await shell.inputValue(`${chat} .chat-input`), 'Please Add the opening hours to the home page');
      assert.equal(await levelOf(shell, mic), 0, 'the bars rest');
      await shot('v4-stopped');
      await shell.press(`${chat} .chat-input`, 'Enter');
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You said: Please Add the opening hours to the home page")`, {
        timeout: 20000,
      });
      assert.equal(await shell.inputValue(`${chat} .chat-input`), '');

      // a recogniser that fails says so in words, and the button is at rest again
      fs.writeFileSync(path.join(speechDir, 'speech-fail'), '');
      await shell.click(mic);
      await shell.waitForSelector('.toast:has-text("No microphone was found on this computer.")');
      await shell.waitForSelector(`${mic}:not(.is-listening)`);
      assert.equal(speechStarts(speechDir).length, 2);
      await shot('v5-refused-in-words');

      assert.deepEqual(errors, []);
    } catch (err) {
      if (shots) {
        await shot('dictation-failed').catch(() => {});
        fs.writeFileSync(
          path.join(shots, 'dictation-failed.txt'),
          await shell.evaluate(() => document.body.innerText).catch(() => 'no page'),
        );
      }
      throw err;
    } finally {
      await close(app);
      await standIn.close();
      await hostGone(userData);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);

test('the New task dialog: a microphone on the title and on the details; one listens at a time', { timeout: 180000 }, async () => {
  const { dir, shots, speechDir, env } = prepare();
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({ userData, account: true, env: { ...env, ORKOSI_DESKTOP_ORIGIN: standIn.origin } });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  const dialog = '[role=dialog][aria-label="New task"]';

  try {
    await shell.waitForSelector('.signin');
    await signInFixture(shell);
    await shell.waitForSelector('.rail .task-line', { timeout: 20000 });
    await shell.click('.rail .nav-actions >> text=New task');
    await shell.waitForSelector(dialog);
    // (what this computer can do is asked when the dialog is drawn; the microphones follow the answer)
    await shell.waitForSelector(`${dialog} .mic`);
    assert.deepEqual(await shell.$$eval(`${dialog} .mic`, (els) => els.map((el) => el.getAttribute('aria-label'))), [
      'Dictate the title',
      'Dictate the details',
    ]);
    await shot('v6-new-task-mics');

    // the microphone has been allowed on this computer already: it listens at once
    await shell.click(`${dialog} [aria-label="Dictate the title"]`);
    await shell.waitForSelector(`${dialog} .field-label .mic.is-listening`);
    await shell.waitForFunction(
      (sel) => document.querySelector(sel).value === 'Add the opening hours to the home page',
      `${dialog} [aria-label="Title of the task"]`,
    );
    assert.equal(unreadable(await lowContrast(shell)), '', 'every word and icon of the dialog can be read while it listens');
    await shot('v7-new-task-listening');
    // the details' microphone pressed while the title's listens: one microphone, the title's ends with its words kept
    await shell.click(`${dialog} [aria-label="Dictate the details"]`);
    await shell.waitForFunction((sel) => document.querySelectorAll(`${sel} .mic.is-listening`).length === 1, dialog);
    assert.deepEqual(
      await shell.$$eval(`${dialog} .mic`, (els) =>
        els.map((el) => [el.getAttribute('aria-label'), el.classList.contains('is-listening')]),
      ),
      [
        ['Dictate the title', false],
        ['Stop dictating', true],
      ],
    );
    assert.equal(await shell.inputValue(`${dialog} [aria-label="Title of the task"]`), 'Add the opening hours to the home page');
    await shell.waitForFunction(
      (sel) => document.querySelector(sel).value.startsWith('Add the opening hours'),
      `${dialog} [aria-label="Details of the task"]`,
    );
    await shell.click(`${dialog} [aria-label="Stop dictating"]`);
    await shell.waitForFunction((sel) => document.querySelectorAll(`${sel} .mic.is-listening`).length === 0, dialog);
    assert.equal(speechStarts(speechDir).length, 2);
    await shot('v8-new-task-dictated');
    // the words are the task's: the dialog is sent as any other
    await shell.click(`${dialog} button:has-text("Create the task")`);
    await shell.waitForSelector(dialog, { state: 'detached' });
    await shell.waitForSelector('.rail .task-line:has-text("Add the opening hours to the home page")');
    const made = standIn.tasks.find((t) => t.title === 'Add the opening hours to the home page');
    assert.ok(made, 'the dictated title is the task’s');
    assert.match(made.description, /^Add the opening hours/);
    assert.deepEqual(errors, []);
  } catch (err) {
    if (shots) await shot('dictation-task-failed').catch(() => {});
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    await hostGone(userData);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a computer without a recogniser shows no microphone', { timeout: 120000 }, async () => {
  const { dir, repo, env } = prepare();
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    env: { ...env, ORKOSI_DESKTOP_ORIGIN: standIn.origin, ORKOSI_DESKTOP_SPEECH_HELPER: 'off' },
    opens: 'chat',
  });
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);
  try {
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    await shell.click('button:has-text("Start Claude Code")');
    await shell.waitForSelector(`${chat} .chat-hello`);
    await shell.waitForSelector(`${chat} .chat-ring, ${chat} .chat-round`);
    // (the answer about the recogniser is asked when the box is drawn; a moment for it to arrive)
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(await shell.locator(`${chat} .mic`).count(), 0, 'no control for something that does not work here');
  } finally {
    await close(app);
    await standIn.close();
    await hostGone(userData);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
