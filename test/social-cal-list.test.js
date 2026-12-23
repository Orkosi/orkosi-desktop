'use strict';

/**
 * social-cal-list.test.js — the pure rules of the Posts list and of coloured tags (screens/comms/_social-cal-list.js):
 * the moment a row shows, the approval words, the networks and failed targets of a post, what its row menu may do,
 * and the tag filter.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/comms/_social-cal-list.js');

test('a row shows when a post went out, else when it is due, else when it was written', async () => {
  const { shownTimeOf } = await load();
  assert.equal(shownTimeOf({ status: 'published', published_at: 'P', scheduled_at: 'S', created_at: 'C' }), 'P');
  assert.equal(shownTimeOf({ status: 'partial', published_at: 'P', scheduled_at: 'S' }), 'P');
  assert.equal(shownTimeOf({ status: 'scheduled', scheduled_at: 'S', created_at: 'C' }), 'S');
  assert.equal(shownTimeOf({ status: 'failed', scheduled_at: 'S', published_at: 'P' }), 'S', 'a failed post is not out: its due time');
  assert.equal(shownTimeOf({ status: 'draft', created_at: 'C' }), 'C');
  assert.equal(shownTimeOf(null), null);
});

test('a post nobody sends until it is approved says so instead of "Scheduled"', async () => {
  const { waitingStatusOf } = await load();
  assert.equal(waitingStatusOf({ status: 'scheduled', needs_approval: true, approval_status: 'pending' }), 'Waits for your approval');
  assert.equal(waitingStatusOf({ status: 'draft', needs_approval: true, approval_status: null }), 'Waits for your approval');
  assert.equal(waitingStatusOf({ status: 'scheduled', needs_approval: true, approval_status: 'changes_requested' }), 'Changes asked for');
  assert.equal(waitingStatusOf({ status: 'scheduled', needs_approval: true, approval_status: 'approved' }), null);
  assert.equal(waitingStatusOf({ status: 'scheduled', needs_approval: false }), null);
  assert.equal(waitingStatusOf({ status: 'published', needs_approval: true, approval_status: 'pending' }), null, 'already out');
});

test('the networks of a post come from its targets, else from what it was written for, once each', async () => {
  const { postNetworks, failedTargets, networksOf } = await load();
  const post = {
    platforms: ['instagram', 'x'],
    targets: [
      { platform: 'instagram', status: 'published' },
      { platform: 'instagram', status: 'failed', error: 'The picture was refused.' },
      { platform: 'x', status: 'failed' },
    ],
  };
  assert.deepEqual(postNetworks(post), ['instagram', 'x']);
  assert.deepEqual(postNetworks({ platforms: ['linkedin'], targets: [] }), ['linkedin']);
  assert.deepEqual(postNetworks({}), []);
  assert.deepEqual(failedTargets(post), [
    { platform: 'instagram', error: 'The picture was refused.' },
    { platform: 'x', error: 'failed' },
  ]);
  assert.deepEqual(failedTargets({ targets: [{ platform: 'x', status: 'published' }] }), []);
  assert.deepEqual(networksOf([post, { platforms: ['linkedin'] }, { platforms: ['x'] }]), ['instagram', 'x', 'linkedin']);
});

test('what the row menu may do, by the status of the post', async () => {
  const { rowActions } = await load();
  assert.deepEqual(rowActions({ status: 'draft' }), ['publish', 'duplicate', 'delete']);
  assert.deepEqual(rowActions({ status: 'scheduled' }), ['publish', 'cancel', 'duplicate', 'delete']);
  assert.deepEqual(rowActions({ status: 'failed' }), ['publish', 'cancel', 'duplicate', 'delete']);
  assert.deepEqual(rowActions({ status: 'partial' }), ['publish', 'duplicate', 'delete'], 'a partly published post can go out again');
  assert.deepEqual(rowActions({ status: 'cancelled' }), ['publish', 'duplicate', 'delete']);
  assert.deepEqual(rowActions({ status: 'published' }), ['duplicate', 'delete']);
  assert.deepEqual(rowActions({ status: 'publishing' }), ['duplicate'], 'left alone while it goes out');
  assert.deepEqual(rowActions({}), ['publish', 'duplicate', 'delete'], 'no status is a draft');
});

test('the filter by network and by tag, and the tags of a post', async () => {
  const { filterRows, tagsOfPost, postMatchesTags, liveTagIds, toggleId, postIdsOf, tagColorClass, TAG_COLORS } = await load();
  const rows = [
    { id: 1, platforms: ['instagram'] },
    { id: 2, platforms: ['x'] },
    { id: 3, platforms: ['instagram', 'x'] },
  ];
  const map = { 1: [10], 3: [10, 11] };
  const tags = [
    { id: 10, name: 'Beans', color: 'blue' },
    { id: 11, name: 'Terrace', color: 'green' },
  ];
  assert.deepEqual(
    filterRows(rows).map((r) => r.id),
    [1, 2, 3],
    'nothing picked passes everything',
  );
  assert.deepEqual(
    filterRows(rows, { network: 'x' }).map((r) => r.id),
    [2, 3],
  );
  assert.deepEqual(
    filterRows(rows, { tagIds: [11], map }).map((r) => r.id),
    [3],
  );
  assert.deepEqual(
    filterRows(rows, { network: 'instagram', tagIds: [10, 11], map }).map((r) => r.id),
    [1, 3],
    'any of the picked tags',
  );
  assert.deepEqual(
    tagsOfPost(3, map, tags).map((t) => t.name),
    ['Beans', 'Terrace'],
  );
  assert.deepEqual(tagsOfPost(2, map, tags), []);
  assert.deepEqual(
    tagsOfPost('1', { 1: ['10'] }, tags).map((t) => t.id),
    [10],
    'ids as strings are the same ids',
  );
  assert.equal(postMatchesTags(2, [], map), true);
  assert.equal(postMatchesTags(2, [10], map), false);
  assert.deepEqual(liveTagIds([10, 99], tags), [10], 'a tag deleted while picked leaves the filter');
  assert.deepEqual(toggleId([10], 11), [10, 11]);
  assert.deepEqual(toggleId([10, 11], '10'), [11]);
  assert.deepEqual(postIdsOf([{ id: 3 }, { id: '1' }, { id: 3 }, { id: 'x' }, { id: 0 }]), [1, 3]);
  assert.equal(tagColorClass('blue'), 'sc-tag-blue');
  assert.equal(tagColorClass('teal'), 'sc-tag-grey', 'a colour this build does not know is grey');
  assert.equal(TAG_COLORS.length, 8);
});
