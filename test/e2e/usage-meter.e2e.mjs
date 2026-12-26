/**
 * usage-meter.e2e.mjs — the plan meter of the status bar, in the real app: per coding tool its mark and the percent
 * of its plan used, as the tool reports it (Codex's own session record, Claude Code's word at the end of a turn),
 * the panel with one row per tool and the detail of one (its windows, their resets, the plan, the credits, the age
 * of the figure), the tools that report no limit said so in words, the switch for Anthropic off and explained, the
 * keyboard, the narrow bar, and the way to the Use screen. Stand-in tools: nobody's subscription is spent.
 *
 *   node --test test/e2e/usage-meter.e2e.mjs      SHOTS=<dir> keeps a screenshot of every step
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

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

// a stand-in Cursor Agent: it names its plan the way the real one does in `about`, and nothing else
const FAKE_CURSOR = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "2026.12.23 (stand-in)"; exit 0; fi
if [ "$1" = "about" ]; then printf 'About Cursor CLI\\n\\nCLI Version         2026.12.23\\nModel               Auto\\nSubscription Tier   Pro\\nOS                  darwin\\n'; exit 0; fi
echo "STAND-IN CURSOR"
`;
const FAKE_GEMINI = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "0.9.9 (stand-in)"; exit 0; fi
echo "STAND-IN GEMINI"
`;

/** Codex's session record of a turn, as the real one writes it: the week 36% used, resetting in 6 days 16 hours. */
function writeCodexRecord(home, now = Date.now()) {
  const d = new Date(now);
  const dir = path.join(
    home,
    'sessions',
    String(d.getFullYear()),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  );
  fs.mkdirSync(dir, { recursive: true });
  const line = (o) => `${JSON.stringify(o)}\n`;
  fs.writeFileSync(
    path.join(dir, 'rollout-2026-12-26T13-10-43-01a2b279.jsonl'),
    line({ timestamp: new Date(now - 60000).toISOString(), type: 'session_meta', payload: { id: '01a2b279', cwd: '/somewhere' } }) +
      line({
        timestamp: new Date(now).toISOString(),
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: { total_token_usage: { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 100 }, model_context_window: 258400 },
          rate_limits: {
            limit_id: 'codex',
            limit_name: null,
            primary: { used_percent: 36.0, window_minutes: 10080, resets_at: Math.floor(now / 1000) + 6 * 86400 + 16 * 3600 + 120 },
            secondary: null,
            credits: { has_credits: true, unlimited: false, balance: '62500.0000000000' },
            individual_limit: null,
            spend_control_reached: null,
            plan_type: 'pro',
            rate_limit_reached_type: null,
          },
        },
      }),
  );
}

