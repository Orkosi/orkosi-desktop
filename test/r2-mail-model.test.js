// r2-mail-model.test.js: the figures of the e-mail dashboards are the server's fields or ratios of them, and a
// ratio with nothing under it is null, never 0.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/email/r2-mail-model.js');

test('ratio: a share of a whole, null when nothing was measured', async () => {
  const { ratio } = await load();
  assert.equal(ratio(322, 731), 322 / 731);
  assert.equal(ratio(0, 0), null);
  assert.equal(ratio(5, null), null);
  assert.equal(ratio(900, 500), 1);
});

test('monthFunnel: sent, delivered, opened, clicked; rates over delivered, or sent while nothing was delivered', async () => {
  const { monthFunnel } = await load();
  const steps = monthFunnel({ sent: 738, delivered: 731, opened: 322, clicked: 71 });
  assert.deepEqual(
    steps.map((s) => [s.id, s.value]),
    [
      ['sent', 738],
      ['delivered', 731],
      ['opened', 322],
      ['clicked', 71],
    ],
  );
  assert.equal(steps[2].rate, 322 / 731);
  assert.equal(steps[3].part, 71 / 738);
  const early = monthFunnel({ sent: 10, delivered: 0, opened: 3, clicked: 0 });
  assert.equal(early[2].rate, 0.3, 'over the sent count while no delivery was reported');
  const none = monthFunnel({});
  assert.ok(
    none.every((s) => s.part === null && s.rate === null),
    'nothing measured is not zero',
  );
});

test('campaignFunnel: starts from the recipients', async () => {
  const { campaignFunnel } = await load();
  const steps = campaignFunnel({ recipients: 240, sent: 238, delivered: 236, opened: 119, clicked: 30 });
  assert.equal(steps[0].value, 240);
  assert.equal(steps[1].rate, 238 / 240);
  assert.equal(steps[2].rate, 236 / 238);
  assert.equal(steps[4].part, 30 / 240);
});

test('audienceParts: four parts of the total', async () => {
  const { audienceParts } = await load();
  const out = audienceParts({ total: 312, subscribed: 268, unsubscribed: 12, bounced: 4, not_subscribed: 28 });
  assert.equal(out.total, 312);
  assert.deepEqual(
    out.parts.map((p) => p.value),
    [268, 28, 12, 4],
  );
  assert.equal(out.parts[0].part, 268 / 312);
  assert.equal(audienceParts({}).parts[0].part, null);
});

test('senderWords: the three modes in the website words', async () => {
  const { senderWords } = await load();
  assert.equal(senderWords(null).button, 'Add sender address');
  assert.equal(senderWords({ mode: 'none' }).tone, 'bad');
  const v = senderWords({ mode: 'verified', from: 'Harbor Cafe <hello@harborcafe.example>' });
  assert.equal(v.sentence, 'Sending as Harbor Cafe <hello@harborcafe.example>.');
  const b = senderWords({
    mode: 'on_behalf',
    from: 'Harbor via Orkosi <noreply@orkosi.app>',
    identity: { identity: 'hello@harborcafe.example' },
  });
  assert.match(b.sentence, /on your behalf .* until hello@harborcafe\.example is confirmed/);
  assert.match(senderWords({ mode: 'on_behalf', from: 'X', identity: null }).sentence, /until your address is confirmed/);
});

test('senderDay: used of daily, null without a limit', async () => {
  const { senderDay } = await load();
  assert.deepEqual(senderDay({ daily: 500, used_24h: 120, remaining: 380 }), { daily: 500, used: 120, left: 380, part: 0.24 });
  assert.equal(senderDay({}), null);
});

test('needsSender: only a read answer that says none', async () => {
  const { needsSender } = await load();
  assert.equal(needsSender(null), false);
  assert.equal(needsSender({ mode: 'on_behalf' }), false);
  assert.equal(needsSender({ mode: 'none' }), true);
});

