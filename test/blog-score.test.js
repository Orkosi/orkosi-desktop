'use strict';

/**
 * blog-score.test.js — the article score of the Blog editor (screens/seo/_blog-score.js, the website's model):
 * the figures counted from Markdown, the points they earn, the band, and the rows of the "Article data" box.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/seo/_blog-score.js');

test('the figures are counted from the Markdown, code blocks left out', async () => {
  const m = await load();
  const body = [
    '## Where to sit',
    '',
    'The tables by the window look at the [boats](https://harbor.test/boats) and the [menu](/menu).',
    '',
    '![The view](https://pic.test/view.jpg)',
    '',
    '### Bread',
    '',
    '```',
    '# not a heading',
    '[not](a-link)',
    '```',
    '',
    '- Come before **eleven**',
    '- Ask for the <a href="mailto:x@y.z">bread</a>',
  ].join('\n');
  assert.equal(m.countHeadings(body), 2);
  assert.equal(m.countExternalLinks(body), 1);
  assert.equal(m.countInternalLinks(body), 1, 'a mail link is not an internal link');
  assert.equal(m.countImages(body), 1);
  assert.equal(m.countWords('## Title\n\nOne two three'), 4, 'heading words are read too');
  assert.equal(m.countWords(''), 0);
  assert.ok(m.keywordDensity('brunch by the harbor is brunch', 'brunch') > 30);
  assert.equal(m.keywordDensity('nothing here', 'brunch'), 0);
  assert.ok(m.keywordDensity('a long harbor walk', 'harbor brunch') > 0, 'half a point per word when the phrase is not whole');
});

test('the points add up as on the website and are capped at 100', async () => {
  const m = await load();
  const empty = m.calculateArticleScore(null);
  assert.equal(empty.score, 0);
  assert.equal(empty.metrics.hasKeyword, false);
  // a bare draft: 1 point for the body, 10 for no keyword to be marked down for
  const bare = m.calculateArticleScore({ title: 'Hi', content: 'A word.' });
  assert.equal(bare.score, 11);
  const words = Array.from({ length: 1600 }, (_v, i) => (i % 40 === 0 ? 'harbor' : 'word')).join(' ');
  const full = m.calculateArticleScore({
    title: 'Five tables with a view of the harbor at dawn',
    meta_description: 'A'.repeat(130),
    content: `## One\n\n## Two\n\n## Three\n\n## Four\n\n## Five\n\n${words}\n\n[a](https://a.test) [b](/b)\n\n![x](https://p.test/1.jpg) ![y](https://p.test/2.jpg)`,
    slug: 'five-tables',
    cover_image_url: 'https://p.test/cover.jpg',
    tags: ['brunch'],
    primary_keyword: 'harbor',
  });
  assert.equal(full.score, 100, 'the 103 points are capped');
  assert.equal(full.metrics.headings, 5);
  assert.equal(full.metrics.images, 2);
  assert.ok(full.metrics.keywordDensity > 0.15 && full.metrics.keywordDensity < 3);
});

test('the band and the rows of the data box', async () => {
  const m = await load();
  assert.equal(m.scoreBand(95), 'excellent');
  assert.equal(m.scoreBand(80), 'good');
  assert.equal(m.scoreBand(70), 'fair');
  assert.equal(m.scoreBand(50), 'weak');
  assert.equal(m.scoreBand(10), 'poor');
  assert.equal(m.BAND_WORDS.poor.tone, 'bad');
  const rows = m.metricRows(
    { wordCount: 640, headings: 3, images: 0, externalLinks: 1, keywordDensity: 0, hasKeyword: false },
    (n) => `${n}!`,
  );
  assert.deepEqual(
    rows.map((r) => [r.key, r.value, r.status]),
    [
      ['wordCount', '640!', 'bad'],
      ['headings', '3!', 'warn'],
      ['images', '0!', 'bad'],
      ['externalLinks', '1!', 'warn'],
    ],
    'no density row without a keyword',
  );
  const withKey = m.metricRows({ wordCount: 1600, headings: 5, images: 1, externalLinks: 2, keywordDensity: 1.25, hasKeyword: true });
  assert.equal(withKey[1].key, 'keywordDensity');
  assert.equal(withKey[1].value, '1.3%');
  assert.equal(withKey[1].status, 'good');
});
