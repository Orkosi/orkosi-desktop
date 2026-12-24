'use strict';

/**
 * r2-brand-ideas.test.js — the ready-made ideas of Create for my brand: eight per studio, written from the product's
 * own words, a kind of piece kept only when the options list it, its price from the options, no doubled stop.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/creative/r2-brand-ideas.js');
const seed = {
  brand: { name: 'Harbor Cafe', tagline: 'Coffee on the water.', palette: { primary: '#0B4F6C', accent: '#E8DCC6' }, tone: 'warm, plain' },
  product: {
    name: 'Harbor Cafe',
    tagline: 'Coffee on the water.',
    description: 'A cafe by the harbor',
    audience: 'people who work nearby',
    differentiator: 'Every table sees the water.',
    features: ['Order ahead', 'Terrace tables'],
  },
};
const options = {
  idea_seed: seed,
  goals: [{ id: 'showcase', use_case: 'website_hero', credits: 12 }],
  use_cases: [{ id: 'website_hero' }, { id: 'email_header', estimate_credits: 9 }, { id: 'app_demo', credits: 40 }],
};

test('eight picture ideas, in the words of the product, priced from the options', async () => {
  const { imageIdeas } = await load();
  const ideas = imageIdeas(seed, options);
  assert.equal(ideas.length, 8);
  const hero = ideas.find((i) => i.id === 'hero');
  assert.equal(hero.title, 'Homepage hero for Harbor Cafe');
  assert.match(hero.prompt, /^A cafe by the harbor\. A wide, warm, plain scene[\s\S]*in the brand colours #0B4F6C and #E8DCC6/);
  assert.equal(hero.credits, 12, "the goal's price");
  const email = ideas.find((i) => i.id === 'email');
  assert.deepEqual([email.use_case, email.credits, email.preset], ['email_header', 9, 'email_header']);
  assert.match(email.prompt, /Terrace tables/);
  // a kind the options do not list runs as the person's own brief, at no stated price
  const mockup = ideas.find((i) => i.id === 'mockup');
  assert.deepEqual([mockup.use_case, mockup.credits], [null, 0]);
  for (const i of ideas) assert.doesNotMatch(i.prompt, /\.\s*\.(?!\.)/, `no doubled stop in ${i.id}`);
});

test('eight clip ideas; one that names the product does not say it twice', async () => {
  const { videoIdeas, ideasFor, openingOf } = await load();
  const ideas = videoIdeas(seed, options);
  assert.equal(ideas.length, 8);
  assert.equal(ideas[0].title, 'Harbor Cafe in use');
  assert.deepEqual([ideas[0].use_case, ideas[0].credits, ideas[0].mode], ['app_demo', 40, 'single']);
  assert.match(ideas.find((i) => i.id === 'social').prompt, /push-in on Order ahead for Harbor Cafe/);
  assert.equal(ideasFor('video', options).length, 8);
  assert.deepEqual(openingOf(ideas[0]), { use_case: 'app_demo', brief: ideas[0].prompt, preset: 'landscape' });
  assert.deepEqual(Object.keys(openingOf(ideas.find((i) => i.id === 'outcome'))), ['brief', 'preset']);
});

test('without a seed the ideas still read', async () => {
  const { imageIdeas } = await load();
  const ideas = imageIdeas(null, null);
  assert.equal(ideas.length, 8);
  assert.equal(ideas[0].title, 'Homepage hero for the product');
  for (const i of ideas) assert.doesNotMatch(i.prompt, /undefined|null|\[object/);
});
