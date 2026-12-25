/**
 * customize.e2e.mjs — Settings in the real app, three features: the person's coding tool's own setup (read from
 * the tool's files, made and edited in the app's editor, keys never shown), the updates card (the version, the
 * last look, "Look now" against a stand-in release page, what is new, the install line, the notice put away once
 * per version), and every shortcut of the menus (searched, remapped, in conflict, reset one or all, kept across a
 * restart). The coding tool is a stand-in; the run spends nobody's subscription and reaches no real page.
 *
 *   node --test test/e2e/customize.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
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

const REPO = 'https://github.com/Orkosi/orkosi-desktop';
const SECRET = 'sk-test-abcdefghijklmnopqrstuvwxyz0123456789';
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
// a stand-in coding tool named `claude`: found on the computer, never started by these runs
const FAKE_TOOL = '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi\necho STAND-IN\n';
const settingsOf = (userData) => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8'));
const mac = process.platform === 'darwin';
const shownKeys = (keys) =>
  mac ? keys.replace('CmdOrCtrl+', '⌘').replace('Shift+', '⇧').replace(/^⌘⇧/, '⇧⌘') : keys.replace('CmdOrCtrl', 'Ctrl');

/** A stand-in for the app's release page: says the latest release it is told to say, or nothing. */
async function releasePage() {
  const asked = [];
  let latest = null;
  const server = http.createServer((req, res) => {
    asked.push(req.url);
    if (!latest) return res.writeHead(404).end('{}');
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(latest));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    feed: `http://127.0.0.1:${server.address().port}/releases/latest`,
    asked,
    say(version, body) {
      const system = { darwin: 'mac', win32: 'win', linux: 'linux' }[process.platform];
      const name = `Orkosi-${version}-${system}-${process.arch}.${system === 'mac' ? 'dmg' : system === 'win' ? 'zip' : 'tar.gz'}`;
      latest = version
        ? {
            tag_name: `v${version}`,
            html_url: `${REPO}/releases/tag/v${version}`,
            body,
            assets: [{ name, browser_download_url: `${REPO}/releases/download/v${version}/${name}` }],
          }
        : null;
    },
    close: () => new Promise((r) => server.close(r)),
  };
}

/** A folder of the person's with a git history, a stand-in tool on the path, a profile: what every run starts from. */
function place() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), FAKE_TOOL, { mode: 0o755 });
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  return {
    dir,
    repo,
    home: path.join(dir, 'claude-home'),
    userData: path.join(dir, 'profile'),
    shots,
    env: (more = {}) => ({
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
      ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'claude-home'),
      ...more,
    }),
  };
}

/** Opens the folder in Build (the system's folder dialog answers with it). */
async function openFolder(app, shell, repo) {
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);
  await shell.click('button[aria-label="Build"]');
  await shell.click('text=Open a folder without connecting');
  await shell.waitForSelector('.ws');
}

