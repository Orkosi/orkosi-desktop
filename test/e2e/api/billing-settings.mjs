/**
 * api/billing-settings.mjs — the billing pages and eight of the settings pages: plan, credits, invoices; profile,
 * security, organization, models, webhooks, notifications, instructions, team; and the deletion of a product, which
 * Settings › Products asks. The shapes are the real server's, cut to a few rows; the people, the products and usage
 * examples are invented. The advertised plans mirror the public pricing response. (Referral and the danger zone are pages of the website, not of the app: not here.)
 */
import { ORG } from './core.mjs';
import { file, refuse } from './index.mjs';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNkYPhfz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';
const DAY = 86400000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const paged = (rows, query = {}, meta = {}) => {
  const limit = Number(query.limit) || 50;
  const offset = Number(query.offset) || 0;
  const page = { limit, offset, total: rows.length, has_more: offset + limit < rows.length };
  return { data: rows.slice(offset, offset + limit), page, meta: { ...meta, ...page } };
};
const find = (rows, id, words = 'Not found') => {
  const row = rows.find((r) => String(r.id) === String(id));
  if (!row) throw refuse(404, 'NOT_FOUND', words);
  return row;
};

// ── what is sold ──────────────────────────────────────────────────────────────────────────────────────────────────
const tier = (slug, name, cents, credits, sort, extra = {}) => ({
  id: slug,
  slug,
  name,
  pricing_model: 'fixed',
  price_cents: cents,
  price_label: cents ? `$${cents / 100}` : 'Free',
  price_unit_label: cents ? 'per product a month' : null,
  credits_label: credits,
  is_popular: false,
  features: ['Hosting, database and an agent included', 'Custom domain'],
  cta: `Choose ${name}`,
  sort_order: sort,
  annual_price_cents: cents ? cents * 12 * 0.8 : null,
  annual_savings_percent: cents ? 20 : null,
  ...extra,
});
const TIERS = [
  tier('free', 'Free forever', 0, '300 credits once your e-mail is verified, then 150 every month', 0, {
    billing_model: 'free',
    features: ['One product on an orkosi.app address', 'DeepSeek as the AI model', '50 chat messages a day'],
  }),
  tier('starter', 'Starter', 2500, '2,000 credits every month', 1),
  tier('pro', 'Pro', 10000, '6,000 credits every month', 2, {
    is_popular: true,
    features: ['More tasks at once and higher rate limits', 'Custom domains'],
  }),
];
const AGENCY = {
  slug: 'agency',
  name: 'Agency',
  sold_by: 'call',
  price_cents: 50000,
  price_label: '$500',
  price_unit_label: 'a month',
  credits_monthly: 20000,
  credits_label: '20,000 credits every month',
  features: ['A planning call with our team every month'],
  yearly: { price_cents: 480000, savings_pct: 20 },
  cta: 'Book a call',
};
/** The subscription of a workspace on the free plan: the free row in force, no paid subscription behind it. */
const FREE_SUB = (state) => ({
  ...state.bsSub,
  tier: 'free',
  tier_name: TIERS[0].name,
  effective_tier: 'free',
  status: 'active',
  stripe_subscription_id: null,
  plan_active: false,
  price_label: TIERS[0].price_label,
  credits_label: TIERS[0].credits_label,
  credit_allowance: null,
  pending_downgrade: null,
  paid_ended_at: null,
  cancel_at_period_end: 0,
});
const tierOf = (slug) => TIERS.find((t) => t.slug === slug) || TIERS[0];
const PER_MONTH = { free: 0, starter: 2000, pro: 6000 };
const PACKS = [
  ['credits-2000', '2,000 credits', 2000, true],
  ['credits-500', '5,000 credits', 5000, false],
].map(([slug, name, n, popular], i) => ({
  slug,
  name,
  label: name,
  credits: n,
  credit_cents: n,
  price_cents: n,
  amount_cents: n,
  description: `${name} for your Orkosi account, added to your balance as soon as you pay.`,
  is_popular: popular,
  sort_order: i + 1,
}));
const CARD = { brand: 'visa', last4: '4242', exp_month: 12, exp_year: 2028 };

const lineOf = (appId, slug, name, plan) => ({
  customer_app_id: appId,
  slug,
  name,
  brand: { id: `b-${appId}`, name },
  tier: plan,
  tier_name: tierOf(plan).name,
  extra: plan === 'pro',
  billed: plan !== 'free',
  included: plan === 'starter',
  monthly_cents: tierOf(plan).price_cents,
  pending_price_cents: 0,
  acknowledged: false,
  used_cents: 640,
  trial: false,
  trial_days_left: null,
  trial_expired: false,
  card_trial: null,
  paused: null,
});

const budgetUse = (spent, limit, period) => ({ period, spent_credits: spent, limit_credits: limit });
const evaluation = (row) => ({
  status: 'ok',
  periods: [
    { period: 'day', limit_credits: row?.daily_credits ?? null, spent_credits: 120, exceeded: false },
    { period: 'month', limit_credits: row?.monthly_credits ?? null, spent_credits: 1840, exceeded: false },
  ],
});
const budgetScope = (row) => ({
  budget: { daily_credits: null, monthly_credits: null, hard_stop: true, notify_at_pct: 80, ...row },
  usage: { day: budgetUse(120, row?.daily_credits ?? null, 'day'), month: budgetUse(1840, row?.monthly_credits ?? null, 'month') },
  evaluation: evaluation(row),
});
const budgetView = (state) => ({
  pause_running_over_cap: true,
  timezone: 'Europe/Lisbon',
  credits_per_usd: 100,
  defaults: { daily_credits: null, monthly_credits: null, hard_stop: true, notify_at_pct: 80 },
  account: { row: state.bsBudgets.account, ...budgetScope(state.bsBudgets.account) },
  products: state.bsLines.map((l) => {
    const own = state.bsBudgets[l.customer_app_id] || null;
    return { product_id: l.customer_app_id, name: l.name, has_override: Boolean(own), override: own, ...budgetScope(own) };
  }),
  holds: state.bsHolds,
});

