'use strict';

/**
 * skeleton-shape.test.js — what a Skeleton (kit.jsx) is made of per shape: lines of varying width that end short,
 * the rows and cells of a table, stat tiles, or one block (a card by default, else as tall as asked).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

test('lines: as many as asked, of varying width, the last one short', async () => {
  const { skeletonPlan } = await import('../src/renderer/src/orkosi/skeleton-shape.js');
  const three = skeletonPlan({ lines: 3 });
  assert.equal(three.kind, 'lines');
  assert.equal(three.lines.length, 3);
  for (const line of three.lines) assert.match(line.width, /^\d+%$/);
  assert.ok(new Set(three.lines.map((l) => l.width)).size > 1, 'not all the same width');
  const last = parseInt(three.lines[2].width, 10);
  assert.ok(last < parseInt(three.lines[0].width, 10) && last < parseInt(three.lines[1].width, 10), 'the last line is the short one');
  assert.equal(skeletonPlan({ lines: 1 }).lines.length, 1);
  assert.equal(skeletonPlan({ lines: 0 }).lines.length, 1, 'never nothing');
  assert.equal(skeletonPlan({ lines: 7 }).lines.length, 7);
});

test('rows: a table of rows and cells; three cells when no count is given', async () => {
  const { skeletonPlan } = await import('../src/renderer/src/orkosi/skeleton-shape.js');
  const table = skeletonPlan({ rows: 5, cols: 4 });
  assert.equal(table.kind, 'rows');
  assert.equal(table.rows.length, 5);
  for (const row of table.rows) {
    assert.equal(row.length, 4);
    for (const cell of row) assert.match(cell.width, /^\d+%$/);
  }
  assert.ok(parseInt(table.rows[0][0].width, 10) > parseInt(table.rows[0][1].width, 10), 'the first cell, a name, is the wide one');
  assert.deepEqual(table.rows[0], table.rows[4], 'every row is laid out the same, as a table is');
  assert.equal(skeletonPlan({ rows: 2 }).rows[0].length, 3);
  assert.equal(skeletonPlan({ rows: 0, cols: 0 }).rows.length, 1);
});

test('tiles: as many stat tiles as asked', async () => {
  const { skeletonPlan } = await import('../src/renderer/src/orkosi/skeleton-shape.js');
  assert.deepEqual(skeletonPlan({ tiles: 4 }), { kind: 'tiles', tiles: 4 });
  assert.deepEqual(skeletonPlan({ tiles: 0 }), { kind: 'tiles', tiles: 1 });
});

test('a block: a card by default, else as tall as asked; a shape wins over a block', async () => {
  const { skeletonPlan, CARD_HEIGHT } = await import('../src/renderer/src/orkosi/skeleton-shape.js');
  assert.deepEqual(skeletonPlan({ card: true }), { kind: 'block', height: CARD_HEIGHT, card: true });
  assert.deepEqual(skeletonPlan({}), { kind: 'block', height: CARD_HEIGHT, card: true }, 'nothing asked: a card');
  assert.deepEqual(skeletonPlan(), { kind: 'block', height: CARD_HEIGHT, card: true });
  assert.deepEqual(skeletonPlan({ height: 120 }), { kind: 'block', height: 120, card: false });
  assert.deepEqual(skeletonPlan({ card: true, height: 200 }), { kind: 'block', height: 200, card: true });
  assert.equal(skeletonPlan({ height: 0 }).height, 8, 'never flat');
  assert.equal(skeletonPlan({ lines: 2, card: true }).kind, 'lines');
  assert.equal(skeletonPlan({ tiles: 2, height: 50 }).kind, 'tiles');
});
