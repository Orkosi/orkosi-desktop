/**
 * usage-meter.e2e.mjs — the plan meter of the status bar, in the real app: per coding tool its mark and the percent
 * of its plan used, as the tool reports it (Codex's own session record, Claude Code's word at the end of a turn),
 * the panel with one row per tool and the detail of one (its windows, their resets, the plan, the credits, the age
 * of the figure), the tools that report no limit said so in words, the two switches (Anthropic, Cursor) off and
 * explained, the Cursor switch turned on against a stand-in of Cursor's site with a stand-in sign-in file (the
 * keychain is never touched), the keyboard, the narrow bar, and the way to the Use screen. Stand-in tools:
 * nobody's subscription is spent.
 *
 *   node --test test/e2e/usage-meter.e2e.mjs      SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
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
if [ "$1" = "status" ] && [ -f "$(dirname "$0")/cursor-out" ]; then echo '{"isAuthenticated":false}'; exit 0; fi
if [ "$1" = "status" ]; then echo '{"status":"authenticated","isAuthenticated":true,"hasAccessToken":true,"userInfo":{"email":"private-cli-output"}}'; exit 0; fi
if [ "$1" = "login" ]; then touch "$(dirname "$0")/cursor-signed-in"; exit 0; fi
touch "$(dirname "$0")/cursor-started"
echo "STAND-IN CURSOR"
`;
const FAKE_GEMINI = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "0.9.9 (stand-in)"; exit 0; fi
echo "STAND-IN GEMINI"
`;

/** A token shaped like the one Cursor Agent keeps: only its claims are read (nobody checks a signature here). */
const CURSOR_SUBJECT = 'auth0|user_1';
const CURSOR_TOKEN = `eyJhbGciOiJSUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: CURSOR_SUBJECT, exp: Math.floor(Date.now() / 1000) + 86400 })).toString('base64url')}.sig`;

/**
 * A stand-in of Cursor's site: answers the usage summary (the plan 12% used over a cycle ending in 8 days) to the
 * cookie its real site reads, 401 to anything else, and remembers every request so the test can prove what was sent.
 */