test('the plan meter: each tool’s share as the tool reports it, the panel, the keyboard, the narrow bar', { timeout: 180000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  writeDirectTool(bin);
  fs.writeFileSync(path.join(bin, 'cursor-agent'), FAKE_CURSOR, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'gemini'), FAKE_GEMINI, { mode: 0o755 });
  const codexHome = path.join(dir, 'codex-home');
  writeCodexRecord(codexHome);
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    opens: 'chat',
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'claude-home'),
      ORKOSI_DESKTOP_CODEX_HOME: codexHome,
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin'].join(path.delimiter),
    },
  });
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  const bar = '.status-bar';
  const meter = `${bar} .usage-meter`;
  const panel = '.usage-panel';
  const settings = () => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8'));
  try {
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    await shell.click('button[aria-label="Build"]');

    // the bar: Codex's share from its own record, before any tool ran here; Claude Code has said nothing yet
    await shell.waitForSelector(`${meter}:has-text("36%")`);
    let said = await shell.innerText(meter);
    assert.match(said, /^Used\s*36%$/);
    assert.equal(await shell.getAttribute(meter, 'aria-expanded'), 'false');
    assert.equal(await shell.locator(`${meter} svg.tool-icon`).count(), 1);

    // a turn of Claude Code: its word on its own windows reaches the bar a moment after the answer
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    await shell.click('button:has-text("Start Claude Code")');
    const chat = '.chat.is-direct:not([hidden])';
    await shell.waitForSelector(`${chat} .chat-hello`);
    await shell.fill(`${chat} .chat-input`, 'hello');
    await shell.press(`${chat} .chat-input`, 'Enter');
    await shell.waitForSelector(`${chat} :text("You said: hello")`);
    await shell.waitForSelector(`${meter}:has-text("31%")`);
    said = await shell.innerText(meter);
    assert.match(said, /^Used\s*31%\s*36%$/);
    assert.equal(await shell.locator(`${meter} svg.tool-icon`).count(), 2);
    assert.match(await shell.getAttribute(`${meter} .usage-tool`, 'title'), /^Claude Code: 31% of its 5-hour limit used\. OK\.$/);
    await shot('u1-bar');

    // the panel opens from the keyboard, with one row per tool in the app's order, and the first tool in detail
    await shell.focus(meter);
    await shell.keyboard.press('Enter');
    await shell.waitForSelector(`${panel}[role="dialog"][aria-label="Plan use"]`);
    assert.equal(await shell.getAttribute(meter, 'aria-expanded'), 'true');
    const rows = await shell.locator(`${panel} .usage-row`).allInnerTexts();
    assert.equal(rows.length, 4);
    assert.match(rows[0].replace(/\s+/g, ' '), /^Claude Code in 4h 0\dm 31%$/);
    assert.match(rows[1].replace(/\s+/g, ' '), /^Codex · Pro in 6d 16h 36%$/);
    assert.match(rows[2].replace(/\s+/g, ' '), /^Cursor Agent · Pro not reported$/);
    assert.match(rows[3].replace(/\s+/g, ' '), /^Gemini CLI not reported$/);
    assert.equal(await shell.evaluate(() => document.activeElement.classList.contains('usage-row')), true);
    const detail = `${panel} .usage-detail`;
    let words = (await shell.innerText(detail)).replace(/\s+/g, ' ');
    assert.match(words, /Claude Code Updated just now 5-hour · resets in 4h 0\dm OK 31%/);
    assert.match(words, /Weekly · resets in 2d [45]h OK 9%/);
    assert.match(words, /Resets \w{3} \d{1,2} \w{3}, \d{2}:\d{2}/); // the person's own clock
    assert.match(words, /From Claude Code, at the end of its last turn in this app\./);
    assert.match(words, /Ask Anthropic for your plan use with the sign-in Claude Code keeps on this computer/);
    assert.match(words, /sent to api\.anthropic\.com and nowhere else/);
    if (process.platform === 'darwin') assert.match(words, /the system asks once whether Orkosi may read that sign-in from the keychain/);
    assert.equal(await shell.isChecked(`${detail} input[role="switch"]`), false);
    assert.equal(settings().claudeUsageFromAnthropic, undefined);
    assert.equal(await shell.locator(`${detail} progress`).count(), 2);

    // the arrows move between the rows and the detail follows: Codex, its plan, its week, its credits
    await shell.keyboard.press('ArrowDown');
    assert.equal(
      await shell.evaluate(() => document.activeElement.getAttribute('aria-label')),
      'Codex, Pro: 36% of its weekly limit used, OK',
    );
    words = (await shell.innerText(detail)).replace(/\s+/g, ' ');
    assert.match(
      words,
      /^Codex Pro plan Updated just now Weekly · resets in 6d 16h OK 36% Resets \w{3} \d{1,2} \w{3}, \d{2}:\d{2} Credits 62,500 credits available From Codex’s own session record on this computer\.$/,
    );
    assert.equal(await shell.locator(`${detail} input[role="switch"]`).count(), 0);
    await shot('u2-panel');
    await shell.keyboard.press('ArrowDown');
    words = (await shell.innerText(detail)).replace(/\s+/g, ' ');
    assert.match(words, /^Cursor Agent Pro plan Cursor Agent names its plan but does not report how much of it is used\.$/);
    await shell.keyboard.press('ArrowDown');
    assert.match((await shell.innerText(detail)).replace(/\s+/g, ' '), /^Gemini CLI Gemini CLI does not report its limit\.$/);
    await shell.keyboard.press('ArrowDown'); // the last row: stays
    assert.match((await shell.innerText(detail)).replace(/\s+/g, ' '), /^Gemini CLI/);
    await shell.keyboard.press('ArrowUp');
    await shell.keyboard.press('ArrowUp');
    await shell.keyboard.press('ArrowUp');
    assert.match((await shell.innerText(detail)).replace(/\s+/g, ' '), /^Claude Code/);
    // the refresh reads again, and the figures stay as the tools last said them
    await shell.click(`${panel} [aria-label="Read again"]`);
    await shell.waitForSelector(`${panel} [aria-label="Read again"]:not([disabled])`);
    assert.match(await shell.innerText(meter), /31%\s*36%/);

    // Escape closes the panel and the keyboard is back on the bar
    await shell.keyboard.press('Escape');
    await shell.waitForSelector(panel, { state: 'detached' });
    assert.equal(await shell.evaluate(() => document.activeElement.classList.contains('usage-meter')), true);
    assert.equal(await shell.getAttribute(meter, 'aria-expanded'), 'false');

    // a press on a row with the pointer, then "Usage details and history": the Use screen
    await shell.click(meter);
    await shell.waitForSelector(panel);
    await shell.click(`${panel} .usage-row:has-text("Codex")`);
    assert.match((await shell.innerText(detail)).replace(/\s+/g, ' '), /^Codex Pro plan/);
    await shell.click(`${panel} button:has-text("Usage details and history")`);
    await shell.waitForSelector(panel, { state: 'detached' });
    await shell.waitForSelector('[role="dialog"][aria-label="Usage"]:has-text("How much your coding tools were used")');
    await shell.keyboard.press('Escape');
    await shell.waitForSelector('[role="dialog"][aria-label="Usage"]', { state: 'detached' });

    // the bar's own refresh, spoken and focusable
    const refresh = `${bar} [aria-label="Read the plan use again"]`;
    await shell.click(refresh);
    await shell.waitForSelector(`${refresh}:not([disabled])`);
    assert.match(await shell.innerText(meter), /31%\s*36%/);

    // a narrow window: the tool nearest its limit, and how many have a figure
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 640));
    await shell.waitForSelector(`${meter}:has-text("2 tools")`);
    assert.match((await shell.innerText(meter)).replace(/\s+/g, ' '), /^Used 36% 2 tools$/);
    await shot('u3-narrow');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1280, 800));
    await shell.waitForSelector(`${meter}:has-text("31%")`);

    assert.deepEqual(errors, []);
  } finally {
    await close(app);
    await standIn.close();
    await hostGone(userData);
  }
});
