'use strict';

/**
 * chart-scale.test.js — the one scale of every chart (orkosi/chart-scale.js): whole ticks for things that are
 * counted, round steps, as many ticks as the height holds, and the labels under the x axis thinned to the width.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/chart-scale.js');

test('the ticks of a count are whole numbers: never 0 / 2.5 / 5', async () => {
  const { ticksOf } = await load();
  assert.deepEqual(ticksOf(5, { whole: true, count: 2 }), [0, 5]);
  assert.deepEqual(ticksOf(5, { whole: true, count: 4 }), [0, 2, 4, 6]);
  assert.deepEqual(ticksOf(12, { whole: true, count: 4 }), [0, 5, 10, 15]);
  assert.deepEqual(ticksOf(2140, { whole: true, count: 4 }), [0, 1000, 2000, 3000]);
  assert.deepEqual(ticksOf(100, { whole: true, count: 4 }), [0, 25, 50, 75, 100]);
  for (const top of [1, 3, 7, 11, 49, 99, 101, 999, 12345, 1e6]) {
    for (const count of [1, 2, 3, 4, 5]) {
      const ticks = ticksOf(top, { whole: true, count });
      assert.ok(ticks.every(Number.isInteger), `whole for ${top} × ${count}: ${ticks}`);
      assert.ok(ticks.length - 1 <= count, `at most ${count} intervals for ${top}: ${ticks}`);
      assert.ok(ticks[ticks.length - 1] >= top, `the top covers ${top}: ${ticks}`);
      assert.equal(ticks[0], 0);
    }
  }
});

test('a measured value may take a half step; a top of nought or nothing is drawn on a scale of one', async () => {
  const { ticksOf } = await load();
  assert.deepEqual(ticksOf(0.9, { count: 4 }), [0, 0.25, 0.5, 0.75, 1]);
  assert.deepEqual(ticksOf(0.3, { count: 2 }), [0, 0.2, 0.4]);
  assert.deepEqual(ticksOf(0, { whole: true, count: 2 }), [0, 1]);
  assert.deepEqual(ticksOf(NaN, { whole: true, count: 2 }), [0, 1]);
  assert.deepEqual(ticksOf(null, { whole: true, count: 4 }), [0, 1]);
});

test('the number of ticks follows the height; the labels under the axis follow the width', async () => {
  const { tickCountFor, labelEvery, AXIS_FONT_PX } = await load();
  assert.equal(tickCountFor(148), 4);
  assert.equal(tickCountFor(108), 3);
  assert.equal(tickCountFor(60), 2);
  assert.equal(tickCountFor(10), 2);
  assert.equal(labelEvery(30, 720), 3);
  assert.equal(labelEvery(30, 250), 10);
  assert.equal(labelEvery(5, 720), 1);
  assert.equal(labelEvery(14, 120), 7);
  assert.equal(AXIS_FONT_PX, 11);
});

test('a series is whole when every measured value is', async () => {
  const { allWhole } = await load();
  assert.equal(allWhole([1, 2, null, undefined, '', 40]), true);
  assert.equal(allWhole([1, 2.5]), false);
  assert.equal(allWhole([]), true);
});
