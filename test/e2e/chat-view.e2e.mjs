/**
 * chat-view.e2e.mjs — the conversation with a coding tool read like the coding apps show it, in the real app: the
 * folder's row in the left bar carries a real name (made from the first message, renamed in place, the folder's
 * own name beside it) and a mark that says how it stands; the tool's work is quiet lines in plain words ("Read 2
 * files, searched the code…", "Thought for 2s") that open to each step and its output; a file the tool changed is
 * a card that opens the file; a message is full Markdown (table, list with ticks, code with its language, a link to
 * a file that opens in the app); while the tool works a "Working for …" line says what it does now; a turn ends with
 * a quiet line. Chat is the view by default for Codex too, and the Chat / Terminal choice is kept per conversation.
 * Both stand-in tools write the files the real ones write, so the run spends nobody's subscription.
 *
 *   node --test test/e2e/chat-view.e2e.mjs        SHOTS=<dir> keeps a screenshot of every step; SCHEME=dark the dark look
 */
import { readTurn } from './fixture-input.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { lowContrast, said as unreadable } from './contrast.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

/** A stand-in Claude Code: it keeps its conversation in a file, plays an answer prepared by the test, reports its moments. */
const FAKE_CLAUDE = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
S=5e55104e-0000-4000-8000-00000000c4a7
T="$(dirname "$0")/../transcripts/$S.jsonl"; mkdir -p "$(dirname "$T")"; : > "$T"
A="$(dirname "$0")/../answers"
now() { date -u +%Y-%m-%dT%H:%M:%S.000Z; }
T_JSON="$(node -e 'process.stdout.write(JSON.stringify(require("node:path").resolve(process.argv[1])))' -- "$T")"
hook() { printf '{"hook_event_name":"%s","session_id":"%s","transcript_path":%s}' "$1" "$S" "$T_JSON" | sh "$ORKOSI_HOOK_SCRIPT"; }
play() { while IFS= read -r l || [ -n "$l" ]; do case "$l" in '#sleep '*) sleep "\${l#\\#sleep }";; *) printf '%s\\n' "$l" | sed "s/@T@/$(now)/g; s/@N@/$N/g" >> "$T";; esac; done < "$1"; }
echo "STAND-IN CHAT TOOL ready"
hook SessionStart
N=0
${readTurn}
  N=$((N+1)); hook UserPromptSubmit
  printf '{"type":"user","uuid":"u-%s","timestamp":"%s","message":{"role":"user","content":%s}}\\n' "$N" "$(now)" "$(node -e 'process.stdout.write(JSON.stringify(process.argv[1]))' -- "$line")" >> "$T"
  case "$line" in *stop*) play "$A/stop.jsonl";; *) play "$A/hours.jsonl";; esac
  hook Stop
done
`;

/** A stand-in Codex: no hook, no title; it writes its session where Codex does and plays the prepared answer. */
const FAKE_CODEX = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "codex-cli 9.9.9 (stand-in)"; exit 0; fi
D="$(dirname "$0")/../codex-home/sessions/$(date +%Y/%m/%d)"; mkdir -p "$D"
T="$D/rollout-$(date +%Y-%m-%dT%H-%M-%S)-5e55104e.jsonl"
A="$(dirname "$0")/../answers"
now() { date -u +%Y-%m-%dT%H:%M:%S.000Z; }
play() { while IFS= read -r l || [ -n "$l" ]; do case "$l" in '#sleep '*) sleep "\${l#\\#sleep }";; *) printf '%s\\n' "$l" | sed "s/@T@/$(now)/g; s/@N@/$N/g" >> "$T";; esac; done < "$1"; }
printf '{"type":"session_meta","timestamp":"%s","payload":{"id":"5e55104e","cwd":%s}}\\n' "$(now)" "$(node -e 'process.stdout.write(JSON.stringify(process.cwd()))')" > "$T"
echo "STAND-IN CODEX ready"
N=0
${readTurn}
  N=$((N+1))
  printf '{"type":"event_msg","timestamp":"%s","payload":{"type":"user_message","message":%s}}\\n' "$(now)" "$(node -e 'process.stdout.write(JSON.stringify(process.argv[1]))' -- "$line")" >> "$T"
  case "$line" in *stop*) play "$A/codex-stop.jsonl";; *) play "$A/codex.jsonl";; esac
done
`;

