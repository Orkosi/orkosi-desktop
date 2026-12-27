'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { redact, redactSettings, SETTINGS_ALLOWED } = require('../src/main/diagnostics-redact');

/** Secrets planted in the shapes they take in the app, its logs and the services it talks to. */
const PLANTED = {
  orkosiKey: `ak_${'ab12'.repeat(12)}`,
  standInToken: 'st_access_17',
  jwt: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
  github: 'ghp_16C7e42F292c6912E7710c838347Ae178B4a',
  githubFine: 'github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz',
  gitlab: 'glpat-xY2abc123def456ghi7',
  linear: 'lin_api_9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c',
  openai: 'sk-proj-Abc123Def456Ghi789Jkl012Mno345',
  slack: 'xoxb-1234567890-abcdefghij',
  atlassian: 'ATATT3xFfGF0abcdefghijklmnopqrstuvwxyz0123456789',
  aws: 'AKIAIOSFODNN7EXAMPLE',
  npm: 'npm_abcdefghijklmnopqrstuvwxyz0123456789',
  hookToken: 'a3f9c2e1d4b5a6978877665544332211aabbccddeeff00112233445566778899',
  email: 'rui.planted@example.test',
  password: 'Correct horse 9+',
};

test('every planted secret is taken out of free text, and plain words stay', () => {
  const text = [
    `Authorization: Bearer ${PLANTED.jwt}`,
    `the key ${PLANTED.orkosiKey} and token ${PLANTED.standInToken} were refused`,
    `GitHub ${PLANTED.github} ${PLANTED.githubFine} GitLab ${PLANTED.gitlab} Linear ${PLANTED.linear}`,
    `OpenAI ${PLANTED.openai} Slack ${PLANTED.slack} Atlassian ${PLANTED.atlassian} AWS ${PLANTED.aws} npm ${PLANTED.npm}`,
    `hook ${PLANTED.hookToken}`,
    `mail ${PLANTED.email} wrote password=${PLANTED.password.replace(/ /g, '')} and "token": "${PLANTED.standInToken}"`,
    `https://user:pw@orkosi.test/api/x?code=${PLANTED.standInToken}&state=1 and http://localhost:3000/ok`,
    '-----BEGIN RSA PRIVATE KEY-----\nMIIEow\nAAAA\n-----END RSA PRIVATE KEY-----',
    'skyscraper askew task_done break_fast the folder /Users/person/work/harbor-cafe',
  ].join('\n');
  const out = redact(text, { home: '/Users/person' });
  for (const [name, secret] of Object.entries(PLANTED)) {
    if (name === 'password') continue; // (spaces: planted below without them)
    assert.equal(out.includes(secret), false, `${name} is gone`);
  }
  assert.equal(out.includes('Correcthorse9+'), false, 'the password after password= is gone');
  assert.equal(out.includes('user:pw@'), false, 'the sign-in of an address is gone');
  assert.equal(out.includes('code='), false, 'the query of an address is gone');
  assert.match(out, /Authorization: Bearer \[token\]/);
  assert.match(out, /mail \[e-mail\] wrote password=\[redacted\] and "token": "\[(?:redacted|token)\]"/);
  assert.match(out, /https:\/\/orkosi\.test\/api\/x\?\[redacted\] and http:\/\/localhost:3000\/ok/);
  assert.match(out, /\[private key\]/);
  assert.equal(out.includes('MIIEow'), false);
  // ordinary words, even ones that start like a prefix, are untouched; the home folder is ~
  assert.match(out, /skyscraper askew task_done break_fast the folder ~\/work\/harbor-cafe/);
  assert.equal(redact(''), '');
  assert.equal(redact(null), '');
});

test('a JSON line stays JSON after redaction, with its quotes', () => {
  const line = JSON.stringify({
    level: 'error',
    message: `refused ${PLANTED.orkosiKey}`,
    detail: { token: PLANTED.standInToken, email: PLANTED.email },
  });
  const out = JSON.parse(redact(line));
  assert.deepEqual(out, { level: 'error', message: 'refused [token]', detail: { token: '[token]', email: '[e-mail]' } });
  // the home folder written the JSON way on Windows
  assert.equal(redact(JSON.stringify({ p: 'C:\\Users\\person\\x' }), { home: 'C:\\Users\\person' }), JSON.stringify({ p: '~\\x' }));
});

test('the settings of an export are an allowlist: switches and choices, counts of the folders, nothing else', () => {
  const settings = {
    environment: 'custom',
    customOrigin: `https://orkosi.test/?key=${PLANTED.orkosiKey}`,
    appearance: 'dark',
    terminalSize: 14,
    notices: false,
    window: { x: 1, y: 2, width: 3, height: 4, maximized: false },
    workspaceRoot: '/Users/person/Orkosi',
    hookPort: 51234,
    hookToken: PLANTED.hookToken,
    accounts: [{ id: 'work', email: PLANTED.email }],
    linearKey: PLANTED.linear,
    plantedNote: `remember ${PLANTED.password}`,
    workspaces: [
      { id: 'a', kind: 'task', title: 'Add hours', dir: '/Users/person/Orkosi/harbor-cafe', taskId: 501 },
      { id: 'b', kind: 'folder', title: 'my-site', dir: '/Users/person/my-site' },
      { id: 'c', kind: 'task', title: 'Fix', dir: '/x' },
    ],
    unread: { a: 'done' },
    lastCrash: { at: '2026-12-26T10:00:00.000Z', seen: false },
  };
  const out = redactSettings(settings, { home: '/Users/person' });
  assert.deepEqual(out, {
    environment: 'custom',
    customOrigin: 'https://orkosi.test/?[redacted]',
    appearance: 'dark',
    terminalSize: 14,
    notices: false,
    window: { x: 1, y: 2, width: 3, height: 4, maximized: false },
    workspaceRoot: '~/Orkosi',
    folders: { count: 3, task: 2, folder: 1 },
  });
  const text = JSON.stringify(out);
  for (const secret of Object.values(PLANTED)) assert.equal(text.includes(secret), false);
  assert.equal(text.includes('Add hours'), false, 'no title of a task');
  assert.equal(text.includes('harbor-cafe'), false, 'no folder of the work');
  assert.equal(redactSettings(null).folders.count, 0);
  // the allowlist never names a key, a token or anything a person wrote
  for (const key of SETTINGS_ALLOWED) assert.doesNotMatch(key, /token|secret|key$|accounts|workspaces|unread|note/i);
});
