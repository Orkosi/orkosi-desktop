'use strict';

/**
 * seo-b-console.test.js — the pure words of the Search Console and Opportunities tabs of SEO: a change against the
 * period before, a position, a quick win, a page losing clicks, the share of voice, the connection and a sync.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/seo/_seo-sc-model.js');

test('a change against the period before: a whole percentage, words with a tone, and places for a position', async () => {
  const { changeWords, deltaPercent } = await model();
  assert.equal(deltaPercent(0.254), 25);
  assert.equal(deltaPercent(null), null);
  assert.deepEqual(changeWords(0.12, 28), { text: 'Up 12% on the 28 days before', tone: 'ok' });
  assert.deepEqual(changeWords(-0.08, 7), { text: 'Down 8% on the 7 days before', tone: 'bad' });
  assert.deepEqual(changeWords(0, 28), { text: 'The same as the 28 days before', tone: 'muted' });
  assert.deepEqual(changeWords(-1.4, 28, { lowerIsBetter: true, places: true }), {
    text: 'Down 1.4 places on the 28 days before',
    tone: 'ok',
  });
  assert.equal(changeWords(undefined, 28), null, 'no period before: nothing is said, never "0%"');
});

test('a position and a share as a person reads them, nothing when there is no figure', async () => {
  const { percent, positionText } = await model();
  assert.equal(positionText(8.26), '8.3');
  assert.equal(positionText(0), '');
  assert.equal(positionText(null), '');
  assert.equal(percent(0.1234), '12.3%');
  assert.equal(percent(undefined), '');
});

test('a quick win: its advice and its figures, from Search Console or from the followed keywords', async () => {
  const { quickWinAdvice, quickWinFigures } = await model();
  assert.match(quickWinAdvice({ action: 'improve_snippet' }), /few people click/);
  assert.match(quickWinAdvice({ action: 'move_up' }), /Close to the top/);
  const win = { position: 11.4, impressions: 640, ctr: 0.014, expected_ctr: 0.021 };
  assert.equal(quickWinFigures(win, true), 'Position 11.4 · 640 times shown · 1.4% pressed (2.1% is usual)');
  assert.equal(quickWinFigures({ position: 7, impressions: 320 }, false), 'Position 7 · 320 searches a month');
});

test('a page losing clicks: the badge of its severity, its figures and its loss', async () => {
  const { decayFigures, decaySeverity, lossText } = await model();
  assert.deepEqual(decaySeverity('high'), { label: 'Lost over half', tone: 'bad' });
  assert.equal(decaySeverity('nonsense').label, 'Slipping');
  assert.equal(
    decayFigures({ previous_clicks: 90, clicks: 51, previous_position: 6.1, position: 8.2 }),
    '90 clicks before, 51 now · position 6.1 to 8.2',
  );
  assert.equal(lossText({ change_pct: -0.433 }), '-43%');
  assert.equal(lossText({}), '');
});

test('the share of voice sentence, the connection line and the sync sentence', async () => {
  const { connectionLine, keyOf, syncSentence, voiceSentence } = await model();
  assert.match(voiceSentence({ has_results: false }), /^Who gets the clicks of the keywords you follow/);
  assert.match(
    voiceSentence({ has_results: true, counted: 3, visibility_pct: 21 }),
    /3 followed keywords with kept results.*own share is 21%/,
  );
  assert.equal(connectionLine({ gsc: { connected: false } }), 'Sign in with the Google account that owns this property.');
  assert.equal(
    connectionLine({ gsc: { connected: true, property: 'sc-domain:harborcafe.test', email: 'ana@harborcafe.test' } }, '5 minutes ago'),
    'sc-domain:harborcafe.test · ana@harborcafe.test · last read 5 minutes ago',
  );
  assert.equal(connectionLine({ gsc: { connected: true, property: 'sc-domain:x.test' } }), 'sc-domain:x.test · not read yet');
  assert.equal(
    syncSentence({ source: 'gsc', checked: 3, updated: 2, skipped: 1, charged_cents: 0 }),
    'Read from Search Console · 2 keywords updated · 3 checked, 1 skipped · nothing charged.',
  );
  assert.equal(syncSentence(null), '');
  assert.equal(keyOf('  Harbor   Cafe '), 'harbor cafe');
});
