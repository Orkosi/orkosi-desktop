/**
 * api/analytics.mjs — Analytics (Visitors, Users, Explore, Revenue, Performance, App health, Resource usage) and the
 * Whitelabel settings of the Harbor Cafe, in the shapes the real routes answer. What is made up is the cafe, its
 * guests and their visits; every field and every refusal is the server's.
 *
 * GET /api/apps and GET …/hosting are answered by the files that own them (brand.mjs, product.mjs).
 */
import { file, refuse } from './index.mjs';

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();
const ago = (days, more = 0) => iso(Date.now() - days * DAY + more);
/** `2026-12-20`, `n` days ago in the person's own calendar */
const day = (n) => {
  const d = new Date(Date.now() - n * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const daysOf = (range) => ({ day: 1, realtime: 1, year: 90, '12mo': 90, all: 90 })[range] || parseInt(range, 10) || 30;
/** A cafe's week: quiet on Monday, full at the weekend. The same day always has the same number. */
const wave = (n, base) => Math.round(base * (0.75 + 0.25 * Math.sin(n / 3)) + ((n * 37) % 11));
const days = (range) => Array.from({ length: daysOf(range) }, (_, i) => daysOf(range) - 1 - i);
const hours = (range) => {
  const count = { '1h': 60, '6h': 36, '24h': 24, '7d': 84, '30d': 90 }[range] || 24;
  const all = { '1h': 3600000, '6h': 6 * 3600000, '24h': DAY, '7d': 7 * DAY, '30d': 30 * DAY }[range] || DAY;
  return Array.from({ length: count }, (_, i) => ({ t: iso(Date.now() - all + ((i + 1) * all) / count), n: i }));
};

const USERS = [
  {
    external_user_id: 'u-201',
    name: 'Marta Lopes',
    email: 'marta@guests.test',
    country: 'PT',
    first_seen_at: ago(41),
    last_seen_at: ago(0, -7200000),
    sessions_count: 23,
    first_referrer: 'google.com',
    signup_source: 'google.com',
    plan_name: 'Coffee club',
    subscription_status: 'active',
    paid_at: ago(40),
    cancel_reason: null,
    cancel_comment: null,
    cancelled_at: null,
  },
  {
    external_user_id: 'u-188',
    name: 'Tom Hale',
    email: 'tom@guests.test',
    country: 'GB',
    first_seen_at: ago(66),
    last_seen_at: ago(5),
    sessions_count: 9,
    first_referrer: 'instagram.com',
    signup_source: 'instagram',
    plan_name: 'Coffee club',
    subscription_status: 'cancelled',
    paid_at: ago(60),
    cancel_reason: 'I moved away',
    cancel_comment: 'I will miss the flat whites.',
    cancelled_at: ago(6),
  },
  {
    external_user_id: 'u-230',
    name: null,
    email: 'nuno@guests.test',
    country: null,
    first_seen_at: ago(3),
    last_seen_at: ago(3),
    sessions_count: 1,
    first_referrer: null,
    signup_source: 'direct',
    plan_name: null,
    subscription_status: null,
    paid_at: null,
    cancel_reason: null,
    cancel_comment: null,
    cancelled_at: null,
  },
];

const session = (n, more) => ({
  session_hash: `${n}`.repeat(32).slice(0, 32),
  started_at: ago(n * 0.4),
  ended_at: ago(n * 0.4, 260000),
  duration_s: 260,
  views: 3,
  events: 1,
  entry_path: '/',
  exit_path: '/bookings',
  referrer: 'google.com',
  device: 'mobile',
  ua_family: 'Safari',
  device_label: 'Safari on iPhone',
  country: 'PT',
  region: 'PT-11',
  city: 'Lisbon',
  utm: { source: null, medium: null, campaign: null },
  user_ref: null,
  consented: true,
  ...more,
});
const SESSIONS = [
  session(1, { user_ref: 'u-201' }),
  session(2, { country: 'GB', region: 'GB-LND', city: 'London', device: 'desktop', device_label: 'Chrome on Mac', referrer: null }),
  session(3, {
    utm: { source: 'instagram', medium: 'social', campaign: 'autumn-menu' },
    referrer: 'instagram.com',
    entry_path: '/menu',
    exit_path: '/menu',
    views: 1,
    events: 0,
    consented: false,
  }),
];

const measures = (visitors) => ({
  visitors,
  visits: Math.round(visitors * 1.3),
  pageviews: Math.round(visitors * 3.1),
  events: Math.round(visitors * 0.2),
  views_per_visit: 2.38,
  bounce_rate: 41.5,
  visit_duration: 168,
  time_on_page: 52,
  scroll_depth: 63.4,
});
const VALUES = {
  source: [['google.com', 512], ['(none)', 318], ['instagram', 164], ['chatgpt.com', 41]],
  referrer: [['google.com', 512], ['(none)', 318], ['instagram.com', 164]],
  utm_campaign: [['autumn-menu', 96], ['(none)', 939]],
  page: [['/', 803], ['/menu', 522], ['/bookings', 274], ['/about', 91]],
  entry_page: [['/', 690], ['/menu', 240]],
  exit_page: [['/bookings', 402], ['/menu', 311]],
  country: [['PT', 611], ['GB', 173], ['ES', 98], ['US', 57], ['(none)', 21]],
  region: [['PT-Lisbon', 402], ['GB-London', 120]],
  city: [['Lisbon', 388], ['London', 117], ['Porto', 96]],
  device: [['mobile', 702], ['desktop', 296], ['tablet', 37]],
  browser: [['Safari', 544], ['Chrome', 401], ['unknown', 19]],
  event: [['outbound_click', 143], ['signup', 38], ['form_submit', 22]],
  'prop:plan': [['coffee club', 24], ['guest', 14]],
}; // prettier-ignore
const HOME_OF = { Lisbon: 'PT', Porto: 'PT', London: 'GB', 'PT-Lisbon': 'PT', 'GB-London': 'GB' };

/** The filters of a request, checked the way the server checks them. */
const filtersOf = (query) => (query.filters ? JSON.parse(query.filters) : []);
const statsRange = (query) => ({
  period: query.period || '30d',
  from: query.from || day(daysOf(query.period) - 1),
  to: query.to || day(0),
  tz: query.tz || 'UTC',
  interval: query.interval || 'day',
  intervals: ['day', 'week', 'month'],
  compare: query.compare || 'none',
});

const mark = (id, label, more) => ({ id, label, mode: 'oauth', fields: [], server_login: null, accounts: [], ...more });
const NETWORKS = [
  mark('instagram', 'Instagram'),
  mark('facebook', 'Facebook Page'),
  mark('linkedin', 'LinkedIn', {
    accounts: [
      { id: 'member', label: 'Personal profile' },
      { id: 'organization', label: 'Company page' },
    ],
  }),
  mark('bluesky', 'Bluesky', {
    mode: 'form',
    fields: [
      { key: 'identifier', label: 'Handle', required: true, secret: false, placeholder: 'acme.bsky.social' },
      { key: 'app_password', label: 'App password', required: true, secret: true, placeholder: 'xxxx-xxxx-xxxx-xxxx' },
    ],
  }),
];
const named = (...pairs) => pairs.map(([id, label, color]) => ({ id, label, ...(color ? { color } : {}) }));
const TEXTS = [
  ['welcome_heading', 'Heading', 'welcome', 120, '{app} wants to connect to your {network}'],
  ['welcome_line_one', 'First line', 'welcome', 120, 'Only connect apps you trust'],
  ['welcome_line_two', 'Second line', 'welcome', 120, '{app} will get access to your {network} account'],
  ['success_message', 'Success message', 'success', 200, 'Your {network} account is now connected to {app}.'],
  ['error_message', 'Error message', 'error', 200, 'Your {network} account could not be connected to {app}.'],
].map(([key, label, screen, max, usual]) => ({ key, label, screen, max, default: usual }));
const USUAL = {
  welcome_always: false,
  app_title: '',
  terms_url: null,
  privacy_url: null,
  design: {
    accent: '#0052ff',
    button: '#0b0b0f',
    button_text: 'light',
    banner: 'waves',
    icon_one: 'shield',
    icon_two: 'user',
    radius: 16,
    background: 'light',
  },
  texts: Object.fromEntries(TEXTS.map((t) => [t.key, t.default])),
};
const whiteLabel = (state) => ({
  settings: state.wlSettings,
  catalogue: {
    banners: named(['waves', 'Waves'], ['dots', 'Dots'], ['grid', 'Grid'], ['rays', 'Rays'], ['plain', 'Plain']),
    icons: named(
      ['shield', 'Shield'],
      ['shield_check', 'Shield with a tick'],
      ['lock', 'Lock'],
      ['key', 'Key'],
      ['fingerprint', 'Fingerprint'],
      ['eye', 'Eye'],
      ['user', 'Person'],
      ['users', 'People'],
      ['heart', 'Heart'],
      ['star', 'Star'],
      ['globe', 'Globe'],
      ['sparkles', 'Sparkles'],
    ),
    backgrounds: named(['light', 'Light'], ['dark', 'Dark']),
    button_texts: named(['light', 'White', '#ffffff'], ['dark', 'Black', '#0b0b0f']),
    limits: {
      app_title: 60,
      url: 500,
      radius_min: 0,
      radius_max: 28,
      redirect_origins: 20,
      redirect_url: 2000,
      reference: 200,
      min_button_contrast: 4.5,
    },
    texts: TEXTS,
    defaults: USUAL,
    platform_name: 'Orkosi',
  },
  networks: NETWORKS,
  links: { expires_default_minutes: 30, expires_max_minutes: 1440, per_hour: 300 },
  logo: { max_bytes: 1048576, formats: ['png', 'jpeg', 'webp'], min_side: 64 },
});
const wlLink = (id, more) => ({
  id,
  network: 'instagram',
  account: null,
  product_slug: null,
  reference: null,
  redirect_url: null,
  welcome: true,
  source: 'api',
  state: 'created',
  account_id: null,
  error: null,
  error_message: null,
  created_at: ago(0, -600000),
  opened_at: null,
  finished_at: null,
  revoked_at: null,
  expires_at: ago(0, 1200000),
  ...more,
});

export const seed = () => ({
  anCollect: { analytics_enabled: true, retention_months: null, retention_default_months: 13, unconsented: 'cookieless', editable: true },
  anGoals: [{ id: 1, name: 'Signed up', kind: 'event', event_name: 'signup', page_path: null, currency: null, created_at: ago(30) }],
  anFunnels: [
    {
      id: 1,
      name: 'Table booking',
      steps: [
        { kind: 'page', value: '/', label: '/' },
        { kind: 'page', value: '/menu', label: '/menu' },
        { kind: 'page', value: '/bookings', label: '/bookings' },
      ],
    },
  ],
  anSegments: [],
  anNext: 10,
  anStats: {
    tracking: { outbound: true, downloads: true, forms: true, not_found: true, engagement: true, hash: false },
    shields: { countries: [], pages: ['/admin/**'], visitors: [], limits: { pages: 30, visitors: 30 } },
    reports: ['weekly', 'monthly', 'spike', 'drop'].map((kind) => ({
      kind,
      enabled: false,
      recipients: [],
      threshold: kind === 'spike' ? 50 : kind === 'drop' ? 5 : null,
      last_sent_at: null,
    })),
    links: [],
  },
  anLimits: [{ metric: 'error_rate', threshold_value: 5, enabled: true }],
  anEarning: false, // a run that wants a product with income sets this
  wlSettings: { ...structuredClone(USUAL), redirect_origins: [], logo_url: null, has_signing_secret: true, saved: false, updated_at: null },
  wlLinks: [
    wlLink('api-3', { reference: 'guest-201', state: 'opened' }),
    wlLink('api-2', {
      network: 'linkedin',
      reference: 'guest-188',
      state: 'failed',
      error: 'access_denied',
      error_message: 'The sign-in at LinkedIn was cancelled or not allowed.',
      created_at: ago(1),
      finished_at: ago(1, 120000),
    }),
    wlLink('api-1', { reference: 'guest-117', state: 'completed', account_id: 31, created_at: ago(2), finished_at: ago(2, 90000) }),
  ],
  wlSecret: 'whsec_harbor_example_one',
});

const I = '/customer-apps/:id/insights';
const S = `${I}/stats`;
const A = `${I}/analytics`;
const T = '/telemetry/:id';
const H = '/customer-apps/:id/hosting/environments/:env';

const settingsOf = (state) => ({
  data: {
    ...state.anStats,
    editable: true,
    can_manage: true,
    allowed_recipients: ['ana@harbor.test', 'rita@harbor.test'],
    limits: { links: 20, password_min: 8 },
  },
});
const drop = (list, id) => list.filter((x) => String(x.id) !== String(id));

const STEP = (key, label, done, hint, section, cta) => ({ key, label, done, hint, section, cta });

export const routes = {
  // ── Visitors, Users ───────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${I}/traffic`]: ({ query }) => {
    const daily = days(query.range).map((n) => ({ day: day(n), visitors: wave(n, 34), pageviews: wave(n, 34) * 3 }));
    return {
      data: {
        range: query.range,
        sessions: 1346,
        signups: 38,
        first_signup_at: ago(66),
        visitors: 1035,
        pageviews: 3208,
        daily,
        events: [
          { name: 'outbound_click', count: 143 },
          { name: 'signup', count: 38 },
        ],
        countries: [
          { country: 'PT', visitors: 611, visits: 802 },
          { country: 'GB', visitors: 173, visits: 214 },
          { country: 'ES', visitors: 98, visits: 120 },
        ],
        acquisition: [
          { source: 'google.com', kind: 'referrer', visits: 664, signups: 19 },
          { source: 'direct', kind: 'direct', visits: 412, signups: 8 },
          { source: 'autumn-menu', kind: 'utm', visits: 125, signups: 11 },
        ],
        referrers: [{ referrer: 'google.com', views: 1520 }],
        top_pages: VALUES.page.map(([path, n]) => ({ path, views: n * 2 })),
        left_out: { pageviews: 46, last_at: ago(1) },
        tracking_installed: true,
      },
    };
  },
  [`GET ${I}/users`]: ({ query }) => ({
    data: {
      users: USERS,
      total: USERS.length,
      limit: Number(query.limit),
      offset: Number(query.offset),
      range: query.range,
      totals: {
        visitors: { today: 31, d7: 246, d30: 1035 },
        sessions: { today: 40, d7: 318, d30: 1346 },
        users: { today: 1, d7: 9, d30: 38 },
      },
    },
  }),
  [`GET ${I}/users/settings`]: ({ state }) => ({ data: { analytics_enabled: state.anCollect.analytics_enabled, editable: true } }),
  [`PATCH ${I}/users/settings`]: ({ body, state }) => {
    state.anCollect.analytics_enabled = body.analytics_enabled;
    return { data: { analytics_enabled: body.analytics_enabled, editable: true } };
  },
  [`GET ${I}/users/:user/sessions`]: () => ({
    data: {
      sessions: [
        {
          session_hash: 'a'.repeat(32),
          started_at: ago(0, -7200000),
          ended_at: ago(0, -6900000),
          pages: [
            { path: '/', at: ago(0, -7200000) },
            { path: '/menu', at: ago(0, -7140000) },
            { path: '/bookings', at: ago(0, -6900000) },
          ],
          events: 1,
          referrer: null,
          utm_source: null,
          device: 'mobile',
          ua_family: 'Safari',
          device_label: 'Safari on iPhone',
          country: 'PT',
        },
      ],
    },
  }),

  // ── Explore › Overview ────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${S}/overview`]: ({ query }) => {
    if (query.format === 'csv') return file('text/csv', 'overview.csv', 'date,visitors\n2026-12-20,41\n');
    const filters = filtersOf(query);
    const part = filters.length ? 0.3 : 1; // (a filter leaves fewer visits)
    const series = days(query.period).map((n) => ({ t: `${day(n)}T00:00`, ...measures(Math.round(wave(n, 34) * part)) }));
    const compared = query.compare && query.compare !== 'none';
    const delta = { visitors: 12.4, visits: 9.1, pageviews: 15, events: 4, views_per_visit: 2.6 };
    return {
      data: {
        range: statsRange(query),
        filters,
        totals: measures(Math.round(1035 * part)),
        previous: compared
          ? { ...measures(Math.round(921 * part)), views_per_visit: 2.32, bounce_rate: 42.9, visit_duration: 158, time_on_page: null }
          : null,
        delta: compared ? { ...delta, bounce_rate: -3.2, visit_duration: 6.5, time_on_page: null, scroll_depth: 0 } : null,
        series,
      },
    };
  },
  [`GET ${S}/breakdown`]: ({ query }) => {
    if (query.format === 'csv') return file('text/csv', 'breakdown.csv', 'value,visitors\n/menu,522\n');
    const rows = (VALUES[query.dimension] || []).filter(([v]) => v.toLowerCase().includes((query.search || '').toLowerCase()));
    return {
      data: {
        range: statsRange(query),
        filters: filtersOf(query),
        dimension: query.dimension,
        has_more: false,
        rows: rows.map(([value, n]) => ({ value, ...measures(n), ...(HOME_OF[value] ? { country: HOME_OF[value] } : {}) })),
      },
    };
  },
  [`GET ${S}/properties`]: () => ({ data: { properties: [{ key: 'plan' }] } }),
  [`GET ${S}/definitions`]: ({ state }) => ({
    data: {
      dimensions: ['page', 'source', 'country', 'goal'],
      none: '(none)',
      goals: state.anGoals,
      funnels: state.anFunnels,
      segments: state.anSegments,
      limits: { goals: 50, funnels: 20, segments: 30 },
      can_edit: true,
      can_manage: true,
    },
  }),
  [`GET ${S}/conversions`]: ({ query, state }) => ({
    data: {
      range: statsRange(query),
      filters: filtersOf(query),
      visitors: 1035,
      goals: state.anGoals.map((g) => ({
        ...g,
        uniques: 38,
        total: 41,
        conversion_rate: 3.7,
        revenue: g.currency ? { currency: g.currency, total: 912.5, average: 24.01 } : null,
      })),
    },
  }),
  [`POST ${S}/goals`]: ({ body, state }) => {
    const target = body.kind === 'event' ? body.event_name : body.page_path;
    if (body.kind === 'event' && !/^[a-z][a-z0-9_.:-]{0,63}$/i.test(target))
      throw refuse(400, 'INVALID_GOAL', 'The event name starts with a letter and uses letters, digits, _ . : or -');
    const goal = {
      id: (state.anNext += 1),
      name: body.name || target,
      kind: body.kind,
      event_name: body.event_name || null,
      page_path: body.page_path || null,
      currency: body.currency || null,
      created_at: iso(Date.now()),
    };
    state.anGoals = [...state.anGoals, goal];
    return [201, { data: goal }];
  },
  [`DELETE ${S}/goals/:goal`]: ({ params, state }) => {
    state.anGoals = drop(state.anGoals, params.goal);
    return { data: { deleted: true } };
  },
  [`GET ${S}/funnels/:funnel`]: ({ params, query, state }) => {
    const funnel = state.anFunnels.find((f) => String(f.id) === params.funnel);
    if (!funnel) throw refuse(404, 'NOT_FOUND', 'Funnel not found');
    const reached = [803, 522, 274, 120, 60, 30, 12, 4];
    return {
      data: {
        range: statsRange(query),
        funnel: {
          id: funnel.id,
          name: funnel.name,
          visitors: 1035,
          entered: reached[0],
          completed: reached[funnel.steps.length - 1],
          conversion_rate: Math.round((reached[funnel.steps.length - 1] / reached[0]) * 1000) / 10,
          steps: funnel.steps.map((s, i) => ({
            ...s,
            visitors: reached[i],
            share_of_first: Math.round((reached[i] / reached[0]) * 1000) / 10,
            dropoff: i ? reached[i - 1] - reached[i] : 0,
            dropoff_rate: i ? Math.round((1 - reached[i] / reached[i - 1]) * 1000) / 10 : 0,
          })),
        },
      },
    };
  },
  [`POST ${S}/funnels`]: ({ body, state }) => {
    const funnel = { id: (state.anNext += 1), name: body.name, steps: body.steps.map((s) => ({ ...s, label: s.value })) };
    state.anFunnels = [...state.anFunnels, funnel];
    return [201, { data: funnel }];
  },
  [`DELETE ${S}/funnels/:funnel`]: ({ params, state }) => {
    state.anFunnels = drop(state.anFunnels, params.funnel);
    return { data: { deleted: true } };
  },
  [`POST ${S}/segments`]: ({ body, state }) => {
    const segment = { id: (state.anNext += 1), name: body.name, filters: body.filters, created_at: iso(Date.now()) };
    state.anSegments = [...state.anSegments, segment];
    return [201, { data: segment }];
  },
  [`DELETE ${S}/segments/:segment`]: ({ params, state }) => {
    state.anSegments = drop(state.anSegments, params.segment);
    return { data: { deleted: true } };
  },

  // ── Explore › Settings ────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${S}/settings`]: ({ state }) => settingsOf(state),
  [`PATCH ${S}/settings/tracking`]: ({ body, state }) => {
    Object.assign(state.anStats.tracking, body);
    return settingsOf(state);
  },
  [`PUT ${S}/settings/shields`]: ({ body, state }) => {
    if (body.pages?.some((p) => !p.startsWith('/')))
      throw refuse(400, 'INVALID_SHIELD', 'A page rule starts with "/" and may use * (one path part) or ** (any depth)');
    Object.assign(state.anStats.shields, body);
    return settingsOf(state);
  },
  [`POST ${S}/settings/shields/visitors`]: ({ body, state }) => {
    const one = { hash: 'c'.repeat(32), label: body.label || null, added_at: iso(Date.now()) };
    state.anStats.shields.visitors.push(one);
    return [201, { data: one }];
  },
  [`DELETE ${S}/settings/shields/visitors/:hash`]: ({ params, state }) => {
    state.anStats.shields.visitors = state.anStats.shields.visitors.filter((v) => v.hash !== params.hash);
    return settingsOf(state);
  },
  [`PUT ${S}/settings/reports/:kind`]: ({ params, body, state }) => {
    Object.assign(
      state.anStats.reports.find((r) => r.kind === params.kind),
      body,
    );
    return settingsOf(state);
  },
  [`POST ${S}/settings/links`]: ({ body, state }) => {
    const link = {
      id: (state.anNext += 1),
      name: body.name,
      token_hint: 'k7Qa',
      has_password: Boolean(body.password),
      created_at: iso(Date.now()),
      last_used_at: null,
    };
    state.anStats.links.push(link);
    return [201, { data: { ...link, token: 'example-shared-k7Qa' } }];
  },
  [`DELETE ${S}/settings/links/:link`]: ({ params, state }) => {
    state.anStats.links = drop(state.anStats.links, params.link);
    return { data: { deleted: true } };
  },
  [`GET ${A}/settings`]: ({ state }) => ({ data: state.anCollect }),
  [`PATCH ${A}/settings`]: ({ body, state }) => ({ data: Object.assign(state.anCollect, body) }),
  [`GET ${A}/export.csv`]: () => file('text/csv', 'analytics.csv', 'time,page\n2026-12-20T10:00:00Z,/menu\n'),

  // ── Explore, the other tabs ───────────────────────────────────────────────────────────────────────────────────
  [`GET ${A}/geo`]: ({ query }) => ({
    data: {
      range: query.range,
      countries: [
        { country: 'PT', visitors: 611, visits: 802, views: 1901 },
        { country: 'GB', visitors: 173, visits: 214, views: 502 },
        { country: 'ES', visitors: 98, visits: 120, views: 288 },
        { country: 'US', visitors: 57, visits: 61, views: 130 },
      ],
      cities: [
        { city: 'Lisbon', region: 'PT-11', country: 'PT', visitors: 388, visits: 502, views: 1203 },
        { city: 'London', region: 'GB-LND', country: 'GB', visitors: 117, visits: 140, views: 330 },
      ],
      totals: { visitors: 1035, visits: 1346, views: 3208, located: 939 },
      previous: { visitors: 921, visits: 1233, views: 2790 },
      delta: { visitors: 12.4, visits: 9.1, views: 15 },
      consent: { visitors: 1035, granted: 702, denied: 101, none: 232, rate: 0.68 },
    },
  }),
  [`GET ${A}/sessions`]: ({ query }) => {
    const sessions = SESSIONS.filter(
      (s) => (!query.country || s.country === query.country) && (!query.q || `${s.entry_path} ${s.exit_path}`.includes(query.q)),
    );
    return { data: { range: query.range, limit: Number(query.limit), offset: Number(query.offset), sessions, total: sessions.length } };
  },
  [`GET ${A}/sessions/:hash`]: ({ params }) => {
    const s = SESSIONS.find((x) => x.session_hash === params.hash);
    if (!s) throw refuse(404, 'NOT_FOUND', 'Session not found');
    const at = (ms) => iso(Date.parse(s.started_at) + ms);
    const hits = [
      { at: at(0), kind: 'pageview', name: null, path: '/', duration_s: 40 },
      { at: at(40000), kind: 'pageview', name: null, path: '/menu', duration_s: 190 },
      { at: at(230000), kind: 'event', name: 'outbound_click', path: '/menu', duration_s: null },
      { at: at(260000), kind: 'pageview', name: null, path: '/bookings', duration_s: null },
    ];
    return { data: { session: { ...s, hits } } };
  },
  [`GET ${A}/pages`]: ({ query }) => ({
    data: {
      range: query.range,
      pages: VALUES.page.map(([path, n], i) => ({
        path,
        visitors: n,
        visits: n + 40,
        views: n * 2,
        entries: Math.round(n * (0.8 - i * 0.15)),
        exits: 90 + i * 80,
      })),
      referrers: [
        { host: '(direct)', group: 'direct', brand: null, visitors: 318, visits: 412, views: 960 },
        { host: 'google.com', group: 'search', brand: 'google', visitors: 512, visits: 664, views: 1520 },
        { host: 'instagram', group: 'social', brand: 'instagram', visitors: 164, visits: 220, views: 510 },
        { host: 'chatgpt.com', group: 'ai', brand: 'chatgpt', visitors: 41, visits: 50, views: 118 },
      ],
      utm: [{ source: 'instagram', medium: 'social', campaign: 'autumn-menu', visits: 125 }],
      devices: VALUES.device.map(([device, n]) => ({ device, visitors: n, visits: n + 90, views: n * 3 })),
      browsers: VALUES.browser.map(([browser, n]) => ({ browser, visitors: n, visits: n + 60, views: n * 3 })),
      events: VALUES.event.map(([name, count]) => ({ name, count, visits: count - 4, visitors: count - 9 })),
      retention: { identified: 38, returning_users: 21, visitors: 1035, repeat_visitors: 341, user_rate: 0.553, visitor_rate: 0.33 },
    },
  }),
  [`GET ${A}/funnel`]: ({ query }) => {
    const reached = [1104, 522, 38];
    const steps = query.steps.split(',');
    return {
      data: {
        range: query.range,
        steps: steps.map((key, i) => ({
          step: i + 1,
          key,
          sessions: reached[i] || 0,
          rate: (reached[i] || 0) / reached[0],
          step_rate: i ? (reached[i] || 0) / (reached[i - 1] || 1) : 1,
        })),
      },
    };
  },
  [`GET ${A}/live`]: () => ({
    data: {
      visitors: 4,
      visits: 4,
      views: 9,
      window_minutes: 5,
      countries: [
        { country: 'PT', visitors: 3 },
        { country: 'GB', visitors: 1 },
      ],
      pages: [
        { path: '/menu', visitors: 3 },
        { path: '/', visitors: 1 },
      ],
      hits: [
        { at: ago(0, -20000), kind: 'pageview', name: null, path: '/menu', city: 'Lisbon', country: 'PT', device: 'mobile' },
        { at: ago(0, -75000), kind: 'event', name: 'signup', path: '/club', city: null, country: 'GB', device: 'desktop' },
      ],
    },
  }),

  // ── Revenue ───────────────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${I}/revenue`]: ({ state }) => {
    const earning = state.anEarning;
    return {
      data: {
        stripe: earning
          ? { connected: true, can_pay: true, test_mode: false, state: 'enabled', sentence: null, account_id: 'acct_example' }
          : {
              connected: false,
              can_pay: false,
              state: 'not_connected',
              sentence: 'Nobody can pay yet: connect a Stripe account and checkout opens.',
            },
        payments: { enabled: true },
        income: earning
          ? {
              status: 'ok',
              currency: 'eur',
              month_cents: 91250,
              mrr_cents: 28800,
              paying_customers: 24,
              daily_month: [],
              monthly_12m: Array.from({ length: 12 }, (_, i) => {
                const d = new Date(new Date().getFullYear(), new Date().getMonth() - 11 + i, 15);
                return {
                  month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
                  cents: i < 5 ? 0 : (i - 4) * 13000 + 250,
                };
              }),
            }
          : {
              status: 'no_account',
              currency: 'eur',
              month_cents: null,
              mrr_cents: null,
              paying_customers: null,
              daily_month: null,
              monthly_12m: null,
            },
        steps: [
          STEP('payments', 'Turn payments on', true, 'This product takes payments.', 'payments', 'Payments settings'),
          STEP('stripe', 'Connect Stripe', earning, 'So checkout runs on your account.', 'payments', 'Connect Stripe'),
          STEP(
            'first_payment',
            'Receive your first payment',
            earning ? true : null,
            'Needs Stripe connected first.',
            'analytics/revenue',
            'Revenue',
          ),
        ],
      },
    };
  },
  [`GET ${A}/revenue-sources`]: ({ query, state }) => {
    const paid = state.anEarning;
    const row = (key, visitors, signups, customers, cents) => ({
      key,
      visitors,
      signups,
      customers: paid ? customers : 0,
      payments: paid ? customers : 0,
      revenue_cents: paid ? cents : 0,
      revenue_per_visitor_cents: paid ? Math.round(cents / visitors) : 0,
      ...(query.by === 'campaign' && key === 'autumn-menu' ? { spend_cents: 9000, spend_currency: 'eur', return_ratio: 3.2 } : {}),
    });
    const rows = query.by === 'campaign' ? [row('autumn-menu', 96, 11, 8, 28800), row('(none)', 939, 27, 14, 58800)] : null;
    return {
      data: {
        range: query.range,
        by: query.by,
        model: query.model,
        period: { since: day(29), lookback_days: 90, lookback_since: day(119), half_life_days: 7 },
        currency: paid ? 'eur' : null,
        other_currencies: [],
        payments: { status: paid ? 'ok' : 'no_account', reason: null, mode: null, truncated: false },
        rows: rows || [row('google.com', 512, 19, 13, 51200), row('(direct)', 318, 8, 5, 18000), row('instagram', 164, 11, 4, 18400)],
        not_attributed: paid
          ? {
              revenue_cents: 3650,
              payments: 2,
              customers: 2,
              signups: 0,
              reasons: { no_reference: 2, no_visit: 0, visit_after_payment: 0 },
            }
          : { revenue_cents: 0, payments: 0, customers: 0, signups: 0, reasons: { no_reference: 0, no_visit: 0, visit_after_payment: 0 } },
        visitors: { refused: 12 },
        signups: { visible: true, truncated: false },
        ads: { campaigns: 0, matched: 0, unmatched: [] },
      },
    };
  },
  [`GET ${A}/revenue-sources/export.csv`]: () => file('text/csv', 'revenue.csv', 'source,visitors\ngoogle.com,512\n'),

  // ── Performance, App health, Resource usage ───────────────────────────────────────────────────────────────────
  [`GET ${I}/performance`]: ({ query }) => ({
    data: {
      range: query.range,
      tasks: {
        avg_duration_seconds: 1140,
        p50_duration_seconds: 759,
        p90_duration_seconds: 2705,
        avg_queue_seconds: 15.4,
        still_waiting: 1,
        success_rate_pct: 92.3,
        completed: 24,
        failed: 2,
        // (a day with no finished task has no duration: null, never a nought)
        by_day: days(query.range).map((n) => ({
          day: day(n),
          avg_duration_seconds: n % 5 === 3 ? null : wave(n, 900),
          completed: n % 5 === 3 ? 0 : (n * 7) % 4 || 1,
        })),
      },
      deploys: { count: 18, avg_duration_seconds: 205.7, success_rate_pct: 100, by_environment: { production: 6, dev: 12 } },
      uptime: {
        pct_30d: 99.93,
        avg_response_ms: 214,
        by_day: days('30d').map((n) => ({
          day: day(n),
          up_pct: n > 25 ? null : n === 9 ? 98.1 : 100,
          avg_response_ms: n > 25 ? null : wave(n, 220),
          checks: n > 25 ? 0 : 288,
        })),
      },
    },
  }),
  [`GET ${T}/overview`]: ({ query }) => {
    const series = (base) => hours(query.range).map(({ t, n }) => ({ ts: t, value: Math.min(wave(n, base), base * 2) }));
    const fn = (env, share) => ({
      name: `ork-${env}-harbor-cafe`,
      env,
      hostname: env === 'prod' ? 'harbor-cafe.orkosi.app' : 'harbor-cafe.dev.orkosi.app',
      status: 'live',
      health: 'healthy',
      runtime: 'container',
      memorySize: 2048,
      telemetry: {
        invocations: { total: 12788 * share, series: series(90 * share) },
        duration: { avg: 53.2, p95: 110.9, p99: 172.2, series: series(50) },
        errors: { total: 4 * share, rate: 0.03, series: hours(query.range).map(({ t, n }) => ({ ts: t, value: n % 23 === 5 ? 1 : 0 })) },
        throttles: { total: 0, series: [] },
        concurrency: { max: 6, series: series(3) },
      },
    });
    return {
      data: {
        range: query.range,
        productType: 'saas',
        product: {},
        alertsCreated: [],
        lambda: {
          functions: [fn('prod', 1), fn('dev', 0.25)],
          range: query.range,
          aggregate: {
            totalInvocations: 15985,
            totalErrors: 5,
            totalThrottles: 0,
            avgDuration: 53.2,
            p95Duration: 110.9,
            maxConcurrency: 6,
            errorRate: 0.031,
          },
        },
        api: {
          summary: {
            total_requests: '2140',
            avg_response_ms: '48.2',
            p95_response_ms: '131',
            client_errors: '18',
            server_errors: '2',
            unique_ips: '206',
          },
          byEndpoint: [
            { endpoint: '/api/bookings', method: 'POST', requests: '312', avg_ms: '88', p95_ms: '190', errors: '2' },
            { endpoint: '/api/menu', method: 'GET', requests: '1828', avg_ms: '41', p95_ms: '96', errors: '0' },
          ],
          byDay: days('7d').map((n) => ({
            day: day(n),
            requests: String(wave(n, 280)),
            avg_ms: '48',
            client_errors: '3',
            server_errors: '1',
          })),
          errors: [
            { status_code: 404, count: '18', endpoint: '/api/menu/old' },
            { status_code: 500, count: '2', endpoint: '/api/bookings' },
          ],
        },
      },
    };
  },
  [`GET ${T}/logs`]: ({ query }) => {
    const lines = [
      'START RequestId: 5e2f Version: $LATEST',
      '{"level":30,"msg":"GET /menu 200 in 41 ms"}',
      '2026-12-20T10:00:00Z [ERROR] The booking could not be saved: the table is taken',
      'REPORT RequestId: 5e2f Billed Duration: 36 ms',
    ].filter((m) => !query.filterPattern || m.includes(query.filterPattern));
    return { data: lines.map((message, n) => ({ timestamp: Date.now() - 60000 + n * 1000, message })) };
  },
  [`GET ${T}/alerts`]: () => ({
    data: [
      { id: 5, alert_type: 'error_rate', severity: 'warning', message: 'Error rate was 6.2%, over your limit of 5%', created_at: ago(2) },
    ],
  }),
  [`GET ${T}/alert-thresholds`]: ({ state }) => ({ data: state.anLimits }),
  [`POST ${T}/alert-thresholds`]: ({ body, state }) => {
    state.anLimits = [...state.anLimits.filter((l) => l.metric !== body.metric), body];
    return { data: body };
  },
  [`GET ${H}/metrics`]: ({ params, query }) => {
    if (!['dev', 'prod'].includes(params.env)) throw refuse(400, 'VALIDATION', 'Unknown environment');
    const series = (base) => hours(query.range).map(({ t, n }) => ({ t, v: wave(n, base) }));
    return {
      data: {
        range: query.range,
        period: 3600,
        available: true,
        // (a site that runs on demand: no status codes, no processor or memory, and never a nought in their place)
        measures: { statusSplit: false, cpuMemory: false, instances: 'concurrent_executions', instanceLimit: null },
        totals: {
          requests: 2140,
          statusOk: null,
          status2xx: null,
          status4xx: null,
          status5xx: null,
          failed: 3,
          errorRate: 0.0014,
          latencyP50: 48,
          latencyP95: 131,
          instancesMax: 6,
          cpuAvg: null,
          memoryAvg: null,
        },
        series: {
          requests: series(90),
          failed: hours(query.range).map(({ t, n }) => ({ t, v: n === 7 ? 3 : 0 })),
          latencyP50: series(48),
          latencyP95: series(131),
          instances: series(3),
          status2xx: [],
          status4xx: [],
          status5xx: [],
          statusOk: [],
          cpu: [],
          memory: [],
        },
      },
    };
  },
  [`GET ${H}/logs`]: ({ query }) => ({
    data: query.nextToken
      ? { events: [{ t: ago(0, -20000), message: 'GET /bookings 200', stream: 'web' }], nextToken: null }
      : {
          events: [
            { t: ago(0, -61000), message: 'INIT_START Runtime Version: nodejs', stream: 'web' },
            { t: ago(0, -60000), message: '{"level":30,"msg":"GET /menu 200"}', stream: 'web' },
          ],
          nextToken: 'page-2',
        },
  }),

  // ── Whitelabel (these answers carry no `data` around them) ────────────────────────────────────────────────────
  'GET /white-label/settings': ({ state }) => whiteLabel(state),
  'PUT /white-label/settings': ({ body, state }) => {
    if (/\S@\S/.test(body.app_title || '')) {
      const message = 'An e-mail address cannot be shown on this page. Put it on your terms or privacy page and link that.';
      return [400, { error: message, code: 'VALIDATION_ERROR', fields: { app_title: message } }];
    }
    Object.assign(state.wlSettings, structuredClone(body), { app_title: body.app_title || '', saved: true, updated_at: iso(Date.now()) });
    return whiteLabel(state);
  },
  'POST /white-label/settings/reset': ({ state }) => {
    Object.assign(state.wlSettings, structuredClone(USUAL), { logo_url: null, saved: false });
    return whiteLabel(state);
  },
  'POST /white-label/logo': ({ body, files, state }) => {
    if (files[0] && !/^image\/(png|jpeg|webp)$/.test(files[0].type))
      throw refuse(415, 'LOGO_FORMAT', 'The logo must be a PNG, a JPEG or a WebP image.');
    if (!files.length && !body.url) throw refuse(400, 'LOGO_REQUIRED', 'Choose an image file or paste the address of one.');
    state.wlSettings.logo_url = '/api/media/logos/harbor.png';
    return [201, { settings: state.wlSettings }];
  },
  'GET /media/logos/harbor.png': () =>
    file(
      'image/png',
      null,
      Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
    ),
  'DELETE /white-label/logo': ({ state }) => {
    state.wlSettings.logo_url = null;
    return { settings: state.wlSettings };
  },
  'GET /white-label/signing-secret': ({ state }) => ({ signing_secret: state.wlSecret }),
  'POST /white-label/signing-secret/rotate': ({ state }) => {
    state.wlSecret = 'whsec_harbor_example_two';
    return { signing_secret: state.wlSecret };
  },
  'GET /white-label/links': ({ query, state }) => ({
    items: state.wlLinks.slice(0, Number(query.limit)),
    total: state.wlLinks.length,
    limit: Number(query.limit),
    offset: 0,
  }),
  // (Connections makes the same links and follows them in its own list, `pdLinks` of product.mjs)
  'POST /white-label/links': ({ body, state }) => {
    const link = wlLink(`link-${state.wlLinks.length + 1}`, {
      network: body.network,
      account: body.account || null,
      reference: body.reference || null,
      redirect_url: body.redirect_url || null,
      product_slug: body.product_slug || null,
      source: 'test',
      created_at: iso(Date.now()),
      expires_at: iso(Date.now() + (Number(body.expires_in_minutes) || 60) * 60000),
    });
    link.asked = 0;
    state.wlLinks = [link, ...state.wlLinks];
    state.pdLinks?.push(link);
    return [201, { ...link, url: 'https://connect.orkosi.test/c/abc' }];
  },
  'DELETE /white-label/links/:link': ({ params, state }) => {
    const link = state.wlLinks.find((l) => l.id === params.link);
    if (!link) throw refuse(404, 'NOT_FOUND', 'Link not found');
    Object.assign(link, { state: 'revoked', revoked_at: iso(Date.now()) });
    return link;
  },
};
