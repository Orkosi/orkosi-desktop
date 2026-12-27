/**
 * chat-every-tool.e2e.mjs — the conversation of every coding tool whose own files can be read, as a chat in the
 * real app: Gemini CLI (its session file), Cursor Agent (its store) and opencode (its database) open as a chat
 * like Claude Code and Codex, with the tool's work in the same plain words; a tool whose conversation cannot be
 * read keeps its terminal and the Chat choice says so in one line; on another computer, through ssh, Gemini CLI's
 * file there is read into the chat here and Cursor Agent's (a database there) is said to stay there.
 * Every tool is a stand-in that writes the files the real one writes, so the run spends nobody's subscription.
 *
 *   node --test test/e2e/chat-every-tool.e2e.mjs     SHOTS=<dir> keeps a screenshot of every step; SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { launch, close, removeFixture, hostGone, root } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { remotePath } from '../fixtures/posix-host.cjs';
import { remoteEnvironment } from './remote-fixture.mjs';
import { lowContrast, said as unreadable } from './contrast.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const chat = '.chat:not([hidden])';
const STORES = path.join(root, 'test', 'transcripts', 'make-stores.js');

/** A folder with a git repository and a contact page. */
function makeRepo(dir, name) {
  const repo = path.join(dir, name);
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  fs.writeFileSync(path.join(repo, 'contact.html'), '<h1>Contact</h1>\n<p>Hours</p>\n');
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');
  return repo;
}

/**
 * A stand-in Gemini CLI: it writes its session where Gemini CLI does (`<home>/tmp/<hash of the folder>/chats`), a
 * record a line, the answer's calls first and their results in a patch, as the real one does. `home`: its home.
 */
const fakeGemini = (home, hash) => `#!/bin/sh
if [ "$1" = "--version" ]; then echo "gemini 9.9.9 (stand-in)"; exit 0; fi
D="${home}/tmp/${hash}/chats"; mkdir -p "$D"
T="$D/session-$(date -u +%Y-%m-%dT%H-%M)-7c1d2e3f.jsonl"
now() { date -u +%Y-%m-%dT%H:%M:%S.000Z; }
printf '{"sessionId":"7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f","projectHash":"${hash}","startTime":"%s","lastUpdated":"%s","kind":"main"}\\n' "$(now)" "$(now)" > "$T"
echo "STAND-IN GEMINI ready in $(pwd)"
N=0
while IFS= read -r line; do
  N=$((N+1))
  printf '{"id":"u-%s","timestamp":"%s","type":"user","content":[{"text":"%s"}]}\\n' "$N" "$(now)" "$line" >> "$T"
  sleep 1
  printf '{"id":"g-%s","timestamp":"%s","type":"gemini","content":"I will read the contact page first.","thoughts":[{"subject":"Finding the page","description":"The hours belong on the contact page.","timestamp":"%s"}],"model":"gemini-2.5-pro","tokens":{"input":1800,"output":120,"cached":0,"total":1960},"toolCalls":[{"id":"c-%s-1","name":"read_file","args":{"absolute_path":"%s/contact.html"},"status":"executing","timestamp":"%s"},{"id":"c-%s-2","name":"run_shell_command","args":{"command":"npm test","description":"Run the tests"},"status":"scheduled","timestamp":"%s"}]}\\n' "$N" "$(now)" "$(now)" "$N" "$(pwd)" "$(now)" "$N" "$(now)" >> "$T"
  sleep 2
  printf '{"$patch":{"id":"g-%s","toolCalls":[{"id":"c-%s-1","name":"read_file","args":{"absolute_path":"%s/contact.html"},"status":"success","timestamp":"%s","result":[{"functionResponse":{"id":"c-%s-1","name":"read_file","response":{"output":"<h1>Contact</h1>"}}}]},{"id":"c-%s-2","name":"run_shell_command","args":{"command":"npm test","description":"Run the tests"},"status":"error","timestamp":"%s","result":[{"functionResponse":{"id":"c-%s-2","name":"run_shell_command","response":{"error":"1 test failed"}}}]}]}}\\n' "$N" "$N" "$(pwd)" "$(now)" "$N" "$N" "$(now)" "$N" >> "$T"
  printf '{"id":"g-%s-end","timestamp":"%s","type":"gemini","content":[{"text":"Gemini heard: %s"}],"model":"gemini-2.5-pro","tokens":{"input":2400,"output":60,"cached":1800,"total":2460}}\\n' "$N" "$(now)" "$line" >> "$T"
done
`;

