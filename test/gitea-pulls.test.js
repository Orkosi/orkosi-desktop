'use strict';

/**
 * gitea-pulls.test.js — the pull requests a Gitea (or a Forgejo, as Codeberg is) has for the person and what their
 * checks say, without one: what is kept of a pull request and of a commit's statuses, what is asked for with the
 * token (and only of that Gitea), and what is said when it goes wrong. The canned answers have the shape of real
 * ones: codeberg.org's `/api/v1/repos/forgejo/forgejo/pulls/15757` and the combined status of its head commit, read
 * without a token on 2026-12-22; the entries of `/api/v1/repos/issues/search` follow Gitea's swagger (an Issue with
 * its `pull_request` meta and `repository` meta).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createGiteaPulls, giteaPullsOf, giteaRepoPullsOf, giteaChecksOf } = require('../src/main/gitea-pulls');

const SHA = '13ac0a77198e24cb03d8f450e1e32aa66b0f4de7';

test('what is kept of a pull request found by the search: the facts, never an address of the answer', () => {
  const one = (number, more = {}) => ({
    id: 3997346,
    url: 'https://codeberg.org/api/v1/repos/forgejo/forgejo/issues/15757',
    html_url: 'https://elsewhere.example/steal',
    number,
    user: { login: 'forgejo-cascading-pr', full_name: 'Cascading PR proxy' },
    title: `Pull ${number}`,
    body: 'cascading-pr from code.forgejo.org',
    state: 'open',
    updated_at: `2026-12-${String(number).padStart(2, '0')}T15:18:54+01:00`,
    pull_request: { merged: false, merged_at: null, draft: false, html_url: 'https://elsewhere.example/steal' },
    repository: { id: 73144, name: 'forgejo', owner: 'forgejo', full_name: 'forgejo/forgejo' },
    ...more,
  });
  const pulls = giteaPullsOf(
    {
      created: [
        one(2, { title: '  cascading-pr\nfrom runner ' }),
        one(3, { pull_request: { merged: false, draft: true }, user: null }),
        one(4, { pull_request: null }),
        one(5, { state: 'closed' }),
        one(6, { pull_request: { merged: true } }),
        one(7, { repository: { full_name: '../../etc' } }),
        one(8, { title: '   ' }),
        one(0),
        null,
      ],
      requested: [one(3), one(9, { repository: { full_name: 'ana/site' } }), { message: 'no' }],
    },
    'https://codeberg.org',
  );
  assert.deepEqual(pulls, [
    {
      id: 'ana/site#9',
      number: 9,
      repo: 'ana/site',
      title: 'Pull 9',
      branch: null,
      base: null,
      head: 'pull/9/head',
      draft: false,
      by: 'forgejo-cascading-pr',
      author: false,
      reviewer: true,
      url: 'https://codeberg.org/ana/site/pulls/9',
      from: 'Gitea',
    },
    {
      id: 'forgejo/forgejo#3',
      number: 3,
      repo: 'forgejo/forgejo',
      title: 'Pull 3',
      branch: null,
      base: null,
      head: 'pull/3/head',
      draft: true,
      by: '',
      author: true,
      reviewer: true,
      url: 'https://codeberg.org/forgejo/forgejo/pulls/3',
      from: 'Gitea',
    },
    {
      id: 'forgejo/forgejo#2',
      number: 2,
      repo: 'forgejo/forgejo',
      title: 'cascading-pr from runner',
      branch: null,
      base: null,
      head: 'pull/2/head',
      draft: false,
      by: 'forgejo-cascading-pr',
      author: true,
      reviewer: false,
      url: 'https://codeberg.org/forgejo/forgejo/pulls/2',
      from: 'Gitea',
    },
  ]);
  assert.equal(JSON.stringify(pulls).includes('elsewhere'), false);
  assert.deepEqual(giteaPullsOf({ created: { message: 'no' }, requested: null }, 'https://codeberg.org'), []);
  assert.equal(giteaPullsOf({ created: Array.from({ length: 60 }, (_, n) => one(n + 1)) }, 'https://x.test').length, 40);
});

test('the statuses of the commit at a pull request’s head, counted as checks; a link only onto the same repository', () => {
  const status = (id, state, context, target_url, more = {}) => ({
    id,
    status: state,
    target_url,
    description: `Has ${state}`,
    url: `https://codeberg.org/api/v1/repos/forgejo/forgejo/statuses/${SHA}`,
    context,
    creator: null,
    ...more,
  });
  const of = { site: 'https://codeberg.org', repo: 'forgejo/forgejo', number: 15757, sha: SHA };
  const got = giteaChecksOf(
    {
      state: 'pending',
      sha: SHA,
      total_count: 7,
      statuses: [
        status(1, 'skipped', 'issue-labels / cascade (pull_request_target)', '/forgejo/forgejo/actions/runs/229388/jobs/0'),
        status(16, 'pending', 'testing / coverage (pull_request)', '/forgejo/forgejo/actions/runs/229393/jobs/10'),
        status(
          19,
          'success',
          'security-check / security-check (pull_request)',
          'https://codeberg.org/forgejo/forgejo/actions/runs/229392/jobs/0',
        ),
        status(20, 'failure', 'testing / backend (pull_request)', '/forgejo/forgejo/../../evil'),
        status(21, 'error', ' lint\n(pull_request) ', '/other/repo/actions/runs/1/jobs/0'),
        status(22, 'warning', '', ''),
        status(23, 'odd', 'x', ''),
        null,
      ],
    },
    of,
  );
  const commit = `https://codeberg.org/forgejo/forgejo/commit/${SHA}`;
  assert.deepEqual(got, {
    number: 15757,
    sha: SHA,
    url: 'https://codeberg.org/forgejo/forgejo/pulls/15757',
    state: 'failure',
    checks: { passed: 2, failed: 3, running: 1, total: 6 },
    failing: ['testing / backend (pull_request)', 'lint (pull_request)', 'check'],
    statuses: [
      {
        name: 'issue-labels / cascade (pull_request_target)',
        state: 'neutral',
        description: 'Has skipped',
        link: 'https://codeberg.org/forgejo/forgejo/actions/runs/229388/jobs/0',
      },
      {
        name: 'testing / coverage (pull_request)',
        state: 'pending',
        description: 'Has pending',
        link: 'https://codeberg.org/forgejo/forgejo/actions/runs/229393/jobs/10',
      },
      { name: 'security-check / security-check (pull_request)', state: 'success', description: 'Has success', link: commit },
      { name: 'testing / backend (pull_request)', state: 'failure', description: 'Has failure', link: commit },
      { name: 'lint (pull_request)', state: 'failure', description: 'Has error', link: commit },
      { name: 'check', state: 'failure', description: 'Has warning', link: commit },
    ],
  });
  assert.equal(JSON.stringify(got).includes('/other/repo'), false, 'a path of another repository is not followed');
  // the combined word is counted here: a Gitea says "pending" for a commit that has no status at all
  assert.equal(giteaChecksOf({ state: 'pending', statuses: [] }, of).state, 'none');
  assert.equal(
    giteaChecksOf({ state: 'failure', statuses: [status(1, 'success', 'a', ''), status(2, 'pending', 'b', '')] }, of).state,
    'pending',
  );
  assert.equal(
    giteaChecksOf({ state: 'pending', statuses: [status(1, 'success', 'a', ''), status(2, 'skipped', 'b', '')] }, of).state,
    'success',
  );
});

test('Gitea is asked with the person’s token, at its own address only, and says in words what went wrong', async () => {
  const asked = [];
  const entry = (number, repo) => ({
    number,
    title: `Pull ${number}`,
    state: 'open',
    pull_request: { merged: false },
    repository: { full_name: repo },
  });
  let answer = (url) => ({
    status: 200,
    body: url.includes('created=true') ? [entry(12, 'ana/site')] : [entry(12, 'ana/site'), entry(3, 'ana/shop')],
  });
  const fetch = async (url, init) => {
    asked.push([url, init.headers.Authorization, init.redirect]);
    const { status, body } = answer(url);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  let kept = { site: null, token: null };
  const gitea = createGiteaPulls({ site: () => kept.site, token: () => kept.token, fetch });

  await assert.rejects(gitea.pulls(), /Gitea is not connected/);
  await assert.rejects(gitea.checks('ana/site', 1), /Gitea is not connected/);

  // the open pull requests the person created or is asked to review
  kept = { site: 'https://codeberg.org', token: 'a1'.repeat(20) };
  assert.deepEqual(
    (await gitea.pulls()).map((p) => [p.id, p.author, p.reviewer, p.head]),
    [
      ['ana/site#12', true, true, 'pull/12/head'],
      ['ana/shop#3', false, true, 'pull/3/head'],
    ],
  );
  assert.deepEqual(
    asked.map(([url, sign, redirect]) => [url, sign, redirect]),
    [
      ['https://codeberg.org/api/v1/repos/issues/search?state=open&type=pulls&created=true&limit=40', `token ${'a1'.repeat(20)}`, 'error'],
      [
        'https://codeberg.org/api/v1/repos/issues/search?state=open&type=pulls&review_requested=true&limit=40',
        `token ${'a1'.repeat(20)}`,
        'error',
      ],
    ],
  );
  answer = () => ({ status: 200, body: { ok: true } });
  await assert.rejects(gitea.pulls(), /did not answer as a Gitea does/);

  // the checks of one pull request: the pull request for its head, then the commit's combined status
  answer = (url) =>
    url.endsWith('/pulls/15757')
      ? { status: 200, body: { number: 15757, head: { ref: 'runner-refs/heads/main', sha: SHA.toUpperCase() } } }
      : {
          status: 200,
          body: {
            state: 'pending',
            sha: SHA,
            statuses: [{ status: 'failure', context: 'testing / backend', target_url: '/forgejo/forgejo/actions/runs/1/jobs/2' }],
          },
        };
  asked.length = 0;
  const checks = await gitea.checks('forgejo/forgejo', 15757);
  assert.deepEqual(
    asked.map(([url]) => url),
    [
      'https://codeberg.org/api/v1/repos/forgejo/forgejo/pulls/15757',
      `https://codeberg.org/api/v1/repos/forgejo/forgejo/commits/${SHA}/status`,
    ],
  );
  assert.deepEqual(
    [checks.state, checks.failing, checks.statuses[0].link],
    ['failure', ['testing / backend'], 'https://codeberg.org/forgejo/forgejo/actions/runs/1/jobs/2'],
  );
  assert.equal(
    asked.every(([url]) => url.startsWith('https://codeberg.org/api/v1/')),
    true,
    'the token went to the Gitea it is for, and nowhere else',
  );
  await assert.rejects(gitea.checks('../etc', 1), /not a pull request of Gitea/);
  await assert.rejects(gitea.checks('ana/site', 1.5), /not a pull request of Gitea/);
  answer = () => ({ status: 200, body: { number: 1, head: { sha: 'not a sha' } } });
  await assert.rejects(gitea.checks('ana/site', 1), /did not answer as a Gitea does/);

  // what went wrong, in words
  answer = () => ({ status: 401, body: { message: 'token is required' } });
  await assert.rejects(gitea.pulls(), /does not accept this token/);
  answer = () => ({ status: 404, body: { message: "The target couldn't be found.", url: 'https://codeberg.org/api/swagger' } });
  await assert.rejects(gitea.checks('ana/site', 99), /Gitea answered: The target couldn't be found\./);
  answer = () => ({ status: 404, body: null });
  await assert.rejects(gitea.checks('ana/site', 99), /has no such pull request/);
  answer = () => ({ status: 500, body: { message: 'The search\nis not available.' } });
  await assert.rejects(gitea.pulls(), /Gitea answered: The search is not available\./);
  answer = () => ({ status: 502, body: null });
  await assert.rejects(gitea.pulls(), /Gitea answered with an error \(502\)/);
  const deps = { site: () => kept.site, token: () => kept.token };
  const offline = createGiteaPulls({
    ...deps,
    fetch: async () => Promise.reject(new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') })),
  });
  await assert.rejects(offline.pulls(), /could not be reached/);
  const elsewhere = createGiteaPulls({
    ...deps,
    fetch: async () => Promise.reject(new TypeError('fetch failed', { cause: new Error('unexpected redirect') })),
  });
  await assert.rejects(elsewhere.pulls(), /sent us somewhere else/);
});

test('the open pull requests of one repository name their branches, for a folder on that Gitea', async () => {
  const one = (number, more = {}) => ({
    number,
    title: `Pull ${number}`,
    state: 'open',
    merged: false,
    draft: false,
    updated_at: `2026-12-${String(number).padStart(2, '0')}T10:00:00+01:00`,
    html_url: 'https://elsewhere.example/steal',
    user: { login: 'ana' },
    head: { ref: `feat/${number}`, sha: SHA, repo: { full_name: 'ana/site' } },
    base: { ref: 'main', repo: { full_name: 'ana/site' } },
    ...more,
  });
  const pulls = giteaRepoPullsOf(
    [
      one(3, { head: { ref: 'theirs', sha: 'nope', repo: { full_name: 'bob/site' } }, draft: true }),
      one(2, { title: ' Two\nlines ' }),
      one(2),
      one(4, { merged: true }),
      one(5, { state: 'closed' }),
      one(6, { head: { ref: '../evil', repo: { full_name: 'ana/site' } } }),
      one(7, { title: '  ' }),
      null,
    ],
    'https://codeberg.org',
    'ana/site',
  );
  assert.deepEqual(pulls, [
    {
      id: 'ana/site#6',
      number: 6,
      repo: 'ana/site',
      title: 'Pull 6',
      branch: null,
      base: 'main',
      sha: null,
      head: 'pull/6/head',
      cross: false,
      draft: false,
      by: 'ana',
      url: 'https://codeberg.org/ana/site/pulls/6',
      from: 'Gitea',
    },
    {
      id: 'ana/site#3',
      number: 3,
      repo: 'ana/site',
      title: 'Pull 3',
      branch: 'theirs',
      base: 'main',
      sha: null,
      head: 'pull/3/head',
      cross: true,
      draft: true,
      by: 'ana',
      url: 'https://codeberg.org/ana/site/pulls/3',
      from: 'Gitea',
    },
    {
      id: 'ana/site#2',
      number: 2,
      repo: 'ana/site',
      title: 'Two lines',
      branch: 'feat/2',
      base: 'main',
      sha: SHA,
      head: 'pull/2/head',
      cross: false,
      draft: false,
      by: 'ana',
      url: 'https://codeberg.org/ana/site/pulls/2',
      from: 'Gitea',
    },
  ]);
  assert.equal(JSON.stringify(pulls).includes('elsewhere'), false);

  const asked = [];
  const fetch = async (url, init) => {
    asked.push([url, init.headers.Authorization]);
    return { ok: true, status: 200, json: async () => [one(1)] };
  };
  const gitea = createGiteaPulls({ site: () => 'https://codeberg.org', token: () => 'a1'.repeat(20), fetch });
  assert.deepEqual(
    (await gitea.pullsOf('ana/site')).map((p) => [p.id, p.branch]),
    [['ana/site#1', 'feat/1']],
  );
  assert.deepEqual(asked, [
    ['https://codeberg.org/api/v1/repos/ana/site/pulls?state=open&sort=recentupdate&limit=40', `token ${'a1'.repeat(20)}`],
  ]);
  await assert.rejects(gitea.pullsOf('../etc'), /not a repository of Gitea/);
  const none = createGiteaPulls({ site: () => null, token: () => null, fetch });
  await assert.rejects(none.pullsOf('ana/site'), /Gitea is not connected/);
});
