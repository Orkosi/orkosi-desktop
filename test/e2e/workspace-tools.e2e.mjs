import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { writeDirectTool } from './direct-tool.mjs';

async function folder(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const repo = path.join(dir, 'shop'),
    bin = path.join(dir, 'bin'),
    userData = path.join(dir, 'profile');
  fs.mkdirSync(repo);
  writeDirectTool(bin);
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Local test');
  git('config', 'user.email', 'test@example.test');
  const file = path.join(repo, 'hours.md');
  const first = Array.from({ length: 25 }, (_, i) => 'line ' + i).join('\n') + '\n';
  fs.writeFileSync(file, first);
  git('add', '-A');
  git('commit', '-qm', 'Opening hours');
  const stand = await startStandIn({ dir: path.join(dir, 'server') });
  const env = {
    ORKOSI_DESKTOP_ORIGIN: stand.origin,
    ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
    ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'claude-home'),
    ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
  };
  const { app, shell } = await launch({ userData, env, opens: 'chat' });
  const errors = [];
  shell.on('pageerror', (err) => errors.push(err.message));
  shell.setDefaultTimeout(12000);
  const shot = async (label) => {
    if (process.env.SHOTS) {
      fs.mkdirSync(process.env.SHOTS, { recursive: true });
      await shell.screenshot({ path: path.join(process.env.SHOTS, label + '.png') });
    }
  };
  t.after(async () => {
    await shot('last-' + t.name.split(' ')[0]).catch(() => {});
    await close(app);
    await hostGone(userData);
    await stand.close();
    fs.rmSync(dir, { recursive: true, force: true });
    assert.deepEqual(errors, []);
  });
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);
  await shell.click('button[aria-label="Build"]');
  await shell.click('text=Open a folder without connecting');
  await shell.waitForSelector('.ws');
  const start = async () => {
    await shell.click('button:has-text("Start Claude Code")');
    await shell.waitForSelector('.chat-hello');
  };
  const write = async (text) => {
    await shell.fill('.chat-input', text);
    await shell.press('.chat-input', 'Enter');
  };
  return { shell, app, shot, git, file, first, start, write };
}

test('Git review keeps and discards individual blocks, restores a checkpoint, applies a stash, reads commits and switches branches', async (t) => {
  const { shell: s, shot, git, file, first } = await folder(t);
  const press = (label) => s.getByRole('dialog').getByRole('button', { name: label, exact: true }).first().click();
  s.on('dialog', (d) => d.accept());
  await s.click('[aria-label="Git history and changes"]');
  await s.fill('[aria-label="New branch name"]', 'opening');
  await press('Create and switch');
  await s.waitForSelector('text=Created and switched to opening.');
  assert.equal(git('branch', '--show-current'), 'opening');
  await press('Switch');
  await s.waitForSelector('text=Switched to main.');
  assert.equal(git('branch', '--show-current'), 'main');
  await press('History');
  await s.click('.git-choice:has-text("Opening hours")');
  await s.waitForSelector('.git-diff .cm-content:has-text("line 0")');
  await shot('git-history');
  await press('Checkpoints');
  await s.fill('[aria-label="Checkpoint name"]', 'Morning');
  await press('Save checkpoint');
  await s.waitForSelector('.git-choice:has-text("Morning")');
  const changed = first.replace('line 1', 'first change').replace('line 22', 'other change');
  fs.writeFileSync(file, changed);
  await press('Changes');
  await s.click('.git-choice:has-text("hours.md")');
  await s.waitForSelector('.git-patch:has-text("other change")');
  assert.equal(await s.locator('.git-patch').count(), 2);
  await shot('git-changes');
  await press('Keep');
  await s.waitForSelector('text=Block staged.');
  assert.match(git('diff', '--cached'), /first change/);
  assert.doesNotMatch(git('diff', '--cached'), /other change/);
  await press('Discard');
  await s.waitForSelector('text=Block discarded.');
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /other change/);
  await press('Undo discard in hours.md');
  await s.waitForSelector('text=Discard undone.');
  assert.equal(fs.readFileSync(file, 'utf8'), changed);
  await press('Put aside');
  await s.fill('[aria-label="Note about these changes"]', 'Later');
  await press('Put changes aside');
  await s.waitForSelector('.git-choice:has-text("Later")');
  assert.equal(fs.readFileSync(file, 'utf8'), first);
  await press('Bring back');
  await s.waitForSelector('text=Changes brought back.');
  assert.equal(fs.readFileSync(file, 'utf8'), changed);
  await press('Checkpoints');
  await s.click('.git-choice:has-text("Morning")');
  await s.waitForSelector('.git-diff .cm-content');
  await shot('git-restore');
  await press('Restore to here');
  await s.waitForSelector('.git-choice:has-text("Before the restore")');
  assert.equal(fs.readFileSync(file, 'utf8'), first);
});

test('Chat queues messages, lists tasks and commands, finds and copies text and shows cost and context', async (t) => {
  const { shell: s, shot, start, write } = await folder(t);
  await start();
  await s.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text;
        },
      },
    }),
  );
  await write('todo');
  await s.waitForSelector('.chat-todos');
  await write('queued now');
  await s.waitForSelector('.chat-queue-row:has-text("queued now")');
  await shot('chat-queue');
  await s.waitForSelector('.chat-msg.is-assistant:not(.is-live):has-text("You said: queued now")');
  await s.waitForSelector('.chat-ring[title*="stand-in-1"]');
  await s.waitForSelector('.chat-cost:has-text("so far")');
  await s.fill('.chat-input', '/cos');
  await s.click('.chat-slash-name:has-text("/cost")');
  assert.match(await s.inputValue('.chat-input'), /^\/cost/);
  await s.fill('.chat-input', '');
  await s.press('.chat-input', process.platform === 'darwin' ? 'Meta+f' : 'Control+f');
  await s.fill('.chat-find input', 'queued now');
  await s.waitForFunction(() => document.querySelector('.chat-find .term-find-count')?.textContent.includes('2'));
  await shot('chat-find');
  await s.click('.chat-find [aria-label="Close the find bar"]');
  await s.click('.chat-under .chat-more');
  await s.click('text=Copy the conversation');
  await s.waitForFunction(() => window.copied?.includes('You said: queued now'));
});

