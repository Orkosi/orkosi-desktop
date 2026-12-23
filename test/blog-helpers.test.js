'use strict';

/**
 * blog-helpers.test.js — the plain rules of the Blog editor and list (screens/seo/_blog-helpers.js and
 * _blog-rules.js): the address preview, the counters, the search result, what a save sends, what stops it, the
 * state of an article in words, the edits of the writing toolbar, and where articles go.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const helpers = () => import('../src/renderer/src/orkosi/screens/seo/_blog-helpers.js');
const rules = () => import('../src/renderer/src/orkosi/screens/seo/_blog-rules.js');

test('address, counters and the search result', async () => {
  const h = await helpers();
  assert.equal(h.slugPreview('Café & Brunch by the Harbor!'), 'cafe-and-brunch-by-the-harbor');
  assert.equal(h.slugPreview('a'.repeat(200), 40).length, 32, 'cut 8 under the limit for the -2, -3 the server may add');
  assert.deepEqual(h.counter('', { max: 70 }).tone, 'muted');
  assert.equal(h.counter('x'.repeat(65), { max: 70, ideal: 60 }).tone, 'warn');
  assert.equal(h.counter('x'.repeat(71), { max: 70 }).tone, 'bad');
  assert.equal(h.counter('abc', { max: 70 }).label, '3 of 70');
  assert.equal(h.counter('abc').label, '3');
  assert.equal(h.breadcrumbUrl('https://shop.example.com/blog/my-post'), 'shop.example.com › blog › my-post');
  assert.equal(h.articleUrlPreview('https://a.test/blog/', 'my post'), 'https://a.test/blog/my%20post');
  assert.equal(h.articleUrlPreview('', 'x'), '');
  const p = h.searchPreview(
    { title: 'Five tables', content: '## H\n\nThe **tables** by the window.' },
    { url: 'https://a.test/blog/five', siteName: 'Harbor' },
  );
  assert.equal(p.title, 'Five tables | Harbor');
  assert.equal(p.description, 'The tables by the window.');
  assert.equal(p.url, 'a.test › blog › five');
  assert.equal(h.cutAtWord('one two three four five', 12), 'one two thr…');
  assert.equal(h.cutAtWord('one two three four five', 20), 'one two three four…');
});

test('what a save sends and what stops it', async () => {
  const h = await helpers();
  const saved = h.formFromPost({ title: 'A', excerpt: null, tags: ['x'], slug: 'a' });
  assert.equal(saved.excerpt, '');
  const form = { ...saved, excerpt: ' new ', meta_title: '', tags: ['x', 'y'], slug: '' };
  assert.deepEqual(h.changedFields(saved, form), { excerpt: 'new', tags: ['x', 'y'] }, 'a cleared slug is not sent');
  assert.deepEqual(h.changedFields(saved, { ...saved, author_name: '' }), {}, 'empty stays empty');
  assert.deepEqual(h.changedFields(saved, { ...saved, title: 'B', meta_title: '  ' }), { title: 'B' });
  const body = h.createBody('harbor-cafe', { ...h.emptyForm({ author_name: 'Ana' }), title: 'T', content: '' });
  assert.deepEqual(body, { product_slug: 'harbor-cafe', title: 'T', author_name: 'Ana' });
  const problems = h.formProblems(
    { title: '', meta_title: 'x'.repeat(71), og_image_url: 'ftp://x', tags: [1, 2, 3] },
    { meta_title: 70, tags: 2 },
  );
  assert.equal(problems.title, 'Give the article a title.');
  assert.match(problems.meta_title, /70 characters at most \(it has 71\)/);
  assert.match(problems.og_image_url, /https:\/\//);
  assert.equal(problems.tags, 'An article can have 2 tags at most.');
  assert.deepEqual(h.formProblems({ title: 'ok' }), {});
  assert.equal(h.scheduleProblem('', 0), 'Pick a date and time.');
  assert.equal(h.scheduleProblem('2020-01-01T10:00', Date.UTC(2026, 0, 1)), 'Pick a time in the future.');
  assert.equal(h.scheduleProblem('2999-01-01T10:00', Date.UTC(2026, 0, 1)), null);
  assert.deepEqual(h.actionsFor('published'), { publish: false, schedule: false, unpublish: true, archive: true, share: true });
  assert.deepEqual(h.tagsOf('a, b,, a\nc '), ['a', 'b', 'c']);
});

test('a typed address must be a web address; the cover is whatever the library gave', async () => {
  const h = await helpers();
  const typed = h.formProblems({
    title: 'A',
    canonical_url: 'ftp://x',
    og_image_url: 'https://a.test/p.png',
    cover_image_url: 'data:image/svg+xml,x',
  });
  assert.equal(typed.canonical_url, 'Use a full web address that starts with https://.');
  assert.equal(typed.og_image_url, undefined);
  assert.equal(typed.cover_image_url, undefined, 'the server has the last word on a cover');
});

test('the state of an article in words', async () => {
  const h = await helpers();
  const day = (v) => `D(${v})`;
  const time = (v) => `T(${v})`;
  assert.equal(h.statusLine(null), 'Not saved yet');
  assert.equal(h.statusLine({ status: 'published', published_at: 'p', on_site: true }, { day, time }), 'Published D(p)');
  assert.equal(
    h.statusLine({ status: 'published', published_at: 'p', on_site: false }, { day, time }),
    'Published D(p), not on your site yet',
  );
  assert.equal(h.statusLine({ status: 'scheduled', scheduled_at: 's' }, { day, time }), 'Goes live T(s)');
  assert.equal(h.statusLine({ status: 'archived', updated_at: 'u' }, { day, time }), 'Archived, last edited D(u)');
  assert.equal(h.statusLine({ status: 'draft', updated_at: 'u' }, { day, time }), 'Last edited D(u)');
  assert.deepEqual(h.statusBadgeOf({ status: 'published', on_site: false, site: { reason: 'NO_BLOG_PLACE' } }), {
    status: 'warning',
    label: 'Not on your website',
  });
  assert.deepEqual(h.statusBadgeOf({ status: 'scheduled' }), { status: 'scheduled' });
  assert.deepEqual(h.statusBadgeOf(null), { status: 'draft' });
});

test('the edits of the writing toolbar', async () => {
  const { markdownEdit } = await helpers();
  const text = 'One line\nTwo line\nThree';
  let out = markdownEdit(text, 0, 12, 'h2');
  assert.equal(out.text, '## One line\n## Two line\nThree');
  assert.deepEqual([out.start, out.end], [0, 23]);
  out = markdownEdit(out.text, 0, 23, 'h2');
  assert.equal(out.text, text, 'pressed again, the heading comes off');
  out = markdownEdit('- a\n- b', 0, 7, 'numbers');
  assert.equal(out.text, '1. a\n2. b', 'one list mark replaces another');
  out = markdownEdit('a word here', 2, 6, 'bold');
  assert.equal(out.text, 'a **word** here');
  assert.deepEqual([out.start, out.end], [4, 8], 'the words stay selected inside the marks');
  out = markdownEdit('a  here', 2, 2, 'italic');
  assert.equal(out.text, 'a _words_ here', 'with nothing selected a word is suggested');
  out = markdownEdit('see this', 4, 8, 'link', { url: 'https://x.test' });
  assert.equal(out.text, 'see [this](https://x.test)');
  out = markdownEdit('see this', 4, 8, 'link');
  assert.equal(out.text, 'see [this](https://)');
  assert.deepEqual([out.start, out.end], [11, 19], 'the address is selected so the next keys write it');
  out = markdownEdit('before\nafter', 6, 6, 'image', { url: 'https://p.test/a.jpg', alt: 'A' });
  assert.equal(out.text, 'before\n\n![A](https://p.test/a.jpg)\n\nafter', 'a picture stands on a line of its own');
  out = markdownEdit('', 0, 0, 'image', { url: 'https://p.test/a.jpg' });
  assert.equal(out.text, '![](https://p.test/a.jpg)');
  out = markdownEdit('x', 0, 1, 'nothing');
  assert.equal(out.text, 'x');
});

test('where articles go', async () => {
  const r = await rules();
  assert.equal(r.blogWhereState({ blog_url: 'https://a.test/blog' }), 'address');
  assert.equal(r.blogWhereState({ blog_on_site: false }), 'missing');
  assert.equal(r.blogWhereState({ external: true, publishing_connections: 2 }), 'external');
  assert.equal(r.blogWhereState({ external: true, publishing_connections: 0 }), 'nowhere');
  assert.equal(r.blogWhereState({}), 'none');
  assert.equal(r.blogNowhere({ external: true }), true);
  assert.deepEqual(r.ownBlogStatus({ status: 'published', on_site: true }), {
    key: 'published',
    label: 'Published',
    live: true,
    problem: null,
  });
  assert.equal(r.ownBlogStatus({ status: 'published', on_site: false, site: { message: 'why' } }).problem, 'why');
  assert.equal(r.ownBlogStatus({ status: 'draft' }).label, 'Not published');
  assert.deepEqual(r.deliveryStatus({ status: 'pending', attempts: 2 }), { key: 'warning', label: 'Trying again' });
  assert.deepEqual(r.deliveryStatus({ status: 'delivered' }), { key: 'published', label: 'Published' });
  assert.equal(r.connectionStatus({ is_active: false }).label, 'Switched off');
  assert.equal(r.connectionStatus({ is_active: true, status: 'error', last_error: 'x' }).hint, 'x');
  assert.equal(r.connectionStatus({ is_active: true, status: 'pending' }).label, 'Waiting for your site');
  assert.deepEqual(r.roomLine(3, 5), { text: '3 of 5 connections', full: false });
  const groups = r.groupCatalogue([{ id: 'wp', group: 'cms' }, { id: 'zap', group: 'automation' }, { id: 'odd' }]);
  assert.deepEqual(
    groups.map((g) => [g.id, g.items.length]),
    [
      ['cms', 1],
      ['automation', 1],
      ['other', 1],
    ],
  );
});
