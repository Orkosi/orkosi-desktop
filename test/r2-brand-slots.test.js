'use strict';

/**
 * r2-brand-slots.test.js — the default set of sharing cards laid out as slots: a light and a dark slot per card, one
 * per thumbnail, the filled count per group, a picture outside the set kept, pages and posts apart; the Generate
 * dialog's rules and body.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/brand/r2-brand-slots.js');
const row = (variant, theme, extra = {}) => ({
  id: `${variant}-${theme}`,
  kind: variant === 'og' ? 'og' : variant.startsWith('thumb') || variant === 'favicon' ? 'thumbnail' : 'social_card',
  variant,
  theme,
  subject_type: 'product',
  width: 1200,
  height: 630,
  ...extra,
});

test('the default set is 13 slots in three groups, each filled where a picture exists', async () => {
  const { buildSlots, filledWords, filledTone } = await load();
  const items = [row('og', 'light'), row('og', 'dark'), row('x_card', 'light'), row('favicon', 'light', { width: 512, height: 512 })];
  const { groups, others } = buildSlots(items, null);
  assert.deepEqual(
    groups.map((g) => [g.kind, g.total, g.filled]),
    [
      ['og', 2, 2],
      ['social_card', 6, 1],
      ['thumbnail', 3, 1],
    ],
  );
  assert.equal(filledWords(groups[1]), '1 of 6');
  assert.equal(filledTone(groups[0]), 'ok');
  assert.equal(filledTone(groups[1]), 'info');
  assert.deepEqual(others, []);
  // a slot knows its size without the catalogue
  const story = groups[1].slots.find((s) => s.id === 'linkedin_card:dark');
  assert.deepEqual([story.width, story.height, story.label, story.item], [1200, 627, 'LinkedIn card', null]);
  const icon = groups[2].slots.find((s) => s.variant === 'favicon');
  assert.equal(icon.item.id, 'favicon-light');
});

test('the catalogue sets the sizes and the defaults; a picture outside the set and a page picture have their places', async () => {
  const { buildSlots } = await load();
  const catalogue = {
    items: [{ variant: 'og', kind: 'og', width: 1200, height: 630, label: 'Open Graph', scope: 'og' }],
    defaults: ['og'],
  };
  const items = [
    row('story', 'light', { width: 1080, height: 1920 }),
    { ...row('og', 'light'), subject_type: 'page', subject_ref: '/pricing' },
  ];
  const { groups, others } = buildSlots(items, catalogue);
  assert.equal(groups[0].total, 2, 'og light and dark from the catalogue');
  assert.equal(groups[0].filled, 0, 'the page picture does not fill a product slot');
  assert.equal(groups[1].total, 1, 'the story keeps a place of its own');
  assert.equal(groups[1].slots[0].height, 1920);
  assert.equal(groups[0].slots[0].label, 'Open Graph');
  assert.equal(others.length, 1);
});

test('the Generate dialog: its rules, its body and the words of the answer', async () => {
  const { generateProblem, generateBody, generatedWords } = await load();
  assert.equal(generateProblem({ subject: 'product', variants: [] }), 'Pick at least one card.');
  assert.equal(generateProblem({ subject: 'post', variants: ['og'], title: ' ' }), 'A headline is needed for this subject.');
  assert.equal(
    generateProblem({ subject: 'page', variants: ['og'], title: 'Prices', path: 'pricing' }),
    'The path of the page starts with /.',
  );
  assert.equal(generateProblem({ subject: 'product', variants: ['og'] }), '');
  assert.deepEqual(
    generateBody('harbor-cafe', {
      subject: 'page',
      variants: ['og', 'square'],
      title: ' Prices ',
      subtitle: '',
      path: '/pricing',
      theme: 'dark',
    }),
    {
      product_slug: 'harbor-cafe',
      subject: { type: 'page', title: 'Prices', path: '/pricing' },
      variants: ['og', 'square'],
      theme: 'dark',
    },
  );
  assert.equal(generateBody('harbor-cafe', { subject: 'product', variants: ['og'] }).theme, 'auto');
  assert.equal(generatedWords({ generated: 3, unchanged: 1, kept: 1 }), '3 drawn, 1 already up to date, 1 of your own kept.');
  assert.equal(generatedWords({ generated: 0, unchanged: 0 }), 'Nothing needed drawing.');
});
