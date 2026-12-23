/**
 * api/r2-acct.mjs — the routes the Credits dashboard reads beside billing-settings.mjs: the meter's debits (burn
 * rate and where the month is heading), the AI usage dashboard, and the billing summary (where the credits went by
 * model and service). Shapes are the real server's (routes/billing/meter-debits.js + lib/meter-debits.js burnRate,
 * services/ai-usage-service.js getUsageDashboard, routes/billing/subscriptions.js GET /summary +
 * lib/billing-summary.js), cut to a few rows; every number is invented.
 */

import { refuse } from './index.mjs';

const DAY = 86400000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const dayOf = (days) => at(days).slice(0, 10);
const BALANCE = 48200; // the balance billing-settings.mjs shows (plus what was bought this run)

const daysOf = (query) => Math.min(90, Math.max(1, Number(query.days) || 30));

/** One bar per UTC day of the window, a day with no call included (the server zero-fills them). */
const dailyCalls = (days) =>
  Array.from({ length: days }, (_, n) => {
    const cents = n % 5 === 2 ? 0 : 20 + ((n * 37) % 120);
    return {
      date: dayOf(n + 1 - days),
      calls: cents ? 3 + (n % 4) : 0,
      spend_cents: cents,
      spend_credits: cents,
      input_tokens: cents * 120,
      output_tokens: cents * 9,
    };
  });

const MODELS = [
  {
    key: 'model:DeepSeek V4 Pro',
    model: 'DeepSeek V4 Pro',
    vendor: 'DeepSeek',
    work: null,
    label: 'DeepSeek V4 Pro',
    calls: 60,
    total_cents: 1200,
    credits: 1200,
    input_tokens: 1840000,
    output_tokens: 96000,
  },
  {
    key: 'model:DeepSeek V4 Flash',
    model: 'DeepSeek V4 Flash',
    vendor: 'DeepSeek',
    work: null,
    label: 'DeepSeek V4 Flash',
    calls: 114,
    total_cents: 500,
    credits: 500,
    input_tokens: 900000,
    output_tokens: 40000,
  },
  {
    key: 'work:chat',
    model: null,
    vendor: null,
    work: 'chat',
    label: 'Chat',
    calls: 40,
    total_cents: 60,
    credits: 60,
    input_tokens: 0,
    output_tokens: 0,
  },
  { key: 'refunds', label: 'Refunds', refund: true, refunds: 2, total_cents: -60, credits: -60 },
];

const call = (days, model, cents, tokens) => ({
  model: model?.model || null,
  vendor: model?.vendor || null,
  work: model ? null : 'chat',
  label: model?.label || 'Chat',
  provider: 'deepseek',
  input_tokens: tokens,
  output_tokens: Math.round(tokens / 20),
  amount_cents: cents,
  amount_credits: cents,
  description: model ? `Model call: ${model.label}` : 'Chat with the assistant',
  created_at: at(days),
});

const refundLine = (n = 2, cents = -60) => ({
  key: 'refunds',
  label: 'Refunds',
  model: null,
  vendor: null,
  refund: true,
  refunds: n,
  total_cents: cents,
});