test(
  'the coding tool’s own setup: read from its files, made and edited here, keys never shown, kept after a restart',
  { timeout: 240000 },
  async () => {
    const at = place();
    const { repo, home, userData, shots } = at;
    // the folder: hooks and permissions of its own, a server with a key, no CLAUDE.md yet
    write(
      path.join(repo, '.claude', 'settings.json'),
      JSON.stringify({
        hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `npm run lint --token=${SECRET}` }] }] },
        permissions: { allow: ['Bash(npm run *)'], deny: ['Bash(rm -rf *)'], defaultMode: 'acceptEdits' },
      }),
    );
    write(
      path.join(repo, '.mcp.json'),
      JSON.stringify({ mcpServers: { docs: { command: 'npx', args: ['-y', 'docs-server'], env: { DOCS_KEY: SECRET } } } }),
    );
    write(path.join(repo, '.claude', 'skills', 'pdf', 'SKILL.md'), '---\nname: pdf-report\ndescription: Builds the branded PDF\n---\n');
    // the account: its own CLAUDE.md and a command; a credentials file that must never be read
    write(path.join(home, 'CLAUDE.md'), 'Always answer in short sentences.\nNever push.\n');
    write(path.join(home, 'commands', 'review.md'), '---\ndescription: Reads a change and says what is wrong\n---\nReview $ARGUMENTS.\n');
    write(
      path.join(home, '.claude.json'),
      JSON.stringify({
        oauthAccount: { emailAddress: 'never@shown.test' },
        mcpServers: { everywhere: { url: 'https://mcp.example.com/sse', headers: { Authorization: `Bearer ${SECRET}` } } },
      }),
    );
    write(path.join(home, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: SECRET } }));

    const standIn = await startStandIn({ dir: path.join(at.dir, 'orkosi') });
    let { app, shell } = await launch({ userData, env: at.env({ ORKOSI_DESKTOP_ORIGIN: standIn.origin }) });
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    const revealed = [];
    const mockReveal = () =>
      app.evaluate(({ shell: system }) => {
        global.revealed = [];
        system.showItemInFolder = (file) => void global.revealed.push(file);
      });
    const rows = (card) =>
      shell.$$eval(`.card[aria-label="${card}"] .customize-row`, (els) => els.map((el) => el.innerText.replace(/\s+/g, ' ').trim()));
    try {
      await openFolder(app, shell, repo);
      await mockReveal();
      // from Settings: the card, then the page
      await shell.click('button[aria-label="App settings"]');
      await shell.waitForSelector('.card:has-text("Your coding tool’s setup")');
      await shot('c1-settings-entry');
      await shell.click('.card:has-text("Your coding tool’s setup") button:has-text("Open")');
      await shell.waitForSelector('.card[aria-label="Rules"] .customize-row');
      assert.equal(await shell.inputValue('select[aria-label="Coding tool"]'), 'claude');
      assert.equal(
        await shell.inputValue('select[aria-label="Folder"]'),
        (await shell.evaluate(() => window.desktop.invoke('ws:list'))).value[0].id,
      );
      // rules: the folder's is not there yet (to be made), the account's is there
      const rules = await rows('Rules');
      assert.equal(rules.length, 2, rules.join(' | '));
      assert.match(rules[0], /^CLAUDE\.md Not there yet This folder Create it$/);
      assert.match(rules[1], /^CLAUDE\.md 2 lines Every folder of yours Edit/);
      // commands and skills, each from where it is
      const commands = await rows('Commands and skills');
      assert.match(commands[0], /^\/review Reads a change and says what is wrong Every folder of yours Edit/);
      assert.match(commands[1], /^pdf-report Builds the branded PDF This folder Edit/);
      // hooks: the folder's, and the ones Orkosi adds for a task, marked
      const hooks = await rows('Hooks');
      assert.match(hooks[0], /^Before a tool is used · Bash npm run lint --token=•••• This folder Open the settings file$/);
      assert.ok(
        hooks.some((h) => /Tells this app what the tool is doing Orkosi, for a task$/.test(h)),
        hooks.join(' | '),
      );
      assert.ok(
        hooks.every((h) => !h.includes('Open the settings file') || !h.includes('Orkosi, for a task')),
        'Orkosi’s hooks live in no file of the person’s',
      );
      // servers: by name and how they are reached, a key said to be set and never shown
      const servers = await rows('Servers');
      assert.deepEqual(servers, [
        'docs the program npx · a key or value is set, hidden This folder',
        'everywhere at mcp.example.com · a key or value is set, hidden Every folder of yours',
      ]);
      // permissions in words
      const perms = await shell.innerText('.card[aria-label="Permissions"]');
      assert.match(perms, /Edits files without asking; asks before commands\./);
      assert.match(perms, /Allowed without asking\s+Bash\(npm run \*\)/);
      assert.match(perms, /Refused\s+Bash\(rm -rf \*\)/);
      // nothing secret anywhere on the page
      const page = await shell.evaluate(() => document.body.innerText);
      assert.equal(page.includes(SECRET), false, 'no key on the page');
      assert.equal(page.includes('never@shown.test'), false, 'nothing of the account');
      await shot('c2-the-setup-of-claude-code');

      // "Create it": the folder's CLAUDE.md is made from a template and opens in the editor; a line is added and saved
      await shell.click('.card[aria-label="Rules"] .customize-row:has-text("Not there yet") button:has-text("Create it")');
      await shell.waitForSelector('[role=dialog][aria-label="Edit CLAUDE.md"] .cm-content');
      assert.match(fs.readFileSync(path.join(repo, 'CLAUDE.md'), 'utf8'), /^# Notes for Claude Code\n/);
      await shot('c3-editor-with-the-template');
      await shell.click('[role=dialog] .cm-content');
      await shell.keyboard.press(mac ? 'Meta+End' : 'Control+End');
      await shell.keyboard.type('\nRun npm test before you say you are done. Café ✓\n');
      await shell.waitForSelector('[role=dialog] h2:has-text("not saved")');
      await shell.click('[role=dialog] button:has-text("Save")');
      await shell.waitForSelector('.toast:has-text("Saved.")');
      assert.match(fs.readFileSync(path.join(repo, 'CLAUDE.md'), 'utf8'), /Run npm test before you say you are done\. Café ✓/);
      await shell.click('[role=dialog] button:has-text("Show in the file manager")');
      await app.evaluate(async () => {
        for (let n = 0; n < 100 && !global.revealed.length; n += 1) await new Promise((resolve) => setTimeout(resolve, 30));
      });
      revealed.push(...(await app.evaluate(() => global.revealed)));
      assert.deepEqual(revealed, [path.join(repo, 'CLAUDE.md')]);
      await shell.click('[role=dialog] button:has-text("Close")');
      await shell.waitForSelector('[role=dialog]', { state: 'detached' });
      await shell.waitForSelector(
        '.card[aria-label="Rules"] .customize-row:has-text("CLAUDE.md"):has-text("This folder"):has-text("lines")',
      );
      // a new command, from its template, named plainly
      await shell.fill('[aria-label="Name of the new command"]', 'Ship-It');
      await shell.selectOption('select[aria-label="For whom"]', 'project');
      await shell.click('button:has-text("New command")');
      await shell.waitForSelector('[role=dialog][aria-label="Edit ship-it.md"] .cm-content');
      const made = fs.readFileSync(path.join(repo, '.claude', 'commands', 'ship-it.md'), 'utf8');
      assert.match(made, /^---\ndescription: What this command does/);
      assert.match(made, /type \/ship-it/);
      await shot('c4-new-command');
      await shell.click('[role=dialog] button:has-text("Close")');
      await shell.waitForSelector('[role=dialog]', { state: 'detached' });
      await shell.waitForSelector('.card[aria-label="Commands and skills"] .customize-row:has-text("/ship-it")');
      // the same name twice is refused in words, beside the field
      await shell.fill('[aria-label="Name of the new command"]', 'ship-it');
      await shell.click('button:has-text("New command")');
      await shell.waitForSelector('.toast:has-text("there already")');
      // leaving the editor with an unsaved change asks first
      shell.once('dialog', (d) => d.dismiss());
      await shell.click('.card[aria-label="Rules"] .customize-row:has-text("Every folder of yours") button:has-text("Edit")');
      await shell.waitForSelector('[role=dialog][aria-label="Edit CLAUDE.md"] .cm-content');
      await shell.click('[role=dialog] .cm-content');
      await shell.keyboard.type('x');
      await shell.waitForSelector('[role=dialog] h2:has-text("not saved")');
      await shell.click('[role=dialog] button:has-text("Close")');
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(await shell.isVisible('[role=dialog][aria-label="Edit CLAUDE.md"]'), true, 'stays open when the person says no');
      shell.once('dialog', (d) => d.accept());
      await shell.click('[role=dialog] button:has-text("Close")');
      await shell.waitForSelector('[role=dialog]', { state: 'detached' });
      assert.equal(
        fs.readFileSync(path.join(home, 'CLAUDE.md'), 'utf8'),
        'Always answer in short sentences.\nNever push.\n',
        'nothing was written',
      );
      // the settings file of the hooks opens in the editor too
      await shell.click('.card[aria-label="Hooks"] .customize-row:has-text("This folder") button:has-text("Open the settings file")');
      await shell.waitForSelector('[role=dialog][aria-label="Edit settings.json"] .cm-content');
      await shell.click('[role=dialog] button:has-text("Close")');
      await shell.waitForSelector('[role=dialog]', { state: 'detached' });
      // another tool: Codex reads AGENTS.md, has no commands card, says the rest is set in itself when it has nothing
      await shell.selectOption('.customize-pick select[aria-label="Coding tool"]', 'codex');
      await shell.waitForSelector('.card[aria-label="Rules"] .customize-row:has-text("AGENTS.md")');
      assert.equal((await rows('Rules')).length, 2);
      assert.equal(await shell.locator('.card[aria-label="Commands and skills"]').count(), 0, 'left out when there is nothing of the kind');
      await shot('c5-codex');
      await shell.selectOption('.customize-pick select[aria-label="Coding tool"]', 'claude');
      await shell.waitForSelector('.card[aria-label="Commands and skills"]');
      // back to the settings
      await shell.click('.customize-head button');
      await shell.waitForSelector('.card:has-text("Your coding tool’s setup") button:has-text("Open")');
      // from "go to anything", and from the Build menu
      await shell.click('button[aria-label="Build"]');
      await shell.click('button[aria-label="Go to anything"]');
      await shell.fill('.palette-input', 'setup');
      await shell.click('.palette-item:has-text("Your coding tool’s setup")');
      await shell.waitForSelector('.card[aria-label="Rules"] .customize-row');
      await shell.click('.customize-head button');
      await shell.click('button[aria-label="Build"]');
      await app.evaluate(({ Menu }) => {
        const build = Menu.getApplicationMenu().items.find((item) => item.label === 'Build');
        build.submenu.items.find((item) => item.label === 'Your coding tool’s setup…').click();
      });
      await shell.waitForSelector('.card[aria-label="Rules"] .customize-row');
      assert.deepEqual(errors, []);

      // after a restart: what was made is there, read again from the files
      await close(app);
      ({ app, shell } = await launch({ userData, env: at.env({ ORKOSI_DESKTOP_ORIGIN: standIn.origin }) }));
      await shell.click('button[aria-label="App settings"]');
      await shell.click('.card:has-text("Your coding tool’s setup") button:has-text("Open")');
      await shell.waitForSelector('.card[aria-label="Rules"] .customize-row');
      const after = await rows('Rules');
      assert.match(after[0], /^CLAUDE\.md \d+ lines This folder Edit/);
      assert.ok((await rows('Commands and skills')).some((r) => r.startsWith('/ship-it')));
      await shot('c6-after-a-restart');
    } catch (err) {
      if (shots) {
        await shot('customize-failed').catch(() => {});
        fs.writeFileSync(
          path.join(shots, 'customize-failed.txt'),
          await shell.evaluate(() => document.body.innerText).catch(() => 'no page'),
        );
      }
      throw err;
    } finally {
      await close(app);
      await standIn.close();
      await hostGone(userData);
      fs.rmSync(at.dir, { recursive: true, force: true });
    }
  },
);

