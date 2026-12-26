'use strict';

/**
 * forges.test.js — a folder whose repository is on Bitbucket, Azure DevOps or the connected Gitea, without any of
 * them: which remote names which service, that nothing is asked of one that is not connected, which pull requests
 * are offered (only those the app can fetch), and the pull request of a branch with its checks in the shape the
 * window draws for GitHub (pull-request.js). The readers are stand-ins here; their own asking is tested in
 * bitbucket.test.js, azure.test.js and gitea-pulls.test.js.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createForges, forgeOf, forgePullMessage, forgeChecksMessage } = require('../src/main/forges');

const SITES = { gitea: 'https://codeberg.org', azure: 'https://dev.azure.com/acme' };

test('which service a remote names: Bitbucket, Azure DevOps, the connected Gitea, and nothing else', () => {
  const bitbucket = { host: 'bitbucket', name: 'Bitbucket', repo: 'acme/site' };
  for (const url of [
    'https://bitbucket.org/acme/site.git',
    'https://ana@bitbucket.org/acme/site',
    'git@bitbucket.org:acme/site.git',
    'ssh://git@altssh.bitbucket.org:443/acme/site.git',
  ])
    assert.deepEqual(forgeOf(url), bitbucket, url);
  assert.equal(forgeOf('https://bitbucket.org/acme'), null, 'no repository');
  assert.equal(forgeOf('https://bitbucket.org/acme/site/extra'), null);
  assert.equal(forgeOf('https://bitbucket.org/../site'), null);

  const azure = { host: 'azure', name: 'Azure DevOps', site: 'https://dev.azure.com/acme', project: 'Shop', repo: 'site' };
  for (const url of [
    'https://dev.azure.com/acme/Shop/_git/site',
    'https://acme@dev.azure.com/acme/Shop/_git/site',
    'git@ssh.dev.azure.com:v3/acme/Shop/site',
    'https://acme.visualstudio.com/Shop/_git/site',
    'https://acme.visualstudio.com/DefaultCollection/Shop/_git/site',
    'acme@vs-ssh.visualstudio.com:v3/acme/Shop/site',
  ])
    assert.deepEqual(forgeOf(url), azure, url);
  assert.deepEqual(forgeOf('https://dev.azure.com/acme/Web%20Site/_git/my-site'), { ...azure, project: 'Web Site', repo: 'my-site' });
  assert.equal(forgeOf('https://dev.azure.com/acme/Shop/site'), null, 'not a git path');
  assert.equal(forgeOf('https://dev.azure.com/acme/Shop/_git/a;b'), null, 'a name Azure would not allow');
  // a stand-in on this computer is an Azure only when it is the one connected (a test run)
  assert.equal(forgeOf('http://127.0.0.1:4010/acme/Shop/_git/site'), null);
  assert.deepEqual(forgeOf('http://127.0.0.1:4010/acme/Shop/_git/site', { azure: 'http://127.0.0.1:4010/acme' }), {
    ...azure,
    site: 'http://127.0.0.1:4010/acme',
  });
  assert.equal(forgeOf('http://127.0.0.1:4010/other/Shop/_git/site', { azure: 'http://127.0.0.1:4010/acme' }), null);

  const gitea = { host: 'gitea', name: 'Gitea', repo: 'ana/site' };
  for (const url of ['https://codeberg.org/ana/site.git', 'git@codeberg.org:ana/site.git', 'ssh://git@codeberg.org:22/ana/site'])
    assert.deepEqual(forgeOf(url, SITES), gitea, url);
  assert.equal(forgeOf('https://codeberg.org/ana/site.git'), null, 'no Gitea connected');
  assert.equal(forgeOf('https://gitea.example.org/ana/site.git', SITES), null, 'another Gitea');
  assert.deepEqual(forgeOf('http://127.0.0.1:3000/ana/site.git', { gitea: 'http://127.0.0.1:3000' }), gitea, 'the tests’ stand-in');
  assert.equal(forgeOf('http://127.0.0.1:3001/ana/site.git', { gitea: 'http://127.0.0.1:3000' }), null, 'another port is another Gitea');

  for (const not of [
    'https://github.com/acme/site.git',
    'git@gitlab.com:acme/site.git',
    '/Users/ana/code/site.git',
    'file:///tmp/site.git',
    '',
    null,
    'https://example.org/acme/site.git',
  ])
    assert.equal(forgeOf(not, SITES), null, String(not));
});

test('what the coding tool is told about such a pull request, and about its failed checks', () => {
  const pull = {
    number: 7,
    title: ' Hours\non the page ',
    host: 'Bitbucket',
    url: 'https://bitbucket.org/acme/site/pull-requests/7',
    base: 'main',
  };
  assert.equal(
    forgePullMessage(pull),
    'Review pull request #7 of this repository (Hours on the page), on Bitbucket: https://bitbucket.org/acme/site/pull-requests/7. Its branch is checked out here: read what it changes first with git log and git diff against origin/main. Say what you find. Change nothing unless you are asked to.',
  );
  assert.match(forgePullMessage({ ...pull, base: null }), /against the branch it goes into\./);
  const pr = {
    number: 7,
    host: 'Bitbucket',
    url: pull.url,
    failing: ['Lint', 'Tests'],
    statuses: [
      { name: 'Build', state: 'success', description: 'ok', link: 'https://bitbucket.org/acme/site/commits/abc' },
      { name: 'Lint', state: 'failure', description: 'two\nerrors', link: 'https://bitbucket.org/acme/site/commits/abc' },
      { name: 'Tests', state: 'failure', description: '', link: '' },
    ],
  };
  assert.equal(
    forgeChecksMessage(pr),
    'These checks Lint, Tests failed on pull request #7 of this branch. Read what they say (Bitbucket says: Lint: two errors (https://bitbucket.org/acme/site/commits/abc); Tests), find the cause and fix it. Commit your work on the current branch when it is done. Do not push.',
  );
  assert.match(forgeChecksMessage({ ...pr, statuses: [] }), /\(Bitbucket lists them on the pull request's page, https:\/\/bitbucket\.org/);
  assert.equal(forgeChecksMessage({ ...pr, failing: [] }), null);
});

test('the pull requests of a folder: asked of the connected service only, offered when they can be fetched, the branch’s one with its checks', async () => {
  const asked = [];
  const checks = {
    checks: { passed: 1, failed: 1, running: 0, total: 2 },
    failing: ['lint'],
    statuses: [{ name: 'lint', state: 'failure' }],
  };
  const readers = {
    bitbucket: {
      pullsOf: async (repo) => {
        asked.push(['bitbucket', repo]);
        return [
          {
            number: 3,
            title: 'Theirs',
            branch: 'fork-branch',
            base: 'main',
            cross: true,
            draft: false,
            by: 'bob',
            url: 'https://bitbucket.org/acme/site/pull-requests/3',
          },
          {
            number: 2,
            title: 'No branch',
            branch: null,
            base: 'main',
            cross: false,
            url: 'https://bitbucket.org/acme/site/pull-requests/2',
          },
          {
            number: 1,
            title: 'Hours',
            branch: 'feat/hours',
            base: 'main',
            cross: false,
            draft: true,
            by: 'ana',
            url: 'https://bitbucket.org/acme/site/pull-requests/1',
          },
        ];
      },
      checks: async (repo, id) => {
        asked.push(['bitbucket checks', repo, id]);
        return checks;
      },
    },
    azure: {
      pullsOf: async (project, repo) => {
        asked.push(['azure', project, repo]);
        return [
          {
            number: 22,
            title: 'Footer',
            branch: 'feat/footer',
            base: 'main',
            cross: false,
            repoId: 'r-1',
            by: 'ana',
            url: 'https://dev.azure.com/acme/Shop/_git/site/pullrequest/22',
          },
        ];
      },
      checks: async (project, repoId, number) => {
        asked.push(['azure checks', project, repoId, number]);
        return checks;
      },
    },
    gitea: {
      pullsOf: async (repo) => {
        asked.push(['gitea', repo]);
        return [
          {
            number: 9,
            title: 'From a fork',
            branch: 'theirs',
            base: 'main',
            cross: true,
            head: 'pull/9/head',
            by: 'bob',
            url: 'https://codeberg.org/ana/site/pulls/9',
          },
        ];
      },
      checks: async (repo, number) => {
        asked.push(['gitea checks', repo, number]);
        if (number === 9) throw new Error('That Gitea could not be reached. Check its address and the connection, then try again.');
        return checks;
      },
    },
  };
  const connected = { bitbucket: false, azure: null, gitea: null };
  const forges = createForges({
    ...readers,
    connected: { bitbucket: () => connected.bitbucket, azure: () => connected.azure, gitea: () => connected.gitea },
  });

  // nothing connected: a remote on Bitbucket or Azure is known, but nothing is asked
  const onBitbucket = forges.of('git@bitbucket.org:acme/site.git');
  const onAzure = forges.of('https://dev.azure.com/acme/Shop/_git/site');
  assert.equal(onBitbucket.host, 'bitbucket');
  assert.equal(onAzure.host, 'azure');
  assert.equal(forges.of('https://codeberg.org/ana/site.git'), null, 'a Gitea is known only once connected');
  assert.deepEqual(await forges.pulls(onBitbucket), { available: false, pulls: [] });
  assert.deepEqual(await forges.pullOf(onAzure, 'feat/footer'), { available: false, found: false, host: 'Azure DevOps' });
  connected.azure = 'https://dev.azure.com/other';
  assert.deepEqual(await forges.pulls(onAzure), { available: false, pulls: [] }, 'another organization is connected: not asked');
  assert.deepEqual(asked, []);

  // Bitbucket connected: the open pull requests the app can open (a fork's and one without a branch are left out)
  connected.bitbucket = true;
  const listed = await forges.pulls(onBitbucket);
  assert.deepEqual(listed, {
    available: true,
    host: 'Bitbucket',
    pulls: [
      {
        number: 1,
        title: 'Hours',
        branch: 'feat/hours',
        base: 'main',
        cross: false,
        draft: true,
        by: 'ana',
        url: 'https://bitbucket.org/acme/site/pull-requests/1',
        host: 'Bitbucket',
        sha: null,
        message: forgePullMessage({
          number: 1,
          title: 'Hours',
          host: 'Bitbucket',
          url: 'https://bitbucket.org/acme/site/pull-requests/1',
          base: 'main',
        }),
      },
    ],
  });
  // the pull request of the branch, with its checks, as the window draws GitHub's; neither github nor gitlab is said
  const found = await forges.pullOf(onBitbucket, 'feat/hours');
  assert.deepEqual(found, {
    available: true,
    found: true,
    host: 'Bitbucket',
    number: 1,
    title: 'Hours',
    state: 'DRAFT',
    url: 'https://bitbucket.org/acme/site/pull-requests/1',
    review: null,
    checks: checks.checks,
    failing: ['lint'],
    statuses: checks.statuses,
    threads: [],
    reviews: [],
    said: { threads: [], reviews: [] },
  });
  assert.deepEqual(await forges.pullOf(onBitbucket, 'other'), { available: true, found: false, why: 'none', host: 'Bitbucket' });
  assert.deepEqual(
    await forges.pullOf(onBitbucket, 'fork-branch'),
    { available: true, found: false, why: 'none', host: 'Bitbucket' },
    'a fork’s branch is not this repository’s',
  );
  assert.deepEqual(await forges.pullOf(onBitbucket, ''), { available: true, found: false, why: 'none', host: 'Bitbucket' });
  assert.deepEqual(asked, [
    ['bitbucket', 'acme/site'],
    ['bitbucket', 'acme/site'],
    ['bitbucket checks', 'acme/site', 1],
    ['bitbucket', 'acme/site'],
    ['bitbucket', 'acme/site'],
  ]);

  // Azure connected to that organization: its repository is asked by project and name, its checks by the repository's id
  asked.length = 0;
  connected.azure = 'https://dev.azure.com/acme';
  const azurePulls = await forges.pulls(onAzure);
  assert.deepEqual(
    azurePulls.pulls.map((p) => [p.number, p.branch, p.repoId, p.project, p.host]),
    [[22, 'feat/footer', 'r-1', 'Shop', 'Azure DevOps']],
  );
  assert.equal((await forges.pullOf(onAzure, 'feat/footer')).state, 'OPEN');
  assert.deepEqual(asked, [
    ['azure', 'Shop', 'site'],
    ['azure', 'Shop', 'site'],
    ['azure checks', 'Shop', 'r-1', 22],
  ]);

  // the connected Gitea: a fork's pull request is kept, with the ref to fetch it by; a reader that fails says why
  asked.length = 0;
  connected.gitea = 'https://codeberg.org';
  const onGitea = forges.of('https://codeberg.org/ana/site.git');
  assert.deepEqual(
    (await forges.pulls(onGitea)).pulls.map((p) => [p.number, p.cross, p.head, p.host]),
    [[9, true, 'pull/9/head', 'Gitea']],
  );
  readers.gitea.pullsOf = async () => [
    { number: 9, title: 'Mine', branch: 'theirs', base: 'main', cross: false, url: 'https://codeberg.org/ana/site/pulls/9' },
  ];
  assert.deepEqual(await forges.pullOf(onGitea, 'theirs'), {
    available: true,
    found: false,
    why: 'That Gitea could not be reached. Check its address and the connection, then try again.',
    host: 'Gitea',
  });
  readers.gitea.pullsOf = async () => {
    throw new Error('Gitea does not accept this token. Make a new one that may read repositories and your user, and connect again.');
  };
  assert.deepEqual(await forges.pulls(onGitea), {
    available: true,
    host: 'Gitea',
    why: 'Gitea does not accept this token. Make a new one that may read repositories and your user, and connect again.',
    pulls: [],
  });
  assert.match((await forges.pullOf(onGitea, 'theirs')).why, /does not accept this token/);
});