/** A tool this app knows but whose conversation it cannot read (Aider): a terminal program and nothing else. */
const FAKE_PLAIN = `#!/bin/sh
echo "STAND-IN PLAIN TOOL ready"
while IFS= read -r line; do echo "PLAIN GOT: $line"; done
`;

/**
 * A stand-in Cursor Agent: a shell script that starts Node on a program which writes the chat's store the way
 * Cursor Agent does (make-stores.js), message by message, as lines come in.
 */
const fakeCursor = (home, program) => `#!/bin/sh
if [ "$1" = "--version" ]; then echo "cursor-agent 2026.12.23 (stand-in)"; exit 0; fi
exec ${JSON.stringify(remotePath(process.execPath))} ${JSON.stringify(remotePath(program))} ${JSON.stringify(remotePath(home))}
`;
const CURSOR_PROGRAM = `
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline');
const { writeCursorStore } = require(${JSON.stringify(STORES)});
const home = process.argv[2];
const cwd = process.cwd();
const id = 'd4158f57-150a-41c5-b4db-fd86e7654678';
const dir = path.join(home, 'chats', crypto.createHash('md5').update(cwd).digest('hex'), id);
const createdAtMs = Date.now();
const messages = [
  { role: 'system', content: 'You are an AI coding assistant, powered by Composer.' },
  { role: 'user', content: '<user_info>\\nOS Version: darwin\\nWorkspace Path: ' + cwd + '\\n</user_info>' },
];
let name = 'New Agent';
const write = () => writeCursorStore(dir, { cwd, name, messages, createdAtMs, updatedAtMs: Date.now() });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
write();
console.log('STAND-IN CURSOR ready in ' + cwd);
let n = 0;
const rl = readline.createInterface({ input: process.stdin });
let chain = Promise.resolve();
rl.on('line', (line) => {
  chain = chain.then(async () => {
    n += 1;
    messages.push({ role: 'user', content: [{ type: 'text', text: '<timestamp>now</timestamp>\\n<user_query>\\n' + line + '\\n</user_query>' }] });
    write();
    await sleep(800);
    messages.push({ role: 'assistant', id: 'msg_' + n, content: [
      { type: 'reasoning', text: 'The hours belong on the contact page.' },
      { type: 'text', text: 'I will read the contact page first.' },
      { type: 'tool-call', toolCallId: 'call-' + n + '-1', toolName: 'Read', args: { path: cwd + '/contact.html' } },
      { type: 'tool-call', toolCallId: 'call-' + n + '-2', toolName: 'Shell', args: { command: 'npm test', description: 'Run the tests' } },
    ] });
    write();
    await sleep(2000);
    messages.push({ role: 'tool', id: 'call-' + n + '-1', content: [{ type: 'tool-result', toolCallId: 'call-' + n + '-1', toolName: 'Read', result: '<h1>Contact</h1>' }] });
    messages.push({ role: 'tool', id: 'call-' + n + '-2', content: [{ type: 'tool-result', toolCallId: 'call-' + n + '-2', toolName: 'Shell', result: 'Exit code: 1\\n1 test failed' }],
      providerOptions: { cursor: { highLevelToolCallResult: { isError: true } } } });
    messages.push({ role: 'user', content: '<timestamp>now</timestamp>\\n<system_notification>\\nThe following task has finished.\\n</system_notification>\\n<user_query>Briefly inform the user about the task result.</user_query>' });
    messages.push({ role: 'assistant', id: 'msg_' + n + 'b', content: [{ type: 'text', text: 'Cursor heard: ' + line }] });
    name = 'Opening hours';
    write();
  });
});
`;

