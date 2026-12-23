'use strict';

/**
 * more.test.js — looking through the tools' own conversation files without Electron: what was said, found by its
 * words in every folder; how much was used, day by day; and the commands a project keeps.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { claudeFolder } = require('../src/main/sessions');
const { searchSessions, hitsIn, wordsOf, around } = require('../src/main/session-search');
const { createUsage, claudeUse, codexUse, dayOf } = require('../src/main/usage');
const { createCommands, scriptsOf, managerOf } = require('../src/main/commands');
const { eachLine } = require('../src/main/lines');
const { createLinear, linearIssuesOf, linearBranchOf, linearMessageOf, linearBriefOf, ENDPOINT } = require('../src/main/linear');
const { createStore } = require('../src/main/store');
const { createGit } = require('../src/main/git');
const { createWorkspaces } = require('../src/main/workspaces');
const { execFileSync } = require('node:child_process');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-more-')));
let n = 0;
const line = (record) => `${JSON.stringify({ uuid: `u-${(n += 1)}`, timestamp: '2026-12-22T10:00:00.000Z', ...record })}\n`;
const person = (content) => line({ type: 'user', message: { role: 'user', content } });
const tool = (text, more = {}) => line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }], ...more } });
const ID = (k) => `0f2a9c1e-5b7d-4e3a-9f10-aa11bb22cc${String(k).padStart(2, '0')}`;
const aged = (file, minutesAgo) => {
  const at = new Date(Date.now() - minutesAgo * 60000);
  fs.utimesSync(file, at, at);
};

test('what was said in earlier conversations is found by its words, in every folder, newest first', async () => {
  const home = tmp();
  const codex = tmp();
  const env = { ORKOSI_DESKTOP_CLAUDE_HOME: home, ORKOSI_DESKTOP_CODEX_HOME: codex };
  const site = path.join(tmp(), 'site');
  const shop = path.join(tmp(), 'shop');
  const unknown = path.join(tmp(), 'not-opened');
  for (const dir of [site, shop, unknown]) fs.mkdirSync(dir);
  const write = (folder, id, text, minutesAgo) => {
    const dir = path.join(home, 'projects', claudeFolder(folder));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${id}.jsonl`), text);
    aged(path.join(dir, `${id}.jsonl`), minutesAgo);
  };
  write(
    site,
    ID(1),
    person('Add the opening hours to the contact page') +
      tool('Done. The Opening Hours are on the contact page now,\nunder the address.') +
      line({ type: 'ai-title', aiTitle: 'Opening hours on the contact page' }) +
      // a tool's command and its result are not what somebody said
      line({
        type: 'assistant',
        message: {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'grep -r "opening hours" .' } }],
        },
      }),
    30,
  );
  write(shop, ID(2), person('Why is the checkout slow?') + tool('The checkout waits for the “hours” table: it has no index.'), 5);
  write(unknown, ID(3), person('opening hours of a folder this app never opened'), 1);
  // a Codex session of the shop, found by the folder its first line names
  const day = new Date();
  const dir = path.join(
    codex,
    'sessions',
    String(day.getFullYear()),
    String(day.getMonth() + 1).padStart(2, '0'),
    String(day.getDate()).padStart(2, '0'),
  );
  fs.mkdirSync(dir, { recursive: true });
  const at = '2026-12-22T09:00:00.000Z';
  fs.writeFileSync(
    path.join(dir, 'rollout-2026-12-22T09-00-00-aaaa.jsonl'),
    `${JSON.stringify({ timestamp: at, type: 'session_meta', payload: { id: ID(4), cwd: shop } })}\n` +
      `${JSON.stringify({ timestamp: at, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Show the opening hours in the footer' }] } })}\n`,
  );
  const folders = [
    { id: 'w-site', dir: site },
    { id: 'w-shop', dir: shop },
  ];
  const look = (query, more = {}) => searchSessions({ folders, query, env, ...more });

  const found = await look('  Opening   HOURS ');
  assert.deepEqual(
    found.hits.map((h) => [h.workspaceId, h.agent, h.id, h.who]),
    [
      ['w-shop', 'codex', ID(4), 'you'],
      ['w-site', 'claude', ID(1), 'you'],
      ['w-site', 'claude', ID(1), 'tool'],
    ],
    'both words in one message; a folder the app does not have is not looked in; a command is not a message',
  );
  assert.equal(found.hits[1].title, 'Opening hours on the contact page');
  assert.equal(found.hits[2].words, 'Done. The Opening Hours are on the contact page now, under the address.');
  assert.deepEqual([found.partial, found.looked], [false, 3]);
  // a word that is not plain letters is found too; words in two different messages are not one find
  assert.deepEqual(
    (await look('“hours”')).hits.map((h) => h.id),
    [ID(2)],
  );
  assert.deepEqual(
    (await look('checkout index')).hits.map((h) => h.who),
    ['tool'],
  );
  assert.deepEqual((await look('slow index')).hits, []);
  // too little to look for, and a search whose time is up
  assert.deepEqual(await look('a'), { hits: [], partial: false, looked: 0 });
  assert.equal((await look('hours', { budgetMs: -1 })).partial, true);
  assert.deepEqual(wordsOf(' Opening  opening HOURS '), ['opening', 'hours']);

  // a long conversation: only its first finds, and the words around the find
  const long = path.join(tmp(), 'long.jsonl');
  fs.writeFileSync(long, Array.from({ length: 50 }, (_, k) => tool(`${'x '.repeat(200)}needle number ${k} ${'y '.repeat(200)}`)).join(''));
  const few = await hitsIn(long, 'claude', ['needle']);
  assert.equal(few.hits.length, 3);
  assert.match(few.hits[0].words, /^….*needle number 0.*…$/);
  assert.ok(few.hits[0].words.length <= 170);
  assert.equal(around('short and plain', ['plain']), 'short and plain');
});

test('a file is read line by line: lines cut by the pieces come whole, and a huge line is passed over', async () => {
  const file = path.join(tmp(), 'big.jsonl');
  const row = (k) => `row-${k}-${'é'.repeat(700)}`; // more than a piece in all, and letters of two bytes at its edges
  fs.writeFileSync(file, `${Array.from({ length: 2000 }, (_, k) => row(k)).join('\n')}\n${'z'.repeat((4 << 20) + 5)}\nlast-without-end`);
  const got = [];
  const done = await eachLine(file, (l) => got.push(l));
  assert.deepEqual([done.partial, got.length, got[1999], got[2000]], [false, 2001, row(1999), 'last-without-end']);
  assert.ok(got.every((l, k) => k === 2000 || l === row(k)));
  assert.deepEqual(await eachLine(path.join(tmp(), 'none'), () => assert.fail('nothing to read')), { partial: false });
  let seen = 0;
  await eachLine(file, () => (seen += 1), { stop: () => true });
  assert.ok(seen > 0 && seen < 2001, 'reading ends where it is told to');
});

test('how much was used: every answer once, by day and by model, from the tools’ own files', async () => {
  const home = tmp();
  const codex = tmp();
  const project = path.join(home, 'projects', '-Users-ana-site');
  fs.mkdirSync(path.join(project, ID(1), 'subagents'), { recursive: true });
  const answer = (id, at, model, usage) =>
    `${JSON.stringify({ type: 'assistant', timestamp: at, message: { id, model, role: 'assistant', content: [], usage } })}\n`;
  const today = new Date();
  const stamp = (daysAgo, hour = 12) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, hour).toISOString();
  fs.writeFileSync(
    path.join(project, `${ID(1)}.jsonl`),
    // one answer written in two records: counted once, with its last count
    answer('msg_1', stamp(0), 'claude-big', {
      input_tokens: 10,
      output_tokens: 5,
      cache_creation_input_tokens: 100,
      cache_read_input_tokens: 1000,
    }) +
      answer('msg_1', stamp(0), 'claude-big', {
        input_tokens: 10,
        output_tokens: 50,
        cache_creation_input_tokens: 100,
        cache_read_input_tokens: 1000,
      }) +
      answer('msg_2', stamp(1), 'claude-small', { input_tokens: 3, output_tokens: 7 }) +
      answer('msg_3', stamp(0), '<synthetic>', { input_tokens: 0, output_tokens: 0 }) +
      person('how many "usage" words are in a message does not matter') +
      answer('msg_4', stamp(45), 'claude-big', { input_tokens: 999, output_tokens: 999 }),
  );
  // a tool that Claude Code started itself has its own file
  fs.writeFileSync(
    path.join(project, ID(1), 'subagents', 'agent-a1.jsonl'),
    answer('msg_9', stamp(0), 'claude-small', { input_tokens: 1, output_tokens: 2 }),
  );
  const dir = path.join(
    codex,
    'sessions',
    String(today.getFullYear()),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  );
  fs.mkdirSync(dir, { recursive: true });
  const count = (at, total) =>
    `${JSON.stringify({ timestamp: at, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: total } } })}\n`;
  fs.writeFileSync(
    path.join(dir, 'rollout-a.jsonl'),
    `${JSON.stringify({ timestamp: stamp(0), type: 'session_meta', payload: { id: ID(5), cwd: '/x' } })}\n` +
      `${JSON.stringify({ timestamp: stamp(0), type: 'turn_context', payload: { model: 'gpt-x' } })}\n` +
      count(stamp(0), { input_tokens: 100, cached_input_tokens: 40, output_tokens: 10 }) +
      count(stamp(0), { input_tokens: 100, cached_input_tokens: 40, output_tokens: 10 }) + // said again: nothing new
      count(stamp(0), { input_tokens: 250, cached_input_tokens: 140, output_tokens: 30 }),
  );

  assert.deepEqual(
    (await claudeUse(path.join(project, `${ID(1)}.jsonl`))).rows.find((r) => r.model === 'claude-big' && r.day === dayOf(stamp(0))),
    {
      day: dayOf(stamp(0)),
      model: 'claude-big',
      answers: 1,
      input: 10,
      output: 50,
      cacheWrite: 100,
      cacheRead: 1000,
    },
  );
  assert.deepEqual((await codexUse(path.join(dir, 'rollout-a.jsonl'))).rows, [
    { day: dayOf(stamp(0)), model: 'gpt-x', answers: 2, input: 110, output: 30, cacheWrite: 0, cacheRead: 140 },
  ]);

  const usage = createUsage({ env: () => ({ ORKOSI_DESKTOP_CLAUDE_HOME: home, ORKOSI_DESKTOP_CODEX_HOME: codex }) });
  const read = await usage.read({ days: 30 });
  assert.deepEqual([read.files, read.partial, read.since], [3, false, dayOf(stamp(29))]);
  assert.deepEqual(
    read.days.map((d) => [d.day, Object.keys(d.tools).sort()]),
    [
      [dayOf(stamp(0)), ['claude', 'codex']],
      [dayOf(stamp(1)), ['claude']],
    ],
    'newest day first; what is older than the days asked for is left out',
  );
  assert.deepEqual(read.days[0].tools.claude, { answers: 2, input: 11, output: 52, cacheWrite: 100, cacheRead: 1000 });
  assert.deepEqual(read.total.claude, { answers: 3, input: 14, output: 59, cacheWrite: 100, cacheRead: 1000 });
  assert.deepEqual(
    read.models.map((m) => [m.tool, m.model, m.answers]),
    [
      ['claude', 'claude-big', 1],
      ['codex', 'gpt-x', 2],
      ['claude', 'claude-small', 2],
    ],
  );
  // a second reading gives the same numbers (files that did not change are not read again)
  assert.deepEqual(await usage.read({ days: 30 }), read);
  assert.deepEqual(
    (await usage.read({ days: 1 })).days.map((d) => d.day),
    [dayOf(stamp(0))],
  );
  // out of time before the first file: nothing is counted and it says so
  const none = await createUsage({ env: () => ({ ORKOSI_DESKTOP_CLAUDE_HOME: home, ORKOSI_DESKTOP_CODEX_HOME: codex }) }).read({
    budgetMs: -1,
  });
  assert.deepEqual([none.days, none.files, none.partial], [[], 0, true]);

  // a conversation continued in a new file carries its earlier answers along: each is still counted once
  fs.writeFileSync(
    path.join(project, `${ID(2)}.jsonl`),
    answer('msg_1', stamp(0), 'claude-big', {
      input_tokens: 10,
      output_tokens: 50,
      cache_creation_input_tokens: 100,
      cache_read_input_tokens: 1000,
    }) +
      answer('msg_2', stamp(1), 'claude-small', { input_tokens: 3, output_tokens: 7 }) +
      answer('msg_7', stamp(0), 'claude-big', { input_tokens: 5, output_tokens: 6 }),
  );
  const after = await usage.read({ days: 30 });
  assert.equal(after.files, 4);
  assert.deepEqual(after.total.claude, { answers: 4, input: 19, output: 65, cacheWrite: 100, cacheRead: 1000 });
  assert.deepEqual(after.total.codex, read.total.codex);
});

test('the commands of a project: kept by name, and the project’s own scripts with its package manager', () => {
  let kept = {};
  const store = { get: (key) => kept[key], set: (patch) => (kept = { ...kept, ...patch }) };
  const commands = createCommands({ store });
  const made = commands.add('/code/site', { name: '  Serve it ', line: ' npm run dev -- --port 4000 ' });
  assert.deepEqual([made.name, made.line], ['Serve it', 'npm run dev -- --port 4000']);
  commands.add('/code/site', { name: 'Tests', line: 'npm test' });
  commands.add('/code/shop', { name: 'Tests', line: 'make test' });
  // the same name again replaces the first; each project has its own
  commands.add('/code/site', { name: 'tests', line: 'npm test -- --watch' });
  assert.deepEqual(
    commands.list('/code/site').map((c) => [c.name, c.line]),
    [
      ['Serve it', 'npm run dev -- --port 4000'],
      ['tests', 'npm test -- --watch'],
    ],
  );
  assert.equal(commands.byId('/code/shop', made.id), null, 'a command is only its own project’s');
  assert.equal(commands.byId('/code/site', made.id).line, 'npm run dev -- --port 4000');
  assert.throws(() => commands.add('/code/site', { name: '', line: 'x' }), /short name/);
  assert.throws(() => commands.add('/code/site', { name: 'Two lines', line: 'echo one\necho two' }), /one line/);
  assert.throws(() => commands.add('/code/site', { name: 'Hidden', line: 'echo \u001b[2Jx' }), /one line/);
  assert.throws(() => commands.add('/code/site', { name: 'Long', line: 'x'.repeat(501) }), /one line/);
  assert.equal(commands.remove('/code/site', made.id), true);
  assert.equal(commands.remove('/code/site', made.id), false);
  commands.remove('/code/shop', commands.list('/code/shop')[0].id);
  assert.deepEqual(Object.keys(kept.commands), ['/code/site'], 'a project with none left is forgotten');
  for (let k = 0; k < 29; k += 1) commands.add('/code/site', { name: `c${k}`, line: 'true' });
  assert.throws(() => commands.add('/code/site', { name: 'one too many', line: 'true' }), /at most 30/);

  const dir = tmp();
  assert.deepEqual(scriptsOf(dir), []);
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ scripts: { dev: 'vite', 'test:unit': 'node  --test\n test', 'bad name; rm': 'x', build: 5 } }),
  );
  assert.deepEqual(scriptsOf(dir), [
    { name: 'dev', line: 'npm run dev', does: 'vite' },
    { name: 'test:unit', line: 'npm run test:unit', does: 'node --test test' },
  ]);
  fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), '');
  assert.equal(managerOf(dir), 'pnpm');
  assert.equal(scriptsOf(dir)[0].line, 'pnpm run dev');
  fs.writeFileSync(path.join(dir, 'package.json'), '{ not json');
  assert.deepEqual(scriptsOf(dir), []);
  // a project whose package.json is a pipe, or a link to a device that never ends, does not stall the app
  if (process.platform !== 'win32') {
    const odd = tmp();
    execFileSync('mkfifo', [path.join(odd, 'package.json')]);
    assert.deepEqual(scriptsOf(odd), []);
    fs.rmSync(path.join(odd, 'package.json'));
    fs.symlinkSync('/dev/zero', path.join(odd, 'package.json'));
    assert.deepEqual(scriptsOf(odd), []);
  }
});

test('Linear: the issues it has for the person, read with their own key, and a branch folder that holds what one says', async () => {
  const seen = [];
  const replies = [];
  const answer = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  let key = null;
  const linear = createLinear({
    key: () => key,
    fetch: async (url, init) => {
      seen.push([url, init.method, init.headers.Authorization, JSON.parse(init.body).query]);
      const next = replies.shift();
      if (next instanceof Error) throw next;
      return next;
    },
  });
  // nothing is asked without a key; a key that is not kept yet is tried as it is, without "Bearer"
  await assert.rejects(linear.issues(), (err) => err.code === 'LINEAR_NONE');
  assert.equal(seen.length, 0);
  assert.equal(linear.looksLikeKey('lin_api_0123456789abcdefghij'), true);
  assert.equal(linear.looksLikeKey('too short'), false);
  assert.equal(linear.looksLikeKey('lin_api_0123456789 abcdefghij'), false);
  replies.push(answer(200, { data: { viewer: { name: 'Ana\u001b[2J Silva' } } }));
  assert.deepEqual(await linear.who(' lin_api_0123456789abcdefghij '), { name: 'Ana [2J Silva' }, 'no escape character is kept');
  assert.deepEqual(seen[0].slice(0, 3), [ENDPOINT, 'POST', 'lin_api_0123456789abcdefghij']);
  // refused, in the person's words, whichever way Linear says it; and offline
  replies.push(
    answer(401, {}),
    answer(400, { errors: [{ message: 'Authentication required, not authenticated' }] }),
    new Error('no network'),
  );
  await assert.rejects(
    linear.who('lin_api_wrongwrongwrongwrong'),
    (err) => err.code === 'LINEAR_KEY' && /does not accept this key/.test(err.message),
  );
  await assert.rejects(linear.who('lin_api_wrongwrongwrongwrong'), (err) => err.code === 'LINEAR_KEY');
  await assert.rejects(linear.who('lin_api_wrongwrongwrongwrong'), (err) => err.code === 'LINEAR_OFFLINE');
  replies.push(answer(200, { errors: [{ message: 'Field "nope" is not defined' }] }));
  key = 'lin_api_0123456789abcdefghij';
  await assert.rejects(linear.issues(), /Linear answered: Field "nope" is not defined/);

  replies.push(
    answer(200, {
      data: {
        viewer: {
          assignedIssues: {
            nodes: [
              {
                identifier: 'ENG-12',
                title: 'Opening hours\non the contact page',
                url: 'https://linear.app/acme/issue/ENG-12/x',
                branchName: 'ana/eng-12-opening-hours',
                description: 'Show them **under** the address.',
                state: { name: 'In Progress' },
              },
              {
                identifier: 'ENG-13',
                title: 'A darker footer!',
                url: 'javascript:alert(1)',
                branchName: 'bad name; rm -rf',
                description: null,
                state: null,
              },
              { identifier: 'not an id', title: 'left out' },
              { identifier: 'ENG-14', title: '   ' },
            ],
          },
        },
      },
    }),
  );
  const issues = await linear.issues();
  assert.match(
    seen.at(-1)[3],
    /assignedIssues\(first: 40, orderBy: updatedAt, filter: \{ state: \{ type: \{ nin: \["completed", "canceled"\] \} \} \}\)/,
  );
  assert.deepEqual(issues, [
    {
      id: 'ENG-12',
      title: 'Opening hours on the contact page',
      url: 'https://linear.app/acme/issue/ENG-12/x',
      state: 'In Progress',
      branch: 'ana/eng-12-opening-hours',
      description: 'Show them **under** the address.',
    },
    { id: 'ENG-13', title: 'A darker footer!', url: null, state: null, branch: 'eng-13-a-darker-footer', description: '' },
  ]);
  assert.deepEqual(linearIssuesOf(null), []);
  assert.equal(linearBranchOf({ identifier: 'ENG-9', title: '', branchName: '../../x' }), 'eng-9');
  assert.equal(
    linearMessageOf(issues[0]),
    'Work on Linear issue ENG-12 (Opening hours on the contact page). Read .orkosi/ISSUE.md first: it has what the issue says. Commit your work on the current branch when it is done. Do not push.',
  );
  assert.match(
    linearBriefOf(issues[0]),
    /^# ENG-12: Opening hours on the contact page\n\nLinear: https:\/\/linear\.app\/acme\/issue\/ENG-12\/x\nState: In Progress\n\n## What the issue says\n\nShow them \*\*under\*\* the address\.\n/,
  );
  assert.match(linearBriefOf(issues[1]), /The issue has a title only\./);

  // a branch started from one: under Linear's own name for it, with what the issue says in the folder and out of every commit
  const dir = tmp();
  const repo = path.join(dir, 'my-site');
  const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  fs.mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  sh(repo, 'add', '-A');
  sh(repo, '-c', 'user.name=T', '-c', 'user.email=t@example.test', 'commit', '-q', '-m', 'first');
  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  const workspaces = createWorkspaces({ api: {}, git: createGit({ env: async () => process.env }), store, envId: () => 'dev' });
  const folder = await workspaces.addFolder(repo);
  const made = await workspaces.addWorktree({ fromId: folder.id, branch: issues[0].branch, linear: issues[0] });
  assert.equal(sh(made.dir, 'branch', '--show-current'), 'ana/eng-12-opening-hours');
  assert.deepEqual(made.linear, {
    id: 'ENG-12',
    title: 'Opening hours on the contact page',
    url: 'https://linear.app/acme/issue/ENG-12/x',
  });
  assert.equal(made.firstMessage, linearMessageOf(issues[0]));
  assert.equal(fs.readFileSync(path.join(made.dir, '.orkosi', 'ISSUE.md'), 'utf8'), linearBriefOf(issues[0]));
  assert.equal(sh(made.dir, 'status', '--porcelain'), '', 'the note is in no commit and shows as no change');

  // the same from a folder that is itself a branch folder of another (its ".git" is a file, not a folder), and from
  // a repository kept inside another: the note is written and kept out of every commit there too
  const beside = path.join(dir, 'beside');
  sh(repo, 'worktree', 'add', '-q', '-b', 'side', beside);
  const opened = await workspaces.addFolder(beside);
  assert.equal(fs.statSync(path.join(opened.repoDir, '.git')).isFile(), true);
  const second = await workspaces.addWorktree({ fromId: opened.id, branch: issues[1].branch, linear: issues[1] });
  assert.equal(fs.readFileSync(path.join(second.dir, '.orkosi', 'ISSUE.md'), 'utf8'), linearBriefOf(issues[1]));
  assert.equal(sh(second.dir, 'status', '--porcelain'), '');
  assert.equal(workspaces.byId(second.id).linear.id, 'ENG-13', 'the folder is in the list, not left behind');
  const inner = path.join(dir, 'inner-src');
  fs.mkdirSync(inner);
  sh(inner, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(inner, 'a.txt'), 'a\n');
  sh(inner, 'add', '-A');
  sh(inner, '-c', 'user.name=T', '-c', 'user.email=t@example.test', 'commit', '-q', '-m', 'first');
  sh(repo, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', inner, 'vendor/inner');
  const kept = await workspaces.addFolder(path.join(repo, 'vendor', 'inner'));
  assert.equal(fs.statSync(path.join(kept.repoDir, '.git')).isFile(), true);
  const third = await workspaces.addWorktree({ fromId: kept.id, branch: 'eng-20-inside', linear: { ...issues[1], id: 'ENG-20' } });
  assert.equal(fs.existsSync(path.join(third.dir, '.orkosi', 'ISSUE.md')), true);
  assert.equal(sh(third.dir, 'status', '--porcelain'), '');
});
