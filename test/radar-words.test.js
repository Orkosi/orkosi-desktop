'use strict';

/**
 * radar-words.test.js — the Brand radar's words (screens/seo/_radar-words.js): a place keeps its own name, the
 * places named are the ones this platform can read, a mention's harm and risk, and the set-up form: how it opens,
 * what it refuses, and the body it sends with every website written as its bare name.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const words = () => import('../src/renderer/src/orkosi/screens/seo/_radar-words.js');

test('places: a known id in words, an unknown one by its own name, and only the readable ones named', async () => {
  const { placeWords, placeIcon, headerPlaces, promisedPlaces, listOfWords } = await words();
  assert.equal(placeWords('reddit'), 'Reddit');
  assert.equal(placeWords('lookalike'), 'Website named like yours');
  assert.equal(placeWords('news'), 'news', 'never somebody else’s name');
  assert.equal(placeWords(''), 'Web');
  assert.equal(placeIcon('lookalike'), 'fingerprint');
  assert.equal(listOfWords(['a']), 'a');
  assert.equal(listOfWords(['a', 'b', 'c']), 'a, b and c');
  assert.equal(headerPlaces(null), 'the web, Reddit and review sites');
  assert.equal(
    headerPlaces([
      { id: 'x', available: true },
      { id: 'youtube', available: false },
    ]),
    'the web, Reddit, X and review sites',
  );
  assert.match(
    promisedPlaces([{ id: 'youtube', available: true }]),
    /Bluesky, YouTube and your connected accounts, for your name and your website\.$/,
  );
});

test('harm, how serious, risk, and the words that depend on what was found', async () => {
  const { harmOf, seriousWord, riskOf, findWords } = await words();
  assert.equal(harmOf({ harmful: false }), null);
  assert.deepEqual(harmOf({ harmful: true, severity: 1 }), ['warn', 'Harmful']);
  assert.deepEqual(harmOf({ harmful: true, severity: 2, harm_label: 'Complaint' }), ['bad', 'Complaint']);
  assert.deepEqual(harmOf({ harmful: true, severity: 4, harm_label: 'Looks like your website' }), [
    'bad',
    'Looks like your website, severe',
  ]);
  assert.equal(seriousWord({ severity: 4 }), 'severe');
  assert.equal(seriousWord({ severity: 2, severity_word: 'medium' }), 'medium');
  assert.equal(seriousWord({ severity: 0, severity_word: 'none' }), '');
  assert.equal(riskOf('high')[1], 'High risk');
  assert.equal(riskOf('whatever')[1], 'Not read');
  const look = findWords({ source: 'lookalike', published_at: '2026-12-01' });
  assert.equal(look.when, 'Registered');
  assert.equal(look.dayOnly, true);
  assert.match(look.note, /Open it with care/);
  const text = findWords({ source: 'reddit', classified_by: 'rules' });
  assert.equal(text.when, 'Found');
  assert.match(text.note, /word rules only/);
  assert.equal(findWords({ source: 'web', published_at: 'x', classified_by: 'model' }).note, null);
});

test('the set-up form opens from the monitor or the suggestion, refuses what it must, and sends bare names', async () => {
  const { formOf, formProblems, monitorBody, bareDomain, cleanWords } = await words();
  assert.equal(bareDomain('https://www.Acme.com/pricing'), 'acme.com');
  assert.equal(bareDomain('Acme.com/'), 'acme.com');
  assert.equal(bareDomain('not a site'), '');
  assert.equal(bareDomain(''), '');
  assert.deepEqual(cleanWords([' Acme ', 'acme', '', null, 'Other']), ['Acme', 'Other']);
  const sources = [
    { id: 'web', default: true, available: true },
    { id: 'x', default: true, available: false },
    { id: 'reddit', default: false, available: true },
  ];
  const fresh = formOf({ monitor: null, suggested: { url: 'https://quaybooks.test', brand_name: 'Quay Books' }, sources });
  assert.equal(fresh.url, 'https://quaybooks.test');
  assert.deepEqual(fresh.sources, ['web'], 'a place that cannot be read today is not ticked');
  assert.equal(fresh.schedule, 'weekly');
  assert.equal(fresh.is_active, true);
  const held = formOf({
    monitor: { url: 'https://a.test', brand_name: 'A', sources: ['reddit'], schedule: 'daily', is_active: false },
    sources,
  });
  assert.deepEqual([held.sources, held.schedule, held.is_active, held.alert_harmful], [['reddit'], 'daily', false, true]);
  assert.deepEqual(formProblems({ url: 'nope', brand_name: 'A', terms: [], excluded_terms: [], ignored_domains: [], sources: [] }), {
    url: 'Write the address of your website, like acme.com.',
    brand_name: 'Write the name people use for your business.',
    sources: 'Pick at least one place to read.',
  });
  assert.deepEqual(formProblems({ ...fresh, terms: ['a', 'b', 'c'] }, { maxTerms: 2 }), { terms: 'At most 2 other words.' });
  assert.deepEqual(formProblems(fresh), {});
  assert.deepEqual(
    monitorBody({ ...fresh, url: ' https://quaybooks.test ', terms: ['Quay', 'quay'], ignored_domains: ['Https://Partner.com/x', 'odd'] }),
    {
      url: 'https://quaybooks.test',
      brand_name: 'Quay Books',
      terms: ['Quay'],
      excluded_terms: [],
      ignored_domains: ['partner.com', 'odd'],
      sources: ['web'],
      schedule: 'weekly',
      alert_harmful: true,
      is_active: true,
    },
  );
});
