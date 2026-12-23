'use strict';

/**
 * blog-model.test.js — the plain rules of "Draft it for me" (screens/seo/_blog-model.js): what the form starts
 * with, what stops it, what it sends, the price sentence and how a run is shown.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/seo/_blog-model.js');
const say = (cents) => `${Math.round(cents)} credits`;

const options = {
  keywords: [{ id: 1, keyword: 'brunch by the harbor', search_volume: 900 }],
  prompts: [{ id: 7, prompt: 'Where to have brunch in Lisbon?' }],
  competitors: [{ id: 3, name: 'Cafe Rio', domain: 'https://www.caferio.pt/' }],
  article_types: [{ id: 'guide', label: 'A guide' }],
  competitor_article_types: [{ id: 'comparison', label: 'A comparison' }],
  competitor_info_max: 10,
  article: { sections: 5, pictures: 2, cover: true },
  prices: { draft_cents: 20, cover_cents: 25, picture_cents: 25, writing_cents: 32 },
};

test('the form starts on what is there, and stops on what is missing', async () => {
  const m = await model();
  const form = m.startForm(options, { tone: 'warm' });
  assert.equal(form.source, 'keyword');
  assert.equal(form.keywordId, '1');
  assert.equal(form.articleType, 'guide');
  assert.equal(m.startForm({ keywords: [] }).source, 'custom', 'nothing followed: own words first');
  assert.equal(m.startForm(options, { preset: { source: 'prompt', id: 7 } }).source, 'prompt');
  assert.equal(m.problemOf(form, options), null);
  assert.equal(m.problemOf({ ...form, source: 'custom', topic: 'ab' }, options), 'Say what the article is about.');
  assert.equal(m.problemOf({ ...form, source: 'custom', topic: 'a'.repeat(301) }, options, { topic: 300 }), 'The description is too long.');
  assert.equal(m.problemOf({ ...form, source: 'competitor', competitorInfo: 'x'.repeat(11) }, options), 'The details are too long.');
  assert.equal(m.keywordLabel(options.keywords[0]), 'brunch by the harbor (900 searches a month)');
  assert.equal(m.competitorLabel(options.competitors[0]), 'Cafe Rio (caferio.pt)');
  assert.deepEqual(m.opportunityOf(20), { label: 'High', tone: 'ok' });
  assert.equal(m.opportunityOf(null), null);
  assert.equal(m.answersSentence({ answers: 3, named: 0 }), 'Not named in any of 3 answers');
});

test('what the request sends, and what makes two asks the same', async () => {
  const m = await model();
  const form = m.startForm(options, { tone: 'warm' });
  const body = m.payloadOf(form, { productSlug: 'harbor-cafe', blogTone: 'warm', key: 'draft-1' });
  assert.deepEqual(body, {
    product_slug: 'harbor-cafe',
    source: 'keyword',
    tone: null,
    idempotency_key: 'draft-1',
    article_type: 'guide',
    keyword_id: 1,
  });
  const rival = m.payloadOf({ ...form, source: 'competitor', competitorInfo: ' hi ' }, { productSlug: 'p', key: 'k' });
  assert.equal(rival.competitor_id, 3);
  assert.equal(rival.competitor_info, 'hi');
  assert.equal(rival.keyword_id, undefined, 'only the open source goes');
  assert.equal(m.askOf(form, 'p'), m.askOf({ ...form, promptId: '9' }, 'p'), 'a change on another tab is the same ask');
  assert.notEqual(m.askOf(form, 'p'), m.askOf({ ...form, articleType: 'list' }, 'p'));
  assert.match(m.retryKey(), /^draft-/);
});

test('the shape, the price and the run', async () => {
  const m = await model();
  assert.equal(m.articleShape(options.article), '5 sections, 2 pictures in the article and a cover picture');
  assert.equal(
    m.articleShape({ sections: 4, pictures: 0, cover: false }),
    '4 sections and no pictures (Pictures is switched off under How they are written)',
  );
  assert.equal(m.picturesCents(options), 75);
  assert.deepEqual(m.articleEstimate(options), { cents: 127, exact: false, writingKnown: true });
  assert.deepEqual(m.articleEstimate({ prices: { article_cents: 150 } }), { cents: 150, exact: true, writingKnown: true });
  assert.equal(m.articleEstimate({ prices: {} }), null, 'no price: nothing guessed');
  assert.equal(
    m.priceSentence(options, say),
    'Costs 20 credits for the article, 25 credits for its cover and 25 credits for each picture in it, plus what the writing itself uses on the model your workspace chose, about 32 credits. All of it is given back if no article comes out.',
  );
  assert.equal(
    m.priceSentence({ prices: { article_cents: 150 } }, say),
    '150 credits per article, all in. It is given back if no article comes out.',
  );
  assert.equal(m.priceSentence({ prices: {} }, say), null);
  assert.deepEqual(m.runView(null), { state: 'waiting', percent: 0, phase: '', words: m.WAITING_WORDS });
  assert.deepEqual(m.runView({ status: 'running', phase: 'images', progress: 70.4, phase_description: 'Making the pictures' }), {
    state: 'running',
    percent: 70,
    phase: 'Pictures',
    words: 'Making the pictures',
  });
  assert.equal(m.runView({ status: 'done' }).percent, 100);
  assert.equal(m.runView({ status: 'failed', error: 'The model did not answer.' }).words, 'The model did not answer.');
  assert.equal(m.isActive({ status: 'queued' }), true);
  assert.equal(m.isActive({ status: 'done' }), false);
  assert.equal(
    m
      .pictureNotice({ status: 'done', cover: { asked: true, made: false }, pictures: { asked: 2, made: 2 } })
      .startsWith('The article was written without its cover'),
    true,
  );
  assert.equal(
    m.pictureNotice({ status: 'done', pictures: { asked: 2, made: 1 } }),
    '1 of the 2 pictures in the article were made. You were charged only for those.',
  );
  assert.equal(m.pictureNotice({ status: 'done', pictures: { asked: 2, made: 2 }, cover: { asked: true, made: true } }), '');
  assert.equal(
    m.writingLine([{ status: 'running' }, { status: 'queued', free_from_orkosi: true }]),
    'One article you asked for is being written, and Orkosi is writing a free first article for you',
  );
  assert.equal(m.writingLine([{ status: 'done' }]), '');
});

test('a lost answer is looked up by its key before the ask is said not to have arrived', async () => {
  const m = await model();
  const sleep = async () => {};
  assert.equal(m.cutOnTheWay({}), true, 'no answer at all');
  assert.equal(m.cutOnTheWay({ status: 503 }), true, "a gateway's page");
  assert.equal(m.cutOnTheWay({ status: 503, code: 'BUSY' }), false, 'the API itself');
  assert.equal(m.cutOnTheWay({ status: 402, code: 'NO_CREDITS' }), false);
  const job = { id: 5, status: 'queued' };
  assert.deepEqual(await m.startRun({ post: async () => ({ job }), lookup: async () => null, sleep }), job);
  let asked = 0;
  const found = await m.startRun({
    post: async () => {
      throw Object.assign(new Error('cut'), { status: 504 });
    },
    lookup: async () => (++asked < 3 ? { job: null } : { job }),
    sleep,
  });
  assert.deepEqual(found, job);
  assert.equal(asked, 3);
  await assert.rejects(
    m.startRun({
      post: async () => {
        throw new Error('cut');
      },
      lookup: async () => ({ job: null }),
      tries: 2,
      sleep,
    }),
    { code: 'RUN_NOT_QUEUED' },
  );
  await assert.rejects(
    m.startRun({
      post: async () => {
        throw Object.assign(new Error('Not enough credits.'), { status: 402, code: 'NO_CREDITS' });
      },
      lookup: async () => ({ job }),
      sleep,
    }),
    { code: 'NO_CREDITS' },
  );
});
