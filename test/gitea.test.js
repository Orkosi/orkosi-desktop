'use strict';

/**
 * gitea.test.js — the issues a Gitea (or a Forgejo, as Codeberg is) has for the person, without one: which address
 * is one, how the token is sent (and only to that Gitea), what is kept of an issue, and what is asked for.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createGitea, giteaSiteOf, giteaIssuesOf, giteaBranchOf } = require('../src/main/gitea');
const { linearMessageOf, linearBriefOf } = require('../src/main/linear');

test('the address of a Gitea: where it lives only, never one that carries a sign-in or is not https', () => {
  assert.equal(giteaSiteOf('codeberg.org'), 'https://codeberg.org');
  assert.equal(giteaSiteOf(' https://git.example.org/ '), 'https://git.example.org');
  assert.equal(giteaSiteOf('https://codeberg.org/ana/site/issues/12?x=1#y'), 'https://codeberg.org', 'a page pasted whole');
  assert.equal(giteaSiteOf('https://git.example.org:3000/ana'), 'https://git.example.org:3000');
  for (const not of [
    '',
    '   ',
    'http://codeberg.org',
    'https://me:secret@codeberg.org',
    'ftp://codeberg.org',
    'https://intranet',
    'not a site',
  ])
    assert.equal(giteaSiteOf(not), null, not);
  assert.equal(giteaSiteOf('http://127.0.0.1:4010'), null, 'this computer is no Gitea');
  assert.equal(giteaSiteOf('http://127.0.0.1:4010', { local: true }), 'http://127.0.0.1:4010', 'but the tests’ stand-in is taken');
});

test('what is kept of an issue of Gitea, and what the coding tool is told of it', () => {
  const issues = giteaIssuesOf(
    [
      {
        number: 12,
        title: '  Opening hours\non the contact page ',
        body: 'Show the hours.\r\n\r\n\r\n\r\n- Monday to Friday\r\n',
        html_url: 'https://elsewhere.example/steal',
        pull_request: null,
        repository: { full_name: 'ana/site' },
      },
      { number: 3, title: 'A title only', body: '', repository: { full_name: 'ana/shop.web' } },
      { number: 12, title: 'The same one again', repository: { full_name: 'ana/site' } },
      { number: 4, title: 'A pull request is not an issue', pull_request: { merged: false }, repository: { full_name: 'ana/site' } },
      { number: 5, title: 'A repository named like a path', repository: { full_name: '../../etc' } },
      { number: 0, title: 'No number', repository: { full_name: 'ana/site' } },
      { number: 6, title: '   ', repository: { full_name: 'ana/site' } },
      { number: 7, title: 'No repository' },
      null,
    ],
    'https://codeberg.org',
  );
  assert.deepEqual(issues, [
    {
      id: 'ana/site#12',
      title: 'Opening hours on the contact page',
      url: 'https://codeberg.org/ana/site/issues/12',
      state: null,
      description: 'Show the hours.\n\n- Monday to Friday',
      from: 'Gitea',
      branch: 'ana-site-12-opening-hours-on-the-contact-page',
    },
    {
      id: 'ana/shop.web#3',
      title: 'A title only',
      url: 'https://codeberg.org/ana/shop.web/issues/3',
      state: null,
      description: '',
      from: 'Gitea',
      branch: 'ana-shop-web-3-a-title-only',
    },
  ]);
  assert.deepEqual(giteaIssuesOf({ message: 'no' }, 'https://codeberg.org'), []);
  // the list spans every repository: the same number in two of them is two branches
  assert.notEqual(giteaBranchOf('ana/site', 12, 'Hours'), giteaBranchOf('ana/shop', 12, 'Hours'));
  // …and so is the same number in two repositories of one name (a fork), even when the title gives no plain word
  assert.notEqual(giteaBranchOf('ana/site', 12, 'Hours'), giteaBranchOf('shop/site', 12, 'Hours'));
  assert.deepEqual(
    [giteaBranchOf('ana/site', 12, '営業時間'), giteaBranchOf('shop/site', 12, '営業時間')],
    ['ana-site-12', 'shop-site-12'],
  );
  assert.equal(giteaBranchOf('___/___', 7, 'x'), 'issue-7-x', 'a repository whose name has no plain letter');
  assert.equal(
    giteaIssuesOf(
      Array.from({ length: 60 }, (_, n) => ({ number: n + 1, title: 't', repository: { full_name: 'a/b' } })),
      'https://x.test',
    ).length,
    40,
  );
  // the tool is told where the words are, and that the issue is one of Gitea
  assert.match(
    linearMessageOf(issues[0]),
    /^Work on Gitea issue ana\/site#12 \(Opening hours on the contact page\)\. Read \.orkosi\/ISSUE\.md first/,
  );
  assert.match(
    linearBriefOf(issues[0]),
    /^# ana\/site#12: Opening hours on the contact page\n\nGitea: https:\/\/codeberg\.org\/ana\/site\/issues\/12\n/,
  );
  assert.doesNotMatch(linearBriefOf(issues[0]), /State:/);
  assert.match(linearBriefOf(issues[1]), /The issue has a title only\./);
});

test('Gitea is asked with the person’s token, at its own address only, and says in words what went wrong', async () => {
  const asked = [];
  let answer = () => ({ status: 200, body: { login: 'ana', full_name: 'Ana Silva' } });
  const fetch = async (url, init) => {
    asked.push([url, init.headers.Authorization, init.redirect]);
    const { status, body } = answer(url);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  let kept = { site: null, token: null };
  const gitea = createGitea({ site: () => kept.site, token: () => kept.token, fetch });

  // what a person types, as a connection that can be tried
  assert.throws(() => gitea.read({ site: 'nonsense', token: 'x'.repeat(40) }), /Give the address of your Gitea/);
  assert.throws(() => gitea.read({ site: 'codeberg.org', token: 'two words' }), /not a token of Gitea/);
  assert.throws(() => gitea.read({ site: 'codeberg.org', token: 'short' }), /not a token of Gitea/);
  const typed = gitea.read({ site: 'https://codeberg.org/ana/site', token: ` ${'a1'.repeat(20)} ` });
  assert.deepEqual(typed, { site: 'https://codeberg.org', token: 'a1'.repeat(20) });

  // tried before it is kept
  await assert.rejects(gitea.who(), /Gitea is not connected/);
  assert.deepEqual(await gitea.who(typed), { name: 'Ana Silva' });
  assert.deepEqual(asked.at(-1), ['https://codeberg.org/api/v1/user', `token ${'a1'.repeat(20)}`, 'error']);
  answer = () => ({ status: 200, body: { login: 'ana', full_name: '' } });
  assert.deepEqual(await gitea.who(typed), { name: 'ana' });
  answer = () => ({ status: 200, body: { version: 'some other site that answers JSON' } });
  await assert.rejects(gitea.who(typed), /did not answer as a Gitea does/);

  // the open issues assigned to the person
  kept = typed;
  answer = () => ({ status: 200, body: [{ number: 12, title: 'Opening hours', body: 'x', repository: { full_name: 'ana/site' } }] });
  assert.deepEqual(
    (await gitea.issues()).map((i) => [i.id, i.title, i.branch]),
    [['ana/site#12', 'Opening hours', 'ana-site-12-opening-hours']],
  );
  assert.equal(asked.at(-1)[0], 'https://codeberg.org/api/v1/repos/issues/search?state=open&type=issues&assigned=true&limit=40');
  assert.equal(
    asked.every(([url]) => url.startsWith('https://codeberg.org/api/v1/')),
    true,
    'the token went to the Gitea it is for, and nowhere else',
  );
  answer = () => ({ status: 200, body: { ok: true } });
  await assert.rejects(gitea.issues(), /did not answer as a Gitea does/);

  // what went wrong, in words
  answer = () => ({ status: 401, body: { message: 'token is required' } });
  await assert.rejects(gitea.issues(), /does not accept this token/);
  answer = () => ({ status: 500, body: { message: 'The search\nis not available.' } });
  await assert.rejects(gitea.issues(), /Gitea answered: The search is not available\./);
  answer = () => ({ status: 502, body: null });
  await assert.rejects(gitea.issues(), /Gitea answered with an error \(502\)/);
  const offline = createGitea({
    site: () => typed.site,
    token: () => typed.token,
    fetch: async () => Promise.reject(new Error('ENOTFOUND')),
  });
  await assert.rejects(offline.issues(), /could not be reached/);
});
