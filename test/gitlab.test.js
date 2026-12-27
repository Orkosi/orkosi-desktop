'use strict';

/**
 * gitlab.test.js — a repository of GitLab, without Electron and without a GitLab: which project a remote names, what
 * the person's own glab is asked (a stand-in script answers as GitLab would), the shapes the window is given, what
 * a coding tool is told, and a merge request from somebody's copy opened in a folder of its own with real git.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const {
  createGitLab,
  projectOf,
  hostsOf,
  looksLikeGitLab,
  mergeRequestUrl,
  labSummaryOf,
  labIssueMessage,
  labMergeMessage,
  labReviewMessage,
  labChecksMessage,
} = require('../src/main/gitlab');
const { openThreads } = require('../src/main/pull-request');
const { createStore } = require('../src/main/store');
const { createGit } = require('../src/main/git');
const { createWorkspaces } = require('../src/main/workspaces');
const { FAKE_GLAB } = require('./glab-stand-in');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-gitlab-')));
const sh = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', ...args], { cwd, encoding: 'utf8' }).trim();

test('which project a remote names, which hosts glab knows, and the page that opens a merge request', () => {
  const project = { host: 'gitlab.com', path: 'example/my-site' };
  assert.deepEqual(projectOf('https://gitlab.com/example/my-site.git\n'), project);
  assert.deepEqual(projectOf('git@gitlab.com:example/my-site.git'), project);
  assert.deepEqual(projectOf('ssh://git@gitlab.com:22/example/my-site'), project);
  assert.deepEqual(projectOf('https://oauth2:secret@gitlab.com/example/my-site/'), project, 'what signs in is never part of it');
  // a group inside a group, and a GitLab a company runs itself, on a port of its own
  assert.deepEqual(projectOf('https://git.example.org:8443/shop/web/my-site.git'), {
    host: 'git.example.org:8443',
    path: 'shop/web/my-site',
  });
  for (const not of [
    '',
    '/tmp/remote.git',
    '../remote.git',
    'https://gitlab.com/only-a-name',
    'https://gitlab.com/a/../b',
    'git@gitlab.com:a/b c',
  ])
    assert.equal(projectOf(not), null, not);

  assert.equal(looksLikeGitLab('gitlab.com'), true);
  assert.equal(looksLikeGitLab('gitlab.example.org:8443'), true);
  assert.equal(looksLikeGitLab('code.example.org'), false);
  assert.equal(looksLikeGitLab('notgitlab.com'), false);

  const esc = String.fromCharCode(27);
  assert.deepEqual(
    hostsOf(
      `gitlab.com\n  ${esc}[32m✓${esc}[0m Logged in to gitlab.com as me\n  ✓ Token: ****\nGit.Example.org:\n  x no token\nnot a host\n`,
    ),
    ['gitlab.com', 'git.example.org'],
  );
  assert.deepEqual(hostsOf(''), []);

  assert.equal(
    mergeRequestUrl('git@gitlab.com:example/my-site.git', 'feat/hours'),
    'https://gitlab.com/example/my-site/-/merge_requests/new?merge_request%5Bsource_branch%5D=feat%2Fhours',
  );
  assert.equal(mergeRequestUrl('https://code.example.org/example/my-site.git', 'feat/hours'), null, 'only where the name says GitLab');
  assert.equal(mergeRequestUrl('git@gitlab.com:example/my-site.git', ''), null);
});

test('what a pipeline and a merge request say, in the words of a pull request', () => {
  const of = (mr) => {
    const { state, review, checks, failing } = labSummaryOf(mr, ['unit tests']);
    return { state, review, checks, failing };
  };
  assert.deepEqual(of({ iid: 3, state: 'opened', head_pipeline: { status: 'running' } }), {
    state: 'OPEN',
    review: null,
    checks: { passed: 0, failed: 0, running: 1, total: 1 },
    failing: [],
  });
  assert.deepEqual(of({ iid: 3, state: 'opened', work_in_progress: true, head_pipeline: { status: 'success' } }).state, 'DRAFT');
  assert.deepEqual(of({ iid: 3, state: 'opened', head_pipeline: { status: 'success' } }).checks, {
    passed: 1,
    failed: 0,
    running: 0,
    total: 1,
  });
  assert.deepEqual(of({ iid: 3, state: 'merged' }), {
    state: 'MERGED',
    review: null,
    checks: { passed: 0, failed: 0, running: 0, total: 0 },
    failing: [],
  });
  assert.equal(of({ iid: 3, state: 'closed' }).state, 'CLOSED');
  const red = of({ iid: 3, state: 'opened', detailed_merge_status: 'requested_changes', pipeline: { status: 'canceled' } });
  assert.deepEqual([red.review, red.failing, red.checks.failed], ['CHANGES_REQUESTED', ['unit tests'], 1]);
  assert.deepEqual(labSummaryOf({ iid: 3, state: 'opened', head_pipeline: { status: 'failed' } }).failing, ['the pipeline']);
  assert.equal(labSummaryOf({ iid: 3, web_url: 'javascript:alert(1)' }).url, null, 'only a web address is ever opened');
});

test('glab is asked as GitLab is read: issues, merge requests, the one of a branch, its review; and one is opened', async () => {
  const dir = tmp();
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const { windowsFixtures } = await import('./e2e/windows-fixtures.mjs');
  fs.writeFileSync(path.join(bin, 'glab'), FAKE_GLAB, { mode: 0o755 });
  windowsFixtures(bin);
  const file = path.join(bin, process.platform === 'win32' ? 'glab.exe' : 'glab');
  let there = true;
  let clock = 1000000;
  const gitlab = createGitLab({ find: async () => (there ? file : null), env: async () => process.env, now: () => clock });
  const asked = () => fs.readFileSync(path.join(bin, 'glab-asked'), 'utf8').trim().split('\n');

  // which GitLabs the person is signed in to: asked once, then remembered for a while
  assert.deepEqual(await gitlab.hosts(), ['gitlab.com', 'git.example.org']);
  await gitlab.hosts();
  assert.deepEqual(asked(), ['none auth status']);
  // a remote is a GitLab project when its name says so or glab is signed in to its host; GitHub never is
  const project = await gitlab.project('git@gitlab.com:example/my-site.git');
  assert.deepEqual(project, { host: 'gitlab.com', path: 'example/my-site' });
  assert.deepEqual(await gitlab.project('https://git.example.org/shop/site.git'), { host: 'git.example.org', path: 'shop/site' });
  assert.equal(await gitlab.project('https://code.example.net/shop/site.git'), null);
  assert.equal(await gitlab.project('https://github.com/example/my-site.git'), null);
  assert.equal(await gitlab.project('/tmp/remote.git'), null);

  const issues = await gitlab.issues(dir, project);
  assert.deepEqual(issues, {
    available: true,
    gitlab: true,
    issues: [
      {
        number: 7,
        title: 'Show the opening hours on the contact page',
        labels: ['bug'],
        url: 'https://gitlab.com/example/my-site/-/issues/7',
      },
      { number: 9, title: 'A footer with the address', labels: [], url: 'https://gitlab.com/example/my-site/-/issues/9' },
    ],
  });
  const merges = await gitlab.merges(dir, project);
  assert.deepEqual(merges.pulls, [
    {
      number: 14,
      title: 'A footer with the address',
      branch: 'feat/footer',
      base: 'main',
      cross: false,
      draft: true,
      by: 'ana',
      url: 'https://gitlab.com/example/my-site/-/merge_requests/14',
      gitlab: true,
      head: 'merge-requests/14/head',
      sha: null,
    },
    {
      number: 15,
      title: 'The hours, from a copy',
      branch: 'main',
      base: 'main',
      cross: true,
      draft: false,
      by: 'rui',
      url: 'https://gitlab.com/example/my-site/-/merge_requests/15',
      gitlab: true,
      head: 'merge-requests/15/head',
      sha: null,
    },
  ]);

  // the branch has no merge request yet; a branch name that is none is never sent
  assert.deepEqual(await gitlab.of(dir, project, 'feat/hours'), { available: true, found: false, why: 'none', gitlab: true });
  assert.deepEqual(await gitlab.of(dir, project, '--help'), { available: true, found: false, why: 'none', gitlab: true });
  // one is opened: with the words given, for the branch, without a question asked
  await assert.rejects(gitlab.create(dir, project, { branch: 'feat/hours', title: ' ' }), /Give the merge request a title/);
  fs.writeFileSync(path.join(bin, 'glab-not-pushed'), '');
  await assert.rejects(gitlab.create(dir, project, { branch: 'feat/hours', title: 'Add the opening hours' }), /Push the branch first/);
  fs.rmSync(path.join(bin, 'glab-not-pushed'));
  assert.equal(
    await gitlab.create(dir, project, {
      branch: 'feat/hours',
      title: 'Add the opening hours',
      body: 'The hours.\nOn a page.',
      draft: true,
    }),
    'https://gitlab.com/example/my-site/-/merge_requests/12',
  );
  assert.deepEqual(fs.readFileSync(path.join(bin, 'mr-created'), 'utf8').trim().split('\n'), [
    'mr',
    'create',
    '--source-branch',
    'feat/hours',
    '--title',
    'Add the opening hours',
    '--description',
    'The hours.',
    'On a page.',
    '--yes',
    '--draft',
  ]);

  // now the branch has one: its state, what its pipeline says and which jobs failed
  const mr = await gitlab.of(dir, project, 'feat/hours');
  assert.ok(
    asked().includes('gitlab.com api projects/example%2Fmy-site/pipelines/77/jobs?scope%5B%5D=failed&per_page=20'),
    asked().join('\n'),
  );
  assert.deepEqual(mr, {
    available: true,
    found: true,
    gitlab: true,
    number: 12,
    title: 'Add the opening hours',
    state: 'OPEN',
    url: 'https://gitlab.com/example/my-site/-/merge_requests/12',
    review: 'CHANGES_REQUESTED',
    checks: { passed: 0, failed: 1, running: 0, total: 1 },
    failing: ['unit tests', 'lint'],
  });
  // what its review still asks for: the open thread on a line, and what was asked about the whole of it
  const said = await gitlab.review(dir, project, 12);
  assert.deepEqual(
    openThreads(said).map((t) => [t.path, t.line, t.comments[0].text]),
    [['hours.md', 3, 'Saturday is missing.']],
  );
  assert.equal(said.threads.length, 2, 'the answered one is known too');
  assert.deepEqual(
    said.reviews.map((r) => [r.by, r.state, r.text]),
    [['ana', 'CHANGES_REQUESTED', 'Close, one thing left.']],
  );
  assert.deepEqual(await gitlab.review(dir, project, 0), { threads: [], reviews: [] });

  // what a coding tool is told, in GitLab's own words and commands
  assert.equal(
    labReviewMessage(mr, said),
    [
      'The review of merge request !12 of this branch asks for changes:',
      '- ana: Close, one thing left.',
      '- In hours.md, line 3: ana: Saturday is missing.',
      'Change the code to answer them. Commit your work on the current branch when it is done. Do not push.',
    ].join('\n'),
  );
  assert.equal(
    labChecksMessage(mr),
    'These checks unit tests, lint failed on merge request !12 of this branch. Read what they say (glab ci view, then glab ci trace for the job), find the cause and fix it. Commit your work on the current branch when it is done. Do not push.',
  );
  assert.equal(
    labIssueMessage({ number: 7, title: 'Show the\nhours' }),
    'Work on issue #7 of this repository (Show the hours). Read it first with: glab issue view 7. Commit your work on the current branch when it is done. Do not push.',
  );
  assert.match(
    labMergeMessage({ number: 14, title: 'A footer' }),
    /^Review merge request !14 of this repository \(A footer\)\. Read it first with: glab mr view 14 and glab mr diff 14\./,
  );

  // a green pipeline, then merged
  fs.writeFileSync(path.join(bin, 'pipeline-passed'), '');
  assert.deepEqual((await gitlab.of(dir, project, 'feat/hours')).checks, { passed: 1, failed: 0, running: 0, total: 1 });
  fs.writeFileSync(path.join(bin, 'mr-merged'), '');
  assert.equal((await gitlab.of(dir, project, 'feat/hours')).state, 'MERGED');

  // every question named the host, and none went through a shell or named anything but the project
  const lines = asked();
  assert.deepEqual(
    lines.filter((l) => l.startsWith('none ')),
    ['none auth status'],
    'only the question of where it is signed in names no host',
  );
  assert.equal(
    lines.includes('gitlab.com api projects/example%2Fmy-site/issues?state=opened&per_page=30&order_by=updated_at&sort=desc'),
    true,
  );
  assert.equal(lines.includes('gitlab.com api projects/example%2Fmy-site/merge_requests/12/discussions?per_page=100'), true);

  // signed out: said so, and nothing is shown as if it were empty for another reason
  fs.writeFileSync(path.join(bin, 'glab-signed-out'), '');
  assert.deepEqual(await gitlab.issues(dir, project), { available: true, gitlab: true, why: 'signed-out', issues: [] });
  assert.deepEqual(await gitlab.of(dir, project, 'feat/hours'), { available: true, found: false, why: 'signed-out', gitlab: true });
  await assert.rejects(gitlab.create(dir, project, { branch: 'feat/hours', title: 'Again' }), /glab is not signed in to gitlab\.com/);
  clock += 400000;
  assert.deepEqual(await gitlab.hosts(), [], 'asked again after a while');
  // and without glab at all nothing is asked
  there = false;
  assert.deepEqual(await gitlab.merges(dir, project), { available: false, gitlab: true, pulls: [] });
  assert.deepEqual(await gitlab.of(dir, project, 'feat/hours'), { available: false, found: false, gitlab: true });
  await assert.rejects(gitlab.create(dir, project, { branch: 'feat/hours', title: 'Again' }), /glab\) is not installed/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a merge request from somebody’s copy is opened in a folder of its own, from where GitLab keeps it', async () => {
  const dir = tmp();
  const repo = path.join(dir, 'my-site');
  const remote = path.join(dir, 'my-site.git');
  fs.mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
  sh(repo, 'add', '-A');
  sh(repo, 'commit', '-q', '-m', 'first');
  sh(dir, 'clone', '-q', '--bare', repo, remote);
  sh(repo, 'remote', 'add', 'origin', remote);
  const other = path.join(dir, 'other');
  sh(dir, 'clone', '-q', remote, other);
  sh(other, 'checkout', '-q', '-b', 'theirs');
  fs.writeFileSync(path.join(other, 'hours.md'), 'Mon to Fri\n');
  sh(other, 'add', '-A');
  sh(other, 'commit', '-q', '-m', 'The hours');
  const hours = sh(other, 'rev-parse', 'HEAD');
  sh(other, 'push', '-q', 'origin', 'theirs:refs/merge-requests/15/head');

  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  const workspaces = createWorkspaces({ api: {}, git: createGit({ env: async () => process.env }), store, envId: () => 'dev' });
  const folder = await workspaces.addFolder(repo);
  const pull = {
    number: 15,
    title: 'The hours, from a copy',
    branch: 'theirs',
    base: 'main',
    cross: true,
    url: 'https://gitlab.com/example/my-site/-/merge_requests/15',
    gitlab: true,
    head: 'merge-requests/15/head',
    message: labMergeMessage({ number: 15, title: 'The hours, from a copy' }),
  };
  const opened = await workspaces.addWorktree({ fromId: folder.id, pull });
  assert.equal(sh(opened.dir, 'rev-parse', 'HEAD'), hours);
  assert.equal(fs.readFileSync(path.join(opened.dir, 'hours.md'), 'utf8'), 'Mon to Fri\n');
  assert.deepEqual(opened.pull, { number: 15, title: pull.title, url: pull.url, gitlab: true });
  assert.match(
    opened.firstMessage,
    /^Review merge request !15 of this repository \(The hours, from a copy\)\. Read it first with: glab mr view 15/,
  );
  // a place it is kept under that is none of GitLab's is never fetched: it is read as GitHub's
  await assert.rejects(
    workspaces.addWorktree({ fromId: folder.id, pull: { ...pull, number: 16, branch: 'more', head: '../../heads/main' } }),
    /./,
  );
  fs.rmSync(dir, { recursive: true, force: true });
});
