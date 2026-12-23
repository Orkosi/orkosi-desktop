'use strict';

/**
 * seo-b-keywords.test.js — the pure part of the Keywords tab of SEO: what a cell says about a keyword (a position,
 * not in the results, never checked, not followed; a figure, not read, an estimate) and the sentences of a
 * position check (how far it is, how it ended, what it used).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/seo/_seo-kw-model.js');

test('a position cell says one thing for each state, never one sign for two', async () => {
  const { positionState, positionWords } = await model();
  assert.equal(positionState({ current_position: 6 }), 'ranked');
  assert.equal(positionWords({ current_position: 6 }), null, 'a known position is a number, not words');
  assert.equal(positionState({ current_position: null, last_checked_at: '2026-12-01T10:00:00Z' }), 'not_found');
  assert.equal(positionWords({ last_checked_at: '2026-12-01T10:00:00Z' }).text, 'Not in the top 100');
  assert.equal(positionWords({ last_checked_at: '2026-12-01T10:00:00Z', last_check_depth: 85 }).text, 'Not in the first 85 results');
  assert.equal(positionWords({ last_checked_at: '2026-12-01T10:00:00Z', last_check_depth: 100 }).text, 'Not in the top 100');
  assert.equal(positionState({ is_tracking: true }), 'not_checked');
  assert.equal(positionWords({ is_tracking: true }).text, 'Not checked yet');
  assert.equal(positionState({ is_tracking: false }), 'not_tracked');
  assert.equal(positionWords({ is_tracking: false }).text, 'Not followed');
  assert.equal(positionState({ position: 0, last_checked_at: null }), 'not_checked', 'a 0 is not a position');
});

test('the move since the check before: smaller is better, still is nothing', async () => {
  const { delta } = await model();
  assert.deepEqual(delta({ current_position: 6, previous_position: 9 }), { moved: 3, up: true });
  assert.deepEqual(delta({ current_position: 12, previous_position: 9 }), { moved: 3, up: false });
  assert.equal(delta({ current_position: 9, previous_position: 9 }), null);
  assert.equal(delta({ current_position: 9 }), null);
  assert.equal(delta({ previous_position: 9 }), null);
});

test('a figure is a figure, not read is not read, and a guess of the model is marked', async () => {
  const { figuresOf } = await model();
  assert.deepEqual(figuresOf({ search_volume: 320, difficulty: 18, source: 'dataforseo', metrics_checked_at: '2026-12-01' }), {
    volume: 320,
    difficulty: 18,
    estimate: false,
  });
  assert.deepEqual(figuresOf({}), { volume: null, difficulty: null, estimate: false });
  assert.deepEqual(figuresOf({ difficulty: 50, source: 'llm' }), { volume: null, difficulty: 50, estimate: true });
  assert.equal(figuresOf({ difficulty: 50, source: 'discovery', metrics_checked_at: '2026-12-01' }).estimate, false, 'measured since');
  assert.equal(figuresOf({ source: 'llm' }).estimate, false, 'nothing to mark when there is no figure');
  assert.equal(figuresOf({ volume: '1200' }).volume, 1200, 'the older name of the field is read too');
});

test('a check says how far it is, how it ended and what it used, in credits', async () => {
  const { runShare, runWords, chargedWords } = await model();
  assert.equal(runShare({ total: 12, done: 3 }), 25);
  assert.equal(runShare({ total: 0, done: 0 }), 0);
  assert.equal(runShare(null), 0);
  assert.equal(
    runWords({ total: 12, done: 12, charged_cents: 900, result: { updated: 12, failed: 0 } }),
    '12 of 12 keywords checked, 9 credits used',
  );
  assert.equal(
    runWords({ total: 12, done: 11, charged_cents: 825, result: { updated: 11, failed: 1, capped: true } }),
    '11 of 12 keywords checked, 1 could not be checked and was not charged, the rest are over the limit of one run, 8 credits used',
  );
  assert.equal(runWords({ total: 1, done: 1, charged_cents: 0, result: { updated: 1 } }), '1 of 1 keyword checked, no credits used');
  assert.equal(runWords({ total: 3, done: 2, charged_cents: 100, result: null }), '2 of 3 keywords checked, 1 credit used');
  assert.equal(chargedWords({ charged_cents: null }), 'no credits used');
  assert.equal(runWords(null), '');
});

test('the searches of the last year as points of a chart, oldest first, months only', async () => {
  const { trendPoints, trendChange } = await model();
  const points = trendPoints([
    { month: '2026-03', search_volume: 300 },
    { month: '2026-01', search_volume: 100 },
    { month: 'soon', search_volume: 5 },
    { month: '2026-02', search_volume: null },
  ]);
  assert.deepEqual(points, [
    { x: '2026-01-01', y: 100 },
    { x: '2026-02-01', y: 0 },
    { x: '2026-03-01', y: 300 },
  ]);
  assert.deepEqual(trendPoints(null), []);
  assert.equal(trendChange(0.254), 25.4);
  assert.equal(trendChange(-0.5), -50);
  assert.equal(trendChange(null), null);
});

test('the sentence under the title names the source of the positions and the cost of one check', async () => {
  const { refreshWords } = await model();
  assert.equal(refreshWords({ source: 'gsc', credits: 0 }, 'free', 4), 'Positions come from your Search Console: checking them is free.');
  assert.equal(
    refreshWords({ source: 'serp', credits: 9, tracked: 3 }, '9 credits', 5),
    'Positions are checked by searching Google once for each followed keyword: 9 credits for the 3 followed now.',
  );
  assert.equal(refreshWords(null, '', 5), 'Positions are checked by searching Google once for each followed keyword, which uses credits.');
});