/** A stand-in opencode: a shell script that starts Node on a program which writes its database the way opencode does. */
const fakeOpencode = (home, program) => `#!/bin/sh
if [ "$1" = "--version" ]; then echo "opencode 1.2.3 (stand-in)"; exit 0; fi
exec ${JSON.stringify(remotePath(process.execPath))} ${JSON.stringify(remotePath(program))} ${JSON.stringify(remotePath(home))}
`;
const OPENCODE_PROGRAM = `
const path = require('node:path');
const readline = require('node:readline');
const { writeOpencodeDb } = require(${JSON.stringify(STORES)});
const home = process.argv[2];
const cwd = process.cwd();
const file = path.join(home, 'opencode.db');
const now = Date.now();
const session = { id: 'ses_7f3a9b2c1d0e4f5a6b7c8d9e0f1a2b3c', project_id: 'prj_1', slug: 'opening-hours', directory: cwd, title: null, version: '1.2.3', time_created: now, time_updated: now };
const messages = [];
const write = () => { session.time_updated = Date.now(); writeOpencodeDb(file, { session, messages }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
write();
console.log('STAND-IN OPENCODE ready in ' + cwd);
let n = 0;
const rl = readline.createInterface({ input: process.stdin });
let chain = Promise.resolve();
rl.on('line', (line) => {
  chain = chain.then(async () => {
    n += 1;
    const t = Date.now();
    messages.push({ id: 'msg_u' + n, type: 'user', seq: messages.length + 1, time_created: t, data: { text: line, files: [], agents: [], skills: [], time: { created: t } } });
    write();
    await sleep(800);
    const tool = (ordinal, callId, name, input, state) => ({ ordinal, type: 'tool', call_id: callId, data: { type: 'tool', id: callId, name, state: { input, ...state }, time: { created: t + ordinal } } });
    const reply = { id: 'msg_a' + n, type: 'assistant', seq: messages.length + 1, time_created: t + 500,
      data: { agent: 'build', model: { providerID: 'anthropic', modelID: 'claude-sonnet-4-5' }, tokens: { input: 1800, output: 150, reasoning: 20, cache: { read: 600, write: 0 } }, time: { created: t + 500 } },
      parts: [
        { ordinal: 0, type: 'reasoning', data: { type: 'reasoning', text: 'The hours belong on the contact page.' } },
        { ordinal: 1, type: 'text', data: { type: 'text', text: 'I will read the contact page first.' } },
        tool(2, 'call_r' + n, 'read', { filePath: cwd + '/contact.html' }, { status: 'completed', content: [{ type: 'text', text: '<h1>Contact</h1>' }] }),
        tool(3, 'call_e' + n, 'edit', { filePath: cwd + '/contact.html', oldString: '<p>Hours</p>', newString: '<p>8 to 18</p>\\n<p>Saturday 9 to 13</p>' }, { status: 'completed', content: [{ type: 'text', text: 'Edited' }] }),
        tool(4, 'call_b' + n, 'bash', { command: 'npm test', description: 'Run the tests' }, { status: 'running' }),
      ] };
    messages.push(reply);
    write();
    await sleep(2000);
    reply.parts[4] = tool(4, 'call_b' + n, 'bash', { command: 'npm test', description: 'Run the tests' }, { status: 'error', error: { name: 'ToolError', message: '1 test failed' } });
    reply.parts.push({ ordinal: 5, type: 'text', data: { type: 'text', text: 'opencode heard: ' + line } });
    session.title = 'Opening hours';
    write();
  });
});
`;

