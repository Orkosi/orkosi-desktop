/**
 * The pure part of "How they are written": what the form starts from, what is wrong with it, what is sent, and how
 * a social account is named.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const rules = () => import('../src/renderer/src/orkosi/screens/seo/_blog-settings.js');

test('the form starts from the answer and knows when nothing changed', async () => {
  const s = await rules();
  const data = { blog_title: 'Harbor', include_faq: true, auto_share: true, auto_share_account_ids: ['17', 16], blog_page_url: null };
  const form = s.startOf(data, ['include_faq', 'auto_share']);
  assert.equal(form.blog_title, 'Harbor');
  assert.equal(form.blog_description, '');
  assert.equal(form.include_faq, true);
  assert.deepEqual(form.auto_share_account_ids, [17, 16]);
  assert.equal(form.blog_page_url, '');
  assert.equal(s.sameSettings(form, { ...form, auto_share_account_ids: [16, 17] }), true, 'the order of the ticks does not count');
  assert.equal(s.sameSettings(form, { ...form, blog_title: 'Harbour' }), false);
  assert.equal(s.showsPage({ external: true }), true);
  assert.equal(s.showsPage({ external: false, blog_page_url: 'https://a.test/blog' }), true);
  assert.equal(s.showsPage({ external: false, blog_page_url: null }), false);
});

test('what is wrong with the form, in the website words', async () => {
  const s = await rules();
  const limits = { blog_title: 5, share_accounts: 2 };
  const base = { blog_title: 'Harbor', auto_share: true, auto_share_account_ids: [], blog_page_url: 'harbor' };
  const bad = s.settingsProblems(base, { limits, showPage: true });
  assert.equal(bad.blog_title, 'At most 5 characters.');
  assert.equal(bad.auto_share_account_ids, 'Tick at least one account, or switch this off.');
  assert.equal(bad.blog_page_url, 'Use a full web address that starts with https://.');
  const many = s.settingsProblems(
    { ...base, blog_title: 'Ok', auto_share_account_ids: [1, 2, 3], blog_page_url: '' },
    { limits, showPage: true },
  );
  assert.equal(many.auto_share_account_ids, 'Choose 2 accounts at most.');
  assert.equal(many.blog_page_url, undefined, 'an empty page is allowed');
  const off = s.settingsProblems({ ...base, blog_title: 'Ok', auto_share: false }, { limits, showPage: false });
  assert.deepEqual(off, {}, 'the page is not judged when it is not part of the form');
});

test('what is sent: trimmed texts, numbers for the accounts, the page only when it is shown', async () => {
  const s = await rules();
  const form = {
    blog_title: '  Harbor ',
    blog_description: '  ',
    auto_share: true,
    auto_share_account_ids: ['16'],
    blog_page_url: ' https://a.test/blog ',
  };
  const sent = s.settingsBody(form, { productSlug: 'harbor-cafe', showPage: true });
  assert.equal(sent.product_slug, 'harbor-cafe');
  assert.equal(sent.blog_title, 'Harbor');
  assert.equal(sent.blog_description, null);
  assert.deepEqual(sent.auto_share_account_ids, [16]);
  assert.equal(sent.blog_page_url, 'https://a.test/blog');
  assert.equal('blog_page_url' in s.settingsBody(form, { productSlug: 'harbor-cafe', showPage: false }), false);
  assert.deepEqual(s.ticked([16], 17, true), [16, 17]);
  assert.deepEqual(s.ticked([16, 17], '16', false), [17]);
});

test('a social account by its handle and its network', async () => {
  const s = await rules();
  assert.equal(s.accountName({ handle: 'harborcafe' }), '@harborcafe');
  assert.equal(s.accountName({ handle: '@harborcafe' }), '@harborcafe');
  assert.equal(s.accountName({ display_name: 'Harbor' }), 'Harbor');
  assert.equal(s.accountName({ id: 9 }), 'Account #9');
  assert.equal(s.accountUsable({ status: 'active' }), true);
  assert.equal(s.accountUsable({}), true);
  assert.equal(s.accountUsable({ status: 'expired' }), false);
  assert.equal(s.platformWords('x'), 'X');
  assert.equal(s.platformWords('linkedin'), 'LinkedIn');
  assert.equal(s.platformWords('nostr'), 'Nostr');
});
