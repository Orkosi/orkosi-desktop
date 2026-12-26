'use strict';

/**
 * chat-rich.test.js — how the Markdown of a message is read (renderer/chat-rich.js): the blocks of a text and the
 * pieces of a line, without React. The drawing is ChatRich.jsx; the end-to-end run chat-view.e2e.mjs looks at it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/chat-rich.js');

test('the blocks of a message: headings, lists nested by indent, ticks, tables, quotes, code with its language, lines', async () => {
  const { blocksOf } = await load();
  const blocks = blocksOf(
    [
      '# Title',
      '',
      'Some **bold** and [a file](./README.md).',
      '- one',
      '- two',
      '  - deep',
      '    - deeper',
      '- [x] done',
      '- [ ] todo',
      '',
      '1. first',
      '2. second',
      '',
      '| A | B |',
      '|---|---|',
      '| 1 | 2 |',
      '',
      '> quoted',
      '> more',
      '',
      '---',
      '',
      '```js',
      'const a = 1;',
      '```',
      'last para',
    ].join('\n'),
  );
  assert.deepEqual(
    blocks.map((b) => b.kind),
    ['h', 'p', 'list', 'list', 'table', 'quote', 'rule', 'code', 'p'],
  );
  assert.deepEqual([blocks[0].level, blocks[0].text], [1, 'Title']);
  const [points, numbers] = [blocks[2], blocks[3]];
  assert.equal(points.ordered, false);
  assert.deepEqual(
    points.items.map((i) => i.text),
    ['one', 'two', 'done', 'todo'],
  );
  assert.deepEqual(
    points.items.map((i) => i.check),
    [null, null, 'done', 'todo'],
  );
  assert.equal(points.items[1].list.items[0].text, 'deep');
  assert.equal(points.items[1].list.items[0].list.items[0].text, 'deeper');
  assert.deepEqual([numbers.ordered, numbers.start, numbers.items.length], [true, 1, 2]);
  assert.deepEqual(blocks[4], { kind: 'table', head: ['A', 'B'], rows: [['1', '2']] });
  assert.equal(blocks[5].text, 'quoted\nmore');
  assert.deepEqual(blocks[7], { kind: 'code', lang: 'js', text: 'const a = 1;' });
  // a fence never closed runs to the end; a longer fence holds a shorter one
  assert.deepEqual(blocksOf('```\nopen'), [{ kind: 'code', lang: '', text: 'open' }]);
  assert.deepEqual(blocksOf('````md\n```js\nx\n```\n````'), [{ kind: 'code', lang: 'md', text: '```js\nx\n```' }]);
  // a numbered list that starts at 3 keeps its number; a blank line inside a list does not end it
  assert.deepEqual(
    blocksOf('3. three\n\n4. four').map((b) => [b.kind, b.start, b.items.length]),
    [['list', 3, 2]],
  );
});

test('the pieces of a line: code, bold, italics, struck words, links written out and bare', async () => {
  const { inlineOf } = await load();
  const kinds = (text) => inlineOf(text).map((p) => p.kind);
  assert.deepEqual(kinds('a **b** `c` _d_ ~~e~~ [f](https://g.h) https://i.j/k, l'), [
    'text',
    'strong',
    'text',
    'code',
    'text',
    'em',
    'text',
    'del',
    'text',
    'link',
    'text',
    'link',
    'text',
  ]);
  const [, strong] = inlineOf('x **bold _and em_**');
  assert.deepEqual(
    strong.parts.map((p) => p.kind),
    ['text', 'em'],
  );
  const link = inlineOf('[`code`](./a.js)')[0];
  assert.deepEqual([link.href, link.parts[0].kind, link.parts[0].text], ['./a.js', 'code', 'code']);
  const bare = inlineOf('see https://orkosi.com/pricing.')[1];
  assert.equal(bare.href, 'https://orkosi.com/pricing', 'the full stop after an address is not part of it');
  // an underscore inside a word is a letter, not italics; a star in arithmetic is a star
  assert.deepEqual(kinds('snake_case_name and 2 * 3 * 4'), ['text']);
  assert.deepEqual(inlineOf(''), []);
});
