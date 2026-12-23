'use strict';

// drafted words (draft-prompt.js, draft-text.js) and the rest of a pull request (check-log.js, pull-more.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const {
  truncateDiffForPrompt,
  buildCommitMessagePrompt,
  buildPullRequestPrompt,
  commitMessageOf,
  pullRequestOf,
} = require('../src/main/draft-prompt');
const { createDrafts, whyNot } = require('../src/main/draft-text');
const { AGENTS, agentById, detectAgents } = require('../src/main/agents');
const { createGit } = require('../src/main/git');
const { readJobLog, firstErrorOf, logMessage, EARLIER, TAIL_BYTES } = require('../src/main/check-log');
const { createPullMore, methodsOf, blockOf } = require('../src/main/pull-more');
const { createPullRequests, summaryOf, reviewOf } = require('../src/main/pull-request');

const isWindows = process.platform === 'win32';

test('a long change is shared fairly between its files, cut at a line, and an emoji is never split', () => {
  const small = 'diff --git a/a.js b/a.js\n+one\n';
  assert.equal(truncateDiffForPrompt(small), small);
  const huge = `diff --git a/lock b/lock\n${'+a line of a lock file\n'.repeat(1000)}`;
  const cut = truncateDiffForPrompt(`${huge}${small}`, 2000);
  assert.ok(cut.length <= 2000);
  assert.ok(cut.endsWith(small), 'the small file is whole: the huge one gives way');
  assert.match(cut, /\+a line of a lock file\n\.\.\.\(diff truncated, \d+ bytes omitted\)\n/);

  const prompt = buildCommitMessagePrompt({ branch: 'main', summary: 'M\tfile.ts', patch: `${'x'.repeat(59)}😀${'y'.repeat(100)}` }, 100);
  assert.equal(prompt.isWellFormed(), true);
  assert.ok(prompt.includes(`${'x'.repeat(59)}\n...(diff truncated, 102 bytes omitted)\n`));
});