test(
  'updates in Settings: the version, the last look, Look now, what is new, the install line, a notice once per version',
  { timeout: 240000 },
  async () => {
    const at = place();
    const { userData, shots } = at;
    const standIn = await startStandIn({ dir: path.join(at.dir, 'orkosi') });
    const page = await releasePage();
    page.say('99.1.0', '## What is new\n\n- Faster builds\n- A **browser pane**\n');
    const env = at.env({ ORKOSI_DESKTOP_ORIGIN: standIn.origin, ORKOSI_DESKTOP_UPDATE_FEED: page.feed });
    let { app, shell } = await launch({ userData, env });
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    const card = '.card[aria-label="Updates"]';
    const mockOutside = () =>
      app.evaluate(({ shell: system }) => {
        global.opened = [];
        system.openExternal = async (url) => void global.opened.push(url);
      });
    try {
      const errors = [];
      shell.on('pageerror', (e) => errors.push(e.message));
      await mockOutside();
      const version = await app.evaluate(({ app: a }) => a.getVersion());
      await shell.click('button[aria-label="App settings"]');
      await shell.waitForSelector(`${card}:has-text("Orkosi 99.1.0 is out.")`);
      const words = await shell.innerText(card);
      assert.match(words, new RegExp(`Orkosi for desktop ${version.replace(/\\./g, '\\.')}\\. Last looked just now\\.`));
      assert.match(words, /What is new\s+What is new\s+• Faster builds\s+• A browser pane/);
      assert.match(words, /How to get it/);
      const line =
        process.platform === 'win32'
          ? `irm ${REPO}/releases/latest/download/install.ps1 | iex`
          : `curl -fsSL ${REPO}/releases/latest/download/install.sh | sh`;
      assert.equal(await shell.innerText(`${card} [aria-label="The one-line install"]`), line);
      assert.equal(await shell.isChecked('[aria-label="Look for a new version once a day"]'), true);
      await shot('u1-a-newer-version');
      // copied: the line, nothing else
      await shell.evaluate(() => {
        window.__copied = null;
        navigator.clipboard.writeText = async (text) => void (window.__copied = text);
      });
      await shell.click(`${card} button:has-text("Copy")`);
      await shell.waitForSelector(`${card} button:has-text("Copied")`);
      assert.equal(await shell.evaluate(() => window.__copied), line);
      // the download page: the app's own release page and nothing else
      await shell.click(`${card} button:has-text("Open the download page")`);
      await app.evaluate(async () => {
        for (let n = 0; n < 100 && !global.opened.length; n += 1) await new Promise((resolve) => setTimeout(resolve, 30));
      });
      assert.deepEqual(await app.evaluate(() => global.opened), [`${REPO}/releases/tag/v99.1.0`]);
      // the quiet notice at the foot: put away for this version, kept by the app
      const notice = '.update-card';
      await shell.waitForSelector(notice);
      await shell.click(`${notice} [aria-label="Not now"]`);
      await shell.waitForSelector(notice, { state: 'detached' });
      await shell.waitForFunction(() => window.desktop.invoke('updates:state').then((a) => a.value?.dismissed === '99.1.0'));
      assert.equal(settingsOf(userData).updatesKept.dismissed, '99.1.0');
      assert.equal(page.asked.length, 1, 'one read so far');
      // "Look now": asked again, the same version: still the newest known, no second notice
      await shell.click(`${card} button:has-text("Look now")`);
      await shell.waitForFunction(() => window.desktop.invoke('updates:state').then((a) => a.value && !a.value.checking));
      assert.equal(page.asked.length, 2);
      assert.equal(await shell.locator(notice).count(), 0, 'not shown again for the same version');
      // the daily look off: "Look now" still looks, by hand
      await shell.click('[aria-label="Look for a new version once a day"]');
      await shell.waitForFunction(() => !document.querySelector('[aria-label="Look for a new version once a day"]').checked);
      assert.equal(settingsOf(userData).updates, false);
      const before = page.asked.length;
      await shell.click(`${card} button:has-text("Look now")`);
      await shell.waitForFunction(
        () => window.desktop.invoke('updates:state').then((a) => a.value && !a.value.checking && a.value.lookedOk),
        before,
      );
      assert.equal(page.asked.length, before + 1);
      await shell.click('[aria-label="Look for a new version once a day"]');
      await shell.waitForFunction(() => document.querySelector('[aria-label="Look for a new version once a day"]').checked);
      assert.deepEqual(errors, []);

      // after a restart: the notice stays put away for 99.1.0, the last look is said
      await close(app);
      ({ app, shell } = await launch({ userData, env }));
      await shell.click('button[aria-label="App settings"]');
      await shell.waitForSelector(`${card}:has-text("Orkosi 99.1.0 is out.")`);
      await new Promise((r) => setTimeout(r, 500));
      assert.equal(await shell.locator(notice).count(), 0, 'put away once, put away after a restart');
      await shell.waitForSelector('.status-bar [aria-label="A newer version"]'); // (the line keeps saying it, quietly)
      await shot('u2-after-a-restart-no-second-notice');
      // a newer one still: said once more
      page.say('99.2.0', 'Even better.');
      await shell.click(`${card} button:has-text("Look now")`);
      await shell.waitForSelector(`${card}:has-text("Orkosi 99.2.0 is out.")`);
      await shell.waitForSelector(`${notice}:has-text("Orkosi 99.2.0 is ready to download.")`);
      await shell.click(`${notice} [aria-label="Not now"]`);
      await shell.waitForSelector(notice, { state: 'detached' });
      // the newest version in use: said so
      page.say(version);
      await shell.click(`${card} button:has-text("Look now")`);
      await shell.waitForSelector(`${card}:has-text("You have the newest version.")`);
      await shot('u3-the-newest-version');
      // no network: said in plain words, no code
      await page.close();
      await shell.click(`${card} button:has-text("Look now")`);
      await shell.waitForSelector(
        `${card}:has-text("Could not look: this computer seems to be offline, or the release page did not answer.")`,
      );
      const said = await shell.innerText(card);
      assert.equal(/ECONN|ENOTFOUND|fetch failed|\b\d{3}\b/.test(said.replace(version, '').replace(/\d+ (lines|min)/g, '')), false, said);
      await shot('u4-offline');
      assert.deepEqual(errors, []);
    } catch (err) {
      if (shots) {
        await shot('updates-failed').catch(() => {});
        fs.writeFileSync(
          path.join(shots, 'updates-failed.txt'),
          await shell.evaluate(() => document.body.innerText).catch(() => 'no page'),
        );
      }
      throw err;
    } finally {
      await close(app);
      await standIn.close();
      await page.close().catch(() => {});
      await hostGone(userData);
      fs.rmSync(at.dir, { recursive: true, force: true });
    }
  },
);

