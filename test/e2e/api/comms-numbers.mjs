/**
 * api/comms-numbers.mjs — the numbers of the business: phone numbers and calls (with the registrations a country asks
 * for), WhatsApp and iMessage. Shapes read from backend/routes/marketing/{telephony*,whatsapp*,imessage*}.js and from
 * the fixtures of the website's own tests; the options of the US texting form are the server's own list, cut short.
 */
import fs from 'node:fs';
import path from 'node:path';
import { refuse } from './index.mjs';
import { crud, nextId, one, page, PIXEL } from './comms.mjs';

const P = '/marketing/telephony';
const W = '/marketing/whatsapp';
const I = '/marketing/imessage';
const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
const ahead = (days) => new Date(Date.now() + days * 86400000).toISOString();
const US_TEXTS = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'comms-us-texts.json'), 'utf8'));

const chip = (kind, state, missing = null) => ({ kind, live: state === 'live', state, missing, detail: null, channel_id: null });
const number = (id, phone, country, extra = {}) => ({
  id,
  phone_number: phone,
  friendly_name: null,
  country,
  number_type: 'local',
  capabilities: { sms: true, voice: true, mms: false },
  status: 'active',
  sms_status: 'ready',
  managed: true,
  imported: false,
  channel_id: null,
  routing: { mode: 'voicemail', transcribe: true },
  monthly_credits: 300,
  renews_at: ahead(20),
  last_error: null,
  carrier: 'twilio',
  billed_by: 'credits',
  state: { key: 'active', blocker: null },
  channels: [chip('sms', 'live'), chip('calls', 'live'), chip('whatsapp', 'not_connected', 'not_connected')],
  registration: null,
  activity: { days: 30, calls: 4, last_call_at: ago(20), texts: 11, last_text_at: ago(3) },
  released_at: null,
  ...extra,
});
const call = (id, extra) => ({
  id,
  number_id: 1,
  number_phone: '+351210000000',
  direction: 'inbound',
  from: '+351900000222',
  to: '+351210000000',
  party: '+351900000222',
  contact_id: null,
  contact_name: 'Marta Reis',
  status: 'completed',
  outcome: 'answered',
  state: 'answered',
  duration_seconds: 125,
  has_recording: false,
  recording_deleted_at: null,
  transcript: null,
  transcript_status: null,
  charged_credits: 12,
  started_at: ago(20),
  ended_at: ago(19.9),
  ...extra,
});
const kind = (type, monthly, extra = {}) => ({
  type,
  carrier: 'twilio',
  monthly_credits: monthly,
  setup_credits: 0,
  abilities: { sms: true, mms: false, calls: true, whatsapp: true, imessage: false, rcs: false },
  explanation: null,
  available: true,
  documents_required: false,
  documents: { required: false, status: null, requirements: [] },
  has_areas: false,
  sms_registration: null,
  ...extra,
});
const KINDS = {
  PT: [kind('local', 300), kind('mobile', 600)],
  US: [kind('local', 150, { sms_registration: 'a2p_10dlc' }), kind('toll_free', 400)],
};
const landOf = (country) => ({
  country,
  kinds: KINDS[country],
  from_monthly_credits: Math.min(...KINDS[country].map((k) => k.monthly_credits)),
  setup_credits: 0,
  abilities: KINDS[country][0].abilities,
  documents_required: false,
});