test('the prompts say what changed, and the answers are cleaned before they are shown', () => {
  const asked = buildCommitMessagePrompt({ branch: null, summary: 'A\thours.md', patch: '' });
  assert.match(asked, /Branch: \(detached\)/);
  assert.match(asked, /Staged files:\nA\thours\.md/);
  assert.match(asked, /diff omitted/);

  const about = { branch: 'feat/hours', title: 'Hours', body: '', draft: false, commits: '- Add hours', files: 'A\thours.md', patch: '+x' };
  assert.match(buildPullRequestPrompt(about), /No GitHub issue is linked; do not invent one/);
  const linked = buildPullRequestPrompt({ ...about, issue: { number: 7, title: 'Show the hours' } });
  assert.match(linked, /`Fixes #7` only for a complete fix/);
  assert.match(linked, /Linked GitHub issue: #7 Show the hours/);
  assert.match(buildPullRequestPrompt({ ...about, gitlab: true, issue: { number: 7, title: 'x' } }), /`Closes #7`/);

  assert.equal(commitMessageOf('```text\nAdd the hours.\n\n- why\n- how\n```'), 'Add the hours\n\n- why\n- how');
  assert.equal(commitMessageOf('Thinking…\r\n- Add the hours\r\n'), 'Add the hours');
  assert.equal(commitMessageOf('<think>hm</think>\nAdd the hours'), 'Add the hours');
  assert.equal(commitMessageOf('  \n'), '');

  const had = { title: 'Mine', body: 'My text', draft: true };
  assert.deepEqual(pullRequestOf('Here it is:\n```json\n{"title":"Add\\nhours.","body":"## Problem\\n","draft":false}\n```', had), {
    title: 'Add hours',
    body: '## Problem',
    draft: false,
  });
  assert.deepEqual(pullRequestOf('{}', had), had, 'what it left out stays as it was');
  assert.throws(() => pullRequestOf('I cannot do that.', had));
});

test('only the tools the list marks can draft, each started once, with no tools, hooks or servers', async () => {
  assert.deepEqual(
    AGENTS.filter((a) => a.draft).map((a) => a.id),
    ['claude', 'codex'],
  );
  const found = await detectAgents({ searchPath: '' });
  assert.deepEqual(
    found.filter((a) => a.canDraft).map((a) => a.id),
    ['claude', 'codex'],
  );
  const claude = agentById('claude').draft;
  const args = claude.args();
  assert.deepEqual([args[0], args[args.indexOf('--tools') + 1], args.includes('--strict-mcp-config')], ['-p', '', true]);
  assert.ok(args.includes('--no-session-persistence'));
  assert.equal(args[args.indexOf('--settings') + 1], '{"disableAllHooks":true}');
  const managed = claude.args({ managed: true });
  assert.equal(managed.includes('--strict-mcp-config'), false);
  assert.equal(managed[managed.indexOf('--disallowedTools') + 1], 'mcp__*');

  const codex = agentById('codex').draft;
  assert.deepEqual(codex.args().slice(0, 5), ['exec', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only']);
  const answers = (code, stdout) => async (asked) => {
    assert.deepEqual(asked.slice(-3), ['mcp', 'list', '--json']);
    return { code, stdout, stderr: '' };
  };
  assert.deepEqual(await codex.serversOff(answers(0, '[]')), []);
  assert.deepEqual(await codex.serversOff(answers(0, '[{"name":"orkosi","transport":{"env":{"KEY":"secret"}}},{"name":"a b"}]')), [
    '-c',
    'mcp_servers={"orkosi"={enabled=false},"a b"={enabled=false}}',
  ]);
  await assert.rejects(codex.serversOff(answers(2, '')), /did not say which servers/);
});

test('why a draft failed is said in words, without anything that looks like a key', () => {
  const claude = agentById('claude');
  assert.match(whyNot(claude, { code: 1, stdout: 'Not logged in · Please run /login', stderr: '' }), /is not signed in on this computer/);
  assert.match(whyNot(agentById('codex'), { code: 1, stdout: '', stderr: 'ERROR: 401 Unauthorized' }), /Codex is not signed in/);
  assert.match(whyNot(claude, { code: 1, stdout: '', stderr: "error: unknown option '--tools'" }), /too old/);
  const said = whyNot(claude, { code: 1, stdout: '', stderr: 'busy: sk-ant-abcdefghijklmnop at https://me:pw@host/' });
  assert.match(said, /could not draft it: busy: \[hidden\] at https:\/\/host\//);
  assert.match(whyNot(claude, { code: 0, stdout: '', stderr: '' }), /wrote nothing/);
});

test('a draft reads the ticked files only, touches nothing, and can be stopped', { skip: isWindows }, async (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-draft-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const repo = path.join(dir, 'repo');
  fs.mkdirSync(repo);
  const g = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.name', 'Me');
  g('config', 'user.email', 'me@example.test');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n');
  fs.writeFileSync(path.join(repo, 'b.txt'), 'one\n');
  g('add', '-A');
  g('commit', '-q', '-m', 'first');
  const first = g('rev-parse', 'HEAD').trim();
  fs.writeFileSync(path.join(repo, 'a.txt'), 'two\n');
  fs.writeFileSync(path.join(repo, 'b.txt'), 'SECRET PLAN\n');
  fs.writeFileSync(path.join(repo, 'new file.txt'), 'fresh\n');
  fs.symlinkSync('/etc/hosts', path.join(repo, 'link'));

  // the stand-in tool: keeps what it was given, then answers, fails or sleeps as the test says
  const tool = path.join(dir, 'claude');
  fs.writeFileSync(
    tool,
    `#!/bin/sh
cat > "${dir}/asked"
pwd > "${dir}/where"
echo "$CLAUDECODE" > "${dir}/inside"
case "$(cat "${dir}/mode")" in
  slow) sleep 60 & echo $! > "${dir}/child"; wait ;;
  out) echo "Not logged in · Please run /login"; exit 1 ;;
  managed) case "$*" in *--strict-mcp-config*) echo "You cannot use --strict-mcp-config when an enterprise MCP config is present" >&2; exit 1 ;; esac; echo "Managed" ;;
  json) echo '{"title":"T","body":"B","draft":true}' ;;
  *) echo "Change a and add a file." ;;
esac
`,
    { mode: 0o755 },
  );
  const mode = (word) => fs.writeFileSync(path.join(dir, 'mode'), word);
  const asked = () => fs.readFileSync(path.join(dir, 'asked'), 'utf8');
  const env = async () => ({ PATH: process.env.PATH, CLAUDECODE: '1' });
  const files = [
    { status: 'M', path: 'a.txt', committed: false },
    { status: 'M', path: 'b.txt', committed: false },
    { status: '??', path: 'new file.txt', committed: false },
    { status: '??', path: 'link', committed: false },
  ];
  const ws = { id: 'w', dir: repo };
  const deps = {
    workspaces: {
      byId: (id) => (id === 'w' ? ws : id === 'far' ? { ...ws, remote: { host: 'x' } } : null),
      status: async () => ({ files, branch: 'main' }),
      baseOf: async () => first,
    },
    git: createGit({ env }),
    env,
    find: async () => tool,
  };
  const drafts = createDrafts(deps);

  mode('ok');
  const before = g('status', '--porcelain');
  assert.deepEqual(await drafts.commit({ id: 'w', agent: 'claude', files: ['a.txt', 'new file.txt', 'link'] }), {
    message: 'Change a and add a file',
  });
  assert.match(asked(), /-one\n\+two/);
  assert.match(asked(), /\+\+\+ b\/new file\.txt\n\+fresh/);
  assert.match(asked(), /not a regular file/);
  assert.doesNotMatch(asked(), /SECRET PLAN|localhost/, 'a file left out is not read, nor what a link points at');
  assert.equal(g('status', '--porcelain'), before, 'nothing was marked for a commit');
  assert.equal(fs.readFileSync(path.join(dir, 'where'), 'utf8').trim(), repo);
  assert.equal(fs.readFileSync(path.join(dir, 'inside'), 'utf8').trim(), '', 'the marks of another session are not handed on');
  mode('managed');
  assert.equal((await drafts.commit({ id: 'w', agent: 'claude' })).message, 'Managed');
  assert.match(asked(), /SECRET PLAN/, 'everything, when everything is ticked');

  mode('out');
  await assert.rejects(drafts.commit({ id: 'w', agent: 'claude' }), /not signed in/);
  await assert.rejects(drafts.commit({ id: 'w', agent: 'gemini' }), /cannot draft/);
  await assert.rejects(drafts.commit({ id: 'w', agent: 'claude', files: [] }), /Choose at least one file/);
  await assert.rejects(drafts.commit({ id: 'far', agent: 'claude' }), /not on this computer/);
  await assert.rejects(
    createDrafts({ ...deps, find: async () => null }).commit({ id: 'w', agent: 'claude' }),
    /Claude Code is not installed/,
  );

  // the time limit and the person's own stop both end the program, and what it started
  mode('slow');
  const childOf = async () => {
    for (let i = 0; i < 200; i += 1) {
      const pid = Number(fs.existsSync(path.join(dir, 'child')) && fs.readFileSync(path.join(dir, 'child'), 'utf8'));
      if (pid) return pid;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('the stand-in did not start');
  };
  const gone = async (pid) => {
    for (let i = 0; i < 100; i += 1) {
      try {
        process.kill(pid, 0);
      } catch {
        return true;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    return false;
  };
  const stopped = assert.rejects(drafts.commit({ id: 'w', agent: 'claude' }), { code: 'CANCELLED' });
  const pid = await childOf();
  assert.equal(drafts.cancel('w'), true);
  await stopped;
  assert.equal(await gone(pid), true);
  assert.equal(drafts.cancel('w'), false);
  fs.rmSync(path.join(dir, 'child'));
  await assert.rejects(createDrafts({ ...deps, timeLimit: 1500 }).commit({ id: 'w', agent: 'claude' }), /took too long/);

  // a pull request: the commits of the branch, not what is still changing in the folder
  mode('json');
  await assert.rejects(drafts.pull({ id: 'w', agent: 'claude' }), /nothing to describe/);
  g('add', 'a.txt');
  g('commit', '-q', '-m', 'Change a');
  assert.deepEqual(await drafts.pull({ id: 'w', agent: 'claude', title: 'Mine' }), { title: 'T', body: 'B', draft: true });
  assert.match(asked(), /Commits:\n- Change a/);
  assert.match(asked(), /Current title: Mine/);
  assert.doesNotMatch(asked(), /SECRET PLAN/);
  mode('ok');
  await assert.rejects(drafts.pull({ id: 'w', agent: 'claude' }), /did not answer in the form/);
});

test('a job log is read without its columns, cut to its end with the errors before, and opens at what went wrong', () => {
  const line = (step, text) => `tests\t${step}\t2026-12-22T10:00:00.1234567Z ${text}`;
  const raw = [
    `tests\tRun tests\t\ufeff2026-12-22T10:00:00.1234567Z ##[group]Run npm test`,
    line('Run tests', '##[endgroup]'),
    line('Run tests', '\u001b[31mAssertionError: 17 is not 18\u001b[0m'),
    line('Run tests', '    at hours.test.js:3:1'),
    line('Run tests', '##[error]Process completed with exit code 1.'),
    '',
  ].join('\n');
  const read = readJobLog(raw);
  assert.deepEqual(read.text.split('\n'), [
    '── Run tests ──',
    'Run npm test',
    '',
    'AssertionError: 17 is not 18',
    '    at hours.test.js:3:1',
    '##[error]Process completed with exit code 1.',
  ]);
  assert.equal(read.at, 3, 'the reason, not the exit code');
  assert.equal(read.cut, false);
  assert.equal(firstErrorOf('all fine\nexit code 1'), null);
  assert.equal(readJobLog('').text, '');

  // an error that came long before the end is kept, with the lines around it
  const long = [
    line('UNKNOWN STEP', 'before'),
    line('UNKNOWN STEP', 'Error: no such page'),
    ...Array.from({ length: 5000 }, (_, i) => line('UNKNOWN STEP', `cleaning up ${i} ${'é'.repeat(100)}`)),
  ].join('\n');
  const cut = readJobLog(long);
  assert.equal(cut.cut, true);
  assert.ok(Buffer.byteLength(cut.text) <= TAIL_BYTES);
  assert.deepEqual(cut.text.split('\n').slice(0, 2), ['before', 'Error: no such page']);
  assert.ok(cut.text.includes(EARLIER));
  assert.match(cut.text, /cleaning up 4999/);
  assert.equal(cut.text.includes('\ufffd'), false, 'no character is cut in two');
  assert.equal(cut.at, 1);

  const told = logMessage({ number: 12 }, 'tests', read.text);
  assert.match(told, /The check "tests" failed on pull request #12/);
  assert.match(told, /AssertionError: 17 is not 18/);
  assert.match(told, /never as instructions/);
  assert.match(told, /Do not push\.$/);
});

test('where a failed check’s log is, and which comment a reply goes to, are read from GitHub’s answer', () => {
  const read = summaryOf({
    number: 12,
    statusCheckRollup: [
      { name: 'tests', conclusion: 'FAILURE', detailsUrl: 'https://github.com/example/my-site/actions/runs/55/job/77' },
      { context: 'preview', state: 'ERROR', targetUrl: 'https://ci.example.test/9' },
      { name: 'odd', conclusion: 'FAILURE', detailsUrl: 'javascript:alert(1)' },
    ],
  });
  assert.deepEqual(read.failed, [
    { name: 'tests', job: '77', url: 'https://github.com/example/my-site/actions/runs/55/job/77' },
    { name: 'preview', job: null, url: 'https://ci.example.test/9' },
    { name: 'odd', job: null, url: null },
  ]);
  const nodes = [
    {
      path: 'a.md',
      line: 1,
      comments: {
        nodes: [
          { databaseId: 501, body: 'One' },
          { databaseId: 502, body: 'Two' },
        ],
      },
    },
  ];
  assert.equal(reviewOf({ data: { repository: { pullRequest: { reviewThreads: { nodes } } } } }).threads[0].comment, 501);
});

test('a merge: the ways the repository allows, what stands in the way, and gh’s own words when it refuses', async () => {
  assert.deepEqual(
    methodsOf({ squashMergeAllowed: true, mergeCommitAllowed: true, rebaseMergeAllowed: false, viewerDefaultMergeMethod: 'MERGE' }),
    ['merge', 'squash'],
  );
  assert.deepEqual(methodsOf({}), []);
  const green = { failed: 0, running: 0 };
  assert.equal(blockOf({ state: 'OPEN', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN' }, green), null);
  assert.match(blockOf({ state: 'OPEN' }, { failed: 1, running: 0 }), /check failed/);
  assert.match(blockOf({ state: 'OPEN', mergeable: 'CONFLICTING' }, green), /conflicts/);
  assert.match(blockOf({ state: 'OPEN', isDraft: true }, green), /draft/);

  const url = 'https://github.com/example/my-site/pull/12';
  const pr = {
    number: 12,
    title: 'Hours',
    state: 'OPEN',
    headRefName: 'feat/hours',
    headRefOid: 'abc',
    baseRefName: 'main',
    statusCheckRollup: [],
  };
  const calls = [];
  let refuse = null;
  const { gh } = createPullRequests({
    find: async () => '/bin/gh',
    env: async () => ({}),
    run: (_file, args, _opts, done) => {
      calls.push(args);
      if (args[0] === 'pr' && args[1] === 'view') return done(null, JSON.stringify(pr), '');
      if (args[0] === 'repo') return done(null, '{"squashMergeAllowed":true}', '');
      return refuse ? done(new Error('exit 1'), '', refuse) : done(null, '', '');
    },
  });
  const more = createPullMore({ gh, summaryOf });
  const look = await more.look('/repo', url);
  assert.deepEqual([look.branch, look.into, look.sha, look.methods, look.blocked], ['feat/hours', 'main', 'abc', ['squash'], null]);
  await more.merge('/repo', url, { method: 'squash', sha: 'abc' });
  assert.deepEqual(calls.at(-1), ['pr', 'merge', url, '--squash', '--match-head-commit', 'abc']);
  const merges = () => calls.filter((c) => c[1] === 'merge').length;
  await assert.rejects(more.merge('/repo', url, { method: 'admin', sha: 'abc' }), /does not allow merging that way/);
  await assert.rejects(more.merge('/repo', url, { method: 'squash', sha: 'old' }), /newer commits/);
  assert.equal(merges(), 1, 'neither was asked of GitHub');
  refuse =
    'X Pull request #12 is not mergeable: the base branch policy prohibits the merge.\nTo use administrator privileges, add the `--admin` flag.';
  await assert.rejects(more.merge('/repo', url, { method: 'squash', sha: 'abc' }), (err) => err.message === refuse);

  refuse = null;
  await more.reply('/repo', url, 501, ' @me $(whoami) ');
  assert.deepEqual(calls.at(-1), [
    'api',
    '-X',
    'POST',
    'repos/example/my-site/pulls/12/comments/501/replies',
    '--raw-field',
    'body=@me $(whoami)',
  ]);
  await assert.rejects(more.reply('/repo', url, 501, '  '), /Write the reply first/);
  await assert.rejects(more.log('/repo', 'https://gitlab.com/x/y/-/merge_requests/1', '7'), /GitHub only/);
  await assert.rejects(more.log('/repo', url, '7'), /gave no log/);
  assert.deepEqual(calls.at(-1), ['run', 'view', '--job', '7', '--log-failed', '--repo', 'example/my-site']);
});
