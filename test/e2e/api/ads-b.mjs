/**
 * api/ads-b.mjs — the stand-in's routes for the measuring side of Paid Ads that seo-ads.mjs does not answer: the
 * plan's daily ad allowance, the sentence of a rule as it is typed and the change of a rule, and the tracking
 * figures and event log of the whole workspace. Shapes as the real server writes them (routes/marketing/ads/
 * accounts.js, rules.js; routes/marketing/tracking.js with services/marketing/tracking.js).
 */
import { refuse } from './index.mjs';

const HOUR = 3600 * 1000;
const ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
const day = (n) => new Date(Date.now() - n * 24 * HOUR).toISOString().slice(0, 10);
const lastDays = (n, of) => Array.from({ length: n }, (_v, i) => of(n - 1 - i, i));
const find = (rows, id, what) => {
  const row = rows.find((r) => String(r.id) === String(id));
  if (!row) throw refuse(404, 'NOT_FOUND', `${what} not found`);
  return row;
};

const METRIC_WORDS = { cpa: 'a result costs', ctr: 'the click rate is', spend: 'the spend is', roas: 'the return is' };
const CMP_WORDS = { gt: 'more than', lt: 'less than', gte: 'at least', lte: 'at most' };
const WINDOW_WORDS = {
  today: 'today',
  last_3d: 'over the last 3 days',
  last_7d: 'over the last 7 days',
  last_14d: 'over the last 14 days',
  last_30d: 'over the last 30 days',
};
const ACTION_WORDS = {
  pause: 'the campaign is paused',
  raise_budget: 'its daily budget is raised',
  lower_budget: 'its daily budget is lowered',
  notify: 'you are told',
  resume: 'the campaign is restarted',
};
const unitOf = (metric) =>
  ['cpa', 'cpc', 'cpm', 'spend'].includes(metric) ? 'money' : metric === 'ctr' ? 'percent' : metric === 'roas' ? 'ratio' : 'count';
const lineOf = (rule) => {
  const n = Number(rule.threshold);
  const unit = unitOf(rule.metric);
  if (unit === 'money') return `${(n / 100).toFixed(2)} EUR`;
  if (unit === 'percent') return `${n}%`;
  if (unit === 'ratio') return `${n} times the spend`;
  return String(n);
};
/** The sentence of a rule, as the server's summarize() writes one. */
export const sentenceOf = (rule, campaignName) =>
  `When ${METRIC_WORDS[rule.metric] || `the ${rule.metric} is`} ${CMP_WORDS[rule.comparator] || rule.comparator} ${lineOf(rule)} ${WINDOW_WORDS[rule.time_window] || rule.time_window}, ${ACTION_WORDS[rule.action] || rule.action}${campaignName ? ` for "${campaignName}"` : ''}.`;

const EVENTS = [
  {
    id: '1',
    pixel_id: '801',
    pixel_name: 'Harbor website',
    platform: 'meta',
    event_name: 'PageView',
    event_time: ago(1),
    source_url: 'https://harborcafe.test/menu',
    custom_data: {},
    attribution: { referrer: 'https://www.instagram.com/' },
    has_email: false,
    has_phone: false,
    status: 'sent',
    attempts: 1,
    last_error: null,
  },
  {
    id: '2',
    pixel_id: '801',
    pixel_name: 'Harbor website',
    platform: 'meta',
    event_name: 'Purchase',
    event_time: ago(5),
    source_url: 'https://harborcafe.test/book',
    custom_data: { value: 49, currency: 'EUR' },
    attribution: { fbclid: 'x' },
    has_email: true,
    has_phone: false,
    status: 'failed',
    attempts: 3,
    last_error: 'The network said the time of the event is too old.',
  },
  {
    id: '3',
    pixel_id: '801',
    pixel_name: 'Harbor website',
    platform: 'meta',
    event_name: 'Lead',
    event_time: ago(9),
    source_url: 'https://harborcafe.test/contact',
    custom_data: {},
    attribution: {},
    has_email: true,
    has_phone: true,
    status: 'queued',
    attempts: 0,
    last_error: null,
  },
];

export const routes = {
  'GET /marketing/ads/money-rail/usage': () => ({
    data: {
      rail: 'meta',
      allowed: true,
      exempt: null,
      tier: { slug: 'grow', name: 'Grow' },
      code: null,
      reason: null,
      upgrade_to: null,
      upgrade_name: null,
      upgrade_url: null,
      caps: { ad_spend_day_cents: 5000, ads_per_day: 10 },
      today: { ad_spend_cents: 1200, ads_published: 3, reserved_cents: 1500 },
      on_shared_account: true,
    },
  }),
  'POST /marketing/ads/rules/preview': ({ body, state }) => {
    if (body.action === 'raise_budget' && !(Number(body.max_daily_budget_cents) > 0))
      throw refuse(400, 'VALIDATION', 'max_daily_budget_cents: a rule that raises a budget needs a maximum');
    const campaign = body.campaign_id ? state.saCampaigns.find((c) => String(c.id) === String(body.campaign_id)) : null;
    return { data: { summary: sentenceOf(body, campaign?.name), currency: 'EUR', campaign_name: campaign?.name || null } };
  },
  'GET /marketing/ads/rules/:id': ({ params, state }) => ({ data: find(state.saRules, params.id, 'Rule') }),
  'PATCH /marketing/ads/rules/:id': ({ params, body, state }) => {
    const one = find(state.saRules, params.id, 'Rule');
    const meaning = Object.keys(body).some((k) => k !== 'name' && String(body[k] ?? '') !== String(one[k] ?? ''));
    Object.assign(one, body);
    if (meaning) Object.assign(one, { enabled: false, confirmed_at: null, summary: sentenceOf(one) });
    return { data: { ...one, needs_confirmation: meaning } };
  },
  'GET /marketing/tracking/stats': ({ query }) => ({
    days: Number(query.days) || 14,
    series: lastDays(Number(query.days) || 14, (d, i) => ({ day: day(d), events: 20 + (i % 6) * 5 })),
    by_event: [
      { event_name: 'PageView', events: 450 },
      { event_name: 'Purchase', events: 6 },
    ],
    by_status: { sent: 448, failed: 2, queued: 1, client_only: 5 },
    conversions: 6,
    revenue: 294,
  }),
  'GET /marketing/tracking/events': ({ query }) => {
    const rows = EVENTS.filter((e) => !query.status || e.status === query.status);
    const limit = Number(query.limit) || 50;
    return { items: rows.slice(0, limit), total: rows.length, limit, offset: 0 };
  },
};
