'use strict';

/**
 * bitbucket.test.js — the pull requests Bitbucket Cloud has for the person, without a Bitbucket: how the sign-in
 * is sent (and only to api.bitbucket.org), what is kept of a pull request and of its build statuses, what is asked
 * for, and what is said when it goes wrong. The canned answers have the shape of real ones: those of
 * api.bitbucket.org for the public repository atlassian/aui (pull requests, their statuses, the repositories of a
 * workspace) read without a sign-in on 2026-12-22, and the `/2.0/user` shape Orca reads (username, display_name,
 * account_id, uuid).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createBitbucket,
  bitbucketWorkspaceOf,
  bitbucketPullsOf,
  bitbucketChecksOf,
  bitbucketBranchOf,
  API,
} = require('../src/main/bitbucket');

const ME = '{2c58fd4f-96a5-40e8-af41-22da206e5c6c}';
const OTHER = '{043857bd-bfc6-40b2-a003-0babe099f69c}';

test('the workspace a person typed, and a branch name for a pull request', () => {
  assert.equal(bitbucketWorkspaceOf(' Acme-Team '), 'acme-team');
  assert.equal(bitbucketWorkspaceOf('https://bitbucket.org/acme/site/pull-requests/12'), 'acme', 'a page pasted whole');
  assert.equal(bitbucketWorkspaceOf('bitbucket.org/acme/'), 'acme');
  for (const not of ['', '   ', 'two words', 'acme/site', '../x', 'https://gitlab.com/acme'])
    assert.equal(bitbucketWorkspaceOf(not), null, not);
  assert.equal(
    bitbucketBranchOf('acme/shop.web', 12, 'Opening hours: on the contact page!'),
    'shop-web-12-opening-hours-on-the-contact-page',
  );
  assert.notEqual(bitbucketBranchOf('acme/site', 12, 'Hours'), bitbucketBranchOf('acme/shop', 12, 'Hours'), 'the list spans repositories');
  assert.equal(bitbucketBranchOf('acme/___', 7, 'x'), 'pull-7-x');
});

test('what is kept of a pull request of Bitbucket: the facts, never an address of the answer', () => {
  const one = (id, more = {}) => ({
    id,
    title: `Pull ${id}`,
    state: 'OPEN',
    draft: false,
    updated_on: `2026-12-${String(id).padStart(2, '0')}T10:00:00+00:00`,
    links: { html: { href: 'https://elsewhere.example/steal' } },
    author: { uuid: OTHER, display_name: 'atlassian-renovate-bot', nickname: 'renovate' },
    reviewers: [{ uuid: ME }],
    source: { branch: { name: `issue/renovate-${id}` }, commit: { hash: '8fed7cae6e35' }, repository: { full_name: 'atlassian/aui' } },
    destination: { branch: { name: 'master' }, repository: { full_name: 'atlassian/aui' } },
    ...more,
  });
  const pulls = bitbucketPullsOf(
    [
      one(2, { title: '  Update\nyargs-parser ', author: { uuid: ME, display_name: 'Ana Silva' }, reviewers: [] }),
      one(3, { source: { branch: { name: 'fix' }, commit: { hash: 'not a hash' }, repository: { full_name: 'ana/aui' } }, draft: true }),
      one(3),
      one(4, { state: 'MERGED' }),
      one(5, { title: '   ' }),
      one(6, { destination: { branch: { name: 'master' }, repository: { full_name: '../../etc' } } }),
      one(0),
      one(7, { source: { branch: { name: '../evil' }, repository: { full_name: 'atlassian/aui' } } }),
      null,
    ],
    ME,
  );
  assert.deepEqual(pulls, [
    {
      id: 'atlassian/aui#7',
      number: 7,
      repo: 'atlassian/aui',
      title: 'Pull 7',
      branch: null,
      base: 'master',
      sha: null,
      cross: false,
      draft: false,
      by: 'atlassian-renovate-bot',
      author: false,
      reviewer: true,
      url: 'https://bitbucket.org/atlassian/aui/pull-requests/7',
      from: 'Bitbucket',
    },
    {
      id: 'atlassian/aui#3',
      number: 3,
      repo: 'atlassian/aui',
      title: 'Pull 3',
      branch: 'fix',
      base: 'master',
      sha: null,
      cross: true,
      draft: true,
      by: 'atlassian-renovate-bot',
      author: false,
      reviewer: true,
      url: 'https://bitbucket.org/atlassian/aui/pull-requests/3',
      from: 'Bitbucket',
    },
    {
      id: 'atlassian/aui#2',
      number: 2,
      repo: 'atlassian/aui',
      title: 'Update yargs-parser',
      branch: 'issue/renovate-2',
      base: 'master',
      sha: '8fed7cae6e35',
      cross: false,
      draft: false,
      by: 'Ana Silva',
      author: true,
      reviewer: false,
      url: 'https://bitbucket.org/atlassian/aui/pull-requests/2',
      from: 'Bitbucket',
    },
  ]);
  assert.deepEqual(bitbucketPullsOf({ values: 'no' }, ME), []);
  assert.equal(
    bitbucketPullsOf(
      Array.from({ length: 60 }, (_, n) => one(n + 1)),
      ME,
    ).length,
    40,
  );
});

test('the build statuses of a pull request, counted as checks; their link is the commit on bitbucket.org', () => {
  const status = (state, more = {}) => ({
    key: 'k',
    type: 'build',
    state,
    name: 'AUI - master (AUIM)',
    url: 'https://ecosystem-bamboo.internal.atlassian.com/browse/AUI-AUIM215-2',
    description: '9843 passed',
    commit: { hash: '8fed7cae6e359dd7b4bfecae3c0989c8a440a8b5' },
    ...more,
  });
  const got = bitbucketChecksOf(
    {
      values: [
        status('SUCCESSFUL'),
        status('FAILED', { name: 'Lint', description: 'two\nerrors' }),
        status('INPROGRESS', { name: 'Tests', commit: { hash: 'nope' } }),
        status('STOPPED', { name: '', key: 'build-9' }),
        { state: '' },
        null,
      ],
    },
    'atlassian/aui',
    5513,
  );
  assert.deepEqual(got, {
    number: 5513,
    url: 'https://bitbucket.org/atlassian/aui/pull-requests/5513',
    state: 'failure',
    checks: { passed: 1, failed: 2, running: 1, total: 4 },
    failing: ['Lint', 'build-9'],
    statuses: [
      {
        name: 'AUI - master (AUIM)',
        state: 'success',
        description: '9843 passed',
        link: 'https://bitbucket.org/atlassian/aui/commits/8fed7cae6e359dd7b4bfecae3c0989c8a440a8b5',
      },
      {
        name: 'Lint',
        state: 'failure',
        description: 'two errors',
        link: 'https://bitbucket.org/atlassian/aui/commits/8fed7cae6e359dd7b4bfecae3c0989c8a440a8b5',
      },
      { name: 'Tests', state: 'pending', description: '9843 passed', link: 'https://bitbucket.org/atlassian/aui/pull-requests/5513' },
      {
        name: 'build-9',
        state: 'failure',
        description: '9843 passed',
        link: 'https://bitbucket.org/atlassian/aui/commits/8fed7cae6e359dd7b4bfecae3c0989c8a440a8b5',
      },
    ],
  });
  assert.equal(JSON.stringify(got).includes('bamboo'), false, 'the build tool’s own page is not passed through');
  assert.equal(bitbucketChecksOf({ values: [status('SUCCESSFUL'), status('INPROGRESS')] }, 'a/b', 1).state, 'pending');
  assert.equal(bitbucketChecksOf({ values: [status('SUCCESSFUL')] }, 'a/b', 1).state, 'success');
  assert.equal(bitbucketChecksOf({ values: [] }, 'a/b', 1).state, 'none');
});

test('Bitbucket is asked with the person’s sign-in, at api.bitbucket.org only, and says in words what went wrong', async () => {
  const asked = [];
  const user = { username: 'ana', display_name: 'Ana Silva', account_id: '5c355119b393bf4ce9561ec3', uuid: ME.toUpperCase() };
  let answer = () => ({ status: 200, body: user });
  const fetch = async (url, init) => {
    asked.push([url, init.headers.Authorization, init.redirect]);
    const { status, body } = answer(url);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  let kept = { email: null, token: null, workspace: null };
  const bitbucket = createBitbucket({ email: () => kept.email, token: () => kept.token, workspace: () => kept.workspace, fetch });

  // what a person types, as a connection that can be tried
  assert.throws(() => bitbucket.read({ email: 'ana:x', token: 't'.repeat(24), workspace: 'acme' }), /e-mail of your Atlassian account/);
  assert.throws(() => bitbucket.read({ email: 'ana@example.test', token: 'two words', workspace: 'acme' }), /not a token of Bitbucket/);
  assert.throws(() => bitbucket.read({ email: 'ana@example.test', token: 't'.repeat(24), workspace: 'a b' }), /Give the workspace/);
  const typed = bitbucket.read({ email: ' ana@example.test ', token: ` ${'t'.repeat(24)} `, workspace: 'https://bitbucket.org/Acme/site' });
  assert.deepEqual(typed, { email: 'ana@example.test', token: 't'.repeat(24), workspace: 'acme' });

  // tried before it is kept
  await assert.rejects(bitbucket.who(), /Bitbucket is not connected/);
  assert.deepEqual(await bitbucket.who(typed), { name: 'Ana Silva', uuid: ME });
  assert.deepEqual(asked.at(-1), [
    `${API}/2.0/user`,
    `Basic ${Buffer.from(`ana@example.test:${'t'.repeat(24)}`).toString('base64')}`,
    'error',
  ]);
  answer = () => ({ status: 200, body: { ...user, display_name: '', nickname: 'ana' } });
  assert.equal((await bitbucket.who(typed)).name, 'ana');
  answer = () => ({ status: 200, body: { version: 'some other site that answers JSON' } });
  await assert.rejects(bitbucket.who(typed), /did not answer as Bitbucket does/);

  // issues: Bitbucket has none any more, and says where they are
  await assert.rejects(bitbucket.issues(), (err) => err.code === 'BITBUCKET_NO_ISSUES' && /connect Jira/.test(err.message));

  // the open pull requests the person wrote or reviews, repository by repository
  kept = typed;
  const pull = {
    id: 5513,
    title: 'Update yargs-parser',
    state: 'OPEN',
    author: { uuid: OTHER, display_name: 'bot' },
    reviewers: [{ uuid: ME }],
  };
  pull.source = { branch: { name: 'issue/renovate' }, commit: { hash: '8fed7cae6e35' }, repository: { full_name: 'acme/aui' } };
  pull.destination = { branch: { name: 'master' }, repository: { full_name: 'acme/aui' } };
  answer = (url) => {
    if (url.endsWith('/2.0/user')) return { status: 200, body: user };
    if (url.includes('/2.0/repositories/acme?'))
      return { status: 200, body: { values: [{ slug: 'aui' }, { slug: 'bad slug' }, { slug: 'atlas-fe' }], size: 3 } };
    if (url.includes('/2.0/repositories/acme/aui/pullrequests?')) return { status: 200, body: { values: [pull], size: 1 } };
    return { status: 200, body: { values: [], size: 0 } };
  };
  asked.length = 0;
  assert.deepEqual(
    (await bitbucket.pulls()).map((p) => [p.id, p.title, p.branch, p.author, p.reviewer]),
    [['acme/aui#5513', 'Update yargs-parser', 'issue/renovate', false, true]],
  );
  assert.deepEqual(
    asked.map(([url]) => url.replace(API, '').replace(/&fields=.*$/, '')),
    [
      '/2.0/user',
      '/2.0/repositories/acme?role=member&sort=-updated_on&pagelen=20',
      `/2.0/repositories/acme/aui/pullrequests?q=${encodeURIComponent(`state="OPEN" AND (author.uuid="${ME}" OR reviewers.uuid="${ME}")`)}&sort=-updated_on&pagelen=40`,
      `/2.0/repositories/acme/atlas-fe/pullrequests?q=${encodeURIComponent(`state="OPEN" AND (author.uuid="${ME}" OR reviewers.uuid="${ME}")`)}&sort=-updated_on&pagelen=40`,
    ],
    'the person, the repositories of the workspace, then each repository’s pull requests (a slug that is none is skipped)',
  );
  assert.match(asked[2][0], /&fields=values\.id,values\.title,/);
  assert.equal(
    asked.every(([url]) => url.startsWith(`${API}/2.0/`)),
    true,
    'the sign-in went to Bitbucket, and nowhere else',
  );
  answer = (url) => (url.endsWith('/2.0/user') ? { status: 200, body: user } : { status: 200, body: { ok: true } });
  await assert.rejects(bitbucket.pulls(), /did not answer as Bitbucket does/);

  // the build statuses of one pull request
  answer = () => ({ status: 200, body: { values: [{ state: 'FAILED', name: 'Lint', commit: { hash: 'abc1234' } }] } });
  const checks = await bitbucket.checks('acme/aui', 5513);
  assert.equal(asked.at(-1)[0], `${API}/2.0/repositories/acme/aui/pullrequests/5513/statuses?pagelen=100`);
  assert.deepEqual(
    [checks.state, checks.failing, checks.statuses[0].link],
    ['failure', ['Lint'], 'https://bitbucket.org/acme/aui/commits/abc1234'],
  );
  await assert.rejects(bitbucket.checks('../etc', 1), /not a pull request of Bitbucket/);
  await assert.rejects(bitbucket.checks('acme/aui', 0), /not a pull request of Bitbucket/);

  // what went wrong, in words
  answer = () => ({ status: 401, body: null });
  await assert.rejects(bitbucket.pulls(), /does not accept this sign-in/);
  answer = () => ({
    status: 403,
    body: { type: 'error', error: { message: 'Your credentials lack one or more required privilege scopes.' } },
  });
  await assert.rejects(bitbucket.pulls(), /may not read that/);
  answer = () => ({ status: 404, body: { type: 'error', error: { message: "No workspace with identifier\n'acme'." } } });
  await assert.rejects(bitbucket.pulls(), /Bitbucket answered: No workspace with identifier 'acme'\./);
  answer = () => ({ status: 404, body: null });
  await assert.rejects(bitbucket.checks('acme/aui', 99), /has nothing at that address/);
  answer = () => ({ status: 410, body: { type: 'error', error: { message: 'CHANGE-3071 - Functionality has been deprecated' } } });
  await assert.rejects(bitbucket.checks('acme/aui', 1), /Bitbucket answered: CHANGE-3071/);
  answer = () => ({ status: 502, body: null });
  await assert.rejects(bitbucket.who(typed), /Bitbucket answered with an error \(502\)/);
  const deps = { email: () => typed.email, token: () => typed.token, workspace: () => typed.workspace };
  const offline = createBitbucket({
    ...deps,
    fetch: async () => Promise.reject(new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') })),
  });
  await assert.rejects(offline.who(), /could not be reached/);
  const elsewhere = createBitbucket({
    ...deps,
    fetch: async () => Promise.reject(new TypeError('fetch failed', { cause: new Error('unexpected redirect') })),
  });
  await assert.rejects(elsewhere.who(), /sent us somewhere else/);
});

test('the open pull requests of one repository, for a folder on bitbucket.org; the API can be a stand-in only when asked', async () => {
  const asked = [];
  const user = { display_name: 'Ana Silva', uuid: ME };
  const pull = (id, author) => ({
    id,
    title: `Pull ${id}`,
    state: 'OPEN',
    author: { uuid: author, display_name: 'who' },
    reviewers: [],
    source: { branch: { name: `b-${id}` }, repository: { full_name: 'acme/site' } },
    destination: { branch: { name: 'main' }, repository: { full_name: 'acme/site' } },
  });
  const fetch = async (url) => {
    asked.push(url);
    const body = url.endsWith('/2.0/user') ? user : { values: [pull(2, OTHER), pull(1, ME)], size: 2 };
    return { ok: true, status: 200, json: async () => body };
  };
  const kept = { email: () => 'ana@example.test', token: () => 't'.repeat(24), workspace: () => 'acme' };
  const bitbucket = createBitbucket({ ...kept, fetch });
  const found = await bitbucket.pullsOf('acme/site');
  assert.deepEqual(
    found.map((p) => [p.id, p.branch, p.author]),
    [
      ['acme/site#2', 'b-2', false],
      ['acme/site#1', 'b-1', true],
    ],
  );
  assert.deepEqual(
    asked.map((url) => url.replace(/&fields=.*$/, '')),
    [`${API}/2.0/user`, `${API}/2.0/repositories/acme/site/pullrequests?state=OPEN&sort=-updated_on&pagelen=40`],
  );
  await assert.rejects(bitbucket.pullsOf('../etc'), /not a repository of Bitbucket/);
  await assert.rejects(bitbucket.pullsOf('acme'), /not a repository of Bitbucket/);
  // the tests' stand-in on this computer, when the app says so (ipc.js does only in a test run)
  asked.length = 0;
  const local = createBitbucket({ ...kept, fetch, api: () => 'http://127.0.0.1:4010' });
  await local.who();
  assert.deepEqual(asked, ['http://127.0.0.1:4010/2.0/user']);
});
