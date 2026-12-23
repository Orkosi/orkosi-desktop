'use strict';

/**
 * r2-brand-compare-model.test.js — the Now and With-<look> scenes of a look change: where the tokens and typefaces of
 * each come from, the person's own typefaces kept, and the words of what changes.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/brand/r2-brand-compare-model.js');
const look = {
  present: { family: 'arcade', name: 'Arcade', ground: '#0A0B10', button: '#C6FF3D', headline: 'Unbounded', body: 'Inter' },
  options: [
    {
      family: 'arcade',
      name: 'Arcade',
      current: true,
      tokens: { bg: '#0A0B10', primary: '#C6FF3D' },
      typography: { displayWeight: 800, radius: 4 },
      tagline: 'Play.',
    },
    {
      family: 'canopy',
      name: 'Canopy',
      current: false,
      tokens: { bg: '#FCFDFC', primary: '#8C961C' },
      typography: { display: 'Young Serif', body: 'Nunito Sans', displayWeight: 400, radius: 16 },
      tagline: 'Grow what lasts.',
    },
  ],
};
const estimate = {
  typefaces: { own: true, now: { heading: 'Manrope', body: 'Inter' }, look: { heading: 'Young Serif', body: 'Nunito Sans' } },
  confidence: 'medium',
};

test("Now wears the current option's tokens and the typefaces the estimate names", async () => {
  const { nowScene } = await load();
  const now = nowScene(look, estimate);
  assert.equal(now.label, 'Now');
  assert.equal(now.tokens.bg, '#0A0B10');
  assert.deepEqual([now.heading, now.body, now.weight, now.radius, now.words], ['Manrope', 'Inter', 800, 4, 'Play.']);
  // without the estimate, the words the server tells of the present look
  const plain = nowScene({ present: look.present, options: [] }, null);
  assert.deepEqual([plain.heading, plain.body, plain.tokens.bg, plain.tokens.primary], ['Unbounded', 'Inter', '#0A0B10', '#C6FF3D']);
});

test('With the look: its tokens and typefaces, or the own ones kept', async () => {
  const { scenesOf, changedWords } = await load();
  const picked = look.options[1];
  const [, next] = scenesOf(look, picked, estimate, false);
  assert.equal(next.label, 'With Canopy');
  assert.deepEqual([next.heading, next.body, next.tokens.bg, next.words], ['Young Serif', 'Nunito Sans', '#FCFDFC', 'Grow what lasts.']);
  const [, kept] = scenesOf(look, picked, estimate, true);
  assert.deepEqual([kept.heading, kept.body], ['Manrope', 'Inter']);
  assert.equal(
    changedWords(scenesOf(look, picked, estimate, false)),
    'What changes: the ground, the button colour and the typefaces (Manrope / Inter to Young Serif / Nunito Sans).',
  );
  assert.equal(changedWords(scenesOf(look, picked, estimate, true)), 'What changes: the ground and the button colour.');
  assert.equal(changedWords(scenesOf(look, look.options[0], estimate, true)), '');
});

test('the confidence of the estimate, in a word', async () => {
  const { confidenceWords } = await load();
  assert.equal(confidenceWords(estimate), 'A fair guess.');
  assert.equal(confidenceWords({ confidence: 'high' }), 'A firm figure.');
  assert.equal(confidenceWords({}), '');
});