const sender = {
  id: 71,
  kind: 'whatsapp',
  product_slug: 'harbor-cafe',
  address: '+351210000000',
  display_name: 'Harbor Cafe',
  status: 'active',
  last_error: null,
  sandbox: false,
  type: 'business',
  name: 'Harbor Cafe',
  subline: 'Business number',
  number: '+351210000000',
  account_id: '20777',
  calling: 'enabled',
  state: 'live',
  state_reason: null,
  quality_rating: 'GREEN',
  messaging_limit_tier: 'TIER_1K',
  name_status: 'APPROVED',
  pin_enabled: true,
  needs_registration: false,
  official_business_account: false,
  account_events: 'here',
  connected_via: 'manual',
  coexistence: false,
  details_checked_at: ago(2),
};
const sandboxRow = {
  ...sender,
  id: 'sandbox',
  sandbox: true,
  type: 'sandbox',
  name: 'Sandbox',
  subline: 'Shared test number',
  number: '+12025550100',
  account_id: null,
  calling: null,
  status: 'active',
};
const template = (id, name, status, text, extra = {}) => ({
  id,
  channel_id: 71,
  account_id: '20777',
  meta_template_id: null,
  name,
  language: 'en',
  category: 'utility',
  status,
  rejected_reason: null,
  quality: null,
  content: { header: { format: 'none' }, body: { text, samples: ['Ana', 'Friday'] }, footer: { text: '' }, buttons: [] },
  unsent_changes: false,
  editable: true,
  not_editable_reason: null,
  can_send: status === 'approved',
  edit: { allowed: true, reason: null, left_today: null, left_this_month: null },
  values_needed: [
    { key: 'body.1', label: 'Value {{1}}', kind: 'text' },
    { key: 'body.2', label: 'Value {{2}}', kind: 'text' },
  ],
  submitted_at: null,
  synced_at: null,
  created_at: ago(400),
  updated_at: ago(40),
  ...extra,
});
const RULES = {
  limits: {
    name: 512,
    headerText: 60,
    body: 1024,
    footer: 60,
    buttonText: 25,
    buttons: 10,
    urlButtons: 2,
    phoneButtons: 1,
    copyCodeButtons: 1,
    url: 2000,
    phone: 20,
    copyCode: 15,
    sample: 200,
    codeExpiryMin: 1,
    codeExpiryMax: 90,
  },
  edits: { perDay: 1, perMonth: 10, monthDays: 30 },
  sample_files: {
    image: { types: ['image/jpeg', 'image/png'], max_bytes: 5242880 },
    video: { types: ['video/mp4'], max_bytes: 16777216 },
    document: { types: ['application/pdf'], max_bytes: 104857600 },
  },
  pricing: { charged_by_orkosi: false, billed_by: 'meta', price_credits: null },
};
const DEFINITION = {
  screens: [
    {
      id: 'DETAILS',
      title: 'Tell us about you',
      button: 'Send',
      components: [
        { id: 'intro', type: 'heading', text: 'Book a tasting' },
        { id: 'name', type: 'short_text', key: 'full_name', label: 'Full name', required: true, input_type: 'text', helper: '' },
      ],
    },
  ],
};
const DATASET = {
  channel_id: 71,
  dataset_id: '1122334455667788',
  source: 'meta',
  tracking_pixel_id: null,
  page_id: null,
  test_mode: false,
  test_event_code: null,
  last_error: null,
};

const line = {
  id: 5,
  name: 'Counter',
  number: '+12025550144',
  status: 'active',
  status_reason: null,
  monthly_cents: 9900,
  renews_at: ahead(18),
  limits: { reply_window_hours: 24, daily_first_messages: 50, first_messages_today: 3, daily_follow_ups: 200, follow_ups_today: 8 },
  audience: { active: 2, pending: 0, opted_out: 0 },
  links: 1,
  can: { pause: true, resume: false, check: true, cancel: true },
};