// ── models ────────────────────────────────────────────────────────────────────────────────────────────────────────
const PRESETS = [
  { id: 'price', label: 'Lowest price', description: 'The least expensive model that does the work.' },
  { id: 'balanced', label: 'Balanced', description: 'Good work at a fair price.' },
  { id: 'quality', label: 'Best quality', description: 'The strongest model your plan includes.' },
];
const MODELS = [
  { model_id: 'openrouter/deepseek/deepseek-v4-flash', name: 'DeepSeek V4 Flash', vendor: 'DeepSeek', included: true },
  { model_id: 'openrouter/anthropic/claude-opus-5', name: 'Claude Opus 5', vendor: 'Anthropic', included: false },
];
const USES = [
  ['chat', 'Chat assistant', 'The assistant you talk to in the app and on Telegram.'],
  ['tasks', 'Tasks (code)', 'The agent that builds, reviews and fixes a task.'],
  ['research', 'Research, SEO and copy', 'Keyword research, audits, customer profiles and marketing copy.'],
];
function modelsDoc(state, preset = state.bsModels.preset, everything = false) {
  const m = state.bsModels;
  const uses = USES.map(([id, label, description]) => {
    const own = everything ? null : m.choices[id];
    const model = MODELS.find((x) => x.model_id === own?.model_id) || ((own?.preset || preset) === 'quality' ? MODELS[0] : null);
    return {
      id,
      label,
      description,
      fixed: false,
      choice: own?.model_id
        ? { mode: 'model', preset: null, model_id: own.model_id }
        : own?.preset
          ? { mode: 'preset', preset: own.preset, model_id: null }
          : { mode: 'default', preset, model_id: null },
      runs_on: model
        ? { automatic: false, model_id: model.model_id, name: model.name, vendor: model.vendor, limited_by_plan: !own?.model_id }
        : { automatic: true, model_id: null, name: null, vendor: null, limited_by_plan: false },
      options: MODELS,
      stale_model: null,
      own_key: Boolean(m.key) && id !== 'tasks',
    };
  });
  uses.push({
    id: 'audio',
    label: 'Voice and audio',
    description: 'Voice-over, music and text to speech.',
    fixed: true,
    choice: { mode: 'fixed', preset: null, model_id: null },
    runs_on: { automatic: false, model_id: 'elevenlabs/eleven_v3', name: 'ElevenLabs Premium voice', vendor: 'ElevenLabs' },
    options: [],
    stale_model: null,
    own_key: false,
  });
  return {
    data: {
      scope: { product_slug: 'harbor-cafe', own: m.own },
      default: { preset, source: 'workspace' },
      presets: PRESETS,
      use_cases: uses,
      plan: { all_models_included: false, upgrade_url: '/billing/plans' },
      keys: {
        fee_pct: 10,
        providers: [
          {
            id: 'openrouter',
            name: 'OpenRouter',
            summary: 'One key for every model: Anthropic, OpenAI, Google and the others, billed by OpenRouter to you.',
            key_example: 'sk-or-v1-…',
            use_cases: ['chat', 'research'],
            key: m.key,
          },
        ],
      },
    },
  };
}

// ── webhooks ──────────────────────────────────────────────────────────────────────────────────────────────────────
const event = (name, description, example) => ({ name, group: name.split('.')[0], description, version: 1, wired: true, example });
const CATALOGUE = {
  total: 4,
  groups: [
    {
      key: 'tasks',
      label: 'Tasks',
      description: 'Work your AI team does for you.',
      events: [
        event('task.completed', 'A task was finished.', { task_id: 48213, title: 'Add a pricing page', status: 'done' }),
        event('task.failed', 'A task failed or was cancelled.', { task_id: 48213, title: 'Add a pricing page', status: 'failed' }),
      ],
    },
    {
      key: 'messages',
      label: 'Messages',
      description: 'Conversations in the inbox, on every channel.',
      events: [
        event('message.received', 'Someone wrote to you.', { message_id: 90412, channel: 'whatsapp', text: 'Are you open on Saturday?' }),
      ],
    },
    {
      key: 'test',
      label: 'Test',
      description: 'To try an address.',
      events: [event('webhook.test', 'A test you send yourself.', { hello: 'from Orkosi' })],
    },
  ],
  signing: {
    algorithm: 'HMAC-SHA256',
    signature_header: 'x-webhook-signature',
    timestamp_header: 'x-webhook-timestamp',
    signed_content: '{timestamp}.{raw body}',
    signature_format: 'v1={hex}',
    tolerance_seconds: 300,
    secret_overlap_hours: 24,
  },
  delivery: { attempts: 9, log_retention_days: 30 },
  refused_headers: ['host', 'content-type', 'user-agent', 'cookie'],
};
const deliveryOf = (id, name, result, status, extra = {}) => ({
  id,
  event: name,
  source: 'event',
  result,
  response_status: status,
  error: null,
  duration_ms: 142,
  attempts: 1,
  max_attempts: 9,
  created_at: at(-0.2),
  last_attempt_at: at(-0.2),
  next_attempt_at: null,
  replay_of: null,
  request: {
    headers: { 'content-type': 'application/json', 'x-webhook-event': name },
    body: JSON.stringify({ event: name, data: { task_id: 48213, title: 'Add a pricing page' } }),
  },
  response: { status, headers: { 'content-type': 'text/plain' }, body: status === 200 ? 'ok' : 'The order system is down.', bytes: 24 },
  ...extra,
});
const hook = (state, id) => find(state.bsHooks, id, 'This webhook does not exist any more.');

// ── notifications ─────────────────────────────────────────────────────────────────────────────────────────────────
const notice = (type, label, category, flags, cadence) => ({
  type,
  label,
  category,
  transactional: false,
  digestable: false,
  breakthrough: false,
  ...flags,
  cadence: { ui: 'realtime', ...cadence },
  workspaceCadence: { ui: 'realtime', ...cadence },
  locked: { email: Boolean(flags.transactional), ui: true },
  own: {},
  workspace: {},
});
const NOTICES = [
  notice('task.completed', 'Task completed', 'task', { digestable: true }, { email: 'off', telegram: 'hourly' }),
  notice('task.needs_input', 'Task waiting for you', 'task', { breakthrough: true }, { email: 'realtime', telegram: 'realtime' }),
  notice('deploy.failed', 'Deployment failed', 'deploy', { breakthrough: true }, { email: 'realtime', telegram: 'realtime' }),
  notice('billing.payment_received', 'Payment receipt', 'billing', { transactional: true }, { email: 'realtime', telegram: 'realtime' }),
  notice('billing.balance_low', 'Credits are low', 'billing', {}, { email: 'realtime', telegram: 'realtime' }),
];
const reachDoc = (state) => ({
  data: {
    event: 'task.needs_input',
    channels: state.bsReach,
    line: 'A question reaches you in the app and by e-mail.',
    missing: ['telegram', 'push'],
  },
});

const touch = (name) => ({
  items: [
    { kind: 'deploys', label: 'Deploys and preview environments', keep: false, count: 2, items: [], facts: { environments: 2, queued: 0 } },
    {
      kind: 'domains',
      label: 'Custom domains and DNS',
      keep: false,
      count: 1,
      items: ['harborcafe.example'],
      facts: { domains: ['harborcafe.example'] },
    },
    {
      kind: 'repository',
      label: 'Code repository',
      keep: false,
      count: 1,
      items: ['harbor/cafe'],
      facts: { repositories: ['harbor/cafe'] },
    },
    { kind: 'billing', label: 'Billing history', keep: true, count: 3, items: [], facts: {} },
  ],
  purge_at_if_now: at(7),
  owner: { site: { address: `${name}.orkosi.app` }, clients: { known: 12 }, payments: { connected: false } },
});

