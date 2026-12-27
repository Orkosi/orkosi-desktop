/**
 * remote.e2e.mjs — a folder on another computer, in the real app: found through `ssh`, kept in the list, and its
 * terminals and coding tools run there. The other computer is this one with its home moved (a stand-in `ssh` that
 * drops its options and runs the rest with sh), so the run needs no network and spends nobody's subscription.
 *
 *   node --test test/e2e/remote.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch, close, hostGone, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { remotePath } from '../fixtures/posix-host.cjs';
import { remoteEnvironment } from './remote-fixture.mjs';

// (asked to carry a port, it does: a small program passes what comes to the port here on to the port "there")
const fakeSsh = (home, log, relay) => `#!/bin/sh
carry=
while [ $# -gt 0 ]; do case "$1" in -o) shift 2;; -t|-N) shift;; -L) carry="$2"; shift 2;; *) break;; esac; done
host="$1"; shift
echo "$host" >> "${log}"
if [ -n "$carry" ]; then
  # The host:port pairs are a forwarding rule, not a path list for Git Bash to translate.
  export MSYS2_ARG_CONV_EXCL=127.0.0.1:
  exec "${remotePath(process.execPath)}" "${relay}" "$carry"
fi
if [ "$host" = "locked" ]; then echo "locked: Permission denied (publickey)." >&2; exit 255; fi
${remoteEnvironment(home)}
exec /bin/sh -c "$*"
`;
const FAKE_TOOL = `#!/bin/sh
echo "REMOTE CLAUDE in $(pwd) with $# arguments: $*"
while IFS= read -r line; do echo "REMOTE GOT: $line"; done
`;

test('a folder on another computer: found through ssh, its terminals and its coding tool run there', { timeout: 180000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  // the other computer: a home with a repository in it and one coding tool on its PATH
  const home = path.join(dir, 'their-home');
  const site = path.join(home, 'code', 'site');
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  fs.mkdirSync(site, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: site });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'ana@example.test');
  git('config', 'user.name', 'Ana');
  fs.writeFileSync(path.join(site, 'index.html'), '<h1>Open</h1>\n<p>9 to 5</p>\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'the site');
  fs.writeFileSync(path.join(home, 'bin', 'claude'), FAKE_TOOL, { mode: 0o755 });
  // this computer: ssh, and a config that names one host
  const bin = path.join(dir, 'bin');
  const log = path.join(dir, 'ssh.log');
  fs.mkdirSync(bin);
  const relay = path.join(dir, 'relay.js');
  fs.writeFileSync(
    relay,
    `const net = require('net');
const rule = process.argv[2];
if (!/^127[.]0[.]0[.]1:[0-9]+:127[.]0[.]0[.]1:[0-9]+$/.test(rule)) throw new Error('Invalid SSH forwarding rule');
const [, here, , there] = rule.split(':').map(Number);
const listening = net.createServer((from) => {
  const to = net.connect(there, '127.0.0.1');
  from.pipe(to).pipe(from);
  for (const s of [from, to]) s.on('error', () => {});
});
// A new SSH connection may still be authenticating when the person opens the preview.
setTimeout(() => listening.listen(here, '127.0.0.1', () => console.log('Forward listening: ' + rule)), 1250);
`,
  );
  fs.writeFileSync(path.join(bin, 'ssh'), fakeSsh(home, remotePath(log), remotePath(relay)), { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'ssh-config'), 'Host dev\n  HostName 10.0.0.4\nHost *\n  User me\n');

  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin'].join(path.delimiter),
      ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'claude-home'),
      ORKOSI_DESKTOP_CODEX_HOME: path.join(dir, 'codex-home'),
      ORKOSI_DESKTOP_SSH_CONFIG: path.join(dir, 'ssh-config'),
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  const flat = (text) => text.replace(/\s+/g, '');
  const onScreen = (words, timeout = 30000) =>
    shell.waitForFunction((w) => window.orkosiScreens().some((text) => text.replace(/\s+/g, '').includes(w)), flat(words), { timeout });

  try {
    await shell.click('button[aria-label="Build"]');
    await shell.click('.rail [aria-label="A folder on another computer"]');
    await shell.waitForSelector('#remote-hosts option', { state: 'attached' });
    assert.deepEqual(await shell.$$eval('#remote-hosts option', (els) => els.map((el) => el.value)), ['dev']);
    const openFolder = shell.locator('.dialog:has(#remote-hosts) button[type=submit]');
    assert.equal(await openFolder.isDisabled(), true);

    // a computer ssh cannot sign in to without asking: said, and nothing is kept
    await shell.fill('[aria-label="The other computer"]', 'locked');
    await openFolder.click();
    await shell.waitForSelector('.toast:has-text("ssh could not reach locked without asking for something")');
    // a name that would be an option of ssh never reaches it
    await shell.fill('[aria-label="The other computer"]', '-oProxyCommand=touch never');
    await openFolder.click();
    await shell.waitForSelector('.toast:has-text("Name the other computer as ssh knows it")');

    // the folder, named from the home there: found, and kept under where that computer says it is
    await shell.fill('[aria-label="The other computer"]', 'dev');
    await shell.fill('[aria-label="The folder there"]', '~/code/site');
    await shot('70-a-folder-on-another-computer');
    await openFolder.click();
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'site on dev');
    assert.equal(await shell.textContent('.ws .ws-head .task-meta'), `dev:${remotePath(site)} · main`);
    assert.equal(await shell.textContent('.rail .ws-row.is-active .task-meta'), 'On another computer');
    assert.match(await shell.innerText('[aria-label="On another computer"]'), /Coding tools found there: Claude Code\./);
    await shell.waitForSelector('[aria-label="On another computer"]:has-text("Nothing changed since the last commit.")');
    // what belongs to a folder of this computer is not offered for it
    for (const gone of [
      '.ws .ws-actions >> text=Commit',
      '.ws .ws-actions >> text=New branch',
      '.ws [aria-label="Earlier conversations"]',
    ]) {
      assert.equal(await shell.isVisible(gone), false, gone);
    }

    // the other computer is listed beside this one in the status line, and says how busy it is (one read through ssh)
    await shell.waitForSelector('.status-bar [aria-label="Computers"]:has-text("1")');
    await shell.click('.status-bar [aria-label="Computers"]');
    const there = '.computers .computer[aria-label="dev"]';
    await shell.waitForSelector(`${there}:has-text("Through ssh")`);
    await shell.waitForFunction(
      (sel) => /LOAD\s+\d+%\s+\d+ cores?[\s\S]*MEMORY\s+\d+%/i.test(document.querySelector(sel)?.innerText || ''),
      there,
      {
        timeout: 20000,
      },
    );
    await shot('70-b-both-computers');
    await shell.keyboard.press('Escape');
    await shell.waitForSelector('.computers', { state: 'detached' });

    // its coding tool runs there, in the folder; what is typed reaches it
    await shell.click('.ws button:has-text("Start Claude Code")');
    await onScreen(`REMOTE CLAUDE in ${remotePath(site)} with 0 arguments`);
    await shell.keyboard.type('hello there\n');
    await onScreen('REMOTE GOT: hello there');
    assert.equal(await shell.textContent('.tab.is-active .tab-words'), 'Claude Code');
    await shot('71-its-tool-runs-there');

    // a plain terminal is the person's shell there: in the folder, with the home of that computer
    await shell.click('.ws [aria-label="New terminal"]');
    await shell.waitForFunction(() => document.querySelectorAll('.ws .tab').length === 2);
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => /\$\s*$/.test(text)), null, { timeout: 30000 });
    await shell.keyboard.type('echo "AT $(pwd) HOME $HOME"; echo http://localhost:4321/\n');
    await onScreen(`AT ${remotePath(site)} HOME ${remotePath(home)}`);
    await onScreen('http://localhost:4321/');
    // an address it prints is of that computer: no preview of this computer's is offered for it
    await shell.waitForTimeout(600);
    assert.equal(await shell.isVisible('.ws [aria-label="Preview"]'), false);

    // started on a message (a schedule run now): the message reaches the tool whole, whatever is in it
    await shell.click('.ws:visible [aria-label="On a schedule"]');
    await shell.fill('.dialog textarea', "Say which pages don't have a `title`; $HOME");
    await shell.click('.dialog button[type=submit]');
    await shell.waitForSelector('.dialog .sched');
    await shell.click('.dialog .sched button:has-text("Run now")');
    await onScreen("with 2 arguments: -- Say which pages don't have a `title`; $HOME");
    if (await shell.isVisible('[role=dialog]')) await shell.keyboard.press('Escape');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    await shot('72-started-on-a-message');

    // a command kept for this folder runs there, read by the person's own shell in the folder, never on this computer
    await shell.click('.ws:visible [aria-label="Commands"]');
    await shell.waitForSelector('.command-form');
    assert.equal(await shell.isVisible('[aria-label="Scripts of the project"]'), false, 'its package.json is not on this computer');
    await shell.fill('[aria-label="Name of the command"]', 'Where');
    await shell.fill('[aria-label="The command"]', `echo "KEPT RAN in $(pwd) of $HOME with it's quote"`);
    await shell.click('.command-form button[type=submit]');
    await shell.click('button[aria-label="Run Where"]');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    await onScreen(`KEPT RAN in ${remotePath(site)} of ${remotePath(home)} with it's quote`);
    await shell.waitForSelector('.tab:has-text("Where")');

    // a tool the app was not told is there is not started
    const refused = await shell.evaluate(async () => {
      const ws = (await window.desktop.invoke('ws:list')).value[0].id;
      const answer = await window.desktop.invoke('term:start', { workspaceId: ws, kind: 'agent', agent: 'codex' });
      return answer.ok ? 'started' : answer.error.message;
    });
    assert.equal(refused, 'Codex was not found on dev.');

    // installed there since: found when the folder is looked at again
    fs.writeFileSync(path.join(home, 'bin', 'amp'), FAKE_TOOL, { mode: 0o755 });
    fs.writeFileSync(path.join(site, 'index.html'), '<h1>Open</h1>\n<p>9 to 6</p>\n<p>Closed on Sundays</p>\n');
    fs.writeFileSync(path.join(site, 'new page.html'), '<h1>Find us</h1>\n');
    await shell.click('[aria-label="On another computer"] [aria-label="Look again"]');
    await shell.waitForSelector('[aria-label="On another computer"]:has-text("Coding tools found there: Claude Code, Amp.")');

    // what changed there is listed as git there says it, and one file's change is read through the same ssh
    await shell.waitForFunction(() => document.querySelectorAll('[aria-label="What changed there"] .file').length === 2);
    assert.deepEqual(
      await shell.$$eval('[aria-label="What changed there"] .file', (els) => els.map((el) => el.innerText.replace(/\s+/g, ' ').trim())),
      ['M index.html Changed', 'A new page.html New'],
    );
    await shell.click('[aria-label="What changed there"] .file:has-text("index.html")');
    await shell.waitForSelector('[aria-label="The change"] .rd-add');
    assert.deepEqual(await shell.$$eval('[aria-label="The change"] .rd-del', (els) => els.map((el) => el.textContent.trim())), [
      '-<p>9 to 5</p>',
    ]);
    assert.deepEqual(await shell.$$eval('[aria-label="The change"] .rd-add', (els) => els.map((el) => el.textContent.trim())), [
      '+<p>9 to 6</p>',
      '+<p>Closed on Sundays</p>',
    ]);
    await shot('73-what-changed-there');
    await shell.click('.dialog button:has-text("Close")');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    // a file git there does not know yet is shown whole
    await shell.click('[aria-label="What changed there"] .file:has-text("new page.html")');
    await shell.waitForSelector('[aria-label="The change"] .rd-add:has-text("+<h1>Find us</h1>")');
    await shell.keyboard.press('Escape');
    await shell.waitForSelector('[role=dialog]', { state: 'detached' });
    // a file that was never in the list is not asked for
    const outside = await shell.evaluate(async () => {
      const ws = (await window.desktop.invoke('ws:list')).value[0].id;
      const answer = await window.desktop.invoke('remote:diff', ws, '../../bin/claude');
      return answer.ok ? 'shown' : answer.error.message;
    });
    assert.equal(outside, 'That file is not in the list any more: look again.');

    // a file there is found by its name, opened in the editor, changed and saved: read and written through ssh
    await shell.fill('[aria-label="Find a file there"]', 'INDEX');
    await shell.waitForSelector('[aria-label="Files there"] .file:has-text("index.html")');
    assert.equal(await shell.locator('[aria-label="Files there"] .file').count(), 1);
    await shell.click('[aria-label="Files there"] .file:has-text("index.html")');
    await shell.waitForFunction(() => document.querySelector('.file-pane .cm-content')?.textContent.includes('Closed on Sundays'));
    // (the line a terminal there added is in no commit: the change can be taken back from here too)
    await shell.waitForSelector('.file-pane button:has-text("Take the changes back")');
    const before = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
    await shell.click('.file-pane .cm-line:has-text("Closed on Sundays")');
    await shell.keyboard.press('End');
    await shell.keyboard.type(' and on holidays');
    await shell.waitForSelector('.file-pane .chip-warn');
    await shot('76-a-file-there-in-the-editor');
    await shell.click('.file-pane button:has-text("Save")');
    await shell.waitForSelector('.file-pane .chip-warn', { state: 'detached' });
    assert.equal(
      fs.readFileSync(path.join(site, 'index.html'), 'utf8'),
      before.replace('<p>Closed on Sundays</p>', '<p>Closed on Sundays</p> and on holidays'),
    );
    await shell.click('.file-pane button[aria-label="Close the file"]');
    await shell.waitForSelector('.file-pane', { state: 'detached' });

    // words are looked for in the files there (what git there knows and what is new), and a line found opens its file
    await shell.fill('[aria-label="Find a file there"]', 'on HOLIDAYS');
    await shell.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
    assert.equal(await shell.inputValue('[aria-label="Find a file there"]'), 'on HOLIDAYS');
    assert.equal(await shell.evaluate(() => window.orkosiScreens().some((text) => text.includes('on HOLIDAYS'))), false);
    await shell.waitForSelector('[aria-label="Lines found there"] .hit:has-text("index.html")');
    assert.match(await shell.innerText('[aria-label="Lines found there"]'), /index\.html:\d+\s+<p>Closed on Sundays<\/p> and on holidays/);
    assert.equal(await shell.locator('[aria-label="Lines found there"] .hit').count(), 1);
    await shell.fill('[aria-label="Find a file there"]', 'no such words anywhere');
    await shell.waitForSelector('text=No line there holds that.');
    await shell.fill('[aria-label="Find a file there"]', 'Find us');
    await shell.click('[aria-label="Lines found there"] .hit:has-text("new page.html")');
    await shell.waitForFunction(() => document.querySelector('.file-pane .cm-content')?.textContent.includes('Find us'));
    // a file that is in no commit is removed there, asked first; a changed one returns to its last commit
    shell.once('dialog', (asked) => {
      assert.match(asked.message(), /Remove new page\.html\? It is in no commit/);
      asked.accept();
    });
    await shell.click('.file-pane button:has-text("Remove the file")');
    await shell.waitForSelector('.file-pane', { state: 'detached' });
    assert.equal(fs.existsSync(path.join(site, 'new page.html')), false);
    await shell.fill('[aria-label="Find a file there"]', 'index');
    await shell.click('[aria-label="Files there"] .file:has-text("index.html")');
    await shell.waitForFunction(() => document.querySelector('.file-pane .cm-content')?.textContent.includes('and on holidays'));
    shell.once('dialog', (asked) => asked.accept());
    await shell.click('.file-pane button:has-text("Take the changes back")');
    await shell.waitForFunction(() => !document.querySelector('.file-pane .cm-content')?.textContent.includes('Closed on Sundays'));
    assert.equal(fs.readFileSync(path.join(site, 'index.html'), 'utf8'), '<h1>Open</h1>\n<p>9 to 5</p>\n');
    assert.equal(await shell.isVisible('.file-pane button:has-text("Take the changes back")'), false, 'nothing left to take back');
    // only a file of the folder, however it is asked
    const taken = await shell.evaluate(async () => {
      const ws = (await window.desktop.invoke('ws:list')).value[0].id;
      const answer = await window.desktop.invoke('file:discard', { id: ws, path: '../../bin/claude' });
      return answer.ok ? 'taken' : answer.error.message;
    });
    assert.equal(taken, 'That is not a file of the folder.');
    await shell.click('.file-pane button[aria-label="Close the file"]');
    await shell.waitForSelector('.file-pane', { state: 'detached' });
    await shell.fill('[aria-label="Find a file there"]', '');

    // a site that runs there is brought here: ssh carries its port in a terminal of its own, and the preview opens it
    const their = http.createServer((req, res) => {
      res.setHeader('content-type', 'text/html');
      res.end('<title>Their site</title><h1>Served over there</h1>');
    });
    await new Promise((resolve) => their.listen(0, '127.0.0.1', resolve));
    try {
      const there = their.address().port;
      assert.equal(await shell.isDisabled('.port-bring button'), true, 'nothing to bring until a port is named');
      await shell.fill('[aria-label="A port of that computer"]', `${there}`);
      await shell.click('.port-bring button');
      await shell.waitForSelector(`.tab:has-text("Port ${there}")`);
      await shell.waitForSelector(`[aria-label="Ports brought here"] .port-row:has-text("port ${there} there")`);
      const here = Number(/localhost:(\d+)/.exec(await shell.innerText('[aria-label="Ports brought here"] .port-row'))[1]);
      assert.notEqual(here, there);
      await shot('74-a-port-brought-here');
      // asked for again, it is the one that is here already
      await shell.fill('[aria-label="A port of that computer"]', `${there}`);
      await shell.click('.port-bring button');
      await shell.waitForFunction(() => document.querySelector('[aria-label="A port of that computer"]').value === '');
      assert.equal(await shell.locator('[aria-label="Ports brought here"] .port-row').count(), 1);
      // Open immediately, even though the relay may still be starting. The page must appear without a manual reload.
      const opened = app.waitForEvent('window');
      await shell.click('[aria-label="Ports brought here"] .port-open');
      const preview = await opened;
      await preview.waitForSelector('h1:has-text("Served over there")');
      assert.equal(new URL(preview.url()).port, `${here}`, 'the page is read through the port here');
      await preview.close();
      // closing its terminal ends it
      await shell.click(`.tab:has-text("Port ${there}") .tab-x`);
      await shell.waitForSelector('[aria-label="Ports brought here"]', { state: 'detached' });
    } finally {
      their.close();
    }

    // a program that listens in the folder there is found, so its port need not be known: one press brings it here
    const served = spawn(
      process.execPath,
      [
        '-e',
        `const s = require('http').createServer((q, r) => r.end('<h1>Found there</h1>')); s.listen(0, '127.0.0.1', () => console.log(s.address().port));`,
      ],
      { cwd: site, stdio: ['ignore', 'pipe', 'inherit'] },
    );
    try {
      const found = Number(String((await once(served.stdout, 'data'))[0]).trim());
      if (process.platform === 'win32') fs.writeFileSync(path.join(home, 'server-cwd'), `p${served.pid}\nn${remotePath(site)}\n`);
      await shell.click('[aria-label="On another computer"] [aria-label="Look again"]');
      await shell.waitForSelector(`[aria-label="Ports that listen there"] .port-row:has-text("port ${found}")`, { timeout: 20000 });
      assert.equal(await shell.locator('[aria-label="Ports that listen there"] .port-row').count(), 1, 'only the programs of that folder');
      await shot('75-ports-found-there');
      await shell.click(`[aria-label="Bring port ${found} here"]`);
      await shell.waitForSelector(`[aria-label="Ports brought here"] .port-row:has-text("port ${found} there")`);
      const local = Number(/localhost:(\d+)/.exec(await shell.innerText('[aria-label="Ports brought here"] .port-row'))[1]);
      await onScreen(`Forward listening: 127.0.0.1:${local}:127.0.0.1:${found}`);
      // once here it is no longer offered
      await shell.waitForSelector('[aria-label="Ports that listen there"]', { state: 'detached' });
      await shell.click(`.tab:has-text("Port ${found}") .tab-x`);
      await shell.waitForSelector('[aria-label="Ports brought here"]', { state: 'detached' });
    } finally {
      served.kill();
    }

    // forgotten: its place on this computer goes, and nothing on the other computer is touched
    const kept = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).workspaces[0];
    assert.deepEqual(kept.remote, { host: 'dev', dir: remotePath(site), branch: 'main', tools: ['claude', 'amp'] });
    assert.deepEqual(fs.readdirSync(kept.dir), []);
    await shell.click('.ws [aria-label="More"]');
    await shell.click('.menu >> text=Remove from this list');
    await shell.waitForSelector('.ws', { state: 'detached' });
    assert.equal(fs.existsSync(kept.dir), false);
    assert.equal(fs.existsSync(path.join(site, '.git')), true);
    assert.deepEqual(
      [...new Set(fs.readFileSync(log, 'utf8').trim().split('\n'))],
      ['locked', 'dev'],
      'ssh was asked for these computers only',
    );

    assert.deepEqual(errors, []);
  } catch (err) {
    if (shots) {
      await shot('remote-failed').catch(() => {});
      const seen = await shell
        .evaluate(() => `${document.body.innerText}\n----\n${window.orkosiScreens().join('\n')}`)
        .catch(() => 'no page');
      fs.writeFileSync(path.join(shots, 'remote-failed.txt'), seen);
    }
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    await hostGone(userData);
    removeFixture(dir);
  }
});