export const routes = {
  // ── the meter: every debit of the window, the burn rate and where the month is heading ────────────────────────
  'GET /billing/meter/debits': ({ query, state }) => {
    const days = daysOf(query);
    const balance = BALANCE + (state.bsBought || 0);
    const spent = Math.round((1840 * days) / 30);
    const perDay = Number((spent / days).toFixed(2));
    return {
      data: {
        plan: 'starter',
        plan_name: 'Starter',
        plan_active: true,
        window_days: days,
        summary: {
          window_days: days,
          spent_credits: spent,
          credits_per_day: perDay,
          balance_credits: balance,
          projected_days_left: Math.max(0, Math.floor(balance / perDay)),
          partial: false,
        },
        by_source: [
          { source: 'tokens', label: 'AI tokens', credits: Math.round(spent * 0.8), estimate_usd: 0, lines: 180 },
          { source: 'third_party', label: 'Services and hosting', credits: spent - Math.round(spent * 0.8), estimate_usd: 0, lines: 30 },
          { source: 'aws_estimate', label: 'Other hosting use', credits: 0, estimate_usd: 1.2, lines: days },
        ],
        by_product_day: [],
        runs: [],
        lines: [],
        sources: {
          tokens: 'AI tokens',
          compute: 'Compute',
          storage: 'Storage',
          bandwidth: 'Bandwidth',
          build_minutes: 'Build minutes',
          third_party: 'Services and hosting',
          aws_settlement: 'Hosting past the plan',
          aws_estimate: 'Other hosting use',
          other: 'Other',
        },
        csv_export: { allowed: true, reason: null, max_lines: 2000 },
        truncated: false,
      },
    };
  },

  // ── the AI usage dashboard: model calls only ──────────────────────────────────────────────────────────────────
  'GET /billing/usage-dashboard': ({ query, state }) => {
    const days = daysOf(query);
    const balance = BALANCE + (state.bsBought || 0);
    return {
      data: {
        period_days: days,
        since: at(-days),
        summary: {
          total_spend_cents: 1700,
          total_spend_usd: 17,
          total_spend_credits: 1700,
          charged_cents: 1760,
          refunded_cents: 60,
          total_calls: 214,
          avg_cost_per_call_cents: 8.2243,
          avg_cost_per_call_credits: 8.2243,
        },
        balance: { balance_cents: balance, balance_credits: balance, lifetime_deposited_cents: 52000, lifetime_consumed_cents: 3800 },
        daily_usage: dailyCalls(days),
        by_model: MODELS,
        recent_calls: [call(-0.1, MODELS[0], 42, 61000), call(-0.3, MODELS[1], 6, 12000), call(-0.6, null, 2, 1800)],
      },
    };
  },

  // ── the billing summary: where the credits went, by model and service ─────────────────────────────────────────
  'GET /billing/summary': ({ query, state }) => {
    const days = daysOf(query);
    return {
      data: {
        credits: { balance_cents: BALANCE + (state.bsBought || 0), lifetime_deposited_cents: 52000 },
        subscription: {
          tier: state.bsSub.tier,
          status: state.bsSub.status,
          current_period_end: state.bsSub.current_period_end,
          cancel_at_period_end: Boolean(state.bsSub.cancel_at_period_end),
          tokens_per_month: 0,
        },
        current_month_spend_cents: 2500,
        current_month_spend_usd: '25.00',
        cost_breakdown: [
          {
            key: 'model:DeepSeek V4 Pro',
            label: 'DeepSeek V4 Pro',
            model: 'DeepSeek V4 Pro',
            vendor: 'DeepSeek',
            requests: 60,
            total_cents: 1200,
          },
          {
            key: 'model:DeepSeek V4 Flash',
            label: 'DeepSeek V4 Flash',
            model: 'DeepSeek V4 Flash',
            vendor: 'DeepSeek',
            requests: 114,
            total_cents: 500,
          },
          { key: 'image_generation', label: 'Image API', model: null, vendor: null, requests: 4, total_cents: 200 },
          refundLine(),
        ],
        service_usage: [
          { service: 'llm_inference', provider: 'deepseek', label: 'AI model', provider_label: 'AI model', count: 174, total_cents: 1700 },
          { service: 'image_generation', provider: 'openai', label: 'Image API', provider_label: 'Image API', count: 4, total_cents: 200 },
          {
            service: 'refunds',
            provider: null,
            label: 'Refunds',
            provider_label: null,
            refund: true,
            refunds: 2,
            count: 0,
            total_cents: -60,
          },
        ],
        credit_spend_by_category: [
          { category: 'tasks', label: 'Tasks', count: 90, total_cents: 1500 },
          { category: 'chat', label: 'Chat', count: 84, total_cents: 200 },
          { category: 'image_generation', label: 'Image API', count: 4, total_cents: 200 },
          { category: 'refunds', label: 'Refunds', refund: true, refunds: 2, count: 0, total_cents: -60 },
        ],
        ledger_total_cents: 1840,
        ledger_request_count: 178,
        ledger_period_days: days,
        plan: null,
      },
    };
  },
};

// ── the Meter tab: the usage alerts of the month and the hosting spending limit ─────────────────────────────────────
// (GET /billing/meter in billing-settings.mjs answers `alerts` and `spend_cap` from this state; the writes are here.)
/** The cap as both routes answer it: the seeded row, its remaining and reached worked out again after a write. */
const capView = (state) => {
  const cap = state.raCap;
  cap.remaining_cents = cap.cap_cents === null ? null : Math.max(0, cap.cap_cents - cap.spend_cents);
  cap.reached = cap.cap_cents !== null && cap.spend_cents >= cap.cap_cents;
  return { ...cap, overage_billing: { enabled: true } };
};

export const seed = () => ({
  raAlerts: [
    { metric: 'build_minutes', label: 'Build minutes', threshold_pct: 100, triggered_at: at(-1), acknowledged: false },
    { metric: 'lambda_invocations', label: 'Requests to your site', threshold_pct: 80, triggered_at: at(-3), acknowledged: false },
    { metric: 'lambda_invocations', label: 'Requests to your site', threshold_pct: 50, triggered_at: at(-9), acknowledged: true },
  ],
  raCap: {
    cap_cents: 5000,
    source: 'tier',
    tier_cap_cents: 5000,
    period: at(0).slice(0, 7),
    settled_cents: 1250,
    rental_cents: 0,
    spend_cents: 1250,
    remaining_cents: 3750,
    reached: false,
    paused_environments: 0,
    enforced: true,
    max_cap_cents: 1000000,
  },
});

Object.assign(routes, {
  'POST /billing/alerts/acknowledge': ({ body, state }) => {
    for (const a of state.raAlerts) {
      if (a.metric === body.metric && (body.threshold_pct === undefined || Number(a.threshold_pct) === Number(body.threshold_pct))) {
        a.acknowledged = true;
      }
    }
    return { data: { acknowledged: true } };
  },
  'GET /billing/infra-spend-cap': ({ state }) => ({ data: capView(state) }),
  'PUT /billing/infra-spend-cap': ({ body, state }) => {
    const cap = body.cap_cents;
    if (cap !== null && (!Number.isInteger(cap) || cap < 0 || cap > state.raCap.max_cap_cents)) {
      throw refuse(400, 'VALIDATION', `infra_spend_cap_cents must be null or an integer from 0 to ${state.raCap.max_cap_cents}`);
    }
    state.raCap.cap_cents = cap === null ? state.raCap.tier_cap_cents : cap;
    state.raCap.source = cap === null ? 'tier' : 'tenant';
    return { data: capView(state) };
  },
});