export const seed = () => ({
  bsSub: {
    id: 9,
    tier: 'starter',
    tier_name: 'Starter',
    status: 'active',
    stripe_subscription_id: 'sub_test_harbor',
    current_period_start: at(-12),
    current_period_end: at(18),
    cancel_at_period_end: 0,
    price_label: '$25 per product a month',
    credits_label: '2,000 credits every month',
    plan_active: true,
    effective_tier: 'starter',
    interval: 'month',
    pending_downgrade: null,
    pending_tier: null,
    paid_ended_at: null,
    credit_purchase: { allowed: true, reason: null, message: null, plans_url: '/billing/plans' },
    credit_allowance: {
      credits_per_month: 2000,
      label: '2,000 credits every month',
      products: 1,
      not_on_plan: [{ customer_app_id: 5102, name: 'Quay Books' }],
    },
  },
  bsLines: [lineOf(5101, 'harbor-cafe', 'Harbor Cafe', 'starter'), lineOf(5102, 'quay-books', 'Quay Books', 'free')],
  bsEnding: null,
  bsBudgets: { account: { daily_credits: null, monthly_credits: 4000, hard_stop: true, notify_at_pct: 80, source: 'customer' } },
  bsHolds: [{ id: 5531, title: 'Add the winter menu', reason: 'Its estimate would take the month past 4,000 credits.' }],
  bsTopup: { enabled: false, package_slug: 'credits-2000', threshold_credits: 250, max_monthly_topups: 5 },
  bsBought: 0,
  bsPayments: [
    {
      id: 'ch_test_1',
      label: 'Starter plan',
      kind: 'subscription',
      status: 'paid',
      amount_cents: 2500,
      currency: 'usd',
      paid_at: at(-12),
      refunded_cents: 0,
      receipt_url: 'https://pay.example/receipts/ch_test_1',
      product: { name: 'Harbor Cafe' },
      refund: { eligible: true, code: 'GUARANTEE', amount_cents: 2500, message: null, plan_ends: true, credits_back: 2000 },
    },
    {
      id: 'ch_test_2',
      label: '2,000 credits',
      kind: 'credits',
      status: 'paid',
      amount_cents: 2000,
      currency: 'usd',
      paid_at: at(-40),
      refunded_cents: 0,
      receipt_url: null,
      product: null,
      refund: {
        eligible: false,
        code: 'TOO_OLD',
        amount_cents: 2000,
        message: 'This payment is older than 30 days.',
        plan_ends: false,
        credits_back: 0,
      },
    },
  ],
  bsProfile: {
    id: '77',
    email: 'ana@harbor.test',
    username: 'ana',
    name: null,
    display_name: 'Ana',
    avatar_url: null,
    role: 'editor',
    workspace_role: 'owner',
    email_verified_at: at(-80),
    pending_email: null,
    initials: 'AN',
  },
  bsGithub: null,
  bsSessions: [
    {
      id: 's-1',
      ip: '192.0.2.10',
      country: 'PT',
      region: '11',
      device: 'Orkosi for Mac',
      signed_in_at: at(-1),
      last_active_at: at(0),
      impersonated: false,
      current: true,
    },
    {
      id: 's-2',
      ip: '192.0.2.44',
      country: 'ES',
      region: 'MD',
      device: 'Chrome on Windows',
      signed_in_at: at(-20),
      last_active_at: at(-3),
      impersonated: false,
      current: false,
    },
  ],
  bsTwoStep: { totp_enabled: false, enabled_at: null, backup_codes_left: null },
  bsOrg: { id: ORG, tenant_id: ORG, name: 'Harbor', slug: 'harbor', created_at: at(-80), user_role: 'owner', member_count: '3' },
  bsOrgSettings: { allow_auto_scaling: false, timezone: 'Europe/Lisbon', website: 'https://harborcafe.example' },
  bsRules: [{ id: 'r-1', rule: 'Write in British English.' }],
  bsProductRules: { 'harbor-cafe': 'Prices are always shown with VAT.' },
  bsModels: { own: false, preset: 'balanced', choices: { research: { preset: 'price', model_id: null } }, key: null },
  bsOwnTool: false,
  bsHooks: [
    {
      id: 'wh-1',
      name: 'Order system',
      url: 'https://orders.harborcafe.example/hooks/orkosi',
      status: 'active',
      all_events: false,
      events: ['task.completed', 'message.received'],
      header_names: ['x-shop'],
      health: { state: 'healthy', recent_total: 20, recent_ok: 19, success_rate: 95 },
      last_delivery: { at: at(-0.2), ok: true, response_status: 200 },
      disabled_at: null,
      disabled_reason: null,
      previous_secret_valid_until: null,
      created_at: at(-30),
    },
  ],
  bsDeliveries: [
    deliveryOf('d-1', 'task.completed', 'delivered', 200),
    deliveryOf('d-2', 'message.received', 'failed', 503, { attempts: 9 }),
  ],
  bsCompanyHook: null,
  bsEndpoints: [
    {
      id: 'we-1',
      channel: 'slack',
      label: 'Kitchen channel',
      url: 'https://hooks.slack.example/T1/B1',
      email_addresses: null,
      events: '*,lead.received',
      active: true,
      created_at: at(-50),
    },
  ],
  bsNotices: structuredClone(NOTICES),
  bsChannels: [{ channel: 'email', verified: true, config: { address: 'ana@harbor.test' } }],
  bsDigest: {
    digest: 'none',
    digest_hour: 9,
    timezone: 'UTC',
    telegram_digest: 'hourly',
    quiet_hours_enabled: true,
    quiet_start: 22,
    quiet_end: 8,
  },
  bsReach: [
    { channel: 'app', label: 'In the app', connected: true, on: true, locked: true, reaches: true },
    { channel: 'email', label: 'E-mail', connected: true, on: true, address: 'a•••@harbor.test', reaches: true },
    { channel: 'telegram', label: 'Telegram', connected: false, on: true, reaches: false },
    { channel: 'whatsapp', label: 'WhatsApp', connected: false, on: true, available: false, always: false, reaches: false },
    { channel: 'push', label: 'Phone and browser', connected: false, on: true, devices: 0, reaches: false },
  ],
  bsMembers: [
    {
      id: 'm-1',
      user_id: '77',
      username: 'ana',
      email: 'ana@harbor.test',
      display_name: 'Ana',
      avatar_url: null,
      role: 'owner',
      created_at: at(-80),
    },
    {
      id: 'm-2',
      user_id: '78',
      username: 'bruno',
      email: 'bruno@harbor.test',
      display_name: 'Bruno',
      avatar_url: null,
      role: 'member',
      created_at: at(-40),
    },
    {
      id: 'm-3',
      user_id: '79',
      username: 'carla',
      email: 'carla@harbor.test',
      display_name: null,
      avatar_url: null,
      role: 'viewer',
      created_at: at(-10),
    },
  ],
  bsInvites: [
    {
      id: 'i-1',
      tenant_id: ORG,
      email: 'duarte@harbor.test',
      role: 'admin',
      status: 'pending',
      created_at: at(-1),
      expires_at: at(6),
      invited_by_name: 'Ana',
    },
  ],
  bsDeletions: [],
});

const BALANCE = 48200; // the balance the other pages show too
const INVOICE = {
  id: 559,
  uuid: '77e76b52-0000-4000-8000-000000000559',
  invoice_number: 'HARBOR-0012',
  status: 'paid',
  currency: 'usd',
  kind: 'subscription',
  plan_name: 'Starter',
  product_name: 'Harbor Cafe',
  issued_at: at(-12),
  period_start: at(-12),
  period_end: at(18),
  tier: 'starter',
  subtotal_cents: 2500,
  tax_cents: 575,
  total_cents: 3075,
  tokens_included: 500000,
  tokens_used: 620000,
  tokens_overage: 120000,
  has_pdf: true,
  billing_name: 'Harbor Cafe Lda',
  billing_email: 'ana@harbor.test',
  email_sent_at: at(-12),
  notes: null,
  items: [
    {
      item_type: 'subscription',
      description: '1 × Orkosi Starter (at $25.00 / month)',
      quantity: 1,
      unit_price_cents: 2500,
      amount_cents: 2500,
    },
  ],
  created_at: at(-12),
  refund_state: null,
  refunded_cents: 0,
};
const LEDGER = [
  {
    id: 3,
    days: -0.5,
    type: 'debit',
    cents: -140,
    after: 48200,
    description: 'Task: Add the winter menu',
    model: 'DeepSeek V4 Pro',
    task: 5530,
  },
  {
    id: 2,
    days: -2,
    type: 'debit',
    cents: -60,
    after: 48340,
    description: 'Chat with the assistant',
    model: 'DeepSeek V4 Flash',
    task: null,
  },
  {
    id: 1,
    days: -12,
    type: 'deposit',
    cents: 2000,
    after: 48400,
    description: 'Starter plan: credits of the month',
    model: null,
    task: null,
  },
];

