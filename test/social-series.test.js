'use strict';

/**
 * social-series.test.js — the rules of the Series tab of Social (screens/comms/_social-series.js): how often a
 * series runs, what its card says, what the setup starts from and sends, what stops a save before it is sent, which
 * account takes what the series makes, the rows of the cost, what a refused save says at each field, and what
 * became of a piece.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/comms/_social-series.js');

const f = {
  num: (n) => Number(n).toLocaleString('en-US'),
  money: (c) => `$${(c / 100).toFixed(2)}`,
  time: () => '4 Jan, 09:00',
  date: () => '4 Jan 2027',
};
const form = (more = {}) => ({
  id: 'trade_tip',
  label: 'Tip of the trade',
  summary: 'One thing your customers can do better, said plainly.',
  needs_source: false,
  source_dated: false,
  needs_owner_material: false,
  media: ['image', 'video', 'story'],
  default_medium: 'image',
  ...more,
});
const state = (more = {}) => ({
  platform_enabled: true,
  forms: [form()],
  series: [],
  accounts: [
    { id: 11, network: 'instagram', name: 'Harbor Cafe', takes: ['image', 'video', 'presenter', 'story'], usable: true, reason: null },
    { id: 19, network: 'tiktok', name: 'Harbor Cafe', takes: ['video', 'presenter'], usable: true, reason: null },
    { id: 16, network: 'facebook', name: 'Harbor Cafe', takes: ['image', 'video'], usable: false, reason: 'its sign-in ended' },
  ],
  options: {
    media: [
      { id: 'image', label: 'Picture', filmed: false },
      { id: 'video', label: 'Narrated video', filmed: true },
      { id: 'presenter', label: 'Presenter video', filmed: true },
      { id: 'story', label: 'Story', filmed: false },
    ],
    lengths_seconds: [15, 30, 45, 60],
    languages: [{ code: 'en', label: 'English' }],
    every_days: { min: 1, max: 30 },
  },
  limits: { max_series: 10 },
  plan: { included: true },
  ...more,
});
const series = (more = {}) => ({
  id: 3,
  form_id: 'trade_tip',
  name: 'Tip of the trade',
  subject: 'How a small cafe keeps its queue short',
  media: ['image'],
  every_days: 1,
  weekdays: null,
  account_ids: [11],
  mode: 'approve',
  weekly_ceiling_credits: 105,
  enabled: false,
  next_due_at: null,
  estimate: { pieces_per_week: 7, credits_per_week: 84 },
  missing: [],
  spent_this_week: { credits: 24, pieces: 2 },
  paused: null,
  ...more,
});

test('how often a series runs is said as it is, and half a piece is never rounded up', async () => {
  const m = await model();
  assert.equal(m.rhythmText({ every_days: 1 }), 'Every day');
  assert.equal(m.rhythmText({ every_days: 2 }), 'Every 2 days');
  assert.equal(m.rhythmText({ every_days: 1, weekdays: [5, 1, 3] }), 'Every day, on Mon, Wed and Fri');
  assert.equal(m.rhythmText({ every_days: 1, weekdays: [0, 1, 2, 3, 4, 5, 6] }), 'Every day');
  assert.equal(m.piecesAWeek(7), '7 pieces a week');
  assert.equal(m.piecesAWeek(1), '1 piece a week');
  assert.equal(m.piecesAWeek(3.5), '3.5 pieces a week');
  assert.equal(m.piecesAWeek(0), null);
});

test('a card says on with its next day, waiting in the server’s sentence, off with the first thing missing', async () => {
  const m = await model();
  const on = m.statusOf(series({ enabled: true, next_due_at: '2027-01-04T09:00:00Z' }), state(), f);
  assert.deepEqual([on.key, on.tone, on.detail], ['on', 'ok', 'Next piece 4 Jan, 09:00.']);
  const waiting = m.statusOf(
    series({ enabled: true, paused: { reason: 'no_credits', message: 'There are not enough credits.' } }),
    state(),
  );
  assert.deepEqual([waiting.key, waiting.tone, waiting.detail], ['paused', 'warn', 'There are not enough credits.']);
  assert.equal(m.statusOf(series({ enabled: true }), state({ platform_enabled: false })).key, 'platform_off');
  assert.match(m.statusOf(series(), state()).detail, /Ready\. Switch it on/);
  assert.equal(
    m.statusOf(series({ missing: [{ code: 'SERIES_CEILING', message: 'Set a weekly ceiling.' }] }), state()).detail,
    'Set a weekly ceiling.',
  );
  const facts = Object.fromEntries(m.factsOf(series(), state(), f).map((x) => [x.id, [x.value, x.hint]]));
  assert.deepEqual(facts.rhythm, ['Every day', '7 pieces a week']);
  assert.deepEqual(facts.media, ['Picture', undefined]);
  assert.deepEqual(facts.week, ['$0.84', undefined]);
  assert.deepEqual(facts.spent, ['$0.24', 'Ceiling $1.05']);
  assert.equal(facts.mode[0], 'Wait for approval');
  assert.equal(m.factsOf(series({ estimate: {}, weekly_ceiling_credits: null }), state(), f)[2].value, 'Not priced yet');
});

test('the setup starts from the form or the saved series, and sends what the owner set', async () => {
  const m = await model();
  const fresh = m.draftOf(form(), state());
  assert.deepEqual(
    [fresh.name, fresh.media, fresh.every_days, fresh.mode, fresh.enabled, fresh.length_seconds],
    ['Tip of the trade', ['image'], '1', 'approve', false, '30'],
  );
  const body = m.bodyOf(
    'harbor-cafe',
    { ...fresh, subject: '  queues  ', weekdays: [5, 1], weekly_ceiling_credits: '105' },
    form(),
    state(),
  );
  assert.deepEqual(
    [
      body.product_slug,
      body.form_id,
      body.subject,
      body.weekdays,
      body.length_seconds,
      body.account_ids,
      body.weekly_ceiling_credits,
      'enabled' in body,
    ],
    ['harbor-cafe', 'trade_tip', 'queues', [1, 5], null, null, 105, false],
  );
  // a video has its length; a saved series keeps its form and carries the switch
  const filmed = m.bodyOf('harbor-cafe', { ...fresh, media: ['video'], length_seconds: '30', enabled: true }, form(), state(), {
    withForm: false,
    withEnabled: true,
  });
  assert.deepEqual([filmed.length_seconds, filmed.form_id, filmed.enabled], [30, undefined, true]);
  const kept = m.draftOf(form(), state(), series({ weekdays: [1], mode: 'publish', enabled: true }));
  assert.deepEqual(
    [kept.subject, kept.weekdays, kept.mode, kept.weekly_ceiling_credits, kept.enabled],
    ['How a small cafe keeps its queue short', [1], 'publish', '105', true],
  );
  // what a piece carries of the brand: the logo off until asked for, the end card on until switched off
  assert.deepEqual([fresh.brand_logo, fresh.end_card, body.brand_logo, body.end_card], [false, true, false, true]);
  const branded = m.draftOf(form(), state(), series({ brand_logo: true, end_card: false }));
  assert.deepEqual([branded.brand_logo, branded.end_card], [true, false]);
  const sent = m.bodyOf('harbor-cafe', branded, form(), state());
  assert.deepEqual([sent.brand_logo, sent.end_card], [true, false]);
  // neither changes a price, so neither asks for the cost again
  assert.equal(m.estimateKey(fresh), m.estimateKey({ ...fresh, brand_logo: true, end_card: false }));
  assert.notEqual(m.estimateKey(fresh), m.estimateKey({ ...fresh, media: ['video'] }));
  assert.equal(m.estimateKey(fresh), m.estimateKey({ ...fresh, subject: 'other words' }));
});

test('what the screen itself can see is wrong stops a save before it is sent', async () => {
  const m = await model();
  const draft = m.draftOf(form(), state());
  assert.equal(m.draftProblem(draft, state()), null);
  assert.equal(m.draftProblem({ ...draft, media: [] }, state()).field, 'media');
  assert.deepEqual(m.draftProblem({ ...draft, every_days: '45' }, state()), { field: 'every_days', message: 'Between 1 and 30 days.' });
  assert.equal(m.draftProblem({ ...draft, weekly_ceiling_credits: '1.5' }, state()).field, 'weekly_ceiling_credits');
});

test('an account says why it takes nothing of this series, and the cost is the estimate’s own', async () => {
  const m = await model();
  const [ig, tt, fb] = m.accountsOf(state(), ['image']);
  assert.deepEqual([ig.fits, ig.note], [true, null]);
  assert.equal(tt.note, 'Takes narrated video, presenter video: none of what this series makes.');
  assert.equal(fb.note, 'Cannot take a post right now: its sign-in ended');
  const lines = m.costLines(
    {
      per_piece: [
        { medium: 'image', seconds: null, credits: 12, blocked: null },
        { medium: 'video', seconds: 30, credits: null, blocked: null },
        { medium: 'presenter', seconds: 15, credits: 90, blocked: 'Presenter videos start on the Growth plan.' },
      ],
    },
    state(),
    f,
  );
  assert.deepEqual(
    lines.map((l) => [l.label, l.price]),
    [
      ['Picture', '$0.12'],
      ['Narrated video', 'Not priced'],
      ['Presenter video', 'Not in your plan'],
    ],
  );
  assert.equal(m.needOf(form({ needs_source: true, source_dated: true })), 'Made only from a dated source it names');
  assert.equal(m.needOf(form({ needs_owner_material: true })), 'Made only from your own material');
  assert.equal(m.needOf(form()), null);
  assert.equal(m.formIcon('market_news'), 'newspaper');
  assert.equal(m.formIcon('a_form_added_later'), 'sparkles');
});

test('a refused save says every missing thing at its own field', async () => {
  const m = await model();
  const missing = [
    { code: 'SERIES_CEILING', message: 'Set a weekly ceiling.' },
    { code: 'SERIES_ACCOUNTS', message: 'Choose an account.' },
    { code: 'SERIES_NOT_IN_PLAN', message: 'Series are not part of your plan.' },
  ];
  // (the app carries what stands beside a flat refusal as its details)
  const refusal = m.refusalOf({ code: 'SERIES_CEILING', message: 'Set a weekly ceiling.', details: { missing } });
  assert.deepEqual(
    refusal.items.map((i) => i.field),
    ['weekly_ceiling_credits', 'accounts', 'plan'],
  );
  assert.equal(refusal.plan, true);
  assert.deepEqual(m.saidAt(refusal, 'accounts'), ['Choose an account.']);
  assert.deepEqual(m.saidAt(refusal, 'subject'), []);
  const one = m.refusalOf({ code: 'ACCOUNT_NOT_OF_PRODUCT', message: 'That account is not of this product.' });
  assert.deepEqual([one.items.length, one.stale, one.items[0].field], [1, true, 'accounts']);
  assert.equal(m.refusalOf({ code: 'RATE_LIMITED', message: 'Wait.' }), null);
  assert.equal(m.refusalOf(null), null);
});

test('a made piece lists its post on each network and the picture or clip it made', async () => {
  const m = await model();
  const post = (id, network, more = {}) => ({ id, network, status: 'published', published_at: 'x', media: [], ...more });
  const clip = { url: 'https://cdn.example/c.mp4', type: 'video' };
  const piece = {
    status: 'made',
    post: { ...post(42, 'instagram'), media: [clip] },
    posts: [post(42, 'instagram'), post(43, 'tiktok', { status: 'scheduled', published_at: null, scheduled_at: 'x' })],
  };
  assert.deepEqual(m.postsOf(piece, f), [
    { id: 42, network: 'instagram', label: 'Posted', tone: 'ok', detail: '4 Jan, 09:00' },
    { id: 43, network: 'tiktok', label: 'Scheduled', tone: 'info', detail: '4 Jan, 09:00' },
  ]);
  assert.deepEqual(m.madeOf(piece), { url: 'https://cdn.example/c.mp4', video: true });
  // a piece with one post reads as before, one that was not made has neither a post nor a picture
  assert.equal(m.postsOf({ status: 'made', post: post(9, 'instagram') }, f).length, 1);
  assert.deepEqual(m.postsOf({ status: 'no_source', post: null }, f), []);
  assert.equal(m.madeOf({ status: 'no_source', post: null }), null);
  assert.deepEqual(m.madeOf({ post: { media: [{ url: 'https://cdn.example/p.png', type: 'image' }] } }), {
    url: 'https://cdn.example/p.png',
    video: false,
  });
  // the subjects a run tried and gave up on are the server's sentence, read under the piece
  const none = m.pieceStatus({ status: 'no_source', reason: 'No page names it. Also tried: tea at sea; the first roastery.' });
  assert.match(none.detail, /Also tried: tea at sea; the first roastery\./);
});

test('the headline on a picture and the music under a narrated video are choices of the series, off until asked for', async () => {
  const m = await model();
  const fresh = m.draftOf(form(), state());
  assert.deepEqual([fresh.picture_headline, fresh.music], [false, '']);
  const plain = m.bodyOf('harbor-cafe', fresh, form(), state());
  assert.equal(plain.picture_headline, false);
  assert.equal('music' in plain, false, 'no music is sent to a server that offers no list of beds');
  const beds = state();
  beds.options = { ...beds.options, music: [{ id: 'calm-piano', label: 'Calm piano', credits: 0 }] };
  const chosen = m.draftOf(form(), beds, series({ media: ['video'], music: 'calm-piano', picture_headline: true }));
  assert.deepEqual([chosen.picture_headline, chosen.music], [true, 'calm-piano']);
  assert.equal(m.bodyOf('harbor-cafe', chosen, form(), beds).music, 'calm-piano');
  assert.equal(m.bodyOf('harbor-cafe', chosen, form(), beds).picture_headline, true);
  // only a narrated video carries a bed
  assert.equal(m.bodyOf('harbor-cafe', { ...chosen, media: ['presenter'] }, form(), beds).music, null);
  assert.equal(m.bodyOf('harbor-cafe', { ...chosen, media: ['image'] }, form(), beds).music, null);
  // the bed moves the price, the headline does not
  assert.notEqual(m.estimateKey(chosen), m.estimateKey({ ...chosen, music: '' }));
  assert.equal(m.estimateKey(chosen), m.estimateKey({ ...chosen, picture_headline: false }));
});

test('a piece says what became of it, and of its post', async () => {
  const m = await model();
  assert.deepEqual(m.pieceStatus({ status: 'making' }), { label: 'Being made', tone: 'info', detail: null });
  assert.deepEqual(m.pieceStatus({ status: 'no_source', reason: 'No source dated this week.' }), {
    label: 'No source',
    tone: 'muted',
    detail: 'No source dated this week.',
  });
  assert.equal(m.pieceStatus({ status: 'stopped_by_ceiling' }).tone, 'warn');
  const made = (post) => m.pieceStatus({ status: 'made', post }, f);
  assert.deepEqual(made({ status: 'scheduled', waiting_for_approval: true, scheduled_at: 'x' }), {
    label: 'Waits for approval',
    tone: 'warn',
    detail: 'For 4 Jan, 09:00',
  });
  assert.equal(made({ status: 'published', published_at: 'x' }).label, 'Posted');
  assert.equal(made({ status: 'failed' }).tone, 'bad');
  assert.equal(made({ status: 'removed' }).label, 'Post removed');
  assert.equal(made({ status: 'scheduled', scheduled_at: 'x' }).label, 'Scheduled');
  assert.equal(m.previewOutcome({ outcome: 'written' }), null);
  assert.deepEqual(m.previewOutcome({ outcome: 'no_source', message: 'No page dated this week names it.' }), {
    title: 'No source to name',
    message: 'No page dated this week names it.',
  });
  assert.equal(m.previewOutcome({ outcome: 'not_made', reason: 'unsupported' }).title, 'Not written');
});

test('a medium the plan makes at no length carries the plan’s sentence; every other medium carries none', async () => {
  const { mediaOf } = await model();
  const sentence = 'Your plan has no video generation. The Starter plan is the first that makes this video.';
  const state = {
    options: {
      media: [
        { id: 'image', label: 'Picture', filmed: false, blocked: null },
        { id: 'video', label: 'Narrated video', filmed: true, blocked: sentence },
      ],
    },
  };
  assert.deepEqual(mediaOf({ media: ['image', 'video'] }, state), [
    { id: 'image', label: 'Picture', filmed: false, blocked: null },
    { id: 'video', label: 'Narrated video', filmed: true, blocked: sentence },
  ]);
  // a server that says nothing of the plan (an older one) blocks nothing
  assert.equal(
    mediaOf({ media: ['video'] }, { options: { media: [{ id: 'video', label: 'Narrated video', filmed: true }] } })[0].blocked,
    null,
  );
});

test('the lengths offered are the ones the plan renders, and a new series starts on what the plan makes', async () => {
  const m = await model();
  const no = 'Your plan makes videos of up to 10 seconds.';
  const st = {
    options: {
      media: [
        { id: 'video', label: 'Narrated video', filmed: true, blocked: null },
        { id: 'image', label: 'Picture', filmed: false, blocked: null },
      ],
      lengths: [
        { seconds: 10, blocked: null, plan: null },
        { seconds: 15, blocked: no, plan: 'Self-Service' },
        { seconds: 30, blocked: no, plan: 'Self-Service' },
        { seconds: 45, blocked: no, plan: 'Enterprise' },
      ],
    },
  };
  const l = m.lengthsOf(st);
  assert.deepEqual(l.offered, [10]);
  assert.deepEqual(l.later.map(m.laterLengthText), [
    '15 and 30 seconds: from the Self-Service plan.',
    '45 seconds: from the Enterprise plan.',
  ]);
  // a saved series keeps the length it holds; a server that names no plan per length offers every length
  assert.deepEqual(m.lengthsOf(st, 30).offered, [10, 30]);
  assert.deepEqual(m.lengthsOf({ options: { lengths_seconds: [15, 30] } }), { offered: [15, 30], later: [] });
  const filmedFirst = { id: 'history', label: 'History', media: ['video', 'image'], default_medium: 'video' };
  assert.deepEqual([m.draftOf(filmedFirst, st).media, m.draftOf(filmedFirst, st).length_seconds], [['video'], '10']);
  st.options.media[0].blocked = 'Your plan has no video generation.';
  assert.deepEqual(m.draftOf(filmedFirst, st).media, ['image']);
  assert.deepEqual(m.draftOf(filmedFirst, st, { media: ['video'] }).media, ['video']);
});

test('each figure of a piece is read with the source that carried it, dated or undated', async () => {
  const { figuresOf } = await model();
  const piece = {
    figures: [
      {
        figure: '1928',
        sources: [
          { site: 'variety.com', published_at: '2023-10-16T00:00:00Z' },
          { site: 'inverse.com', published_at: null },
        ],
      },
      { figure: '12', sources: [] },
    ],
  };
  assert.deepEqual(figuresOf(piece), [
    { figure: '1928', sources: ['variety.com (2023)', 'inverse.com (undated)'] },
    { figure: '12', sources: [] },
  ]);
  assert.deepEqual(figuresOf({}), []);
});
