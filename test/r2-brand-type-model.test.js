'use strict';

/**
 * r2-brand-type-model.test.js — the type read from a design reference as two samples: the family stack, the weight the
 * sample is drawn in, headings in capitals, the facts in words, and nothing for a row that was not read.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/brand/r2-brand-type-model.js');

test('headings and running text, each at the read weight, with the facts', async () => {
  const { typeSamplesOf } = await load();
  const rows = typeSamplesOf({
    type: {
      sizes: { h1: 64, body: 18 },
      families: { heading: 'Playfair Display', body: 'Lora' },
      kinds: { heading: 'serif', body: 'serif' },
      weights: { heading: 600, body: 400 },
      heading_case: 'uppercase',
    },
  });
  assert.equal(rows.length, 2);
  assert.deepEqual(
    [rows[0].family, rows[0].weight, rows[0].uppercase, rows[0].scale, rows[0].facts],
    ['"Playfair Display", serif', 600, true, 'display', 'Playfair Display, serif, 64 px, semibold, in capitals'],
  );
  assert.deepEqual(
    [rows[1].family, rows[1].weight, rows[1].uppercase, rows[1].facts],
    ['"Lora", serif', 400, false, 'Lora, serif, 18 px, regular'],
  );
});

test('a row that was not read is left out; a family alone is drawn as sans at regular', async () => {
  const { typeSamplesOf } = await load();
  const rows = typeSamplesOf({ type: { families: { body: 'Inter' } } });
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].key, rows[0].family, rows[0].weight, rows[0].facts], ['body', '"Inter", sans-serif', 400, 'Inter']);
  assert.deepEqual(typeSamplesOf(null), []);
  assert.deepEqual(typeSamplesOf({ type: { sizes: {} } }), []);
});

test('a family with CSS in its name is cleaned, and a weight of 900 is bold', async () => {
  const { typeSamplesOf } = await load();
  const [row] = typeSamplesOf({ type: { families: { heading: 'Odd"; color: red' }, weights: { heading: 900 } } });
  assert.equal(row.family, '"Odd color: red", sans-serif');
  assert.equal(row.weight, 700);
  assert.match(row.facts, /bold$/);
});