export const seed = () => ({
  cnNumbers: [
    number(1, '+351210000000', 'PT', { friendly_name: 'Counter', channel_id: 62 }),
    number(2, '+14155550100', 'US', {
      sms_status: 'registration_required',
      monthly_credits: 150,
      state: { key: 'waiting_registration', blocker: { code: 'registration_required', fix: 'registration', detail: null } },
      channels: [chip('sms', 'blocked', 'registration_required'), chip('calls', 'live')],
      registration: {
        number_id: 2,
        phone_number: '+14155550100',
        sms_status: 'registration_required',
        can_text: false,
        required: 'a2p_10dlc',
        registration: null,
        steps: [{ key: 'brand', label: 'Register your business as a brand.', done: false, by: 'you' }],
        manual: null,
      },
      activity: { days: 30, calls: 0, last_call_at: null, texts: 0, last_text_at: null },
    }),
  ],
  cnCalls: [
    call(21, {}),
    call(22, {
      outcome: 'voicemail',
      state: 'voicemail',
      contact_name: null,
      from: '+351900000555',
      party: '+351900000555',
      duration_seconds: 31,
      has_recording: true,
      transcript: 'Please call me back about my order.',
      transcript_status: 'completed',
      charged_credits: 2,
      started_at: ago(44),
    }),
  ],
  cnTrunks: [],
  cnSenderNames: [
    {
      id: 12,
      name: 'HarborCafe',
      status: { state: 'ready', ready: 1, waiting: 0, rejected: 0, paused: 0, reason: null },
      countries: [{ country: 'DE', status: 'ready', reason: null, registered: false, one_way_default: true, details: {}, documents: [] }],
      created_at: ago(900),
    },
  ],
  cnTemplates: [
    template(32, 'table_ready', 'approved', 'Hi {{1}}, your table for {{2}} is ready.', { quality: 'GREEN' }),
    template(31, 'order_ready', 'draft', 'Hi {{1}}, your order of {{2}} is ready.'),
    template(33, 'late_notice', 'rejected', 'Hi {{1}}, come back on {{2}}.', { rejected_reason: 'The message reads like a promotion.' }),
  ],
  cnFlows: [
    {
      id: 12,
      channel_id: 71,
      name: 'Book a tasting',
      status: 'draft',
      categories: ['LEAD_GENERATION'],
      screens: 1,
      answers: 0,
      saved_at_meta: false,
      meta_flow_id: null,
      unsaved_changes: true,
      problems: 0,
      json_version: '7.3',
      updated_at: ago(30),
      definition: DEFINITION,
      flow_json: { version: '7.3', screens: [] },
      validation_errors: [],
      preview_url: null,
    },
  ],
  cnGroups: [],
  cnEvents: [
    {
      id: 41,
      channel_id: 71,
      thread_id: 5,
      event_name: 'Purchase',
      event_label: 'Purchase',
      event_id: 'x',
      value: 36,
      currency: 'EUR',
      contact: 'Marta Reis',
      source: 'Autumn tasting',
      origin: 'manual',
      matched_by: 'click_id',
      test: false,
      status: 'sent',
      reason: null,
      attempts: 1,
      sent_at: ago(60),
      created_at: ago(60),
    },
  ],
  cnEventRules: [],
  cnPlayers: [
    { id: 5, number: '+351900000666', name: 'Ana', joined_at: ago(9), last_inbound_at: ago(5), can_send: true, window_closes_at: ahead(1) },
  ],
  cnLine: line,
  cnLinks: [
    {
      id: 3,
      name: 'Counter card',
      message: 'Hi Harbor Cafe',
      keyword: 'coffee',
      campaign: null,
      url: 'https://harbor-cafe.orkosi.app/i/counter',
      line: { id: 5, name: 'Counter' },
      working: true,
      clicks: 12,
      opt_ins: 2,
    },
  ],
  cnAudience: [
    {
      id: 9,
      name: 'Rosa Lima',
      address: '+12025550177',
      status: 'active',
      link: { id: 3, name: 'Counter card' },
      keyword: 'coffee',
      source: 'link',
      service: 'imessage',
      service_checked_at: ago(30),
      last_message_at: ago(4),
      window_open: true,
    },
  ],
});

const rate = (credits) => ({ credits, estimated: false });
const NAMES = `${P}/sender-ids`;
const RCS = `${P}/rcs`;
const CALLER = `${P}/caller-identity`;
const RULE = (country, state, extra = {}) => ({
  country,
  state,
  carrier: 'twilio',
  requirements: [],
  lead_time: null,
  operators_may_replace: false,
  notes: null,
  fee: null,
  ...extra,
});
const group = (key, over) => ({ key, country: key === 'us' ? 'US' : null, text_billing: 'single', ...over });

