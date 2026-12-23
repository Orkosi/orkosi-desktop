'use strict';

/**
 * r2-inbox-model.test.js — the pure rules of the conversation screens (screens/comms/r2-inbox-model.js): the channel
 * bar of the inbox (order, connected, counts, audiences), the words of a conversation, a chat's small words and the
 * knowledge base's figures. Every figure is a field of the server's answer or a count of such fields.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/comms/r2-inbox-model.js');

const catalogue = [
  { id: 'instagram', source: 'social', audience: 'client' },
  { id: 'google_business', source: 'social', audience: 'client' },
  { id: 'sms', source: 'channel', audience: 'client' },
  { id: 'slack', source: 'channel', audience: 'team', soon: true, soon_reason: 'Slack is being finished.' },
  { id: 'whatsapp', source: 'channel', audience: 'client' },
];
const channels = {
  accounts: [{ id: 11, platform: 'instagram', handle: 'harborcafe', display_name: 'Harbor Cafe', status: 'active', inbox_error: null }],
  channels: [
    { id: 62, kind: 'sms', address: '+351 210 000 000', display_name: 'Counter', status: 'active', last_error: null },
    { id: 63, kind: 'whatsapp', address: '+351 210 000 001', status: 'disconnected', last_error: 'Token expired' },
  ],
};
const overview = {
  channels: [
    { channel: 'instagram', audience: 'client', threads: 3, open_threads: 2, unread_threads: 1, unread_messages: 1 },
    { channel: 'sms', audience: 'client', threads: 1, open_threads: 1, unread_threads: 0, unread_messages: 0 },
    { channel: 'whatsapp', audience: 'client', threads: 2, open_threads: 1, unread_threads: 2, unread_messages: 5 },
  ],
  audiences: {
    client: { threads: 6, open_threads: 4, unread_threads: 3, unread_messages: 6, channels: 4 },
    team: { threads: 0, open_threads: 0, unread_threads: 0, unread_messages: 0, channels: 1 },
  },
};
const names = { instagram: 'Instagram', google_business: 'Google Business', sms: 'Text message', slack: 'Slack', whatsapp: 'WhatsApp' };
const nameOf = (id) => names[id] || id;

test('the channel bar: connected first and the busiest at the top, the counts the server gave, a disconnected sender does not connect', async () => {
  const m = await load();
  const senders = m.sendersOf(channels);
  assert.equal(senders.length, 3);
  assert.deepEqual(
    senders.map((s) => [s.channel, s.status, s.name]),
    [
      ['instagram', 'active', 'Harbor Cafe'],
      ['sms', 'active', 'Counter'],
      ['whatsapp', 'disconnected', '+351 210 000 001'],
    ],
  );
  const entries = m.channelEntries({ catalogue, senders, overview, nameOf });
  assert.deepEqual(
    entries.map((e) => e.id),
    ['instagram', 'sms', 'whatsapp', 'google_business', 'slack'],
  );
  const ig = entries[0];
  assert.equal(ig.connected, true);
  assert.equal(ig.unread, 1);
  assert.equal(ig.threads, 3);
  assert.equal(ig.name, 'Instagram');
  // WhatsApp's only sender is disconnected: not connected, yet its conversations still count
  const wa = entries.find((e) => e.id === 'whatsapp');
  assert.equal(wa.connected, false);
  assert.equal(wa.unread, 2);
  const slack = entries.find((e) => e.id === 'slack');
  assert.equal(slack.audience, 'team');
  assert.equal(slack.soon, true);
  assert.equal(slack.soonReason, 'Slack is being finished.');
  assert.equal(m.connectedLine(entries), '2 of 5 channels connected.');
  assert.equal(m.connectedLine([]), 'No channel can be connected yet.');
  assert.match(m.connectedLine(entries.map((e) => ({ ...e, connected: false }))), /^None of the 5 channels is connected yet/);
});

test('audiences: the unread per audience, the channels of one, the filter after a change', async () => {
  const m = await load();
  assert.deepEqual(m.audienceUnread(overview), { all: 3, client: 3, team: 0 });
  assert.deepEqual(m.audienceUnread(null), { all: 0, client: 0, team: 0 });
  const entries = m.channelEntries({ catalogue, senders: m.sendersOf(channels), overview, nameOf });
  assert.deepEqual(
    m.entriesOf(entries, 'team').map((e) => e.id),
    ['slack'],
  );
  assert.equal(m.entriesOf(entries, 'all').length, 5);
  assert.equal(m.cleanAudience('nonsense'), 'all');
  assert.equal(m.channelAfterAudience(entries, 'team', 'instagram'), '');
  assert.equal(m.channelAfterAudience(entries, 'client', 'instagram'), 'instagram');
  assert.equal(m.channelAfterAudience(entries, 'team', ''), '');
});

test('where a channel is connected', async () => {
  const m = await load();
  assert.deepEqual(m.connectTarget({ id: 'instagram', source: 'social' }), { page: 'social', params: { tab: 'accounts' } });
  assert.equal(m.connectTarget({ id: 'sms', source: 'channel' }).page, 'marketing-phone');
  assert.equal(m.connectTarget({ id: 'whatsapp', source: 'channel' }).page, 'marketing-whatsapp');
  assert.equal(m.connectTarget({ id: 'imessage', source: 'channel' }).page, 'marketing-imessage');
  assert.deepEqual(m.connectTarget({ id: 'telegram', source: 'channel' }), { page: 'marketing-inbox', params: { tab: 'channels' } });
});

test('a conversation: its title, its kind in words, the unread of every kind, who wrote, the stars', async () => {
  const m = await load();
  assert.equal(m.threadTitle({ contact_name: 'Rosa Lima' }), 'Rosa Lima');
  assert.equal(m.threadTitle({ contact: { display_name: 'Rosa' } }), 'Rosa');
  assert.equal(m.threadTitle({ kind: 'comment', channel: 'instagram' }, nameOf), 'Post on Instagram');
  assert.equal(m.threadTitle({ kind: 'review', channel: 'google_business' }, nameOf), 'Review on Google Business');
  assert.equal(m.threadTitle({ kind: 'dm', channel: 'sms' }, nameOf), 'Someone on Text message');
  assert.equal(m.kindNoun('dm'), 'Private messages');
  assert.equal(m.kindNoun('comment'), 'Comments on a post');
  assert.equal(m.kindNoun('review'), 'Review');
  assert.equal(m.kindNoun('dm', { context: { group: true, participants: ['Ana', 'Rui'] } }), 'Group conversation');
  assert.deepEqual(m.groupMembers({ context: { group: true, participants: ['Ana', 7] } }), ['Ana', '7']);
  assert.equal(m.groupMembers({ context: { rating: 5 } }), null);
  assert.equal(m.unreadTotal({ dm: { unread_threads: 2 }, comment: { unread_threads: 1 }, review: {} }), 3);
  assert.equal(m.unreadTotal(undefined), 0);
  assert.equal(m.contactReach({ phone: '+351 900', email: 'a@b.test' }), '+351 900 · a@b.test');
  assert.equal(m.contactReach(null), '');
  assert.equal(m.ratingOf({ metadata: { rating: 4 } }), 4);
  assert.equal(m.ratingOf({}, { context: { rating: '5' } }), 5);
  assert.equal(m.ratingOf({ metadata: { rating: 9 } }), null);
  assert.equal(m.ratingOf({}, {}), null);
  assert.equal(m.authorOf({ direction: 'inbound', author_name: 'Peter' }), 'Peter');
  assert.equal(m.authorOf({ direction: 'inbound' }), 'Someone');
  assert.equal(m.authorOf({ direction: 'outbound', automation_id: 3 }), 'Sent by a rule');
  assert.equal(m.authorOf({ direction: 'outbound', broadcast_id: 3 }), 'Sent as a broadcast');
  assert.equal(m.authorOf({ direction: 'outbound', agent_id: 2 }), 'Your AI assistant');
  assert.equal(m.authorOf({ direction: 'outbound' }), 'You');
});

test("a chat's small words, who has it, the AI's sources", async () => {
  const m = await load();
  assert.deepEqual(m.chatMeta({ assignee_name: 'Ana', handled_by: 'ai', source: 'help_button', status: 'snoozed' }), [
    '→ Ana',
    'AI',
    'Help button',
    'Snoozed',
  ]);
  assert.deepEqual(m.chatMeta({ status: 'open', source: 'chat' }), []);
  assert.deepEqual(m.chatHandling({ handled_by: 'ai' }), { label: 'AI handled', tone: 'info' });
  assert.deepEqual(m.chatHandling({ handled_by: 'owner', ai_handoff_at: '2026-12-01T10:00:00Z' }), {
    label: 'AI passed it to you',
    tone: 'warn',
  });
  assert.deepEqual(m.chatHandling({ handled_by: 'owner' }), { label: 'Your team', tone: 'muted' });
  assert.equal(m.sourcesLine([{ title: 'Dogs', slug: 'dogs' }, 'Hours']), 'Sources: Dogs, Hours');
  assert.equal(m.sourcesLine([]), '');
  assert.equal(m.sourcesLine(null), '');
});

test('the knowledge base: how many are published, what readers said, ids as numbers or strings', async () => {
  const m = await load();
  assert.equal(m.publishedLine([{ published: true }, { published: false }, { published: true }]), '2 of 3 published');
  assert.equal(m.publishedLine([]), '0 of 0 published');
  assert.equal(m.helpfulWords({ helpful_yes: 9, helpful_no: 1 }), '9 found it helpful · 1 did not');
  assert.equal(m.helpfulWords({ helpful_yes: 0, helpful_no: 0 }), null);
  assert.equal(m.helpfulWords({}), null);
  assert.equal(m.sameId(7, '7'), true);
  assert.equal(m.sameId('a1', 'a1'), true);
  assert.equal(m.sameId(null, null), false);
  assert.equal(m.sameId(7, 8), false);
});

test('the reply box: free, by hand, a template only, or blocked with its reason and the way out', async () => {
  const m = await load();
  const nameOf = (id) => ({ instagram: 'Instagram', whatsapp: 'WhatsApp' })[id] || id;
  const caps = { can_send: true, attachments: true, window_hours: 24, templates: false, human_agent_hours: 168 };
  assert.equal(m.replyBoxState({}).mode, 'blocked');
  const free = m.replyBoxState({ thread: { kind: 'dm', channel: 'instagram', window_open: true }, capabilities: caps, nameOf });
  assert.deepEqual(free, {
    mode: 'reply',
    reason: null,
    attachments: true,
    placeholder: 'Write a reply',
    fix: null,
    canUseTemplate: false,
  });
  assert.equal(
    m.replyBoxState({ thread: { kind: 'review', channel: 'instagram' }, capabilities: caps }).placeholder,
    'Write a public reply to this review',
  );
  const off = m.replyBoxState({ thread: { kind: 'dm', channel: 'instagram', can_reply: false }, capabilities: caps, nameOf });
  assert.equal(off.mode, 'blocked');
  assert.match(off.reason, /answering on Instagram is not available yet/);
  const stale = m.replyBoxState({
    thread: { kind: 'dm', channel: 'instagram' },
    capabilities: caps,
    sender: { source: 'account', status: 'disconnected' },
    nameOf,
  });
  assert.equal(stale.fix, 'reconnect');
  assert.match(stale.reason, /needs reconnecting/);
  const dead = m.replyBoxState({
    thread: { kind: 'dm', channel: 'whatsapp' },
    capabilities: caps,
    sender: { source: 'channel', status: 'inactive' },
  });
  assert.equal(dead.fix, null);
  assert.match(dead.reason, /number is not active/);
  const no = m.replyBoxState({
    thread: { kind: 'dm', channel: 'whatsapp', contact: { opted_out_channels: ['whatsapp'] } },
    capabilities: caps,
    nameOf,
  });
  assert.equal(no.fix, 'contact');
  assert.match(no.reason, /asked not to be contacted on WhatsApp/);
  const tpl = m.replyBoxState({
    thread: { kind: 'dm', channel: 'whatsapp', window_open: false },
    capabilities: { ...caps, templates: true },
    nameOf,
  });
  assert.equal(tpl.mode, 'template');
  assert.match(tpl.reason, /more than 24 hours ago\. WhatsApp only lets you send an approved template now/);
  const hand = m.replyBoxState({
    thread: { kind: 'dm', channel: 'instagram', window_open: false, human_agent_open: true },
    capabilities: caps,
    nameOf,
  });
  assert.equal(hand.mode, 'reply');
  assert.equal(hand.asPerson, true);
  assert.match(hand.reason, /up to 7 days/);
  const late = m.replyBoxState({ thread: { kind: 'dm', channel: 'instagram', window_open: false }, capabilities: caps, nameOf });
  assert.equal(late.mode, 'blocked');
  assert.match(late.reason, /when they write to you again/);
  const senders = [
    { source: 'account', id: 11, channel: 'instagram', status: 'active' },
    { source: 'channel', id: 62, channel: 'sms', status: 'active' },
  ];
  assert.equal(m.senderOfThread(senders, { account_id: '11' }).id, 11);
  assert.equal(m.senderOfThread(senders, { channel_id: 62 }).id, 62);
  assert.equal(m.senderOfThread(senders, { account_id: 99 }), null);
});
