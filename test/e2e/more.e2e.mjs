/**
 * more.e2e.mjs — in the real app: one of the other coding tools, started on a message that is typed into its
 * terminal; a command of the project kept and run; what was said in an earlier conversation found by its words
 * from any folder; how much the tools were used, counted from their own records; and all the work at a glance.
 * The coding tools are stand-ins (scripts named `claude` and `amp`), so the run spends nobody's subscription.
 *
 *   node --test test/e2e/more.e2e.mjs          SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

const OLDER = '0f2a9c1e-5b7d-4e3a-9f10-aa11bb22cc01';
const NEWER = '0f2a9c1e-5b7d-4e3a-9f10-aa11bb22cc02';

// a tool that takes no first message when it starts: it says it is there, then repeats what is typed to it
const FAKE_AMP = `#!/bin/sh
echo "AMP STAND-IN started with $# arguments"
while IFS= read -r line; do echo "AMP GOT: $line"; done
`;
const FAKE_CLAUDE = `#!/bin/sh
echo "9.9.9 (stand-in)"
`;

const LINEAR_KEY = `lin_api_${'ab12'.repeat(8)}`;

/** A stand-in for Linear on this computer: it knows one key, one person and the issues assigned to them. */
function startLinear() {
  const asked = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (piece) => (body += piece));
    req.on('end', () => {
      const query = JSON.parse(body || '{}').query || '';
      asked.push([req.headers.authorization, query.includes('assignedIssues') ? 'issues' : 'who']);
      const send = (status, value) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(value));
      };
      if (req.headers.authorization !== LINEAR_KEY) return send(401, { errors: [{ message: 'Authentication required' }] });
      if (!query.includes('assignedIssues')) return send(200, { data: { viewer: { name: 'Ana Silva' } } });
      return send(200, {
        data: {
          viewer: {
            assignedIssues: {
              nodes: [
                {
                  identifier: 'ENG-12',
                  title: 'Opening hours on the contact page',
                  url: 'https://linear.app/acme/issue/ENG-12/opening-hours',
                  branchName: 'ana/eng-12-opening-hours',
                  description: 'Show them **under** the address.',
                  state: { name: 'In Progress' },
                },
                {
                  identifier: 'ENG-13',
                  title: 'A darker footer',
                  url: null,
                  branchName: 'ana/eng-13-a-darker-footer',
                  description: '',
                  state: { name: 'Todo' },
                },
              ],
            },
          },
        },
      });
    });
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({ url: `http://127.0.0.1:${server.address().port}/graphql`, asked, close: () => new Promise((done) => server.close(done)) }),
    ),
  );
}

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
let n = 0;
const said = (role, content, at, more = {}) =>
  `${JSON.stringify({ type: role, uuid: `u-${(n += 1)}`, timestamp: at, message: { role, content, ...more } })}\n`;
const digits = (text) => text.replace(/\D/g, '');