export const routes = {
  // phone numbers
  [`GET ${P}/status`]: () => ({
    data: {
      managed_available: true,
      carriers: ['twilio', 'telnyx'],
      accounts: [],
      settings: { grace_days: 7, recording_retention_days: 90, max_numbers: 5 },
      assistant: {
        languages: [
          { id: 'en-US', label: 'English (United States)' },
          { id: 'pt-PT', label: 'Portuguese (Portugal)' },
        ],
        default_minutes: 10,
        max_minutes: 30,
        voices: [{ id: 'v1', name: 'Clara' }],
      },
    },
  }),
  [`GET ${P}/overview`]: ({ state }) => {
    const held = state.cnNumbers.filter((n) => n.status !== 'released');
    return {
      data: {
        numbers: held,
        summary: {
          numbers: held.length,
          active: held.filter((n) => n.state.key === 'active').length,
          monthly_credits: held.reduce((s, n) => s + n.monthly_credits, 0),
          billed_by_carrier: 0,
          activity_days: 30,
        },
        other_products: [],
      },
    };
  },
  [`GET ${P}/rates`]: ({ query }) => ({
    data: {
      country: query.country || 'PT',
      text_segment: rate(2),
      text_segment_in: rate(1),
      picture_message: rate(4),
      call_minute_out: rate(3),
      call_minute_in: rate(1),
      assistant_minute: rate(20),
    },
  }),
  [`GET ${P}/catalogue/countries`]: () => page(Object.keys(KINDS).map(landOf)),
  [`GET ${P}/catalogue/countries/:country/types`]: ({ params }) => page(KINDS[params.country] || [], { country: params.country }),
  [`GET ${P}/catalogue/countries/:country/types/:type/areas`]: () => page([], { has_areas: false }),
  [`GET ${P}/catalogue/countries/:country/types/:type/numbers`]: ({ params }) =>
    page(
      ['+351210000011', '+351210000012'].map((phone) => ({
        phone_number: params.country === 'US' ? phone.replace('+35121', '+1415') : phone,
        friendly_name: null,
        locality: params.country === 'US' ? 'San Francisco' : 'Lisbon',
        region: null,
        country: params.country,
        number_type: params.type,
        capabilities: { sms: true, mms: false, voice: true },
        sms_status: 'ready',
        monthly_credits: 300,
        setup_credits: 0,
        purchasable: true,
      })),
    ),
  [`POST ${P}/numbers`]: ({ state, body }) => {
    if (state.cnNumbers.length >= 5) throw refuse(409, 'TOO_MANY_NUMBERS', 'You have the most numbers your plan allows');
    const made = number(nextId(), body.phone_number, body.country, {
      activity: { days: 30, calls: 0, last_call_at: null, texts: 0, last_text_at: null },
    });
    state.cnNumbers.push(made);
    return [201, { data: made }];
  },
  [`PATCH ${P}/numbers/:row/routing`]: ({ state, params, body }) => ({
    data: Object.assign(one(state.cnNumbers, params.row), { routing: body }),
  }),
  [`DELETE ${P}/numbers/:row`]: ({ state, params }) => {
    state.cnNumbers = state.cnNumbers.filter((n) => String(n.id) !== params.row);
    return { data: { released: true } };
  },
  [`GET ${P}/calls`]: ({ state, query }) =>
    page(
      state.cnCalls.filter((c) => !query.direction || c.direction === query.direction),
      {},
      query,
    ),
  [`GET ${P}/calls/quote`]: ({ query }) => ({
    data: {
      number_id: Number(query.number_id),
      complete: true,
      billed_by: 'credits',
      per_minute_credits: 6,
      legs: [],
      estimated: false,
      affordable: true,
      limit_minutes: 120,
    },
  }),
  [`GET ${P}/calls/:row`]: ({ state, params }) => {
    const c = one(state.cnCalls, params.row, 'This call');
    return {
      data: {
        ...c,
        timeline: [
          { key: 'placed', at: c.started_at, facts: { to: c.to } },
          { key: 'ended', at: c.ended_at, facts: { state: c.state, seconds: c.duration_seconds } },
          { key: 'charged', at: c.ended_at, facts: { credits: c.charged_credits } },
        ],
        cost: { billed_by: 'credits', charged_credits: c.charged_credits, charge_status: 'charged', estimated: false, lines: [] },
      },
    };
  },
  [`POST ${P}/calls`]: ({ state, body }) => {
    const made = call(nextId(), {
      direction: 'outbound',
      from: '+351210000000',
      to: body.to,
      party: body.to,
      contact_name: null,
      status: 'queued',
      outcome: null,
      state: 'ringing',
      duration_seconds: 0,
      charged_credits: 0,
      started_at: ago(0),
      ended_at: null,
    });
    state.cnCalls.unshift(made);
    return [201, { data: made }];
  },
  [`GET ${P}/ports`]: () => page([]),
  [`GET ${P}/documents`]: () => page([]),
  [`GET ${P}/sip`]: ({ state }) => page(state.cnTrunks),
  [`GET ${P}/sip/options`]: () => ({
    data: {
      accounts: [
        {
          id: 7,
          carrier: 'twilio',
          managed: true,
          can: {
            auth_modes: ['credentials', 'ip', 'both'],
            registers: false,
            ranges: true,
            destinations: 'uris',
            codecs: ['G.711 u-law (PCMU)'],
          },
          numbers: [{ id: 1, phone_number: '+351210000000', country: 'PT', trunk_id: null }],
          price_country: 'PT',
          prices: {
            sip_out: { credits: 2, setup_credits: 0 },
            sip_in: { credits: 1, setup_credits: 0 },
            sip_trunk: { credits: 0, setup_credits: 0 },
          },
          countries: [
            { country: 'PT', credits: 4 },
            { country: 'US', credits: 2 },
          ],
        },
      ],
      limits: { trunks: 0, max_trunks: 5, daily_limit_credits: 2000, max_ips: 20, max_destinations: 10 },
      ports: [
        { transport: 'udp', port: 5060 },
        { transport: 'tls', port: 5061 },
      ],
    },
  }),
  [`GET ${P}/a2p`]: () => page([]),
  [`GET ${P}/a2p/options`]: () => {
    const each = { monthly_credits: 1300, setup_credits: 2535, today_credits: 3835 };
    return {
      data: {
        ...US_TEXTS,
        prices: {
          available: true,
          brand_credits: 585,
          vetting_credits: 5395,
          review_credits: 1950,
          ...each,
          today_with_vetting_credits: 9230,
          by_entity_type: { company: each, non_profit: each, government: each },
        },
      },
    };
  },
  [`GET ${P}/a2p/draft`]: () => ({ data: null }),
  [`GET ${NAMES}`]: ({ state }) => page(state.cnSenderNames),
  [`GET ${NAMES}/info`]: () => ({ data: { max_length: 11, available: true, fees: [] } }),
  [`GET ${NAMES}/countries`]: () =>
    page([
      RULE('DE', 'instant'),
      RULE('CZ', 'registration', {
        requirements: [{ key: 'company_name', label: 'Company name', kind: 'text', max: 200 }],
        lead_time: 'The local operators review it. This usually takes about two weeks.',
        fee: { monthly_credits: 3000, setup_credits: 0 },
      }),
      RULE('US', 'not_allowed', { notes: 'The United States does not allow sender names. Texts go out from your number.' }),
    ]),
  [`POST ${NAMES}/check-name`]: ({ body }) => ({ data: { ok: true, name: body.name, problem: null } }),
  [`GET ${RCS}`]: () => page([]),
  [`GET ${RCS}/overview`]: () => ({
    data: {
      prices: {
        groups: [
          group('us', { setup_credits: 13111, approval_credits: 65222, monthly_credits: 13333, basic_credits: 2, rich_credits: 4 }),
          group('elsewhere', { setup_credits: 13111, approval_credits: 0, monthly_credits: 6544, basic_credits: 3, rich_credits: 7 }),
        ],
      },
      limits: { display_name: 40, description: 100, label: 25, text: 2000, legal_name: 100, test_phones: 10, countries: 20, contrast: 4.5 },
      images: {
        logo: { width: 224, height: 224, maxBytes: 51200, formats: ['JPEG', 'PNG'] },
        banner: { width: 1440, height: 448, maxBytes: 204800, formats: ['JPEG', 'PNG'] },
      },
      steps: [
        'countries',
        'display_name',
        'description',
        'images',
        'brand_color',
        'contact',
        'links',
        'company',
        'use_case',
        'consent',
        'samples',
        'test_phones',
        'review',
      ],
      use_cases: ['otp', 'transactional', 'promotional', 'multi_use'],
      opt_in_methods: ['website', 'mobile_app', 'sms', 'qr_code', 'point_of_sale', 'other'],
      entity_types: ['llc', 'corporation'],
      organization_types: ['private', 'public'],
    },
  }),
  [`GET ${RCS}/countries`]: () =>
    page([
      { country: 'US', available: true, lead_time: 'Two to six weeks.' },
      { country: 'GB', available: true, lead_time: 'Four to six weeks.' },
    ]),
  [`GET ${CALLER}`]: () => page([]),
  [`GET ${CALLER}/overview`]: ({ state }) => ({
    data: {
      prices: {
        carrier: 'twilio',
        monthly: { credits: 10000, setup_credits: 0 },
        per_call: { credits: 10, setup_credits: 0 },
        caller_name: { credits: 0, setup_credits: 0 },
      },
      limits: {
        legal_name_max: 255,
        display_name_max: 35,
        caller_name_max: 15,
        call_reason_max: 64,
        call_reasons_max: 10,
        logo_pixels: 256,
        logo_max_bytes: 1048576,
        logo_upload_max_bytes: 4194304,
      },
      options: {
        countries: [
          { value: 'US', label: 'United States' },
          { value: 'CA', label: 'Canada' },
        ],
        regions: { US: ['CA', 'NY', 'TX'], CA: ['ON', 'QC'] },
        roles: ['CEO', 'Director', 'Other'],
        entity_types: [{ value: 'llc', label: 'Limited liability company' }],
        industries: [{ value: 'retail', label: 'Retail and e-commerce' }],
        use_cases: [{ value: 'customer_care', label: 'Customer care' }],
        employee_bands: ['1-10', '11-50'],
      },
      statement: 'I confirm that I am authorised to act for {business}.',
      link_days: 14,
      numbers: state.cnNumbers
        .filter((n) => n.country === 'US')
        .map((n) => ({ id: n.id, phone_number: n.phone_number, friendly_name: n.friendly_name })),
    },
  }),

  // WhatsApp
  [`GET ${W}/signup/config`]: () => ({
    data: { available: false, reason: 'Connecting with Facebook is not available yet.', can_connect: true },
  }),
  [`GET ${W}/senders`]: () => page([sandboxRow, sender], { connected: 1 }),
  [`GET ${W}/senders/:row`]: () => ({
    data: {
      sender,
      profile: {
        about: 'Coffee by the water',
        address: 'Quay Street 4',
        description: 'A cafe by the harbor.',
        email: 'hello@harbor.test',
        websites: ['https://harbor-cafe.orkosi.app'],
        vertical: 'RESTAURANT',
        picture_url: null,
      },
      profile_error: null,
      checks: [
        { key: 'credentials', ok: true, message: 'WhatsApp accepts the access token.' },
        { key: 'webhook', ok: true, message: 'Messages of this number are sent to your inbox.' },
      ],
      setup: { webhook_url: 'https://stage.orkosi.test/hook', verify_token: 'made-up' },
    },
  }),
  [`GET ${W}/sandbox`]: ({ state }) => ({
    data: {
      available: true,
      reason: null,
      number: '+12025550100',
      account_id: null,
      join_code: 'amber-fox',
      join_text: 'join amber-fox',
      max_contacts: 5,
      daily_messages: 50,
      sent_today: 2,
      window_hours: 24,
      contacts: state.cnPlayers,
    },
  }),
  [`GET ${W}/sandbox/contacts/:row/messages`]: () => page([]),
  [`POST ${W}/sandbox/messages`]: ({ body }) => [201, { data: { id: nextId(), ...body, status: 'sent', created_at: ago(0) } }],
  [`GET ${W}/templates/rules`]: () => ({ data: RULES }),
  ...crud(`${W}/templates`, 'cnTemplates', {
    make: (b) => template(nextId(), b.name, 'draft', b.content?.body?.text || '', b),
    what: 'This template',
  }),
  [`POST ${W}/templates/:row/submit`]: ({ state, params }) => ({
    data: Object.assign(one(state.cnTemplates, params.row), { status: 'pending', submitted_at: ago(0) }),
  }),
  [`POST ${W}/templates/sync`]: () => ({ data: { synced: 3 } }),
  [`GET ${W}/flows/builder`]: () => ({
    data: {
      json_version: '7.3',
      categories: [
        { key: 'LEAD_GENERATION', label: 'Lead generation' },
        { key: 'SURVEY', label: 'Survey' },
        { key: 'OTHER', label: 'Other' },
      ],
      components: [
        { type: 'heading', flow_json: 'TextHeading', max: 80, field: false, max_options: null },
        { type: 'short_text', flow_json: 'TextInput', max: 20, field: true, max_options: null },
        { type: 'single_choice', flow_json: 'RadioButtonsGroup', max: 30, field: true, max_options: 20 },
      ],
      input_types: ['text', 'number', 'email'],
      limits: { screens: 20, components: 50, screenTitle: 60, helper: 80, optionTitle: 30, button: 35 },
      examples: [{ key: 'lead_form', name: 'Lead form', category: 'LEAD_GENERATION', summary: 'Name, e-mail and consent.' }],
      blank: { screens: [{ id: 'SCREEN_A', title: '', button: 'Continue', components: [] }] },
    },
  }),
  ...crud(`${W}/flows`, 'cnFlows', { what: 'This form' }),
  [`POST ${W}/flows/check`]: () => ({ data: { flow_json: { version: '7.3', screens: [] }, problems: [], fields: [], valid: true } }),
  [`GET ${W}/groups`]: ({ state }) => page(state.cnGroups),
  [`GET ${W}/groups/eligibility`]: () => ({ data: { eligible: false, reason: 'Groups need an official business account.', checks: [] } }),
  [`GET ${W}/conversions/options`]: () => ({
    data: {
      events: [
        { name: 'LeadSubmitted', label: 'Lead submitted', money: false },
        { name: 'Purchase', label: 'Purchase', money: true },
      ],
      triggers: ['label_added', 'flow_completed'],
      permission: 'whatsapp_business_manage_events',
      max_event_age_days: 7,
    },
  }),
  [`GET ${W}/conversions/summary`]: () => ({
    data: {
      dataset: DATASET,
      conversations_from_ads: { last_7_days: 4, last_30_days: 12, with_click_id_30_days: 11 },
      events_sent: { last_7_days: 3, last_30_days: 9 },
      refused: 0,
      waiting: 0,
      test_events: 0,
      by_event: [
        { event_name: 'Purchase', label: 'Purchase', last_7_days: 1, last_30_days: 3, value_30_days: 420, refused: 0, waiting: 0, test: 0 },
      ],
    },
  }),
  [`GET ${W}/conversions/dataset`]: () => ({ data: { dataset: DATASET, tracking_datasets: [] } }),
  [`GET ${W}/conversions/events`]: ({ state }) => page(state.cnEvents),
  [`GET ${W}/conversions/conversations`]: () =>
    page([
      { thread_id: 5, contact: 'Marta Reis', phone: '+351900000222', has_click_id: true, source: 'Autumn tasting', source_type: 'ad' },
    ]),
  ...crud(`${W}/conversions/rules`, 'cnEventRules', { make: (b) => ({ enabled: true, fired: 0, event_label: b.event_name, ...b }) }),

  // iMessage
  [`GET ${I}/overview`]: ({ state }) => ({
    data: {
      provider: 'ready',
      channel: { state: 'ready', reason: null },
      sandbox: {
        available: true,
        number: '+12025550100',
        join_code: 'blue-tide',
        max_contacts: 5,
        window_hours: 24,
        contacts: [{ id: 1, address: '+12025550133', joined: true, window_open: true, window_closes_at: ahead(1) }],
      },
      order: { available: true, monthly_cents: 9900, setup_cents: 0, today_cents: 9900, lines_held: 1, max_lines: 3 },
      audience: {
        active: state.cnAudience.filter((p) => p.status === 'active').length,
        pending: 0,
        opted_out: 0,
        removed: 0,
        total: state.cnAudience.length,
      },
      is_admin: false,
    },
  }),
  [`GET ${I}/lines`]: ({ state }) => page([state.cnLine]),
  [`GET ${I}/lines/:row`]: ({ state }) => ({ data: state.cnLine }),
  [`PATCH ${I}/lines/:row`]: ({ state, body }) => ({ data: Object.assign(state.cnLine, body) }),
  [`POST ${I}/lines/:row/pause`]: ({ state }) => ({
    data: Object.assign(state.cnLine, { status: 'paused', can: { pause: false, resume: true, check: true, cancel: true } }),
  }),
  [`POST ${I}/lines/:row/resume`]: ({ state }) => ({
    data: Object.assign(state.cnLine, { status: 'active', can: { pause: true, resume: false, check: true, cancel: true } }),
  }),
  ...crud(`${I}/links`, 'cnLinks', {
    make: (b, state) => ({
      url: 'https://harbor-cafe.orkosi.app/i/new',
      line: { id: 5, name: state.cnLine.name },
      working: true,
      clicks: 0,
      opt_ins: 0,
      ...b,
    }),
  }),
  [`GET ${I}/links/:row/qr`]: ({ state, params }) => {
    const l = one(state.cnLinks, params.row);
    return { data: { name: l.name, url: l.url, png_data_url: `data:image/png;base64,${PIXEL.toString('base64')}` } };
  },
  [`GET ${I}/audience`]: ({ state, query }) =>
    page(
      state.cnAudience.filter((p) => !query.status || p.status === query.status),
      {},
      query,
    ),
};

// (a link is made and deleted, never changed: the server has no route for that)
delete routes['PATCH /marketing/imessage/links/:row'];
