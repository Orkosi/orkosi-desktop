'use strict';

/**
 * r2-msg-phone.test.js — the pure rules of the Phone numbers screen (screens/comms/r2-msg-phone.js): a number's
 * state and what blocks it, where a channel stands, the search, the summary line, the figures of the tiles and the
 * charts (never a 0 nobody counted), and the words of a call's timeline and cost.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/comms/r2-msg-phone.js');
const money = (n) => `$${(Number(n) / 100).toFixed(2)}`;

const number = (extra = {}) => ({
  id: 1,
  phone_number: '+14155550100',
  friendly_name: null,
  country: 'US',
  number_type: 'local',
  status: 'active',
  sms_status: 'ready',
  capabilities: { sms: true, voice: true, mms: false },
  billed_by: 'credits',
  monthly_credits: 300,
  state: { key: 'active', blocker: null },
  channels: [
    { kind: 'sms', live: true, missing: null, detail: null },
    { kind: 'calls', live: true, missing: null, detail: null },
    { kind: 'whatsapp', live: false, missing: 'not_connected', detail: null },
  ],
  activity: { days: 30, calls: 4, last_call_at: '2026-12-20T10:00:00Z', texts: 11, last_text_at: '2026-12-22T09:00:00Z' },
  ...extra,
});

test('a number has one state, and the one thing that blocks it is a sentence with where it is fixed', async () => {
  const { numberState, blockerOf } = await load();
  assert.deepEqual(numberState(number()), { key: 'active', tone: 'ok', label: 'Active' });
  assert.equal(numberState({ state: { key: 'nonsense' } }).label, 'Being set up', 'an unknown key reads as being set up');
  assert.equal(blockerOf(number()), null);
  const waiting = number({
    state: { key: 'waiting_registration', blocker: { code: 'registration_required', fix: 'registration', detail: null } },
  });
  assert.deepEqual(blockerOf(waiting), {
    code: 'registration_required',
    text: 'Cannot text yet. It needs a texting registration first. Calls already work.',
    detail: null,
    fix: 'registration',
    fixLabel: 'Texting registration',
  });
  const due = number({ past_due_since: '2026-12-01', state: { key: 'payment_due', blocker: { code: 'payment_due', fix: 'credits' } } });
  assert.equal(
    blockerOf(due, { graceDays: 7, sinceWords: '1 Dec 2026' }).text,
    'The monthly price could not be paid. Add credits within 7 days of 1 Dec 2026 or the number is given back.',
  );
  assert.equal(blockerOf(due).fixLabel, 'Add credits');
  const note = number({
    state: { key: 'setting_up', blocker: { code: 'carrier_review', detail: 'The carrier asked for a utility bill.' } },
  });
  assert.equal(blockerOf(note).text, 'The carrier asked for a utility bill.', "the carrier's own note replaces the standard sentence");
  assert.equal(blockerOf(note).detail, null);
});

test('a channel of a number is live, soon, or missing something with a known fix', async () => {
  const { channelState, liveChannels, abilitiesOf, channelHome } = await load();
  const n = number();
  assert.deepEqual(
    liveChannels(n).map((c) => c.kind),
    ['sms', 'calls'],
  );
  assert.equal(channelState(n.channels[0]).label, 'Live');
  assert.deepEqual(channelState(n.channels[2]), {
    kind: 'whatsapp',
    name: 'WhatsApp',
    tone: 'muted',
    label: 'Not connected',
    fix: 'channel',
    detail: null,
  });
  assert.equal(channelState(n.channels[2], 'WhatsApp opens in January.').label, 'Soon');
  assert.equal(
    channelState({ kind: 'sms', live: false, missing: 'registration_in_review', detail: 'Two more days.' }).detail,
    'Two more days.',
  );
  assert.deepEqual(
    abilitiesOf(n).map((a) => [a.key, a.can]),
    [
      ['voice', true],
      ['sms', true],
      ['mms', false],
    ],
  );
  assert.equal(abilitiesOf(number({ sms_status: 'not_capable' }))[1].can, false);
  assert.deepEqual(channelHome('whatsapp'), { page: 'marketing-whatsapp' });
  assert.deepEqual(channelHome('rcs'), { page: 'marketing-phone', tab: 'rcs' });
  assert.equal(channelHome('sms'), null);
});

test('the search looks in the number, its country, kind, state and live channels', async () => {
  const { matchesSearch } = await load();
  const names = (c) => ({ US: 'United States' })[c] || c;
  const n = number();
  assert.ok(matchesSearch(n, '', names));
  assert.ok(matchesSearch(n, '+1 (415)', names), 'digits typed in pieces are found in the number');
  assert.ok(matchesSearch(n, 'united', names));
  assert.ok(matchesSearch(n, 'local active', names));
  assert.ok(matchesSearch(n, 'texts', names), 'a live channel is found by its word');
  assert.ok(!matchesSearch(n, 'whatsapp', names), 'a channel that is not live is not');
  assert.ok(!matchesSearch(n, '555 0199', names));
});

test('the summary line and the line about other products say what the server counted', async () => {
  const { summaryLine, otherProductsLine } = await load();
  assert.equal(
    summaryLine({ numbers: 3, active: 2, monthly_credits: 900, billed_by_carrier: 1 }, money),
    '3 numbers · 2 active · $9.00 a month from your balance · 1 billed by your carrier',
  );
  assert.equal(
    summaryLine({ numbers: 1, active: 1, monthly_credits: 0, billed_by_carrier: 1 }, money),
    '1 number · 1 active · 1 billed by your carrier',
  );
  assert.equal(summaryLine(null), '');
  assert.equal(otherProductsLine([]), '');
  assert.equal(
    otherProductsLine([
      { product_slug: 'bakery', product_name: 'The Bakery', numbers: 1 },
      { product_slug: 'gym', product_name: null, numbers: 2 },
    ]),
    '3 more numbers in this workspace belong to The Bakery and gym. Open that product to see or change them.',
  );
});

test('the figures are sums of what the server counted; what it did not count is not 0', async () => {
  const { usageOf, usageSeries, tilesOf } = await load();
  const rows = [
    number(),
    number({
      id: 2,
      phone_number: '+14155550101',
      activity: { days: 30, calls: 1, last_call_at: '2026-12-21T10:00:00Z', texts: 0, last_text_at: null },
    }),
  ];
  const usage = usageOf(rows);
  assert.deepEqual(usage, { days: 30, calls: 5, texts: 11, lastCallAt: '2026-12-21T10:00:00Z', lastTextAt: '2026-12-22T09:00:00Z' });
  assert.deepEqual(usageOf([number({ activity: undefined })]), {
    days: null,
    calls: null,
    texts: null,
    lastCallAt: null,
    lastTextAt: null,
  });
  assert.deepEqual(usageOf([number({ state: { key: 'released' } })]).calls, null, 'a number given back counts nowhere');
  const series = usageSeries(rows, 'calls', 'Calls');
  assert.deepEqual(series, [
    {
      label: 'Calls',
      points: [
        { x: '+14155550100', y: 4 },
        { x: '+14155550101', y: 1 },
      ],
    },
  ]);
  assert.deepEqual(usageSeries([number({ activity: null })], 'calls', 'Calls'), [], 'no count: no chart of zeros');
  assert.equal(
    usageSeries([number(), number({ id: 2, activity: null })], 'texts', 'Texts')[0].points[1].y,
    null,
    'a row without a count is a gap',
  );
  const tiles = tilesOf({ numbers: 2, active: 2, monthly_credits: 600, billed_by_carrier: 0 }, usage, money);
  assert.deepEqual(
    tiles.map((t) => [t.label, t.value]),
    [
      ['Numbers', '2'],
      ['Active', '2'],
      ['A month', '$6.00'],
      ['Billed by your carrier', '0'],
      ['Calls', '5'],
      ['Texts', '11'],
    ],
  );
  assert.equal(tiles[4].hint, 'In 30 days');
  const none = tilesOf({ numbers: 1, active: 1 }, usageOf([number({ activity: null })]), money);
  assert.equal(none[2].value, 'Not counted yet');
  assert.equal(none[4].value, 'Not counted yet');
  assert.equal(none[4].hint, 'In the period');
});

test("a call's timeline, its cost lines and its charge are said in words", async () => {
  const { timelineWords, costLines, chargeNote, callLength } = await load();
  assert.equal(callLength(31), '31 s');
  assert.equal(callLength(125), '2 min 5 s');
  assert.equal(
    timelineWords({ key: 'rang_in', facts: { from: '+351900000222', to: '+351210000000' } }),
    '+351900000222 called +351210000000',
  );
  assert.equal(timelineWords({ key: 'forwarded', facts: { to: '+351913000000', seconds: 65 } }), 'Forwarded to +351913000000, 1 min 5 s');
  assert.equal(timelineWords({ key: 'ended', facts: { state: 'voicemail', seconds: 31 } }), 'Ended: voicemail, 31 s');
  assert.equal(timelineWords({ key: 'transcript', facts: { status: 'pending' } }), 'The recording is being written out');
  assert.equal(timelineWords({ key: 'charged', facts: { credits: 12 } }, money), '$0.12 charged');
  assert.equal(timelineWords({ key: 'something_new' }), 'Something happened on the call');
  const lines = costLines(
    {
      lines: [
        { key: 'inbound', minutes: 2, to: null, credits_per_minute: 3, credits: 6 },
        { key: 'assistant_model', minutes: null, to: null, credits_per_minute: null, credits: 4, absorbed_credits: 2 },
      ],
    },
    money,
  );
  assert.deepEqual(lines, [
    { key: 'inbound-0', label: 'Minutes on your number', sum: '2 min at $0.03 a minute', credits: '$0.06' },
    {
      key: 'assistant_model-1',
      label: 'AI assistant: its answers and the summary',
      sum: 'the whole conversation ($0.02 more is above the price per minute and is not charged)',
      credits: '$0.04',
    },
  ]);
  assert.equal(chargeNote(null), null);
  assert.equal(
    chargeNote({ billed_by: 'carrier' }),
    'This number is in your own phone account: your carrier bills the call, nothing is charged here.',
  );
  assert.equal(chargeNote({ charge_status: null }, { ended_at: null }), 'The call is charged by the minute when it ends.');
  assert.equal(chargeNote({ charge_status: null }, { ended_at: '2026-12-22' }), null);
  assert.equal(chargeNote({ charge_status: 'unpaid' }), 'Not paid: your balance did not cover this call.');
});
