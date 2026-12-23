'use strict';

/**
 * jira.test.js — the issues Jira has for the person, without a Jira: which address is one, how the sign-in is
 * sent (and only to that Jira), what a description says in plain words, and what is asked for.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createJira, siteOf, wordsOf, jiraIssuesOf, jiraBranchOf, MINE } = require('../src/main/jira');
const { linearMessageOf, linearBriefOf } = require('../src/main/linear');

test('the address of a Jira: its own place only, never one that carries a sign-in or is not https', () => {
  assert.equal(siteOf('acme.atlassian.net'), 'https://acme.atlassian.net');
  assert.equal(siteOf(' https://acme.atlassian.net/ '), 'https://acme.atlassian.net');
  assert.equal(siteOf('https://acme.atlassian.net/browse/SHOP-12'), 'https://acme.atlassian.net', 'a page pasted whole');
  assert.equal(siteOf('https://acme.atlassian.net/jira/software/projects/SHOP/boards/1'), 'https://acme.atlassian.net');
  assert.equal(siteOf('https://work.example.org/jira'), 'https://work.example.org/jira', 'a Jira that lives under a path');
  assert.equal(siteOf('https://work.example.org/jira/browse/SHOP-1?x=1#y'), 'https://work.example.org/jira');
  for (const not of [
    '',
    'http://acme.atlassian.net',
    'https://me:secret@acme.atlassian.net',
    'ftp://acme.atlassian.net',
    'https://intranet',
    'not a site',
  ])
    assert.equal(siteOf(not), null, not);
  assert.equal(siteOf('http://127.0.0.1:4010'), null, 'this computer is no Jira');
  assert.equal(siteOf('http://127.0.0.1:4010', { local: true }), 'http://127.0.0.1:4010', 'but the tests’ stand-in is taken');
});

test('what a description says, in plain words, whether Jira answers a tree or text', () => {
  assert.equal(wordsOf('Plain text\nof a Jira of one’s own'), 'Plain text\nof a Jira of one’s own');
  assert.equal(wordsOf(null), '');
  const tree = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Show the hours ' },
          { type: 'mention', attrs: { text: '@Ana' } },
          { type: 'hardBreak' },
          { type: 'text', text: 'on the contact page.' },
        ],
      },
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Monday to Friday' }] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Closed on Sundays' }] }] },
        ],
      },
      { type: 'codeBlock', content: [{ type: 'text', text: 'hours.md' }] },
      { type: 'paragraph', content: [{ type: 'inlineCard', attrs: { url: 'https://example.test/design' } }] },
      { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'x' } }] },
    ],
  };
  const issues = jiraIssuesOf(
    [
      { key: 'SHOP-12', fields: { summary: ' Opening hours\non the contact page ', status: { name: 'In Progress' }, description: tree } },
      { key: 'SHOP-13', fields: { summary: 'A title only', description: null } },
      { key: 'not a key', fields: { summary: 'x' } },
      { key: 'SHOP-14', fields: { summary: '   ' } },
    ],
    'https://acme.atlassian.net',
  );
  assert.deepEqual(issues, [
    {
      id: 'SHOP-12',
      title: 'Opening hours on the contact page',
      url: 'https://acme.atlassian.net/browse/SHOP-12',
      state: 'In Progress',
      description:
        'Show the hours @Ana\non the contact page.\n\n- Monday to Friday\n- Closed on Sundays\n\nhours.md\n\nhttps://example.test/design',
      from: 'Jira',
      branch: 'shop-12-opening-hours-on-the-contact-page',
    },
    {
      id: 'SHOP-13',
      title: 'A title only',
      url: 'https://acme.atlassian.net/browse/SHOP-13',
      state: null,
      description: '',
      from: 'Jira',
      branch: 'shop-13-a-title-only',
    },
  ]);
  assert.equal(jiraBranchOf({ id: 'MY_TEAM-7', title: 'Été: prix à jour!' }), 'my-team-7-ete-prix-a-jour');
  // the coding tool is told it is an issue of Jira, and the note in the folder says where it is
  assert.match(
    linearMessageOf(issues[0]),
    /^Work on Jira issue SHOP-12 \(Opening hours on the contact page\)\. Read \.orkosi\/ISSUE\.md first/,
  );
  assert.match(
    linearBriefOf(issues[0]),
    /^# SHOP-12: Opening hours on the contact page\n\nJira: https:\/\/acme\.atlassian\.net\/browse\/SHOP-12\nState: In Progress\n/,
  );
  assert.match(linearBriefOf(issues[1]), /The issue has a title only\./);
  assert.match(
    linearMessageOf({ id: 'ENG-1', title: 'x' }),
    /^Work on Linear issue ENG-1 /,
    'an issue of Linear is still said to be of Linear',
  );
});

test('Jira is asked with the person’s sign-in, at its own address only, and says in words what went wrong', async () => {
  const asked = [];
  let answer = () => ({ status: 200, body: { displayName: 'Ana Silva' } });
  const fetch = async (url, init) => {
    asked.push([url, init.headers.Authorization, init.redirect]);
    const { status, body } = answer(url);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  let kept = { site: null, email: null, token: null };
  const jira = createJira({ site: () => kept.site, email: () => kept.email, token: () => kept.token, fetch });

  // what a person types, as a connection that can be tried
  assert.throws(() => jira.read({ site: 'nonsense', email: 'ana@example.test', token: 'x'.repeat(24) }), /Give the address of your Jira/);
  assert.throws(() => jira.read({ site: 'acme.atlassian.net', email: 'ana', token: 'x'.repeat(24) }), /not an e-mail/);
  assert.throws(() => jira.read({ site: 'acme.atlassian.net', email: '', token: 'x'.repeat(24) }), /your e-mail and a token/);
  assert.throws(() => jira.read({ site: 'acme.atlassian.net', email: 'ana@example.test', token: 'two words' }), /not a token of Jira/);
  const cloud = jira.read({ site: 'https://acme.atlassian.net/browse/SHOP-1', email: ' ana@example.test ', token: ` ${'t'.repeat(24)} ` });
  assert.deepEqual(cloud, { site: 'https://acme.atlassian.net', email: 'ana@example.test', token: 't'.repeat(24) });
  const own = jira.read({ site: 'https://work.example.org/jira', email: '', token: 'p'.repeat(40) });
  assert.deepEqual(own, { site: 'https://work.example.org/jira', email: null, token: 'p'.repeat(40) });

  // tried before it is kept: on Atlassian's cloud e-mail and token together, on a Jira of one's own the token alone
  await assert.rejects(jira.who(), /Jira is not connected/);
  assert.deepEqual(await jira.who(cloud), { name: 'Ana Silva' });
  assert.deepEqual(asked.at(-1), [
    'https://acme.atlassian.net/rest/api/3/myself',
    `Basic ${Buffer.from(`ana@example.test:${'t'.repeat(24)}`).toString('base64')}`,
    'error',
  ]);
  await jira.who(own);
  assert.deepEqual(asked.at(-1), ['https://work.example.org/jira/rest/api/2/myself', `Bearer ${'p'.repeat(40)}`, 'error']);

  // the issues assigned to the person and not done
  kept = cloud;
  answer = () => ({
    status: 200,
    body: { issues: [{ key: 'SHOP-12', fields: { summary: 'Opening hours', status: { name: 'To Do' }, description: 'x' } }] },
  });
  assert.deepEqual(
    (await jira.issues()).map((i) => [i.id, i.title, i.state]),
    [['SHOP-12', 'Opening hours', 'To Do']],
  );
  assert.equal(
    asked.at(-1)[0],
    `https://acme.atlassian.net/rest/api/3/search/jql?jql=${encodeURIComponent(MINE)}&fields=summary,status,description&maxResults=40`,
  );
  kept = own;
  await jira.issues();
  assert.equal(asked.at(-1)[0].startsWith('https://work.example.org/jira/rest/api/2/search?jql='), true);
  assert.equal(
    asked.every(([url]) => url.startsWith('https://acme.atlassian.net/') || url.startsWith('https://work.example.org/jira/')),
    true,
    'the sign-in went to the Jira it is for, and nowhere else',
  );

  // what went wrong, in words
  answer = () => ({ status: 401, body: {} });
  await assert.rejects(jira.issues(), /does not accept this sign-in/);
  answer = () => ({ status: 400, body: { errorMessages: ['The value of field assignee\nis not valid.'] } });
  await assert.rejects(jira.issues(), /Jira answered: The value of field assignee is not valid\./);
  answer = () => ({ status: 502, body: null });
  await assert.rejects(jira.issues(), /Jira answered with an error \(502\)/);
  const offline = createJira({
    site: () => own.site,
    email: () => null,
    token: () => own.token,
    fetch: async () => Promise.reject(new Error('ENOTFOUND')),
  });
  await assert.rejects(offline.issues(), /could not be reached/);
});
