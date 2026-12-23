'use strict';

/**
 * r2-send-model.test.js — the pure part of the sending side of E-mail (screens/email/_r2-send-model.js): the words
 * of a managed DNS record, which groups are shown, the count tiles of the send log, what is said of a figure the
 * server did not count, and the two ratios of Prospects.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/email/_r2-send-model.js');

test('a managed record is said by its purpose and its state, with the reason the server gave', async () => {
  const { managedRecord, managedWords, hasConflict } = await load();
  assert.deepEqual(managedRecord({ purpose: 'dkim', type: 'CNAME', name: 'k1._domainkey.a.example', value: 'x', state: 'published' }), {
    purpose: 'Signature',
    type: 'CNAME',
    name: 'k1._domainkey.a.example',
    value: 'x',
    state: 'Published',
    tone: 'ok',
    reason: null,
  });
  assert.equal(managedRecord({ purpose: 'spf', state: 'conflict', reason: 'Two SPF records.' }).state, 'Needs you');
  assert.equal(managedRecord({ purpose: 'spf', state: 'conflict', reason: 'Two SPF records.' }).reason, 'Two SPF records.');
  assert.equal(managedRecord({ purpose: 'dmarc', state: 'existing' }).state, 'Yours, kept');
  assert.equal(managedRecord({ purpose: 'mail_from_mx', state: 'pending' }).purpose, 'Bounce address');
  assert.equal(managedRecord({ purpose: 'odd', state: 'odd' }).state, 'odd');
  assert.equal(managedRecord({}).state, 'Not checked');

  const done = { from_email: 'hello@a.example', dns_complete: true, status: 'verified', managed_dns: [{ state: 'published' }] };
  assert.equal(hasConflict(done), false);
  assert.deepEqual(managedWords(done), {
    title: 'We published the records for you',
    tone: 'ok',
    sentence: 'a.example was bought here, so its DNS records for e-mail are already in place. There is nothing to copy.',
  });
  const conflict = { ...done, status: 'pending', managed_dns: [{ state: 'published' }, { state: 'conflict' }] };
  assert.equal(hasConflict(conflict), true);
  assert.match(managedWords(conflict).sentence, /One record below still needs you/);
  assert.equal(managedWords(conflict).tone, 'warn');
  assert.equal(managedWords({ dns_complete: false }).title, 'Some records are not in place yet');
  assert.equal(managedWords({ dns_complete: false }).tone, 'bad');
});

test('the groups shown: none once the request expired, the server groups, or a flat list as one Signature group', async () => {
  const { groupsOf, groupBadge } = await load();
  assert.deepEqual(groupsOf(null), []);
  assert.deepEqual(groupsOf({ verify_state: 'expired', dns_groups: [{ key: 'signature', records: [{}] }] }), []);
  const groups = [{ key: 'signature', records: [{ found: true }, { found: false }] }];
  assert.equal(groupsOf({ dns_groups: groups }), groups);
  assert.equal(groupsOf({ dns_records: [{ type: 'CNAME' }] })[0].key, 'signature');
  assert.deepEqual(groupBadge(groups[0]), { words: '1 of 2 found', tone: 'warn' });
  assert.deepEqual(groupBadge({ records: [{ found: true }] }), { words: '1 of 1 found', tone: 'ok' });
  // a group with nothing to publish (the return path in use, an existing policy) has no "0 of 0": its note speaks
  assert.equal(groupBadge({ records: [], note: 'Your policy is kept.' }), null);
});

test('the state of a sender and the words of a check', async () => {
  const { senderState, checkWords } = await load();
  assert.deepEqual(senderState(null), ['Not set', 'muted']);
  assert.deepEqual(senderState({ verify_state: 'verified' }), ['Verified', 'ok']);
  assert.deepEqual(senderState({ free_mail: true, verify_state: 'pending' }), ['On your behalf', 'warn']);
  assert.deepEqual(senderState({ last_error_code: 'SENDER_DOMAIN_TAKEN', status: 'failed' }), ['On your behalf', 'warn']);
  assert.deepEqual(senderState({ status: 'pending' }), ['Not verified yet', 'warn']);
  assert.equal(checkWords({ status: 'verified' }), 'The domain is verified.');
  assert.equal(checkWords({ last_error_code: 'SENDER_DOMAIN_TAKEN' }), 'Another workspace still holds this domain.');
  assert.match(checkWords({ verify_state: 'expired' }), /expired/);
  assert.match(checkWords({ status: 'pending' }), /not found yet/);
});

test('the count tiles of the send log count what the rows say, and are absent until there is a row', async () => {
  const { sendTiles, mailCount } = await load();
  assert.equal(sendTiles([]), null);
  assert.equal(sendTiles(undefined), null);
  const tiles = sendTiles([{ status: 'sent' }, { status: 'delivered' }, { status: 'bounced' }, { status: 'failed' }, { status: 'queued' }]);
  assert.deepEqual(
    tiles.map((t) => [t.label, t.value, t.tone]),
    [
      ['Sent', 5, undefined],
      ['Delivered', 1, 'ok'],
      ['Bounced', 1, 'bad'],
      ['Failed', 1, 'bad'],
    ],
  );
  assert.deepEqual(
    sendTiles([{ status: 'sent' }]).map((t) => t.tone),
    [undefined, undefined, undefined, undefined],
  );
  assert.equal(mailCount(1), '1 e-mail');
  assert.equal(mailCount(4), '4 e-mails');
});

test('a limit the server did not count is said, never a 0', async () => {
  const { allowanceWords } = await load();
  const shared = allowanceWords({ sending_mode: 'shared_domain', daily_send_limit: 500, sends_today: 12 });
  assert.equal(shared.limit, '500 recipients in 24 hours, for the whole workspace');
  assert.equal(shared.sent, '12');
  assert.deepEqual(shared.meter, { value: 12, of: 500 });
  const own = allowanceWords({ sending_mode: 'own_provider', daily_send_limit: null, sends_today: null });
  assert.equal(own.limit, 'Set by your provider');
  assert.equal(own.sent, 'Counted by your provider');
  assert.equal(own.meter, null);
  const none = allowanceWords({ sending_mode: 'shared_domain', daily_send_limit: null, sends_today: null });
  assert.equal(none.limit, 'Not available right now');
  assert.equal(none.sent, 'Not counted yet');
  // a count of zero that was counted is a zero
  assert.equal(allowanceWords({ sending_mode: 'shared_domain', daily_send_limit: 500, sends_today: 0 }).sent, '0');
});

test('the two ratios of Prospects are null when the server did not answer both sides', async () => {
  const { replyRate, mailboxShare } = await load();
  assert.equal(replyRate({ enrolled: 40, replied: 6 }), 15);
  assert.equal(replyRate({ enrolled: 0, replied: 0 }), null);
  assert.equal(replyRate({ replied: 3 }), null);
  assert.equal(replyRate(null), null);
  assert.deepEqual(mailboxShare({ sent_today: 12 }, { max_daily_per_mailbox: 50 }), { value: 12, of: 50 });
  assert.equal(mailboxShare({ sent_today: 12 }, {}), null);
  assert.equal(mailboxShare({}, { max_daily_per_mailbox: 50 }), null);
});

test('the one word of the workspace provider follows the website rule', async () => {
  const { providerState } = await load();
  assert.equal(providerState(null).status, 'orkosi');
  assert.equal(providerState({ enabled: false, last_test_ok: true }).status, 'paused');
  assert.equal(providerState({ enabled: true, last_test_ok: false }).status, 'failed');
  assert.equal(providerState({ enabled: true, last_test_ok: true }).status, 'active');
  assert.equal(providerState({ enabled: true, verified_at: '2026-12-01T00:00:00Z' }).status, 'active');
  assert.deepEqual(providerState({ enabled: true }), { words: 'Saved, send a test to verify', tone: 'warn', status: 'saved' });
});