/** Starts the app on a folder with the stand-in tools of `bin` on its path. */
async function open({ dir, bin, repo, env = {} }) {
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
      ...env,
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  const readable = async (what) => assert.equal(unreadable(await lowContrast(shell)), '', `${what}: every word and icon can be read`);
  if (repo) {
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
  }
  const said = (kind) => shell.$$eval(`${chat} .chat-msg.is-${kind}`, (els) => els.map((el) => el.textContent.trim()));
  const write = async (text) => {
    await shell.fill(`${chat} .chat-input`, text);
    await shell.press(`${chat} .chat-input`, 'Enter');
  };
  const failed = async (name) => {
    const seen = await shell
      .evaluate(() => `${document.querySelector('.ws')?.innerText}\n----\n${window.orkosiScreens().join('\n')}`)
      .catch(() => 'no page');
    // The scripts and workspace contain only fixture data. Show the terminal's own diagnostics
    // in the CI log even when screenshots are disabled.
    console.error(`${name}: ${seen.slice(-2400)}`);
    if (!shots) return;
    await shot(`${name}-failed`).catch(() => {});
    fs.writeFileSync(path.join(shots, `${name}-failed.txt`), seen);
  };
  const done = async () => {
    await close(app);
    await standIn.close();
    await hostGone(userData);
    removeFixture(dir);
  };
  return { app, shell, errors, shot, readable, said, write, failed, done, userData };
}

const row = (name) => `.rail .chat-row:has(.task-title:text-is("${name}"))`;
// (a terminal wraps a long line: the words are compared without their spaces)
const onScreen = (shell, words, timeout = 30000) =>
  shell.waitForFunction((w) => window.orkosiScreens().some((text) => text.replace(/\s+/g, '').includes(w)), words.replace(/\s+/g, ''), {
    timeout,
  });

