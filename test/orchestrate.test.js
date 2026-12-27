'use strict';

/**
 * orchestrate.test.js — one coding tool starts others from its terminal: what each command of `orkosi-desktop`
 * does and refuses, and the command itself (the shell script) asking a real listener.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { createOrchestrator, installCommand, parse, plainScreen, GUIDE, MOST_AT_WORK } = require('../src/main/orchestrate');
const { createHookServer } = require('../src/main/agent-hooks');
const { setupInvocation } = require('../src/main/setup');
const { gitCmd } = require('./fixtures/posix-host.cjs');

/** A project with its own folder, and the stand-ins of the parts of the app the commands use. */
function world() {
  const folders = [
    { id: 'home', kind: 'folder', title: 'my-site', dir: '/w/my-site', repoDir: '/w/my-site' },
    { id: 'task', kind: 'task', title: 'Shop · #7', dir: '/w/shop-7', repoDir: '/w/shop' },
    { id: 'else', kind: 'folder', title: 'other', dir: '/w/other', repoDir: '/w/other' },
  ];
  const terms = [
    { id: 'term-home', workspaceId: 'home', kind: 'agent', agent: 'claude', title: 'Claude Code', running: true, activity: 'working' },
    { id: 'term-task', workspaceId: 'task', kind: 'agent', agent: 'claude', title: 'Claude Code', running: true, activity: 'working' },
  ];
  const said = [];
  const chats = {};
  const screens = {};
  const made = [];
  const orchestrator = createOrchestrator({
    workspaces: {
      byId: (id) => folders.find((w) => w.id === id) || null,
      list: () => folders,
      addWorktree: async (input) => {
        if (!/^[a-z0-9/-]+$/.test(input.branch)) throw new Error('A branch name uses letters, numbers, dots, dashes and slashes.');
        const ws = {
          id: `ws-${input.branch}`,
          kind: 'folder',
          worktree: true,
          branch: input.branch,
          title: `my-site · ${input.branch}`,
          dir: `/w/local/${input.branch}`,
          repoDir: '/w/my-site',
          startedBy: input.startedBy,
        };
        made.push(input);
        folders.push(ws);
        return ws;
      },
    },
    terminals: {
      list: (workspaceId) => terms.filter((t) => !workspaceId || t.workspaceId === workspaceId),
      say: (id, text) => said.push([id, text]) > 0,
      replay: async (id) => ({ data: screens[id] || '', n: 1 }),
    },
    transcripts: { open: (id) => ({ items: chats[id] || [] }), close: () => {} },
    installed: async () => [
      { id: 'claude', name: 'Claude Code' },
      { id: 'codex', name: 'Codex' },
    ],
    allowed: () => world.allowed !== false,
    startTool: async (workspaceId, agent, message) => {
      if (agent === 'codex' && world.codexBroken) throw new Error('Codex is not signed in.');
      const t = {
        id: `term-${terms.length}`,
        workspaceId,
        kind: 'agent',
        agent,
        title: agent === 'codex' ? 'Codex' : 'Claude Code',
        message,
      };
      terms.push({ ...t, running: true, activity: 'working' });
      return t;
    },
    sleep: async () => {
      world.slept = (world.slept || 0) + 1;
      world.onSleep?.();
    },
  });
  return { orchestrator, folders, terms, said, chats, screens, made };
}

test('the arguments of a command, and a screen read as plain words', () => {
  assert.deepEqual(parse(['feat/a', '--from', 'main', 'Do', 'the', '--tool', 'codex', 'thing'], ['from', 'tool']), {
    flags: { from: 'main', tool: 'codex' },
    rest: ['feat/a', 'Do', 'the', 'thing'],
  });
  assert.deepEqual(parse(['a', '--', '--from', 'x'], ['from']), { flags: {}, rest: ['a', '--from', 'x'] }, 'after -- nothing is a name');
  assert.deepEqual(parse(['a', '--unknown', 'x'], ['from']), { flags: {}, rest: ['a', '--unknown', 'x'] });
  assert.equal(
    plainScreen('\x1b]0;a title\x07\x1b[1;32mDone\x1b[0m: 3 files\r\n\r\n\r\n\x1b[2Kline two   \r\n', 10),
    'Done: 3 files\n\nline two',
  );
  assert.equal(plainScreen('one\ntwo\nthree\n', 2), 'two\nthree');
});

