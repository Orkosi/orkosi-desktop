/**
 * api/integrations.mjs — what the screens of Integrations and Widgets read and change: the widgets, the services, the
 * tag for another website, Stripe and the money of the product's customers, the connected apps' policy and triggers,
 * Telegram and WhatsApp, API keys, automations and the free tools. The catalogues (integrations-catalogue.json: the
 * widgets, the services and twelve of the free tools) are the real answers of the routes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { file, refuse } from './index.mjs';

const real = () => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'integrations-catalogue.json'), 'utf8'));
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const A = '/customer-apps/:app';
const P = `${A}/seller-payments`;
const QR = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const FORM = (title, text, button, success) => ({ enabled: false, title, text, button, success });
const customer = (id, name, email) => ({ id, name, email });
const MARTA = customer('cus_1', 'Marta Reis', 'marta@quay.test');
const TOM = customer('cus_2', 'Tom Hale', 'tom@quay.test');

const noAccount = () => ({
  connected: false,
  mode: null,
  publishable_key: null,
  secret_key_set: false,
  connect_available: true,
  express_available: true,
  charges_enabled: false,
  payouts_enabled: false,
  details_submitted: false,
  requirements_due: [],
  requirement_groups: [],
  status_synced_at: null,
  test_charge: null,
  webhook_registered: null,
  stopping: null,
  state: 'not_connected',
  reason: null,
  can_pay: false,
  test_mode: false,
  rail: { rail: 'stripe_connect', allowed: true, cap_cents: 100000, revenue_cents: 0, limited: false, capped: false },
  environments: [],
  fee_percent: 0,
});

const dispute = () => ({
  dispute: {
    id: 'dp_1',
    amount: 4200,
    currency: 'eur',
    needs_answer: true,
    due_by: at(6),
    days_left: 6,
    what_happened: 'Tom Hale told the bank the goods never arrived.',
  },
  payment: { amount: 4200, currency: 'eur', paid_at: at(-20), card: { brand: 'visa', last4: '4242' } },
  customer: TOM,
  sold: [{ description: 'Coffee box', quantity: 1 }],
  earlier_payments: { count: 3, disputed: 0, more: false },
  messages_read: 2,
  not_read: [],
  draft: null,
  still_needed: [{ key: 'shipping_tracking_number', label: 'Tracking number', hint: 'The number the carrier gave the parcel.' }],
  fields: [
    { key: 'uncategorized_text', label: 'Your answer', hint: 'What the bank reads first.', max: 20000, fact: false },
    { key: 'product_description', label: 'What was sold', hint: '', max: 20000, fact: true },
    { key: 'shipping_tracking_number', label: 'Tracking number', hint: 'The number the carrier gave the parcel.', max: 200, fact: false },
    { key: 'customer_name', label: 'Name of the customer', hint: '', max: 200, fact: true },
    { key: 'refund_policy_disclosure', label: 'How the refund policy was shown', hint: '', max: 20000, fact: false },
  ],
  can_send: true,
  send_warning: 'A bank takes one answer. Once it is sent it cannot be changed.',
});

export const seed = () => ({
  integReal: real(),
  integApp: { payments_enabled: true },
  integEmbed: {
    sites: [{ id: 31, host: 'harborcafe.test', platform: 'wordpress', installed: true, last_seen_at: at(-1) }],
    identity: { configured: false, required: false },
    consent: {
      mode: 'off',
      title: 'Cookies on this site',
      message: 'We use cookies to improve your experience and to understand how this site is used.',
      policy_url: null,
      accept: 'Accept all',
      decline: 'Essential only',
      position: 'bottom-left',
      size: 'standard',
      compact_message: 'We use cookies.',
      cookiescript_id: '',
    },
    signup: FORM(
      'Stay in the loop',
      'Leave your e-mail and we write to you when there is news.',
      'Subscribe',
      'Thank you. We have your address.',
    ),
    contact: FORM('Get in touch', 'Send us a message and we will write back.', 'Send message', 'Thank you. We have your message.'),
    secret: 0,
  },
  integStripe: noAccount(),
  integPlans: [
    {
      id: 71,
      name: 'Coffee club',
      description: 'A box of beans every month',
      amount_cents: 1900,
      currency: 'eur',
      interval: 'month',
      features: ['Two bags', 'Free delivery'],
      active: true,
      stripe_price_id: null,
      stripe_sync_error: null,
      stripe_sync_problem: null,
    },
  ],
  integLinks: [
    {
      id: 'plink_1',
      url: 'https://buy.stripe.test/harbor1',
      active: true,
      paused_at_limit: false,
      name: 'Coffee box',
      amount: 4200,
      currency: 'eur',
      interval: null,
      quantity: 1,
      adjustable_quantity: { min: 1, max: 10 },
      shipping_countries: ['PT', 'ES'],
      custom_fields: [{ label: 'Grind', type: 'text', optional: true }],
      allow_promotion_codes: true,
      created_at: at(-40),
      paid_count: 12,
      paid_count_capped: false,
    },
  ],
  integPromos: [
    {
      id: 'promo_1',
      code: 'TERRACE10',
      active: true,
      ended: null,
      percent_off: 10,
      amount_off: null,
      currency: null,
      duration: 'once',
      duration_months: null,
      expires_at: at(30),
      max_redemptions: 100,
      times_redeemed: 7,
      first_purchase_only: true,
      created_at: at(-12),
    },
  ],
  integPaid: [
    {
      id: 'pi_1',
      amount: 4200,
      amount_refunded: 0,
      refundable: 4200,
      currency: 'eur',
      paid_at: at(-3),
      description: 'Coffee box',
      customer: MARTA,
      disputed: false,
      refund_here: true,
      receipt_url: null,
    },
  ],
  integSubs: [
    {
      id: 'sub_1',
      customer: MARTA,
      plan: 'Coffee club',
      amount: 1900,
      currency: 'eur',
      interval: 'month',
      current_period_end: at(17),
      cancel_at_period_end: false,
      status: 'active',
    },
  ],
  integDispute: dispute(),
  integPolicy: { enabled: true, allow_providers: [], source: 'plan', plan: 'pro', updated_at: null },
  integTriggers: [],
  integTelegram: { status: null, telegram_username: null, telegram_chat_bound: false, bot_username: 'HarborTestBot' },
  integOwnBot: null,
  integWhatsApp: null,
  integAutomations: [],
  integRuns: { 'brand-name-generator': { used: 1, limit: 3, remaining: 2, resets_at: at(1) } },
});

const priceOf = (body) => {
  if (!(body.amount_cents >= 50)) throw refuse(422, 'PLAN_PRICE', 'Stripe takes no price under 0.50.');
  return body;
};
const widgetOf = (state, id) => state.integReal.widgets.data.find((w) => w.id === id);
const stored = (state) => ({
  identity: state.integEmbed.identity,
  consent: state.integEmbed.consent,
  signup: state.integEmbed.signup,
  contact: state.integEmbed.contact,
});
const oneOf = (list, id) => {
  const one = list.find((x) => String(x.id) === String(id));
  if (!one) throw refuse(404, 'NOT_FOUND', 'It is not there any more.');
  return one;
};

export const routes = {
  // ── the services and the widgets ────────────────────────────────────────────────────────────────────────────────
  [`GET ${A}/integrations`]: ({ state }) => state.integReal.integrations,
  [`GET ${A}/widgets`]: ({ state }) => state.integReal.widgets,
  [`PATCH ${A}/widgets/:id`]: ({ params, body, state }) => {
    const one = widgetOf(state, params.id);
    if (body.settings?.greeting === 'test') throw refuse(422, 'WIDGET_SETTINGS', 'Write a greeting a visitor would answer.');
    if (body.enabled !== undefined) one.enabled = body.enabled;
    one.settings = { ...one.settings, ...body.settings };
    return { data: one };
  },
  [`POST ${A}/widgets/messenger/test`]: () => ({ data: { sent: true } }),

  // ── the tag of a website hosted somewhere else ──────────────────────────────────────────────────────────────────
  [`GET ${A}/embed`]: ({ state }) => {
    const chat = widgetOf(state, 'messenger');
    const src = 'https://orkosi.test/api/track/app/harbor-cafe.js';
    return {
      data: {
        slug: 'harbor-cafe',
        hosted: false,
        site_url: 'https://harborcafe.test',
        tag: { src, snippet: `<script async src="${src}"></script>` },
        sites: state.integEmbed.sites,
        sites_limit: 10,
        platforms: ['wordpress', 'shopify', 'webflow', 'wix', 'squarespace', 'framer', 'tag_manager', 'other'],
        settings: stored(state),
        parts: {
          analytics: { enabled: true },
          chat: {
            enabled: chat.enabled,
            settings: { greeting: 'Hi. How can we help today?', position: 'bottom-right', ai: true, ...chat.settings },
          },
          signup: { enabled: state.integEmbed.signup.enabled, element: '<div data-orkosi-signup></div>' },
          contact: { enabled: state.integEmbed.contact.enabled, available: true, element: '<div data-orkosi-contact></div>' },
          blog: { element: '<div data-orkosi-blog></div>', page_url: null },
          help: { element: '<div data-orkosi-help></div>', articles: 4 },
        },
      },
    };
  },
  [`POST ${A}/embed/sites`]: ({ body, state }) => {
    if (!/\.\w/.test(body.host)) throw refuse(400, 'INVALID_HOST', 'That is not the address of a website.');
    const site = {
      id: 30 + state.integEmbed.sites.length + 1,
      host: body.host,
      platform: body.platform,
      installed: false,
      last_seen_at: null,
    };
    state.integEmbed.sites.push(site);
    return [201, { data: site }];
  },
  [`DELETE ${A}/embed/sites/:id`]: ({ params, state }) => {
    state.integEmbed.sites = state.integEmbed.sites.filter((s) => String(s.id) !== params.id);
    return { data: { id: Number(params.id), deleted: true } };
  },
  [`PATCH ${A}/embed/settings`]: ({ body, state }) => {
    const { identity_required: required, ...parts } = body;
    if (required !== undefined) state.integEmbed.identity.required = required;
    for (const [name, part] of Object.entries(parts)) Object.assign(state.integEmbed[name], part);
    return { data: stored(state) };
  },
  [`POST ${A}/embed/identity-secret`]: ({ body, state }) => {
    const created = body.rotate === true || !state.integEmbed.identity.configured;
    if (created) state.integEmbed.secret += 1;
    state.integEmbed.identity.configured = true;
    return [created ? 201 : 200, { data: { secret: `not-a-real-secret-${state.integEmbed.secret}`, created } }];
  },

  // ── payments ────────────────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${A}/settings`]: ({ params, state }) => ({
    data: {
      id: params.app,
      name: 'Harbor Cafe',
      slug: 'harbor-cafe',
      config: state.integApp,
      role: 'owner',
      readonly: false,
      kind_payments: null,
    },
  }),
  [`PATCH ${A}/settings`]: ({ body, state }) => ({ data: { config: Object.assign(state.integApp, body.config) } }),
  [`GET ${A}/stripe/status`]: ({ state }) => ({ data: state.integStripe }),
  [`POST ${A}/stripe/express`]: ({ state }) => {
    Object.assign(state.integStripe, { connected: true, mode: 'express', state: 'onboarding', requirement_groups: ['business', 'bank'] });
    return { data: { url: 'https://connect.stripe.test/setup/harbor' } };
  },
  [`POST ${A}/stripe/express/refresh`]: ({ state }) => ({
    data: Object.assign(state.integStripe, {
      connected: true,
      mode: 'express',
      state: 'enabled',
      charges_enabled: true,
      payouts_enabled: true,
      details_submitted: true,
      requirement_groups: [],
      can_pay: true,
      status_synced_at: new Date().toISOString(),
    }),
  }),
  [`POST ${A}/stripe/express/dashboard-link`]: () => ({ data: { url: 'https://connect.stripe.test/express/harbor' } }),
  [`PUT ${A}/stripe/keys`]: ({ body, state }) => {
    if (/refused/.test(body.secret_key)) throw refuse(422, 'STRIPE_KEY_REFUSED', 'Stripe does not know this secret key.');
    Object.assign(state.integStripe, {
      connected: true,
      mode: 'keys',
      state: 'keys_test',
      publishable_key: 'pk_test_...1234',
      secret_key_set: true,
    });
    return { data: state.integStripe };
  },
  [`DELETE ${A}/stripe`]: ({ state }) => ({ data: (state.integStripe = noAccount()) }),
  [`GET ${A}/stripe/setup`]: ({ state }) => {
    const on = state.integStripe.can_pay;
    const step = (key, done, code, more = {}) => ({ key, done, state: done ? 'done' : 'missing', code, ...more });
    return {
      data: {
        mode: state.integStripe.mode,
        state: state.integStripe.state,
        ready: on,
        ready_kind: on ? 'live' : null,
        steps: [
          step('account', on, on ? 'account_enabled' : 'account_missing'),
          step('plans', on, on ? 'plans_ready' : 'plans_wait_account', { count: 1, sellable: on ? 1 : 0 }),
          step('webhook', on, on ? 'webhook_platform' : 'webhook_wait_account'),
          step('environment', on, on ? 'app_configured' : 'app_wait_account'),
        ],
      },
    };
  },
  [`GET ${A}/stripe/plans`]: ({ state }) => ({
    plans: state.integPlans.map((p) => ({ ...p, stripe_price_id: state.integStripe.connected ? `price_${p.id}` : null })),
    page: { total: state.integPlans.length },
    meta: { pricing_page: true, total: state.integPlans.length },
  }),
  [`POST ${A}/stripe/plans`]: ({ body, state }) => {
    const plan = { id: 72 + state.integPlans.length, ...priceOf(body) };
    state.integPlans.push(plan);
    return [201, { data: plan }];
  },
  [`PUT ${A}/stripe/plans/:id`]: ({ params, body, state }) => ({ data: Object.assign(oneOf(state.integPlans, params.id), priceOf(body)) }),
  [`DELETE ${A}/stripe/plans/:id`]: ({ params, state }) => {
    state.integPlans = state.integPlans.filter((p) => String(p.id) !== params.id);
    return { data: { deleted: true } };
  },

  // ── the money of the product's own customers ────────────────────────────────────────────────────────────────────
  [`GET ${P}`]: ({ state }) => ({
    data: state.integStripe.connected
      ? {
          connected: true,
          product: 'Harbor Cafe',
          money_units: { zero: ['jpy', 'krw'], three: ['kwd', 'bhd'] },
          revenue_limit_applies: false,
          whose_money: "What Harbor Cafe's own customers pay, on the Stripe account of Harbor Cafe. It never passes through Orkosi.",
        }
      : { connected: false, why: 'No Stripe account is connected to this product.' },
  }),
  [`GET ${P}/watch`]: ({ state }) => ({
    data: state.integDispute.draft?.submitted_at
      ? []
      : [
          {
            kind: 'dispute_open',
            id: 'dp_1',
            amount: 4200,
            currency: 'eur',
            at: at(-2),
            reason: 'product_not_received',
            urgent: true,
            what_happened: 'Tom Hale told the bank the goods never arrived.',
            what_to_do: 'Answer with what you have: when it was sent and how the parcel is followed.',
            stripe_url: 'https://dashboard.stripe.test/disputes/dp_1',
            customer: TOM,
            pay_url: null,
            subscription_id: null,
            needs_answer: true,
            due_by: at(6),
            days_left: 6,
          },
        ],
    meta: { read: { payouts: true, invoices: true, disputes: true }, payout_days: 30, express: true, checked_at: new Date().toISOString() },
  }),
  [`GET ${P}/links`]: ({ state }) => ({ data: state.integLinks, page: { limit: 20, has_more: false, next_cursor: null } }),
  [`POST ${P}/links`]: ({ body, state }) => {
    const link = {
      ...state.integLinks[0],
      ...body,
      id: `plink_${state.integLinks.length + 1}`,
      url: `https://buy.stripe.test/harbor${state.integLinks.length + 1}`,
      active: true,
      paid_count: 0,
      adjustable_quantity: null,
      shipping_countries: [],
      custom_fields: [],
      allow_promotion_codes: false,
      created_at: new Date().toISOString(),
    };
    state.integLinks.unshift(link);
    return [201, { data: link }];
  },
  [`POST ${P}/links/:id/active`]: ({ params, body, state }) => ({
    data: Object.assign(oneOf(state.integLinks, params.id), { active: body.active }),
  }),
  [`GET ${P}/promo-codes`]: ({ state }) => ({ data: state.integPromos, page: { limit: 20, has_more: false, next_cursor: null } }),
  [`POST ${P}/promo-codes`]: ({ body, state }) => {
    if (state.integPromos.some((p) => p.code === body.code))
      throw refuse(409, 'PROMO_EXISTS', `${body.code} is already one of your codes.`);
    const promo = {
      ...state.integPromos[0],
      ...body,
      id: `promo_${state.integPromos.length + 1}`,
      active: true,
      expires_at: null,
      max_redemptions: null,
      times_redeemed: 0,
      first_purchase_only: false,
    };
    state.integPromos.unshift(promo);
    return [201, { data: promo }];
  },
  [`POST ${P}/promo-codes/:id/active`]: ({ params, body, state }) => ({
    data: Object.assign(oneOf(state.integPromos, params.id), { active: body.active }),
  }),
  [`GET ${P}/payments`]: ({ query, state }) => ({
    data: state.integPaid,
    meta: { total: state.integPaid.length, days: Number(query.days), truncated: false },
  }),
  [`POST ${P}/payments/:id/refund`]: ({ params, body, state }) => {
    const paid = oneOf(state.integPaid, params.id);
    const amount = body.amount ?? paid.refundable;
    Object.assign(paid, { amount_refunded: paid.amount_refunded + amount, refundable: paid.refundable - amount });
    return { data: { id: 're_1', words: 'Marta Reis gets the money back in 5 to 10 days.' } };
  },
  [`GET ${P}/subscriptions`]: ({ state }) => ({ data: state.integSubs, meta: { truncated: false } }),
  [`POST ${P}/subscriptions/:id/cancel`]: ({ params, state }) => ({
    data: {
      subscription: Object.assign(oneOf(state.integSubs, params.id), { cancel_at_period_end: true }),
      changed: true,
      words: 'Marta Reis is not charged again.',
    },
  }),
  [`GET ${P}/disputes/:id/evidence`]: ({ state }) => ({ data: state.integDispute }),
  [`POST ${P}/disputes/:id/evidence/draft`]: ({ state }) => {
    state.integDispute.draft = {
      fields: {
        uncategorized_text: 'The box was sent the day after it was paid.',
        product_description: 'Coffee box',
        customer_name: 'Tom Hale',
      },
      version: 1,
      written_by: 'model',
      edited: false,
      submitted_at: null,
    };
    return { data: { ...state.integDispute, written: true } };
  },
  [`PUT ${P}/disputes/:id/evidence`]: ({ body, state }) => {
    const { draft } = state.integDispute;
    if (body.version !== draft.version) throw refuse(409, 'DRAFT_CHANGED', 'The draft was changed somewhere else. Open it again.');
    Object.assign(draft, { fields: body.fields, version: draft.version + 1, edited: true });
    return { data: { ...state.integDispute, still_needed: [] } };
  },
  [`POST ${P}/disputes/:id/evidence/submit`]: ({ state }) => {
    state.integDispute.draft.submitted_at = new Date().toISOString();
    state.integDispute.dispute.needs_answer = false;
    return { data: { ...state.integDispute, still_needed: [], can_send: false } };
  },

  // ── connected apps: may tasks use them, and what opens a task ───────────────────────────────────────────────────
  'GET /connectors/task-policy': ({ state }) => ({ data: state.integPolicy }),
  'PUT /connectors/task-policy': ({ body, state }) => ({ data: Object.assign(state.integPolicy, body, { source: 'workspace' }) }),
  'GET /connectors/triggers': ({ state }) => ({ triggers: state.integTriggers }),
  'POST /connectors/triggers': ({ body, state }) => {
    const trigger = { id: `7a000000-0000-4000-8000-00000000000${state.integTriggers.length + 1}`, run_count: 0, ...body };
    state.integTriggers.push(trigger);
    return [201, { data: trigger }];
  },
  'DELETE /connectors/triggers/:id': ({ params, state }) => {
    state.integTriggers = state.integTriggers.filter((t) => t.id !== params.id);
    return { data: { deleted: true } };
  },

  // ── Telegram, WhatsApp, an assistant's key ──────────────────────────────────────────────────────────────────────
  'POST /notifications/channels/telegram/link': () => ({
    data: {
      status: 'pending',
      bot_username: 'HarborTestBot',
      deep_link: 'https://t.me/HarborTestBot?start=not-a-code',
      qr_data_url: QR,
      expires_at: at(10 / 1440),
    },
  }),
  'POST /notifications/channels/telegram/test': () => ({
    data: { ok: true, telegram_username: 'ana_harbor', sent_at: new Date().toISOString() },
  }),
  'GET /messaging/telegram/link': ({ state }) => ({
    data: { link: state.integOwnBot, platform_bot_username: 'HarborTestBot', connect_bot_kind: 'platform', own_bot_enabled: true },
  }),
  'POST /messaging/telegram/link': ({ state }) => {
    state.integOwnBot = {
      status: 'pending',
      bot_kind: 'own',
      bot_username: 'HarborOwnBot',
      link_code: 'H4RB0R',
      link_code_expires_at: at(10 / 1440),
    };
    return { data: { link: state.integOwnBot } };
  },
  'DELETE /messaging/telegram/link': ({ state }) => {
    state.integOwnBot = null;
    Object.assign(state.integTelegram, { status: null, telegram_username: null, telegram_chat_bound: false });
    return { data: { deleted: true } };
  },
  'POST /messaging/telegram/link/code': ({ state }) => ({ data: { link: Object.assign(state.integOwnBot, { link_code: 'QU4Y00' }) } }),
  'GET /messaging/whatsapp/link': ({ state }) => ({ data: { link: state.integWhatsApp, enabled: true } }),
  'POST /messaging/whatsapp/link': ({ state }) => {
    state.integWhatsApp = {
      status: 'pending',
      link_code: 'QUAY42',
      connect_url: 'https://wa.me/351000000000?text=QUAY42',
      link_code_expires_at: at(10 / 1440),
      wa_id: null,
      profile_name: null,
    };
    return { data: { link: state.integWhatsApp } };
  },
  'DELETE /messaging/whatsapp/link': ({ state }) => ((state.integWhatsApp = null), { data: { deleted: true } }),
  'POST /ai-connect/key': () => ({ data: { key: 'ok_test_not_a_real_assistant_key' } }),

  // ── API keys (the list itself and a key's end are the stand-in's own: it knows the key the app was given) ────────
  'POST /organizations/:org/api-keys': ({ body }) => {
    if (body.name === 'taken') throw refuse(409, 'KEY_NAME', 'A key of this workspace already has that name.');
    return [201, { data: { id: 'key-new', name: body.name, scopes: body.scopes }, key: 'ok_test_not_a_real_key_0001' }];
  },
  'PATCH /organizations/:org/api-keys/:id': ({ params, body }) => ({ data: { id: params.id, is_active: body.is_active } }),
  'GET /settings/api-keys/scopes': () => ({
    data: {
      scopes: [
        ...[
          'tasks',
          'products',
          'workspace',
          'social',
          'connect',
          'ads',
          'radar',
          'bookings',
          'agents',
          'protocols',
          'knowledge',
          'teams',
        ].flatMap((a) => [`${a}:read`, `${a}:write`]),
        'monitoring:read',
        'data:read',
        'discovery:read',
        'billing:read',
        'ai:generate',
        'email:send',
      ],
      creative: { launch: 'soon', open: false, mode: null, reason: null, scopes: [], terms: null, max_spend_cap_cents: null },
    },
  }),
  'GET /customer/inbound-automations': ({ state }) => ({ data: state.integAutomations }),
  'POST /customer/inbound-automations': ({ body, state }) => {
    const id = state.integAutomations.length + 1;
    const endpoint = `https://orkosi.test/api/automations/${id}/trigger`;
    const row = {
      id,
      name: body.name,
      prompt: body.prompt,
      enabled: true,
      key_display: 'oka_...0001',
      run_count: 0,
      last_triggered_at: null,
      endpoint,
    };
    state.integAutomations.push(row);
    const token = 'oka_not_a_real_automation_key';
    return [201, { data: { ...row, token, curl: `curl -X POST ${endpoint} -H "Authorization: Bearer ${token}"` } }];
  },
  'PATCH /customer/inbound-automations/:id': ({ params, body, state }) => ({
    data: Object.assign(oneOf(state.integAutomations, params.id), body),
  }),
  'POST /customer/inbound-automations/:id/rotate': ({ params, state }) => ({
    data: { token: 'oka_not_a_real_second_key', endpoint: oneOf(state.integAutomations, params.id).endpoint, curl: '' },
  }),
  'DELETE /customer/inbound-automations/:id': ({ params, state }) => {
    state.integAutomations = state.integAutomations.filter((a) => String(a.id) !== params.id);
    return { data: { deleted: true } };
  },

  // ── the free tools ──────────────────────────────────────────────────────────────────────────────────────────────
  'GET /tools/registry': ({ state }) => ({ data: state.integReal.tools }),
  'GET /tools/me': ({ state }) => ({ data: { unlocked: true, email_masked: 'a***@harbor.test', limits: state.integRuns } }),
  'POST /tools/run/:slug': ({ params, body, state }) => {
    const { input } = body;
    if (params.slug === 'word-counter') {
      const words = input.text.trim().split(/\s+/);
      if (words.length < 2) throw refuse(422, 'TOOL_INPUT', 'Paste more than one word to count.');
      return {
        data: {
          slug: params.slug,
          result: {
            words: words.length,
            characters: input.text.length,
            characters_no_spaces: words.join('').length,
            sentences: 1,
            paragraphs: 1,
            lines: 1,
            reading_time_minutes: 0.1,
            speaking_time_minutes: 0.1,
            top_words: [{ word: words[0], count: 1, percent: 100 / words.length }],
          },
        },
      };
    }
    if (params.slug === 'pdf-to-word')
      return {
        data: {
          slug: params.slug,
          result: {
            pages: 2,
            paragraphs: 14,
            filename: 'menu.docx',
            size_text: '12 KB',
            download_url: '/api/tools/file/pdf-to-word?i=1&e=2&s=3',
          },
        },
      };
    if (params.slug === 'brand-name-generator') {
      Object.assign(state.integRuns[params.slug], { used: 2, remaining: 1 });
      return { data: { slug: params.slug, result: { names: [{ name: 'Tideline', rationale: 'The line the sea leaves.' }] } } };
    }
    throw refuse(422, 'TOOL_INPUT', 'Something in the form is not right.');
  },
  'GET /tools/file/:slug': () =>
    file('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'menu.docx', 'a small document'),
  'POST /tools/use': () => [204, null],
};
