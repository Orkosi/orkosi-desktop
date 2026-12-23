'use strict';

/**
 * social-compose.test.js — the pure rules of the Social composer (screens/comms/_social-platforms.js,
 * _social-planning.js, _social-compose-rules.js), ported from the website: how each network counts characters,
 * what it refuses in media, the text and media one network receives, the body of POST /posts, the waits of a
 * thread, the order and alt text of media, the plugs and the short links.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const platforms = () => import('../src/renderer/src/orkosi/screens/comms/_social-platforms.js');
const planning = () => import('../src/renderer/src/orkosi/screens/comms/_social-planning.js');
const rules = () => import('../src/renderer/src/orkosi/screens/comms/_social-compose-rules.js');

test('each network counts characters its own way: X weighs a link as 23, Threads an emoji by its bytes, Hashnode in bytes', async () => {
  const { countChars, composeText, PLATFORM_BY_ID, limitsOf } = await platforms();
  const link = 'https://example.com/a/very/long/path/that/goes/on/and/on';
  assert.equal(countChars('x', `Hi ${link}`), 3 + 23);
  assert.equal(countChars('mastodon', link), 23);
  assert.equal(countChars('facebook', `Hi ${link}`), `Hi ${link}`.length);
  assert.equal(countChars('threads', 'a😀'), 1 + 4);
  assert.equal(countChars('hashnode', 'é'), 2);
  assert.equal(composeText({ content: ' Hello ', link_url: 'https://x.y', hashtags: ['a', '#b'] }), 'Hello\n\nhttps://x.y\n\n#a #b');
  // Pinterest has its own link field: the link is not part of the text
  assert.equal(composeText({ content: 'Hello', link_url: 'https://x.y' }, PLATFORM_BY_ID.pinterest), 'Hello');
  assert.equal(limitsOf('x').maxChars, 280);
  // the server's catalogue wins over the table when it carries limits
  assert.equal(limitsOf('x', [{ id: 'x', limits: { maxChars: 25000 } }]).maxChars, 25000);
  assert.equal(limitsOf('unknown').maxChars, null);
});

test('what a network refuses in media is said before the post is sent', async () => {
  const { mediaIssues } = await platforms();
  const video = { type: 'video', url: 'https://a/b.mp4' };
  const image = { type: 'image', url: 'https://a/b.jpg' };
  assert.deepEqual(mediaIssues('instagram', []), ['needs at least one image or video']);
  assert.deepEqual(mediaIssues('tiktok', [image]), ['needs a video']);
  assert.deepEqual(mediaIssues('linkedin', [video]), ['does not accept video yet (images and links only)']);
  assert.deepEqual(mediaIssues('x', [video, image]), ['cannot combine a video with other media']);
  assert.deepEqual(mediaIssues('x', [image, image, image, image, image]), ['accepts at most 4 media items']);
  assert.deepEqual(mediaIssues('facebook', [image]), []);
  assert.deepEqual(mediaIssues('nowhere', [image]), []);
});

test('one network receives its own text, the signature, the link and the hashtags, counted its way', async () => {
  const { textForNetwork, networkCount, mediaForNetwork, previewNetwork, signatureBodyFor } = await planning();
  const post = { content: 'Fresh beans', link_url: 'https://harbor.cafe/beans', hashtags: ['coffee'] };
  assert.equal(textForNetwork(post, 'facebook'), 'Fresh beans\n\nhttps://harbor.cafe/beans\n\n#coffee');
  assert.equal(
    textForNetwork(post, 'x', { override: 'Beans!', signature: '— Harbor' }),
    'Beans!\n\n— Harbor\n\nhttps://harbor.cafe/beans\n\n#coffee',
  );
  const count = networkCount(post, 'x');
  assert.equal(count.limit, 280);
  assert.equal(count.used, 'Fresh beans\n\n'.length + 23 + '\n\n#coffee'.length);
  assert.equal(networkCount({ content: 'x'.repeat(300) }, 'x').over, true);
  assert.deepEqual(mediaForNetwork([{ url: 'a' }], { x: [] }, 'x'), []);
  assert.deepEqual(mediaForNetwork([{ url: 'a' }], { x: [] }, 'facebook'), [{ url: 'a' }]);
  assert.deepEqual(previewNetwork(post, 'facebook', { media: [{ url: 'a' }] }), {
    platform: 'facebook',
    text: 'Fresh beans\n\nhttps://harbor.cafe/beans\n\n#coffee',
    media: [{ url: 'a' }],
  });
  const signatures = [
    { id: 1, body: 'A', default_account_ids: [16] },
    { id: 2, body: 'B', default_account_ids: [] },
  ];
  assert.equal(signatureBodyFor(signatures, 'none', [16]), '');
  assert.equal(signatureBodyFor(signatures, '2', [16]), 'B');
  assert.equal(signatureBodyFor(signatures, '', [16]), 'A');
  assert.equal(signatureBodyFor(signatures, '', [99]), '');
});

test('the body of POST /posts: thread parts with waits, per-network text and media, approval holds back "now", a repeat never rides on a draft', async () => {
  const { buildPostBody, TIMING, draftFromPost } = await planning();
  const base = {
    content: ' Hello ',
    link: 'https://harbor.cafe',
    hashtags: ['#a', 'b'],
    media: [{ type: 'image', url: 'https://a/b.jpg', alt: 'Beans' }],
    platforms: ['facebook', 'x'],
    accountIds: [16],
    parts: [
      { text: ' Part two ', media: [], delayMinutes: 5 },
      { text: '  ', media: [] },
    ],
    firstComment: 'First!',
    firstCommentDelay: '10',
    overrides: { x: 'Short one', facebook: '  ' },
    mediaOverrides: { x: [] },
    signature: 'none',
    timing: TIMING.SCHEDULE,
    when: '2030-01-02T10:00',
    repeatDays: '7',
    repeatUntil: '2030-03-01',
    needsApproval: false,
    tagIds: ['3'],
    networkOptions: { x: { reply_settings: 'following' }, tiktok: { privacy_level: 'SELF_ONLY' } },
    productSlug: 'harbor-cafe',
  };
  const body = buildPostBody(base);
  assert.equal(body.content, 'Hello');
  assert.deepEqual(body.hashtags, ['a', 'b']);
  assert.deepEqual(body.thread_parts, [{ text: 'Part two', media: [], delay_minutes: 5 }]);
  assert.equal(body.first_comment, 'First!');
  assert.equal(body.first_comment_delay_minutes, 10);
  assert.deepEqual(body.network_overrides, { x: { content: 'Short one', media: [] } });
  assert.equal(body.signature_off, true);
  assert.deepEqual(body.tag_ids, [3]);
  assert.deepEqual(body.network_options, { x: { reply_settings: 'following' } });
  assert.equal(body.scheduled_at, new Date('2030-01-02T10:00').toISOString());
  assert.equal(body.repeat_every_days, 7);
  assert.equal(body.repeat_until, new Date('2030-03-01T23:59:59').toISOString());
  assert.deepEqual(body.account_ids, [16]);
  assert.equal(body.product_slug, 'harbor-cafe');

  const now = buildPostBody({ ...base, timing: TIMING.NOW });
  assert.equal(now.publish_now, true);
  assert.equal(now.scheduled_at, undefined);
  // the approval gate: a post that needs approval is kept, never published right away
  const held = buildPostBody({ ...base, timing: TIMING.NOW, needsApproval: true });
  assert.equal(held.publish_now, undefined);
  assert.equal(held.needs_approval, true);
  assert.equal(held.repeat_every_days, undefined);
  const queued = buildPostBody({ ...base, timing: TIMING.QUEUE, signature: '4' });
  assert.equal(queued.add_to_queue, true);
  assert.equal(queued.signature_id, 4);
  const draft = buildPostBody({ ...base, timing: TIMING.DRAFT });
  assert.equal(draft.repeat_every_days, undefined);
  assert.equal(draft.link_url, 'https://harbor.cafe');

  const back = draftFromPost({
    content: 'Hi',
    link_url: 'https://h',
    hashtags: ['a'],
    media: ['https://a/b.mp4'],
    thread_parts: [{ text: 'two', media: [], delay_minutes: 15 }],
    first_comment: 'fc',
    first_comment_delay_minutes: 5,
    network_overrides: { x: { content: 'X words', media: [{ url: 'https://a/c.jpg' }] } },
    signature_id: 2,
    needs_approval: true,
    repeat_every_days: 3,
    network_options: '{"x":{"reply_settings":"mentioned"}}',
  });
  assert.deepEqual(back.media, [{ type: 'video', url: 'https://a/b.mp4' }]);
  assert.deepEqual(back.parts, [{ text: 'two', media: [], delayMinutes: 15 }]);
  assert.equal(back.firstCommentDelay, 5);
  assert.deepEqual(back.overrides, { x: 'X words' });
  assert.deepEqual(back.mediaOverrides, { x: [{ type: 'image', url: 'https://a/c.jpg' }] });
  assert.equal(back.signature, '2');
  assert.equal(back.needsApproval, true);
  assert.equal(back.repeatDays, '3');
  assert.deepEqual(back.networkOptions, { x: { reply_settings: 'mentioned' } });
});

test('threads: how each network carries the parts, the tightest limit, and the waits offered', async () => {
  const { threadModes, partProblems, tightestPartLimit, delayOptions, delayLabel, cleanDelay, threadModeText } = await planning();
  const caps = {
    platforms: {
      x: { thread: 'reply', part_max_chars: 280 },
      facebook: { thread: 'comment', part_max_chars: 8000 },
      instagram: { thread: 'none', part_max_chars: null },
    },
    max_delay_minutes: 60,
  };
  assert.deepEqual(threadModes(['x', 'facebook', 'instagram'], caps), { reply: ['x'], comment: ['facebook'], none: ['instagram'] });
  assert.deepEqual(threadModes(['x'], null), { reply: [], comment: [], none: ['x'] });
  assert.deepEqual(partProblems('y'.repeat(300), ['x', 'facebook', 'instagram'], caps), ['X: 300 of 280 characters']);
  assert.equal(tightestPartLimit(['x', 'facebook'], caps), 280);
  assert.equal(tightestPartLimit(['instagram'], caps), null);
  assert.equal(threadModeText('reply'), 'posted as a thread: each part answers the one before');
  assert.deepEqual(
    delayOptions(60).map((o) => o.value),
    [0, 1, 2, 5, 10, 15, 30, 60],
  );
  assert.deepEqual(
    delayOptions(60, 45).map((o) => o.value),
    [0, 1, 2, 5, 10, 15, 30, 45, 60],
  );
  assert.equal(delayLabel(0), 'Right away');
  assert.equal(delayLabel(90), '1 hour 30 minutes');
  assert.equal(cleanDelay('x'), 0);
  assert.equal(cleanDelay('7'), 7);
});

test('media keep their order and alt text; an account set and pinned accounts pick the targets', async () => {
  const { moveItem, setAlt, altTextNetworkNames, applyAccountSet, accountIdsForPlatforms, publishOutcome } = await planning();
  const list = [{ url: 'a' }, { url: 'b' }, { url: 'c' }];
  assert.deepEqual(
    moveItem(list, 0, 2).map((m) => m.url),
    ['b', 'c', 'a'],
  );
  assert.equal(moveItem(list, 0, 7), list);
  assert.deepEqual(setAlt(list, 'b', ' A cup '), [{ url: 'a' }, { url: 'b', alt: ' A cup ' }, { url: 'c' }]);
  assert.deepEqual(setAlt([{ url: 'a', alt: 'x' }], 'a', ''), [{ url: 'a' }]);
  assert.match(altTextNetworkNames(), /^Facebook Page, LinkedIn, .* and Lemmy$/);
  const accounts = [
    { id: 16, platform: 'facebook', status: 'active' },
    { id: 17, platform: 'x', status: 'expired' },
    { id: 18, platform: 'x', status: 'active' },
  ];
  assert.deepEqual(applyAccountSet({ account_ids: [16, 17], caption_template: 'Hi' }, accounts, ''), {
    platforms: ['facebook'],
    accountIds: [16],
    content: 'Hi',
    missing: 1,
  });
  assert.equal(applyAccountSet({ account_ids: [16] }, accounts, 'Mine').content, 'Mine');
  assert.equal(accountIdsForPlatforms(accounts, ['x'], []), undefined);
  assert.deepEqual(accountIdsForPlatforms(accounts, ['facebook', 'x'], [18]), [16, 18]);
  const out = publishOutcome([
    { platform: 'facebook', status: 'published' },
    { platform: 'x', status: 'failed', error: 'Duplicate content' },
  ]);
  assert.equal(out.ok, false);
  assert.equal(out.failed, 1);
  assert.deepEqual(out.lines, ['Facebook Page: published.', 'X refused it: Duplicate content']);
  assert.equal(publishOutcome([{ platform: 'x', status: 'published' }]).ok, true);
});

test('network options: only what is set and visible travels, and the checks read like the API', async () => {
  const { indexNetworks, setOption, pruneOptions, visibleOptions, optionProblems, problemsByNetwork, hasOptions } = await rules();
  const payload = {
    networks: [
      {
        platform: 'google_business',
        label: 'Google Business Profile',
        options: [
          { key: 'topic_type', label: 'Kind', type: 'select', default: 'standard', choices: [{ id: 'standard' }, { id: 'event' }] },
          { key: 'event_title', label: 'Title', type: 'text', max: 58, requires: { topic_type: ['event', 'offer'] } },
          { key: 'cta', label: 'Button', type: 'select', default: 'none', choices: [{ id: 'none' }, { id: 'BOOK', label: 'Book' }] },
        ],
      },
      {
        platform: 'x',
        label: 'X',
        options: [
          {
            key: 'reply_settings',
            label: 'Who can reply',
            type: 'select',
            default: 'everyone',
            choices: [{ id: 'everyone' }, { id: 'following' }],
          },
        ],
      },
    ],
  };
  const networks = indexNetworks(payload);
  assert.equal(hasOptions(networks, 'x'), true);
  assert.equal(hasOptions(networks, 'facebook'), false);
  const gbp = networks.google_business;
  assert.deepEqual(
    visibleOptions(gbp, {}).map((o) => o.key),
    ['topic_type', 'cta'],
  );
  let all = setOption({}, gbp, 'topic_type', 'event');
  all = setOption(all, gbp, 'event_title', 'Tasting');
  assert.deepEqual(all, { google_business: { topic_type: 'event', event_title: 'Tasting' } });
  // back to a plain update: the title it required goes with it
  assert.deepEqual(setOption(all, gbp, 'topic_type', 'standard'), {});
  assert.deepEqual(pruneOptions({ x: { reply_settings: 'everyone' }, tiktok: { a: 'b' } }, ['x'], networks), {});
  assert.deepEqual(pruneOptions({ x: { reply_settings: 'following' } }, ['x'], networks), { x: { reply_settings: 'following' } });
  assert.deepEqual(optionProblems(gbp, { topic_type: 'event' }), [
    'A Google Business Profile event needs a title.',
    'A Google Business Profile event needs a start date and time.',
    'A Google Business Profile event needs an end date and time.',
  ]);
  assert.deepEqual(optionProblems(gbp, { cta: 'BOOK' }, { link: '' }), [
    'The "Book" button on Google Business Profile needs a link. Add a link to the post.',
  ]);
  assert.deepEqual(problemsByNetwork(networks, { networkOptions: { x: { reply_settings: 'following' } } }, ['x', 'google_business']), {});
});

test('plugs: what a network allows, the form checked, the sentence, and what is saved after the post', async () => {
  const { plugCapable, plugUnavailableReason, plugFormProblem, plugBody, plugSentence, attachPlugs, plugWarning, windowText } =
    await rules();
  const fb = {
    platform: 'facebook',
    label: 'Facebook Page',
    comment: true,
    repost: false,
    metrics: true,
    repost_reason: 'No repost.',
    comment_max_chars: 8000,
  };
  const yt = { platform: 'youtube', label: 'YouTube', comment: false, repost: false, metrics: true, comment_reason: 'Not automated.' };
  assert.equal(plugCapable(fb), true);
  assert.equal(plugCapable(yt), false);
  assert.equal(plugUnavailableReason(yt), 'YouTube lets an app neither comment nor repost.');
  assert.equal(plugUnavailableReason({ ...fb, metrics: false, metrics_reason: 'No numbers.' }), 'No numbers.');
  const form = {
    platform: 'facebook',
    metric: 'likes',
    threshold: '100',
    windowValue: '1',
    windowUnit: 'days',
    action: 'comment',
    commentText: 'Thanks!',
  };
  assert.equal(plugFormProblem(form, fb), null);
  assert.equal(plugFormProblem({ ...form, threshold: '0' }, fb), 'The number to reach is a whole number, 1 or more.');
  assert.equal(plugFormProblem({ ...form, windowValue: '40' }, fb, { maxWindowHours: 720 }), 'The time can be at most 30 days.');
  assert.equal(plugFormProblem({ ...form, action: 'repost' }, fb), 'No repost.');
  assert.equal(plugFormProblem({ ...form, commentText: ' ' }, fb), 'Write the comment.');
  assert.deepEqual(plugBody(form), {
    metric: 'likes',
    threshold: 100,
    window_hours: 24,
    action: 'comment',
    comment_text: 'Thanks!',
    repost_account_id: null,
  });
  assert.equal(
    plugSentence(
      { threshold: 1000, metric: 'likes', window_hours: 24, action: 'comment', comment_text: 'Thanks!' },
      { metrics: [{ id: 'likes', label: 'likes' }] },
    ),
    'When a post reaches 1,000 likes within 1 day, add the comment "Thanks!".',
  );
  assert.equal(windowText(6), '6 hours');
  const sent = [];
  const failed = await attachPlugs(
    9,
    [
      { platform: 'facebook', body: { metric: 'likes' } },
      { platform: 'x', body: { metric: 'likes' } },
    ],
    async (body) => {
      sent.push(body);
      if (body.platform === 'x') throw new Error('X refused.');
    },
  );
  assert.deepEqual(sent[0], { metric: 'likes', platform: 'facebook', post_id: 9 });
  assert.equal(failed.length, 1);
  assert.equal(plugWarning(failed), 'The post is saved, but one of its plugs was not added: X refused. Open the post to add it again.');
  assert.equal(plugWarning([]), null);
});

test('short links: every link of the draft in one call, written back onto the draft as it is by then', async () => {
  const { hasLinkToShorten, shortenDraft, shortenSummary, refusalWords } = await rules();
  const draft = {
    content: 'See https://harbor.cafe/beans',
    link: '',
    firstComment: '',
    parts: [{ text: 'and https://harbor.cafe/menu' }],
    overrides: { x: 'none' },
  };
  assert.equal(hasLinkToShorten(draft), true);
  assert.equal(hasLinkToShorten({ content: 'no link' }), false);
  assert.equal(hasLinkToShorten({ content: 'https://o.k/l/abc123' }, ['https://o.k/l/abc123']), false);
  let asked = '';
  const out = await shortenDraft(draft, async (text) => {
    asked = text;
    return {
      text: text
        .replaceAll('https://harbor.cafe/beans', 'https://o.k/l/aaaaaa')
        .replaceAll('https://harbor.cafe/menu', 'https://o.k/l/bbbbbb'),
      links: [{ short_url: 'https://o.k/l/aaaaaa' }, { short_url: 'https://o.k/l/bbbbbb' }],
      skipped: [],
    };
  });
  assert.ok(asked.includes('<<<orkosi-field>>>'));
  const next = out.apply({ ...draft, link: 'typed meanwhile' });
  assert.equal(next.content, 'See https://o.k/l/aaaaaa');
  assert.equal(next.parts[0].text, 'and https://o.k/l/bbbbbb');
  assert.equal(next.link, 'typed meanwhile');
  assert.equal(shortenSummary(out), '2 links shortened.');
  assert.equal(shortenSummary({ links: [], skipped: [{ reason: 'It is already short.' }] }), '1 left as it is: It is already short.');
  const none = await shortenDraft(draft, async () => ({ text: '', links: [] }));
  assert.equal(none.apply(draft), draft);
  assert.match(refusalWords({ code: 'NEEDS_APPROVAL' }), /needs approval first/);
  assert.match(refusalWords({ code: 'NO_POSTING_TIMES' }), /posting times/);
  assert.equal(refusalWords({ code: 'PLATFORM_VALIDATION', details: ['X: too long', 'Y: no video'] }), 'X: too long Y: no video');
  assert.equal(refusalWords({ message: 'Plain words' }), 'Plain words');
});
