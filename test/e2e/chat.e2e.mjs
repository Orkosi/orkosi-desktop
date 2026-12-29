/**
 * chat.e2e.mjs — a coding tool's conversation as a chat, in the real app: the tool runs in its terminal and keeps
 * its conversation in a file of its own; the app shows that file as messages, types what is written in the chat
 * into the terminal, and answers the tool's request for leave with the keys of its own prompt.
 * The coding tool is a stand-in (a script named `claude` that writes the same kind of file), so the run spends
 * nobody's subscription.
 *
 *   node --test test/e2e/chat.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { lowContrast, said as unreadable } from './contrast.mjs';

const FAKE_TOOL = `#!/bin/sh
# a stand-in coding tool that keeps its conversation in a file and reports its moments, the way Claude Code does
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
S=5e55104e-0000-4000-8000-00000000c4a7
T="$(dirname "$0")/../transcripts/$S.jsonl"
mkdir -p "$(dirname "$T")"; : > "$T"
N=0
T_JSON="$(node -e 'process.stdout.write(JSON.stringify(require("node:path").resolve(process.argv[1])))' -- "$T")"
hook() { printf '{"hook_event_name":"%s","session_id":"%s","transcript_path":%s,"tool_name":"%s","tool_input":{"command":"%s"}}' "$1" "$S" "$T_JSON" "$2" "$3" | sh "$ORKOSI_HOOK_SCRIPT"; }
rec() { N=$((N+1)); printf '{"type":"%s","uuid":"u-%s","timestamp":"%s","message":{"role":"%s","model":"stand-in-1","usage":{"input_tokens":1200,"output_tokens":300},"content":%s}}\\n' "$1" "$N" "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)" "$1" "$2" >> "$T"; }
echo "STAND-IN CHAT TOOL ready"
printf '\\033]0;✳ Opening hours of the shop\\007'
hook SessionStart
while IFS= read -r line; do
  hook UserPromptSubmit
  rec user "\\"$line\\""
  case "$line" in
    *tests*)
      id="toolu_$N"
      rec assistant "[{\\"type\\":\\"text\\",\\"text\\":\\"I will run the tests.\\"},{\\"type\\":\\"tool_use\\",\\"id\\":\\"$id\\",\\"name\\":\\"Bash\\",\\"input\\":{\\"command\\":\\"npm test\\",\\"description\\":\\"Run the tests\\"}}]"
      hook PermissionRequest Bash "npm test"
      stty -icanon -echo; key=$(dd bs=1 count=1 2>/dev/null); stty icanon echo
      if [ "$key" = "1" ]; then
        hook PostToolUse Bash
        rec user "[{\\"type\\":\\"tool_result\\",\\"tool_use_id\\":\\"$id\\",\\"content\\":\\"3 tests passed\\"}]"
        rec assistant '[{"type":"text","text":"All **3 tests** pass."}]'
      else
        hook PostToolUse Bash
        rec user "[{\\"type\\":\\"tool_result\\",\\"tool_use_id\\":\\"$id\\",\\"is_error\\":true,\\"content\\":\\"The person refused.\\"}]"
        rec assistant '[{"type":"text","text":"I did not run them."}]'
      fi ;;
    *)
      rec assistant "[{\\"type\\":\\"thinking\\",\\"thinking\\":\\"A simple request.\\"},{\\"type\\":\\"text\\",\\"text\\":\\"You said: $line\\"}]" ;;
  esac
  hook Stop
done
`;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

test(
  'a tool’s conversation is a chat: read from its own file, written into its terminal, answered with its keys',
  { timeout: 180000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
    const shots = process.env.SHOTS || null;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'claude'), FAKE_TOOL, { mode: 0o755 });
    const repo = path.join(dir, 'my-site');
    fs.mkdirSync(repo);
    git(repo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');

    const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
    const userData = path.join(dir, 'profile');
    const { app, shell } = await launch({
      userData,
      env: {
        ORKOSI_DESKTOP_ORIGIN: standIn.origin,
        ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
        ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
      },
    });
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    const said = (kind) => shell.$$eval(`.chat:not([hidden]) .chat-msg.is-${kind}`, (els) => els.map((el) => el.textContent.trim()));
    const write = async (text) => {
      await shell.fill('.chat:not([hidden]) .chat-input', text);
      await shell.press('.chat:not([hidden]) .chat-input', 'Enter');
    };

    try {
      await shell.click('button[aria-label="Build"]');
      await shell.click('text=Open a folder without connecting');
      await shell.waitForSelector('.ws');
      // the tool's mark on the filled button is drawn in the button's own text colour, never in the page's
      // (a dark mark on the blue could not be read), and nothing of this screen is hard to read
      const start = shell.locator('button:has-text("Start Claude Code")');
      assert.deepEqual(
        await start.evaluate((button) => {
          const mark = button.querySelector('svg.tool-icon path');
          return [
            getComputedStyle(mark).fill,
            getComputedStyle(button).backgroundColor !== getComputedStyle(document.body).backgroundColor,
          ];
        }),
        [await start.evaluate((button) => getComputedStyle(button).color), true],
        'the mark has the colour of the words beside it',
      );
      assert.equal(unreadable(await lowContrast(shell)), '', 'every word and icon of the screen can be read');
      await shot('00-start-button');
      await start.click();
      await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('STAND-IN CHAT TOOL ready')), null, {
        timeout: 20000,
      });

      // the tab is named by what the tool's own title says the conversation is about
      await shell.waitForSelector('.tab .tab-words:has-text("Opening hours of the shop")');
      assert.equal(await shell.getAttribute('.tab .tab-words', 'title'), 'Claude Code: Opening hours of the shop');

      // the same session as a chat: the terminal stays, the conversation is drawn in its place
      await shell.click('.seg button:has-text("Chat")');
      await shell.waitForSelector('.chat:not([hidden]) .chat-hello:has-text("What should Claude Code do here?")');
      assert.equal(await shell.isVisible('.term-pane:not(.chat)'), false, 'the terminal is not drawn while the chat is');
      await shot('40-chat-empty');
      const composer = shell.locator('.chat:not([hidden]) .chat-input');
      const oversized = '  ~~~~md\n```\nexample\n```\n~~~~\n'.padEnd(99999, 'x') + '👩🏽‍💻';
      await composer.fill(oversized);
      await composer.evaluate((el) => el.setSelectionRange(3, 12, 'backward'));
      await composer.press('Enter');
      await shell.waitForSelector('.toast-error:has-text("Message not sent")');
      assert.equal(await composer.inputValue(), oversized);
      assert.deepEqual(await composer.evaluate((el) => [el.selectionStart, el.selectionEnd, el.selectionDirection]), [3, 12, 'backward']);
      await shell.click('.toast-error .toast-close');

      // a message is typed into the terminal; the tool's answer comes back out of its file
      await write('Add the opening hours');
      await shell.waitForSelector('.chat-msg.is-assistant:has-text("You said: Add the opening hours")', { timeout: 20000 });
      assert.deepEqual(await said('user'), ['Add the opening hours'], 'shown once: the message being sent became the one the tool read');
      // the thought is a quiet line with its time; the thought itself one press away
      assert.equal(await shell.textContent('.chat-thought .chat-steps-words'), 'Thought briefly');
      await shell.click('.chat-thought .chat-steps-line');
      assert.equal((await shell.textContent('.chat-thought-body')).trim(), 'A simple request.');
      await shot('41-chat-answer');

      // the tool asks leave to run a command: said in the chat, answered there with the first choice of its prompt
      await write('Run the tests');
      await shell.waitForSelector('.chat-ask');
      assert.match(await shell.textContent('.chat-ask'), /Claude Code asks to use Bash: npm test/);
      // the ask is read from the terminal and the command's line from the tool's file: either may be drawn first
      // (the call is said in words, never as the tool's name and its arguments)
      await shell.waitForSelector('.chat-steps:has-text("Running npm test") .pulse', { timeout: 20000 });
      await shot('42-chat-asks');
      await shell.click('.chat-ask button:has-text("Allow once")');
      await shell.waitForSelector('.chat-msg.is-assistant:has-text("All 3 tests pass.")', { timeout: 20000 });
      assert.equal(await shell.textContent('.chat-msg.is-assistant strong'), '3 tests');
      await shell.waitForSelector('.chat-ask', { state: 'detached' });
      await shell.waitForSelector('.chat-steps:has-text("Ran npm test")');
      await shell.click('.chat-steps:has-text("Ran npm test") .chat-steps-line');
      assert.equal(await shell.textContent('.chat-steps:has-text("Ran npm test") .chat-result'), '3 tests passed');
      assert.equal(await shell.isVisible('.chat-steps:has-text("Ran npm test") .pulse'), false);
      await shot('43-chat-allowed');

      // refused: the Escape key of the tool's own prompt
      await write('Run the tests again');
      await shell.waitForSelector('.chat-ask');
      await shell.click('.chat-ask button:has-text("Refuse")');
      await shell.waitForSelector('.chat-msg.is-assistant:has-text("I did not run them.")', { timeout: 20000 });
      assert.equal(await shell.isVisible('.chat-steps .chat-tool-failed'), true);
      assert.deepEqual(await said('user'), ['Add the opening hours', 'Run the tests', 'Run the tests again']);

      // a note from the editor: the file and the line it is about go to the tool as a message
      await shell.click('.side-tabs [role=tab]:has-text("Files")');
      await shell.click('.files .file:has-text("README.md")');
      await shell.waitForSelector('.file-pane .cm-content');
      await shell.click('.file-pane button:has-text("Ask Claude Code")');
      assert.match(await shell.textContent('.file-ask'), /About line 1/);
      await shell.fill('.file-ask input', 'make the title friendlier');
      await shot('44a-ask-from-file');
      await shell.press('.file-ask input', 'Enter');
      await shell.waitForSelector('.file-ask', { state: 'detached' });
      await shell.click('.file-pane [aria-label="Close the file"]');
      await shell.waitForSelector('.chat-msg.is-assistant:has-text("You said: In README.md, line 1: make the title friendlier")', {
        timeout: 20000,
      });

      // "@" and a few letters name a file of the folder; the keys choose it and it is written into the message
      await shell.type('.chat:not([hidden]) .chat-input', 'Look at @REA');
      await shell.waitForSelector('.chat-mention button.is-at:has-text("README.md")');
      await shot('46-chat-mention');
      await shell.press('.chat:not([hidden]) .chat-input', 'Enter');
      await shell.waitForSelector('.chat-mention', { state: 'detached' });
      assert.equal(await shell.inputValue('.chat:not([hidden]) .chat-input'), 'Look at @README.md ');
      assert.equal((await said('user')).length, 4, 'choosing a file sent nothing');
      await shell.press('.chat:not([hidden]) .chat-input', 'Enter');
      await shell.waitForSelector('.chat-msg.is-assistant:has-text("You said: Look at @README.md")', { timeout: 20000 });
      // what the tool says it holds of the conversation; the model it named is on the model button of the box
      assert.equal((await shell.textContent('.chat:not([hidden]) .chat-meta')).trim(), '2k tokens in the conversation');
      assert.equal(await shell.getAttribute('.chat:not([hidden]) button.chat-model', 'data-model'), 'stand-in-1');

      // a pasted picture is kept as a file of the app and its path is written into the message
      await shell.evaluate(() => {
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], 'shot.png', { type: 'image/png' }));
        const el = document.querySelector('.chat:not([hidden]) .chat-input');
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      });
      await shell.waitForFunction(() => document.querySelector('.chat:not([hidden]) .chat-input').value.includes('pasted-'));
      // Backslashes, spaces and apostrophes make a single quoted shell argument necessary.
      const word = await shell.inputValue('.chat:not([hidden]) .chat-input');
      const pasted = word
        .trim()
        .replace(/^'(.*)'$/, '$1')
        .replaceAll("'\\''", "'");
      assert.match(path.basename(pasted), /^pasted-\d+-1\.png$/);
      assert.equal(word, /^[\w@%+=:,./-]+$/.test(pasted) ? pasted + ' ' : "'" + pasted.replaceAll("'", "'\\''") + "' ");
      assert.ok(pasted.startsWith(path.join(userData, 'attachments')), 'in the app’s own data folder');
      assert.deepEqual([...fs.readFileSync(pasted)], [0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
      // Paste restores the caret on the next frame. Finish that before selecting the text to clear.
      await composer.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
      await composer.fill('');
      assert.equal(await composer.inputValue(), '');
      // the last message again, with the arrow up in an empty message
      await composer.press('ArrowUp');
      assert.equal(await composer.inputValue(), 'Look at @README.md');
      await shell.fill('.chat:not([hidden]) .chat-input', '');

      // the terminal is one press away and holds the same session; the menu brings the chat back, whole
      await shell.click('.seg button:has-text("Terminal")');
      await shell.waitForSelector('.chat', { state: 'detached' });
      assert.equal(await shell.isVisible('.term-pane'), true);
      assert.ok((await shell.evaluate(() => window.orkosiScreens().join('\n'))).includes('Run the tests again'));
      await app.evaluate(({ Menu }) => {
        const build = Menu.getApplicationMenu().items.find((item) => item.label === 'Build');
        build.submenu.items.find((item) => item.label === 'Chat or terminal').click();
      });
      await shell.waitForSelector('.chat:not([hidden]) .chat-msg.is-assistant:has-text("I did not run them.")');
      assert.equal((await said('assistant')).length, 7);
      assert.equal(await shell.evaluate(() => localStorage.getItem('orkosi.toolView')), 'chat', 'the next session opens as a chat');
      await shot('44-chat-back');

      assert.deepEqual(errors, []);
    } catch (err) {
      // what the window showed when a step failed, for the person who reads the run
      if (shots) {
        await shot('chat-failed').catch(() => {});
        const seen = await shell
          .evaluate(() => `${document.querySelector('.ws')?.innerText}\n----\n${window.orkosiScreens().join('\n')}`)
          .catch(() => 'no page');
        fs.writeFileSync(path.join(shots, 'chat-failed.txt'), seen);
      }
      throw err;
    } finally {
      await close(app);
      await standIn.close();
      await hostGone(userData);
      removeFixture(dir);
    }
  },
);

// a stand-in Codex: it names no file to anybody, it just writes its session where Codex does
const FAKE_CODEX = String.raw`#!/bin/sh
if [ "$1" = "--version" ]; then echo "codex-cli 9.9.9 (stand-in)"; exit 0; fi
D="$(dirname "$0")/../codex-home/sessions/$(date +%Y/%m/%d)"; mkdir -p "$D"
T="$D/rollout-$(date +%Y-%m-%dT%H-%M-%S)-5e55104e.jsonl"
now() { date -u +%Y-%m-%dT%H:%M:%S.000Z; }
printf '{"type":"session_meta","timestamp":"%s","payload":{"id":"5e55104e","cwd":%s}}\n' "$(now)" "$(node -e 'process.stdout.write(JSON.stringify(process.cwd()))')" > "$T"
printf '{"type":"turn_context","timestamp":"%s","payload":{"model":"gpt-stand-in"}}\n' "$(now)" >> "$T"
echo "STAND-IN CODEX ready"
N=0
while IFS= read -r line; do
  N=$((N+1))
  printf '{"type":"response_item","timestamp":"%s","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"%s"}]}}\n' "$(now)" "$line" >> "$T"
  printf '{"type":"event_msg","timestamp":"%s","payload":{"type":"user_message","message":"%s"}}\n' "$(now)" "$line" >> "$T"
  printf '{"type":"response_item","timestamp":"%s","payload":{"type":"function_call","name":"shell","call_id":"call_%s","arguments":"{\\"command\\":[\\"bash\\",\\"-lc\\",\\"npm test\\"]}"}}\n' "$(now)" "$N" >> "$T"
  printf '{"type":"response_item","timestamp":"%s","payload":{"type":"function_call_output","call_id":"call_%s","output":"3 tests passed"}}\n' "$(now)" "$N" >> "$T"
  printf '{"type":"event_msg","timestamp":"%s","payload":{"type":"token_count","info":{"total_token_usage":{"total_tokens":500}},"rate_limits":{"plan_type":"pro"}}}\n' "$(now)" >> "$T"
  printf '{"type":"event_msg","timestamp":"%s","payload":{"type":"agent_message","message":"Codex heard: %s"}}\n' "$(now)" "$line" >> "$T"
done
`;

test('Codex’s conversation is a chat too: its session file is found by the folder it runs in', { timeout: 180000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'codex'), FAKE_CODEX, { mode: 0o755 });
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');

  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin'].join(path.delimiter),
      ORKOSI_DESKTOP_CODEX_HOME: path.join(dir, 'codex-home'),
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);

  try {
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');
    await shell.click('button:has-text("Start Codex")');
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('STAND-IN CODEX ready')), null, {
      timeout: 20000,
    });
    await shell.click('.seg button:has-text("Chat")');
    await shell.waitForSelector('.chat:not([hidden]) .chat-hello:has-text("What should Codex do here?")', { timeout: 15000 });

    await shell.fill('.chat:not([hidden]) .chat-input', 'Add the opening hours');
    await shell.press('.chat:not([hidden]) .chat-input', 'Enter');
    await shell.waitForSelector('.chat-msg.is-assistant:has-text("Codex heard: Add the opening hours")', { timeout: 20000 });
    const users = await shell.$$eval('.chat-msg.is-user', (els) => els.map((el) => el.textContent.trim()));
    assert.deepEqual(users, ['Add the opening hours'], 'Codex writes a message twice in its file: it is shown once');
    assert.equal(await shell.textContent('.chat-steps .chat-steps-words'), 'Ran npm test');
    await shell.click('.chat-steps .chat-steps-line');
    assert.equal(await shell.textContent('.chat-tool .chat-result'), '3 tests passed');
    const billing = shell.locator('.chat:not([hidden]) .chat-billing');
    assert.equal(await billing.innerText(), 'Context gpt-stand-in · Billing unavailable');
    assert.equal(await shell.locator('.chat:not([hidden]) .chat-cost').count(), 0);
    assert.equal(await shell.locator('.chat:not([hidden]) .chat-ring').count(), 0);
    if (shots) await shell.screenshot({ path: path.join(shots, '45-chat-codex.png') });
    assert.deepEqual(errors, []);
  } finally {
    await close(app);
    await standIn.close();
    await hostGone(userData);
    removeFixture(dir);
  }
});
