/**
 * _blog-score.js — the 0 to 100 score of an article and the figures beside it (word count, keyword density,
 * headings, images, links), from the article as the editor holds it. The website's model
 * (frontend/src/pages/Marketing/blog/editor/articleScore.js), word for word: pure, no DOM, no React, so
 * `node --test` runs it (test/blog-score.test.js).
 *
 * The points: title 10 · search description 10 · words 20 · headings 12 · links 8 · images 8 · address 10 ·
 * cover 10 · tags 5 · keyword 10 (103, capped at 100). The title is not a heading of the body (it is the page's
 * H1); the description scored is the search description, else the summary; `slug` is whatever the caller says
 * the address will be (an empty one is made from the title when the article is saved).
 */

const FENCE = /```[\s\S]*?```/g;

/** The body with fenced code taken out: a "# comment" inside a code block is not a heading, nor "[x](y)" a link. */
const withoutCode = (markdown) => String(markdown ?? '').replace(FENCE, ' ');

/** Markdown → the words a reader reads (heading text and link text kept; pictures, markup and table rules dropped). */
export function readableText(markdown) {
  return String(markdown ?? '')
    .replace(/```[^\n]*\n?/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/gm, ' ')
    .replace(/^\s{0,3}(?:[-*+]|\d+[.)]|>)\s+/gm, '')
    .replace(/[*_~`|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** @returns {number} the words of the body (a "word" has a letter or a digit in it) */
export function countWords(markdown) {
  const text = readableText(markdown);
  if (!text) return 0;
  return text.split(' ').filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

/** @returns {number} the headings of the body, any level */
export function countHeadings(markdown) {
  const text = withoutCode(markdown);
  const marked = text.match(/^\s{0,3}#{1,6}\s+\S/gm) || [];
  const tagged = text.match(/<h[1-6][\s>]/gi) || [];
  return marked.length + tagged.length;
}

/** Every address a link of the body points at (pictures are not links). */
function linkTargets(markdown) {
  const text = withoutCode(markdown);
  const out = [];
  for (const m of text.matchAll(/(^|[^!])\[[^\]]*\]\(\s*<?([^)\s>]+)>?[^)]*\)/g)) out.push(m[2]);
  for (const m of text.matchAll(/<(https?:\/\/[^>\s]+)>/gi)) out.push(m[1]);
  for (const m of text.matchAll(/<a\s[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) out.push(m[1] || m[2] || '');
  return out.map((href) => href.trim()).filter(Boolean);
}

const isAbsolute = (href) => /^https?:\/\//i.test(href);
const isSkippable = (href) => /^(#|mailto:|tel:|javascript:)/i.test(href);

/** @returns {number} links to another website */
export function countExternalLinks(markdown) {
  return linkTargets(markdown).filter(isAbsolute).length;
}

/** @returns {number} links to a page of the same site ("/pricing"); anchors, mail and phone links are not counted */
export function countInternalLinks(markdown) {
  return linkTargets(markdown).filter((href) => !isAbsolute(href) && !isSkippable(href)).length;
}

/** @returns {number} the pictures inside the body (the cover is not one of them) */
export function countImages(markdown) {
  const text = withoutCode(markdown);
  const htmlImage = new RegExp('<' + 'img[\\s>]', 'gi');
  return (text.match(/!\[[^\]]*\]\([^)]*\)/g) || []).length + (text.match(htmlImage) || []).length;
}

/** Lower case, with dashes, underscores and slashes read as spaces: "walk-in clinic" is the keyword "walk in clinic". */
const normalise = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * How much of the body is the keyword, in percent. The whole phrase counts once per appearance; when it never
 * appears whole, each of its longer words counts half wherever a word of the body contains it.
 * @returns {number}
 */
export function keywordDensity(markdown, keyword) {
  const text = normalise(readableText(markdown));
  const phrase = normalise(keyword);
  if (!text || !phrase) return 0;
  const words = text.split(' ').filter(Boolean);
  if (!words.length) return 0;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let count = (text.match(new RegExp(escaped, 'g')) || []).length;
  if (count === 0 && phrase.includes(' ')) {
    for (const part of phrase.split(' ').filter((word) => word.length > 2))
      count += words.filter((word) => word.includes(part)).length * 0.5;
  }
  return (count / words.length) * 100;
}

/** The first step of a ladder (highest first) the value reaches, else `floor`. */
const step = (value, ladder, floor = 0) => (ladder.find(([min]) => value >= min) || [0, floor])[1];
const between = (value, min, max) => value >= min && value <= max;

function lengthPoints(length, ideal, near, least) {
  if (between(length, ideal[0], ideal[1])) return 10;
  if (between(length, near[0], near[1])) return 8;
  return length >= least ? 5 : 0;
}

/**
 * @param {{ title?: string, meta_description?: string, excerpt?: string, content?: string, slug?: string,
 *   cover_image_url?: string, tags?: string[], primary_keyword?: string }|null|undefined} article
 * @returns {{ score: number, metrics: { wordCount: number, headings: number, externalLinks: number,
 *   internalLinks: number, images: number, keywordDensity: number, hasKeyword: boolean } }}
 */
export function calculateArticleScore(article) {
  const empty = { wordCount: 0, headings: 0, externalLinks: 0, internalLinks: 0, images: 0, keywordDensity: 0 };
  if (!article) return { score: 0, metrics: { ...empty, hasKeyword: false } };
  const content = String(article.content ?? '');
  const title = String(article.title ?? '').trim();
  const description = String(article.meta_description ?? '').trim() || String(article.excerpt ?? '').trim();
  const keyword = String(article.primary_keyword ?? '').trim();
  const hasCover = Boolean(String(article.cover_image_url ?? '').trim());

  const wordCount = countWords(content);
  const headings = countHeadings(content);
  const externalLinks = countExternalLinks(content);
  const internalLinks = countInternalLinks(content);
  const images = countImages(content);
  const density = keyword ? keywordDensity(content, keyword) : 0;

  let score = 0;
  if (title) score += lengthPoints(title.length, [30, 65], [20, 80], 10);
  if (description) score += lengthPoints(description.length, [120, 170], [80, 200], 50);
  score += step(
    wordCount,
    [
      [1500, 20],
      [1000, 18],
      [700, 16],
      [600, 12],
      [400, 8],
      [200, 4],
    ],
    1,
  );
  score += step(headings, [
    [5, 12],
    [4, 10],
    [3, 8],
    [2, 5],
    [1, 2],
  ]);
  score += step(externalLinks + internalLinks, [
    [2, 8],
    [1, 5],
  ]);
  // the cover is shown at the top of the article, so a body without a picture is not a page without one
  score += step(
    images,
    [
      [2, 8],
      [1, 6],
    ],
    hasCover ? 4 : 0,
  );
  if (String(article.slug ?? '').trim()) score += 10;
  if (hasCover) score += 10;
  if (Array.isArray(article.tags) && article.tags.length > 0) score += 5;
  // an article written without a keyword in mind is not marked down for it
  if (!keyword) score += 10;
  else if (between(density, 0.15, 3)) score += 10;
  else if (between(density, 0.1, 4)) score += 7;
  else if (density > 0) score += 4;

  return {
    score: Math.min(score, 100),
    metrics: { wordCount, headings, externalLinks, internalLinks, images, keywordDensity: density, hasKeyword: Boolean(keyword) },
  };
}

/** The band of the score: the five bands of the gauge. */
export function scoreBand(score) {
  if (score >= 90) return 'excellent';
  if (score >= 80) return 'good';
  if (score >= 70) return 'fair';
  if (score >= 50) return 'weak';
  return 'poor';
}

/** The word of a band, and the tone its cell is painted in (the app's tones). */
export const BAND_WORDS = Object.freeze({
  excellent: { word: 'Excellent', tone: 'ok' },
  good: { word: 'Good', tone: 'ok' },
  fair: { word: 'Fair', tone: 'muted' },
  weak: { word: 'Weak', tone: 'warn' },
  poor: { word: 'Poor', tone: 'bad' },
});

/** The dot beside a figure: 'good' | 'warn' | 'bad', by the same thresholds as the points. */
export const METRIC_STATUS = Object.freeze({
  wordCount: (n) => (n >= 1500 ? 'good' : n >= 1000 ? 'warn' : 'bad'),
  keywordDensity: (n) => (!n ? 'bad' : between(n, 0.15, 3) ? 'good' : 'warn'),
  headings: (n) => (n >= 5 ? 'good' : n >= 3 ? 'warn' : 'bad'),
  images: (n) => (n >= 1 ? 'good' : 'bad'),
  externalLinks: (n) => (n >= 2 ? 'good' : n >= 1 ? 'warn' : 'bad'),
});

/** What the dot means, read out with the figure ("Word count: 640, too low"). */
export const DOT_WORDS = Object.freeze({ good: 'good', warn: 'could be better', bad: 'too low' });

/**
 * The rows of the "Article data" box, in the website's order: name, figure as words, how it stands. The keyword
 * density row is there only when a keyword is set.
 * @param {ReturnType<typeof calculateArticleScore>['metrics']} m
 * @param {(n: number) => string} [num] how a count is written
 */
export function metricRows(m, num = (n) => String(n)) {
  const rows = [
    {
      key: 'wordCount',
      icon: 'file-text',
      label: 'Word count',
      value: num(m.wordCount || 0),
      status: METRIC_STATUS.wordCount(m.wordCount || 0),
    },
  ];
  if (m.hasKeyword)
    rows.push({
      key: 'keywordDensity',
      icon: 'percent',
      label: 'Keyword density',
      value: `${(m.keywordDensity || 0).toFixed(1)}%`,
      status: METRIC_STATUS.keywordDensity(m.keywordDensity || 0),
    });
  rows.push(
    { key: 'headings', icon: 'heading-2', label: 'Headings', value: num(m.headings || 0), status: METRIC_STATUS.headings(m.headings || 0) },
    { key: 'images', icon: 'image', label: 'Pictures', value: num(m.images || 0), status: METRIC_STATUS.images(m.images || 0) },
    {
      key: 'externalLinks',
      icon: 'link',
      label: 'Links to other sites',
      value: num(m.externalLinks || 0),
      status: METRIC_STATUS.externalLinks(m.externalLinks || 0),
    },
  );
  return rows;
}