test(
  'every shortcut of the menus: found by a few letters, remapped, in conflict, reset one or all, kept after a restart',
  { timeout: 240000 },
  async () => {
    const at = place();
    const { userData, shots } = at;
    // a settings file edited by hand: "usage" was given the standard shortcut of "new coding tool session"
    fs.mkdirSync(userData, { recursive: true });
    write(
      path.join(userData, 'settings.json'),
      `${JSON.stringify({ toolOpens: 'terminal', withoutAccount: true, tab: 'settings', keys: { usage: 'CmdOrCtrl+T' } })}\n`,
    );
    const standIn = await startStandIn({ dir: path.join(at.dir, 'orkosi') });
    let { app, shell } = await launch({ userData, env: at.env({ ORKOSI_DESKTOP_ORIGIN: standIn.origin }) });
    const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
    const menu = (name) =>
      app.evaluate(({ Menu }, label) => {
        const top = Menu.getApplicationMenu().items.find((item) => item.label === label);
        return top.submenu.items.filter((item) => item.label).map((item) => [item.label, item.accelerator || null]);
      }, name);
    const held = mac ? 'Meta' : 'Control';
    const labels = () => shell.$$eval('.shortcuts .shortcut-what > span:first-child', (els) => els.map((el) => el.textContent));
    try {
      const errors = [];
      shell.on('pageerror', (e) => errors.push(e.message));
      await shell.waitForSelector('.shortcuts-card');
      // every action of the menus is here, grouped
      const all = await labels();
      assert.ok(all.length >= 36, `${all.length} actions`);
      for (const must of [
        'New terminal',
        'Go to anything',
        'Show or hide the left bar',
        'Back',
        'Forward',
        'Zoom in',
        'Settings',
        'Your coding tool’s setup',
        'Reload Orkosi',
      ])
        assert.ok(all.includes(must), must);
      assert.deepEqual(await shell.$$eval('.shortcuts-group-name', (els) => els.map((el) => el.textContent)), [
        'Coding tool',
        'Terminals',
        'Folder',
        'Work',
        'Window',
      ]);
      // written the way this system writes them
      assert.equal(await shell.innerText('[aria-label="Shortcut for New terminal"]'), shownKeys('CmdOrCtrl+Shift+T'));
      assert.equal(await shell.innerText('[aria-label="Shortcut for Show or hide the left bar"]'), mac ? '⌘B' : 'Ctrl+B');
      // the conflict the hand-edited file made, said under the action that lost its standard shortcut
      const lost = '.shortcut:has([aria-label="Shortcut for New coding tool session"])';
      assert.equal(await shell.innerText(`${lost} [aria-label="Shortcut for New coding tool session"]`), 'Not set');
      assert.match(
        await shell.innerText(`${lost} .shortcut-note`),
        /Its standard one, .+, is now the shortcut of How much the coding tools were used\./,
      );
      assert.deepEqual(
        (await menu('Build')).find(([label]) => label === 'New coding tool session'),
        ['New coding tool session', null],
      );
      await shot('k1-every-shortcut-with-a-conflict');
      // found by a few letters, also by a key
      await shell.fill('[aria-label="Find a shortcut"]', 'termin');
      assert.deepEqual(await labels(), [
        'New terminal',
        'Close this terminal',
        'Split the terminals',
        'One more terminal beside these',
        'Next terminal',
        'Previous terminal',
        'Find in this terminal',
        'Chat or terminal',
      ]);
      await shell.fill('[aria-label="Find a shortcut"]', mac ? '⌘B' : 'Ctrl+B');
      assert.deepEqual(await labels(), ['Show or hide the left bar']);
      await shell.fill('[aria-label="Find a shortcut"]', 'nothing like this');
      await shell.waitForSelector('text=No action by those words.');
      await shell.fill('[aria-label="Find a shortcut"]', '');
      // "Reset this one" on the action that took the shortcut: both standard again, the note goes
      await shell.click('[aria-label="The standard shortcut for How much the coding tools were used"]');
      await shell.waitForSelector(`${lost} .shortcut-note`, { state: 'detached' });
      assert.equal(await shell.innerText(`${lost} [aria-label="Shortcut for New coding tool session"]`), shownKeys('CmdOrCtrl+T'));
      assert.deepEqual(settingsOf(userData).keys, {});
      // a shortcut of the View menu remapped: the menu follows, written the system's way
      await shell.click('[aria-label="Shortcut for Show or hide the left bar"]');
      await shell.waitForSelector('.shortcut-keys.is-on:has-text("Press the keys")');
      await shell.waitForFunction(() => window.desktop.invoke('keys:list').then((answer) => answer.ok));
      assert.equal(
        (await menu('View')).every(([, keys]) => keys === null),
        true,
        'silent while one is pressed',
      );
      await shell.keyboard.press(`${held}+Shift+KeyJ`);
      await shell.waitForSelector(`[aria-label="Shortcut for Show or hide the left bar"]:has-text("${shownKeys('CmdOrCtrl+Shift+J')}")`);
      assert.deepEqual(
        (await menu('View')).find(([label]) => label === 'Show or hide the left bar'),
        ['Show or hide the left bar', 'CmdOrCtrl+Shift+J'],
      );
      assert.deepEqual(
        (await menu('View')).find(([label]) => label === 'Back'),
        ['Back', 'CmdOrCtrl+['],
      );
      assert.deepEqual(settingsOf(userData).keys, { 'toggle-rail': 'CmdOrCtrl+Shift+J' });
      // and it works: the left bar goes and comes back by the menu
      const railHidden = () => shell.evaluate(() => localStorage.getItem('orkosi:rail-hidden'));
      await app.evaluate(({ Menu }) => {
        const view = Menu.getApplicationMenu().items.find((item) => item.label === 'View');
        view.submenu.items.find((item) => item.label === 'Show or hide the left bar').click();
      });
      await shell.waitForFunction(() => localStorage.getItem('orkosi:rail-hidden') === 'true');
      await app.evaluate(({ Menu }) => {
        const view = Menu.getApplicationMenu().items.find((item) => item.label === 'View');
        view.submenu.items.find((item) => item.label === 'Show or hide the left bar').click();
      });
      await shell.waitForFunction(() => localStorage.getItem('orkosi:rail-hidden') === 'false');
      assert.equal(await railHidden(), 'false');
      // one the system has is refused in words; one another action has too
      await shell.click('[aria-label="Shortcut for Zoom in"]');
      await shell.waitForSelector('.shortcut-keys.is-on');
      await shell.keyboard.press(`${held}+KeyQ`);
      await shell.waitForSelector('.toast:has-text("already used by the system")');
      await shell.click('[aria-label="Shortcut for Zoom in"]');
      await shell.waitForSelector('.shortcut-keys.is-on');
      await shell.keyboard.press(`${held}+Shift+KeyJ`);
      await shell.waitForSelector('.toast:has-text("is already the shortcut of")');
      // a second one of the person's own, then "Reset all": asked first, then every one standard
      await shell.click('[aria-label="Shortcut for Go to anything"]');
      await shell.waitForSelector('.shortcut-keys.is-on');
      await shell.keyboard.press(`${held}+Shift+KeyG`);
      await shell.waitForSelector(`[aria-label="Shortcut for Go to anything"]:has-text("${shownKeys('CmdOrCtrl+Shift+G')}")`);
      await shot('k2-two-of-my-own');
      shell.once('dialog', (d) => d.dismiss());
      await shell.click('button:has-text("Reset all")');
      await new Promise((r) => setTimeout(r, 300));
      assert.deepEqual(
        Object.keys(settingsOf(userData).keys).sort(),
        ['palette', 'toggle-rail'],
        'nothing changes when the person says no',
      );
      assert.deepEqual(errors, []);

      // after a restart the person's own are still there; then reset all, said yes to
      await close(app);
      ({ app, shell } = await launch({ userData, env: at.env({ ORKOSI_DESKTOP_ORIGIN: standIn.origin }) }));
      await shell.waitForSelector('.shortcuts-card');
      assert.equal(await shell.innerText('[aria-label="Shortcut for Go to anything"]'), shownKeys('CmdOrCtrl+Shift+G'));
      assert.deepEqual(
        (await menu('Build')).find(([label]) => label === 'Go to anything…'),
        ['Go to anything…', 'CmdOrCtrl+Shift+G'],
      );
      shell.once('dialog', (d) => d.accept());
      await shell.click('button:has-text("Reset all")');
      await shell.waitForSelector('.toast:has-text("Every shortcut is the standard one again.")');
      assert.equal(await shell.innerText('[aria-label="Shortcut for Go to anything"]'), shownKeys('CmdOrCtrl+K'));
      assert.equal(await shell.locator('button:has-text("Reset all")').count(), 0, 'nothing to reset: the button is gone');
      assert.deepEqual(settingsOf(userData).keys, {});
      await shot('k3-all-standard-again');
    } catch (err) {
      if (shots) {
        await shot('shortcuts-failed').catch(() => {});
        fs.writeFileSync(
          path.join(shots, 'shortcuts-failed.txt'),
          await shell.evaluate(() => document.body.innerText).catch(() => 'no page'),
        );
      }
      throw err;
    } finally {
      await close(app);
      await standIn.close();
      await hostGone(userData);
      fs.rmSync(at.dir, { recursive: true, force: true });
    }
  },
);