test('a tool starts another on a branch of its own, waits for it, reads it and answers it', async () => {
  const w = world();
  const ask = (...args) => w.orchestrator.ask('term-home', args);

  assert.deepEqual(await ask('help'), { ok: true, text: GUIDE });
  assert.equal((await ask()).text, GUIDE, 'nothing asked: the guide');
  assert.equal((await ask('list')).text, '(this project’s own folder) (here)\tClaude Code is working\t/w/my-site');

  // started: the branch from where this folder is, the same tool unless another is named, the message as written
  const one = await ask('start', 'part/footer', 'Write', 'the footer.', 'Commit it.');
  assert.equal(one.ok, true);
  assert.match(one.text, /^Started Claude Code on part\/footer in \/w\/local\/part\/footer\nWait for it: orkosi-desktop wait part\/footer/);
  assert.deepEqual(w.made[0], { fromId: 'home', branch: 'part/footer', base: undefined, startedBy: 'home' });
  assert.equal(w.terms.at(-1).message, 'Write the footer. Commit it.');
  const two = await ask('start', 'part/hours', '--tool', 'codex', '--from', 'origin/main', 'One argument, with its own spaces');
  assert.match(two.text, /^Started Codex on part\/hours/);
  assert.equal(w.made[1].base, 'origin/main');
  assert.deepEqual(
    (await ask('list')).text.split('\n').map((line) => line.split('\t').slice(0, 2).join(' | ')),
    [
      '(this project’s own folder) (here) | Claude Code is working',
      'part/footer | Claude Code is working',
      'part/hours | Codex is working',
    ],
    'the folders of this project only',
  );

  // waiting: until it asks or has finished; one that still works is said so when the time is up
  const footer = w.terms.find((t) => t.workspaceId === 'ws-part/footer');
  assert.match((await ask('wait', 'part/footer', '--seconds', '2')).text, /Claude Code on part\/footer still working\. Ask again/);
  world.onSleep = () => Object.assign(footer, { activity: 'waiting', why: 'asks', ask: { tool: 'Bash', summary: 'npm test' } });
  assert.match((await ask('wait', 'part/footer')).text, /Claude Code on part\/footer asks for leave or an answer\. Read it/);
  world.onSleep = null;

  // read: its own words when it has a conversation, else its screen; and what it asks
  w.screens[footer.id] = '\x1b[32mWriting footer.md\x1b[0m\r\nRun npm test?\r\n';
  assert.equal(
    (await ask('read', 'part/footer')).text,
    'Claude Code on part/footer asks for leave or an answer.\nIt asks: Bash npm test\n\nWriting footer.md\nRun npm test?',
  );
  w.chats[footer.id] = [
    { kind: 'user', text: 'Write the footer.' },
    { kind: 'assistant', text: 'I wrote footer.md.' },
    { kind: 'tool', name: 'Bash' },
    { kind: 'assistant', text: 'The tests pass. Committed as "Add the footer".' },
  ];
  assert.match((await ask('read', 'part/footer')).text, /\n\nI wrote footer\.md\.\n\nThe tests pass\. Committed as "Add the footer"\.$/);

  // say: typed to the tool there
  assert.deepEqual(await ask('say', 'part/footer', 'Yes,', 'run them.'), { ok: true, text: 'Said to Claude Code on part/footer.' });
  assert.deepEqual(w.said, [[footer.id, 'Yes, run them.']]);
  Object.assign(footer, { activity: 'waiting', why: 'done', ask: null });
  assert.match((await ask('wait', 'part/footer')).text, /has finished/);
  footer.running = false;
  assert.match((await ask('say', 'part/footer', 'more')).text, /No tool is running on part\/footer/);
});