test('Browser puts a screenshot, an element and errors in the draft of a chat', async (t) => {
  const { shell: s, app, shot, start } = await folder(t);
  const site = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end('<title>Shop hours</title><h1>Shop hours</h1><script>console.error("Example failure")</script>');
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  t.after(() => site.close());
  const url = 'http://127.0.0.1:' + site.address().port + '/';
  await start();
  await s.click('[aria-label="Browser pane"]');
  await s.fill('[aria-label="Page address"]', url);
  await s.press('[aria-label="Page address"]', 'Enter');
  await s.waitForSelector('.browser-tab:has-text("Shop hours")');
  await s.waitForSelector('.browser-pane button:has-text("Errors"):enabled');
  await shot('browser-pane');
  await s.click('.browser-pane button:has-text("Errors")');
  await s.waitForFunction(() => document.querySelector('.chat-input').value.includes('Example failure'));
  await s.click('.browser-tab-main');
  await s.click('.browser-pane button:has-text("Screenshot")');
  await s.waitForFunction(() => document.querySelector('.chat-input').value.includes('.png'));
  await s.click('.browser-tab-main');
  await s.click('.browser-pane button:has-text("Pick element")');
  await app.evaluate(async ({ webContents }, address) => {
    const page = webContents.getAllWebContents().find((p) => p.getURL() === address);
    await page.executeJavaScript(
      'new Promise(resolve=>{const pick=()=>{if(!document.querySelector("[data-orkosi-point]"))return setTimeout(pick,20);const h=document.querySelector("h1");const r=h.getBoundingClientRect();h.dispatchEvent(new MouseEvent("click",{bubbles:true,clientX:r.x+8,clientY:r.y+10}));resolve();};pick()})',
    );
  }, url);
  await s.waitForFunction(() => document.querySelector('.chat-input').value.includes('Shop hours'));
  assert.equal(await s.locator('.chat-msg.is-user').count(), 0);
  await shot('browser-draft');
});

test('Terminal follows a printed file location into the editor and can reopen the tab', async (t) => {
  const { shell: s, app, shot } = await folder(t);
  await s.click('[aria-label="New terminal"]');
  await s.click('.term-pane:not([hidden]) .term-host');
  // the shell's prompt first: typed while it still starts, the keys mix with the answers to its own questions
  await s.waitForFunction(() => window.orkosiScreens().some((text) => /[%$#>] ?$/.test(text)));
  // Position the printed path at the first cell before hovering. The isolated Linux shell has no 'clear' utility.
  await s.keyboard.type(process.platform === 'win32' ? 'cls & echo hours.md:12:^2\n' : "printf '\\033[2J\\033[Hhours%s:12:2\\n' .md\n");
  await s.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('hours.md:12:2')));
  const screen = s.locator('.term-pane:not([hidden]) .xterm-screen');
  await screen.hover({ position: { x: 21, y: 9 } });
  await s.waitForSelector('.term-host[title*="hours.md"]');
  await screen.click({ position: { x: 21, y: 9 }, modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] });
  await s.waitForSelector('.file-pane .cm-activeLine:has-text("line 11")');
  await shot('terminal-file');
  await s.click('[aria-label="Close hours.md"]');
  await s.waitForSelector('.file-pane', { state: 'detached' });
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu()
      .items.find((item) => item.label === 'Build')
      .submenu.items.find((item) => item.label === 'Reopen the last closed file')
      .click(),
  );
  await s.waitForSelector('.file-pane[aria-label="hours.md"]');
});

test('Automatic checkpoints are opt-in and capture the files before a chat message without staging them', async (t) => {
  const { shell: s, start, write, git, file } = await folder(t);
  const snapshots = () => git('for-each-ref', '--format=%(refname)', 'refs/worktree/orkosi/checkpoints').split('\n').filter(Boolean);
  await start();
  await write('first question');
  await s.waitForSelector('.chat-msg.is-assistant:not(.is-live):has-text("You said: first question")');
  assert.deepEqual(snapshots(), []);
  await s.click('[aria-label="Git history and changes"]');
  const dialog = s.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Checkpoints', exact: true }).click();
  const automatic = dialog.getByRole('checkbox', { name: 'Save before each chat message in this folder' });
  assert.equal(await automatic.isChecked(), false);
  await automatic.click();
  await s.waitForSelector('text=Checkpoint preference saved.');
  await dialog.getByRole('checkbox', { checked: true }).waitFor();
  await dialog.getByRole('button', { name: 'Close', exact: true }).first().click();
  fs.writeFileSync(file, 'just before sending\n');
  await write('second question');
  await s.waitForSelector('.chat-msg.is-assistant:not(.is-live):has-text("You said: second question")');
  const refs = snapshots();
  assert.equal(refs.length, 1);
  assert.equal(git('show', refs[0] + ':hours.md'), 'just before sending');
  assert.equal(git('diff', '--cached', '--name-only'), '');
});
