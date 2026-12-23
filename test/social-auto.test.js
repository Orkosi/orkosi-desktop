'use strict';

/**
 * social-auto.test.js — the pure rules of Social > Automations (_social-automation.js, ported from the website):
 * what a feed's post says and what its form sends, the sentence a plug reads as, and which plug actions a network
 * offers and why not.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/comms/_social-automation.js');

const X = {
  platform: 'x',
  label: 'X',
  comment: true,
  repost: true,
  metrics: true,
  comment_reason: null,
  repost_reason: null,
  metrics_reason: null,
  comment_max_chars: 280,
};
const INSTAGRAM = {
  ...X,
  platform: 'instagram',
  label: 'Instagram',
  repost: false,
  repost_reason: 'Instagram has no repost an app can make.',
};
const TIKTOK = {
  ...X,
  platform: 'tiktok',
  label: 'TikTok',
  comment: false,
  repost: false,
  comment_reason: 'TikTok does not let an app write comments under a post.',
  repost_reason: 'TikTok has no repost an app can make.',
};
const PINTEREST = {
  ...TIKTOK,
  platform: 'pinterest',
  label: 'Pinterest',
  metrics: false,
  metrics_reason: 'Pinterest reports no numbers for a post, so a plug could never trigger.',
};
const METRICS = [
  { id: 'likes', label: 'likes' },
  { id: 'video_views', label: 'video views' },
];

test('feeds: the address and the post text are checked before the server is asked', async () => {
  const { feedUrlProblem, templateProblem, renderTemplate, DEFAULT_TEMPLATE } = await model();
  assert.equal(feedUrlProblem('https://example.com/feed.xml'), null);
  assert.match(feedUrlProblem(''), /Enter the address/);
  assert.match(feedUrlProblem('example.com/feed'), /starts with https/);
  assert.match(feedUrlProblem('ftp://example.com/feed'), /starts with https/);
  assert.match(feedUrlProblem('https://localhost'), /not a full address/);
  assert.equal(templateProblem(''), null);
  assert.equal(templateProblem('{SUMMARY}'), null);
  assert.match(templateProblem('Read our blog'), /at least one of/);
  assert.match(templateProblem(`{title}${'a'.repeat(1000)}`), /too long/);
  const item = { title: 'Autumn menu', link: 'https://example.com/autumn', summary: '' };
  assert.equal(renderTemplate(DEFAULT_TEMPLATE, item), 'Autumn menu https://example.com/autumn');
  assert.equal(
    renderTemplate('{feed}: {title}\n\n{summary}\n\n{link}', item, 'Shop news'),
    'Shop news: Autumn menu\n\nhttps://example.com/autumn',
  );
  assert.equal(renderTemplate('{Title}  -  {unknown}', item), 'Autumn menu - {unknown}');
});

test('feeds: the form starts with drafts for approval, names the first thing missing and sends what the server takes', async () => {
  const { feedForm, feedFormProblem, feedBody, DEFAULT_TEMPLATE } = await model();
  const empty = feedForm();
  assert.deepEqual(empty, {
    url: '',
    name: '',
    accountIds: [],
    template: DEFAULT_TEMPLATE,
    mode: 'draft',
    includeImage: true,
    shortenLinks: false,
    importLatest: 0,
  });
  const saved = feedForm({ url: 'https://e.com/f', account_ids: ['3', 4], mode: 'schedule', include_image: false, shorten_links: true });
  assert.deepEqual(saved.accountIds, [3, 4]);
  assert.equal(saved.includeImage, false);
  const form = feedForm();
  assert.match(feedFormProblem(form), /Enter the address/);
  form.url = 'https://example.com/feed';
  assert.match(feedFormProblem(form), /at least one account/);
  form.accountIds = [3];
  assert.equal(feedFormProblem(form), null);
  assert.deepEqual(feedBody({ ...form, url: ' https://example.com/feed ', importLatest: 25, template: ' ' }, { productSlug: 'shop' }), {
    url: 'https://example.com/feed',
    account_ids: [3],
    template: DEFAULT_TEMPLATE,
    mode: 'draft',
    include_image: true,
    shorten_links: false,
    name: null,
    import_latest: 10,
    product_slug: 'shop',
  });
  const edit = feedBody({ ...form, name: ' ' }, { editing: true });
  assert.equal('import_latest' in edit, false);
  assert.equal('name' in edit, false);
  assert.equal(feedBody({ ...form, name: 'Blog' }, { editing: true }).name, 'Blog');
});

test('feeds: what a read did and what state a feed is in, in words', async () => {
  const { checkSummary, feedState } = await model();
  assert.equal(checkSummary({ status: 'not_modified' }), 'Nothing new since the last check.');
  assert.equal(checkSummary({ status: 'ok', posted: 0 }), 'Nothing new since the last check.');
  assert.equal(checkSummary({ status: 'ok', posted: 1 }), '1 new post created.');
  assert.equal(
    checkSummary({ status: 'ok', posted: 3, skipped: 1, waiting: 2 }),
    '3 new posts created, 1 item skipped, 2 more waiting for the next check.',
  );
  assert.equal(checkSummary({ status: 'error', error: 'The feed answered 404.' }), 'The feed answered 404.');
  assert.deepEqual(feedState({ status: 'paused', last_error: 'x' }), { status: 'paused', label: 'Paused' });
  assert.deepEqual(feedState({ status: 'active', last_error: 'The feed answered 404.' }), { status: 'failed', label: 'Needs attention' });
  assert.deepEqual(feedState({ status: 'active', last_error: null }), { status: 'active', label: 'On' });
});

test('plugs: the time window shows whole days as days and anything else as hours', async () => {
  const { windowParts, windowHours, windowText } = await model();
  assert.deepEqual(windowParts(6), { value: 6, unit: 'hours' });
  assert.deepEqual(windowParts(72), { value: 3, unit: 'days' });
  assert.equal(windowHours('3', 'days'), 72);
  assert.equal(windowText(1), '1 hour');
  assert.equal(windowText(24), '1 day');
  assert.equal(windowText(36), '36 hours');
  assert.equal(windowText(168), '7 days');
});

test('plugs: a network offers a plug only where it reports numbers and an app can act, with the reason where not', async () => {
  const { plugCapable, plugUnavailableReason, actionUnavailableReason, defaultAction, repostCandidates, plugAllows } = await model();
  assert.equal(plugCapable(X), true);
  assert.equal(plugCapable(TIKTOK), false);
  assert.equal(plugCapable(undefined), false);
  assert.match(plugUnavailableReason(PINTEREST), /reports no numbers/);
  assert.match(plugUnavailableReason(TIKTOK), /neither comment nor repost/);
  assert.match(actionUnavailableReason(INSTAGRAM, 'repost'), /no repost/);
  assert.equal(defaultAction(X), 'comment');
  assert.equal(defaultAction({ ...X, comment: false }), 'repost');
  assert.equal(defaultAction(TIKTOK), '');
  const accounts = [
    { id: 1, platform: 'x', status: 'active' },
    { id: 2, platform: 'x', status: 'active' },
    { id: 3, platform: 'x', status: 'expired' },
  ];
  assert.deepEqual(
    repostCandidates(accounts, 'x', 1).map((a) => a.id),
    [2],
  );
  assert.deepEqual(plugAllows(X), { can: 'Comment and repost.', why: null });
  assert.deepEqual(plugAllows(INSTAGRAM), { can: 'Comment only.', why: INSTAGRAM.repost_reason });
  assert.equal(plugAllows(PINTEREST).can, 'No plugs.');
});

test('plugs: the form starts on the only thing it could watch, names the first thing missing and sends only what its action needs', async () => {
  const { plugForm, startingPlugForm, plugFormProblem, plugBody } = await model();
  const empty = plugForm();
  assert.equal(empty.threshold, '100');
  assert.equal(empty.windowUnit, 'days');
  const saved = plugForm({
    platform: 'x',
    account_id: 7,
    metric: 'shares',
    threshold: 20,
    window_hours: 6,
    action: 'repost',
    repost_account_id: 9,
  });
  assert.equal(saved.accountId, '7');
  assert.equal(saved.windowUnit, 'hours');
  const accounts = [
    { id: 1, platform: 'x', status: 'active' },
    { id: 2, platform: 'tiktok', status: 'active' },
  ];
  const one = startingPlugForm({ mode: 'account', accounts, networks: [X, INSTAGRAM, TIKTOK] });
  assert.equal(one.accountId, '1');
  assert.equal(one.action, 'comment');
  assert.equal(startingPlugForm({ mode: 'post', platforms: ['x', 'instagram'], networks: [X, INSTAGRAM] }).platform, '');
  const filled = { ...plugForm(), platform: 'x', accountId: '1', action: 'comment', commentText: 'The link: https://example.com' };
  assert.match(plugFormProblem(plugForm(), undefined), /Choose a network/);
  assert.match(plugFormProblem({ ...filled, platform: 'pinterest' }, PINTEREST), /reports no numbers/);
  assert.match(plugFormProblem({ ...filled, accountId: '' }, X), /Choose the account/);
  assert.equal(plugFormProblem({ ...filled, accountId: '' }, X, { needsAccount: false }), null);
  assert.match(plugFormProblem({ ...filled, threshold: '1.5' }, X), /number to reach/);
  assert.match(plugFormProblem({ ...filled, windowValue: '31', windowUnit: 'days' }, X), /at most 30 days/);
  assert.match(plugFormProblem({ ...filled, commentText: 'a'.repeat(281) }, X), /too long for X/);
  assert.match(plugFormProblem({ ...filled, action: 'repost' }, X), /account that reposts/);
  assert.match(plugFormProblem({ ...filled, platform: 'instagram', action: 'repost', repostAccountId: '2' }, INSTAGRAM), /no repost/);
  assert.equal(plugFormProblem(filled, X), null);
  assert.deepEqual(plugBody({ ...filled, windowValue: '2', windowUnit: 'days', repostAccountId: '5' }), {
    name: undefined,
    metric: 'likes',
    threshold: 100,
    window_hours: 48,
    action: 'comment',
    comment_text: 'The link: https://example.com',
    repost_account_id: null,
  });
  const repost = plugBody({ ...filled, name: ' Boost ', action: 'repost', repostAccountId: '5' });
  assert.equal(repost.name, 'Boost');
  assert.equal(repost.comment_text, null);
  assert.equal(repost.repost_account_id, 5);
});

test('plugs: one reads as one sentence, and a run is labelled by what happened', async () => {
  const { plugSentence, metricLabel, runOutcome, handleOf } = await model();
  assert.equal(
    plugSentence(
      { metric: 'likes', threshold: 1500, window_hours: 24, action: 'comment', comment_text: 'Link below' },
      { metrics: METRICS },
    ),
    'When a post reaches 1,500 likes within 1 day, add the comment "Link below".',
  );
  assert.equal(
    plugSentence(
      { metric: 'video_views', threshold: 50, window_hours: 6, action: 'repost' },
      { metrics: METRICS, repostName: '@shop_team' },
    ),
    'When a post reaches 50 video views within 6 hours, repost it from @shop_team.',
  );
  const long = plugSentence({ metric: 'likes', threshold: 1, window_hours: 1, action: 'comment', comment_text: 'a'.repeat(200) });
  assert.ok(long.length < 160 && long.includes('…'));
  assert.equal(metricLabel('video_views'), 'video views');
  assert.deepEqual(runOutcome({ status: 'done', action: 'repost' }), { status: 'published', label: 'Reposted' });
  assert.equal(runOutcome({ status: 'failed', will_retry: true }).label, 'Failed, trying again');
  assert.equal(runOutcome({ status: 'skipped' }).label, 'Did not run');
  assert.equal(runOutcome({ status: 'running' }).label, 'Running');
  assert.equal(handleOf('@shop', 'Shop'), '@shop');
  assert.equal(handleOf(null, 'Shop'), 'Shop');
});