test('what the command refuses, in words the tool can act on', async () => {
  const w = world();
  const ask = (...args) => w.orchestrator.ask('term-home', args);
  const refused = async (answer, words) => {
    const got = await answer;
    assert.equal(got.ok, false);
    assert.match(got.text, words);
  };
  await refused(ask('remove', 'x'), /^orkosi-desktop: Unknown: remove\. See: orkosi-desktop help$/);
  await refused(ask('start', 'only-a-branch'), /Usage: orkosi-desktop start <branch>/);
  await refused(ask('start', 'Bad Name', 'do it'), /A branch name uses letters/);
  await refused(ask('start', 'x', '--tool', 'gemini', 'do it'), /not installed on this computer\. Installed: claude, codex\./);
  await refused(ask('read', 'nowhere'), /No folder of this project is on the branch "nowhere"/);
  await refused(w.orchestrator.ask('term-unknown', ['list']), /not one of Orkosi for desktop/);
  await refused(w.orchestrator.ask('term-task', ['start', 'x', 'do it']), /not from a task of an Orkosi product/);
  // a tool that cannot start: the folder is there, and the reason is said
  world.codexBroken = true;
  await refused(
    ask('start', 'part/a', '--tool', 'codex', 'do it'),
    /The branch part\/a has its folder .* but Codex could not start there: Codex is not signed in\./,
  );
  world.codexBroken = false;
  // no more than a handful at work at one time
  for (let i = 0; i < MOST_AT_WORK; i += 1) assert.equal((await ask('start', `p${i}`, 'do it')).ok, true);
  await refused(ask('start', 'one-too-many', 'do it'), new RegExp(`${MOST_AT_WORK} tools started this way are running already`));
  w.terms.at(-1).running = false;
  assert.equal((await ask('start', 'room-again', 'do it')).ok, true);
  // turned off in the settings: nothing is done, the guide included
  world.allowed = false;
  await refused(ask('list'), /turned off in the settings/);
  world.allowed = true;
});

test('the Windows command is unavailable without Git Bash', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-test-'));
  try {
    assert.equal(installCommand(dir, { platform: 'win32', env: { PATH: '' } }), null);
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the command itself: every argument arrives as it was written, and a refusal ends with 1', { timeout: 30000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-test-'));
  const asked = [];
  const server = await createHookServer({
    onEvent: () => {},
    onAsk: async (terminalId, args) => {
      asked.push([terminalId, args]);
      return args[0] === 'nope'
        ? { ok: false, text: 'orkosi-desktop: Unknown: nope.' }
        : { ok: true, text: `two\nlines for ${args.length}` };
    },
  });
  t.after(() => server.close());
  const windows = process.platform === 'win32';
  const base = windows
    ? {
        SystemRoot: process.env.SystemRoot,
        PATH: [gitCmd(process.env), path.join(process.env.SystemRoot, 'System32')].join(path.delimiter),
      }
    : { PATH: process.env.PATH };
  const { file } = installCommand(path.join(dir, 'bin with spaces'), { env: base });
  if (windows) assert.equal(file.includes('\\'), false);
  else assert.equal(fs.statSync(file).mode & 0o777, 0o700);
  // Launch Git Bash directly, with an argument vector. cmd.exe must never expand a tool's message.
  const launch = windows ? setupInvocation(file, base) : { file, args: [], env: base };
  const run = (args, env) =>
    new Promise((resolve) => {
      execFile(launch.file, [...launch.args, ...args], { env: { ...launch.env, ...env }, encoding: 'utf8' }, (err, stdout, stderr) =>
        resolve({ code: err ? err.code : 0, stdout, stderr }),
      );
    });
  const env = { ORKOSI_HOOK_PORT: String(server.port), ORKOSI_HOOK_TOKEN: server.token, ORKOSI_TERMINAL_ID: 'term-12345678' };
  try {
    const odd = ['start', 'feat/a', 'It’s "quoted" & has $HOME, a=b, 100% and\na second line', '@not-a-file', '--', '-x'];
    assert.deepEqual(await run(odd, env), { code: 0, stdout: 'two\nlines for 6\n', stderr: '' });
    assert.deepEqual(asked[0], ['term-12345678', odd]);
    const unicode = ['say', 'feat/a', 'C++ & açai = 50%25 · 東京\n\n', '', '/a/b?c+d', 'é–ø'];
    assert.deepEqual(await run(unicode, env), { code: 0, stdout: 'two\nlines for 6\n', stderr: '' });
    assert.deepEqual(asked[1], ['term-12345678', unicode]);
    assert.deepEqual(await run([], env), { code: 0, stdout: 'two\nlines for 0\n', stderr: '' });
    assert.deepEqual(await run(['nope'], env), { code: 1, stdout: 'orkosi-desktop: Unknown: nope.\n', stderr: '' });
    // not the app's word: refused before anything is asked
    const before = asked.length;
    assert.equal((await run(['list'], { ...env, ORKOSI_HOOK_TOKEN: 'somebody-elses' })).code, 1);
    assert.equal(asked.length, before);
    // a terminal that is not the app's, and an app that is closed
    const outside = await run(['list'], {});
    assert.equal(outside.code, 2);
    assert.match(outside.stderr, /not started by Orkosi for desktop/);
    server.close();
    const closed = await run(['list'], env);
    assert.equal(closed.code, 2);
    assert.match(closed.stderr, /does not answer/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