const appLine = (state, id) => {
  const line = state.bsLines.find((l) => String(l.customer_app_id) === String(id));
  if (!line) throw refuse(404, 'NOT_FOUND', 'Product not found');
  return line;
};
const pickOf = (line, slug) => {
  const from = tierOf(line.tier);
  const to = tierOf(slug);
  const side = (t) => ({ tier: t.slug, tier_name: t.name, monthly_cents: t.price_cents, credits_per_month: PER_MONTH[t.slug] ?? 0 });
  const paid = to.price_cents > from.price_cents;
  return {
    product_name: line.name,
    kind: to.slug === 'free' ? 'stop' : from.price_cents ? (paid ? 'upgrade' : 'downgrade') : 'start',
    already: from.slug === to.slug,
    from: side(from),
    to: side(to),
    ack: to.price_cents ? { amount_cents: to.price_cents } : null,
    charge: paid
      ? {
          state: 'charged',
          today_cents: to.price_cents,
          tax_cents: 575,
          total_cents: to.price_cents + 575,
          full_price: true,
          card_brand: 'visa',
          card_last4: '4242',
        }
      : { state: 'not_charged', reason: 'nothing_to_charge' },
  };
};
const meters = (scale = 1) => ({
  lambda_invocations: {
    label: 'Requests to your site',
    unit: 'calls',
    metered: true,
    used: 412000 * scale,
    included: 500000,
    overage: { excess: 0, overage_cost_usd: 0 },
  },
  storage_gb: {
    label: 'Storage',
    unit: 'GB',
    metered: true,
    used: 0.62 * scale,
    included: 10,
    overage: { excess: 0, overage_cost_usd: 0 },
  },
  build_minutes: {
    label: 'Build minutes',
    unit: 'minutes',
    metered: true,
    used: 330 * scale,
    included: 300,
    overage: { excess: scale === 1 ? 30 : 0, overage_cost_usd: scale === 1 ? 0.25 : 0 },
  },
  bandwidth_gb: { label: 'Bandwidth', unit: 'GB', metered: false, used: 0, included: 50, overage: { excess: 0, overage_cost_usd: 0 } },
});
const orgOf = (id) => {
  if (id !== ORG) throw refuse(404, 'NOT_FOUND', 'Organization not found');
};
const productOf = (state, slug) => {
  const product = state.products.find((p) => p.slug === slug);
  if (!product) throw refuse(404, 'NOT_FOUND', 'Product not found');
  return product;
};
const named = (state, slug, body) => {
  const product = productOf(state, slug);
  if (body.confirm_name !== product.name) throw refuse(400, 'NAME_MISMATCH', 'Type the exact name of the product to delete it.');
  return product;
};

