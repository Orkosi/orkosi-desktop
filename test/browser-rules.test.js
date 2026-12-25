'use strict';

/** browser-rules.test.js — the rules of the browser pane: addresses, where a navigation goes, words, zoom, problems. */

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ORKOSI_RULE,
  ONLY_WEB,
  addressOf,
  decide,
  failWords,
  shownAddress,
  partitionOf,
  nextZoom,
  problemOf,
  addProblem,
  problemsMessage,
  isLocal,
  isOrkosi,
} = require('../src/main/browser-rules');

test('what is typed in the address line: a port alone is this computer, a name is a site, a whole address stays', () => {
  assert.deepEqual(addressOf('5173'), { url: 'http://localhost:5173/' });
  assert.deepEqual(addressOf(' :3000/admin '), { url: 'http://localhost:3000/admin' });
  assert.deepEqual(addressOf('localhost:8080'), { url: 'http://localhost:8080/' });
  assert.deepEqual(addressOf('127.0.0.1:9000/x?y=1'), { url: 'http://127.0.0.1:9000/x?y=1' });
  assert.deepEqual(addressOf('0.0.0.0:4000'), { url: 'http://localhost:4000/' });
  assert.deepEqual(addressOf('http://0.0.0.0:4000/a'), { url: 'http://localhost:4000/a' });
  assert.deepEqual(addressOf('developer.mozilla.org/en-US/docs'), { url: 'https://developer.mozilla.org/en-US/docs' });
  assert.deepEqual(addressOf('https://example.com/docs#top'), { url: 'https://example.com/docs#top' });
  assert.deepEqual(addressOf('HTTP://Example.COM'), { url: 'http://example.com/' });
});

test('what is refused in the address line, and why', () => {
  assert.equal(addressOf('').refused, 'Type an address, or the port of a server of this folder.');
  assert.equal(addressOf('70000').refused, 'A port is a number from 1 to 65535.');
  assert.equal(addressOf('0').refused, 'A port is a number from 1 to 65535.');
  assert.equal(addressOf('hello world').refused, 'That is not an address this pane can open.');
  assert.equal(addressOf('just-a-word').refused, 'That is not an address this pane can open.');
  assert.equal(addressOf('file:///etc/passwd').refused, ONLY_WEB);
  assert.equal(addressOf('javascript:alert(1)').refused, ONLY_WEB);
  assert.equal(addressOf('ftp://files.example.com').refused, ONLY_WEB);
  assert.equal(addressOf('orkosi.com').refused, ORKOSI_RULE);
  assert.equal(addressOf('https://app.orkosi.com/tasks').refused, ORKOSI_RULE);
  assert.equal(addressOf('https://dev.orkosi.com').refused, ORKOSI_RULE);
  // a custom stage of Orkosi the app knows is Orkosi too; a site whose name merely holds the word is not
  assert.equal(addressOf('https://orkosi.local:8443/x', ['https://orkosi.local:8443']).refused, ORKOSI_RULE);
  assert.equal(addressOf('https://notorkosi.com/').url, 'https://notorkosi.com/');
  assert.equal(addressOf('https://orkosi.com.evil.test/').url, 'https://orkosi.com.evil.test/');
});

test('an address of this computer, an address of Orkosi', () => {
  assert.equal(isLocal('http://localhost:5173/'), true);
  assert.equal(isLocal('http://127.0.0.1:3000/x'), true);
  assert.equal(isLocal('http://[::1]:3000/'), true);
  assert.equal(isLocal('http://app.localhost:3000/'), true);
  assert.equal(isLocal('https://example.com/'), false);
  assert.equal(isLocal('file:///tmp/x.html'), false);
  assert.equal(isLocal('not an address'), false);
  assert.equal(isOrkosi('https://orkosi.com/'), true);
  assert.equal(isOrkosi('https://www.orkosi.com/pricing'), true);
  assert.equal(isOrkosi('https://example.com/', ['https://example.com']), true);
  assert.equal(isOrkosi('https://example.com/', ['not an origin']), false);
  assert.equal(isOrkosi('garbage'), false);
});

test('where a navigation goes: the site asked for and this computer load, another site opens outside, the rest is refused', () => {
  const from = 'http://localhost:5173/';
  assert.deepEqual(decide(from, 'http://localhost:5173/about'), { action: 'load' });
  assert.deepEqual(decide(from, 'http://127.0.0.1:8000/api'), { action: 'load' }, 'another server of this computer');
  assert.deepEqual(decide(null, 'https://example.com/'), { action: 'load' }, 'the first address, typed by the person');
  assert.deepEqual(decide('https://example.com/docs', 'https://example.com/docs/next'), { action: 'load' });
  const out = decide(from, 'https://github.com/x/y');
  assert.equal(out.action, 'outside');
  assert.match(out.words, /^github\.com opened in your browser/);
  assert.deepEqual(decide(from, 'file:///etc/hosts'), { action: 'refuse', words: ONLY_WEB });
  assert.deepEqual(decide(from, 'javascript:void(0)'), { action: 'refuse', words: ONLY_WEB });
  assert.deepEqual(decide(from, 'orkosi://open'), { action: 'refuse', words: ONLY_WEB });
  assert.deepEqual(decide(from, 'https://orkosi.com/'), { action: 'refuse', words: ORKOSI_RULE });
  assert.deepEqual(decide(null, 'https://orkosi.com/'), { action: 'refuse', words: ORKOSI_RULE }, 'not even as the first address');
  assert.deepEqual(decide('https://example.com/', 'https://orkosi.com/'), { action: 'refuse', words: ORKOSI_RULE });
  assert.deepEqual(decide(from, 'about:blank'), { action: 'load' });
  assert.deepEqual(decide('not an address', 'https://example.com/'), { action: 'load' });
  assert.deepEqual(decide(from, ''), { action: 'refuse', words: ONLY_WEB });
});

