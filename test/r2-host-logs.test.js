'use strict';

/**
 * r2-host-logs.test.js — the pure part of the server log as a log viewer (screens/hosting/r2-host-logs.js): the
 * level codes, the search over the lines read, the piece to mark, the window's word and the count of lines.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/hosting/r2-host-logs.js');

test('the level codes are fixed and short', async () => {
  const { LEVEL_CODE, LEVEL_WORD } = await load();
  assert.deepEqual(LEVEL_CODE, { error: 'ERROR', warn: 'WARN', info: 'INFO', debug: 'DEBUG' });
  assert.ok(Object.keys(LEVEL_CODE).every((k) => LEVEL_WORD[k]));
});

test('the search reads the lines already read, ignoring case, and marks the first hit', async () => {
  const { matchLines, markIn } = await load();
  const lines = [{ message: 'GET /menu 200' }, { message: 'The Newsletter could not be sent' }, { message: '' }];
  assert.equal(matchLines(lines, '').length, 3);
  assert.equal(matchLines(lines, '  ').length, 3);
  assert.deepEqual(matchLines(lines, 'newsletter'), [lines[1]]);
  assert.deepEqual(matchLines(lines, 'MENU'), [lines[0]]);
  assert.deepEqual(matchLines(undefined, 'x'), []);
  assert.deepEqual(markIn('The Newsletter could not be sent', 'newsletter'), ['The ', 'Newsletter', ' could not be sent']);
  assert.equal(markIn('GET /menu 200', 'soup'), null);
  assert.equal(markIn('GET /menu 200', ''), null);
  assert.deepEqual(markIn('abc', 'abc'), ['', 'abc', '']);
});

test('the window the viewer is in, and the count of lines', async () => {
  const { windowWord, countWords } = await load();
  assert.deepEqual(windowWord({ following: true }), ['Live', 'ok']);
  assert.deepEqual(windowWord({ following: false }), ['Paused', 'muted']);
  assert.deepEqual(windowWord({ following: true, between: { from: 'a', to: 'b' } }), ['Past window', 'muted']);
  assert.equal(countWords(1, 1), '1 line');
  assert.equal(countWords(12, 12), '12 lines');
  assert.equal(countWords(2, 1200), '2 of 1,200 lines');
  assert.equal(countWords(0, 0), '0 lines');
});
