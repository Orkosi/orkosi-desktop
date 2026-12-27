/**
 * model-picker.e2e.mjs — one message box whichever tool is behind it, in the real app: the model button of the box
 * opens the picker (search across every tool's models, a rail of the tools on this computer, the list with the one
 * in use ticked, the slider of how hard it thinks, the Fast switch where the tool has one); the lists are the tools'
 * own answers; choosing a model of the same tool changes this conversation the way the tool allows, choosing
 * another tool offers a new conversation; the pill over the box counts what runs; under the box the computer, the
 * folder and the branch. The tools are stand-ins that answer the lines the real ones answer (direct-tool.mjs,
 * model-tools.mjs), so the run spends nobody's subscription.
 *
 *   node --test test/e2e/model-picker.e2e.mjs     SHOTS=<dir> keeps a screenshot of every step; SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { writeDirectTool, directNotes } from './direct-tool.mjs';
import { writeModelTools, modelToolStarts } from './model-tools.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

test('the model picker: the tools of this computer, their own models, one message box', { timeout: 300000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  writeDirectTool(bin);
  writeModelTools(bin);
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
    ORKOSI_DESKTOP_CODEX_HOME: path.join(dir, 'codex-home'),
    ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
    STAND_IN_HELPERS_MS: '9000',
  };
  const box = '.start-box';
  const chat = '.chat.is-direct:not([hidden])';
  const panel = '.model-panel';
  const rows = (shell) =>
    shell.$$eval(`${panel} .model-row`, (els) =>
      els.map((el) => [el.dataset.tool, el.dataset.model, el.querySelector('.model-row-name').textContent]),
    );
  const focused = (shell) => shell.evaluate(() => document.activeElement?.className || '');

  let run = await launch({ userData, env, opens: 'chat' });
  try {
    const { app, shell } = run;
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    // (a capture waits for the entry animations of what is on screen, up to 0.4 s, so a panel is not caught mid-fade)
    const shot = async (name) => {
      if (!shots) return;
      await shell.evaluate(() =>
        Promise.race([
          Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))),
          new Promise((done) => setTimeout(done, 400)),
        ]),
      );
      await shell.screenshot({ path: path.join(shots, `${name}.png`) });
    };
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');

    // a folder with no conversation yet: the same message box, where the tool to start with is chosen
    await shell.waitForSelector(`${box} .chat-form.is-composer`);
    assert.equal(await shell.getAttribute(`${box} .chat-input`, 'placeholder'), 'Ask anything');
    assert.equal(await shell.getAttribute(`${box} button.chat-model`, 'data-tool'), 'claude');
    // under the box: the computer (named once the app has asked it), the folder, the branch
    await shell.waitForFunction((sel) => document.querySelectorAll(`${sel} .chat-under .chat-where`).length === 3, box);
    const under = await shell.$$eval(`${box} .chat-under .chat-where`, (els) => els.map((el) => el.textContent.trim()));
    assert.equal(under.length, 3);
    assert.ok(under[0].length > 0, 'the computer has a name');
    assert.deepEqual(under.slice(1), ['my-site', 'main']);
    await shot('model-box');

    // the panel: a rail of the tools on this computer, the list of the one chosen (asked of the tool itself)
    await shell.click(`${box} button.chat-model`);
    await shell.waitForSelector(panel);
    assert.equal(await focused(shell), 'model-search', 'typing goes to the search');
    assert.deepEqual((await shell.$$eval(`${panel} .model-rail-tool`, (els) => els.map((el) => el.dataset.tool))).sort(), [
      'claude',
      'codex',
      'cursor',
    ]);
    await shell.waitForSelector(`${panel} .model-row[data-tool="claude"][data-model="stand-in-small"]`);
    assert.deepEqual(await rows(shell), [
      ['claude', 'default', 'Default (recommended)'],
      ['claude', 'stand-in-small', 'Stand-in Small'],
    ]);
    assert.equal(await shell.locator(`${panel} .model-row[data-model="default"] .model-row-tick`).count(), 1, 'the one in use is ticked');
    // (the tool said its fast mode is shut over this channel: no switch is drawn)
    assert.equal(await shell.locator(`${panel} .model-fast`).count(), 0);
    await shot('model-panel');

    // search across every tool's models; nothing found says so
    await shell.fill(`${panel} .model-search`, 'astra');
    await shell.waitForSelector(`${panel} .model-row[data-tool="codex"][data-model="gpt-6.3-astra"]`);
    assert.deepEqual(await rows(shell), [['codex', 'gpt-6.3-astra', 'GPT-6.3-Astra']]);
    await shell.fill(`${panel} .model-search`, 'zzz');
    assert.equal((await shell.innerText(`${panel} .model-none`)).trim(), 'No model called “zzz” in your tools.');
    await shell.fill(`${panel} .model-search`, '');

    // the keys: Left/Right move between the tools, Up/Down in the list, Escape closes and gives the focus back
    await shell.keyboard.press('ArrowRight');
    const second = await shell.getAttribute(`${panel} .model-rail-tool.is-on`, 'data-tool');
    assert.notEqual(second, 'claude');
    await shell.keyboard.press('ArrowLeft');
    assert.equal(await shell.getAttribute(`${panel} .model-rail-tool.is-on`, 'data-tool'), 'claude');
    await shell.keyboard.press('ArrowDown');
    assert.equal(await shell.getAttribute(`${panel} .model-row.is-at`, 'data-model'), 'stand-in-small');
    await shell.keyboard.press('Escape');
    await shell.waitForSelector(panel, { state: 'detached' });
    await shell.waitForFunction(() => document.activeElement?.classList.contains('chat-model'));
    await shell.keyboard.press('Enter');
    await shell.waitForSelector(panel);

    // a short window: the panel never leaves the window at the top; it takes the room there is and its list scrolls
    const size = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getSize());
    await shell.keyboard.press('Escape');
    await shell.waitForSelector(panel, { state: 'detached' });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1100, 600)); // (600 is the window's own minimum height)
    await shell.waitForFunction(() => window.innerHeight <= 620);
    await shell.click(`${box} button.chat-model`);
    await shell.waitForSelector(panel);
    const fits = await shell.evaluate(() => {
      const r = document.querySelector('.model-panel').getBoundingClientRect();
      const list = document.querySelector('.model-panel .model-list');
      return { top: r.top, bottom: r.bottom, height: r.height, inner: window.innerHeight, scrolls: list.scrollHeight >= list.clientHeight };
    });
    assert.ok(fits.top >= 0 && fits.bottom <= fits.inner, `the panel stays inside the window: ${JSON.stringify(fits)}`);
    assert.ok(fits.height < 400, `the panel shrank to the room there is: ${JSON.stringify(fits)}`);
    await shot('model-short');
    await shell.keyboard.press('Escape');
    await shell.waitForSelector(panel, { state: 'detached' });
    await app.evaluate(({ BrowserWindow }, was) => BrowserWindow.getAllWindows()[0].setSize(was[0], was[1]), size);
    await shell.waitForFunction((h) => window.innerHeight > h, 600);
    await shell.click(`${box} button.chat-model`);
    await shell.waitForSelector(panel);

    // another tool for the conversation to come: Cursor Agent, its list folded into models with levels and a fast mode
    await shell.click(`${panel} .model-rail-tool[data-tool="cursor"]`);
    await shell.waitForSelector(`${panel} .model-row[data-tool="cursor"][data-model="gpt-5.3-codex"]`);
    assert.ok((await rows(shell)).some(([, , name]) => name === 'Codex 5.3'));
    assert.ok(!(await rows(shell)).some(([, id]) => /-fast$|-high$|-low$/.test(id)), 'the levels and fast ids are folded into their model');
    await shell.click(`${panel} .model-row[data-tool="cursor"][data-model="gpt-5.3-codex"]`);
    await shell.waitForSelector(panel, { state: 'detached' });
    await shell.waitForSelector(`${box} button.chat-model[data-tool="cursor"][data-model="gpt-5.3-codex"]`);
    assert.equal(await shell.inputValue('select[aria-label="Coding tool"]'), 'cursor', 'the toolbar follows the choice');
    // the slider: one stop per level the model has, moved with the arrows, said in a word
    await shell.click(`${box} button.chat-model`);
    await shell.waitForSelector(`${panel} .model-row[data-tool="cursor"][data-model="gpt-5.3-codex"] .model-row-tick`);
    await shot('model-cursor');
    await shell.waitForSelector(`${panel} .model-range`);
    assert.equal(await shell.getAttribute(`${panel} .model-range`, 'aria-valuetext'), 'Auto');
    // (Cursor's id without a level word is the model at its own level: that is "Auto", the first stop)
    assert.equal(await shell.locator(`${panel} .model-dots i`).count(), 4, 'Auto, low, high, extra high');
    await shell.focus(`${panel} .model-range`);
    await shell.keyboard.press('ArrowRight');
    await shell.keyboard.press('ArrowRight');
    assert.equal(await shell.getAttribute(`${panel} .model-range`, 'aria-valuetext'), 'High');
    assert.equal((await shell.innerText(`${panel} .model-level-word`)).trim(), 'High');
    assert.equal(await shell.getAttribute(`${box} button.chat-model`, 'data-effort'), 'high');
    // the Fast switch, where the tool has such a mode
    await shell.click(`${panel} .model-fast`);
    assert.equal(await shell.getAttribute(`${panel} .model-fast`, 'aria-checked'), 'true');
    assert.equal(await shell.getAttribute(`${box} button.chat-model`, 'data-fast'), 'on');
    assert.equal((await shell.innerText(`${box} button.chat-model`)).replace(/\s+/g, ' ').trim(), 'Codex 5.3 High');
    await shot('model-slider');
    // Escape returns focus before the next animation frame, even on a busy desktop.
    assert.equal(
      await shell.evaluate((selector) => {
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return document.activeElement === document.querySelector(selector);
      }, `${box} button.chat-model`),
      true,
    );
    await shell.waitForSelector(panel, { state: 'detached' });

    // the first message starts that tool with that model, in this folder
    await shell.fill(`${box} .chat-input`, 'Add the opening hours');
    await shell.press(`${box} .chat-input`, 'Enter');
    // (Cursor Agent's conversation is read from its store, so it opens as a chat: its terminal is there, behind it)
    await shell.waitForSelector('.term-stack .xterm', { state: 'attached' });
    let starts = modelToolStarts(bin);
    for (let i = 0; i < 40 && !starts.cursor.length; i += 1) {
      await new Promise((r) => setTimeout(r, 250));
      starts = modelToolStarts(bin);
    }
    assert.equal(starts.cursor.length, 1, `one start of Cursor Agent: ${JSON.stringify(starts.cursor)}`);
    assert.equal(starts.cursor[0].args[starts.cursor[0].args.indexOf('--model') + 1], 'gpt-5.3-codex-high-fast');
    assert.equal(starts.cursor[0].cwd, repo);
    // the choice is the folder's now: the next new conversation here starts with it
    const kept = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8'));
    const choice = Object.values(kept.folderChoices || {})[0];
    assert.deepEqual(
      { agent: choice.agent, model: choice.model, effort: choice.effort, fast: choice.fast },
      { agent: 'cursor', model: 'gpt-5.3-codex', effort: 'high', fast: true },
    );
    await shell.click('.tab .tab-x');
    await shell.waitForSelector('.tab', { state: 'detached' });
    await shell.waitForSelector(`${box} button.chat-model[data-tool="cursor"][data-model="gpt-5.3-codex"][data-effort="high"]`);

    // a chat of the app (Claude Code driven without a terminal): the same box, the tool's own list as it said it
    await shell.selectOption('select[aria-label="Coding tool"]', 'claude');
    await shell.click('button:has-text("Start Claude Code")');
    await shell.waitForSelector(`${chat} .chat-hello`);
    assert.equal(await shell.getAttribute(`${chat} .chat-input`, 'placeholder'), 'Ask anything, @ or /');
    assert.equal(await shell.getAttribute(`${chat} button.chat-model`, 'data-tool'), 'claude');
    assert.deepEqual((await shell.$$eval(`${chat} .chat-under .chat-where`, (els) => els.map((el) => el.textContent.trim()))).slice(1), [
      'my-site',
      'main',
    ]);
    assert.equal(await shell.locator(`${chat} .chat-live-pill`).count(), 0, 'nothing runs: no pill');

    // while it works: the pill over the box counts what runs and opens to it; the square stops
    await shell.fill(`${chat} .chat-input`, 'Look with helpers');
    await shell.press(`${chat} .chat-input`, 'Enter');
    await shell.waitForSelector(`${chat} .chat-live-pill:has-text("1 sub-agent · 1 command")`, { timeout: 20000 });
    await shell.waitForSelector(`${chat} .chat-round.is-stop`);
    await shell.click(`${chat} .chat-live-pill`);
    await shell.waitForSelector(`${chat} .chat-live-list`);
    assert.deepEqual(await shell.$$eval(`${chat} .chat-live-item .chat-live-words`, (els) => els.map((el) => el.textContent.trim())), [
      'Running a sub-agent: Find the opening hours',
      'Running npm run lint',
    ]);
    await shot('model-pill');
    await shell.click(`${chat} .chat-live-pill`);
    await shell.waitForSelector(`${chat} .chat-live-list`, { state: 'detached' });
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("the lint is clean.")`, { timeout: 30000 });
    await shell.waitForSelector(`${chat} .chat-live-pill`, { state: 'detached' });
    assert.equal(await shell.locator(`${chat} .chat-round.is-stop`).count(), 0);

    // the level of the same tool: told to the tool at once, and said so under the box
    await shell.click(`${chat} button.chat-model`);
    await shell.waitForSelector(`${panel} .model-row[data-model="stand-in-small"]`);
    assert.equal(await shell.locator(`${panel} .model-rail-tool.is-chosen[data-tool="claude"] .tool-icon`).count(), 1);
    await shell.focus(`${panel} .model-range`);
    await shell.keyboard.press('ArrowRight');
    await shell.waitForSelector(`${chat} button.chat-model[data-effort="low"]`);
    let notes = directNotes(bin);
    assert.deepEqual(notes.asked.at(-1), { subtype: 'apply_flag_settings', settings: { effortLevel: 'low' } });
    assert.match(
      await shell.innerText(`${chat} .chat-choice-note`),
      /Claude Code answers with Default \(recommended\) from your next message\./,
    );
    // another tool cannot take this conversation over: a new one is offered, in this folder, with that model
    await shell.fill(`${panel} .model-search`, 'astra');
    await shell.waitForSelector(`${panel} .model-row[data-tool="codex"][data-model="gpt-6.3-astra"]`);
    await shell.keyboard.press('Enter');
    await shell.waitForSelector(panel, { state: 'detached' });
    assert.equal(
      await shell.getAttribute(`${chat} button.chat-model`, 'data-tool'),
      'claude',
      'the tool of this conversation did not change',
    );
    assert.match(await shell.innerText(`${chat} .chat-choice-note`), /Codex cannot take over this conversation\./);
    await shot('model-other-tool');
    await shell.click(`${chat} .chat-choice-note button:has-text("Start a new conversation with Codex")`);
    // (Codex keeps its terminal; the app draws its conversation in front of it, with the same box)
    await shell.waitForFunction(() => document.querySelectorAll('.tab').length === 2);
    await shell.waitForSelector('.chat:not(.is-direct):not([hidden]) button.chat-model[data-tool="codex"]');
    starts = modelToolStarts(bin);
    for (let i = 0; i < 40 && !starts.codex.filter((s) => s.args[0] !== 'app-server').length; i += 1) {
      await new Promise((r) => setTimeout(r, 250));
      starts = modelToolStarts(bin);
    }
    const codex = starts.codex.filter((s) => s.args[0] !== 'app-server');
    assert.equal(codex.length, 1);
    assert.equal(codex[0].args[codex[0].args.indexOf('-m') + 1], 'gpt-6.3-astra');
    assert.ok(!codex[0].args.some((a) => /model_reasoning_effort/.test(a)), 'no level was chosen: none is set');
    assert.equal(codex[0].cwd, repo);
    assert.deepEqual(errors, []);
  } finally {
    if (run) await close(run.app);
    await standIn.close();
    await hostGone(userData);
    removeFixture(dir);
  }
});
