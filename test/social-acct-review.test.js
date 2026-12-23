'use strict';

/**
 * social-acct-review.test.js — the words of the Social › Accounts tab (screens/comms/_social-review.js): which
 * network is soon and what it says, what an account still has to choose, the kind and name of an account, what the
 * settings dialog sends, and the picker after a login.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/comms/_social-review.js');

test('a network under review is soon, says its own sentence, and closes the Connect button', async () => {
  const m = await model();
  const threads = { id: 'threads', label: 'Threads', awaiting_review: true, soon_reason: 'Meta is reviewing it.' };
  const linkedin = {
    id: 'linkedin',
    label: 'LinkedIn',
    connect: {
      accounts: [
        { id: 'member', label: 'Profile' },
        { id: 'organization', label: 'Company page', awaiting_review: true },
      ],
    },
  };
  assert.equal(m.networkSoon(threads), true);
  assert.equal(m.networkSoon(linkedin), false, 'one open kind keeps the network open');
  assert.equal(m.rowReviewNote(threads), 'Meta is reviewing it.');
  assert.equal(m.rowReviewNote({ ...threads, soon_reason: null }), 'Threads has not finished approving this connection yet.');
  assert.equal(m.rowReviewNote(linkedin), 'company pages: waiting for LinkedIn to approve');
  assert.equal(m.rowReviewNote({ id: 'x', label: 'X' }), null);
  assert.equal(m.closedToConnect(threads), true);
  assert.equal(m.closedToConnect({ id: 'x', configured: false }), true);
  assert.equal(m.closedToConnect({ id: 'x', configured: true }), false);
  assert.match(m.reviewNotice([threads], 'Orkosi'), /^Threads is marked Soon\. It waits on its own approval of Orkosi/);
  assert.match(m.reviewNotice([threads, linkedin]), /Threads and LinkedIn \(company pages\) are marked Soon/);
  assert.equal(m.reviewNotice([{ id: 'x', label: 'X' }]), null);
  assert.deepEqual(
    m.loginKinds(linkedin).map((k) => k.id),
    ['member'],
  );
});

test('an account says what it still needs, its kind and its name', async () => {
  const m = await model();
  assert.equal(m.accountNeedsSetup({ platform: 'pinterest', metadata: {} }), 'Choose the board Pins go to');
  assert.equal(m.accountNeedsSetup({ platform: 'pinterest', metadata: { board_id: '7' } }), null);
  assert.equal(m.accountNeedsSetup({ platform: 'x' }), null);
  assert.equal(m.hasSettings('youtube'), true);
  assert.equal(m.hasSettings('x'), false);
  assert.equal(m.kindOf({ metadata: { kind: 'organization' } }), 'Company page');
  assert.equal(m.kindOf({ metadata: {} }), null);
  assert.equal(m.accountName({ handle: 'shop' }), '@shop');
  assert.equal(m.accountName({ handle: '@shop' }), '@shop');
  assert.equal(m.accountName({ display_name: 'The Shop' }), 'The Shop');
  assert.equal(m.accountName({ id: 4 }), 'Account 4');
  assert.equal(
    m.accountMetricsUnsupported({ platform: 'linkedin', external_id: 'urn:li:person:1' }),
    'LinkedIn exposes no analytics for member profiles (organisation pages only).',
  );
  assert.equal(m.accountMetricsUnsupported({ platform: 'linkedin', external_id: 'urn:li:organization:1' }), null);
  assert.equal(
    m.accountMetricsUnsupported({ platform: 'telegram' }, { telegram: { label: 'Telegram', metrics: { account: false, post: false } } }),
    'Telegram exposes no analytics; publishing works.',
  );
});

test('the settings dialog sends only what changed, never an emptied value', async () => {
  const m = await model();
  const settings = [
    { key: 'board_id', value: '1' },
    { key: 'privacy', value: 'public' },
    { key: 'language', value: null },
  ];
  assert.deepEqual(m.changedSettings(settings, { board_id: '2', privacy: 'public', language: '' }), { board_id: '2' });
  assert.deepEqual(m.changedSettings(settings, { board_id: '1', privacy: 'private', language: 'pt' }), {
    privacy: 'private',
    language: 'pt',
  });
});

test('the picker ticks every choice but on Reddit, and says what each choice is', async () => {
  const m = await model();
  const choices = [
    { id: 1, kind: 'page', name: 'Harbor Cafe', username: 'harborcafe', followers_count: 340 },
    { id: 2, kind: 'community', name: 'r/coffee', followers_count: 9000, metadata: { role: 'moderator' } },
  ];
  assert.deepEqual(m.pickerDefaults('facebook', choices), ['1', '2']);
  assert.deepEqual(m.pickerDefaults('reddit', choices), []);
  assert.equal(m.choiceLine(choices[0]), 'Page · @harborcafe · 340 followers');
  assert.equal(
    m.choiceLine(choices[1], (n) => n.toLocaleString('en-US')),
    'Community · 9,000 members · you moderate it',
  );
  assert.equal(m.choiceLine({ id: 3, kind: 'member' }), 'Personal profile');
  assert.equal(m.linkSettled('opened'), false);
  assert.equal(m.linkSettled('completed'), true);
  assert.equal(m.linkSettled('expired'), true);
});
