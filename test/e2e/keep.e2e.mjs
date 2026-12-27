/**
 * keep.e2e.mjs — terminals that go on while the app is closed. A coding tool (a stand-in script named `claude`)
 * and a shell are started in a folder, the app is quit with "Keep running", the tool finishes its work with nobody
 * watching, and the app opened again shows both terminals with their screens, still answering, the tool's own
 * reports still arriving. Quitting with "Stop and quit" then ends everything.
 *
 *   node --test test/e2e/keep.e2e.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostPid, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

const FAKE_TOOL = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
if test -f /proc/$$/winpid; then cat /proc/$$/winpid > .tool.pid; else echo $$ > .tool.pid; fi
echo "STAND-IN TOOL started"
say() { printf '{"hook_event_name":"%s","session_id":"sess-77","tool_name":"%s"}' "$1" "$2" | sh "$ORKOSI_HOOK_SCRIPT"; }
say SessionStart
while read line; do
  case "$line" in
    later) sleep 4; echo "DONE WHILE AWAY" > away.txt; echo "DONE WHILE AWAY"; say Stop ;;
    ask) echo "MAY I?"; say PermissionRequest Bash ;;
    *) echo "GOT: $line" ;;
  esac
done
`;

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const screens = (shell) => shell.evaluate(() => window.orkosiScreens().join('\n----\n'));
const onScreen = (shell, words, timeout = 20000) =>
  shell.waitForFunction((w) => window.orkosiScreens().some((text) => text.includes(w)), words, { timeout });

test('terminals go on while the app is closed and are back when it opens', { timeout: 240000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), FAKE_TOOL, { mode: 0o755 });
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');

  const userData = path.join(dir, 'profile');
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const env = {
    ORKOSI_DESKTOP_ORIGIN: standIn.origin,
    ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
    ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
  };
  const errors = [];
  let toolPid;
  let host;
  let second = null;
  let ended;

  // ── the first run: start a tool and a shell, then quit and keep them ──────────────────────────────────────────
  const first = await launch({ userData, env: { ...env, ORKOSI_DESKTOP_QUIT: 'keep' } });
  try {
    first.shell.on('pageerror', (e) => errors.push(e.message));
    await first.app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    await first.shell.click('button[aria-label="Build"]');
    await first.shell.click('text=Open a folder without connecting');
    await first.shell.waitForSelector('.ws');

    await first.shell.click('button:has-text("Start Claude Code")');
    await onScreen(first.shell, 'STAND-IN TOOL started');
    toolPid = Number(fs.readFileSync(path.join(repo, '.tool.pid'), 'utf8'));
    assert.ok(alive(toolPid));

    await first.shell.click('.ws [aria-label="New terminal"]');
    await first.shell.waitForFunction(() => window.orkosiScreens().length === 2);
    await sleep(800); // the shell's own start-up
    await first.shell.click('.term-pane:not([hidden]) .term-host');
    await first.shell.keyboard.type(process.platform === 'win32' ? 'echo kept-^23\n' : 'echo kept-$((20+3))\n');
    await onScreen(first.shell, 'kept-23');

    host = hostPid(userData);
    assert.ok(host, 'the terminals live in their own process');

    // the tool is given work that ends after the app is gone
    await first.shell.click('.ws .tab:has-text("Claude Code")');
    await first.shell.click('.term-pane:not([hidden]) .term-host');
    await first.shell.keyboard.type('later\n');
    await onScreen(first.shell, 'later'); // the tool's terminal has it: the app may go now
    if (shots) await first.shell.screenshot({ path: path.join(shots, '30-before-quit.png') });
  } finally {
    await close(first.app);
  }

  try {
    assert.ok(alive(host), 'the terminals’ own process stays after the app quit');
    assert.ok(alive(toolPid), 'the coding tool is still running');
    for (let i = 0; i < 80 && !fs.existsSync(path.join(repo, 'away.txt')); i += 1) await sleep(100);
    assert.equal(fs.readFileSync(path.join(repo, 'away.txt'), 'utf8'), 'DONE WHILE AWAY\n', 'it finished its work with the app closed');

    // ── the second run: the same terminals, with their screens ────────────────────────────────────────────────────
    second = await launch({ userData, env });
    second.shell.on('pageerror', (e) => errors.push(e.message));
    assert.equal(hostPid(userData), host, 'the app found the same process, not a new one');
    await second.shell.click('button[aria-label="Build"]');
    await second.shell.click('.rail .ws-row:has-text("my-site")');
    await second.shell.waitForSelector('.ws .tab:has-text("Claude Code")');
    await second.shell.waitForSelector('.ws .tab:has-text("Terminal")');
    assert.equal(await second.shell.locator('.ws .tab').count(), 2, 'both terminals are listed again, once each');

    await second.shell.click('.ws .tab:has-text("Claude Code")');
    await onScreen(second.shell, 'DONE WHILE AWAY');
    assert.match(await screens(second.shell), /STAND-IN TOOL started/, 'what was on the screen before the quit is still there');
    await second.shell.click('.ws .tab:has-text("Terminal")');
    await onScreen(second.shell, 'kept-23');
    if (shots) {
      await sleep(600); // a frame or two: the picture shows what a person sees
      await second.shell.screenshot({ path: path.join(shots, '31-back.png') });
    }

    // they still answer, and nothing is written twice
    await second.shell.click('.term-pane:not([hidden]) .term-host');
    await second.shell.keyboard.type(process.platform === 'win32' ? 'echo again-^7\n' : 'echo again-$((3+4))\n');
    await onScreen(second.shell, 'again-7');
    const shellScreen = (await second.shell.evaluate(() => window.orkosiScreens())).find((text) => text.includes('again-7'));
    assert.equal(shellScreen.split('kept-23').length - 1, 1, 'the answer is on the screen once, not once more for the redraw');

    // the tool's own reports still reach the app: it was told where to send them before the app closed
    await second.shell.evaluate(() => {
      window.seenActivity = [];
      window.desktop.on('terminal:activity', (msg) => window.seenActivity.push(msg));
    });
    await second.shell.click('.ws .tab:has-text("Claude Code")');
    await second.shell.click('.term-pane:not([hidden]) .term-host');
    await second.shell.keyboard.type('ask\n');
    await onScreen(second.shell, 'MAY I?');
    await second.shell.waitForFunction(() => window.seenActivity.some((m) => m.activity === 'waiting' && m.why === 'asks'), null, {
      timeout: 8000,
    });
    await second.shell.keyboard.type('hello\n');
    await onScreen(second.shell, 'GOT: hello');
    assert.deepEqual(errors, []);
  } finally {
    // ── "Stop and quit" (what a test run answers): everything ends ──────────────────────────────────────────────
    if (second) await close(second.app);
    const byItself = await hostGone(userData);
    await standIn.close();
    if (toolPid && alive(toolPid)) {
      await sleep(500);
      if (alive(toolPid)) process.kill(toolPid); // this test's own stand-in, by its id
    }
    ended = byItself;
  }
  assert.ok(ended, 'the terminals’ own process ended with the app');
  assert.ok(!alive(toolPid), 'and so did the coding tool');
  fs.rmSync(dir, { recursive: true, force: true });
});
