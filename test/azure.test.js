'use strict';

/**
 * azure.test.js — the work items and pull requests Azure DevOps has for the person, without an Azure: which
 * address is an organization, how the token is sent (and only there), what is kept of a work item, a pull request
 * and its statuses, what is asked for, and what is said when it goes wrong. The canned answers have the shape of
 * real ones: `connectionData` of a public organization read without a token on 2026-12-22 (which is how Azure
 * answers "Anonymous"), and the sample answers of the REST 7.1 reference for WIQL, work items, pull requests and
 * pull request statuses (Microsoft Learn).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createAzure,
  azureSiteOf,
  wordsOfHtml,
  azureItemsOf,
  azurePullsOf,
  azureChecksOf,
  azureBranchOf,
  MINE,
} = require('../src/main/azure');
const { linearMessageOf, linearBriefOf } = require('../src/main/linear');

const ME = 'd6245f20-2af8-44f4-9451-8107cb2767db';
const REPO = '3411ebc1-d5aa-464f-9615-0b527bc66719';

test('the organization a person typed: on dev.azure.com only, never one that carries a sign-in', () => {
  assert.equal(azureSiteOf('acme'), 'https://dev.azure.com/acme');
  assert.equal(azureSiteOf(' https://dev.azure.com/acme/ '), 'https://dev.azure.com/acme');
  assert.equal(
    azureSiteOf('https://dev.azure.com/acme/Shop/_git/site/pullrequest/12?x=1'),
    'https://dev.azure.com/acme',
    'a page pasted whole',
  );
  assert.equal(azureSiteOf('dev.azure.com/acme'), 'https://dev.azure.com/acme');
  assert.equal(azureSiteOf('https://acme.visualstudio.com/Shop'), 'https://dev.azure.com/acme', 'the older address');
  for (const not of [
    '',
    '   ',
    'two words',
    'http://dev.azure.com/acme',
    'https://me:secret@dev.azure.com/acme',
    'https://dev.azure.com/',
    'https://dev.azure.com/_usersSettings/tokens',
    'https://tfs.example.org/DefaultCollection',
    'https://visualstudio.com/acme',
  ])
    assert.equal(azureSiteOf(not), null, not);
  assert.equal(azureSiteOf('http://127.0.0.1:4010/acme'), null, 'this computer is no Azure');
  assert.equal(
    azureSiteOf('http://127.0.0.1:4010/acme', { local: true }),
    'http://127.0.0.1:4010/acme',
    'but the tests’ stand-in is taken',
  );
});

test('what is kept of a work item, and what the coding tool is told of it', () => {
  assert.equal(
    wordsOfHtml(
      '<div>Show the <b>hours</b> &amp; prices<br>on the contact page.</div><ul><li>Monday to Friday</li><li>Closed &#8211; Sundays</li></ul><p>&nbsp;</p><p>&lt;done&gt;</p>',
    ),
    'Show the hours & prices\non the contact page.\n\n- Monday to Friday\n- Closed – Sundays\n\n<done>',
  );
  assert.equal(wordsOfHtml(null), '');
  const item = (id, more = {}) => ({
    id,
    rev: 1,
    fields: {
      'System.TeamProject': 'Fabrikam-Fiber-Git',
      'System.WorkItemType': 'Bug',
      'System.State': 'New',
      'System.Title': `Item ${id}`,
      ...more,
    },
    url: `https://elsewhere.example/${id}`,
  });
  const items = azureItemsOf(
    [
      item(297, {
        'System.Title': ' Customer can sign in\nusing their Microsoft Account ',
        'System.State': 'Active',
        'System.Description': '<div>Our authorization logic needs to allow for users with Microsoft accounts.</div>',
      }),
      item(299, { 'System.TeamProject': 'My Shop', 'System.State': undefined }),
      item(299),
      item(300, { 'System.Title': '   ' }),
      item(301, { 'System.TeamProject': 'a/b' }),
      { id: 302 },
      item(0),
      null,
    ],
    'https://dev.azure.com/fabrikam',
  );
  assert.deepEqual(items, [
    {
      id: 'AB#297',
      title: 'Customer can sign in using their Microsoft Account',
      url: 'https://dev.azure.com/fabrikam/Fabrikam-Fiber-Git/_workitems/edit/297',
      state: 'Active',
      description: 'Our authorization logic needs to allow for users with Microsoft accounts.',
      from: 'Azure DevOps',
      branch: 'ab-297-customer-can-sign-in-using-their-microso',
    },
    {
      id: 'AB#299',
      title: 'Item 299',
      url: 'https://dev.azure.com/fabrikam/My%20Shop/_workitems/edit/299',
      state: null,
      description: '',
      from: 'Azure DevOps',
      branch: 'ab-299-item-299',
    },
  ]);
  assert.equal(
    azureItemsOf(
      Array.from({ length: 60 }, (_, n) => item(n + 1)),
      'https://x.test',
    ).length,
    40,
  );
  assert.equal(azureBranchOf(7, 'Été: prix à jour!'), 'ab-7-ete-prix-a-jour');
  assert.match(
    linearMessageOf(items[0]),
    /^Work on Azure DevOps issue AB#297 \(Customer can sign in using their Microsoft Account\)\. Read \.orkosi\/ISSUE\.md first/,
  );
  assert.match(
    linearBriefOf(items[0]),
    /^# AB#297: Customer can sign in[^\n]*\n\nAzure DevOps: https:\/\/dev\.azure\.com\/fabrikam\/Fabrikam-Fiber-Git\/_workitems\/edit\/297\nState: Active\n/,
  );
  assert.match(linearBriefOf(items[1]), /The issue has a title only\./);
});

test('what is kept of a pull request of Azure and of its statuses: the facts, never an address of the answer', () => {
  const one = (id, more = {}) => ({
    repository: {
      id: REPO,
      name: '2016_10_31',
      url: 'https://elsewhere.example/steal',
      project: { id: 'a7573007-bbb3-4341-b726-0c4148a07853', name: 'Fabrikam Fiber' },
    },
    pullRequestId: id,
    status: 'active',
    createdBy: { id: ME.toUpperCase(), displayName: 'Normal Paulk', uniqueName: 'fabrikamfiber16@hotmail.com' },
    creationDate: `2016-11-${String(id).padStart(2, '0')}T16:30:31.6655471Z`,
    title: `Pull ${id}`,
    sourceRefName: 'refs/heads/npaulk/my_work',
    targetRefName: 'refs/heads/new_feature',
    lastMergeSourceCommit: { commitId: 'B60280BC6E62E2F880F1B63C1E24987664D3BDA3' },
    reviewers: [{ id: '98d08d98-a075-46e7-a81e-21bc6f12cae7', vote: 0 }],
    _links: { web: { href: 'https://elsewhere.example/steal' } },
    ...more,
  });
  const pulls = azurePullsOf(
    [
      one(22, { title: ' A new\nfeature ', isDraft: true }),
      one(21, {
        createdBy: { id: 'other' },
        reviewers: [{ id: ME }],
        forkSource: { repository: { id: 'x' } },
        lastMergeSourceCommit: null,
      }),
      one(21),
      one(20, { status: 'completed' }),
      one(19, { repository: { id: 'not-a-uuid', name: 'r', project: { name: 'p' } } }),
      one(18, { repository: { id: REPO, name: 'a/b', project: { name: 'p' } } }),
      one(17, { title: '' }),
      one(16, { sourceRefName: 'refs/heads/../evil' }),
      null,
    ],
    ME,
    'https://dev.azure.com/fabrikam',
  );
  assert.deepEqual(pulls, [
    {
      id: 'Fabrikam Fiber/2016_10_31#22',
      number: 22,
      project: 'Fabrikam Fiber',
      repo: 'Fabrikam Fiber/2016_10_31',
      repoId: REPO,
      title: 'A new feature',
      branch: 'npaulk/my_work',
      base: 'new_feature',
      sha: 'b60280bc6e62e2f880f1b63c1e24987664d3bda3',
      cross: false,
      draft: true,
      by: 'Normal Paulk',
      author: true,
      reviewer: false,
      url: 'https://dev.azure.com/fabrikam/Fabrikam%20Fiber/_git/2016_10_31/pullrequest/22',
      from: 'Azure DevOps',
    },
    {
      id: 'Fabrikam Fiber/2016_10_31#21',
      number: 21,
      project: 'Fabrikam Fiber',
      repo: 'Fabrikam Fiber/2016_10_31',
      repoId: REPO,
      title: 'Pull 21',
      branch: 'npaulk/my_work',
      base: 'new_feature',
      sha: null,
      cross: true,
      draft: false,
      by: '',
      author: false,
      reviewer: true,
      url: 'https://dev.azure.com/fabrikam/Fabrikam%20Fiber/_git/2016_10_31/pullrequest/21',
      from: 'Azure DevOps',
    },
    {
      id: 'Fabrikam Fiber/2016_10_31#16',
      number: 16,
      project: 'Fabrikam Fiber',
      repo: 'Fabrikam Fiber/2016_10_31',
      repoId: REPO,
      title: 'Pull 16',
      branch: null,
      base: 'new_feature',
      sha: 'b60280bc6e62e2f880f1b63c1e24987664d3bda3',
      cross: false,
      draft: false,
      by: 'Normal Paulk',
      author: true,
      reviewer: false,
      url: 'https://dev.azure.com/fabrikam/Fabrikam%20Fiber/_git/2016_10_31/pullrequest/16',
      from: 'Azure DevOps',
    },
  ]);
  assert.equal(JSON.stringify(pulls).includes('elsewhere'), false);
  assert.equal(
    azurePullsOf(
      Array.from({ length: 60 }, (_, n) => one(n + 1)),
      ME,
      'https://x.test',
    ).length,
    40,
  );

  // statuses: the newest of each context counts, and the link is the pull request on dev.azure.com
  const status = (id, state, name, more = {}) => ({
    id,
    state,
    description: `Sample status ${state}`,
    context: { name, genre: 'vsts-samples' },
    targetUrl: 'http://fabrikam-fiber-inc.com/CI/builds/1',
    ...more,
  });
  const got = azureChecksOf(
    [
      status(1, 'failed', 'build'),
      status(3, 'succeeded', 'build'),
      status(2, 'failed', 'lint'),
      status(4, 'pending', 'tests'),
      status(5, 'notApplicable', 'docs'),
      status(6, 'error', 'build', { context: { name: 'build', genre: 'other' } }),
      status(7, 'succeeded', ''),
      status(8, 'weird', 'x'),
      null,
    ],
    { site: 'https://dev.azure.com/fabrikam', project: 'Fabrikam Fiber', repoId: REPO, number: 22 },
  );
  const link = `https://dev.azure.com/fabrikam/Fabrikam%20Fiber/_git/${REPO}/pullrequest/22`;
  assert.deepEqual(got, {
    number: 22,
    url: link,
    state: 'failure',
    checks: { passed: 2, failed: 2, running: 1, total: 5 },
    failing: ['lint', 'build'],
    statuses: [
      { name: 'build', state: 'success', description: 'Sample status succeeded', link },
      { name: 'lint', state: 'failure', description: 'Sample status failed', link },
      { name: 'tests', state: 'pending', description: 'Sample status pending', link },
      { name: 'docs', state: 'neutral', description: 'Sample status notApplicable', link },
      { name: 'build', state: 'failure', description: 'Sample status error', link },
    ],
  });
  assert.equal(JSON.stringify(got).includes('fabrikam-fiber-inc'), false, 'the build tool’s own page is not passed through');
  assert.equal(azureChecksOf([], { site: 'https://x.test/o', project: 'p', repoId: REPO, number: 1 }).state, 'none');
});

test('Azure DevOps is asked with the person’s token, at the organization only, and says in words what went wrong', async () => {
  const asked = [];
  const me = {
    id: ME,
    descriptor: 'aad.YTkz',
    providerDisplayName: 'Ana Silva',
    customDisplayName: 'Ana',
    isActive: true,
    properties: { Account: { $type: 'System.String', $value: 'ana@example.test' } },
  };
  let answer = () => ({ status: 200, body: { authenticatedUser: me, authorizedUser: me, instanceId: 'x' } });
  const fetch = async (url, init) => {
    asked.push([url, init.headers.Authorization, init.redirect, init.method, init.body ? JSON.parse(init.body) : null]);
    const { status, body } = answer(url, init);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  let kept = { site: null, token: null };
  const azure = createAzure({ site: () => kept.site, token: () => kept.token, fetch });

  // what a person types, as a connection that can be tried
  assert.throws(() => azure.read({ organization: 'two words', token: 'x'.repeat(52) }), /Give your organization/);
  assert.throws(() => azure.read({ organization: 'acme', token: 'two words' }), /not a token of Azure DevOps/);
  const typed = azure.read({ organization: 'https://dev.azure.com/acme/Shop', token: ` ${'p'.repeat(52)} ` });
  assert.deepEqual(typed, { site: 'https://dev.azure.com/acme', token: 'p'.repeat(52) });

  // tried before it is kept
  await assert.rejects(azure.who(), /Azure DevOps is not connected/);
  assert.deepEqual(await azure.who(typed), { name: 'Ana', id: ME });
  assert.deepEqual(asked.at(-1), [
    'https://dev.azure.com/acme/_apis/connectionData?api-version=7.1-preview',
    `Basic ${Buffer.from(`:${'p'.repeat(52)}`).toString('base64')}`,
    'error',
    'GET',
    null,
  ]);
  const anonymous = {
    ...me,
    id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    descriptor: 'System:PublicAccess;aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    providerDisplayName: 'Anonymous',
    customDisplayName: 'Anonymous',
  };
  answer = () => ({ status: 200, body: { authenticatedUser: anonymous } });
  await assert.rejects(azure.who(typed), /does not accept this token/, 'answered as nobody: the token was not taken');
  answer = () => ({ status: 200, body: { version: 'some other site that answers JSON' } });
  await assert.rejects(azure.who(typed), /did not answer as Azure DevOps does/);

  // the work items assigned to the person: the ids first, then the items
  kept = typed;
  answer = (url) =>
    url.includes('/_apis/wit/wiql')
      ? { status: 200, body: { queryType: 'flat', workItems: [{ id: 300 }, { id: 'x' }, { id: 299 }] } }
      : {
          status: 200,
          body: {
            count: 1,
            value: [{ id: 300, fields: { 'System.TeamProject': 'Shop', 'System.Title': 'Opening hours', 'System.State': 'To Do' } }],
          },
        };
  asked.length = 0;
  assert.deepEqual(
    (await azure.items()).map((i) => [i.id, i.title, i.state, i.url]),
    [['AB#300', 'Opening hours', 'To Do', 'https://dev.azure.com/acme/Shop/_workitems/edit/300']],
  );
  assert.deepEqual(asked[0].slice(0, 1).concat(asked[0].slice(3)), [
    'https://dev.azure.com/acme/_apis/wit/wiql?api-version=7.1&$top=40',
    'POST',
    { query: MINE },
  ]);
  assert.equal(
    asked[1][0],
    'https://dev.azure.com/acme/_apis/wit/workitems?ids=300,299&fields=System.Id,System.Title,System.State,System.Description,System.TeamProject,System.WorkItemType&api-version=7.1',
  );
  answer = () => ({ status: 200, body: { queryType: 'flat', workItems: [] } });
  asked.length = 0;
  assert.deepEqual(await azure.items(), []);
  assert.equal(asked.length, 1, 'nothing to read: nothing asked for');
  answer = () => ({ status: 200, body: { ok: true } });
  await assert.rejects(azure.items(), /did not answer as Azure DevOps does/);

  // the pull requests the person created or reviews, project by project
  const pull = {
    repository: { id: REPO, name: 'site', project: { name: 'Shop' } },
    pullRequestId: 22,
    status: 'active',
    title: 'A new feature',
    createdBy: { id: ME },
  };
  answer = (url) => {
    if (url.includes('/_apis/connectionData')) return { status: 200, body: { authenticatedUser: me } };
    if (url.includes('/_apis/projects'))
      return {
        status: 200,
        body: {
          count: 2,
          value: [
            { id: 'p1', name: 'Shop' },
            { id: 'p2', name: 'bad/name' },
            { id: 'p3', name: 'Web Site' },
          ],
        },
      };
    if (url.includes('/Shop/_apis/git/pullrequests') && url.includes('creatorId'))
      return { status: 200, body: { value: [pull], count: 1 } };
    return { status: 200, body: { value: [], count: 0 } };
  };
  asked.length = 0;
  assert.deepEqual(
    (await azure.pulls()).map((p) => [p.id, p.repoId, p.author, p.url]),
    [['Shop/site#22', REPO, true, 'https://dev.azure.com/acme/Shop/_git/site/pullrequest/22']],
  );
  assert.deepEqual(
    asked.map(([url]) => url.replace('https://dev.azure.com/acme', '')),
    [
      '/_apis/connectionData?api-version=7.1-preview',
      '/_apis/projects?api-version=7.1&$top=20',
      `/Shop/_apis/git/pullrequests?searchCriteria.status=active&searchCriteria.creatorId=${ME}&$top=40&api-version=7.1`,
      `/Shop/_apis/git/pullrequests?searchCriteria.status=active&searchCriteria.reviewerId=${ME}&$top=40&api-version=7.1`,
      `/Web%20Site/_apis/git/pullrequests?searchCriteria.status=active&searchCriteria.creatorId=${ME}&$top=40&api-version=7.1`,
      `/Web%20Site/_apis/git/pullrequests?searchCriteria.status=active&searchCriteria.reviewerId=${ME}&$top=40&api-version=7.1`,
    ],
    'the person, the projects, then each project asked twice (a name that is none is skipped)',
  );
  assert.equal(
    asked.every(([url]) => url.startsWith('https://dev.azure.com/acme/')),
    true,
    'the token went to the organization, and nowhere else',
  );

  // the statuses of a pull request: its own, else those of the commit at its head
  answer = () => ({ status: 200, body: { count: 1, value: [{ id: 1, state: 'failed', context: { name: 'build', genre: 'ci' } }] } });
  asked.length = 0;
  const own = await azure.checks('Shop', REPO.toUpperCase(), 22);
  assert.deepEqual([own.state, own.failing, asked.length], ['failure', ['build'], 1]);
  assert.equal(asked[0][0], `https://dev.azure.com/acme/Shop/_apis/git/repositories/${REPO}/pullRequests/22/statuses?api-version=7.1`);
  answer = (url) => {
    if (url.endsWith('/pullRequests/22/statuses?api-version=7.1')) return { status: 200, body: { count: 0, value: [] } };
    if (url.endsWith('/pullRequests/22?api-version=7.1'))
      return { status: 200, body: { pullRequestId: 22, lastMergeSourceCommit: { commitId: 'b60280bc6e62e2f880f1b63c1e24987664d3bda3' } } };
    return { status: 200, body: { count: 1, value: [{ id: 9, state: 'succeeded', context: { name: 'tests' } }] } };
  };
  asked.length = 0;
  const head = await azure.checks('Shop', REPO, 22);
  assert.deepEqual([head.state, head.checks.total], ['success', 1]);
  assert.equal(
    asked[2][0],
    `https://dev.azure.com/acme/Shop/_apis/git/repositories/${REPO}/commits/b60280bc6e62e2f880f1b63c1e24987664d3bda3/statuses?latestOnly=true&api-version=7.1`,
  );
  await assert.rejects(azure.checks('Shop', 'not-a-uuid', 22), /not a pull request of Azure DevOps/);
  await assert.rejects(azure.checks('a/b', REPO, 22), /not a pull request of Azure DevOps/);

  // what went wrong, in words
  answer = () => ({ status: 401, body: { message: 'TF400813: The user is not authorized to access this resource.' } });
  await assert.rejects(azure.items(), /does not accept this token/);
  answer = () => ({ status: 203, body: null });
  await assert.rejects(azure.items(), /does not accept this token/, 'a sign-in page in place of an answer');
  answer = () => ({ status: 404, body: null });
  await assert.rejects(
    azure.items(),
    /has no organization or project at that address/,
    'an organization that is none answers a page, not JSON',
  );
  answer = () => ({
    status: 400,
    body: { message: 'TF51005: The query references a field\nthat does not exist.', typeKey: 'WorkItemTrackingQueryException' },
  });
  await assert.rejects(azure.items(), /Azure DevOps answered: TF51005: The query references a field that does not exist\./);
  answer = () => ({ status: 502, body: null });
  await assert.rejects(azure.items(), /Azure DevOps answered with an error \(502\)/);
  const deps = { site: () => typed.site, token: () => typed.token };
  const offline = createAzure({
    ...deps,
    fetch: async () => Promise.reject(new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') })),
  });
  await assert.rejects(offline.items(), /could not be reached/);
  const elsewhere = createAzure({
    ...deps,
    fetch: async () => Promise.reject(new TypeError('fetch failed', { cause: new Error('unexpected redirect') })),
  });
  await assert.rejects(
    elsewhere.items(),
    /sent us to its sign-in page/,
    'Azure answers a missing or unknown token with a redirect to its sign-in',
  );
});

test('the active pull requests of one repository, for a folder on dev.azure.com', async () => {
  const asked = [];
  const me = { id: ME, descriptor: 'aad.x', providerDisplayName: 'Ana Silva' };
  const pull = (id, by) => ({
    repository: { id: REPO, name: 'site', project: { name: 'Shop' } },
    pullRequestId: id,
    status: 'active',
    title: `Pull ${id}`,
    sourceRefName: `refs/heads/b-${id}`,
    targetRefName: 'refs/heads/main',
    createdBy: { id: by },
    creationDate: `2026-12-0${id}T00:00:00Z`,
  });
  const fetch = async (url) => {
    asked.push(url);
    const body = url.includes('/_apis/connectionData') ? { authenticatedUser: me } : { count: 2, value: [pull(1, ME), pull(2, 'other')] };
    return { ok: true, status: 200, json: async () => body };
  };
  const azure = createAzure({ site: () => 'https://dev.azure.com/acme', token: () => 'p'.repeat(52), fetch });
  const found = await azure.pullsOf('Shop', 'site');
  assert.deepEqual(
    found.map((p) => [p.id, p.branch, p.base, p.repoId, p.author]),
    [
      ['Shop/site#2', 'b-2', 'main', REPO, false],
      ['Shop/site#1', 'b-1', 'main', REPO, true],
    ],
  );
  assert.deepEqual(asked, [
    'https://dev.azure.com/acme/_apis/connectionData?api-version=7.1-preview',
    'https://dev.azure.com/acme/Shop/_apis/git/repositories/site/pullrequests?searchCriteria.status=active&$top=40&api-version=7.1',
  ]);
  await assert.rejects(azure.pullsOf('a/b', 'site'), /not a repository of Azure DevOps/);
  await assert.rejects(azure.pullsOf('Shop', ''), /not a repository of Azure DevOps/);
  const none = createAzure({ site: () => null, token: () => null, fetch });
  await assert.rejects(none.pullsOf('Shop', 'site'), /Azure DevOps is not connected/);
});