export const routes = {
  // ── billing: the plan ───────────────────────────────────────────────────────────────────────────────────────────
  // (a run on the free plan, api/free-plan.mjs: the subscription is the free row's, with nothing of a paid one)
  'GET /billing/subscription': ({ state }) => ({ data: state.fp?.on ? FREE_SUB(state) : state.bsSub }),
  'GET /billing/plan-summary': ({ state }) => ({
    data: {
      tier: state.bsSub.tier,
      usage: { products: { current: state.products.length }, open_tasks: { current: 3, limit: null, unlimited: true, running: 1 } },
    },
  }),
  'GET /billing/payment-method': () => ({ data: { has_payment_method: true, payment_method: CARD } }),
  // (`meta.free_plan.open`: whether a new person may start on the free plan; a run turns it on in `state.fp`)
  'GET /pricing': ({ state }) => {
    const out = paged(TIERS);
    return { ...out, meta: { ...out.meta, agency: AGENCY, free_plan: { open: Boolean(state.fp?.open) } } };
  },
  'GET /billing/tiers': () => paged(TIERS),
  'GET /billing/change-plan/preview': ({ query, state }) => {
    const to = tierOf(query.tier);
    const from = tierOf(state.bsSub.tier);
    const up = to.price_cents > from.price_cents;
    return {
      data: {
        direction: up ? 'upgrade' : 'downgrade',
        from: from.slug,
        from_name: from.name,
        to: to.slug,
        to_name: to.name,
        effective: up ? 'immediate' : 'at_period_end',
        effective_at: up ? null : state.bsSub.current_period_end,
        interval: query.interval || 'month',
        payer: 'self',
        bills_now: up,
        charge_today_cents: up ? 3690 : 0,
        tax_today_cents: up ? 690 : 0,
        next_price_label: `$${to.price_cents / 100} a month`,
        credits_now: up ? 5000 : 0,
        credits_label: to.credits_label,
      },
    };
  },
  'POST /billing/change-plan': ({ body, state }) => {
    if (body.tier === 'pro' && body.interval === 'year') throw refuse(402, 'CARD_DECLINED', 'Your card was declined. Nothing was charged.');
    const to = tierOf(body.tier);
    Object.assign(state.bsSub, {
      tier: to.slug,
      effective_tier: to.slug,
      tier_name: to.name,
      price_label: `${to.price_label} per product a month`,
    });
    return { direction: 'upgrade', effective: 'immediate', tier: to.slug };
  },
  'POST /billing/resume-subscription': ({ state }) => {
    state.bsSub.cancel_at_period_end = 0;
    return { data: { ok: true } };
  },
  'POST /billing/cancel-subscription': ({ state }) => {
    state.bsSub.cancel_at_period_end = 1;
    return { data: { ends_at: state.bsSub.current_period_end } };
  },
  'POST /billing/portal': () => ({ url: 'https://pay.example/portal' }),
  'POST /billing/payment-method/setup': () => ({ url: 'https://pay.example/card' }),
  'GET /billing/cancel-options': ({ state }) => ({
    data: {
      can_manage: true,
      can_cancel_plan: true,
      subscription: {
        live: true,
        plan_name: tierOf(state.bsSub.tier).name,
        cancel_at_period_end: Boolean(state.bsSub.cancel_at_period_end),
        current_period_end: state.bsSub.current_period_end,
        restore_days: 7,
        deletes_after_restore: true,
      },
      monthly_total_cents: state.bsLines.reduce((sum, l) => sum + l.monthly_cents, 0),
      products: state.bsLines.map((l) => ({
        customer_app_id: l.customer_app_id,
        name: l.name,
        slug: l.slug,
        brand: l.brand,
        tier_name: l.tier_name,
        price_cents: l.monthly_cents,
        state: 'active',
        ends_at: null,
        cancellable: l.monthly_cents > 0 && !state.bsSub.cancel_at_period_end,
        ends_subscription: true,
        monthly_total_after_cents: 0,
      })),
      reasons: [
        { code: 'too_expensive', label: 'It costs too much' },
        { code: 'not_using_enough', label: 'I am not using it enough' },
      ],
      reason_comment_max: 1000,
    },
  }),
  // each product's own plan
  'GET /billing/products': ({ state }) => ({
    data: {
      plan: state.bsSub.tier,
      plan_name: state.bsSub.tier_name,
      plan_price_cents: 2500,
      period_start: at(-12),
      lines: state.bsLines,
      monthly_total_cents: state.bsLines.reduce((sum, l) => sum + l.monthly_cents, 0),
      plan_unattached_cents: 0,
      pending_lines_cents: 0,
      unattributed_used_cents: 60,
    },
  }),
  'GET /billing/products/:id/preview': ({ params, query, state }) => ({ data: pickOf(appLine(state, params.id), query.tier) }),
  'PATCH /billing/products/:id': ({ params, body, state }) => {
    const line = appLine(state, params.id);
    const pick = pickOf(line, body.tier);
    if (pick.ack && body.price_ack_cents !== pick.ack.amount_cents)
      throw refuse(409, 'PRICE_CHANGED', 'The price has changed. Look at it again.');
    Object.assign(line, lineOf(line.customer_app_id, line.slug, line.name, body.tier));
    return { data: { line, charge: { state: pick.charge.state, paid_cents: pick.charge.total_cents ?? 0 } } };
  },
  'POST /billing/products/:id/cancel': ({ state }) => ({ data: { ends_at: state.bsSub.current_period_end } }),
  'POST /billing/products/:id/resume': () => ({ data: { ok: true } }),
  // budgets and the meter
  'GET /billing/budgets': ({ state }) => ({ data: budgetView(state) }),
  'PUT /billing/budgets': ({ body, state }) => {
    const { product_id: id, ...row } = body;
    state.bsBudgets[id ?? 'account'] = { ...row, notify_at_pct: 80, source: 'customer' };
    const resumed = !row.monthly_credits || row.monthly_credits > 4000 ? state.bsHolds.splice(0) : [];
    return { data: { saved: true, resumed, still_held: state.bsHolds, ...budgetView(state) } };
  },
  'POST /billing/budgets/holds/:id/resume': () => {
    throw refuse(409, 'BUDGET_REACHED', 'The budget is still reached. Raise it, then resume the task.');
  },
  'GET /billing/meter': ({ state }) => ({
    data: {
      plan: 'starter',
      plan_name: 'Starter',
      meters: meters(),
      products: state.bsLines.map((l) => ({ product_id: l.customer_app_id, name: l.name, plan_name: l.tier_name, meters: meters(0.5) })),
      alerts: state.raAlerts || [],
      spend_cap: state.raCap || null,
    },
  }),

  // ── billing: credits ────────────────────────────────────────────────────────────────────────────────────────────
  'GET /credits/balance': ({ state }) => {
    // on the free plan with its credits used up, the balance agrees with the meter: nothing left
    const cents = state.fp?.on && state.fp.reached?.credits ? 0 : BALANCE + state.bsBought;
    return {
      data: {
        balance: cents / 100,
        credits: cents,
        balance_cents: cents,
        free_cents: Math.max(0, cents - 200),
        credits_per_dollar: 100,
        reserved: { reserved_cents: 200, reserved_by: [{ task_id: 5530, title: 'Add the winter menu', reserved_cents: 200 }] },
        held_for_credits: 0,
        setup_owed_cents: 0,
        lifetime_deposited_cents: 52000,
        lifetime_consumed_cents: 3800,
        daily_burn_rate_cents: 64,
        billing_exempt: false,
        transactions: [],
      },
    };
  },
  'GET /billing/credits': ({ state }) => ({
    data: {
      purchased_remaining: 47200 + state.bsBought,
      bonus_remaining: 1000,
      usage_this_month: 1840,
      period_start: at(-12),
      credits_per_dollar: 100,
    },
  }),
  'GET /credits/packages': () => paged(PACKS),
  'GET /credits/offer': () => ({ data: { offer: null, reason: 'none' } }),
  'POST /credits/purchase': ({ body }) => {
    if (body.package_slug === 'credits-500')
      throw refuse(429, 'TOO_MANY', 'You started several payments already. Wait a minute and try again.');
    return { data: { sessionId: 'cs_test_1', url: 'https://pay.example/checkout/cs_test_1' } };
  },
  'GET /billing/checkout/verify': ({ state }) => {
    state.bsBought = 2000;
    return { data: { paid: true, credits: 2000 } };
  },
  'GET /billing/credit-auto-topup': ({ state }) => ({
    data: {
      configured: true,
      ...state.bsTopup,
      monthly_topup_count: 1,
      has_payment_method: true,
      payment_method: CARD,
      last_failure_at: null,
      last_failure_reason: null,
      available_packages: PACKS,
    },
  }),
  'PUT /billing/credit-auto-topup': ({ body, state }) => ({ data: Object.assign(state.bsTopup, body) }),
  // (the real rows carry `cents` beside `credits`, and the answer its bounds and a teammate view: services/credit-usage.js)
  'GET /credits/usage-breakdown': ({ query }) => ({
    data: {
      days: Number(query.days) || 30,
      from: at(1 - (Number(query.days) || 30)),
      to: at(0),
      credits_per_dollar: 100,
      totals: { cents: 1840, credits: 1840, count: 214 },
      by_day: Array.from({ length: Number(query.days) || 30 }, (_, n) => ({
        day: at(n + 1 - (Number(query.days) || 30)).slice(0, 10),
        cents: n % 4 === 1 ? 0 : (n * 37) % 120,
        credits: n % 4 === 1 ? 0 : (n * 37) % 120,
        count: n % 4 === 1 ? 0 : 7,
      })),
      by_category: [
        { category: 'tasks', label: 'Agent tasks', cents: 1500, credits: 1500, count: 90 },
        { category: 'chat', label: 'Chat', cents: 340, credits: 340, count: 124 },
        { category: 'refunds', label: 'Refunds', cents: -60, credits: -60, count: 2 },
      ],
      by_model: [
        {
          model: 'deepseek/deepseek-v4-pro',
          model_label: 'DeepSeek V4 Pro',
          provider_label: 'AI model',
          cents: 1200,
          credits: 1200,
          count: 60,
        },
        {
          model: 'deepseek/deepseek-v4-flash',
          model_label: 'DeepSeek V4 Flash',
          provider_label: 'AI model',
          cents: 640,
          credits: 640,
          count: 154,
        },
      ],
      by_product: [
        { customer_app_id: 5101, product_name: 'Harbor Cafe', cents: 1700, credits: 1700, count: 180 },
        { customer_app_id: null, product_name: null, cents: 140, credits: 140, count: 34 },
      ],
      by_user: [
        { user_id: '77', username: 'ana', email: 'ana@harbor.test', cents: 1800, credits: 1800, count: 203 },
        { user_id: '78', username: 'bruno', email: 'bruno@harbor.test', cents: 40, credits: 40, count: 11 },
      ],
    },
  }),
  'GET /credits/usage-summary': () => ({
    data: {
      by_model: [
        {
          model_label: 'DeepSeek V4 Pro',
          provider_label: 'DeepSeek',
          call_count: 60,
          total_input_tokens: 1840000,
          total_output_tokens: 96000,
          total_cents: 1200,
        },
      ],
      totals: {},
    },
  }),
  'GET /credits/history': ({ query }) =>
    paged(
      LEDGER.map((r) => ({
        id: r.id,
        date: at(r.days),
        type: r.type,
        task_id: r.task,
        task_title: r.description,
        description: r.description,
        credits_used: Math.abs(r.cents),
        balance_after: r.after,
        actor_name: 'Ana',
      })),
      query,
    ),
  'GET /credits/transactions': ({ query }) =>
    paged(
      LEDGER.map((r) => ({
        id: r.id,
        created_at: at(r.days),
        type: r.type,
        description: r.description,
        amount_cents: r.cents,
        balance_after_cents: r.after,
        model_label: r.model,
        input_tokens: r.model ? 18000 : 0,
        output_tokens: r.model ? 900 : 0,
      })),
      query,
    ),
  'GET /credits/task-history': ({ query }) =>
    paged(
      [
        {
          task_id: '5530',
          title: 'Add the winter menu',
          status: 'in_progress',
          created_at: at(-0.5),
          estimated_credits: 200,
          charged_credits: 140,
          refunded_credits: 0,
          delta_credits: null,
        },
        {
          task_id: '5529',
          title: 'Fix the opening hours',
          status: 'done',
          created_at: at(-3),
          estimated_credits: 80,
          charged_credits: 64,
          refunded_credits: 6,
          delta_credits: -16,
        },
      ],
      query,
      { totals: { estimated_credits: 280, charged_credits: 204 }, credits_per_usd: 100 },
    ),
  'GET /credits/per-task/:id/charges': () => paged([{ id: 1, kind: 'usage', label: 'Writing the code', created_at: at(-3), credits: 64 }]),

  // ── billing: invoices ───────────────────────────────────────────────────────────────────────────────────────────
  'GET /billing/dashboard/invoices': ({ query }) =>
    paged(
      [
        INVOICE,
        {
          ...INVOICE,
          id: 541,
          invoice_number: 'HARBOR-0011',
          issued_at: at(-42),
          period_start: at(-42),
          period_end: at(-12),
          has_pdf: false,
          refund_state: 'partly_refunded',
          refunded_cents: 500,
        },
      ].filter((i) => !query.status || i.status === query.status),
      query,
    ),
  'GET /billing/dashboard/invoices/:id/pdf': () => file('application/pdf', 'HARBOR-0012.pdf', '%PDF-1.4\n% a test\n'),
  'GET /billing/dashboard/balance': ({ state }) => ({
    data: {
      current_month_spend_cents: 1840,
      subscription: state.bsSub,
      plan_active: true,
      period_from: state.bsSub.current_period_start,
      period_kind: 'subscription',
    },
  }),
  'GET /billing/payments': ({ state }) => ({
    data: { payments: state.bsPayments, guarantee: { open: true, until: at(2) }, refreshing: false, pending: false },
  }),
  'POST /billing/refunds': ({ body, state }) => {
    const p = find(state.bsPayments, body.charge_id);
    if (!p.refund.eligible) throw refuse(409, 'REFUND_NEEDS_REVIEW', 'Your request is with the team. They answer within a working day.');
    Object.assign(p, {
      status: 'refunded',
      refunded_cents: p.amount_cents,
      refund: { ...p.refund, eligible: false, code: 'ALREADY_REFUNDED' },
    });
    return { data: { refunded: true } };
  },

  // ── settings: the person ────────────────────────────────────────────────────────────────────────────────────────
  'GET /profile': ({ state }) => ({ data: state.bsProfile }),
  'PATCH /profile': ({ body, state }) => {
    if (body.github_username !== undefined) state.bsGithub = body.github_username;
    if (body.display_name === 'Orkosi') throw refuse(400, 'NAME_TAKEN', 'This name is kept for Orkosi itself. Choose another.');
    if (body.display_name) {
      state.bsProfile.display_name = body.display_name;
      state.me = { ...state.me, display_name: body.display_name }; // who is signed in, asked again, has the new name
    }
    return { data: state.bsProfile };
  },
  'POST /profile/avatar': ({ files, state }) => {
    if (!files.length) throw refuse(400, 'NO_FILE', 'Choose a picture.');
    state.bsProfile.avatar_url = PIXEL;
    return { data: { avatar_url: PIXEL } };
  },
  'DELETE /profile/avatar': ({ state }) => {
    state.bsProfile.avatar_url = null;
    return { data: { avatar_url: null } };
  },
  'POST /profile/email': ({ body, state }) => {
    if (body.current_password !== 'right-password') throw refuse(403, 'CURRENT_PASSWORD_INCORRECT', 'Current password is incorrect');
    state.bsProfile.pending_email = body.email;
    return { data: { pending_email: body.email } };
  },
  'GET /profile/github': ({ state }) => ({
    data: {
      username: state.bsGithub,
      repos: { total: state.bsGithub ? 1 : 0, open: state.bsGithub ? 1 : 0, failed: 0 },
      connect: 'username',
    },
  }),
  'POST /profile/github/connect': () => ({ data: { url: '/api/auth/oauth/initiate?ticket=not-a-ticket' } }),
  'GET /account/sessions': ({ state }) => paged(state.bsSessions),
  'DELETE /account/sessions/:id': ({ params, state }) => {
    find(state.bsSessions, params.id);
    state.bsSessions = state.bsSessions.filter((s) => s.id !== params.id);
    return { data: { revoked: true } };
  },
  'POST /auth/change-password': ({ body }) => {
    if (body.current_password !== 'right-password') throw refuse(401, 'CURRENT_PASSWORD_INCORRECT', 'Current password is incorrect');
    return { data: { ok: true } };
  },
  'GET /auth/2fa/status': ({ state }) => ({ ok: true, data: state.bsTwoStep }),
  'POST /auth/2fa/setup': () => ({ data: { qr_code: PIXEL, secret: 'HARBORTESTKEY234', backup_codes: ['1a2b3c4d', '5e6f7a8b'] } }),
  'POST /auth/2fa/verify': ({ body, state }) => {
    if (body.code !== '123456') throw refuse(400, 'INVALID_CODE', 'That code is not right. Check the clock of your phone.');
    state.bsTwoStep = { totp_enabled: true, enabled_at: at(0), backup_codes_left: 2 };
    return { ok: true, data: state.bsTwoStep };
  },
  'POST /auth/2fa/disable': ({ body, state }) => {
    if (body.code !== '123456') throw refuse(400, 'INVALID_CODE', 'That code is not right. Check the clock of your phone.');
    state.bsTwoStep = { totp_enabled: false, enabled_at: null, backup_codes_left: null };
    return { ok: true, data: state.bsTwoStep };
  },

  // ── settings: the workspace and its team ────────────────────────────────────────────────────────────────────────
  'GET /organizations': ({ state }) => paged([state.bsOrg]),
  'PATCH /organizations/:id': ({ params, body, state }) => {
    orgOf(params.id);
    if (body.slug === 'quay') throw refuse(409, 'SLUG_TAKEN', 'Another organization uses this short name.');
    return { data: Object.assign(state.bsOrg, body) };
  },
  'GET /organizations/:id/settings': ({ params, state }) => {
    orgOf(params.id);
    return { data: { id: ORG, settings: state.bsOrgSettings } };
  },
  'PATCH /organizations/:id/settings': ({ body, state }) => ({
    data: { id: ORG, settings: Object.assign(state.bsOrgSettings, body.settings) },
  }),
  'POST /organizations/:id/leave': () => {
    throw refuse(409, 'LAST_OWNER', 'You are the only owner. Make someone else an owner first.');
  },
  'GET /organizations/:id/members': ({ params, state }) => {
    orgOf(params.id);
    return paged(state.bsMembers);
  },
  'PATCH /organizations/:id/members/:userId': ({ params, body, state }) => {
    const member = state.bsMembers.find((m) => m.user_id === params.userId);
    if (!member) throw refuse(404, 'NOT_FOUND', 'Member not found');
    return { data: Object.assign(member, { role: body.role }) };
  },
  'DELETE /organizations/:id/members/:userId': ({ params, state }) => {
    if (params.userId === '77') throw refuse(400, 'SELF_REMOVAL', 'You cannot remove yourself.');
    state.bsMembers = state.bsMembers.filter((m) => m.user_id !== params.userId);
    return { data: { removed: true } };
  },
  'GET /organizations/:id/invites': ({ state }) => paged(state.bsInvites),
  'POST /organizations/:id/invites': ({ body, state }) => {
    if (state.bsMembers.some((m) => m.email === body.email))
      throw refuse(409, 'ALREADY_MEMBER', 'This person is already a member of this organization.');
    const invite = {
      id: `i-${state.bsInvites.length + 1}`,
      tenant_id: ORG,
      ...body,
      status: 'pending',
      created_at: at(0),
      expires_at: at(7),
      invited_by_name: 'Ana',
    };
    state.bsInvites.push(invite);
    return [201, { data: { ...invite, email_delivery: 'sent' } }];
  },
  'DELETE /organizations/:id/invites/:inviteId': ({ params, state }) => {
    state.bsInvites = state.bsInvites.filter((i) => i.id !== params.inviteId);
    return { data: { cancelled: true } };
  },
  'GET /customer/rules': ({ state }) => ({ rules: state.bsRules, count: state.bsRules.length, max: 5 }),
  'POST /customer/rules': ({ body, state }) => {
    const rule = { id: `r-${state.bsRules.length + 1}-new`, rule: body.rule };
    state.bsRules.push(rule);
    return [201, { rule }];
  },
  'PATCH /customer/rules/:id': ({ params, body, state }) => ({ rule: Object.assign(find(state.bsRules, params.id), { rule: body.rule }) }),
  'DELETE /customer/rules/:id': ({ params, state }) => {
    state.bsRules = state.bsRules.filter((r) => r.id !== params.id);
    return { ok: true };
  },
  'GET /customer/product-rules': ({ query, state }) => productRules(state, query.product_slug),
  'PATCH /customer/product-rules': ({ body, state }) => {
    state.bsProductRules[body.product_slug] = body.instructions;
    return productRules(state, body.product_slug);
  },

  // ── settings: models ────────────────────────────────────────────────────────────────────────────────────────────
  'GET /settings/models': ({ state }) => modelsDoc(state),
  'GET /settings/models/preview': ({ query, state }) => modelsDoc(state, query.preset, query.everything === 'true'),
  'PUT /settings/models/preferences/default': ({ body, state }) => {
    state.bsModels.preset = body.preset;
    if (body.everything) state.bsModels.choices = {};
    return modelsDoc(state);
  },
  'PUT /settings/models/preferences/:useCase': ({ params, body, state }) => {
    if (MODELS.some((m) => m.model_id === body.model_id && !m.included))
      throw refuse(403, 'MODEL_NOT_IN_PLAN', 'Claude Opus 5 is not in the Starter plan. Move to a higher plan to use it.');
    if (body.preset || body.model_id) state.bsModels.choices[params.useCase] = body;
    else delete state.bsModels.choices[params.useCase];
    return modelsDoc(state);
  },
  'PUT /settings/models/setup': ({ body, state }) => {
    state.bsModels.own = body.own;
    return modelsDoc(state);
  },
  'POST /settings/models/keys': ({ body, state }) => {
    if (!String(body.api_key).startsWith('sk-or-')) throw refuse(400, 'KEY_REFUSED', 'OpenRouter did not accept this key.');
    state.bsModels.key = {
      hint: '…0001',
      status: 'active',
      verified_at: at(0),
      last_error: null,
      usage: { calls: 12, provider_cost_usd: 1.5, fee_usd: 0.15 },
    };
    return modelsDoc(state);
  },
  'PATCH /settings/models/keys/:provider': ({ body, state }) => {
    state.bsModels.key.status = body.paused ? 'paused' : 'active';
    return modelsDoc(state);
  },
  'DELETE /settings/models/keys/:provider': ({ state }) => {
    state.bsModels.key = null;
    return modelsDoc(state);
  },
  'GET /customer-apps/:appId/github-access': ({ state }) => ({
    data: {
      // (`ownToolAsked`: a person who never gave a GitHub name, as on a first product)
      username: state.ownToolAsked ? state.bsGithub : 'ana-harbor',
      status: 'granted',
      permission: 'pull',
      repo: 'harbor/cafe',
      error: null,
      own_tool: state.bsOwnTool,
      own_tool_open: true,
      own_branch_prefix: 'own/',
    },
  }),
  'PUT /customer-apps/:appId/github-access/own-tool': ({ body, state }) => {
    state.bsOwnTool = body.on;
    return { data: { own_tool: body.on } };
  },

  // ── settings: webhooks ──────────────────────────────────────────────────────────────────────────────────────────
  'GET /settings/webhooks': ({ query, state }) =>
    paged(
      state.bsHooks.filter(
        (w) =>
          (!query.status || w.status === query.status) && (!query.q || `${w.name} ${w.url}`.toLowerCase().includes(query.q.toLowerCase())),
      ),
      query,
      { used: state.bsHooks.length, max: 20 },
    ),
  'GET /settings/webhooks/meta/events': () => ({ data: CATALOGUE }),
  'POST /settings/webhooks': ({ body, state }) => {
    if (body.url.includes('internal')) throw refuse(400, 'VALIDATION_ERROR', 'The address must be reachable from the internet.');
    const { headers, ...rest } = body;
    const endpoint = {
      id: `wh-${state.bsHooks.length + 1}`,
      ...rest,
      header_names: headers.map((h) => h.name),
      status: 'active',
      health: { state: 'none', recent_total: 0, recent_ok: 0, success_rate: null },
      last_delivery: null,
      previous_secret_valid_until: null,
      created_at: at(0),
    };
    state.bsHooks.unshift(endpoint);
    return [201, { data: { ...endpoint, secret: 'whsec_not_a_real_secret_0001' } }];
  },
  'GET /settings/webhooks/:id': ({ params, state }) => ({ data: hook(state, params.id) }),
  'PATCH /settings/webhooks/:id': ({ params, body, state }) => {
    const { headers, ...rest } = body;
    return { data: Object.assign(hook(state, params.id), rest, headers ? { header_names: headers.map((h) => h.name) } : {}) };
  },
  'DELETE /settings/webhooks/:id': ({ params, state }) => {
    state.bsHooks = state.bsHooks.filter((w) => w.id !== hook(state, params.id).id);
    return { data: { deleted: true } };
  },
  'POST /settings/webhooks/:id/secret': ({ params, state }) => {
    const endpoint = Object.assign(hook(state, params.id), { previous_secret_valid_until: at(1) });
    return { data: { ...endpoint, secret: 'whsec_not_a_real_secret_0002', overlap_hours: 24 } };
  },
  'POST /settings/webhooks/:id/test': ({ params, body, state }) => {
    hook(state, params.id);
    const sent = deliveryOf(`d-${state.bsDeliveries.length + 1}`, body.event, 'delivered', 200, { source: 'test', created_at: at(0) });
    state.bsDeliveries.unshift(sent);
    return { data: sent };
  },
  'GET /settings/webhooks/:id/deliveries': ({ query, state }) =>
    paged(
      state.bsDeliveries.filter((d) => (!query.event || d.event === query.event) && (!query.result || d.result === query.result)),
      query,
    ),
  'GET /settings/webhooks/:id/deliveries/:did': ({ params, state }) => ({ data: find(state.bsDeliveries, params.did) }),
  'POST /settings/webhooks/:id/deliveries/:did/redeliver': ({ params, state }) => {
    const old = find(state.bsDeliveries, params.did);
    const next = deliveryOf(`d-${state.bsDeliveries.length + 1}`, old.event, 'delivered', 200, {
      source: 'replay',
      replay_of: old.id,
      created_at: at(0),
    });
    state.bsDeliveries.unshift(next);
    return { data: next };
  },
  'POST /settings/webhooks/:id/deliveries/redeliver-failed': ({ state }) => ({
    data: { queued: state.bsDeliveries.filter((d) => d.result === 'failed').length, limit: 500 },
  }),
  'GET /customer-webhooks': ({ state }) => ({ webhook_url: state.bsCompanyHook, configured: Boolean(state.bsCompanyHook) }),
  'PATCH /customer-webhooks': ({ body, state }) => {
    state.bsCompanyHook = body.webhook_url;
    return { ok: true, webhook_url: body.webhook_url, webhook_secret: 'whsec_not_a_real_secret_0003' };
  },
  'DELETE /customer-webhooks': ({ state }) => {
    state.bsCompanyHook = null;
    return { ok: true };
  },
  'POST /customer-webhooks/test': () => ({ result: { ok: true, status: 200 } }),
  'GET /webhook-notifications': ({ state }) => paged(state.bsEndpoints),
  'GET /webhook-notifications/meta/events': () => ({
    data: {
      events: ['task.completed', 'task.failed', 'webhook.test', 'lead.received'],
      channels: ['webhook', 'slack', 'discord', 'email'],
      business: [{ type: 'lead.received', label: 'A contact form message arrives' }],
    },
  }),
  'POST /webhook-notifications': ({ body, state }) => {
    const endpoint = {
      id: `we-${state.bsEndpoints.length + 1}`,
      ...body,
      events: [body.events].flat().join(','),
      active: true,
      created_at: at(0),
    };
    state.bsEndpoints.push(endpoint);
    return [201, { data: { ...endpoint, secret: body.channel === 'webhook' ? 'whsec_not_a_real_secret_0004' : null } }];
  },
  'PATCH /webhook-notifications/:id': ({ params, body, state }) => ({ data: Object.assign(find(state.bsEndpoints, params.id), body) }),
  'DELETE /webhook-notifications/:id': ({ params, state }) => {
    state.bsEndpoints = state.bsEndpoints.filter((w) => w.id !== params.id);
    return { data: { message: 'Endpoint removed' } };
  },
  'POST /webhook-notifications/:id/test': () => ({ data: { message: 'Test event dispatched' } }),
  'GET /webhook-notifications/:id/logs': ({ query }) =>
    paged(
      [
        {
          id: 'l-1',
          event_type: 'task.completed',
          status: 'delivered',
          response_status: 200,
          duration_ms: 88,
          attempt: 1,
          created_at: at(-1),
        },
      ],
      query,
    ),
  'POST /webhook-notifications/:id/logs/:logId/redeliver': () => ({ data: { ok: true } }),

  // ── settings: notifications ─────────────────────────────────────────────────────────────────────────────────────
  // (the Channels page reads the same route: `telegram` is what its own file keeps)
  'GET /notifications/preferences': ({ state }) => ({
    data: {
      categories: ['ci_cd', 'health', 'deploy', 'task', 'billing', 'security', 'system'],
      cadences: ['realtime', 'hourly', 'daily', 'weekly', 'off'],
      events: state.bsNotices,
      channels: state.bsChannels,
      digest: state.bsDigest,
      preferences: [],
      telegram: state.integTelegram ?? null,
      role: 'owner',
      can_edit_workspace: true,
    },
  }),
  'PUT /notifications/preferences': ({ body, state }) => {
    for (const p of body.preferences) {
      const e = state.bsNotices.find((n) => n.type === p.event_type);
      const [rules, cadence] = body.scope === 'tenant' ? [e.workspace, e.workspaceCadence] : [e.own, e.cadence];
      if (p.cadence === 'inherit') delete rules[p.channel];
      else rules[p.channel] = cadence[p.channel] = p.cadence;
    }
    return { data: { updated: body.preferences.length } };
  },
  'PUT /notifications/preferences/digest': ({ body, state }) => ({ data: Object.assign(state.bsDigest, body) }),
  'POST /notifications/preferences/preset': ({ body }) => ({ data: { preset: body.preset, updated: 3 } }),
  'POST /notifications/channels/email': ({ state }) => {
    state.bsChannels = [{ channel: 'email', verified: true, config: { address: 'ana@harbor.test' } }];
    return { data: { verified: true, email: 'ana@harbor.test' } };
  },
  'DELETE /notifications/channels/:channel': ({ params, state }) => {
    state.bsChannels = state.bsChannels.filter((c) => c.channel !== params.channel);
    return { data: { removed: true } };
  },
  'GET /notifications/need-reach': ({ state }) => reachDoc(state),
  'PUT /notifications/need-reach': ({ body, state }) => {
    Object.assign(
      state.bsReach.find((c) => c.channel === body.channel),
      { on: body.on, reaches: body.on },
    );
    return reachDoc(state);
  },

  // ── a product deleted or kept (Settings › Products; the website's danger zone is not a page of the app) ────────
  'GET /products/deletions/pending': ({ state }) => paged(state.bsDeletions),
  'GET /products/:slug/deletion': ({ params, state }) => {
    const product = productOf(state, params.slug);
    const request = state.bsDeletions.find((d) => d.product_slug === params.slug) || null;
    return {
      data: { product: { id: product.id, slug: product.slug, name: product.name }, touch: touch(product.slug), can_delete: true, request },
    };
  },
  'POST /products/:slug/deletion': ({ params, body, state }) => {
    const product = named(state, params.slug, body);
    const row = { id: `del-${product.id}`, product_slug: product.slug, product_name: product.name, purge_at: at(7) };
    state.bsDeletions.push(row);
    return { data: row };
  },
  'POST /products/:slug/deletion/now': ({ params, body, state }) => {
    named(state, params.slug, body);
    return { data: { purge_at: at(0) } };
  },
  'POST /products/:slug/deletion/restore': ({ params, state }) => {
    state.bsDeletions = state.bsDeletions.filter((d) => d.product_slug !== params.slug);
    return { data: { restored: true } };
  },
};

function productRules(state, slug) {
  const instructions = state.bsProductRules[slug] || '';
  const rules = instructions
    .split('\n')
    .filter(Boolean)
    .map((rule, n) => ({ id: `p-${n}`, rule }));
  return { product_slug: slug, instructions, rules, max: 5 };
}