test('another coding tool, a kept command, a find in earlier conversations, usage and the board', { timeout: 180000 }, async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'my-site', scripts: { dev: 'vite', test: 'node --test' } }));
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');

  // what Claude Code left on the computer: two conversations of this folder (with what each answer used), one of another
  const home = path.join(dir, 'claude-home');
  const projects = path.join(home, 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(projects, { recursive: true });
  const now = new Date();
  const earlier = new Date(now.getTime() - 3 * 3600 * 1000);
  const used = (id, usage) => ({ id, model: 'claude-stand-in', usage });
  const older = path.join(projects, `${OLDER}.jsonl`);
  fs.writeFileSync(
    older,
    said('user', 'Add the opening hours to the contact page', now.toISOString()) +
      said(
        'assistant',
        [{ type: 'text', text: 'The opening hours are on the contact page now, under the address.' }],
        now.toISOString(),
        used('msg_1', { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: 800, cache_read_input_tokens: 50000 }),
      ) +
      `${JSON.stringify({ type: 'ai-title', aiTitle: 'Opening hours' })}\n`,
  );
  fs.utimesSync(older, earlier, earlier);
  fs.writeFileSync(
    path.join(projects, `${NEWER}.jsonl`),
    said('user', 'Make the footer darker', now.toISOString()) +
      said(
        'assistant',
        [{ type: 'text', text: 'The footer is darker now.' }],
        now.toISOString(),
        used('msg_2', { input_tokens: 0, output_tokens: 40, cache_read_input_tokens: 6000 }),
      ) +
      `${JSON.stringify({ type: 'ai-title', aiTitle: 'A darker footer' })}\n`,
  );
  const elsewhere = path.join(home, 'projects', '-another-folder');
  fs.mkdirSync(elsewhere);
  fs.writeFileSync(
    path.join(elsewhere, `${OLDER.replace(/01$/, '09')}.jsonl`),
    said('user', 'The opening hours of another folder', now.toISOString()),
  );

  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), FAKE_CLAUDE, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'amp'), FAKE_AMP, { mode: 0o755 });

  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const linear = await startLinear();
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
      ORKOSI_DESKTOP_CLAUDE_HOME: home,
      ORKOSI_DESKTOP_CODEX_HOME: path.join(dir, 'codex-home'),
      ORKOSI_DESKTOP_LINEAR_URL: linear.url,
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) });
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
  }, repo);
  const menu = (label) =>
    app.evaluate(({ Menu }, wanted) => {
      const build = Menu.getApplicationMenu().items.find((item) => item.label === 'Build');
      build.submenu.items.find((item) => item.label === wanted).click();
    }, label);
  const onScreens = (words) =>
    shell.evaluate((w) => window.orkosiScreens().filter((text) => text.replace(/\s+/g, '').includes(w.replace(/\s+/g, ''))).length, words);
  const gone = () => shell.waitForSelector('[role=dialog]', { state: 'detached' });

  try {
    await shell.click('button[aria-label="Build"]');
    await shell.click('text=Open a folder without connecting');
    await shell.waitForSelector('.ws');

    // Settings: a tool of the longer list is shown like the others once it is on the computer; the rest are named
    await shell.click('button[aria-label="App settings"]');
    await shell.waitForSelector('.tool:has-text("Amp")');
    const others = await shell.innerText('[aria-label="Other coding tools"]');
    assert.match(others, /GitHub Copilot CLI, Grok, Aider, Goose/);
    assert.ok(!/\bAmp\b/.test(others), 'a tool that is here is not in the list of those that are not');
    await shot('60-more-tools');

    // Linear: a key it does not accept is not kept; the right one connects, and is in no file as it was written
    await shell.fill('[aria-label="Linear key"]', `lin_api_${'zz99'.repeat(8)}`);
    await shell.click('[aria-label="Linear"] button:has-text("Connect")');
    await shell.waitForSelector('.toast:has-text("Linear does not accept this key")');
    await shell.locator('.toast:has-text("Linear does not accept this key") .toast-close').click();
    await shell.fill('[aria-label="Linear key"]', LINEAR_KEY);
    await shell.click('[aria-label="Linear"] button:has-text("Connect")');
    await shell.waitForSelector('[aria-label="Linear"]:has-text("Connected as Ana Silva")');
    assert.equal(await shell.isVisible('[aria-label="Linear key"]'), false);
    assert.ok(!fs.readFileSync(path.join(userData, 'settings.json'), 'utf8').includes(LINEAR_KEY), 'the key is not among the settings');
    await shot('60a-linear-connected');
    await shell.click('button[aria-label="Build"]');

    // started on a message it cannot be given as it starts: typed into its terminal once it is there
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1024, 600));
    await shell.click('.ws:visible [aria-label="On a schedule"]');
    await shell.fill('.dialog textarea', 'Write the footer of the site');
    await shell.selectOption('.dialog [aria-label="Coding tool"]', 'amp');
    await shell.locator('.dialog button[type=submit]').scrollIntoViewIfNeeded();
    await shot('schedule-actions');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForSelector('.dialog .sched');
    await shot('schedule-small');
    await shell.click('.dialog .sched button:has-text("Run now")');
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('AMP GOT: Write the footer of the site')), null, {
      timeout: 30000,
    });
    assert.equal(await onScreens('AMP STAND-IN started with 0 arguments'), 1, 'the message is not an argument of this tool');
    if (await shell.isVisible('[role=dialog]')) await shell.keyboard.press('Escape');
    await gone();
    await shot('61-typed-into-its-terminal');

    // the commands of the project: its own scripts are offered, one of the person's is kept, run, and found by name
    await shell.click('.ws:visible [aria-label="Commands"]');
    await shell.waitForSelector('[aria-label="Scripts of the project"]');
    assert.deepEqual(await shell.$$eval('[aria-label="Scripts of the project"] .mono', (els) => els.map((el) => el.textContent)), [
      'npm run dev',
      'npm run test',
    ]);
    assert.equal(await shell.isDisabled('.command-form button[type=submit]'), true);
    await shell.fill('[aria-label="Name of the command"]', 'Say hello');
    const greeting = process.platform === 'win32' ? 'echo HELLO-^42' : 'echo HELLO-$((40+2))';
    await shell.fill('[aria-label="The command"]', greeting);
    await shell.click('.command-form button[type=submit]');
    await shell.waitForSelector('[aria-label="Kept commands"] .command:has-text("Say hello")');
    await shot('62-commands');
    await shell.click('button[aria-label="Run Say hello"]');
    await gone();
    await shell.waitForFunction(() => window.orkosiScreens().some((text) => text.includes('HELLO-42')), null, { timeout: 20000 });
    await shell.waitForSelector('.tab:has-text("Say hello")');
    await menu('Go to anything…');
    await shell.fill('.palette-input', 'hello');
    assert.match(await shell.innerText('.palette-item.is-at'), /Say hello[\s\S]*Run/);
    await shell.keyboard.press('Enter');
    await shell.waitForFunction(() => window.orkosiScreens().filter((text) => text.includes('HELLO-42')).length === 2, null, {
      timeout: 20000,
    });
    const kept = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).commands;
    assert.deepEqual(
      Object.entries(kept).map(([project, list]) => [project, list.map((c) => [c.name, c.line])]),
      [[repo, [['Say hello', greeting]]]],
    );
    // the window names a command; it never sends a line to run
    const refused = await shell.evaluate(async () => {
      const ws = (await window.desktop.invoke('ws:list')).value[0].id;
      const answer = await window.desktop.invoke('term:run', { workspaceId: ws, id: 'not-kept', line: 'echo NEVER' });
      return answer.ok ? 'ran' : answer.error.message;
    });
    assert.match(refused, /no longer there/);

    // what was said, found by its words: both finds are of the older conversation, none of a folder the app does not have
    await shell.click('.rail [aria-label="Find in earlier conversations"]');
    await shell.fill('[aria-label="Words that were said"]', 'opening hours');
    await shell.waitForSelector('.find');
    assert.deepEqual(
      await shell.$$eval('.find', (els) => els.map((el) => [...el.querySelectorAll(':scope > span')].map((s) => s.textContent.trim()))),
      [
        ['Opening hours', 'You: Add the opening hours to the contact page', 'my-site · Claude Code · 3 h ago'],
        [
          'Opening hours',
          'Claude Code: The opening hours are on the contact page now, under the address.',
          'my-site · Claude Code · 3 h ago',
        ],
      ],
    );
    assert.deepEqual(await shell.$$eval('.find:first-child mark', (els) => els.map((el) => el.textContent)), ['opening', 'hours']);
    await shot('63-found-by-its-words');
    await shell.fill('[aria-label="Words that were said"]', 'nobody said this');
    await shell.waitForSelector('.finds:has-text("Nobody said that in the 2 conversations")');
    await shell.fill('[aria-label="Words that were said"]', 'under the address');
    await shell.click('.find');
    // the folder opens on that conversation, though it is not its newest
    await shell.waitForSelector('.session.is-on:has-text("Opening hours")');
    await shell.waitForSelector('.sessions-read .chat-msg.is-assistant:has-text("under the address")');
    assert.equal((await shell.$$('.session')).length, 2);
    await shot('64-opened-from-a-find');
    await shell.click('[role=dialog] button:has-text("Close")');
    await gone();

    // what was used today stands at the foot of the left bar, per tool with its mark: sent and answered, counted
    // from the tool's own records (1,200 sent + 800 kept + 340 answered), and it opens the whole count
    await shell.waitForSelector('.rail .used-strip .used-tool[data-tool="claude"]');
    // (today is read from the records written today: in a run before three in the morning the older one was last
    // written yesterday, and today holds the 40 of the newer one alone)
    const bothToday = earlier.toDateString() === now.toDateString();
    assert.match(await shell.textContent('.rail .used-strip .used-tool[data-tool="claude"]'), bothToday ? /^2[.,]3\s?\S+$/ : /^40$/);
    assert.equal(await shell.locator('.rail .used-strip .tool-icon').count(), 1);
    await shot('64-used-today');
    const sessionDir = path.join(dir, 'codex-home', 'sessions', ...now.toISOString().slice(0, 10).split('-'));
    fs.mkdirSync(sessionDir, { recursive: true });
    const record = (age) =>
      fs.writeFileSync(
        path.join(sessionDir, 'rollout-test.jsonl'),
        JSON.stringify({
          type: 'event_msg',
          timestamp: new Date(Date.now() - age).toISOString(),
          payload: {
            type: 'token_count',
            rate_limits: {
              plan_type: 'pro',
              primary: { window_minutes: 300, used_percent: 13, resets_at: Math.floor(Date.now() / 1000) + 7200 },
              secondary: { window_minutes: 10080, used_percent: 34 },
            },
          },
        }) + '\n',
      );
    record(0);
    await shell.locator('.rail .used-strip').press('Enter');
    const panel = shell.getByRole('dialog', { name: 'Provider usage' });
    await panel.getByRole('button', { name: /Codex/ }).press('Space');
    await panel.getByText('13% used').waitFor();
    assert.doesNotMatch(await panel.innerText(), /subscription/i);
    assert.match(await panel.innerText(), /On-demand cost unavailable/);
    await shell.emulateMedia({ colorScheme: 'dark' });
    if (shots) await panel.screenshot({ path: path.join(shots, '64a-provider-dark.png') });
    const screen = await shell.context().newCDPSession(shell);
    await screen.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 760, deviceScaleFactor: 1, mobile: false });
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= 375));
    if (shots) await panel.screenshot({ path: path.join(shots, '64d-narrow.png') });
    await screen.send('Emulation.clearDeviceMetricsOverride');
    await screen.detach();
    await panel.getByRole('button', { name: /Cursor/ }).click();
    await panel.getByText(/Check usage in Cursor/).waitFor();
    await shell.emulateMedia({ colorScheme: 'light' });
    if (shots) await panel.screenshot({ path: path.join(shots, '64b-cursor-light.png') });
    await panel.getByRole('button', { name: /Codex/ }).click();
    record(3600000);
    await panel.getByRole('button', { name: 'Refresh usage' }).click();
    await panel.getByText('Stale · 13% used').waitFor();
    if (shots) await panel.screenshot({ path: path.join(shots, '64c-stale.png') });
    await panel.getByRole('button', { name: 'Manage accounts' }).click();
    await panel.getByRole('heading', { name: 'Accounts of a coding tool' }).waitFor();
    await shell.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    await shell.click('.rail .used-strip');
    await panel.getByRole('button', { name: 'Usage details & history' }).click();
    await shell.waitForSelector('.usage-table[aria-label="In all"] tbody tr');
    await shell.click('[role=dialog] button:has-text("Close")');
    await gone();

    // how much was used: counted from the same records, every answer once
    await menu('How much the coding tools were used…');
    await shell.waitForSelector('.usage-table[aria-label="In all"] tbody tr');
    assert.deepEqual(
      await shell
        .$$eval('.usage-table[aria-label="In all"] tbody tr', (rows) =>
          rows.map((row) => [row.cells[0].textContent, ...[...row.querySelectorAll('td.num')].map((cell) => cell.title)]),
        )
        .then((rows) => rows.map(([tool, ...counts]) => [tool, ...counts.map(digits)])),
      [['Claude Code', '2', '2000', '56000', '340']],
    );
    assert.equal(await shell.textContent('.usage-table[aria-label="By model"] tbody td'), 'claude-stand-in');
    assert.equal((await shell.$$('.usage-table[aria-label="By day"] tbody tr')).length, 1);
    await shot('65-usage');
    await shell.click('[role=dialog] button:has-text("Close")');
    await gone();

    // the skills and the servers the tools have in this folder: read from the tools' own files, never a key of one
    fs.mkdirSync(path.join(home, 'skills', 'review'), { recursive: true });
    fs.writeFileSync(
      path.join(home, 'skills', 'review', 'SKILL.md'),
      '---\nname: review\ndescription: Reads a change before it is sent\n---\n',
    );
    fs.writeFileSync(
      path.join(home, '.claude.json'),
      JSON.stringify({
        mcpServers: { docs: { command: '/usr/local/bin/npx', args: ['-y', 'docs-server', '--key=SECRET'] } },
        projects: {
          [repo]: {
            mcpServers: {
              shop: { type: 'http', url: 'https://mcp.example.com/shop?key=SECRET', headers: { Authorization: 'Bearer SECRET' } },
            },
          },
        },
      }),
    );
    await menu('Skills and servers of the coding tools…');
    await shell.waitForSelector('.usage-table[aria-label="Servers"] tbody tr');
    const rows = (label) =>
      shell.$$eval(`.usage-table[aria-label="${label}"] tbody tr`, (list) =>
        list.map((row) => [...row.cells].map((cell) => cell.textContent)),
      );
    assert.deepEqual(await rows('Skills'), [['review', 'Claude Code', 'Yours, in every folder', 'Reads a change before it is sent']]);
    assert.deepEqual(await rows('Servers'), [
      // (one of this folder can be taken away here; one that is in every folder is changed in the tool itself)
      ['shop', 'Claude Code', 'Yours, for this folder', 'at mcp.example.com', 'Take away'],
      ['docs', 'Claude Code', 'Yours, in every folder', 'the program npx', ''],
    ]);
    assert.equal((await shell.textContent('[role=dialog]')).includes('SECRET'), false);
    await shot('69-skills-and-servers');
    await shell.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).scrollIntoViewIfNeeded();
    await shot('kit-actions');
    await shell.click('[role=dialog] button:has-text("Close")');
    await gone();

    // the commit left to the tool at work: it is asked in its terminal, with what to commit and never to push
    fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n\nOpen every day.\n');
    fs.writeFileSync(path.join(repo, 'notes.txt'), 'not for this commit\n');
    await shell.click('.ws-side [aria-label="Refresh changes"]');
    await shell.click('.ws .ws-actions >> text=Commit');
    await shell.click('.commit-file:has-text("notes.txt") input');
    await shell.click('.dialog >> text=Or have Amp write the commit');
    await gone();
    await shell.waitForFunction(
      () =>
        window
          .orkosiScreens()
          .some((text) => text.replace(/\s+/g, '').includes('AMPGOT:Commitonlythesefiles:README.md,asonecommitonthecurrentbranch.')),
      null,
      { timeout: 20000 },
    );
    assert.equal(await onScreens('Do not push.'), 1);
    assert.equal(git(repo, 'log', '--oneline').split('\n').length, 1, 'the app itself committed nothing');

    // all the work at a glance: the folder stands under what its tool does now, and a press goes to that tool
    await shell.click('.rail [aria-label="All the work at a glance"]');
    await shell.waitForSelector('.board-card:has-text("my-site")');
    assert.match(await shell.innerText('.board-card'), /my-site\s+Folder\s+Amp/);
    const columns = await shell.$$eval('.board-column', (els) =>
      els.map((el) => [el.getAttribute('aria-label'), el.querySelectorAll('.board-card').length]),
    );
    assert.deepEqual(
      columns.map(([words]) => words),
      ['Ask for you', 'Have finished', 'At work', 'At rest'],
    );
    assert.equal(
      columns.reduce((sum, [, cards]) => sum + cards, 0),
      1,
      'a folder stands in one place',
    );
    await shot('66-the-board');
    await shell.click('.board-card:has-text("my-site")');
    await gone();
    await shell.waitForFunction(() => document.querySelector('.tab.is-active')?.textContent.includes('Amp'));

    // a branch started from an issue of Linear: under Linear's own name for it, with what the issue says in the folder
    await shell.click('.ws .ws-actions >> text=New branch');
    await shell.waitForSelector('[aria-label="Linear issues"] .issue');
    assert.deepEqual(
      await shell.$$eval('[aria-label="Linear issues"] .issue', (els) =>
        els.map((el) => [...el.querySelectorAll('span')].map((s) => s.textContent)),
      ),
      [
        ['ENG-12', 'Opening hours on the contact page', 'In Progress'],
        ['ENG-13', 'A darker footer', 'Todo'],
      ],
    );
    await shell.click('[aria-label="Linear issues"] .issue:has-text("ENG-12")');
    assert.equal(await shell.inputValue('.dialog input.mono'), 'ana/eng-12-opening-hours');
    assert.match(
      await shell.textContent('.issue-told'),
      /Work on Linear issue ENG-12 \(Opening hours on the contact page\)\. Read \.orkosi\/ISSUE\.md first/,
    );
    await shot('67-an-issue-of-linear');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'my-site · ana/eng-12-opening-hours');
    const made = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).workspaces.find((w) => w.linear);
    assert.deepEqual(made.linear, {
      id: 'ENG-12',
      title: 'Opening hours on the contact page',
      url: 'https://linear.app/acme/issue/ENG-12/opening-hours',
    });
    assert.match(
      fs.readFileSync(path.join(made.dir, '.orkosi', 'ISSUE.md'), 'utf8'),
      /^# ENG-12: Opening hours on the contact page[\s\S]*Show them \*\*under\*\* the address\./,
    );
    assert.equal(git(made.dir, 'status', '--porcelain'), '');

    // finished folders are removed together: the branch folder nothing was done in is offered, not chosen; the folder
    // the person opened themselves is never one. The folder goes, its branch stays in the repository
    await menu('Clean up finished folders…');
    await shell.waitForSelector('[aria-label="Finished folders"] .cleanup-row');
    assert.deepEqual(
      await shell.$$eval('[aria-label="Finished folders"] .cleanup-row', (els) =>
        els.map((el) => [
          el.querySelector('.task-title').textContent,
          el.querySelector('.task-meta').textContent,
          el.querySelector('input').checked,
        ]),
      ),
      [['my-site · ana/eng-12-opening-hours', 'Nothing was changed in it', false]],
    );
    assert.equal(await shell.isDisabled('.dialog button[type=submit]'), true);
    await shell.click('[aria-label="Finished folders"] .cleanup-row input');
    await shot('68-finished-folders');
    await shell.click('.dialog button:has-text("Remove 1 folder")');
    await shell.waitForSelector('.toast:has-text("1 folder was removed. Their branches are still in the repository.")');
    await gone();
    await shell.waitForFunction(() => !document.querySelector('.ws .bar-title')?.textContent.includes('eng-12'));
    assert.equal(fs.existsSync(made.dir), false);
    assert.match(git(repo, 'branch', '--list', 'ana/eng-12-opening-hours'), /ana\/eng-12-opening-hours/);
    assert.equal(fs.existsSync(path.join(repo, '.git')), true);

    // disconnected: the key is gone from this computer and the issues are no longer asked for
    await shell.click('button[aria-label="App settings"]');
    await shell.click('[aria-label="Linear"] button:has-text("Disconnect")');
    await shell.waitForSelector('[aria-label="Linear key"]');
    const calls = linear.asked.length;
    const after = await shell.evaluate(async () => (await window.desktop.invoke('linear:issues')).value);
    assert.deepEqual([after, linear.asked.length], [{ connected: false, issues: [] }, calls]);
    assert.ok(
      linear.asked.every(([key]) => key === LINEAR_KEY || key === `lin_api_${'zz99'.repeat(8)}`),
      'a key goes as it is, without Bearer',
    );

    assert.deepEqual(errors, []);
  } catch (err) {
    if (shots) {
      await shot('more-failed').catch(() => {});
      const seen = await shell
        .evaluate(() => `${document.body.innerText}\n----\n${window.orkosiScreens().join('\n')}`)
        .catch(() => 'no page');
      fs.writeFileSync(path.join(shots, 'more-failed.txt'), seen);
    }
    throw err;
  } finally {
    await close(app);
    await standIn.close();
    await linear.close();
    await hostGone(userData);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