test('a failed load in plain words', () => {
  assert.equal(failWords(-102, 'http://localhost:5173/'), 'Nothing answers at localhost:5173. Is the server running?');
  assert.equal(failWords(-105, 'https://no-such.example/'), 'no-such.example was not found. Check the address.');
  assert.equal(failWords(-106, 'https://example.com/'), 'This computer is not connected to the internet.');
  assert.equal(failWords(-118, 'https://example.com/'), 'example.com took too long to answer.');
  assert.equal(failWords(-201, 'https://example.com/'), 'The certificate of example.com could not be trusted, so the page was not loaded.');
  assert.equal(failWords(-999, 'https://example.com/a'), 'The page at example.com could not be loaded.');
  assert.equal(failWords(-999, 'garbage'), 'The page at garbage could not be loaded.');
  for (const code of [-102, -105, -7, -200, -501, -27, 0]) assert.doesNotMatch(failWords(code, 'http://x/'), /ERR_|net::|-\d/);
});

test('the address as the line shows it', () => {
  assert.equal(shownAddress('http://localhost:5173/'), 'localhost:5173');
  assert.equal(shownAddress('http://localhost:5173/admin?x=1'), 'localhost:5173/admin?x=1');
  assert.equal(shownAddress('https://example.com/'), 'https://example.com');
  assert.equal(shownAddress('https://example.com/docs/#top'), 'https://example.com/docs/#top');
  assert.equal(shownAddress('about:blank'), 'about:blank');
  assert.equal(shownAddress(''), '');
});

test('a partition per folder, with nothing a partition name cannot hold', () => {
  assert.equal(partitionOf('ws_1'), 'persist:page-ws_1');
  assert.match(partitionOf('a/b c:d'), /^persist:page-folder\.[a-f0-9]{64}$/);
  assert.notEqual(partitionOf('a/b c:d'), partitionOf('a_b_c_d'));
  assert.notEqual(partitionOf('one'), partitionOf('two'));
  assert.ok(partitionOf('x'.repeat(300)).length <= 'persist:page-'.length + 80);
  assert.notEqual(partitionOf('x'.repeat(300) + 'a'), partitionOf('x'.repeat(300) + 'b'));
});

test('the zoom steps', () => {
  assert.equal(nextZoom(1, 1), 1.1);
  assert.equal(nextZoom(1, -1), 0.9);
  assert.equal(nextZoom(2, 1), 2, 'the top');
  assert.equal(nextZoom(0.5, -1), 0.5, 'the floor');
  assert.equal(nextZoom(1.3, 1), 1.5, 'from between two steps, up');
  assert.equal(nextZoom(1.3, -1), 1.25, 'from between two steps, down');
  assert.equal(nextZoom(1.7, 0), 1, 'back to the size of the page');
  assert.equal(nextZoom(undefined, 1), 1.1);
});

test('the problems of a page: kept small, the same one counted and not listed twice, at most a hundred', () => {
  const now = 1000;
  const p1 = problemOf(
    'console',
    { message: '  Uncaught TypeError: x is   not a function ', sourceId: 'http://localhost:5173/app.js', line: 12 },
    now,
  );
  assert.deepEqual(p1, {
    kind: 'console',
    words: 'Uncaught TypeError: x is not a function',
    where: 'http://localhost:5173/app.js:12',
    at: now,
  });
  assert.equal(problemOf('console', { message: '   ' }), null);
  assert.equal(
    problemOf('request', { url: 'http://localhost:5173/api/x', method: 'post', status: 500, statusText: 'Internal Server Error' }).words,
    'POST http://localhost:5173/api/x was answered 500 Internal Server Error',
  );
  assert.equal(
    problemOf('request', { url: 'http://localhost:9/x', error: 'net::ERR_CONNECTION_REFUSED' }).words,
    'GET http://localhost:9/x failed (ERR_CONNECTION_REFUSED)',
  );
  assert.equal(problemOf('request', {}), null);
  assert.equal(problemOf('load', { words: 'Nothing answers.', url: 'http://localhost:1/' }).where, 'http://localhost:1/');
  assert.equal(problemOf('other', { words: 'x' }), null);
  // very long words are cut
  assert.equal(problemOf('console', { message: 'é'.repeat(2000) }).words.length, 400);
  let list = [];
  list = addProblem(list, p1);
  list = addProblem(list, { ...p1, at: now + 5 });
  list = addProblem(list, null);
  assert.equal(list.length, 1);
  assert.equal(list[0].times, 2);
  assert.equal(list[0].at, now + 5);
  for (let n = 0; n < 150; n += 1) list = addProblem(list, problemOf('console', { message: `error ${n}` }, now + n));
  assert.equal(list.length, 100);
  assert.equal(list[99].words, 'error 149');
});

test('the problems as the message for the coding tool', () => {
  assert.equal(problemsMessage('http://localhost:5173/', []), 'The page http://localhost:5173/ shows no problem right now.');
  const list = addProblem(
    addProblem([], problemOf('console', { message: 'boom', sourceId: 'http://localhost:5173/app.js', line: 3 })),
    problemOf('request', { url: 'http://localhost:5173/api/x', status: 404 }),
  );
  const said = problemsMessage(
    'http://localhost:5173/',
    addProblem(list, problemOf('console', { message: 'boom', sourceId: 'http://localhost:5173/app.js', line: 3 })),
  );
  assert.equal(
    said,
    [
      'Problems of the page http://localhost:5173/ (2 kinds):',
      '- In the console: boom — http://localhost:5173/app.js:3 (2 times)',
      '- A request: GET http://localhost:5173/api/x was answered 404',
    ].join('\n'),
  );
});
