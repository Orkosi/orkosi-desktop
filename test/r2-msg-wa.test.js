'use strict';

/**
 * r2-msg-wa.test.js — the pure rules of the WhatsApp screens (screens/comms/r2-msg-wa.js): a template as the phone
 * shows it, Meta's quality and daily limit in words, the review of a name, where the events go, the footer.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/comms/r2-msg-wa.js');

test('a template is drawn as the message a phone shows, with the samples in place of the values', async () => {
  const { previewOf, fill } = await load();
  assert.equal(fill('Hello {{1}}, see you {{ 2 }}', ['Ana', 'Friday']), 'Hello Ana, see you Friday');
  assert.equal(fill('Hello {{1}}', []), 'Hello {{1}}', 'a value without a sample stays as written');
  const p = previewOf(
    {
      header: { format: 'text', text: 'Hi {{1}}', sample: 'Ana' },
      body: { text: 'Your table for {{1}} is ready on {{2}}.', samples: ['two', 'Friday'] },
      footer: { text: ' Harbor Cafe ' },
      buttons: [
        { type: 'quick_reply', text: 'Thanks' },
        { type: 'url', text: '' },
        { type: 'copy_code', text: 'whatever' },
      ],
    },
    'utility',
  );
  assert.deepEqual(p, {
    header: { format: 'text', text: 'Hi Ana' },
    body: 'Your table for two is ready on Friday.',
    footer: 'Harbor Cafe',
    buttons: [
      { type: 'quick_reply', text: 'Thanks' },
      { type: 'url', text: 'Visit a website' },
      { type: 'copy_code', text: 'Copy offer code' },
    ],
  });
  assert.deepEqual(previewOf({ header: { format: 'image', media_name: 'menu.jpg' }, body: { text: 'Look' } }, 'marketing').header, {
    format: 'image',
    name: 'menu.jpg',
  });
  assert.equal(previewOf({ header: { format: 'none' }, body: { text: '' } }, 'marketing').header, null);
  assert.equal(previewOf(null, 'marketing').body, '');
  const code = previewOf(
    { auth: { add_security_recommendation: true, code_expiration_minutes: '5', otp_type: 'one_tap' } },
    'authentication',
  );
  assert.equal(code.body, '123456 is your verification code. For your security, do not share this code.');
  assert.equal(code.footer, 'This code expires in 5 minutes.');
  assert.deepEqual(code.buttons, [{ type: 'copy_code', text: 'Autofill' }]);
  assert.equal(previewOf({ auth: { add_security_recommendation: false } }, 'authentication').body, '123456 is your verification code.');
});

test("Meta's quality, daily limit, name review and events are said in words, or not at all", async () => {
  const { qualityOf, limitOf, stateDetail, nameStateOf, accountEventsOf } = await load();
  assert.equal(qualityOf('GREEN').label, 'High');
  assert.equal(qualityOf('red').tone, 'bad');
  assert.equal(qualityOf(null), null, 'not rated is not low');
  assert.equal(limitOf('TIER_1K'), `${(1000).toLocaleString()} people a day`);
  assert.equal(limitOf('TIER_UNLIMITED'), 'No daily limit');
  assert.equal(limitOf(''), null);
  assert.equal(stateDetail({ state: 'live', state_reason: 'x' }), null);
  assert.equal(
    stateDetail({ state: 'restricted', quality_rating: 'YELLOW', messaging_limit_tier: 'TIER_250' }),
    'Quality medium, 250 people a day',
  );
  assert.equal(stateDetail({ state: 'connecting', state_reason: 'Meta is checking the number.' }), 'Meta is checking the number.');
  assert.equal(stateDetail({ sandbox: true, state: 'unavailable', state_reason: 'Soon.' }), 'Soon.');
  assert.equal(stateDetail({ sandbox: true, state: 'live' }), null);
  assert.equal(nameStateOf('PENDING_REVIEW').label, 'In review at Meta');
  assert.equal(nameStateOf(undefined), null);
  assert.equal(accountEventsOf('here').label, 'Arriving here');
  assert.equal(accountEventsOf('nonsense'), null);
});

test('the footer under the templates says how many and when they were last read from Meta', async () => {
  const { templatesFooter } = await load();
  assert.equal(templatesFooter(1, null), '1 template. Not read from Meta yet.');
  assert.equal(
    templatesFooter(3, '2026-12-22', (d) => `day ${d}`),
    '3 templates. Last read from Meta on day 2026-12-22.',
  );
});

test('the senders list narrows on the search, the type and the state', async () => {
  const { senderMatches } = await load();
  const s = {
    name: 'Harbor Cafe',
    number: '+351210000000',
    subline: 'Business number',
    account_id: '20777',
    sandbox: false,
    state: 'live',
  };
  assert.ok(senderMatches(s, {}));
  assert.ok(senderMatches(s, { q: 'harbor 2077' }));
  assert.ok(!senderMatches(s, { q: 'bakery' }));
  assert.ok(senderMatches(s, { type: 'business' }));
  assert.ok(!senderMatches(s, { type: 'sandbox' }));
  assert.ok(senderMatches({ ...s, sandbox: true }, { type: 'sandbox' }));
  assert.ok(senderMatches(s, { state: 'live' }));
  assert.ok(!senderMatches(s, { state: 'restricted' }));
});