test(
  'Gemini CLI: its session file is found and read as a chat; a tool that cannot be read keeps its terminal and says so',
  { timeout: 180000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    const repo = makeRepo(dir, 'my-site');
    const home = path.join(dir, 'gemini-home');
    fs.writeFileSync(path.join(bin, 'gemini'), fakeGemini(remotePath(home), sha256(repo)), { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'aider'), FAKE_PLAIN, { mode: 0o755 });
    const t = await open({ dir, bin, repo, env: { ORKOSI_DESKTOP_GEMINI_HOME: home } });
    const { shell } = t;
    try {
      await shell.click('button[aria-label="Build"]');
      await shell.click('text=Open a folder without connecting');
      await shell.waitForSelector('.ws');
      await shell.click('button:has-text("Start Gemini CLI")');
      await onScreen(shell, 'STAND-IN GEMINI ready', 20000);
      // Gemini CLI opens as a chat, like Claude Code and Codex: the switch has two choices, Chat pressed
      await shell.waitForSelector(`${chat} .chat-hello:has-text("What should Gemini CLI do here?")`, { timeout: 15000 });
      assert.equal(await shell.getAttribute('.seg button:has-text("Chat")', 'aria-pressed'), 'true');
      await t.shot('et1-gemini-empty');

      await t.write('Add the opening hours');
      // while the calls wait for their answers the run of steps shows it is still going
      await shell.waitForSelector(`${chat} .chat-steps.is-running .pulse`, { timeout: 20000 });
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("Gemini heard: Add the opening hours")`, { timeout: 30000 });
      assert.deepEqual(await t.said('user'), ['Add the opening hours'], 'the message shown once');
      assert.match(await shell.textContent(`${chat} .chat-thought .chat-steps-words`), /^Thought (for \d+s|briefly)$/);
      // its calls under the window's words, never its own names
      assert.equal(await shell.textContent(`${chat} .chat-steps .chat-steps-words`), 'Read contact.html and ran 1 command');
      const words = await shell.innerText(`${chat} .chat-list`);
      assert.doesNotMatch(words, /read_file|run_shell_command|absolute_path|functionResponse/, 'nothing of Gemini’s own names is printed');
      await shell.click(`${chat} .chat-steps .chat-steps-line`);
      assert.equal(await shell.locator(`${chat} .chat-tool .chat-tool-failed`).count(), 1, 'the command that failed is marked');
      await shell.click(`${chat} .chat-tool.is-read .chat-tool-line`);
      assert.equal(await shell.textContent(`${chat} .chat-tool.is-read .chat-result`), '<h1>Contact</h1>');
      await shell.waitForSelector(row('Add the opening hours'), { timeout: 15000 });
      // the model is the message box's button now (the picker), the count stays in the meta line
      assert.equal((await shell.textContent(`${chat} .chat-meta`)).trim(), '2k tokens in the conversation');
      assert.equal(await shell.getAttribute(`${chat} button.chat-model`, 'data-model'), 'gemini-2.5-pro');
      await t.readable('Gemini CLI as a chat');
      await t.shot('et1-gemini-chat');

      // a tool whose conversation this app cannot read: its terminal, and the choice says why in one line
      await shell.selectOption('select[aria-label="Coding tool"]', 'aider');
      await shell.click('button:has(.tool-which:has-text("Aider"))');
      await shell.click('.tab .tab-words:has-text("Aider")');
      await onScreen(shell, 'STAND-IN PLAIN TOOL ready', 20000);
      await shell.waitForSelector('.chat-why:has-text("Aider keeps no conversation this app can read.")');
      assert.equal(await shell.isDisabled('.seg button:has-text("Chat")'), true, 'Chat cannot be pressed');
      assert.equal(await shell.getAttribute('.seg button:has-text("Terminal")', 'aria-pressed'), 'true');
      assert.equal(await shell.locator('.chat:not([hidden])').count(), 0, 'the terminal is what is shown');
      await t.readable('a tool that cannot be read');
      await t.shot('et1-aider-terminal');
      assert.deepEqual(t.errors, []);
    } catch (err) {
      await t.failed('et1');
      throw err;
    } finally {
      await t.done();
    }
  },
);

test(
  'Cursor Agent: its store is found and read as a chat, in the order of its root, named as Cursor names it',
  { timeout: 180000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    const repo = makeRepo(dir, 'my-site');
    const home = path.join(dir, 'cursor-home');
    const program = path.join(dir, 'stand-in-cursor.js');
    fs.writeFileSync(program, CURSOR_PROGRAM);
    fs.writeFileSync(path.join(bin, 'cursor-agent'), fakeCursor(home, program), { mode: 0o755 });
    const t = await open({ dir, bin, repo, env: { ORKOSI_DESKTOP_CURSOR_HOME: home } });
    const { shell } = t;
    try {
      await shell.click('button[aria-label="Build"]');
      await shell.click('text=Open a folder without connecting');
      await shell.waitForSelector('.ws');
      await shell.click('button:has-text("Start Cursor Agent")');
      await onScreen(shell, 'STAND-IN CURSOR ready', 20000);
      await shell.waitForSelector(`${chat} .chat-hello:has-text("What should Cursor Agent do here?")`, { timeout: 15000 });
      await t.write('Add the opening hours');
      await shell.waitForSelector(`${chat} .chat-steps.is-running .pulse`, { timeout: 20000 });
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("Cursor heard: Add the opening hours")`, { timeout: 30000 });
      // the person's words once; Cursor's own notes (its system message, the folder, its notification) not at all
      assert.deepEqual(await t.said('user'), ['Add the opening hours']);
      assert.equal(await shell.textContent(`${chat} .chat-steps .chat-steps-words`), 'Read contact.html and ran 1 command');
      const words = await shell.innerText(`${chat} .chat-list`);
      assert.doesNotMatch(words, /user_query|system_notification|StrReplace|toolCallId|Composer/, 'nothing of Cursor’s own is printed');
      await shell.click(`${chat} .chat-steps .chat-steps-line`);
      assert.equal(await shell.locator(`${chat} .chat-tool .chat-tool-failed`).count(), 1, 'the command that failed is marked');
      // the tab and the row take the name Cursor gave the chat
      await shell.waitForSelector('.tab .tab-words:has-text("Opening hours")', { timeout: 15000 });
      await shell.waitForSelector(row('Opening hours'), { timeout: 15000 });
      // the earlier conversations of the folder list it, read from the same store
      await shell.click('[aria-label="Earlier conversations"]');
      await shell.waitForSelector('.dialog:has-text("Cursor Agent ·")', { timeout: 15000 });
      await t.shot('et2-cursor-earlier');
      await shell.keyboard.press('Escape');
      await shell.waitForSelector('.dialog', { state: 'detached' });
      await t.readable('Cursor Agent as a chat');
      await t.shot('et2-cursor-chat');
      assert.deepEqual(t.errors, []);
    } catch (err) {
      await t.failed('et2');
      throw err;
    } finally {
      await t.done();
    }
  },
);