test('campaign cells: credits, sent, when, the pause line', async () => {
  const { campaignCredits, campaignSent, campaignWhen, pauseLine, anyMoving } = await load();
  assert.equal(campaignCredits({ status: 'draft', estimated_credits: 12 }), null);
  assert.equal(campaignCredits({ status: 'sent', charged_credits: 24, estimated_credits: 30 }), 24);
  assert.equal(campaignCredits({ status: 'scheduled', charged_credits: 0, estimated_credits: 30 }), 30);
  assert.equal(campaignCredits({ status: 'sending', charged_credits: 0, estimated_credits: 0 }), null);
  assert.equal(campaignSent({ status: 'draft' }), null);
  assert.deepEqual(campaignSent({ status: 'sent', sent_count: 238, recipients_total: 240 }), { sent: 238, of: 240 });
  assert.deepEqual(campaignWhen({ status: 'scheduled', scheduled_at: 'S', updated_at: 'U' }), { kind: 'leaves', at: 'S' });
  assert.deepEqual(campaignWhen({ status: 'sent', completed_at: 'C', started_at: 'B' }), { kind: 'finished', at: 'C' });
  assert.deepEqual(campaignWhen({ status: 'draft', updated_at: 'U' }), { kind: 'changed', at: 'U' });
  assert.equal(pauseLine({ status: 'paused', pause_reason: 'daily_limit' }), 'Continues by itself.');
  assert.equal(pauseLine({ status: 'paused', pause_reason: 'bounce_rate' }), 'Needs your attention.');
  assert.equal(pauseLine({ status: 'sent' }), null);
  assert.equal(anyMoving([{ status: 'sent' }, { status: 'paused' }]), true);
  assert.equal(anyMoving([{ status: 'draft' }]), false);
});

test('outcomeOf: the strongest word first', async () => {
  const { outcomeOf, OUTCOME } = await load();
  assert.equal(outcomeOf({ status: 'sent', delivered_at: 'd', opened_at: 'o', clicked_at: 'c' }), 'clicked');
  assert.equal(outcomeOf({ status: 'sent', delivered_at: 'd', opened_at: 'o' }), 'opened');
  assert.equal(outcomeOf({ status: 'sent', delivered_at: 'd', bounced_at: 'b' }), 'bounced');
  assert.equal(outcomeOf({ status: 'sent', complained_at: 'x', clicked_at: 'c' }), 'complained');
  assert.equal(outcomeOf({ status: 'queued' }), 'queued');
  assert.equal(OUTCOME.complained[0], 'Reported as spam');
});

test('leftOutSentence and returnRates', async () => {
  const { leftOutSentence, returnRates } = await load();
  assert.equal(leftOutSentence({ counts: {} }), null);
  assert.equal(
    leftOutSentence({ held_back: 3, counts: { skipped: 1, unknown: 0 } }),
    '3 held back before the send (address not checked, or risky) · 1 skipped (no longer in your contacts when their turn came)',
  );
  const rates = returnRates({
    counts: { sent: 238, bounced: 2, complained: 0, unsubscribed: 1 },
    rates: { bounce_pct: 0.8, complaint_pct: 0, unsubscribe_pct: 0.4 },
  });
  assert.deepEqual(
    rates.map((r) => [r.id, r.count, r.pct, r.tone]),
    [
      ['bounced', 2, 0.8, 'warn'],
      ['complained', 0, 0, undefined],
      ['unsubscribed', 1, 0.4, 'muted'],
    ],
  );
  assert.equal(returnRates({ counts: { sent: 0 }, rates: {} })[0].pct, null, 'nothing sent: no rate');
});

test('listChip and paperWords', async () => {
  const { listChip, paperWords } = await load();
  assert.equal(listChip({ subscribed_count: 2, member_count: 3 }), '2 of 3');
  assert.equal(paperWords('  Hello   there \n new line '), 'Hello there new line');
  const long = paperWords('word '.repeat(100), 60);
  assert.ok(long.length <= 61 && long.endsWith('…'));
});