async function startCursorSite() {
  const seen = [];
  const end = Date.now() + 8 * 86400000 + 3 * 3600000;
  const server = http.createServer((req, res) => {
    seen.push({ url: req.url, cookie: req.headers.cookie || '', authorization: req.headers.authorization || null });
    const want = `WorkosCursorSessionToken=${encodeURIComponent(CURSOR_SUBJECT)}%3A%3A${CURSOR_TOKEN}`;
    if (req.url !== '/api/usage-summary' || req.headers.cookie !== want) {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end('{"error":"Unauthorized"}');
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        billingCycleStart: new Date(end - 31 * 86400000).toISOString(),
        billingCycleEnd: new Date(end).toISOString(),
        membershipType: 'pro',
        isUnlimited: false,
        individualUsage: {
          plan: { enabled: true, used: 240, limit: 2000, totalPercentUsed: 12, autoPercentUsed: 9.5, apiPercentUsed: 31 },
          overall: null,
          onDemand: { enabled: false, used: 0, limit: 0, totalPercentUsed: 0 },
        },
      }),
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    seen,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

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
  writeDirectTool(bin, 'codex');
  fs.writeFileSync(path.join(bin, 'cursor-agent'), FAKE_CURSOR, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'gemini'), FAKE_GEMINI, { mode: 0o755 });
  const codexHome = path.join(dir, 'codex-home');
  writeCodexRecord(codexHome);
  // Cursor Agent's own folder with its sign-in file (older CLIs keep the token there; the keychain is never asked)
  const cursorHome = path.join(dir, 'cursor-home');
  fs.mkdirSync(cursorHome);
  fs.writeFileSync(path.join(cursorHome, 'auth.json'), JSON.stringify({ accessToken: CURSOR_TOKEN }));
  const cursorSite = await startCursorSite();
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
      ORKOSI_DESKTOP_CURSOR_HOME: cursorHome,
      ORKOSI_DESKTOP_CURSOR_ORIGIN: cursorSite.origin,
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

    await shell.click(meter);
    await shell.click('.usage-row:has-text("Claude Code")');
    // an API key is no subscription sign-in: no tier, no "Signed in"
    const claudeRow = async () => (await shell.innerText('.usage-row:has-text("Claude Code")')).replace(/\s+/g, ' ');
    // (the row follows the read that a check or a sign-out starts: it is waited for, then compared)
    const claudeRowIs = async (words) => {
      for (let i = 0; i < 50 && (await claudeRow()) !== words; i += 1) await shell.waitForTimeout(100);
      assert.equal(await claudeRow(), words);
    };
    await claudeRowIs('Claude Code not reported · Turn on');
    const planShot = async (name) => shots && shell.locator(panel).screenshot({ path: path.join(shots, name + '.png') });
    await shell.click('button:has-text("Check sign-in")');
    await shell.waitForSelector('.usage-detail :text("uses an API key")');
    assert.doesNotMatch(await shell.innerText(panel), /private-cli-output/);
    await planShot('claude-plan');
    const deny = path.join(dir, 'deny-login');
    fs.writeFileSync(deny, '');
    await shell.click('button:has-text("Sign in with Anthropic")');
    await shell.waitForSelector('.usage-detail :text("Sign-in did not finish")', { timeout: 8000 });
    assert.doesNotMatch(await shell.innerText(panel), /private-cli-output/);
    fs.unlinkSync(deny);
    await planShot('claude-retry');
    await shell.click('button:has-text("Sign in with Anthropic")');
    await shell.waitForSelector('.usage-detail :text("Sign-in finished")', { timeout: 8000 });
    assert.ok(fs.existsSync(path.join(dir, 'claude-login-ok')));
    assert.equal(settings().claudeUsageFromAnthropic, undefined);
    assert.equal(settings().claudePlanRequired, true);
    await planShot('claude-finished');
    await shell.click('.usage-row:has-text("Codex")');
    assert.doesNotMatch(await shell.innerText(panel), /Signed in with Claude/);
    await shell.click('button:has-text("Check sign-in")');
    await shell.waitForSelector('.usage-detail :text("You are signed out")');
    await planShot('codex-out');
    await shell.click('button:has-text("Sign in with ChatGPT")');
    await shell.waitForSelector('.usage-detail :text("Signed in with ChatGPT")');
    assert.ok(fs.existsSync(path.join(dir, 'codex-login-ok')));
    await planShot('codex-finished');
    await shell.click('.usage-row:has-text("Claude Code")');
    await shell.keyboard.press('Escape');

    // a turn of Claude Code: its word on its own windows reaches the bar a moment after the answer
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    const okFile = path.join(dir, 'claude-login-ok');
    fs.unlinkSync(okFile);
    await shell.click('button:has-text("Start Claude Code")');
    await shell.waitForSelector(':text("Claude subscription could not be verified")', { timeout: 8000 });
    assert.equal(fs.existsSync(path.join(dir, 'direct-starts.jsonl')), false);
    fs.writeFileSync(okFile, '');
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
    assert.match(rows[0].replace(/\s+/g, ' '), /^Claude Code · Max in 4h 0\dm 31%$/);
    assert.match(rows[1].replace(/\s+/g, ' '), /^Codex · Pro in 6d 16h 36%$/);
    assert.match(rows[2].replace(/\s+/g, ' '), /^Cursor Agent · Pro Signed in · Turn on$/);
    assert.match(rows[3].replace(/\s+/g, ' '), /^Gemini CLI not reported$/);
    assert.equal(await shell.evaluate(() => document.activeElement.matches('.usage-row.is-picked')), true);
    assert.equal(
      await shell.getAttribute(`${panel} .usage-row:has-text("Cursor Agent")`, 'aria-label'),
      'Cursor Agent, Pro: Signed in; a switch below turns it on',
    );
    const detail = `${panel} .usage-detail`;
    let words = (await shell.innerText(detail)).replace(/\s+/g, ' ');
    assert.match(words, /Claude Code Max plan Updated just now 5-hour · resets in 4h 0\dm OK 31%/);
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
      /^Codex Pro plan Updated just now Weekly · resets in 6d 16h OK 36% Resets \w{3} \d{1,2} \w{3}, \d{2}:\d{2} Credits 62,500 credits available From Codex’s own session record on this computer\. ChatGPT account .*Check sign-in Sign in with ChatGPT$/,
    );
    assert.equal(await shell.locator(`${detail} input[role="switch"]`).count(), 0);
    await shot('u2-panel');
    await shell.keyboard.press('ArrowDown');
    words = (await shell.innerText(detail)).replace(/\s+/g, ' ');
    assert.match(
      words,
      /^Cursor Agent Pro plan Signed in with Cursor\. Cursor Agent names its plan but does not report how much of it is used\. Cursor account .*Ask Cursor for your plan use with the sign-in Cursor Agent keeps on this computer/,
    );
    assert.match(words, /sent to cursor\.com and nowhere else/);
    assert.equal(await shell.isChecked(`${detail} input[role="switch"]`), false);
    assert.equal(settings().cursorUsageFromCursor, undefined);
    assert.equal(cursorSite.seen.length, 0, 'nothing asked while the switch is off');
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

    // "Turn on" in the Cursor row lands on its switch; on, Cursor's site is asked once with the sign-in as its cookie
    await shell.click(`${panel} .usage-row:has-text("Cursor Agent") .usage-turn-on`);
    assert.equal(await shell.evaluate(() => document.activeElement.getAttribute('role')), 'switch');
    await shell.keyboard.press('Space');
    await shell.waitForSelector(`${panel} .usage-row:has-text("Cursor Agent"):has-text("12%")`);
    assert.equal(settings().cursorUsageFromCursor, true);
    assert.match(
      (await shell.innerText(`${panel} .usage-row:has-text("Cursor Agent")`)).replace(/\s+/g, ' '),
      /^Cursor Agent · Pro in 8d 2h 12%$/,
    );
    words = (await shell.innerText(detail)).replace(/\s+/g, ' ');
    assert.match(
      words,
      /^Cursor Agent Pro plan Updated just now Monthly · resets in 8d 2h OK 12% Resets \w{3} \d{1,2} \w{3}, \d{2}:\d{2} /,
    );
    assert.match(
      words,
      /Resets .*? From Cursor, asked with the sign-in Cursor Agent keeps on this computer\. Cursor account .*Ask Cursor for your plan use/,
    );
    assert.equal(await shell.locator(`${detail} progress`).count(), 1);
    assert.equal(await shell.isChecked(`${detail} input[role="switch"]`), true);
    assert.equal(cursorSite.seen.length, 1);
    assert.deepEqual(cursorSite.seen[0], {
      url: '/api/usage-summary',
      cookie: `WorkosCursorSessionToken=${encodeURIComponent(CURSOR_SUBJECT)}%3A%3A${CURSOR_TOKEN}`,
      authorization: null,
    });
    assert.ok(!fs.readFileSync(path.join(userData, 'settings.json'), 'utf8').includes(CURSOR_TOKEN), 'the token is in no setting');
    await shell.waitForSelector(`${meter}:has-text("12%")`);
    assert.match(await shell.innerText(meter), /^Used\s*31%\s*36%\s*12%$/);
    assert.equal(await shell.locator(`${meter} .tool-icon`).count(), 3);
    await shot('u4-cursor');
    // a press on refresh within the minute asks nothing more: the pace holds
    await shell.click(`${panel} [aria-label="Read again"]`);
    await shell.waitForSelector(`${panel} [aria-label="Read again"]:not([disabled])`);
    assert.equal(cursorSite.seen.length, 1);
    // off again: the figure goes, the row says how to get it back, the site hears nothing
    await shell.click(`${detail} input[role="switch"]`);
    await shell.waitForSelector(`${panel} .usage-row:has-text("Cursor Agent"):has-text("Turn on")`);
    assert.equal(settings().cursorUsageFromCursor, false);
    await shell.waitForSelector(`${meter}:not(:has-text("12%"))`);
    assert.equal(cursorSite.seen.length, 1);
    await shell.keyboard.press('Escape');
    await shell.waitForSelector(panel, { state: 'detached' });
    await shell.keyboard.press('Enter');
    await shell.waitForSelector(panel);
    assert.match(await shell.evaluate(() => document.activeElement.textContent), /Cursor Agent/);
    await shell.click(`${panel} .usage-row:has-text("Claude Code")`);
    assert.match((await shell.innerText(detail)).replace(/\s+/g, ' '), /^Claude Code/);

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

    await shell.click(meter);
    await shell.click('.usage-row:has-text("Cursor Agent")');
    await shell.click('button:has-text("Check sign-in")');
    await shell.waitForSelector('.usage-detail :text("Signed in with Cursor")', { timeout: 8000 });
    await shell.click('button:has-text("Sign in with Cursor")');
    await shell.waitForSelector('.usage-detail :text("Sign-in finished")', { timeout: 8000 });
    assert.ok(fs.existsSync(path.join(bin, 'cursor-signed-in')));
    assert.equal(settings().cursorPlanRequired, true);
    assert.doesNotMatch(await shell.innerText(panel), /private-cli-output/);
    await planShot('cursor-finished');
    await shell.keyboard.press('Escape');
    const startCursor = () =>
      shell.evaluate(async () => {
        const workspaceId = (await window.desktop.invoke('ws:list')).value[0].id;
        return window.desktop.invoke('term:start', { workspaceId, kind: 'agent', agent: 'cursor', first: false });
      });
    const out = path.join(bin, 'cursor-out');
    fs.writeFileSync(out, '');
    assert.match((await startCursor()).error.message, /Cursor subscription could not be verified/);
    assert.equal(fs.existsSync(path.join(bin, 'cursor-started')), false);
    fs.unlinkSync(out);
    assert.equal((await startCursor()).ok, true);
    // An account switch hides the previous share immediately, even while the original chat remains open.
    const add = await shell.evaluate(() => window.desktop.invoke('accounts:add', { tool: 'claude', name: 'Other' }));
    assert.equal(add.ok, true);
    await shell.waitForSelector(`${meter}:has-text("36%"):not(:has-text("31%"))`, { timeout: 5000 });
    const restore = await shell.evaluate(() => window.desktop.invoke('accounts:choose', { tool: 'claude', id: null }));
    assert.equal(restore.ok, true);
    await shell.waitForSelector(`${meter}:has-text("31%")`, { timeout: 5000 });
    await shell.click(meter);
    await shell.click('.usage-row:has-text("Claude Code")');
    const picker = shell.getByLabel('Claude account for new chats');
    await shell.getByRole('button', { name: 'Add Claude account' }).click();
    await shell.getByLabel('Claude account name').fill('Studio');
    await planShot('managed-add');
    await shell.click('button:has-text("Sign in with Anthropic")');
    await shell.waitForFunction(
      () => document.querySelector('[aria-label="Claude account for new chats"]')?.value === 'claude-studio',
      null,
      { timeout: 8000 },
    );
    await shell.click('button:has-text("Check sign-in")');
    await shell.waitForSelector('.usage-detail :text("Signed in with Claude")', { timeout: 8000 });
    // the tier the tool itself named for this profile, before any usage was heard
    await claudeRowIs('Claude Code · Max Signed in');
    assert.match((await shell.innerText('.usage-detail')).replace(/\s+/g, ' '), /^Claude Code Max plan Signed in with Claude\. /);
    await planShot('managed-active');
    const launchProfile = () =>
      shell.evaluate(async () => {
        const workspaceId = (await window.desktop.invoke('ws:list')).value[0].id;
        return window.desktop.invoke('chat:start', { workspaceId, agent: 'claude', message: 'hello' });
      });
    const run = await launchProfile();
    assert.equal(run.ok, true, JSON.stringify(run.error));
    assert.equal(run.value.account, 'claude-studio');
    const folder = path.join(userData, 'accounts', 'claude-studio');
    const started = () =>
      fs
        .readFileSync(path.join(dir, 'direct-starts.jsonl'), 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
    for (let i = 0; i < 80 && !started().some((row) => row.profile === folder); i++) await shell.waitForTimeout(100);
    assert.ok(started().some((row) => row.profile === folder && row.own.length === 0));
    const terminalProfile = () =>
      shell.evaluate(async () => {
        const workspaceId = (await window.desktop.invoke('ws:list')).value[0].id;
        return window.desktop.invoke('term:start', { workspaceId, kind: 'agent', agent: 'claude', first: false });
      });
    const beforeTerminal = started().filter((row) => row.profile === folder).length;
    const term = await terminalProfile();
    assert.equal(term.ok, true, JSON.stringify(term.error));
    assert.equal(term.value.account, 'claude-studio');
    for (let i = 0; i < 80 && started().filter((row) => row.profile === folder).length === beforeTerminal; i++)
      await shell.waitForTimeout(100);
    assert.ok(started().filter((row) => row.profile === folder).length > beforeTerminal);
    await picker.selectOption('claude-other');
    await shell.waitForFunction(() => document.querySelector('[aria-label="Claude account for new chats"]')?.value === 'claude-other');
    assert.match((await launchProfile()).error.message, /Claude subscription/);
    await shell.click('button:has-text("Sign in with Anthropic")');
    await shell.waitForSelector('.usage-detail :text("Sign-in finished")', { timeout: 8000 });
    await shell.getByRole('button', { name: 'Sign out', exact: true }).click();
    await shell.getByRole('button', { name: 'Confirm sign out' }).click();
    await shell.waitForSelector('.usage-detail :text("You are signed out")', { timeout: 8000 });
    await claudeRowIs('Claude Code not reported'); // signed out: the tier goes with the sign-in
    assert.ok(fs.existsSync(okFile) && fs.existsSync(path.join(folder, 'claude-login-ok')));
    assert.match((await launchProfile()).error.message, /Claude subscription/);
    await planShot('managed-out');
    assert.match((await terminalProfile()).error.message, /Claude subscription/);
    const stale = await shell.evaluate(() => window.desktop.invoke('limits:claude-logout', { expected: 'claude-studio' }));
    assert.match(stale.error.message, /account changed/);
    assert.ok(fs.existsSync(path.join(folder, 'claude-login-ok')));
    assert.deepEqual(errors, []);
  } finally {
    await close(app);
    await standIn.close();
    await cursorSite.close();
    await hostGone(userData);
  }
});