test(
  'opencode: its session is found in its database and read as a chat; a call still running has no answer yet',
  { timeout: 180000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    const repo = makeRepo(dir, 'my-site');
    const home = path.join(dir, 'opencode-home');
    const program = path.join(dir, 'stand-in-opencode.js');
    fs.writeFileSync(program, OPENCODE_PROGRAM);
    fs.writeFileSync(path.join(bin, 'opencode'), fakeOpencode(home, program), { mode: 0o755 });
    const t = await open({ dir, bin, repo, env: { ORKOSI_DESKTOP_OPENCODE_HOME: home } });
    const { shell } = t;
    try {
      await shell.click('button[aria-label="Build"]');
      await shell.click('text=Open a folder without connecting');
      await shell.waitForSelector('.ws');
      await shell.click('button:has-text("Start opencode")');
      await onScreen(shell, 'STAND-IN OPENCODE ready', 20000);
      await shell.waitForSelector(`${chat} .chat-hello:has-text("What should opencode do here?")`, { timeout: 15000 });
      await t.write('Add the opening hours');
      // the command still running: the run of steps shows it is still going, with no answer yet
      await shell.waitForSelector(`${chat} .chat-steps.is-running .pulse`, { timeout: 20000 });
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("opencode heard: Add the opening hours")`, { timeout: 30000 });
      assert.deepEqual(await t.said('user'), ['Add the opening hours']);
      assert.equal(
        await shell.textContent(`${chat} .chat-steps .chat-steps-words`),
        'Read contact.html, edited contact.html and ran 1 command',
      );
      // the file it changed: a card with its lines
      assert.equal(await shell.textContent(`${chat} .chat-file .chat-file-name`), 'contact.html');
      assert.equal(await shell.textContent(`${chat} .chat-file .chat-file-lines`), '+2−1');
      const words = await shell.innerText(`${chat} .chat-list`);
      assert.doesNotMatch(words, /filePath|oldString|todowrite|session_part/, 'nothing of opencode’s own names is printed');
      await shell.click(`${chat} .chat-steps .chat-steps-line`);
      assert.equal(await shell.locator(`${chat} .chat-tool .chat-tool-failed`).count(), 1, 'the command that failed is marked');
      assert.equal((await shell.textContent(`${chat} .chat-meta`)).trim(), '3k tokens in the conversation');
      assert.equal(await shell.getAttribute(`${chat} button.chat-model`, 'data-model'), 'claude-sonnet-4-5');
      await shell.waitForSelector('.tab .tab-words:has-text("Opening hours")', { timeout: 15000 });
      await t.readable('opencode as a chat');
      await t.shot('et3-opencode-chat');
      assert.deepEqual(t.errors, []);
    } catch (err) {
      await t.failed('et3');
      throw err;
    } finally {
      await t.done();
    }
  },
);

// the other computer: this one with its home moved (a stand-in ssh that drops its options and runs the rest with sh)
const fakeSsh = (home) => `#!/bin/sh
while [ $# -gt 0 ]; do case "$1" in -o) shift 2;; -t|-N) shift;; *) break;; esac; done
host="$1"; shift
${remoteEnvironment(home)}
unset CLAUDE_CONFIG_DIR CODEX_HOME
exec /bin/sh -c "$*"
`;

test(
  'on another computer: Gemini CLI’s file there is read into the chat here through ssh; Cursor Agent’s database stays there',
  { timeout: 180000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
    const home = path.join(dir, 'their-home');
    const site = path.join(home, 'code', 'site');
    fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
    fs.mkdirSync(site, { recursive: true });
    git(site, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(site, 'contact.html'), '<h1>Contact</h1>\n');
    git(site, 'add', '-A');
    git(site, '-c', 'user.name=Ana', '-c', 'user.email=ana@example.test', 'commit', '-q', '-m', 'the site');
    // the tools there: Gemini CLI writes its file in the home there; Cursor Agent is a terminal program here
    fs.writeFileSync(path.join(home, 'bin', 'gemini'), fakeGemini(remotePath(path.join(home, '.gemini')), sha256(remotePath(site))), {
      mode: 0o755,
    });
    fs.writeFileSync(path.join(home, 'bin', 'cursor-agent'), FAKE_PLAIN.replace('PLAIN TOOL', 'REMOTE CURSOR'), { mode: 0o755 });
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'ssh'), fakeSsh(home), { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'ssh-config'), 'Host dev\n  HostName 10.0.0.4\n');
    const t = await open({ dir, bin, repo: null, env: { ORKOSI_DESKTOP_SSH_CONFIG: path.join(dir, 'ssh-config') } });
    const { shell } = t;
    try {
      await shell.click('button[aria-label="Build"]');
      await shell.click('.rail [aria-label="A folder on another computer"]');
      await shell.fill('[aria-label="The other computer"]', 'dev');
      await shell.fill('[aria-label="The folder there"]', '~/code/site');
      await shell.click('.dialog button[type=submit]');
      await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'site on dev', null, { timeout: 30000 });
      await shell.waitForSelector('[aria-label="On another computer"]:has-text("Coding tools found there: Gemini CLI, Cursor Agent.")', {
        timeout: 30000,
      });

      // Gemini CLI there: its file there is read into the chat here, piece by piece, through the same ssh
      await shell.selectOption('select[aria-label="Coding tool"]', 'gemini');
      await shell.click('.ws button:has-text("Start Gemini CLI")');
      await onScreen(shell, `STAND-IN GEMINI ready in ${remotePath(site)}`);
      await shell.waitForSelector(`${chat} .chat-hello:has-text("What should Gemini CLI do here?")`, { timeout: 15000 });
      assert.equal(await shell.getAttribute('.seg button:has-text("Chat")', 'aria-pressed'), 'true');
      await t.write('Add the opening hours');
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("Gemini heard: Add the opening hours")`, { timeout: 60000 });
      assert.deepEqual(await t.said('user'), ['Add the opening hours']);
      assert.equal(await shell.textContent(`${chat} .chat-steps .chat-steps-words`), 'Read contact.html and ran 1 command');
      // the mirror is this app's own, in its data folder; nothing was written in the folder there
      const mirrors = fs.readdirSync(path.join(t.userData, 'remote-chats'));
      assert.equal(mirrors.length, 1, 'one mirror, for the one conversation');
      assert.deepEqual(fs.readdirSync(site).sort(), ['.git', 'contact.html']);
      await t.readable('a conversation on another computer');
      await t.shot('et4-remote-gemini-chat');

      // Cursor Agent there keeps a database there: its terminal is shown, and the choice says why
      await shell.selectOption('select[aria-label="Coding tool"]', 'cursor');
      await shell.click('button:has(.tool-which:has-text("Cursor Agent"))');
      await shell.click('.tab .tab-words:has-text("Cursor Agent")');
      await onScreen(shell, 'STAND-IN REMOTE CURSOR ready');
      await shell.waitForSelector('.chat-why:has-text("Cursor Agent keeps its conversation in a database on dev.")');
      assert.equal(await shell.isDisabled('.seg button:has-text("Chat")'), true);
      assert.equal(await shell.locator('.chat:not([hidden])').count(), 0);
      await t.readable('a tool whose conversation stays there');
      await t.shot('et4-remote-cursor-terminal');
      // closing the Gemini terminal takes its mirror away
      await shell.click('.tab:has(.tab-words:has-text("Add the opening hours")) .tab-x'); // Gemini's tab, named by its chat
      for (let i = 0; i < 50 && fs.readdirSync(path.join(t.userData, 'remote-chats')).length; i += 1)
        await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual(fs.readdirSync(path.join(t.userData, 'remote-chats')), [], 'the mirror goes with its terminal');
      assert.deepEqual(t.errors, []);
    } catch (err) {
      await t.failed('et4');
      throw err;
    } finally {
      await t.done();
    }
  },
);
