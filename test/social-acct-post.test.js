'use strict';

/**
 * social-acct-post.test.js — the rules of the page of one post (screens/comms/_social-post-rules.js): what its state
 * allows, the follow-ups of a target and their waits, a short link, a plug's sentence, the network options and the
 * YouTube approval.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/comms/_social-post-rules.js');

test('a post offers only what its state allows; an approval nobody gave holds "Publish now"', async () => {
  const m = await model();
  assert.deepEqual(m.actionsOf({ status: 'draft' }), {
    publish: true,
    publishHeld: false,
    edit: true,
    move: false,
    cancel: false,
    review: true,
  });
  assert.deepEqual(m.actionsOf({ status: 'scheduled' }), {
    publish: true,
    publishHeld: false,
    edit: true,
    move: true,
    cancel: true,
    review: true,
  });
  assert.deepEqual(m.actionsOf({ status: 'published' }), {
    publish: false,
    publishHeld: false,
    edit: false,
    move: false,
    cancel: false,
    review: false,
  });
  assert.equal(m.actionsOf({ status: 'partial' }).publish, true, 'a partly published post can go out where it is missing');
  assert.equal(m.actionsOf({ status: 'cancelled' }).publish, true);
  assert.equal(m.actionsOf({ status: 'cancelled' }).review, false, 'no review link on a cancelled post');
  assert.equal(m.actionsOf({ status: 'draft', needs_approval: true }).publishHeld, true);
  assert.equal(m.actionsOf({ status: 'draft', needs_approval: true, approval_status: 'approved' }).publishHeld, false);
});

test('the follow-ups of a target become rows, their waits are said, and the failed ones can be sent again', async () => {
  const m = await model();
  const post = { thread_parts: JSON.stringify([{ text: 'two', delay_minutes: 30 }, { text: 'three' }]), first_comment: 'Hi' };
  const target = {
    followup_status: 'failed',
    followup_state: {
      first_comment: { status: 'posted', permalink: 'https://x.test/c/1' },
      parts: [{ status: 'failed', error: 'X refused it.' }, { status: 'pending' }],
    },
  };
  const rows = m.followupRows(target);
  assert.deepEqual(
    rows.map((r) => [r.key, r.label, r.status, r.detail]),
    [
      ['first', 'First comment', 'posted', null],
      ['part-0', 'Part 2', 'failed', 'X refused it.'],
      ['part-1', 'Part 3', 'waiting', null],
    ],
  );
  assert.equal(rows[0].permalink, 'https://x.test/c/1');
  assert.equal(m.canRetryFollowups(target), true);
  assert.equal(m.canRetryFollowups({ followup_status: 'posted' }), false);
  assert.equal(
    m.hasHeldFailure({ followup_status: 'waiting', followup_state: { parts: [{ status: 'failed' }, { status: 'pending' }] } }),
    true,
  );
  assert.deepEqual(m.followupRows({}), []);
  // a waiting part behind a part that has not gone out follows it after its wait; a clock that runs says its time
  const waiting = {
    followup_status: 'waiting',
    followup_state: { parts: [{ status: 'pending', due_at: '2026-12-24T09:30:00Z' }, { status: 'pending' }] },
  };
  const notes = m.waitNotes(waiting, { thread_parts: [{ delay_minutes: 30 }, { delay_minutes: 5 }] });
  assert.deepEqual(notes, { 'part-0': { dueAt: '2026-12-24T09:30:00Z' }, 'part-1': { afterMinutes: 5, after: 'part 2' } });
  assert.equal(
    m.waitNoteText(notes['part-0'], () => '24 Dec, 09:30'),
    'Goes out at 24 Dec, 09:30',
  );
  assert.equal(m.waitNoteText(notes['part-1']), 'Goes out 5 minutes after part 2 is posted');
  assert.equal(m.delayLabel(90), '1 hour 30 minutes');
  assert.equal(m.delayLabel(0), 'Right away');
  assert.equal(m.partDelayOf(post, 0), 30);
  assert.equal(m.partDelayOf(post, 1), 0);
});

test('a short link is recognised, a plug is said in a sentence, a run has its outcome', async () => {
  const m = await model();
  assert.equal(m.hasShortLink({ content: 'See https://ork.so/l/Ab3dE9 today' }), true);
  assert.equal(m.hasShortLink({ content: 'See https://example.com/long/path' }), false);
  assert.equal(m.hasShortLink({ network_overrides: { x: { text: 'https://ork.so/l/Ab3dE9' } } }), true);
  const metrics = [{ id: 'likes', label: 'likes' }];
  assert.equal(
    m.plugSentence({ action: 'comment', threshold: 100, metric: 'likes', window_hours: 24, comment_text: 'Thank you all' }, { metrics }),
    'When a post reaches 100 likes within 24 hours, add the comment "Thank you all".',
  );
  assert.equal(
    m.plugSentence({ action: 'repost', threshold: 1000, metric: 'likes', window_hours: 48 }, { metrics, repostName: '@shop' }, (n) =>
      n.toLocaleString('en-US'),
    ),
    'When a post reaches 1,000 likes within 2 days, repost it from @shop.',
  );
  assert.deepEqual(m.runOutcome({ status: 'done', action: 'comment' }), { status: 'published', label: 'Commented' });
  assert.deepEqual(m.runOutcome({ status: 'failed', will_retry: true }), { status: 'pending', label: 'Failed, trying again' });
  assert.deepEqual(m.runOutcome({ status: 'skipped' }), { status: 'paused', label: 'Did not run' });
});

test('the network options of a post are read from the stored value and said in the table’s words', async () => {
  const m = await model();
  assert.deepEqual(m.optionsFromPost({ network_options: '{"youtube":{"title":"Launch day","privacy":"unlisted"},"x":{}}' }), {
    youtube: { title: 'Launch day', privacy: 'unlisted' },
  });
  assert.deepEqual(m.optionsFromPost({ network_options: 'not json' }), {});
  const network = {
    platform: 'youtube',
    label: 'YouTube',
    options: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'privacy', label: 'Privacy', type: 'select', choices: [{ id: 'unlisted', label: 'Unlisted' }] },
      { key: 'kids', label: 'Made for kids', type: 'boolean' },
    ],
  };
  assert.deepEqual(
    m.describeOptions(network, { title: 'Launch day', privacy: 'unlisted', kids: false }).map((r) => `${r.label}: ${r.value}`),
    ['Title: Launch day', 'Privacy: Unlisted', 'Made for kids: No'],
  );
  assert.deepEqual(m.youtubeView({ targets: [{ state: 'waiting', late: true }] }), { state: 'waiting', at: null, late: true });
  assert.deepEqual(
    m.youtubeView({
      targets: [
        { state: 'approved', approved_at: '2026-12-01' },
        { state: 'approved', approved_at: '2026-12-02' },
      ],
    }),
    {
      state: 'approved',
      at: '2026-12-02',
      late: false,
    },
  );
  assert.deepEqual(m.youtubeView(null), { state: null, at: null, late: false });
});
