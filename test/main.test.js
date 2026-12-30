'use strict';

/**
 * main.test.js — the parts of the main process that are plain logic, run without Electron: the stages, the store,
 * the public API client, the device sign-in, the browser sign-in, the coding tools and the task brief.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { environment, offered, isUsableOrigin, apiBase, mcpUrl, pullRequestUrl, isLocalAddress } = require('../src/main/config');
const { createStore } = require('../src/main/store');
const { createApi, ApiError } = require('../src/main/api');
const { createDeviceAuth, deviceName } = require('../src/main/device-auth');
const { newAttempt, readCallback, createBrowserSignIn } = require('../src/main/browser-sign-in');
const { launchOf, FIRST_MESSAGE, AGENTS } = require('../src/main/agents');
const { briefOf, declaredChecks, safeName, createWorkspaces } = require('../src/main/workspaces');
const { explain, createGit } = require('../src/main/git');
const { createTerminals } = require('../src/main/terminals');
const { projectOf, setupScriptOf, issueCommandOf, includedPaths, copyIncluded, writeSetupRunner } = require('../src/main/setup');
const { createHookServer, installHookFiles, statusOf, CLAUDE_EVENTS } = require('../src/main/agent-hooks');
const { execFileSync } = require('node:child_process');
const { mergePaths, which } = require('../src/main/shell-env');

// (the native real path: on Windows the temporary folder is named in the short 8.3 form, which git never writes)
const tmp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-test-')));
const windows = process.platform === 'win32';
// a name with spaces and an arrow in it: the arrow Windows allows in a file name is not the one of the other systems
const ARROW_NAME = windows ? 'opening hours → new.md' : 'opening hours -> new.md';
const answer = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => headers[name.toLowerCase()] ?? null },
  json: async () => body,
  text: async () => (body === null ? '' : JSON.stringify(body)),
});

test('stages: production by default, dev by name, a custom address only when it is safe', () => {
  assert.equal(environment(undefined).origin, 'https://orkosi.com');
  assert.equal(environment('dev').origin, 'https://dev.orkosi.com');
  assert.equal(environment('custom', 'http://localhost:3000/login').origin, 'http://localhost:3000');
  assert.equal(environment('custom', 'http://evil.example').id, 'production');
  assert.equal(isUsableOrigin('https://staging.orkosi.com'), true);
  assert.equal(isUsableOrigin('javascript:alert(1)'), false);
  assert.equal(apiBase(environment('dev')), 'https://dev.orkosi.com/api/v1/public');
  assert.equal(mcpUrl(environment()), 'https://orkosi.com/api/v1/public/mcp');
});

test('stages offered in Settings: Orkosi itself, and another stage only while it is the one in use', () => {
  assert.deepEqual(
    offered('production').map((e) => e.id),
    ['production'],
  );
  assert.deepEqual(
    offered('custom').map((e) => e.id),
    ['production'],
  );
  assert.deepEqual(
    offered('dev').map((e) => e.id),
    ['production', 'dev'],
  );
});

test('store: settings survive a restart and a key is never written in the clear when a cipher is there', () => {
  const dir = tmp();
  const cipher = {
    available: () => true,
    encrypt: (text) => Buffer.from(`enc:${text}`),
    decrypt: (buf) => buf.toString().replace(/^enc:/, ''),
  };
  const store = createStore({ dir, cipher });
  store.set({ defaultAgent: 'codex' });
  store.setSecret('apiKey:dev', 'ak_secret');
  const again = createStore({ dir, cipher });
  assert.equal(again.get('defaultAgent'), 'codex');
  assert.equal(again.get('environment'), 'production');
  assert.equal(again.secret('apiKey:dev'), 'ak_secret');
  assert.ok(!fs.readFileSync(path.join(dir, 'secrets.json'), 'utf8').includes('ak_secret'));
  // (a file's mode is a POSIX thing; on Windows the person's own folders are theirs by the system's rights)
  if (!windows) assert.equal(fs.statSync(path.join(dir, 'secrets.json')).mode & 0o777, 0o600);
  again.setSecret('apiKey:dev', null);
  assert.equal(again.secret('apiKey:dev'), null);
  // a key encrypted by a keychain this computer no longer has reads as "not connected", never as a crash
  store.setSecret('apiKey:dev', 'ak_secret');
  assert.equal(createStore({ dir, cipher: { ...cipher, available: () => false } }).secret('apiKey:dev'), null);
  // a computer without a keychain: the key is kept in a file only the person can read, and the store says so
  const bare = tmp();
  const plain = createStore({ dir: bare, cipher: { ...cipher, available: () => false } });
  assert.deepEqual([store.encrypts(), plain.encrypts(), createStore({ dir: bare }).encrypts()], [true, false, false]);
  plain.setSecret('gitea', 'token-of-a-gitea');
  assert.equal(plain.secret('gitea'), 'token-of-a-gitea');
  if (!windows) assert.equal(fs.statSync(path.join(bare, 'secrets.json')).mode & 0o777, 0o600);
  assert.ok(fs.readFileSync(path.join(bare, 'secrets.json'), 'utf8').includes('token-of-a-gitea'));
  // the day that computer has a keychain, the key is encrypted at its first read: what Settings then says is true
  const later = createStore({ dir: bare, cipher });
  assert.equal(later.secret('gitea'), 'token-of-a-gitea');
  assert.ok(!fs.readFileSync(path.join(bare, 'secrets.json'), 'utf8').includes('token-of-a-gitea'));
  assert.equal(later.secret('gitea'), 'token-of-a-gitea');
  // a keychain that refuses just then does not make a key that is there read as "not connected"
  const stuck = tmp();
  createStore({ dir: stuck, cipher: { ...cipher, available: () => false } }).setSecret('gitea', 'still-readable');
  const refusing = {
    ...cipher,
    encrypt: () => {
      throw new Error('the keychain is locked');
    },
  };
  assert.equal(createStore({ dir: stuck, cipher: refusing }).secret('gitea'), 'still-readable');
  assert.equal(createStore({ dir: stuck, cipher }).secret('gitea'), 'still-readable', 'and it is encrypted when the keychain answers');
  assert.ok(!fs.readFileSync(path.join(stuck, 'secrets.json'), 'utf8').includes('still-readable'));
});

test('api: every call carries the key, and a refusal keeps the server’s own words and code', async () => {
  const seen = [];
  const replies = [
    answer(200, { data: [{ slug: 'a' }], page: {} }),
    answer(409, { error: { code: 'OWN_BUILD_RUNNING', message: 'Orkosi is working on this task now.' } }),
    answer(401, { error: 'A tenant API key is required', code: 'API_KEY_REQUIRED' }),
    answer(200, { data: { task_id: 7, title: 'Opening hours', markdown: '# Opening hours' } }),
  ];
  const api = createApi({
    base: () => 'https://x.test/api/v1/public',
    key: () => 'ak_1',
    fetch: async (url, init) => {
      seen.push([init.method, url, init.headers.Authorization, init.body]);
      return replies.shift();
    },
  });
  assert.deepEqual(await api.listProducts(), [{ slug: 'a' }]);
  await assert.rejects(
    api.take(7, 'Claude Code'),
    (err) => err instanceof ApiError && err.code === 'OWN_BUILD_RUNNING' && err.status === 409,
  );
  await assert.rejects(api.handBack(7), (err) => err.message === 'A tenant API key is required' && err.code === 'API_KEY_REQUIRED');
  assert.deepEqual(seen[1], ['POST', 'https://x.test/api/v1/public/tasks/7/take', 'Bearer ak_1', '{"tool":"Claude Code"}']);
  // the report Orkosi wrote of a task: read, nothing sent
  assert.equal((await api.report(7)).markdown, '# Opening hours');
  assert.deepEqual(seen[3], ['GET', 'https://x.test/api/v1/public/tasks/7/report', 'Bearer ak_1', undefined]);

  const none = createApi({ base: () => 'https://x.test', key: () => null, fetch: async () => assert.fail('no call without a key') });
  await assert.rejects(none.listProducts(), (err) => err.code === 'NOT_CONNECTED');
  const offline = createApi({
    base: () => 'https://x.test',
    key: () => 'ak_1',
    fetch: async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
    },
  });
  await assert.rejects(offline.listProducts(), (err) => err.code === 'OFFLINE' && /ENOTFOUND/.test(err.message));
});

test('device sign-in: waits through "pending", slows down when told to, and takes the key once', async () => {
  const replies = [
    answer(200, { status: 'pending' }),
    answer(429, {}, { 'retry-after': '7' }),
    answer(200, { status: 'authorized', apiKey: 'ak_new' }),
  ];
  const waits = [];
  const auth = createDeviceAuth({
    origin: 'https://x.test',
    fetch: async (url, init) => {
      if (url.endsWith('/initiate'))
        return answer(200, { deviceCode: 'd1', userCode: 'AAAA-BBBB', browserUrl: 'https://x.test/cli-auth?code=AAAA-BBBB', interval: 5 });
      assert.equal(init.headers.Authorization, 'Bearer d1');
      return replies.shift();
    },
    wait: async (ms) => waits.push(ms),
  });
  const request = await auth.initiate('Orkosi Desktop on Test');
  assert.equal(await auth.waitForKey(request), 'ak_new');
  assert.deepEqual(waits, [5000, 5000, 7000]);

  const expired = createDeviceAuth({ origin: 'https://x.test', fetch: async () => answer(410, {}), wait: async () => {} });
  await assert.rejects(expired.waitForKey({ deviceCode: 'd', interval: 1 }), (err) => err.code === 'EXPIRED');
  assert.equal(deviceName('Ruis-MacBook.local'), 'Orkosi Desktop on Ruis-MacBook');
  assert.equal(deviceName('NULL'), 'Orkosi Desktop');
  assert.equal(deviceName('Ana’s MacBook Pro'), 'Orkosi Desktop on Ana’s MacBook Pro');
});

test('browser sign-in: the attempt runs in the person’s browser, and only an answer the app waits for signs anyone in', async () => {
  const origin = 'https://orkosi.com';
  const { verifier, challenge } = newAttempt();
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.match(challenge, /^[A-Za-z0-9_-]{43}$/);
  const code = 'a'.repeat(64);
  assert.deepEqual(readCallback(`orkosi://auth/callback?code=${code}`, 'orkosi'), { code });
  assert.deepEqual(readCallback('orkosi://auth/callback?error=oauth_denied', 'orkosi'), { error: 'oauth_denied' });
  assert.deepEqual(readCallback('orkosi://auth/callback?code=short', 'orkosi'), { error: 'oauth_failed' });
  assert.equal(readCallback('orkosi://task/5', 'orkosi'), null);

  const exchanged = [];
  let opened = null;
  let at = origin;
  let clock = 1000;
  const signIn = createBrowserSignIn({
    origin: () => at,
    openExternal: (url) => (opened = new URL(url)),
    exchange: async (...args) => exchanged.push(args) && { signedIn: true },
    now: () => clock,
  });
  assert.equal((await signIn.finish({ code })).ok, false, 'an answer nobody started is refused');
  await assert.rejects(() => signIn.start('facebook'), /not one Orkosi has/);
  await signIn.start('github');
  assert.equal(opened.origin + opened.pathname, `${origin}/api/auth/oauth/initiate`);
  assert.equal(opened.searchParams.get('provider'), 'github');
  assert.match(opened.searchParams.get('app'), /^[A-Za-z0-9_-]{43}$/);
  assert.equal(signIn.waiting(), true);
  assert.deepEqual(await signIn.finish({ code }), { ok: true, value: { signedIn: true } });
  assert.equal(exchanged[0][0], code);
  assert.match(exchanged[0][1], /^[A-Za-z0-9_-]{43}$/, 'the secret the attempt was started with goes with the code');
  assert.equal((await signIn.finish({ code })).ok, false, 'the same answer a second time signs nobody in');

  // refused in the browser, too late, or started for another stage: nobody is signed in and it is said in words
  await signIn.start('google');
  assert.deepEqual(await signIn.finish({ error: 'access_denied' }), { ok: false, message: 'The sign-in was cancelled in the browser.' });
  await signIn.start('google');
  clock += 11 * 60 * 1000;
  assert.match((await signIn.finish({ code })).message, /took too long/);
  await signIn.start('google');
  at = 'https://dev.orkosi.com';
  assert.match((await signIn.finish({ code })).message, /took too long/);
  assert.equal(exchanged.length, 1);
});

test('coding tools: each is started with the one short first message, and only where it was found', () => {
  const claude = launchOf('claude', { file: '/bin/claude', mcpConfig: '/data/mcp-dev.json' });
  // after "--": --mcp-config takes several values and would take the message for a second file
  assert.deepEqual(claude.args, ['--mcp-config', '/data/mcp-dev.json', '--', FIRST_MESSAGE]);
  assert.deepEqual(launchOf('claude', { file: '/bin/claude', first: false }).args, []);
  const codex = launchOf('codex', { file: '/bin/codex', mcpUrl: 'https://orkosi.com/api/v1/public/mcp', key: 'ak_1' });
  assert.equal(codex.env.ORKOSI_API_KEY, 'ak_1');
  assert.ok(!codex.args.join(' ').includes('ak_1'), 'the key travels in the environment, never on the command line');
  assert.deepEqual(codex.args.slice(-2), ['--', FIRST_MESSAGE]);
  const told = launchOf('codex', { file: '/bin/codex', hookScript: '/data/hooks/agent-hook.sh', first: false });
  assert.deepEqual(told.args, ['-c', 'notify=["sh", "/data/hooks/agent-hook.sh"]']);
  assert.deepEqual(launchOf('gemini', { file: '/bin/gemini' }).args, ['--prompt-interactive', FIRST_MESSAGE]);
  assert.throws(() => launchOf('nope', { file: 'x' }), /Unknown coding tool/);
  assert.ok(!/["'`$\\\n]/.test(FIRST_MESSAGE), 'the first message needs no quoting in any shell');
  assert.deepEqual(
    AGENTS.filter((a) => !a.more).map((a) => a.id),
    ['claude', 'codex', 'gemini', 'cursor', 'opencode'],
  );
});

test('the other coding tools: each takes its first message its own way, and one that takes none has it typed in', async () => {
  const others = AGENTS.filter((a) => a.more);
  assert.ok(others.length >= 20);
  assert.equal(new Set(AGENTS.map((a) => a.id)).size, AGENTS.length, 'no tool is named twice');
  assert.equal(new Set(AGENTS.map((a) => a.bin)).size, AGENTS.length, 'no program is two tools');
  for (const a of others) assert.match(a.docs, /^https:\/\//, `${a.name} says where it is from`);
  // the message as an argument, each in the tool's own way
  assert.deepEqual(launchOf('copilot', { file: '/bin/copilot' }).args, ['-i', FIRST_MESSAGE]);
  assert.deepEqual(launchOf('grok', { file: '/bin/grok', message: '--version' }).args, ['--', '--version']);
  assert.deepEqual(launchOf('droid', { file: '/bin/droid', message: 'hello there' }).args, ['hello there']);
  assert.deepEqual(launchOf('antigravity', { file: '/bin/agy', message: 'hi' }).args, ['--prompt-interactive', 'hi']);
  assert.equal(launchOf('copilot', { file: '/bin/copilot' }).typed, null);
  // a tool with no such argument is started plainly and the message is for its terminal
  const amp = launchOf('amp', { file: '/bin/amp', message: 'Write the footer' });
  assert.deepEqual([amp.args, amp.typed], [[], 'Write the footer']);
  const kiro = launchOf('kiro', { file: '/bin/kiro-cli' });
  assert.deepEqual([kiro.args, kiro.typed], [['chat', '--tui'], FIRST_MESSAGE]);
  assert.deepEqual(launchOf('rovo', { file: '/bin/acli', first: false }), {
    file: '/bin/acli',
    args: ['rovodev', 'run'],
    env: {},
    typed: null,
  });
  // none of them is asked to continue a conversation: started plainly instead
  assert.deepEqual(launchOf('aider', { file: '/bin/aider', resume: true }).args, []);

  // typed in: once the tool wrote something and then nothing for a moment
  const procs = [];
  const fakePty = () => ({
    spawn: () => {
      const proc = {
        wrote: [],
        onData: (fn) => (proc.data = fn),
        onExit: (fn) => (proc.exit = fn),
        write: (d) => proc.wrote.push(d),
        kill: () => {},
      };
      procs.push(proc);
      return proc;
    },
  });
  const terminals = createTerminals({ emit: () => {}, pty: fakePty, sayDelayMs: 10 });
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const t = terminals.start({ workspaceId: 'w1', cwd: '/', title: 'Amp', kind: 'agent', agent: 'amp', file: '/bin/amp', env: {} });
  terminals.sayAtRest(t.id, 'Write the footer', { restMs: 60, mostMs: 5000, everyMs: 10 });
  await wait(100);
  assert.deepEqual(procs[0].wrote, [], 'a tool that has shown nothing yet is not typed to');
  procs[0].data('Welcome to Amp');
  await wait(30);
  procs[0].data('\n> ');
  assert.deepEqual(procs[0].wrote, [], 'nor one that is still writing');
  await wait(140);
  assert.deepEqual(procs[0].wrote, ['Write the footer', '\r']);
  // a tool that never writes gets it after the longest wait; one that ended gets nothing
  const quiet = terminals.start({
    workspaceId: 'w1',
    cwd: '/',
    title: 'Goose',
    kind: 'agent',
    agent: 'goose',
    file: '/bin/goose',
    env: {},
  });
  terminals.sayAtRest(quiet.id, 'hello', { restMs: 60, mostMs: 80, everyMs: 10 });
  const gone = terminals.start({ workspaceId: 'w1', cwd: '/', title: 'Kilo', kind: 'agent', agent: 'kilo', file: '/bin/kilo', env: {} });
  terminals.sayAtRest(gone.id, 'hello', { restMs: 20, mostMs: 80, everyMs: 10 });
  procs[2].exit({ exitCode: 0 });
  await wait(160);
  assert.deepEqual(procs[1].wrote, ['hello', '\r']);
  assert.deepEqual(procs[2].wrote, []);
});

test('the brief says what to build, where, and what never to push', () => {
  const brief = briefOf({
    task_id: 12,
    task: {
      id: 12,
      title: 'Add a pricing page',
      description: 'Three plans.',
      acceptance: 'The page lists three plans.',
      checklist: ['Monthly and yearly'],
      sent_back_because: 'The yearly price is missing.',
    },
    branches: { start_from: 'dev', push_to: 'own/task-12', never_push_to: ['dev', 'main'] },
    rules: ['Never put a key in a commit.'],
    // the checks as Orkosi's take answers them: where the list is and how an entry is read
    checks: {
      declared_in: 'package.json at the root of the repository, under orkosi.ciMirror',
      entry: 'Each entry reads <directory>:<script>: run "npm run <script>" in that directory (a dot is the root).',
      without_a_list: 'A repository with no such list: run the lint, typecheck and test scripts.',
      a_red_that_is_not_yours: 'A check that fails only in files your branch did not change was red before your work.',
    },
  });
  // without the repository's own list the tool is told where to look and what to run instead
  assert.match(
    brief,
    /## Checks Orkosi runs after the hand back\n\nOrkosi runs these on your work and sends the task back when one of them is red\./,
  );
  assert.match(brief, /- The list is in package\.json at the root of the repository, under orkosi\.ciMirror\./);
  assert.match(brief, /- A repository with no such list: run the lint, typecheck and test scripts\./);
  // with it, every command is named: a check nobody ran is what sends a task back
  const repoDir = tmp();
  fs.writeFileSync(
    path.join(repoDir, 'package.json'),
    JSON.stringify({ orkosi: { ciMirror: ['.:lint', '.:typecheck', 'server:test', '../escape:x', 'no-colon', 7] } }),
  );
  assert.deepEqual(declaredChecks(repoDir), [
    { dir: '.', script: 'lint' },
    { dir: '.', script: 'typecheck' },
    { dir: 'server', script: 'test' },
  ]);
  assert.deepEqual(declaredChecks(path.join(repoDir, 'none')), []);
  const named = briefOf({ task: { id: 1, title: 'T' }, branches: {}, checks: { without_a_list: 'Run lint.' } }, declaredChecks(repoDir));
  assert.match(named, /- `npm run typecheck` at the root of the repository\n- `npm run test` in `server`/);
  assert.ok(!named.includes('Run lint.'), 'the words for a repository without a list are left out when it has one');
  assert.match(named, /A check that cannot run on this computer/);
  for (const part of [
    '# Task 12: Add a pricing page',
    'Three plans.',
    '- Monthly and yearly',
    'The yearly price is missing.',
    '`own/task-12`',
    'Never push to: dev, main',
    '- Never put a key in a commit.',
  ]) {
    assert.ok(brief.includes(part), `the brief has: ${part}`);
  }
  assert.ok(!briefOf({ task: { id: 1, title: 'T' }, branches: {} }).includes('## Checklist'), 'an empty part is left out');
  assert.equal(safeName('Orkosi/customer-harbor-cafe'), 'customer-harbor-cafe');
  assert.equal(safeName('../../etc'), 'etc');
  assert.equal(safeName(''), 'product');
});

test('git: a refusal of GitHub is explained in words a person can act on', () => {
  assert.equal(explain('remote: Permission to Orkosi/x.git denied to someone.', ['push']).code, 'GIT_AUTH');
  assert.match(
    explain('fatal: could not read Username for https://github.com: terminal prompts disabled', ['clone']).message,
    /Sign git in/,
  );
  assert.equal(explain('fatal: unable to access: Could not resolve host: github.com', ['fetch']).code, 'GIT_OFFLINE');
  assert.equal(explain('fatal: not a git repository', ['status']).code, 'GIT_FAILED');
});

test('PATH: the shell’s folders come first, and a tool is found only where it can be run', () => {
  assert.equal(mergePaths(['/a', '/b'].join(path.delimiter), ['/b', '/c'].join(path.delimiter)), ['/a', '/b', '/c'].join(path.delimiter));
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'tool'), '#!/bin/sh\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'notes'), 'text', { mode: 0o644 });
  if (process.platform !== 'win32') {
    assert.equal(which('tool', dir), path.join(dir, 'tool'));
    assert.equal(which('notes', dir), null);
  }
  assert.equal(which('missing', dir), null);
});

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

test('a folder of the person’s own: opened at its top, a branch gets its own folder, and only that folder is ever removed', async () => {
  const dir = fs.realpathSync(tmp());
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(path.join(repo, 'pages'), { recursive: true });
  sh(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  sh(repo, 'add', '-A');
  sh(repo, '-c', 'user.name=T', '-c', 'user.email=t@example.test', 'commit', '-q', '-m', 'first');
  sh(dir, 'clone', '-q', '--bare', repo, path.join(dir, 'remote.git'));
  sh(repo, 'remote', 'add', 'origin', path.join(dir, 'remote.git'));

  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  const git = createGit({ env: async () => process.env });
  const workspaces = createWorkspaces({ api: {}, git, store, envId: () => 'dev' });

  await assert.rejects(workspaces.addFolder(path.join(repo, 'pages'), '', { newIdea: true }), /new empty folder/);
  await assert.rejects(workspaces.addFolder(dir, '', { newIdea: true }), /new empty folder/);
  // picked two folders down: the repository is what opens
  const folder = await workspaces.addFolder(path.join(repo, 'pages'), 'coffee');
  await assert.rejects(workspaces.addFolder(repo, 'books'), /already open/);
  assert.equal(workspaces.byId(folder.id).product, 'coffee');
  assert.equal(folder.dir, repo);
  assert.equal(folder.kind, 'folder');
  assert.deepEqual(
    workspaces.list().map((w) => w.title),
    ['my-site'],
  );
  await assert.rejects(workspaces.handBack({ id: folder.id }), /Only a task of an Orkosi product/);

  // a branch in a folder of its own
  await assert.rejects(workspaces.addWorktree({ fromId: folder.id, branch: '../escape' }), /branch name/);
  const branch = await workspaces.addWorktree({ fromId: folder.id, branch: 'feat/hours' });
  assert.equal(branch.product, 'coffee');
  assert.equal(branch.dir, path.join(dir, 'workspaces', 'local', 'my-site', 'feat-hours'));
  assert.equal(sh(branch.dir, 'branch', '--show-current'), 'feat/hours');
  assert.equal(sh(repo, 'branch', '--show-current'), 'main', 'the folder it came from stays where it was');

  // work there: seen, saved, sent
  fs.writeFileSync(path.join(branch.dir, 'hours.md'), 'Monday to Friday\n');
  let now = await workspaces.status(branch.id);
  assert.deepEqual([now.uncommitted, now.ahead, now.branch], [1, 0, 'feat/hours']);
  await assert.rejects(workspaces.commit({ id: branch.id, message: ' ' }), /few words/);
  now = await workspaces.commit({ id: branch.id, message: 'Add the opening hours' });
  assert.deepEqual([now.uncommitted, now.ahead, now.commits[0].subject], [0, 1, 'Add the opening hours']);
  await workspaces.push(branch.id);
  assert.equal(sh(path.join(dir, 'remote.git'), 'log', '--format=%s', '-1', 'feat/hours'), 'Add the opening hours');

  // unsaved work is never removed without a yes
  fs.writeFileSync(path.join(branch.dir, 'draft.md'), 'not saved\n');
  await assert.rejects(workspaces.remove(branch.id), (err) => err.code === 'UNSAVED_WORK');
  assert.equal(fs.existsSync(branch.dir), true);
  await workspaces.remove(branch.id, { force: true });
  assert.equal(fs.existsSync(branch.dir), false);

  // the person's own folder is only forgotten, whatever it holds
  fs.writeFileSync(path.join(repo, 'unsaved.md'), 'mine\n');
  await workspaces.remove(folder.id);
  assert.equal(fs.existsSync(path.join(repo, 'unsaved.md')), true);
  assert.deepEqual(workspaces.list(), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a coding tool that worked and went quiet waits for the person, until they look or type', async () => {
  const procs = [];
  const fakePty = () => ({
    spawn: () => {
      const proc = {
        onData: (fn) => (proc.data = fn),
        onExit: (fn) => (proc.exit = fn),
        write: () => {},
        resize: () => {},
        kill: () => {},
      };
      procs.push(proc);
      return proc;
    },
  });
  const events = [];
  const asked = [];
  const terminals = createTerminals({
    emit: (channel, payload) => channel === 'terminal:activity' && events.push(payload.activity),
    pty: fakePty,
    onWaiting: (session) => asked.push(session.title),
    quietMs: 50,
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tool = terminals.start({ workspaceId: 'w1', cwd: '/', title: 'Claude Code', kind: 'agent', file: '/bin/tool', env: {} });
  const shell = terminals.start({ workspaceId: 'w1', cwd: '/', title: 'Terminal', kind: 'shell', env: {} });
  // each terminal is told as it starts, with its first state (a row drawn before it existed learns of it)
  assert.deepEqual(events, ['idle', 'idle']);
  events.length = 0;

  procs[0].data('x'.repeat(200));
  procs[1].data('y'.repeat(200)); // a plain terminal never asks for anybody
  assert.deepEqual(events, ['working']);
  await wait(1300);
  assert.deepEqual(events, ['working', 'waiting']);
  assert.deepEqual(asked, ['Claude Code']);
  assert.equal(terminals.waiting(), 1);

  terminals.seen(tool.id);
  assert.equal(terminals.waiting(), 0);

  // typing is echoed back: that is the person, not the tool
  terminals.write(tool.id, 'add the opening hours');
  procs[0].data('add the opening hours and more text on the line');
  assert.equal(terminals.list('w1')[0].activity, 'idle');
  terminals.write(tool.id, '\r');
  procs[0].data('z'.repeat(200));
  assert.equal(terminals.list('w1')[0].activity, 'working');

  // the bell asks at once; a tool that ends while at work asks too
  procs[0].data('\x07');
  assert.equal(terminals.waiting(), 1);
  terminals.write(tool.id, 'y\r');
  assert.equal(terminals.waiting(), 0);
  procs[0].data('w'.repeat(200));
  procs[0].exit({ exitCode: 0 });
  assert.equal(terminals.waiting(), 1);
  assert.equal(terminals.list('w1').find((t) => t.id === shell.id).activity, 'idle');
  terminals.closeAll();
});

test('addresses: the pull request page of a branch, and what counts as this computer', () => {
  const page = 'https://github.com/acme/harbor-cafe/compare/feat/hours?expand=1';
  assert.equal(pullRequestUrl('https://github.com/acme/harbor-cafe.git\n', 'feat/hours'), page);
  assert.equal(pullRequestUrl('git@github.com:acme/harbor-cafe.git', 'feat/hours'), page);
  assert.equal(pullRequestUrl('/tmp/remote.git', 'feat/hours'), null);

  assert.equal(isLocalAddress('http://localhost:5173/'), true);
  assert.equal(isLocalAddress('http://127.0.0.1:3000/menu'), true);
  assert.equal(isLocalAddress('https://localhost.evil.example/'), false);
  assert.equal(isLocalAddress('file:///etc/passwd'), false);
});

test('continuing: each tool reopens the last conversation of the folder and gets no first message', () => {
  const again = launchOf('claude', { file: '/bin/claude', resume: true, mcpConfig: '/tmp/mcp.json' });
  assert.deepEqual(again.args, ['--mcp-config', '/tmp/mcp.json', '--continue']);
  const named = launchOf('claude', { file: '/bin/claude', resume: true, sessionId: 'sess-4242', settings: '/tmp/hooks.json' });
  assert.deepEqual(named.args, ['--settings', '/tmp/hooks.json', '--resume', 'sess-4242']);
  // the other tools continue their most recent conversation of the folder, each in its own words
  assert.deepEqual(launchOf('codex', { file: '/bin/codex', resume: true }).args, ['resume', '--last']);
  assert.deepEqual(launchOf('codex', { file: '/bin/codex', resume: true, hookScript: '/h.sh' }).args.slice(-2), ['resume', '--last']);
  assert.deepEqual(launchOf('gemini', { file: '/bin/gemini', resume: true }).args, ['--resume']);
  assert.deepEqual(launchOf('cursor', { file: '/bin/cursor-agent', resume: true }).args, ['--continue']);
  assert.deepEqual(launchOf('opencode', { file: '/bin/opencode', resume: true }).args, ['--continue']);
  assert.equal(
    AGENTS.every((a) => Boolean(a.canResume) === !a.more),
    true,
  );
});

test('a tool’s own report: each moment of a session reads as working, asking or finished', () => {
  const of = (hook_event_name, more = {}) => statusOf({ hook_event_name, session_id: 'sess-4242', ...more });
  assert.deepEqual(of('SessionStart'), { activity: null, why: null, sessionId: 'sess-4242' });
  assert.equal(of('UserPromptSubmit').activity, 'working');
  assert.equal(of('PreToolUse', { tool_name: 'Edit' }).activity, 'working');
  assert.deepEqual(
    [of('PreToolUse', { tool_name: 'AskUserQuestion' }).activity, of('PreToolUse', { tool_name: 'AskUserQuestion' }).why],
    ['waiting', 'asks'],
  );
  assert.equal(of('PermissionRequest').why, 'asks');
  assert.equal(of('Notification', { message: 'Claude needs your permission to use Bash' }).why, 'asks');
  assert.equal(of('Notification', { message: 'Claude has been idle' }).activity, null);
  // the notice a minute after a finished turn is no request (seen with the real tool on 22 December 2026: the chat
  // said "asks for you in its terminal" over a conversation that was done)
  assert.equal(of('Notification', { notification_type: 'idle_prompt', message: 'Claude is waiting for your input' }).activity, null);
  assert.equal(of('Notification', { message: 'Claude is waiting for your input' }).activity, null);
  assert.equal(
    of('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Write' }).why,
    'asks',
  );
  assert.deepEqual([of('Stop').activity, of('Stop').why], ['waiting', 'done']);
  assert.equal(of('SessionEnd').activity, 'idle');
  assert.equal(statusOf({ type: 'agent-turn-complete' }).why, 'done');
  assert.equal(statusOf({ hook_event_name: 'Stop', session_id: '../../etc' }).sessionId, null);
  assert.equal(statusOf('nonsense').activity, null);
});

test('the listener for those reports: this computer only, the run’s own token, and the person’s settings untouched', async () => {
  const dir = tmp();
  const files = installHookFiles(path.join(dir, 'hooks'));
  const settings = JSON.parse(fs.readFileSync(files.claudeSettings, 'utf8'));
  assert.deepEqual(Object.keys(settings.hooks), [...CLAUDE_EVENTS]);
  // (on Windows the tool is told to run the Node script with PowerShell, which every Windows has; sh is never assumed)
  const quoted = (s) => `'${String(s).replace(/'/g, "''")}'`;
  assert.equal(
    settings.hooks.Stop[0].hooks[0].command,
    windows
      ? `$env:ELECTRON_RUN_AS_NODE='1'; & ${quoted(process.execPath)} ${quoted(files.nodeScript)}`
      : `sh ${JSON.stringify(files.script)}`,
  );
  assert.equal(settings.hooks.PreToolUse[0].matcher, '*');
  if (!windows) assert.equal(fs.statSync(files.script).mode & 0o777, 0o700);

  const got = [];
  const server = await createHookServer({ onEvent: (terminalId, payload) => got.push([terminalId, payload.hook_event_name]) });
  const post = (headers, body = '{"hook_event_name":"Stop"}') =>
    fetch(`http://127.0.0.1:${server.port}/hook`, { method: 'POST', headers, body }).then((r) => r.status);
  const terminal = '0b2c7a52-6c1f-4a55-9d2e-0d6a2f1f7b11';
  assert.equal(await post({ Authorization: 'Bearer wrong', 'X-Orkosi-Terminal': terminal }), 403);
  assert.equal(await post({ Authorization: `Bearer ${server.token}`, 'X-Orkosi-Terminal': '../x' }), 403);
  assert.equal(await post({ Authorization: `Bearer ${server.token}`, 'X-Orkosi-Terminal': terminal }, 'not json'), 200);
  assert.equal(await post({ Authorization: `Bearer ${server.token}`, 'X-Orkosi-Terminal': terminal }), 200);
  assert.deepEqual(got, [[terminal, 'Stop']]);

  // the script itself, as a tool runs it: the event on its standard input (the shell one here, the Node one on Windows)
  execFileSync(windows ? process.execPath : 'sh', [windows ? files.nodeScript : files.script], {
    input: '{"hook_event_name":"PermissionRequest"}',
    env: { ...process.env, ORKOSI_HOOK_PORT: String(server.port), ORKOSI_HOOK_TOKEN: server.token, ORKOSI_TERMINAL_ID: terminal },
  });
  for (let i = 0; i < 40 && got.length < 2; i += 1) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(got[1], [terminal, 'PermissionRequest']);
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a terminal whose tool reports its state is no longer guessed at', () => {
  const procs = [];
  const fakePty = () => ({
    spawn: (_file, _args, opts) => {
      const proc = { env: opts.env, onData: (fn) => (proc.data = fn), onExit: (fn) => (proc.exit = fn), write: () => {}, kill: () => {} };
      procs.push(proc);
      return proc;
    },
  });
  const asked = [];
  const terminals = createTerminals({ emit: () => {}, pty: fakePty, onWaiting: (s) => asked.push(s.why), quietMs: 50 });
  const tool = terminals.start({
    workspaceId: 'w1',
    cwd: '/',
    title: 'Claude Code',
    kind: 'agent',
    agent: 'claude',
    file: '/bin/tool',
    env: {},
  });
  assert.equal(procs[0].env.ORKOSI_TERMINAL_ID, tool.id, 'the tool can name its terminal');

  const fresh = terminals.report(tool.id, statusOf({ hook_event_name: 'SessionStart', session_id: 'sess-4242' }));
  assert.equal(fresh.sessionId, 'sess-4242');
  assert.equal(terminals.report(tool.id, statusOf({ hook_event_name: 'UserPromptSubmit', session_id: 'sess-4242' })), null);
  assert.equal(terminals.list('w1')[0].activity, 'working');
  procs[0].data('\x07'); // a bell of a tool that reports for itself changes nothing
  assert.equal(terminals.list('w1')[0].activity, 'working');
  terminals.report(tool.id, statusOf({ hook_event_name: 'PermissionRequest' }));
  terminals.report(tool.id, statusOf({ hook_event_name: 'PostToolUse' }));
  terminals.report(tool.id, statusOf({ hook_event_name: 'Stop' }));
  assert.deepEqual(asked, ['asks', 'done']);
  assert.equal(terminals.report('no-such-terminal', statusOf({ hook_event_name: 'Stop' })), null);
  terminals.closeAll();
});

test('a project says what a new folder needs: its setup script and the untracked files to bring along', () => {
  const dir = tmp();
  const repo = path.join(dir, 'repo');
  const fresh = path.join(dir, 'fresh');
  fs.mkdirSync(path.join(repo, '.vscode'), { recursive: true });
  fs.mkdirSync(fresh);
  assert.equal(setupScriptOf(repo), null);
  fs.writeFileSync(path.join(repo, 'orca.yaml'), 'scripts:\n  setup: |\n    npm ci\n    npm run build\n');
  assert.equal(setupScriptOf(repo), 'npm ci\nnpm run build');
  fs.writeFileSync(path.join(fresh, 'orca.yaml'), 'scripts: [not, a, map');
  assert.equal(setupScriptOf(fresh), null, 'a file that cannot be read is no script');

  fs.writeFileSync(path.join(repo, '.env'), 'KEY=1\n');
  fs.writeFileSync(path.join(repo, '.vscode', 'settings.json'), '{}\n');
  fs.writeFileSync(
    path.join(repo, '.worktreeinclude'),
    '# local files\n.env\n.vscode/settings.json\n../outside\n/etc/passwd\n*.pem\n.git/config\nmissing.txt\n',
  );
  assert.deepEqual(includedPaths(repo), ['.env', path.join('.vscode', 'settings.json'), 'missing.txt']);
  fs.writeFileSync(path.join(fresh, '.env'), 'KEY=mine\n');
  assert.deepEqual(copyIncluded(repo, fresh), [path.join('.vscode', 'settings.json')]);
  assert.equal(fs.readFileSync(path.join(fresh, '.env'), 'utf8'), 'KEY=mine\n', 'what is already there is kept');

  const runner = writeSetupRunner({ script: 'echo one\nfalse\necho never', dir: path.join(dir, 'data') });
  let out = '';
  try {
    execFileSync('bash', [runner], { encoding: 'utf8', stdio: 'pipe' });
  } catch (err) {
    out = err.stdout;
  }
  assert.equal(out, 'one\n', 'the script stops at the first command that fails');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a commit of the chosen files only, names as they are, and a branch brought up to date when that only moves it forward', async () => {
  const dir = fs.realpathSync(tmp());
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  fs.writeFileSync(path.join(repo, 'old name.md'), 'A page that keeps its text when it is renamed.\n');
  sh(repo, 'add', '-A');
  sh(repo, '-c', 'user.name=T', '-c', 'user.email=t@example.test', 'commit', '-q', '-m', 'first');
  sh(dir, 'clone', '-q', '--bare', repo, path.join(dir, 'remote.git'));
  sh(repo, 'remote', 'add', 'origin', path.join(dir, 'remote.git'));
  sh(repo, 'fetch', '-q', 'origin');
  sh(repo, 'branch', '-q', '--set-upstream-to=origin/main');

  const store = createStore({ dir: path.join(dir, 'profile') });
  const git = createGit({ env: async () => process.env });
  const workspaces = createWorkspaces({ api: {}, git, store, envId: () => 'dev' });
  const folder = await workspaces.addFolder(repo);
  const uncommitted = async () => (await workspaces.status(folder.id)).files.filter((f) => !f.committed);

  // three changes: a name with spaces and an arrow in it, a changed file, a renamed one
  fs.writeFileSync(path.join(repo, ARROW_NAME), 'Monday to Friday\n');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n\nWith opening hours.\n');
  sh(repo, 'mv', 'old name.md', 'new name.md');
  assert.deepEqual(
    (await uncommitted()).map((f) => [f.status, f.path, f.from || null]).sort((a, b) => a[1].localeCompare(b[1])),
    [
      ['R', 'new name.md', 'old name.md'],
      ['??', ARROW_NAME, null],
      ['M', 'README.md', null],
    ].sort((a, b) => a[1].localeCompare(b[1])),
  );

  // only the chosen ones are saved; the other stays changed and unsaved, its text untouched
  await assert.rejects(workspaces.commit({ id: folder.id, message: 'Nothing', files: [] }), /at least one file/);
  await assert.rejects(workspaces.commit({ id: folder.id, message: 'Nothing', files: ['not-changed.md'] }), /at least one file/);
  let now = await workspaces.commit({ id: folder.id, message: 'Opening hours page', files: [ARROW_NAME, 'new name.md'] });
  assert.equal(now.uncommitted, 1);
  assert.deepEqual(
    (await uncommitted()).map((f) => [f.status, f.path]),
    [['M', 'README.md']],
  );
  assert.equal(fs.readFileSync(path.join(repo, 'README.md'), 'utf8'), '# My site\n\nWith opening hours.\n');
  // (git is asked for the names as they are, not in its quoted form for a name with a character outside ASCII)
  assert.deepEqual(sh(repo, '-c', 'core.quotepath=off', 'show', '--name-status', '--format=%s', '-M', 'HEAD').split('\n').filter(Boolean), [
    'Opening hours page',
    'R100\told name.md\tnew name.md',
    `A\t${ARROW_NAME}`,
  ]);
  // all of them named: the same as naming none
  now = await workspaces.commit({ id: folder.id, message: 'Say so', files: ['README.md'] });
  assert.equal(now.uncommitted, 0);
  await workspaces.push(folder.id);

  // somebody else's commit arrives in the repository: the branch is brought forward
  const other = path.join(dir, 'other');
  sh(dir, 'clone', '-q', path.join(dir, 'remote.git'), other);
  const theirs = (file, text, subject) => {
    fs.writeFileSync(path.join(other, file), text);
    sh(other, 'add', '-A');
    sh(other, '-c', 'user.name=O', '-c', 'user.email=o@example.test', 'commit', '-q', '-m', subject);
    sh(other, 'push', '-q', 'origin', 'main');
  };
  assert.equal((await workspaces.update(folder.id)).moved, 0, 'nothing new yet');
  theirs('footer.md', 'The address\n', 'A footer');
  now = await workspaces.update(folder.id);
  assert.equal(now.moved, 1);
  assert.equal(fs.readFileSync(path.join(repo, 'footer.md'), 'utf8'), 'The address\n');

  // a change here in a file the newer commit changes too: left alone, with the reason
  theirs('footer.md', 'The address and the phone\n', 'A phone number');
  fs.writeFileSync(path.join(repo, 'footer.md'), 'My own footer\n');
  await assert.rejects(workspaces.update(folder.id), /Save or take back your changes first/);
  assert.equal(fs.readFileSync(path.join(repo, 'footer.md'), 'utf8'), 'My own footer\n');

  // commits on both sides: never merged silently
  await workspaces.commit({ id: folder.id, message: 'My footer' });
  await assert.rejects(workspaces.update(folder.id), /1 newer commit and this folder has commits of its own/);
  assert.equal(sh(repo, 'log', '--format=%s', '-1'), 'My footer');
});

test('the rest of a project’s own file: its words for an issue, and its clean-up before a folder is removed', async () => {
  const dir = fs.realpathSync(tmp());
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(
    path.join(repo, 'orca.yaml'),
    [
      'scripts:',
      '  setup: npm ci',
      '  archive: |',
      '    echo "stopped the preview of $ORCA_WORKSPACE_NAME" > "$ORCA_ROOT_PATH/../archived.txt"',
      'issueCommand: |',
      '  Fix {{artifact_url}} (issue {{issue}}).',
      '  Write a test first.',
      '',
    ].join('\n'),
  );
  sh(repo, 'add', '-A');
  sh(repo, '-c', 'user.name=T', '-c', 'user.email=t@example.test', 'commit', '-q', '-m', 'first');

  assert.deepEqual(projectOf(repo), {
    setup: 'npm ci',
    archive: 'echo "stopped the preview of $ORCA_WORKSPACE_NAME" > "$ORCA_ROOT_PATH/../archived.txt"',
    issueCommand: 'Fix {{artifact_url}} (issue {{issue}}).\nWrite a test first.',
  });
  assert.deepEqual(projectOf(dir), { setup: null, archive: null, issueCommand: null }, 'no file: nothing');
  const issue = { number: 7, title: 'Show the opening hours', url: 'https://github.com/example/my-site/issues/7' };
  assert.equal(issueCommandOf(repo, issue), 'Fix https://github.com/example/my-site/issues/7 (issue 7).\nWrite a test first.');
  assert.equal(issueCommandOf(repo, { number: 7 }), 'Fix issue #7 (issue 7).\nWrite a test first.', 'an issue without an address is named');
  assert.equal(issueCommandOf(dir, issue), null);

  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  const git = createGit({ env: async () => process.env });
  const workspaces = createWorkspaces({ api: {}, git, store, envId: () => 'dev' });
  const folder = await workspaces.addFolder(repo);

  // a branch started from an issue: the tool is told the project's words, not the app's
  const branch = await workspaces.addWorktree({ fromId: folder.id, branch: 'issue-7', issue });
  assert.equal(branch.firstMessage, 'Fix https://github.com/example/my-site/issues/7 (issue 7).\nWrite a test first.');
  // the clean-up is for a folder the app made; the person's own folder is only ever forgotten, so it has none
  assert.equal(workspaces.archiveOf(folder.id), null);
  const archive = workspaces.archiveOf(branch.id);
  assert.equal(archive.script, projectOf(repo).archive);
  assert.equal(archive.dir, branch.dir);
  assert.deepEqual(archive.env, { ORCA_ROOT_PATH: repo, ORCA_WORKTREE_PATH: branch.dir, ORCA_WORKSPACE_NAME: 'my-site · issue-7' });

  // asked whether it would go: unsaved work refuses, and nothing was removed either way
  await workspaces.remove(branch.id, { dry: true });
  fs.writeFileSync(path.join(branch.dir, 'draft.md'), 'not saved\n');
  await assert.rejects(workspaces.remove(branch.id, { dry: true }), { code: 'UNSAVED_WORK' });
  await workspaces.remove(branch.id, { dry: true, force: true });
  assert.equal(fs.existsSync(path.join(branch.dir, 'draft.md')), true);
  assert.equal(workspaces.list().length, 2);

  // the file a terminal runs for it: the project's commands, then the words that say it went through
  const runner = writeSetupRunner({
    script: archive.script,
    dir: path.join(dir, 'run'),
    name: 'archive-run.sh',
    done: 'Clean-up finished.',
  });
  assert.equal(path.basename(runner), 'archive-run.sh');
  if (process.platform !== 'win32') {
    const out = execFileSync('bash', [runner], { cwd: archive.dir, env: { ...process.env, ...archive.env }, encoding: 'utf8' });
    assert.match(out, /Clean-up finished\./);
    assert.equal(fs.readFileSync(path.join(dir, 'archived.txt'), 'utf8'), 'stopped the preview of my-site · issue-7\n');
  }
});

test('a branch that exists already, and a pull request, are opened as they are in a folder of their own', async () => {
  const dir = fs.realpathSync(tmp());
  const repo = path.join(dir, 'my-site');
  const remote = path.join(dir, 'my-site.git');
  const me = ['-c', 'user.name=T', '-c', 'user.email=t@example.test'];
  fs.mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  sh(repo, 'add', '-A');
  sh(repo, ...me, 'commit', '-q', '-m', 'first');
  const first = sh(repo, 'rev-parse', 'HEAD');
  // a branch of the person's own that is in no folder
  sh(repo, 'branch', 'old-work');
  sh(dir, 'clone', '-q', '--bare', repo, remote);
  sh(repo, 'remote', 'add', 'origin', remote);
  // somebody else's work on the repository: a branch this folder has never seen, and a pull request from a copy
  const other = path.join(dir, 'other');
  sh(dir, 'clone', '-q', remote, other);
  sh(other, 'checkout', '-q', '-b', 'feat/footer');
  fs.writeFileSync(path.join(other, 'footer.md'), 'The address\n');
  sh(other, 'add', '-A');
  sh(other, ...me, 'commit', '-q', '-m', 'A footer');
  const footer = sh(other, 'rev-parse', 'HEAD');
  sh(other, 'push', '-q', 'origin', 'feat/footer');
  sh(other, 'checkout', '-q', '-b', 'theirs', 'main');
  fs.writeFileSync(path.join(other, 'hours.md'), 'Mon to Fri\n');
  sh(other, 'add', '-A');
  sh(other, ...me, 'commit', '-q', '-m', 'The hours');
  const hours = sh(other, 'rev-parse', 'HEAD');
  sh(other, 'push', '-q', 'origin', 'theirs:refs/pull/5/head');
  // and main moved on since
  sh(other, 'checkout', '-q', 'main');
  fs.writeFileSync(path.join(other, 'README.md'), '# My site, newer\n');
  sh(other, ...me, 'commit', '-q', '-am', 'newer');
  sh(other, 'push', '-q', 'origin', 'main');

  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  const git = createGit({ env: async () => process.env });
  const workspaces = createWorkspaces({ api: {}, git, store, envId: () => 'dev' });
  const folder = await workspaces.addFolder(repo);

  // the person's own branch: opened, not started anew (a new one of that name would be refused by git)
  const old = await workspaces.addWorktree({ fromId: folder.id, branch: 'old-work' });
  assert.equal(sh(old.dir, 'branch', '--show-current'), 'old-work');
  assert.equal(old.baseRef, first);
  await assert.rejects(workspaces.addWorktree({ fromId: folder.id, branch: 'main' }), /already open in another folder/);

  // a pull request from the repository itself: fetched, its own branch, following the one it came from
  const pull = {
    number: 4,
    title: 'A footer\nwith the address',
    branch: 'feat/footer',
    base: 'main',
    cross: false,
    url: 'https://github.com/example/my-site/pull/4',
  };
  const opened = await workspaces.addWorktree({ fromId: folder.id, pull });
  assert.equal(sh(opened.dir, 'branch', '--show-current'), 'feat/footer');
  assert.equal(sh(opened.dir, 'rev-parse', 'HEAD'), footer);
  assert.equal(sh(opened.dir, 'rev-parse', '--abbrev-ref', '@{upstream}'), 'origin/feat/footer');
  assert.equal(opened.baseRef, first, 'its changes are measured from where it left main, not from where main is now');
  assert.deepEqual(opened.pull, { number: 4, title: pull.title, url: pull.url });
  assert.equal(
    opened.firstMessage,
    'Review pull request #4 of this repository (A footer with the address). Read it first with: gh pr view 4 and gh pr diff 4. Say what you find. Change nothing unless you are asked to.',
  );
  assert.equal(opened.title, 'my-site · feat/footer');

  // one from somebody's copy of the repository: GitHub's own copy of it, under a name that says which it is
  const far = await workspaces.addWorktree({
    fromId: folder.id,
    pull: { number: 5, title: 'The hours', branch: 'main', base: 'main', cross: true },
  });
  assert.equal(sh(far.dir, 'branch', '--show-current'), 'pr-5');
  assert.equal(sh(far.dir, 'rev-parse', 'HEAD'), hours);
  assert.equal(far.baseRef, first);
  assert.equal(sh(repo, 'branch', '--show-current'), 'main', 'the folder it was asked from is as it was');
  assert.equal(sh(repo, 'rev-parse', 'HEAD'), first);

  // worked on, removed, opened again: the commit made here is still on its branch (GitHub's copy is fetched beside it)
  fs.writeFileSync(path.join(far.dir, 'hours.md'), 'Mon to Sat\n');
  sh(far.dir, ...me, 'commit', '-q', '-am', 'Saturday too');
  const saturday = sh(far.dir, 'rev-parse', 'HEAD');
  await workspaces.remove(far.id);
  const again = await workspaces.addWorktree({
    fromId: folder.id,
    pull: { number: 5, title: 'The hours', branch: 'main', base: 'main', cross: true },
  });
  assert.equal(sh(again.dir, 'rev-parse', 'HEAD'), saturday, 'a commit of the person is never fetched over');

  // the person's own copy of a pull request's branch that is only behind is brought up to the pull request
  await workspaces.remove(opened.id);
  sh(other, 'checkout', '-q', 'feat/footer');
  fs.writeFileSync(path.join(other, 'footer.md'), 'The address and the phone\n');
  sh(other, ...me, 'commit', '-q', '-am', 'The phone');
  const phone = sh(other, 'rev-parse', 'HEAD');
  sh(other, 'push', '-q', 'origin', 'feat/footer');
  const fresh = await workspaces.addWorktree({ fromId: folder.id, pull });
  assert.equal(sh(fresh.dir, 'rev-parse', 'HEAD'), phone);
  // and one that went its own way is not opened as if it were the pull request
  fs.writeFileSync(path.join(fresh.dir, 'footer.md'), 'My own footer\n');
  sh(fresh.dir, ...me, 'commit', '-q', '-am', 'Mine');
  await workspaces.remove(fresh.id);
  fs.writeFileSync(path.join(other, 'footer.md'), 'Theirs, newer\n');
  sh(other, ...me, 'commit', '-q', '-am', 'Theirs');
  sh(other, 'push', '-q', 'origin', 'feat/footer');
  await assert.rejects(workspaces.addWorktree({ fromId: folder.id, pull }), /have gone different ways/);
  assert.equal(sh(repo, 'log', '--format=%s', '-1', 'feat/footer'), 'Mine');

  // a pull request whose branch is gone from the repository: said, and no folder left behind
  await assert.rejects(
    workspaces.addWorktree({ fromId: folder.id, pull: { number: 6, title: 'Gone', branch: 'feat/gone', base: 'main', cross: false } }),
    /no longer on the repository/,
  );
  assert.equal(fs.existsSync(path.join(dir, 'workspaces', 'local', 'my-site', 'feat-gone')), false);
  assert.equal(workspaces.list().length, 3);
});

test('setup and archive run the chosen Git installation’s Bash on Windows, even with spaces in the file name', () => {
  const { setupInvocation } = require('../src/main/setup');
  const env = { PATH: 'C:\\Program Files\\Git\\cmd', PROJECT: 'example' };
  const windows = { platform: 'win32', find: (name, dir) => path.win32.join(dir, name + '.exe') };
  const file = 'D:\\My folder\\archive-run.sh';
  const bash = 'C:\\Program Files\\Git\\bin\\bash.exe';
  assert.deepEqual(setupInvocation(file, env, { ...windows, exists: (name) => name === bash }), {
    file: bash,
    args: ['D:/My folder/archive-run.sh'],
    env: { ...env, PATH: 'C:\\Program Files\\Git\\usr\\bin;' + env.PATH },
  });
  assert.throws(() => setupInvocation(file, env, { ...windows, exists: () => false }), /Git Bash/);
  assert.throws(() => setupInvocation(file, env, { ...windows, find: () => null }), /Git Bash/);
  assert.deepEqual(setupInvocation('/setup.sh', env, { platform: 'linux' }), { file: 'bash', args: ['/setup.sh'], env });
});
