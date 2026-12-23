'use strict';

/**
 * r2-brand-generating.test.js — the frame a piece is drawn in (its own size first, then the preset's), the stages of
 * its run with the live one marked, the hint of what to expect, and the words over the list of pieces.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/creative/r2-brand-generating.js');

test('the frame: the finished output first, then the listed preset, then the known shape, then the kind', async () => {
  const { frameOf, ratioOf, fitOf } = await load();
  const presets = [{ id: 'og', width: 1200, height: 630 }];
  assert.deepEqual(frameOf('image', { preset: 'og', outputs: [{ width: 1600, height: 900 }] }, presets), { width: 1600, height: 900 });
  assert.deepEqual(frameOf('image', { preset: 'og', outputs: [] }, presets), { width: 1200, height: 630 });
  assert.deepEqual(frameOf('image', { preset: 'story', outputs: [] }, presets), { width: 9, height: 16 });
  assert.deepEqual(frameOf('image', { preset: 'unknown' }), { width: 1, height: 1 });
  assert.deepEqual(frameOf('video', { preset: 'unknown' }), { width: 16, height: 9 });
  assert.deepEqual(frameOf('video', null), { width: 16, height: 9 });
  // an output without a size does not stand in the way of the preset
  assert.deepEqual(frameOf('image', { preset: 'square', outputs: [{ url: 'x' }] }), { width: 1, height: 1 });
  assert.equal(ratioOf({ width: 1200, height: 630 }), '1200 / 630');
  assert.equal(fitOf({ width: 16, height: 9 }), 'cover');
  assert.equal(fitOf({ width: 9, height: 16 }), 'contain');
  assert.equal(fitOf({ width: 1, height: 1 }), 'cover');
});

test('the stages: a picture, a clip, a composed clip and an actor ad each have their own run', async () => {
  const { stagesOf } = await load();
  const ids = (list) => list.map((s) => s.id);
  const states = (list) => list.map((s) => s.state).join(' ');
  assert.deepEqual(ids(stagesOf('image', { status: 'queued' })), ['queued', 'generating', 'saving']);
  assert.equal(states(stagesOf('image', { status: 'queued' })), 'live todo todo');
  assert.equal(states(stagesOf('image', { status: 'running' })), 'done live todo', 'no stage said yet: the first after the queue');
  assert.equal(states(stagesOf('image', { status: 'running', options: { progress: { stage: 'saving' } } })), 'done done live');
  assert.deepEqual(ids(stagesOf('video', { status: 'running' })), ['queued', 'generating', 'stitching', 'saving']);
  assert.deepEqual(ids(stagesOf('video', { status: 'running', options: { use_case: 'product_showcase' } })), [
    'queued',
    'capturing',
    'composing',
    'rendering',
    'saving',
  ]);
  assert.equal(
    states(stagesOf('video', { status: 'running', options: { progress: { stage: 'rendering' } } })),
    'done done done live todo',
    'a composed stage names the composed run',
  );
  const actor = stagesOf('video', { status: 'running', options: { actor_ad: {}, progress: { stage: 'still' } } });
  assert.deepEqual(ids(actor), ['queued', 'recording', 'voiceover', 'still', 'generating', 'stitching', 'saving']);
  assert.equal(actor.find((s) => s.id === 'still').label, 'Presenter');
  assert.equal(actor.filter((s) => s.state === 'live').length, 1);
});

test('the hint says what to expect for the run it is on', async () => {
  const { waitHint } = await load();
  assert.match(waitHint('image', { status: 'queued' }), /as soon as a slot is free/);
  assert.match(waitHint('image', { status: 'running' }), /under two minutes/);
  assert.match(waitHint('video', { status: 'running' }), /one to a few minutes/);
  assert.match(waitHint('video', { status: 'running', options: { actor_ad: {} } }), /a few minutes/);
});

test('the words over the list: the total never below what is shown, the ones in progress said', async () => {
  const { resultCounts, summaryLine, countWords } = await load();
  const rows = [{ status: 'succeeded' }, { status: 'running' }, null, { status: 'queued' }];
  assert.deepEqual(resultCounts(rows, 31), { total: 31, shown: 3, active: 2 });
  assert.deepEqual(resultCounts(rows, null), { total: 3, shown: 3, active: 2 });
  assert.deepEqual(resultCounts(rows, 1), { total: 3, shown: 3, active: 2 }, 'a total below the shown is the shown');
  assert.equal(summaryLine('image', resultCounts(rows, 31)), '31 pictures, 2 in progress');
  assert.equal(summaryLine('video', { total: 1, shown: 1, active: 0 }), '1 clip');
  assert.equal(countWords('image', 1), '1 picture');
  assert.equal(countWords('video', 4), '4 clips');
});
