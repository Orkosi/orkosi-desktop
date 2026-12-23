'use strict';

/** find.test.js — the find bar of a terminal: the colours of the marks, the words of the count, and what is swallowed. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createKeys } = require('../src/main/keys');

const load = () => import('../src/renderer/src/terminal-find.js');

test('the marks are plain hex colours made of the brand’s own', async () => {
  const { mixHex, findOptions } = await load();
  assert.equal(mixHex('#0052ff', '#ffffff', 0.5), '#80a9ff');
  assert.equal(mixHex('#fff', '#000000', 1), '#ffffff');
  const { decorations } = findOptions({ caseSensitive: true, regex: false, primary: '#3d7bff', background: '#121214' });
  assert.match(decorations.matchBackground, /^#[0-9a-f]{6}$/);
  assert.match(decorations.activeMatchBackground, /^#[0-9a-f]{6}$/);
  assert.notEqual(decorations.matchBackground, decorations.activeMatchBackground, 'the match in front stands out');
});

test('the count in words', async () => {
  const { countWords } = await load();
  assert.equal(countWords({ resultIndex: -1, resultCount: 0 }), 'No results');
  assert.equal(countWords({ resultIndex: 0, resultCount: 7 }), '1 of 7');
  assert.equal(countWords({ resultIndex: -1, resultCount: 1000 }), '1000+');
});

test('a mark that cannot be drawn and a half-typed pattern end no search; any other error does', async () => {
  const { safeFind, validPattern } = await load();
  const tooNarrow = () => {
    throw new Error('This API only accepts positive integers');
  };
  assert.equal(safeFind(tooNarrow, 'x', {}), false);
  const asked = [];
  const pattern = (term, options) => {
    asked.push(term);
    if (options.regex && term) RegExp(term);
    return false;
  };
  assert.equal(safeFind(pattern, 'foo(', { regex: true }), false);
  assert.deepEqual(asked, ['foo(', ''], 'the matches of before are cleared');
  assert.equal(validPattern('foo('), false);
  assert.throws(
    () =>
      safeFind(
        () => {
          throw new Error('broken');
        },
        'x',
        {},
      ),
    /broken/,
  );
});

test('a shortcut the person gave to another action before "find" existed stays with that action', () => {
  const keys = createKeys({ get: () => ({ search: 'CmdOrCtrl+F' }), set: () => {} });
  assert.equal(keys.of('search'), 'CmdOrCtrl+F');
  assert.equal(keys.of('find'), null);
  assert.equal(createKeys({ get: () => ({}), set: () => {} }).of('find'), 'CmdOrCtrl+F');
});