const ANSWER = `## Opening hours added

The hours are now in **server.mjs** and shown on the contact page.

| Day | Hours |
|---|---|
| Weekdays | 8 to 18 |
| Saturday | 9 to 13 |

- [x] Hours on the contact page
- [ ] Hours in the footer

Start it with \`node server.mjs\`:

\`\`\`js
import { hours } from './server.mjs';
console.log(hours.weekdays);
\`\`\`

See [README.md](./README.md) for the launch steps and [the docs](https://example.com/docs) for more.`;

/** The answers the stand-ins play, one record a line (@T@: the moment it is written, @N@: the turn). */
function writeAnswers(dir, repo) {
  const a = (content, more = {}) =>
    JSON.stringify({ type: 'assistant', uuid: `u-@N@-${(n += 1)}`, timestamp: '@T@', message: { role: 'assistant', ...more, content } });
  const u = (content) => JSON.stringify({ type: 'user', uuid: `u-@N@-${(n += 1)}`, timestamp: '@T@', message: { role: 'user', content } });
  const result = (id, content) => ({ type: 'tool_result', tool_use_id: id, content });
  let n = 0;
  const hours = [
    a([{ type: 'thinking', thinking: 'The hours belong on the contact page. I will read what is there first.' }]),
    '#sleep 2',
    a([
      { type: 'tool_use', id: 'toolu_@N@_r1', name: 'Read', input: { file_path: `${repo}/README.md` } },
      { type: 'tool_use', id: 'toolu_@N@_r2', name: 'Read', input: { file_path: `${repo}/server.mjs` } },
      { type: 'tool_use', id: 'toolu_@N@_g1', name: 'Grep', input: { pattern: 'hours', path: repo } },
    ]),
    u([
      result('toolu_@N@_r1', '# My site'),
      result('toolu_@N@_r2', 'export const hours = null;\nexport const open = false;'),
      result('toolu_@N@_g1', 'server.mjs:1:export const hours = null;'),
    ]),
    a([
      {
        type: 'tool_use',
        id: 'toolu_@N@_e1',
        name: 'Edit',
        input: {
          file_path: `${repo}/server.mjs`,
          old_string: 'export const hours = null;\nexport const open = false;',
          new_string: "export const hours = {\n  weekdays: '8 to 18',\n  saturday: '9 to 13',\n};\nexport const open = true;",
        },
      },
    ]),
    u([result('toolu_@N@_e1', 'The file has been updated.')]),
    // a sub-agent left at work in the background: its answer only says it started, the tool hears from it later
    a([
      {
        type: 'tool_use',
        id: 'toolu_@N@_a1',
        name: 'Agent',
        input: {
          description: 'Check the footer',
          subagent_type: 'general-purpose',
          prompt: 'Read the footer and say whether it shows the hours.',
        },
      },
    ]),
    u([
      result(
        'toolu_@N@_a1',
        'Async agent launched successfully.\nagentId: a9f0c1d2e3b4a5c6d (internal)\nThe agent is working in the background.',
      ),
    ]),
    a([{ type: 'tool_use', id: 'toolu_@N@_s1', name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } }]),
    '#sleep 4',
    u([result('toolu_@N@_s1', '3 tests passed')]),
    u(
      '<task-notification>\n<task-id>a9f0c1d2e3b4a5c6d</task-id>\n<status>completed</status>\n<summary>Agent "Check the footer" finished</summary>\n</task-notification>',
    ),
    a([{ type: 'text', text: ANSWER }], { model: 'stand-in-1', usage: { input_tokens: 1500, output_tokens: 400 } }),
  ];
  const stop = [a([{ type: 'text', text: 'This will take a while.' }]), u('[Request interrupted by user]')];
  const c = (payload) => JSON.stringify({ type: 'response_item', timestamp: '@T@', payload });
  const e = (payload) => JSON.stringify({ type: 'event_msg', timestamp: '@T@', payload });
  const codex = [
    c({ type: 'reasoning', summary: [{ type: 'summary_text', text: 'Reading the brief before building.' }] }),
    '#sleep 2',
    c({
      type: 'custom_tool_call',
      name: 'exec',
      call_id: 'call_@N@_1',
      input: 'text((await tools.exec_command({cmd:"ls -la; cat BRIEF.md"})).output)',
    }),
    c({ type: 'custom_tool_call_output', call_id: 'call_@N@_1', output: 'BRIEF.md\nserver.mjs\nBuild Casa Bruma.' }),
    c({
      type: 'custom_tool_call',
      name: 'apply_patch',
      call_id: 'call_@N@_2',
      input:
        '*** Begin Patch\n*** Update File: server.mjs\n@@\n-export const open = false;\n+export const open = true;\n+export const rooms = 3;\n*** End Patch',
    }),
    c({ type: 'custom_tool_call_output', call_id: 'call_@N@_2', output: 'Done!' }),
    c({
      type: 'custom_tool_call',
      name: 'exec',
      call_id: 'call_@N@_3',
      input: 'text((await tools.exec_command({cmd:"npm test"})).output)',
    }),
    '#sleep 3',
    c({ type: 'custom_tool_call_output', call_id: 'call_@N@_3', output: '3 tests passed' }),
    e({ type: 'agent_message', message: 'Built **Casa Bruma** with the rooms in place. [README.md](./README.md) has the launch steps.' }),
    e({ type: 'token_count', info: { last_token_usage: { total_tokens: 2400 }, model_context_window: 200000 } }),
  ];
  const codexStop = [e({ type: 'agent_message', message: 'This will take a while.' }), e({ type: 'turn_aborted' })];
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'hours.jsonl'), `${hours.join('\n')}\n`);
  fs.writeFileSync(path.join(dir, 'stop.jsonl'), `${stop.join('\n')}\n`);
  fs.writeFileSync(path.join(dir, 'codex.jsonl'), `${codex.join('\n')}\n`);
  fs.writeFileSync(path.join(dir, 'codex-stop.jsonl'), `${codexStop.join('\n')}\n`);
}

