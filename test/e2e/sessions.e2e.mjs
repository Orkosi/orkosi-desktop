/**
 * sessions.e2e.mjs — the earlier conversations of a folder, in the real app: the list is read from the coding tool's
 * own records, one is read again as messages, and the tool continues it by its own "resume" in a terminal.
 * The coding tool is a stand-in (a script named `claude` that keeps the same kind of record in the same kind of
 * place), so the run spends nobody's subscription.
 *
 *   node --test test/e2e/sessions.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import { readTurn } from './fixture-input.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

const OLD = '0f2a9c1e-5b7d-4e3a-9f10-aa11bb22cc33';

// a stand-in coding tool: a new conversation gets a new record; `--resume <id>` goes on writing that one's
const fakeTool = (projects) => String.raw`#!/bin/sh
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
if [ "$1" = "auth" ] && [ "$2" = "status" ]; then
  echo '{"loggedIn":true,"authMethod":"claude.ai","apiProvider":"firstParty","subscriptionType":"max"}'
  exit 0
fi
S=5e55104e-0000-4000-8000-00000000beef
R=
while [ $# -gt 0 ]; do case "$1" in --resume) S="$2"; R=1; shift;; esac; shift; done
T="${projects}/$S.jsonl"
mkdir -p "$(dirname "$T")"; [ -n "$R" ] || : > "$T"
N=$(wc -l < "$T" | tr -d ' ')
T_JSON="$(node -e 'process.stdout.write(JSON.stringify(require("node:path").resolve(process.argv[1])))' -- "$T")"
hook() { printf '{"hook_event_name":"%s","session_id":"%s","transcript_path":%s}' "$1" "$S" "$T_JSON" | sh "$ORKOSI_HOOK_SCRIPT"; }
rec() { N=$((N+1)); printf '{"type":"%s","uuid":"u-%s","timestamp":"%s","message":{"role":"%s","content":%s}}\n' "$1" "$N" "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)" "$1" "$2" >> "$T"; }
if [ -n "$R" ]; then echo "STAND-IN resumed $S"; else echo "STAND-IN new conversation"; fi
hook SessionStart
${readTurn}  hook UserPromptSubmit
  rec user "$(node -e 'process.stdout.write(JSON.stringify(process.argv[1]))' -- "$line")"
  rec assistant "$(node -e 'process.stdout.write(JSON.stringify([{type:"text",text:"You said: "+process.argv[1].split("\n")[0]}]))' -- "$line")"
  hook Stop
done
`;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const record = (n, role, content, at) => `${JSON.stringify({ type: role, uuid: `u-${n}`, timestamp: at, message: { role, content } })}\n`;

test('an earlier conversation of a folder is found, read again and continued by its tool', { timeout: 180000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');

  // what the tool left on the computer two hours ago: one conversation of this folder, and one of another folder
  const home = path.join(dir, 'claude-home');
  const projects = path.join(home, 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(projects, { recursive: true });
  const before = new Date(Date.now() - 2 * 3600 * 1000);
  const old = path.join(projects, `${OLD}.jsonl`);
  fs.writeFileSync(
    old,
    record(1, 'user', 'Add the opening hours', before.toISOString()) +
      record(2, 'assistant', [{ type: 'text', text: 'They are on the **contact page** now.' }], before.toISOString()) +
      `${JSON.stringify({ type: 'ai-title', aiTitle: 'Opening hours' })}\n`,
  );
  fs.utimesSync(old, before, before);
  const elsewhere = path.join(home, 'projects', '-another-folder');
  fs.mkdirSync(elsewhere);
  fs.writeFileSync(
    path.join(elsewhere, `${OLD.replace(/33$/, '44')}.jsonl`),
    record(1, 'user', 'Not of this folder', before.toISOString()),
  );

  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), fakeTool(projects), { mode: 0o755 });

  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
      ORKOSI_DESKTOP_CLAUDE_HOME: home,
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);
  const sessions = () =>
    shell.$$eval('.session', (els) => els.map((el) => [...el.querySelectorAll('span')].map((s) => s.textContent.trim())));
  const screens = () => shell.evaluate(() => window.orkosiScreens().join('\n'));

  try {
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');

    // the folder's earlier conversations, before any tool was started here: the one of this folder only
    await shell.click('button[aria-label="Earlier conversations"]');
    await shell.waitForSelector('.session');
    assert.deepEqual(await sessions(), [['Opening hours', 'Claude Code · 2 h ago']]);
    await shell.waitForSelector('.sessions-read .chat-msg.is-assistant:has-text("They are on the contact page now.")');
    assert.equal(await shell.textContent('.sessions-read .chat-msg.is-user'), 'Add the opening hours');
    assert.equal(await shell.textContent('.sessions-read .chat-msg.is-assistant strong'), 'contact page');
    await shot('50-earlier-conversations');

    // continued: the tool is started in a terminal with its own resume, and goes on writing the same record
    await shell.click('button:has-text("Continue with Claude Code")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    await shell.waitForFunction((id) => window.orkosiScreens().some((text) => text.includes(`STAND-IN resumed ${id}`)), OLD, {
      timeout: 20000,
    });
    await shell.click('.seg button:has-text("Chat")');
    await shell.waitForSelector('.chat:not([hidden]) .chat-msg.is-assistant:has-text("They are on the contact page now.")');
    const followUp = 'And the footer\nKeep the existing text, including café and 𐐷.';
    await shell.fill('.chat:not([hidden]) .chat-input', followUp);
    await shell.press('.chat:not([hidden]) .chat-input', 'Enter');
    await shell.waitForSelector('.chat:not([hidden]) .chat-msg.is-assistant:has-text("You said: And the footer")', { timeout: 20000 });
    const sent = fs
      .readFileSync(old, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((row) => row.type === 'user' && row.message.content.startsWith('And the footer'));
    assert.equal(sent.length, 1, 'one turn on the same record');
    const content = sent[0].message.content;
    // The test can land before the optional guidance module. Exercise the
    // same multiline terminal framing on both sides of that change.
    if (fs.existsSync(new URL('../../src/main/ui-guidance.js', import.meta.url))) {
      assert.ok(content.startsWith(followUp + '\n\n'));
      assert.equal(content.split('## UI defaults v1').length, 2);
      assert.equal(content.split('Design lessons (v1)').length, 2);
    } else assert.equal(content, followUp);
    assert.equal(content.includes('\x1b'), false);
    await shot('51-continued');

    // the conversation a terminal has open is shown there, never continued a second time beside itself
    await app.evaluate(({ Menu }) => {
      const build = Menu.getApplicationMenu().items.find((item) => item.label === 'Build');
      build.submenu.items.find((item) => item.label === 'Earlier conversations…').click();
    });
    await shell.waitForSelector('.session');
    assert.deepEqual(await sessions(), [['Opening hours', 'Claude Code · just now · open now']]);
    assert.equal(await shell.isVisible('button:has-text("Continue with Claude Code")'), false);
    await shell.waitForSelector('.sessions-read .chat-msg.is-assistant:has-text("You said: And the footer")');
    await shot('52-open-now');
    await shell.click('[role=dialog] button:has-text("Show it")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    assert.equal((await shell.$$('.tab')).length, 1, 'no second terminal was started');

    // a new conversation beside it: two in the list, and the app never asks a tool to resume one it was not shown
    await shell.click('.ws-tools button:has-text("Claude Code")');
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('STAND-IN new conversation')), null, {
      timeout: 20000,
    });
    assert.equal((await shell.$$('.tab')).length, 2);
    assert.ok(!(await screens()).includes('resumed 5e55104e'));
    const refused = await shell.evaluate(async () => {
      const ws = (await window.desktop.invoke('ws:list')).value[0].id;
      const session = '11111111-2222-3333-4444-555555555555';
      const answer = await window.desktop.invoke('term:start', { workspaceId: ws, kind: 'agent', agent: 'claude', session });
      return answer.ok ? 'started' : answer.error.message;
    });
    assert.match(refused, /no longer on this computer/);

    // light or dark: the person's choice in Settings is followed at once by everything the window draws, and kept
    await shell.click('button[aria-label="App settings"]');
    await shell.emulateMedia({ colorScheme: null }); // the test driver pins a page to light: let it follow the app
    const paper = () => shell.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    await shell.selectOption('select[aria-label="Light or dark"]', 'dark');
    await shell.waitForFunction(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
    assert.equal(await paper(), '#121214');
    assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), 'dark');
    await shot('53-dark');
    await shell.selectOption('select[aria-label="Light or dark"]', 'light');
    await shell.waitForFunction(() => !window.matchMedia('(prefers-color-scheme: dark)').matches);
    assert.equal(await paper(), '#f7f6f3');
    assert.equal(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).appearance, 'light');
    await shell.selectOption('select[aria-label="Light or dark"]', 'system');
    // the size of the text in the terminals: chosen here, followed by the terminals that are drawn, and kept
    const cell = () =>
      shell.evaluate(async () => {
        const all = (await window.desktop.invoke('app:state')).value;
        return all.terminalSize;
      });
    assert.equal(await cell(), 13);
    await shell.selectOption('select[aria-label="Text size in the terminals"]', '16');
    await shell.waitForFunction(() => window.desktop.invoke('app:state').then((answer) => answer.value.terminalSize === 16));
    assert.equal(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).terminalSize, 16);
    await shell.click('button[aria-label="Build"]');
    await shell.waitForFunction(() => window.orkosiTextSizes().length > 0 && window.orkosiTextSizes().every((size) => size === 16));
    await shell.click('button[aria-label="App settings"]');
    await shell.selectOption('select[aria-label="Text size in the terminals"]', '13');
    // the system's notices can be turned off: kept, and on again
    assert.equal(await shell.isChecked('[aria-label="Notices of the system"]'), true);
    await shell.click('[aria-label="Notices of the system"]');
    await shell.waitForFunction(() => !document.querySelector('[aria-label="Notices of the system"]').checked);
    assert.equal(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).notices, false);
    await shell.click('[aria-label="Notices of the system"]');
    await shell.waitForFunction(() => document.querySelector('[aria-label="Notices of the system"]').checked);
    // Orkosi in the menu bar (the notification area elsewhere): there unless turned off, it says what the terminals do
    const tray = () => app.evaluate(({ app: electron }) => electron.orkosiTray.state());
    const tools = await shell.evaluate(async () => {
      const all = (await window.desktop.invoke('term:list')).value.filter((t) => t.running && t.kind === 'agent');
      return [all.filter((t) => t.activity === 'waiting').length, all.filter((t) => t.activity === 'working').length];
    });
    const there = await tray();
    assert.equal(there.shown, true);
    assert.equal(there.title, tools[0] ? String(tools[0]) : '');
    assert.match(there.tooltip, tools[0] || tools[1] ? /^Orkosi: \d+ coding tools? (wait|at work)/ : /^Orkosi: No coding tool at work$/);
    assert.deepEqual(there.labels.slice(-5), [null, 'Open Orkosi', 'Settings…', null, 'Quit Orkosi']);
    await shell.click('button[aria-label="Build"]');
    assert.equal(await app.evaluate(({ app: electron }) => electron.orkosiTray.press('Settings…')), true);
    // (the setting is named by where this system keeps such an item: Settings.jsx)
    const inTray = `[aria-label="Orkosi in the ${process.platform === 'darwin' ? 'menu bar' : 'notification area'}"]`;
    await shell.waitForSelector(inTray);
    assert.equal(await shell.isChecked(inTray), true);
    await shell.click(inTray);
    await shell.waitForFunction((sel) => !document.querySelector(sel).checked, inTray);
    assert.equal((await tray()).shown, false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).menuBar, false);
    await shell.click(inTray);
    await shell.waitForFunction((sel) => document.querySelector(sel).checked, inTray);
    assert.equal((await tray()).shown, true);
    // a second account of Claude Code: a folder of its own, chosen for what starts from now on
    const account = 'select[aria-label="Account of Claude Code"]';
    await shell.waitForSelector(account);
    assert.equal(await shell.inputValue(account), '');
    await shell.fill('[aria-label="A new account of Claude Code"]', 'Work');
    await shell.click('.account:has-text("Claude Code") button:has-text("Add an account")');
    await shell.waitForFunction((box) => document.querySelector(box).value === 'claude-work', account);
    const work = path.join(userData, 'accounts', 'claude-work');
    assert.equal(fs.statSync(work).isDirectory(), true);
    if (process.platform === 'win32') {
      // Windows reports 0666 for a writable directory. Its access rules come from the profile's inherited ACL.
      fs.accessSync(work, fs.constants.R_OK | fs.constants.W_OK);
      const inherited = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '$acl = Get-Acl -LiteralPath $env:ORKOSI_TEST_FOLDER -ErrorAction Stop; ' +
            '(-not $acl.AreAccessRulesProtected) -and (@($acl.Access | Where-Object { $_.IsInherited }).Count -gt 0)',
        ],
        { encoding: 'utf8', env: { ...process.env, ORKOSI_TEST_FOLDER: work } },
      );
      assert.equal(inherited.trim(), 'True', 'the account inherits the profile access rules');
    } else assert.equal(fs.statSync(work).mode & 0o777, 0o700);
    assert.equal(await shell.textContent('.account:has-text("Claude Code") .account-where .mono'), work);
    await shot('55-an-account-of-a-tool');
    // a name that is refused stays in the field, to be changed
    assert.equal(await shell.inputValue('[aria-label="A new account of Claude Code"]'), '');
    await shell.fill('[aria-label="A new account of Claude Code"]', 'Work');
    await shell.click('.account:has-text("Claude Code") button:has-text("Add an account")');
    await shell.waitForSelector('.toast:has-text("Work")');
    assert.equal(await shell.inputValue('[aria-label="A new account of Claude Code"]'), 'Work');
    await shell.fill('[aria-label="A new account of Claude Code"]', '');
    // a terminal of the app and the tool itself are told where that account keeps its settings
    const under = await shell.evaluate(async () => {
      const ws = (await window.desktop.invoke('ws:list')).value[0].id;
      const plain = (await window.desktop.invoke('term:start', { workspaceId: ws, kind: 'shell' })).value;
      // Node is on the isolated fixture path on every platform, including cmd.exe.
      window.desktop.send('term:write', plain.id, `node -p "'CFG='+require('path').basename(process.env.CLAUDE_CONFIG_DIR)"\r`);
      let said = false;
      for (let i = 0; i < 150 && !said; i += 1) {
        said = JSON.stringify((await window.desktop.invoke('term:replay', plain.id)).value).includes('CFG=claude-work');
        if (!said) await new Promise((r) => setTimeout(r, 100));
      }
      await window.desktop.invoke('term:close', plain.id);
      const tool = (await window.desktop.invoke('term:start', { workspaceId: ws, kind: 'agent', agent: 'claude', first: false })).value;
      await window.desktop.invoke('term:close', tool.id);
      return { said, title: tool.title, account: tool.account };
    });
    assert.deepEqual(under, { said: true, title: 'Claude Code · Work', account: 'claude-work' });
    // the conversations the tool has under that account are the ones read; back on the computer's own they are not
    const theirs = path.join(work, 'projects', path.basename(projects));
    fs.mkdirSync(theirs, { recursive: true });
    const atWork = OLD.replace(/33$/, '77');
    fs.writeFileSync(path.join(theirs, `${atWork}.jsonl`), record(1, 'user', 'A thing of the work account', new Date().toISOString()));
    const listed = () =>
      shell.evaluate(async () => {
        const ws = (await window.desktop.invoke('ws:list')).value[0].id;
        return (await window.desktop.invoke('ws:sessions', ws)).value.map((one) => one.first);
      });
    assert.equal((await listed()).includes('A thing of the work account'), true);
    await shell.selectOption(account, '');
    await shell.waitForFunction((box) => document.querySelector(box).value === '', account);
    assert.equal((await listed()).includes('A thing of the work account'), false);
    // taken out of the list: the folder, with what the tool kept in it, stays on the computer
    await shell.selectOption(account, 'claude-work');
    await shell.click('[aria-label="Take the account Work of Claude Code out of the list"]');
    await shell.waitForFunction((box) => document.querySelector(box).options.length === 1, account);
    assert.equal(fs.existsSync(path.join(theirs, `${atWork}.jsonl`)), true);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).accounts, []);
    // the computer kept awake while a coding tool works: off until asked for, kept, and never held while none works
    const keep = '[aria-label="Keep the computer awake while a coding tool works"]';
    assert.equal(await shell.isChecked(keep), false);
    // (the tick follows what the app kept, a moment after the press)
    await shell.click(keep);
    await shell.waitForFunction((box) => document.querySelector(box).checked, keep);
    assert.equal(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).keepAwake, true);
    // held exactly when a coding tool works, and given back the moment the switch is turned off
    const holds = () => app.evaluate(({ powerSaveBlocker }) => [0, 1, 2, 3, 4, 5].some((id) => powerSaveBlocker.isStarted(id)));
    const working = await shell.evaluate(async () => {
      const all = (await window.desktop.invoke('term:list')).value;
      return all.filter((t) => t.running && t.kind === 'agent' && t.activity === 'working').length;
    });
    assert.equal(await holds(), working > 0, `${working} coding tool(s) work now`);
    await shell.click(keep);
    await shell.waitForFunction((box) => !document.querySelector(box).checked, keep);
    assert.equal(await holds(), false, 'not asked for any more');

    // a keyboard shortcut of the person's own: pressed here, it is the menu's from then on
    const build = () =>
      app.evaluate(({ Menu }) =>
        Menu.getApplicationMenu()
          .items.find((item) => item.label === 'Build')
          .submenu.items.filter((item) => item.label)
          .map((item) => [item.label, item.accelerator || null]),
      );
    const usage = 'How much the coding tools were used';
    assert.deepEqual(
      (await build()).find(([label]) => label.startsWith(usage)),
      [`${usage}…`, null],
    );
    await shell.click(`[aria-label="Shortcut for ${usage}"]`);
    await shell.waitForSelector('.shortcut-keys.is-on:has-text("Press the keys")');
    // (while one is pressed the menu's own shortcuts are silent, so the keys reach the page)
    await shell.waitForFunction(() => window.desktop.invoke('keys:list').then((answer) => answer.ok));
    assert.equal(
      (await build()).every(([, keys]) => keys === null),
      true,
    );
    const held = process.platform === 'darwin' ? 'Meta' : 'Control';
    await shell.keyboard.press(`${held}+Shift+KeyU`);
    // (written the way this system writes a shortcut: system-words.js)
    await shell.waitForSelector(
      `[aria-label="Shortcut for ${usage}"]:has-text("${process.platform === 'darwin' ? '⇧⌘U' : 'Ctrl+Shift+U'}")`,
    );
    assert.deepEqual(
      (await build()).find(([label]) => label.startsWith(usage)),
      [`${usage}…`, 'CmdOrCtrl+Shift+U'],
    );
    assert.deepEqual(
      (await build()).find(([label]) => label === 'New terminal'),
      ['New terminal', 'CmdOrCtrl+Shift+T'],
    );
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).keys, { usage: 'CmdOrCtrl+Shift+U' });
    await shot('54-a-shortcut-of-my-own');
    // one another action has is refused, in words
    await shell.click('[aria-label="Shortcut for All the work at a glance"]');
    await shell.waitForSelector('.shortcut-keys.is-on');
    await shell.keyboard.press(`${held}+Shift+KeyU`);
    await shell.waitForSelector('.toast:has-text("is already the shortcut of")');
    // and the standard one comes back
    await shell.click(`[aria-label="The standard shortcut for ${usage}"]`);
    await shell.waitForSelector(`[aria-label="Shortcut for ${usage}"]:has-text("Not set")`);
    assert.deepEqual(
      (await build()).find(([label]) => label.startsWith(usage)),
      [`${usage}…`, null],
    );
    assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), 'system');

    assert.deepEqual(errors, []);
    // an interface that starts again while a shortcut was being chosen does not leave the menu without its keys
    await shell.click(`[aria-label="Shortcut for ${usage}"]`);
    await shell.waitForSelector('.shortcut-keys.is-on:has-text("Press the keys")');
    await shell.waitForFunction(() => window.desktop.invoke('keys:list').then((answer) => answer.ok));
    assert.equal(
      (await build()).every(([, keys]) => keys === null),
      true,
    );
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.reload());
    await shell.waitForSelector('button[aria-label="App settings"]');
    assert.deepEqual(
      (await build()).find(([label]) => label === 'New terminal'),
      ['New terminal', 'CmdOrCtrl+Shift+T'],
    );
  } catch (err) {
    if (shots) {
      await shot('sessions-failed').catch(() => {});
      const seen = await shell
        .evaluate(() => `${document.body.innerText}\n----\n${window.orkosiScreens().join('\n')}`)
        .catch(() => 'no page');
      fs.writeFileSync(path.join(shots, 'sessions-failed.txt'), seen);
    }
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    await hostGone(userData);
    removeFixture(dir);
  }
});
