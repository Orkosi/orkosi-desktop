'use strict';

/**
 * workbench.test.js — what the Build place reads and writes beside the terminals, run without Electron: what a
 * coding tool says about itself in its own output (its title, its status report), and the files of a workspace
 * (the list, one file with what it was at the base, a saved edit, a change taken back).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { titleStatus, programStatus, createSignalReader, topicOf, sitesIn } = require('../src/main/term-signals');
const { createTerminals } = require('../src/main/terminals');
const { createFiles } = require('../src/main/files');
const { createGit } = require('../src/main/git');
const { createPullRequests, summaryOf, reviewOf, openThreads, reviewMessage, checksMessage } = require('../src/main/pull-request');
const { createTaskWatch, statusOf } = require('../src/main/task-watch');

// (the native real path: on Windows the temporary folder is named in the short 8.3 form, which git never writes)
const tmp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-test-')));
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const title = (text, end = '\x07') => `\x1b]0;${text}${end}`;

test('a window title says what its tool is doing, and says nothing when it is only a name or a folder', () => {
  // a spinner frame anywhere: at work
  assert.equal(titleStatus('⠋ fix the opening hours'), 'working');
  assert.equal(titleStatus('◐ codex'), 'working');
  // Claude Code at rest, Gemini CLI's four glyphs
  assert.equal(titleStatus('✳ fix the opening hours'), 'idle');
  assert.equal(titleStatus('✦  Working… (my-site)'), 'working');
  assert.equal(titleStatus('⏲  Working… (my-site)'), 'working');
  assert.equal(titleStatus('◇  Ready (my-site)'), 'idle');
  assert.equal(titleStatus('✋  Action Required (my-site)'), 'permission');
  // Cursor Agent's status indicators
  assert.equal(titleStatus('Opening hours - ⏳ Working ...'), 'working');
  assert.equal(titleStatus('Opening hours - ❓ Waiting for you (my-site)'), 'permission');
  assert.equal(titleStatus('Opening hours - 🔐 Waiting for confirmation'), 'permission');
  assert.equal(titleStatus('Opening hours - ✅ Ready'), 'idle');
  // opencode
  assert.equal(titleStatus('OC | opening hours'), 'idle');
  assert.equal(titleStatus('⠹ OC | opening hours'), 'working');
  // words count only beside the name of a tool, and only as whole words
  assert.equal(titleStatus('codex - action required'), 'permission');
  assert.equal(titleStatus('gemini ready'), 'idle');
  assert.equal(titleStatus('codex thinking'), 'working');
  assert.equal(titleStatus('~/work/done'), null);
  assert.equal(titleStatus('fix permission bug'), null);
  assert.equal(titleStatus('codex'), null);
  assert.equal(titleStatus('me@mac: ~/my-site'), null);
  assert.equal(titleStatus(''), null);
});

test('a program status report: the state of the program itself, never of a part of it', () => {
  assert.deepEqual(programStatus('state=working'), { state: 'working', kind: null });
  assert.deepEqual(programStatus('state=blocked:kind=permission'), { state: 'blocked', kind: 'permission' });
  assert.deepEqual(programStatus('app=codex:state=done:progress=100'), { state: 'done', kind: null });
  assert.equal(programStatus('?'), null, 'the question a terminal is asked is not a report');
  assert.equal(programStatus('id=agents/a1:state=working'), null, 'a sub-agent does not decide the state');
  assert.equal(programStatus('state=sleeping'), null);
  assert.equal(programStatus('nonsense'), null);
});

test('the reader finds titles and reports in the stream, across pieces, and tells a real bell from the end of a title', () => {
  const feed = createSignalReader();
  assert.deepEqual(feed(`hello ${title('⠋ working on it')} more`), { states: ['working'], bell: false, title: '⠋ working on it' });
  // a title cut in two pieces, ended the other way
  assert.deepEqual(feed('text \x1b]2;✋  Action'), { states: [], bell: false, title: null });
  assert.deepEqual(feed(' Required (my-site)\x1b\\ tail').states, ['permission']);
  // the escape itself cut off
  assert.deepEqual(feed('abc\x1b').states, []);
  assert.deepEqual(feed(']7501;state=done\x1b\\').states, ['idle']);
  // several in one piece, in order
  assert.deepEqual(feed(`${title('⠙ a')}\x1b]7501;state=blocked:kind=question\x07${title('✳ a')}`).states, [
    'working',
    'permission',
    'idle',
  ]);
  // the bell that ends a title is not a bell; one in the text is
  assert.equal(feed(title('my-site')).bell, false);
  assert.equal(feed('look here\x07').bell, true);
  // a sequence that never ends is dropped, not kept for ever
  assert.deepEqual(feed(`\x1b]0;${'x'.repeat(5000)}`).states, []);
  assert.deepEqual(feed(title('⠋ again')).states, ['working']);
});

test('a tool that says its state in its own output is believed, and no longer guessed at', async () => {
  const procs = [];
  const fakePty = () => ({
    spawn: () => {
      const proc = { onData: (fn) => (proc.data = fn), onExit: (fn) => (proc.exit = fn), write: () => {}, kill: () => {} };
      procs.push(proc);
      return proc;
    },
  });
  const asked = [];
  const terminals = createTerminals({ emit: () => {}, pty: fakePty, onWaiting: (s) => asked.push(s.why), quietMs: 50 });
  const state = () => terminals.list('w1')[0];
  const start = (kind) =>
    terminals.start({
      workspaceId: kind === 'agent' ? 'w1' : 'w2',
      cwd: '/',
      title: 'Tool',
      kind,
      agent: 'gemini',
      file: '/bin/tool',
      env: {},
    });
  start('agent');

  // a title that only says "at rest" decides nothing: the screen is still what is read
  procs[0].data(title('◇  Ready (my-site)'));
  assert.equal(state().activity, 'idle');
  // at work, by its title; a long quiet stretch (a slow command) is still work
  procs[0].data(`${title('✦  Working… (my-site)')}${'x'.repeat(100)}`);
  assert.equal(state().activity, 'working');
  await new Promise((r) => setTimeout(r, 1300));
  assert.equal(state().activity, 'working', 'quiet is not "waiting" for a tool that says its own state');
  // it asks for the person; the bell that ends the title is not an alarm of its own
  procs[0].data(title('✋  Action Required (my-site)'));
  assert.deepEqual([state().activity, state().why], ['waiting', 'asks']);
  procs[0].data(title('✦  Working… (my-site)'));
  assert.equal(state().activity, 'working');
  // at rest after work: finished
  procs[0].data(title('◇  Ready (my-site)'));
  assert.deepEqual([state().activity, state().why], ['waiting', 'done']);
  assert.deepEqual(asked, ['asks', 'done']);

  // Codex's status report does the same
  terminals.seen(state().id);
  procs[0].data('\x1b]7501;state=working\x1b\\');
  assert.equal(state().activity, 'working');
  procs[0].data('\x1b]7501;state=blocked:kind=permission\x1b\\');
  assert.deepEqual([state().activity, state().why], ['waiting', 'asks']);
  procs[0].data('\x1b]7501;state=done\x1b\\');
  assert.deepEqual([state().activity, state().why], ['waiting', 'asks'], 'only work that ends reads as finished');

  // a tool that only reports "finished" (Codex's notice) is believed for that moment and read from its output again
  terminals.seen(state().id);
  procs[0].data('\x1b]7501;state=working\x1b\\');
  terminals.report(state().id, { activity: 'waiting', why: 'done', sessionId: null, partial: true });
  assert.deepEqual([state().activity, state().why], ['waiting', 'done']);
  procs[0].data('\x1b]7501;state=working\x1b\\');
  assert.equal(state().activity, 'working', 'its next turn is seen');

  // a plain terminal: a spinner in a title is some program of the person's, not a coding tool
  start('shell');
  procs[1].data(title('⠋ npm install'));
  assert.equal(terminals.list('w2')[0].activity, 'idle');
  // and the end of its title is not a bell: nobody is asked for
  assert.equal(terminals.waiting(), 0);
  terminals.closeAll();
});

test('the files of a workspace: the list, a file with what it was, a saved edit, a change taken back, nothing outside', async () => {
  const dir = tmp();
  const repo = path.join(dir, 'my-site');
  fs.mkdirSync(path.join(repo, 'pages'), { recursive: true });
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.name', 'Me');
  sh(repo, 'config', 'user.email', 'me@example.test');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  fs.writeFileSync(path.join(repo, 'pages', 'index.html'), '<h1>Hello</h1>\n');
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\n');
  sh(repo, 'add', '-A');
  sh(repo, 'commit', '-q', '-m', 'first version');
  sh(repo, 'checkout', '-q', '-b', 'feat/hours');
  fs.writeFileSync(path.join(repo, 'pages', 'index.html'), '<h1>Hello</h1>\n<p>Open 8 to 18</p>\n');
  sh(repo, 'commit', '-q', '-am', 'opening hours');
  // not committed yet: an edit, a new file, and a folder that is ignored
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n\nWith opening hours.\n');
  fs.writeFileSync(path.join(repo, 'hours.md'), 'Monday to Friday\n');
  fs.mkdirSync(path.join(repo, 'node_modules', 'x'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'node_modules', 'x', 'index.js'), '');

  const ws = { id: 'w1', dir: repo };
  const files = createFiles({
    workspaces: { byId: (id) => (id === 'w1' ? ws : null), baseOf: async () => 'main' },
    git: createGit({ env: async () => process.env }),
  });

  assert.deepEqual(await files.list('w1'), ['.gitignore', 'README.md', 'hours.md', 'pages/index.html']);

  // text is found in the files, whatever its case; never in what the project ignores
  fs.writeFileSync(path.join(repo, 'node_modules', 'x', 'index.js'), 'opening hours in a package\n');
  assert.deepEqual(await files.search('w1', 'OPEN 8'), [{ path: 'pages/index.html', line: 2, text: '<p>Open 8 to 18</p>' }]);
  assert.deepEqual(
    (await files.search('w1', 'opening hours')).map((hit) => `${hit.path}:${hit.line}`),
    ['README.md:3'],
  );
  assert.deepEqual(await files.search('w1', 'x'), [], 'one letter is not a search');
  assert.deepEqual(await files.search('w1', 'nowhere to be found'), []);

  // a committed change is drawn against where the branch left its base
  const page = await files.read('w1', 'pages/index.html');
  assert.equal(page.base, '<h1>Hello</h1>\n');
  assert.equal(page.text, '<h1>Hello</h1>\n<p>Open 8 to 18</p>\n');
  assert.equal(page.uncommitted, false);
  const readme = await files.read('w1', 'README.md');
  assert.deepEqual([readme.base, readme.uncommitted], ['# My site\n', true]);
  const fresh = await files.read('w1', 'hours.md');
  assert.deepEqual([fresh.base, fresh.text, fresh.uncommitted], [null, 'Monday to Friday\n', true]);
  assert.equal((await files.read('w1', 'gone.md')).missing, true);

  // an edit is saved in place
  fs.chmodSync(path.join(repo, 'hours.md'), 0o755);
  await files.write('w1', 'hours.md', 'Monday to Saturday\n', fresh.text);
  await assert.rejects(files.write('w1', 'hours.md', 'stale edit', fresh.text), { code: 'FILE_CONFLICT' });
  await assert.rejects(files.write('w1', 'hours.md', 'same length', 'Sunday to Saturday\n'), { code: 'FILE_CONFLICT' });
  await assert.rejects(files.write('w1', 'hours.md', 'no snapshot'), { code: 'FILE_CONFLICT' });
  assert.equal(fs.readFileSync(path.join(repo, 'hours.md'), 'utf8'), 'Monday to Saturday\n');
  // (a file's mode is a POSIX thing; Windows has none to keep)
  if (process.platform !== 'win32')
    assert.equal(fs.statSync(path.join(repo, 'hours.md')).mode & 0o777, 0o755, 'the file keeps its permissions');
  await files.write('w1', 'hours.md', 'é', 'Monday to Saturday\n');
  assert.equal(fs.readFileSync(path.join(repo, 'hours.md'), 'utf8'), 'é');
  await files.write('w1', 'hours.md', '', 'é');
  assert.equal(fs.readFileSync(path.join(repo, 'hours.md'), 'utf8'), '');
  await files.write('w1', 'hours.md', 'Monday to Saturday\n', '');
  await assert.rejects(files.write('w1', 'not-there.md', 'x'), /no longer there/);

  // a change taken back: the file of the last commit returns, a new file goes, a commit is never touched
  assert.deepEqual(await files.discard('w1', 'README.md'), { path: 'README.md', discarded: true });
  assert.equal(fs.readFileSync(path.join(repo, 'README.md'), 'utf8'), '# My site\n');
  await files.discard('w1', 'hours.md');
  assert.equal(fs.existsSync(path.join(repo, 'hours.md')), false);
  assert.deepEqual(await files.discard('w1', 'pages/index.html'), { path: 'pages/index.html', discarded: false });
  assert.equal(fs.readFileSync(path.join(repo, 'pages', 'index.html'), 'utf8'), '<h1>Hello</h1>\n<p>Open 8 to 18</p>\n');
  assert.equal(sh(repo, 'status', '--porcelain'), '');

  // nothing outside the folder: not by "..", not by an absolute path, not through a link, not git's own folder
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'not yours\n');
  fs.symlinkSync(dir, path.join(repo, 'way-out'));
  fs.symlinkSync('.git', path.join(repo, 'inner')); // (a link inside the folder that leads into git's own)
  const config = fs.readFileSync(path.join(repo, '.git', 'config'), 'utf8');
  for (const bad of [
    '../secret.txt',
    path.join(dir, 'secret.txt'),
    'way-out/secret.txt',
    '.git/config',
    'inner/config',
    'inner/hooks/x',
    '',
  ]) {
    await assert.rejects(files.read('w1', bad), /outside/, bad);
    await assert.rejects(files.write('w1', bad, 'x'), /outside/, bad);
    await assert.rejects(files.discard('w1', bad), /outside/, bad);
  }
  assert.equal(fs.readFileSync(path.join(dir, 'secret.txt'), 'utf8'), 'not yours\n');
  assert.equal(fs.readFileSync(path.join(repo, '.git', 'config'), 'utf8'), config);
  fs.unlinkSync(path.join(repo, 'inner')); // (a link is taken away as a link, on every system)

  // a file that is not text, and a folder with no history
  fs.writeFileSync(path.join(repo, 'logo.bin'), Buffer.from([0, 1, 2, 3]));
  assert.deepEqual([(await files.read('w1', 'logo.bin')).binary, (await files.read('w1', 'logo.bin')).text], [true, null]);
  const plain = path.join(dir, 'notes');
  fs.mkdirSync(path.join(plain, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(plain, 'todo.txt'), 'buy milk\n');
  fs.writeFileSync(path.join(plain, 'node_modules', 'skip.js'), '');
  ws.dir = plain;
  assert.deepEqual(await files.list('w1'), ['todo.txt']);
  assert.deepEqual([(await files.read('w1', 'todo.txt')).base, (await files.read('w1', 'todo.txt')).text], [null, 'buy milk\n']);
  await assert.rejects(files.discard('w1', 'todo.txt'), /no history/);
  assert.deepEqual(await files.search('w1', 'MILK'), [{ path: 'todo.txt', line: 1, text: 'buy milk' }]);
});

test('a pull request: its state and what its checks say, read with the person’s own gh, and plain words when there is none', async () => {
  const pr = {
    number: 12,
    title: 'Add the opening hours',
    state: 'OPEN',
    isDraft: false,
    url: 'https://github.com/example/my-site/pull/12',
    reviewDecision: 'REVIEW_REQUIRED',
    statusCheckRollup: [
      { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'SUCCESS' },
      { __typename: 'CheckRun', name: 'tests', status: 'COMPLETED', conclusion: 'FAILURE' },
      { __typename: 'CheckRun', name: 'build', status: 'IN_PROGRESS', conclusion: '' },
      { __typename: 'CheckRun', name: 'docs', status: 'COMPLETED', conclusion: 'SKIPPED' },
      { __typename: 'StatusContext', context: 'deploy/preview', state: 'PENDING' },
      { __typename: 'StatusContext', context: 'security', state: 'ERROR' },
    ],
  };
  const read = summaryOf(pr);
  assert.deepEqual(read.checks, { passed: 2, failed: 2, running: 2, total: 6 });
  assert.deepEqual(read.failing, ['tests', 'security']);
  assert.deepEqual([read.number, read.state, read.review, read.url], [12, 'OPEN', 'REVIEW_REQUIRED', pr.url]);
  assert.equal(summaryOf({ ...pr, isDraft: true }).state, 'DRAFT');
  assert.equal(summaryOf({ ...pr, url: 'javascript:alert(1)' }).url, null, 'only a web address is ever opened');
  assert.deepEqual(summaryOf({ number: 3, state: 'MERGED' }).checks, { passed: 0, failed: 0, running: 0, total: 0 });

  const calls = [];
  const answers = [];
  const pulls = (found) =>
    createPullRequests({
      find: async () => found,
      env: async () => ({ PATH: '/bin' }),
      run: (file, args, opts, done) => {
        calls.push({ file, args, cwd: opts.cwd, prompt: opts.env.GH_PROMPT_DISABLED });
        const [err, out, said] = answers.shift();
        done(err, out, said);
      },
    });
  // no gh on the computer: nothing is run
  assert.deepEqual(await pulls(null).of('/repo', 'feat/hours'), { available: false, found: false });
  assert.equal(calls.length, 0);
  // a branch with a pull request
  answers.push([null, JSON.stringify(pr), '']);
  const found = await pulls('/bin/gh').of('/repo', 'feat/hours');
  assert.equal(found.number, 12);
  assert.deepEqual(calls[0].args.slice(0, 3), ['pr', 'view', 'feat/hours']);
  assert.deepEqual([calls[0].cwd, calls[0].prompt], ['/repo', '1'], 'gh is never left waiting on a question nobody sees');
  // none yet, gh not signed in, and an answer that is not what was asked for
  answers.push([new Error('exit 1'), '', 'no pull requests found for branch "feat/hours"']);
  assert.deepEqual(await pulls('/bin/gh').of('/repo', 'feat/hours'), { available: true, found: false, why: 'none' });
  answers.push([new Error('exit 4'), '', 'To get started with GitHub CLI, please run:  gh auth login']);
  assert.equal((await pulls('/bin/gh').of('/repo', 'feat/hours')).why, 'signed-out');
  answers.push([null, 'not json', '']);
  assert.equal((await pulls('/bin/gh').of('/repo', 'feat/hours')).found, false);
  assert.equal((await pulls('/bin/gh').of('/repo', '')).found, false, 'no branch, no question');
});

test('tasks handed back are followed in Orkosi: a new state is noted once, and shipped or sent back is news', async () => {
  const list = [
    { id: 'dev:501', kind: 'task', taskId: 501, state: 'handed_back', title: 'Opening hours' },
    { id: 'dev:502', kind: 'task', taskId: 502, state: 'building', title: 'Menu page' },
    { id: 'dev:503', kind: 'task', taskId: 503, state: 'handed_back', title: 'Contact form', orkosiStatus: 'review' },
    { id: 'f1', kind: 'folder', dir: '/x' },
  ];
  const answers = { 501: { status: 'review' }, 503: { status: 'review' } };
  const asked = [];
  const changes = [];
  let connected = false;
  const watch = createTaskWatch({
    workspaces: {
      list: () => list,
      remember: (id, patch) =>
        Object.assign(
          list.find((w) => w.id === id),
          patch,
        ),
    },
    api: {
      getTask: async (id) => {
        asked.push(id);
        if (!answers[id]) throw new Error('offline');
        return answers[id];
      },
    },
    connected: () => connected,
    onChange: (change) => changes.push([change.workspace.taskId, change.status, change.news]),
  });

  // not connected: Orkosi is not asked
  assert.deepEqual(await watch.look(), []);
  assert.deepEqual(asked, []);
  // only handed-back tasks are asked about; a first state is noted, without news
  connected = true;
  await watch.look();
  assert.deepEqual(asked, [501, 503]);
  assert.deepEqual(changes, [[501, 'review', null]]);
  assert.equal(list[0].orkosiStatus, 'review');
  // nothing new: nothing said
  await watch.look();
  assert.equal(changes.length, 1);
  // sent back and shipped are news, said once each. A task its owner builds comes back to its owner as a row on
  // hold (Orkosi never rebuilds it): that is read as sent back, while a hold of any other kind is not news
  answers[501] = { status: 'on_hold', built_by: { state: 'sent_back' } };
  answers[503] = { status: 'merged' };
  await watch.look();
  await watch.look();
  const sentBack = 'was sent back by Orkosi: its checks or its review ask for changes';
  assert.deepEqual(changes.slice(1), [
    [501, 'fix_needed', sentBack],
    [503, 'merged', 'was shipped'],
  ]);
  assert.deepEqual(
    [{ status: 'fix_needed' }, { status: 'on_hold', built_by: { state: 'with_you' } }, { status: 'on_hold' }, {}, null].map(statusOf),
    ['fix_needed', 'on_hold', 'on_hold', null, null],
  );
  // Orkosi cannot be reached for one task: the others are still read
  delete answers[501];
  answers[503] = { status: 'done' };
  await watch.look();
  assert.deepEqual(changes[3], [503, 'done', 'is done']);
});

test('open issues: read with the person’s own gh; one gives a branch its name and the tool its first message', async () => {
  const { createIssues, issuesOf, branchOf, messageOf } = require('../src/main/issues');
  const raw = [
    {
      number: 7,
      title: 'Show the opening hours — on the “Contact” page!',
      labels: [{ name: 'bug' }, { name: 'good first issue' }],
      url: 'https://github.com/example/my-site/issues/7',
    },
    { number: 9, title: 'Footer', labels: [], url: 'javascript:alert(1)' },
    { number: 'x', title: 'not an issue' },
  ];
  const [first, second] = issuesOf(raw);
  assert.deepEqual(first, { number: 7, title: raw[0].title, labels: ['bug', 'good first issue'], url: raw[0].url });
  assert.equal(second.url, null, 'only an https address is kept');
  assert.equal(issuesOf(raw).length, 2);
  assert.equal(branchOf(first), 'issue-7-show-the-opening-hours-on-the-contact-pa');
  assert.equal(branchOf({ number: 3, title: '???' }), 'issue-3');
  assert.match(
    messageOf(first),
    /^Work on issue #7 of this repository \(Show the opening hours — on the “Contact” page!\)\. Read it first with: gh issue view 7\./,
  );
  assert.equal(messageOf({ number: 2, title: 'two\nlines' }).includes('\n'), false, 'one line, whatever the title says');

  const calls = [];
  const answer = { err: null, stdout: JSON.stringify(raw), stderr: '' };
  const issues = createIssues({
    find: async () => '/bin/gh',
    env: async () => ({ PATH: '/bin' }),
    run: (file, args, opts, done) => {
      calls.push([file, args.join(' '), opts.cwd, opts.env.GH_PROMPT_DISABLED]);
      done(answer.err, answer.stdout, answer.stderr);
    },
  });
  assert.equal((await issues.list('/site')).issues.length, 2);
  assert.deepEqual(calls[0], ['/bin/gh', 'issue list --state open --limit 30 --json number,title,labels,url,updatedAt', '/site', '1']);
  Object.assign(answer, { err: new Error('exit 4'), stderr: 'To get started with GitHub CLI, please run:  gh auth login' });
  assert.deepEqual(await issues.list('/site'), { available: true, why: 'signed-out', issues: [] });
  assert.deepEqual(await createIssues({ find: async () => null, env: async () => ({}) }).list('/site'), { available: false, issues: [] });
});

test('open pull requests: read with the person’s own gh, and only a branch name git would take is kept', async () => {
  const { createIssues, pullsOf, pullMessageOf } = require('../src/main/issues');
  const raw = [
    {
      number: 14,
      title: 'A footer with the address',
      headRefName: 'feat/footer',
      baseRefName: 'main',
      isCrossRepository: false,
      isDraft: true,
      url: 'https://github.com/example/my-site/pull/14',
      author: { login: 'ana' },
      headRefOid: 'ABCDEF0123456789abcdef0123456789abcdef01',
    },
    { number: 15, title: 'From a copy', headRefName: 'main', baseRefName: 'main', isCrossRepository: true, url: 'javascript:alert(1)' },
    { number: 16, title: 'A name that is an option', headRefName: '--upload-pack=touch /tmp/x', baseRefName: 'main' },
    { number: 17, title: 'Dots', headRefName: 'a/../b', baseRefName: 'main' },
    { number: 'x', title: 'not one', headRefName: 'ok' },
  ];
  const found = pullsOf(raw);
  assert.deepEqual(found, [
    {
      number: 14,
      title: raw[0].title,
      branch: 'feat/footer',
      base: 'main',
      cross: false,
      draft: true,
      by: 'ana',
      url: raw[0].url,
      sha: 'abcdef0123456789abcdef0123456789abcdef01', // the commit at its head, as a trigger tells an update by it
    },
    { number: 15, title: 'From a copy', branch: 'main', base: 'main', cross: true, draft: false, by: '', url: null, sha: null },
  ]);
  assert.equal(
    pullMessageOf({ number: 3, title: 'A\x1b]0;title\x07 with\ttabs\nand \x1b[31mcolour' }),
    'Review pull request #3 of this repository (A ]0;title with tabs and [31mcolour). Read it first with: gh pr view 3 and gh pr diff 3. Say what you find. Change nothing unless you are asked to.',
    'nothing of a title reaches a terminal as a sequence of its own',
  );
  assert.match(
    pullMessageOf(found[0]),
    /^Review pull request #14 of this repository \(A footer with the address\)\. Read it first with: gh pr view 14/,
  );

  const calls = [];
  const answer = { err: null, stdout: JSON.stringify(raw), stderr: '' };
  const issues = createIssues({
    find: async () => '/bin/gh',
    env: async () => ({ PATH: '/bin' }),
    run: (file, args, opts, done) => {
      calls.push([file, args.join(' '), opts.cwd]);
      done(answer.err, answer.stdout, answer.stderr);
    },
  });
  assert.equal((await issues.pulls('/site')).pulls.length, 2);
  assert.deepEqual(calls[0], [
    '/bin/gh',
    'pr list --state open --limit 30 --json number,title,headRefName,baseRefName,isCrossRepository,isDraft,url,author,headRefOid',
    '/site',
  ]);
  Object.assign(answer, { err: new Error('exit 4'), stderr: 'To get started with GitHub CLI, please run:  gh auth login' });
  assert.deepEqual(await issues.pulls('/site'), { available: true, why: 'signed-out', pulls: [] });
  assert.deepEqual(await createIssues({ find: async () => null, env: async () => ({}) }).pulls('/site'), { available: false, pulls: [] });
});

test('a pull request is opened with the person’s own words, and what its review asks for becomes a message for the tool', async () => {
  const calls = [];
  const answers = [];
  const pulls = createPullRequests({
    find: async () => '/bin/gh',
    env: async () => ({ PATH: '/bin' }),
    run: (file, args, opts, done) => {
      calls.push({ args, cwd: opts.cwd, shell: opts.shell });
      const [err, out, said] = answers.shift();
      done(err, out, said);
    },
  });

  // opened: the words go to gh as they are, never through a shell
  answers.push([null, 'Creating pull request for feat/hours into main\nhttps://github.com/example/my-site/pull/14\n', '']);
  const title = 'Add the hours; $(rm -rf ~) "quoted"';
  assert.equal(
    await pulls.create('/repo', { branch: 'feat/hours', title: `  ${title} `, body: 'What it does', draft: true }),
    'https://github.com/example/my-site/pull/14',
  );
  assert.deepEqual(calls[0].args, ['pr', 'create', '--head', 'feat/hours', '--title', title, '--body', 'What it does', '--draft']);
  assert.ok(!calls[0].shell);
  await assert.rejects(pulls.create('/repo', { branch: 'feat/hours', title: ' ' }), /Give the pull request a title/);
  await assert.rejects(pulls.create('/repo', { branch: '', title: 'Hours' }), /not on a branch/);
  assert.equal(calls.length, 1, 'nothing was run for those');
  // what gh refuses is said in words a person can act on
  answers.push([new Error('exit 1'), '', 'aborted: you must first push the current branch to a remote, or use the --head flag']);
  await assert.rejects(pulls.create('/repo', { branch: 'feat/hours', title: 'Hours' }), /Push the branch first/);
  answers.push([new Error('exit 4'), '', 'To get started with GitHub CLI, please run:  gh auth login']);
  await assert.rejects(pulls.create('/repo', { branch: 'feat/hours', title: 'Hours' }), /not signed in/);
  answers.push([new Error('exit 1'), '', 'a pull request for branch "feat/hours" into branch "main" already exists']);
  await assert.rejects(pulls.create('/repo', { branch: 'feat/hours', title: 'Hours' }), /already exists/);

  // the review: threads on lines of the change, and the words of each review
  const answer = {
    data: {
      repository: {
        pullRequest: {
          reviewThreads: {
            nodes: [
              {
                isResolved: false,
                isOutdated: false,
                path: 'contact.html',
                line: 12,
                comments: {
                  nodes: [
                    { author: { login: 'ana' }, body: 'Saturday is missing.\nPlease add it.', createdAt: '2026-12-22T10:00:00Z' },
                    { author: { login: 'rui' }, body: 'And Sunday is closed.', createdAt: '2026-12-22T10:05:00Z' },
                  ],
                },
              },
              {
                isResolved: true,
                isOutdated: false,
                path: 'a.css',
                line: 3,
                comments: { nodes: [{ author: { login: 'ana' }, body: 'Done already' }] },
              },
              {
                isResolved: false,
                isOutdated: true,
                path: 'b.css',
                line: null,
                originalLine: 9,
                comments: { nodes: [{ author: null, body: 'Old line' }] },
              },
              {
                isResolved: false,
                isOutdated: false,
                path: 'README.md',
                line: null,
                comments: { nodes: [{ author: { login: 'ana' }, body: 'Say where the shop is' }] },
              },
              {
                isResolved: false,
                isOutdated: false,
                path: 'empty.md',
                line: 1,
                comments: { nodes: [{ author: { login: 'ana' }, body: '  ' }] },
              },
            ],
          },
          reviews: {
            nodes: [
              {
                author: { login: 'ana' },
                state: 'CHANGES_REQUESTED',
                body: 'Close, two things left.',
                submittedAt: '2026-12-22T10:06:00Z',
              },
              { author: { login: 'rui' }, state: 'COMMENTED', body: '', submittedAt: '2026-12-22T10:07:00Z' },
              { author: { login: 'bot' }, state: 'APPROVED', body: 'Looks fine to me.' },
            ],
          },
        },
      },
    },
  };
  answers.push([null, JSON.stringify(answer), '']);
  const said = await pulls.review('/repo', 'https://github.com/example/my-site/pull/12');
  const asked = calls.at(-1).args;
  assert.deepEqual(asked.slice(0, 2), ['api', 'graphql']);
  assert.deepEqual(asked.slice(-6), ['-f', 'owner=example', '-f', 'repo=my-site', '-F', 'number=12']);
  assert.equal(said.threads.length, 4);
  assert.deepEqual(
    said.threads.map((t) => [t.path, t.line, t.resolved, t.outdated, t.comments.length]),
    [
      ['contact.html', 12, false, false, 2],
      ['a.css', 3, true, false, 1],
      ['b.css', 9, false, true, 1],
      ['README.md', null, false, false, 1],
    ],
  );
  assert.equal(said.threads[2].comments[0].by, 'someone');
  assert.deepEqual(
    said.reviews.map((r) => [r.by, r.state]),
    [
      ['ana', 'CHANGES_REQUESTED'],
      ['bot', 'APPROVED'],
    ],
  );
  assert.deepEqual(
    openThreads(said).map((t) => t.path),
    ['contact.html', 'README.md'],
    'what was resolved, or is about a line that changed since, asks for nothing',
  );

  // the message the tool gets: who asked what and where, and the same closing words as every message of the app
  assert.equal(
    reviewMessage({ number: 12 }, said),
    [
      'The review of pull request #12 of this branch asks for changes:',
      '- ana: Close, two things left.',
      '- In contact.html, line 12: ana: Saturday is missing. Please add it. / rui: And Sunday is closed.',
      '- In README.md: ana: Say where the shop is',
      'Change the code to answer them. Commit your work on the current branch when it is done. Do not push.',
    ].join('\n'),
  );
  assert.equal(
    reviewMessage({ number: 12 }, { threads: [said.threads[1]], reviews: [said.reviews[1]] }),
    null,
    'nothing is asked: nothing is sent',
  );
  assert.equal(reviewMessage({ number: 12 }, reviewOf(null)), null);

  // an address that is not a pull request of GitHub is never asked about; an answer that cannot be read is nothing
  const before = calls.length;
  assert.deepEqual(await pulls.review('/repo', 'https://example.test/x/y/pull/1'), { threads: [], reviews: [] });
  assert.equal(calls.length, before);
  answers.push([new Error('exit 1'), '', 'HTTP 502']);
  assert.deepEqual(await pulls.review('/repo', 'https://github.com/example/my-site/pull/12'), { threads: [], reviews: [] });

  // checks that failed
  assert.match(
    checksMessage({ number: 12, failing: ['tests'] }),
    /^The check tests failed on pull request #12 of this branch\. Read what it says \(gh pr checks 12, .*Do not push\.$/,
  );
  assert.match(checksMessage({ number: 12, failing: ['tests', 'lint'] }), /^These checks tests, lint failed .* Read what they say/);
  assert.equal(checksMessage({ number: 12, failing: [] }), null);
});

test('a tool’s window title names its tab when it says what the conversation is about, and only then', () => {
  // the mark in front (a spinner, a state) is not part of it
  assert.equal(topicOf('✳ fix the opening hours'), 'fix the opening hours');
  assert.equal(topicOf('⠋  fix   the opening hours '), 'fix the opening hours');
  assert.equal(topicOf('Opening hours - ⏳ Working ...'), 'Opening hours');
  assert.equal(topicOf('Opening hours - ❓ Waiting for you (my-site)'), 'Opening hours');
  // the tool's own name, its state, a shell, a folder: no topic
  for (const title of [
    '✳ Claude Code',
    'claude',
    'codex',
    '◇  Ready (my-site)',
    '✦  Working… (my-site)',
    '✋  Action Required (my-site)',
    'OpenCode',
    'zsh',
    '~/sites/my-site',
    '/Users/ana/my-site',
    'ana@mac:~/my-site',
    'my-site/pages',
    '',
    '⠋',
    'ab',
  ]) {
    assert.equal(topicOf(title), null, title);
  }
  assert.equal(topicOf(`✳ ${'long '.repeat(60)}`).length <= 120, true);

  // a terminal that hears such a title says so once, and keeps it
  const sent = [];
  const procs = [];
  const terminals = createTerminals({
    emit: (channel, payload) => sent.push([channel, payload]),
    pty: () => ({
      spawn: () => {
        const proc = { onData: (fn) => (proc.data = fn), onExit: () => {}, write: () => {}, resize: () => {}, kill: () => {} };
        procs.push(proc);
        return proc;
      },
    }),
  });
  const term = terminals.start({
    workspaceId: 'w1',
    cwd: os.tmpdir(),
    title: 'Claude Code',
    kind: 'agent',
    agent: 'claude',
    file: 'claude',
    args: [],
  });
  const shell = terminals.start({ workspaceId: 'w1', cwd: os.tmpdir(), title: 'Terminal', kind: 'shell' });
  const topics = () => sent.filter(([channel]) => channel === 'terminal:topic').map(([, payload]) => [payload.id, payload.topic]);
  procs[0].data(title('✳ Claude Code'));
  assert.deepEqual(topics(), []);
  procs[0].data(title('⠋ fix the opening hours'));
  procs[0].data(title('✳ fix the opening hours'));
  assert.deepEqual(topics(), [[term.id, 'fix the opening hours']], 'said once, not at every turn of the spinner');
  assert.equal(terminals.list('w1').find((t) => t.id === term.id).topic, 'fix the opening hours');
  // a plain shell's title is its folder or its program: never a topic
  procs[1].data(title('vim notes about the hours'));
  assert.deepEqual(topics().length, 1);
  assert.equal(terminals.list('w1').find((t) => t.id === shell.id).topic, null);
});

test('a site of this computer a program says it serves is found in what it prints', () => {
  assert.deepEqual(sitesIn('  \x1b[32m➜\x1b[0m  Local:   \x1b[36mhttp://localhost:\x1b[1m5173\x1b[22m/\x1b[0m\r\n'), [
    'http://localhost:5173/',
  ]);
  assert.deepEqual(
    sitesIn('Listening on http://0.0.0.0:3000.'),
    ['http://localhost:3000'],
    'every address of the computer is this computer',
  );
  assert.deepEqual(sitesIn('see (http://127.0.0.1:8080/docs/a?b=1), then http://[::1]:4321'), [
    'http://127.0.0.1:8080/docs/a?b=1',
    'http://[::1]:4321',
  ]);
  assert.deepEqual(
    sitesIn('https://example.com http://localhost http://192.168.1.4:3000 http://localhost:5'),
    [],
    'nothing else is offered',
  );
});