/** A folder with a git repository, a README and a server file. */
function makeRepo(dir, name) {
  const repo = path.join(dir, name);
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n\nLaunch with `node server.mjs`.\n');
  fs.writeFileSync(path.join(repo, 'server.mjs'), 'export const hours = null;\nexport const open = false;\n');
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');
  return repo;
}

const chat = '.chat:not([hidden])';
const CHAT_PREFIX = 'orkosi-desktop-e2e-';

test(
  'Claude Code: a named row with its state, the work in plain words, files as cards, full Markdown, the view kept per conversation',
  { timeout: 240000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), CHAT_PREFIX)));
    const shots = process.env.SHOTS || null;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'claude'), FAKE_CLAUDE, { mode: 0o755 });
    const repo = makeRepo(dir, 'my-site');
    writeAnswers(path.join(dir, 'answers'), repo);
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
    const readable = async (what) => assert.equal(unreadable(await lowContrast(shell)), '', `${what}: every word and icon can be read`);
    await app.evaluate(({ dialog, shell: system }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
      globalThis.opened = [];
      system.openExternal = async (url) => void globalThis.opened.push(url);
    }, repo);
    const write = async (text) => {
      await shell.fill(`${chat} .chat-input`, text);
      await shell.press(`${chat} .chat-input`, 'Enter');
    };
    const row = (name) => `.rail .chat-row:has(.task-title:text-is("${name}"))`;
    // the folder's row whatever it is called: by its title, or by the folder name under a title the conversation gave it
    const folderRow = (name) => `.rail .chat-row:has(:is(.task-title, .ws-sub):text-is("${name}"))`;
    const kept = () => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).chatMarks || {};

    try {
      await shell.click('button[aria-label="Build"]');
      await shell.click('text=Open a folder without connecting');
      await shell.waitForSelector('.ws');
      await shell.click('button:has-text("Start Claude Code")');
      await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('STAND-IN CHAT TOOL ready')), null, {
        timeout: 20000,
      });
      await shell.click('.seg button:has-text("Chat")');
      await shell.waitForSelector(`${chat} .chat-hello`);
      // before anything was said, the row goes by the folder's name, with a quiet dot
      await shell.waitForSelector(row('my-site'));
      assert.equal(await shell.locator(`${row('my-site')} .ws-sub`).count(), 0, 'no second name while the row has the folder’s');

      // ── the tool at work: the row turns, the chat says what it does now, and for how long ────────────────────
      await write('Please add the opening hours to the contact page');
      // (the row may already go by the first message's title while the tool works: found by the folder's name too)
      await shell.waitForSelector(`${folderRow('my-site')} .row-state.is-working`, { timeout: 15000 });
      await shell.waitForSelector(`${chat} .chat-work`, { timeout: 15000 });
      // the thought is read while it lasts: "Thinking" is what it does now
      await shell.waitForSelector(`${chat} .chat-work-now:text-is("Thinking")`, { timeout: 15000 });
      // the command that has not answered yet: "Running npm test", and the time so far counts up
      await shell.waitForSelector(`${chat} .chat-work-now:text-is("Running npm test")`, { timeout: 30000 });
      // (the selector is read as CSS, where "\d" is a plain d: the digits are spelt out)
      await shell.waitForSelector(`${chat} .chat-work-words:text-matches("Working for [0-9]+s")`, { timeout: 10000 });
      assert.equal(await shell.locator(`${chat} .chat-steps.is-running .pulse`).count(), 1, 'the run of steps shows it is still going');
      // the pill over the end of the conversation: the sub-agent in the background and the command, each a line
      assert.equal(await shell.textContent(`${chat} .chat-live-pill`), '1 sub-agent · 1 command');
      await shell.click(`${chat} .chat-live-pill`);
      assert.deepEqual(await shell.$$eval(`${chat} .chat-live-item .chat-live-words`, (els) => els.map((el) => el.textContent)), [
        'Running a sub-agent: Check the footer',
        'Running npm test',
      ]);
      await shot('cv1-working');
      await shell.click(`${chat} .chat-live-pill`);

      // ── the turn done: the row named by the first message, the work folded into words, a quiet end line ──────
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("Opening hours added")`, { timeout: 30000 });
      await shell.waitForSelector(`${chat} .chat-end.is-done:has-text("Finished in")`, { timeout: 15000 });
      assert.equal(await shell.locator(`${chat} .chat-work`).count(), 0, 'the working line is gone');
      assert.equal(await shell.locator(`${chat} .chat-live-pill`).count(), 0, 'nothing is still going: no pill');
      await shell.waitForSelector(row('Add the opening hours'), { timeout: 15000 });
      assert.equal(await shell.locator(`${row('Add the opening hours')} .ws-sub`).count(), 1, 'the folder’s name once, not twice');
      assert.equal(await shell.textContent(`${row('Add the opening hours')} .ws-sub`), 'my-site', 'the folder’s own name stays beside it');
      assert.match(await shell.getAttribute(`${row('Add the opening hours')} .ws-row`, 'title'), /^Add the opening hours · my-site/);
      await shell.waitForSelector('.tab .tab-words:has-text("Add the opening hours")');
      assert.equal(await shell.locator(`${row('Add the opening hours')} .row-state.is-working`).count(), 0);
      // the work: one line for the thought with its time, one for the run of calls, in plain words
      assert.match(await shell.textContent(`${chat} .chat-thought .chat-steps-words`), /^Thought for \d+s$/);
      assert.equal(
        await shell.textContent(`${chat} .chat-steps .chat-steps-words`),
        'Read 2 files, searched the code, edited server.mjs, ran 1 command and started 1 sub-agent',
      );
      assert.equal(await shell.locator(`${chat} .chat-steps-ok`).count(), 1, 'the run ended well: a tick');
      const words = await shell.innerText(`${chat} .chat-list`);
      assert.doesNotMatch(
        words,
        /tool_use|Bash|Grep|file_path|exec_command|agentId|task-notification/,
        'nothing of the tool’s own names is printed',
      );
      // the file the tool changed: a card with its lines added and taken away
      assert.equal(await shell.textContent(`${chat} .chat-file .chat-file-name`), 'server.mjs');
      assert.equal(await shell.textContent(`${chat} .chat-file .chat-file-added`), '+5');
      assert.equal(await shell.textContent(`${chat} .chat-file .chat-file-removed`), '−2');
      await readable('the conversation');
      await shot('cv2-done');

      // ── the Markdown of the answer ──────────────────────────────────────────────────────────────────────────
      const answer = `${chat} .chat-msg.is-assistant:has-text("Opening hours added")`;
      assert.equal(await shell.textContent(`${answer} h4.chat-h2`), 'Opening hours added');
      assert.deepEqual(await shell.$$eval(`${answer} table.chat-table th`, (els) => els.map((el) => el.textContent)), ['Day', 'Hours']);
      assert.equal(await shell.locator(`${answer} table.chat-table tbody tr`).count(), 2);
      assert.equal(await shell.locator(`${answer} li.is-done`).count(), 1);
      assert.equal(await shell.locator(`${answer} li.is-todo`).count(), 1);
      assert.equal(await shell.textContent(`${answer} .chat-code-lang`), 'js');
      assert.equal(await shell.locator(`${answer} .chat-code-wrap .chat-code-copy`).count(), 1, 'the block of code has its copy button');
      assert.equal(await shell.textContent(`${answer} strong`), 'server.mjs');
      assert.equal(await shell.textContent(`${answer} p code`), 'node server.mjs');
      // a link to a page of the web goes to the browser; one to a file of the folder opens the file here
      await shell.click(`${answer} a:has-text("the docs")`);
      await shell.waitForFunction(() => globalThis.opened?.length === 1).catch(() => {});
      assert.deepEqual(await app.evaluate(() => globalThis.opened), ['https://example.com/docs']);
      await shell.click(`${answer} a.chat-link-file:has-text("README.md")`);
      await shell.waitForSelector('.file-pane[aria-label="README.md"]', { timeout: 15000 });
      await shell.waitForSelector('.file-pane:has-text("Launch with")');
      await shell.click('.file-pane [aria-label="Close the file"]');

      // ── the steps open to each call, and each call to what came back; the card opens the file ──────────────
      await shell.click(`${chat} .chat-steps .chat-steps-line`);
      assert.equal(await shell.locator(`${chat} .chat-steps-list .chat-tool`).count(), 6);
      assert.deepEqual(
        await shell.$$eval(`${chat} .chat-steps-list .chat-tool .chat-tool-line`, (els) =>
          els.map((el) => el.innerText.replace(/\s+/g, ' ').trim()),
        ),
        [
          'Read README.md',
          'Read server.mjs',
          'Searched for hours',
          'Edited server.mjs',
          'Started a sub-agent Check the footer',
          'Ran npm test',
        ],
      );
      // the sub-agent's line opens to what it was asked
      await shell.click(`${chat} .chat-tool.is-agent .chat-tool-line`);
      assert.match(
        await shell.textContent(`${chat} .chat-tool.is-agent .chat-tool-body`),
        /Read the footer and say whether it shows the hours/,
      );
      assert.equal(await shell.locator(`${chat} .chat-tool.is-agent .pulse`).count(), 0, 'heard from: no longer going');
      await shell.click(`${chat} .chat-tool.is-run .chat-tool-line`);
      assert.equal(await shell.textContent(`${chat} .chat-tool.is-run .chat-result`), '3 tests passed');
      await shell.click(`${chat} .chat-tool.is-edit .chat-tool-line`);
      assert.equal(await shell.locator(`${chat} .chat-tool.is-edit .chat-code.is-removed`).count(), 1, 'what was taken away');
      assert.equal(await shell.locator(`${chat} .chat-tool.is-edit .chat-code.is-added`).count(), 1, 'what was put');
      await readable('the steps open');
      await shot('cv3-steps-open');
      await shell.click(`${chat} .chat-file`);
      await shell.waitForSelector('.file-pane[aria-label="server.mjs"] .cm-content', { timeout: 15000 });
      await shot('cv4-file-from-card');
      await shell.click('.file-pane [aria-label="Close the file"]');

      // ── the row is renamed in place; the name is kept in the app's own settings ─────────────────────────────
      await shell.dblclick(`${row('Add the opening hours')} .ws-row`);
      await shell.fill('.row-name-edit', 'Hours of the shop');
      await shell.press('.row-name-edit', 'Enter');
      await shell.waitForSelector(row('Hours of the shop'));
      assert.deepEqual(Object.values(kept().names || {}), ['Hours of the shop'], 'kept for the next start of the app');
      assert.equal(await shell.textContent(`${row('Hours of the shop')} .ws-sub`), 'my-site');

      // ── stopped: the tool's own note, as a quiet line ───────────────────────────────────────────────────────
      await write('Now stop');
      await shell.waitForSelector(`${chat} .chat-note.is-stopped:has-text("Stopped by you.")`, { timeout: 20000 });
      assert.equal(await shell.locator(`${chat} .chat-end`).count(), 0, 'no "Finished" under a turn that was stopped');
      await shell.waitForSelector(`${row('Hours of the shop')} .row-state.is-working`, { state: 'detached', timeout: 15000 });
      await readable('a stopped turn');
      await shot('cv5-stopped');

      // ── Chat or Terminal, kept for each conversation ────────────────────────────────────────────────────────
      await shell.click('.seg button:has-text("Terminal")');
      await shell.waitForSelector('.chat', { state: 'detached' });
      const firstTab = await shell.textContent('.tab[class*="is-active"] .tab-words');
      await app.evaluate(({ Menu }) => {
        const build = Menu.getApplicationMenu().items.find((item) => item.label === 'Build');
        build.submenu.items.find((item) => item.label === 'New coding tool session').click();
      });
      await shell.waitForFunction(() => document.querySelectorAll('.tab').length === 2, null, { timeout: 20000 });
      await shell.waitForFunction(
        () => window.orkosiScreens().filter((text) => text.includes('STAND-IN CHAT TOOL ready')).length === 2,
        null,
        {
          timeout: 20000,
        },
      );
      // the second conversation starts with the last choice, the terminal; it is switched to the chat
      assert.equal(await shell.locator('.chat').count(), 0);
      await shell.click('.seg button:has-text("Chat")');
      await shell.waitForSelector(`${chat} .chat-hello`);
      // back to the first: still the terminal, as it was left; the second, still the chat
      await shell.click(`.tab .tab-words:has-text("${firstTab.trim()}")`);
      await shell.waitForSelector('.chat:not([hidden])', { state: 'detached' });
      assert.equal(await shell.getAttribute('.seg button:has-text("Terminal")', 'aria-pressed'), 'true');
      await shell.click('.tab:not(.is-active) .tab-words');
      await shell.waitForSelector(`${chat} .chat-hello`);
      assert.equal(await shell.getAttribute('.seg button:has-text("Chat")', 'aria-pressed'), 'true');

      assert.deepEqual(errors, []);
    } catch (err) {
      if (shots) {
        await shot('chat-view-failed').catch(() => {});
        const seen = await shell
          .evaluate(() => `${document.querySelector('.ws')?.innerText}\n----\n${window.orkosiScreens().join('\n')}`)
          .catch(() => 'no page');
        fs.writeFileSync(path.join(shots, 'chat-view-failed.txt'), seen);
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

test(
  'Codex: Chat by default, its exec wrapper read as the command it runs, a patch as a file card, stopped said quietly',
  { timeout: 180000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), CHAT_PREFIX)));
    const shots = process.env.SHOTS || null;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'codex'), FAKE_CODEX, { mode: 0o755 });
    const repo = makeRepo(dir, 'casa-bruma');
    fs.writeFileSync(path.join(repo, 'BRIEF.md'), '# Casa Bruma\n\nBuild the guest booking flow.\n');
    writeAnswers(path.join(dir, 'answers'), repo);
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
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    const row = (name) => `.rail .chat-row:has(.task-title:text-is("${name}"))`;

    try {
      await shell.click('button[aria-label="Build"]');
      await shell.click('text=Open a folder without connecting');
      await shell.waitForSelector('.ws');
      await shell.click('button:has-text("Start Codex")');
      await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('STAND-IN CODEX ready')), null, {
        timeout: 20000,
      });
      // Codex opens as a chat without a press: the switch stays two choices, Chat pressed
      await shell.waitForSelector(`${chat} .chat-hello:has-text("What should Codex do here?")`, { timeout: 15000 });
      assert.equal(await shell.getAttribute('.seg button:has-text("Chat")', 'aria-pressed'), 'true');
      assert.equal(await shell.locator('.seg button:has-text("Terminal")').count(), 1);

      await shell.fill(`${chat} .chat-input`, 'Build the complete product from BRIEF.md in this folder now');
      await shell.press(`${chat} .chat-input`, 'Enter');
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("Built Casa Bruma")`, { timeout: 30000 });
      // the row: named by the first message, Codex's mark, the folder's name beside it
      await shell.waitForSelector(row('Build the complete product from BRIEF.md'), { timeout: 15000 });
      assert.equal(await shell.textContent(`${row('Build the complete product from BRIEF.md')} .ws-sub`), 'casa-bruma');
      assert.equal(
        await shell.locator(`${row('Build the complete product from BRIEF.md')} .tool-icon`).count(),
        1,
        'the tool’s own mark on the row',
      );
      // never the wrapper: the command it ran, in words
      const words = await shell.innerText(`${chat} .chat-list`);
      assert.doesNotMatch(words, /exec_command|tools\.exec|await|apply_patch|function_call/, 'nothing of Codex’s wrapper is printed');
      assert.match(await shell.textContent(`${chat} .chat-thought .chat-steps-words`), /^Thought for \d+s$/);
      assert.equal(await shell.textContent(`${chat} .chat-steps .chat-steps-words`), 'Read BRIEF.md, edited server.mjs and ran 1 command');
      assert.equal(await shell.textContent(`${chat} .chat-file .chat-file-name`), 'server.mjs');
      assert.equal(await shell.textContent(`${chat} .chat-file .chat-file-lines`), '+2−1');
      assert.equal(await shell.textContent(`${chat} .chat-msg.is-assistant strong`), 'Casa Bruma');
      await shell.waitForSelector(`${chat} .chat-end.is-done`);
      assert.equal(unreadable(await lowContrast(shell)), '', 'every word and icon of the screen can be read');
      await shot('cv6-codex');
      await shell.click(`${chat} .chat-steps .chat-steps-line`);
      assert.deepEqual(
        await shell.$$eval(`${chat} .chat-steps-list .chat-tool .chat-tool-line`, (els) =>
          els.map((el) => el.innerText.replace(/\s+/g, ' ').trim()),
        ),
        ['Read BRIEF.md', 'Edited server.mjs', 'Ran npm test'],
      );
      await shell.click(`${chat} .chat-tool.is-read .chat-tool-line`);
      assert.equal(
        await shell.textContent(`${chat} .chat-tool.is-read .chat-tool-body .chat-code:not(.chat-result)`),
        'ls -la; cat BRIEF.md',
        'the command, not the code around it',
      );
      await shot('cv7-codex-steps');
      // the file card opens the file; the link in the message too
      await shell.click(`${chat} .chat-file`);
      await shell.waitForSelector('.file-pane[aria-label="server.mjs"] .cm-content', { timeout: 15000 });
      await shell.click('.file-pane [aria-label="Close the file"]');
      await shell.click(`${chat} a.chat-link-file:has-text("README.md")`);
      await shell.waitForSelector('.file-pane[aria-label="README.md"]', { timeout: 15000 });
      await shell.click('.file-pane [aria-label="Close the file"]');
      // stopped
      await shell.fill(`${chat} .chat-input`, 'Please stop');
      await shell.press(`${chat} .chat-input`, 'Enter');
      await shell.waitForSelector(`${chat} .chat-note.is-stopped:has-text("Stopped by you.")`, { timeout: 20000 });
      // the choice of the view is remembered for this conversation
      await shell.click('.seg button:has-text("Terminal")');
      await shell.waitForSelector('.chat', { state: 'detached' });
      const id = await shell.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('orkosi.toolView.')));
      assert.ok(id, 'the choice is kept under the conversation’s own name');
      assert.equal(await shell.evaluate((k) => localStorage.getItem(k), id), 'terminal');
      assert.deepEqual(errors, []);
    } catch (err) {
      if (shots) {
        await shot('chat-view-codex-failed').catch(() => {});
        const seen = await shell
          .evaluate(() => `${document.querySelector('.ws')?.innerText}\n----\n${window.orkosiScreens().join('\n')}`)
          .catch(() => 'no page');
        fs.writeFileSync(path.join(shots, 'chat-view-codex-failed.txt'), seen);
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
