/**
 * api/seo-ads.mjs — the stand-in's side of Organic SEO (seo, blog, brand radar) and Paid Ads (ads, tracking, setup
 * guides): the shapes of backend/routes/marketing, cut to a few rows of the Harbor Cafe world. Harbor Cafe is
 * analysed and advertises; Quay Books has a domain and nothing else, so its screens show how one begins.
 *
 * The ad accounts, the networks, the social accounts and the price list are answered by product.mjs (`pdAds`,
 * `pdSocial`), which comes first by name.
 */
import { refuse } from './index.mjs';
import { sentenceOf } from './ads-b.mjs';
import { adsOverviewOf } from './ads-econ.mjs';

const HOUR = 3600000;
const ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
const day = (n) => new Date(Date.now() - n * 24 * HOUR).toISOString().slice(0, 10);
const lastDays = (n, of) => Array.from({ length: n }, (_v, i) => of(n - 1 - i, i));
const picture = (words) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="steelblue"/><text x="160" y="96" text-anchor="middle" fill="white" font-size="22">${words}</text></svg>`)}`;
const list = (rows, extra = {}) => ({ data: rows, page: { limit: 100, offset: 0, total: rows.length, has_more: false }, ...extra });
const items = (rows, extra = {}) => ({ items: rows, total: rows.length, ...extra });
const find = (rows, id, what) => {
  const one = rows.find((r) => String(r.id) === String(id));
  if (!one) throw refuse(404, 'NOT_FOUND', `${what} not found`);
  return one;
};
const drop = (rows, id) => rows.splice(0, rows.length, ...rows.filter((r) => String(r.id) !== String(id)));
const without = (body, ...keys) => Object.fromEntries(Object.entries(body).filter(([k]) => !keys.includes(k)));
const next = (state) => String((state.saId += 1));

// ── what the run starts with ──────────────────────────────────────────────────────────────────────────────────

/** The authority tiles as the server's authority-view writes them: each on its own scale, or saying why it has none. */
const AUTHORITY_TILES = [
  {
    id: 'orkosi',
    label: 'Orkosi',
    metric: 'Site health',
    scale: 100,
    own: true,
    connected: true,
    status: 'read',
    score: 78,
    extras: {},
    fetched_at: ago(50),
    fresh: true,
  },
  {
    id: 'opr',
    label: 'Open PageRank',
    metric: 'Page rank',
    scale: 10,
    own: false,
    connected: true,
    status: 'read',
    score: 2.4,
    extras: { rank: 1843210 },
    fetched_at: ago(300),
    fresh: true,
    attribution: { text: 'Open PageRank by domcop', url: 'https://www.domcop.com/openpagerank/' },
  },
  {
    id: 'moz',
    label: 'Moz',
    metric: 'Domain Authority',
    scale: 100,
    own: false,
    connected: true,
    status: 'read',
    score: 14,
    extras: { linking_domains: 9 },
    fetched_at: ago(300),
    fresh: true,
  },
  {
    id: 'ahrefs',
    label: 'Ahrefs',
    metric: 'Domain Rating',
    scale: 100,
    own: false,
    connected: false,
    status: 'not_connected',
    score: null,
    extras: {},
    fetched_at: null,
    fresh: false,
  },
];

/** The Overview of a website that was analysed, as services/marketing/seo-overview.js writes it. */
const overviewOf = (state) => ({
  data: {
    audit: { id: '31', score: state.saSites[0].last_score, change: 14, failing: 3, warnings: 5, finished_at: ago(50) },
    tracking: {
      keywords: 3,
      average_position: 6,
      visibility_pct: 21.4,
      positions: { top_3: 0, top_10: 1, top_20: 1, not_ranking: 1 },
      movement: { up: 1, down: 0 },
    },
    search: { connected: false },
    quick_wins: {
      total: 1,
      source: 'tracking',
      items: [{ keyword: 'harbor brunch menu', position: 11.4, impressions: 640, clicks: 9, potential_clicks: 38, action: 'move_up' }],
    },
    decay: { total: 0, items: [] },
    backlinks: { authority: 12, backlinks: 41, referring_domains: 9, fetched_at: ago(300) },
    authority: {
      domain: 'harborcafe.test',
      sources: AUTHORITY_TILES,
      refresh: { available: true, connected: ['opr', 'moz'], next_at: null, fresh_days: 7 },
    },
    ai: { score: 34, answers: 2, mention_rate: 50, citation_rate: 0 },
  },
});

const site = (id, slug, url, extra = {}) => ({
  id,
  product_slug: slug,
  url,
  name: slug === 'harbor-cafe' ? 'Harbor Cafe' : 'Quay Books',
  gsc_property: null,
  gsc_connected: false,
  last_audit_id: '31',
  last_score: 78,
  settings: { max_pages: 50, crawled_urls_count: 14, country: 'PT', language: 'en' },
  onboarding: null,
  audit_frequency: 'monthly',
  next_audit_at: ago(-300),
  tracked_keywords: 3,
  audits_count: 2,
  gsc: { connected: false, property: null },
  ...extra,
});
const keyword = (id, words, extra = {}) => ({
  id,
  keyword: words,
  is_tracking: true,
  intent: 'local',
  current_position: null,
  previous_position: null,
  best_position: null,
  search_volume: null,
  difficulty: null,
  last_checked_at: null,
  last_check_depth: null,
  ...extra,
});
const article = (id, title, status, extra = {}) => ({
  id,
  title,
  slug: title.toLowerCase().replace(/[^a-z]+/g, '-'),
  excerpt: 'A short walk, a long table.',
  content: '## Where to sit\n\nThe tables by the window look at the boats.\n\n- Come before **eleven**\n- Ask for the bread',
  status,
  cover_image_url: null,
  author_name: 'Ana',
  tags: ['brunch'],
  primary_keyword: 'brunch by the harbor',
  meta_title: null,
  meta_description: null,
  view_count: 0,
  reading_time: 3,
  published_at: null,
  scheduled_at: null,
  updated_at: ago(30),
  url: `https://harbor-cafe.orkosi.app/blog/${id}`,
  ...extra,
});
const mention = (id, title, extra = {}) => ({
  id,
  source: 'web',
  url: `https://morning.test/${id}`,
  source_domain: 'morning.test',
  title,
  snippet: 'The new place by the water serves breakfast until noon.',
  author_name: 'The Morning Paper',
  matched_term: 'Harbor Cafe',
  published_at: ago(60),
  found_at: ago(20),
  sentiment: 'positive',
  harmful: false,
  harm_label: null,
  severity: null,
  summary: 'A newspaper recommends the breakfast.',
  classified_by: 'model',
  status: 'new',
  task_id: null,
  ...extra,
});
const campaign = (id, name, status, extra = {}) => ({
  id,
  name,
  status,
  provider: 'google',
  product_slug: 'harbor-cafe',
  objective: 'OUTCOME_TRAFFIC',
  currency: 'EUR',
  daily_budget_cents: 1500,
  lifetime_budget_cents: null,
  spend_cap_cents: 30000,
  budget_alert_pct: 80,
  auto_pause_at_cap: true,
  targeting: { countries: ['PT'], age_min: 25, age_max: 55 },
  start_at: ago(400),
  end_at: null,
  external_id: status === 'draft' ? null : `c-${id}`,
  ad_account_id: '11',
  ad_account: { id: '11', name: 'Harbor Cafe', currency: 'EUR' },
  sync_error: null,
  paused_reason: null,
  last_synced_at: status === 'draft' ? null : ago(2),
  metrics_7d: status === 'draft' ? null : { spend_cents: 6240, impressions: 8120, clicks: 310, conversions: 14 },
  ad_sets: [],
  ads: [],
  ...extra,
});
const creative = (id, headline, text, extra = {}) => ({
  id,
  name: headline,
  headline,
  primary_text: text,
  description: 'Open every day',
  cta: 'LEARN_MORE',
  destination_url: 'https://harborcafe.test',
  image_url: picture(headline),
  video_url: null,
  ads: null,
  ...extra,
});
const found = (id, page, words, extra = {}) => ({
  library_id: id,
  page_id: `p-${id}`,
  page_name: page,
  url: `https://library.test/ads/${id}`,
  bodies: [words],
  titles: ['Weekend tables'],
  descriptions: [],
  captions: [],
  platforms: ['facebook', 'instagram'],
  languages: ['en'],
  countries: ['PT'],
  started_at: ago(700),
  stopped_at: null,
  active: true,
  reach: 12400,
  saved_id: null,
  followed_id: null,
  ...extra,
});

const METRICS = lastDays(14, (d, i) => ({
  date: day(d),
  spend_cents: 700 + i * 40,
  impressions: 900 + i * 30,
  clicks: 30 + (i % 5) * 4,
  conversions: i % 3,
}));
const TOTALS = {
  spend_cents: 13440,
  impressions: 15330,
  clicks: 540,
  conversions: 13,
  ctr: 3.5,
  cpc_cents: 25,
  cpa_cents: 1034,
  currency: 'EUR',
};

export const seed = () => ({
  saId: 900,
  saSites: [site('7', 'harbor-cafe', 'https://harborcafe.test')],
  saAudits: [
    {
      id: '31',
      status: 'done',
      trigger: 'manual',
      score: 78,
      category_scores: { meta: 82, content: 71, technical: 90, links: 66 },
      pages_crawled: 14,
      error: null,
      finished_at: ago(50),
      created_at: ago(51),
    },
    {
      id: '30',
      status: 'done',
      trigger: 'onboarding',
      score: 64,
      category_scores: {},
      pages_crawled: 12,
      error: null,
      finished_at: ago(800),
      created_at: ago(801),
    },
  ],
  saKeywords: [
    keyword('51', 'brunch by the harbor', {
      current_position: 6,
      previous_position: 9,
      best_position: 6,
      search_volume: 320,
      difficulty: 18,
      last_checked_at: ago(20),
    }),
    keyword('52', 'coffee near me', { search_volume: 5400, difficulty: 61, last_checked_at: ago(20), last_check_depth: 100 }),
    keyword('53', 'harbor breakfast'),
  ],
  saRivals: [{ id: '5', domain: 'pier-kitchen.test', brand_name: 'Pier Kitchen' }],
  saReports: {},
  saPrompts: [
    {
      id: '61',
      prompt: 'Where can I have brunch by the water?',
      is_active: true,
      last_run_at: ago(26),
      latest: [
        { engine: 'chatgpt', mentioned: true, cited: false },
        { engine: 'perplexity', mentioned: false, cited: false },
      ],
    },
  ],
  saMeta: [
    {
      path: '/',
      title: 'Harbor Cafe, coffee by the water',
      description: 'Breakfast and brunch at the harbor, every day.',
      status: 'ready',
      warnings: [],
      on_site: { state: 'not_sent', task_id: null, at: null },
    },
  ],
  saSchedules: {
    positions: { on: true, frequency: 'weekly', next_at: ago(-90) },
    audit: { on: true, frequency: 'monthly', next_at: ago(-300) },
    ai_answers: { on: false, every_days: 7, next_at: null },
  },
  saArticles: [
    article('81', 'Five tables with a view', 'published', {
      published_at: ago(200),
      view_count: 142,
      cover_image_url: picture('The view'),
    }),
    article('82', 'What we bake on Sundays', 'draft'),
    article('83', 'The harbor at Christmas', 'scheduled', { scheduled_at: ago(-40) }),
  ],
  saJobs: [],
  saDestinations: [],
  saBlog: {
    blog_title: '',
    blog_description: '',
    default_author: 'Ana',
    article_length: 'medium',
    tone: 'warm',
    language: 'en',
    tone_instructions: '',
    fact_sheet: 'Open from 8 to 18. Twelve tables.',
    include_images: true,
    image_style: 'photo',
    image_style_instructions: '',
    include_faq: true,
    auto_promote: false,
    auto_share: false,
    updated_at: ago(100),
  },
  saAutopilot: {
    enabled: false,
    interval_days: 7,
    publish_hour_utc: 9,
    monthly_limit: 4,
    topic_sources: ['keywords'],
    article_types: ['guide'],
  },
  saMonitor: {
    id: '71',
    product_slug: 'harbor-cafe',
    url: 'https://harborcafe.test',
    domain: 'harborcafe.test',
    brand_name: 'Harbor Cafe',
    terms: ['Harbor Cafe'],
    excluded_terms: [],
    ignored_domains: [],
    sources: ['web', 'lookalike'],
    schedule: 'weekly',
    is_active: true,
    alert_harmful: true,
    paused_reason: null,
    next_scan_at: ago(-100),
  },
  saScans: [
    {
      id: '1',
      status: 'done',
      found: 6,
      added: 2,
      harmful: 1,
      sources: [
        { id: 'web', label: 'Web', status: 'ok' },
        { id: 'lookalike', label: 'Lookalike websites', status: 'ok' },
        { id: 'reviews', label: 'Reviews', status: 'skipped', reason: 'It is not ready yet.' },
      ],
      charged_cents: 25,
      error: null,
      started_at: ago(21),
      finished_at: ago(20),
    },
  ],
  saMentions: [
    mention('91', 'Ten breakfasts worth the walk'),
    mention('92', 'harbor-cafe-offers.test', {
      source: 'lookalike',
      url: 'https://harbor-cafe-offers.test',
      source_domain: 'harbor-cafe-offers.test',
      snippet: null,
      author_name: null,
      sentiment: 'negative',
      harmful: true,
      harm_label: 'Looks like your website',
      severity: 4,
      summary: 'A new address that looks like yours and shows your name.',
    }),
  ],
  saCampaigns: [
    campaign('201', 'Spring brunch', 'active', {
      ad_sets: [{ id: '301', name: 'Locals', targeting: { countries: ['PT'], age_min: 25, age_max: 55 }, daily_budget_cents: null }],
      ads: [
        {
          id: '401',
          ad_set_id: '301',
          name: 'Ad 1',
          status: 'active',
          sync_error: null,
          creative_name: 'Brunch by the water',
          creative_headline: 'Brunch by the water',
          creative_image_url: picture('Brunch'),
          metrics_7d: { clicks: 310 },
        },
      ],
    }),
    campaign('202', 'Christmas tables', 'draft', { daily_budget_cents: 1000 }),
  ],
  saCreatives: [
    creative('501', 'Brunch by the water', 'Fresh bread, good coffee and a table that looks at the boats. Come before eleven.'),
    creative('502', 'A quiet table', 'Bring a book. Stay as long as you like.', { cta: 'BOOK_TRAVEL', image_url: null }),
  ],
  saFindings: [
    {
      key: 'scale-201',
      kind: 'scale',
      title: 'Spring brunch can take more',
      fact: 'It reaches its daily budget by the afternoon, at 10.34 a result.',
      campaign: { id: '201', name: 'Spring brunch', currency: 'EUR' },
      action: { type: 'set_budget', label: 'Raise the budget', campaign_id: '201', before_cents: 1500, after_cents: 1800 },
    },
  ],
  saGoals: { currency: 'EUR', revenue_cents: 500000, ad_spend_cents: 40000, return_ratio: null, cost_per_customer_cents: null },
  saRules: [
    {
      id: '601',
      name: 'Stop what costs too much',
      enabled: false,
      summary: 'When a result costs more than 20.00 over the last 7 days, the campaign is paused.',
      scope_type: 'all',
      campaign_id: null,
      network: null,
      metric: 'cpa',
      comparator: 'gt',
      threshold: 2000,
      time_window: 'last_7d',
      min_spend_cents: null,
      min_impressions: null,
      action: 'pause',
      change_pct: null,
      max_daily_budget_cents: null,
      min_daily_budget_cents: null,
      cooldown_hours: 24,
      results_only: false,
      tactic: null,
      currency: 'EUR',
      campaign_name: null,
      campaign_network: null,
      confirmed_at: '2026-12-01T09:00:00.000Z',
      last_fired_at: null,
      last_check: null,
      runs_total: 0,
    },
  ],
  saIcps: [
    {
      id: '701',
      name: 'Weekend visitors',
      summary: 'Couples who come to the harbor for a walk and stay for lunch.',
      demographics: { age_min: 28, age_max: 55, countries: ['PT', 'ES'], job_titles: [] },
      interests: ['Food', 'Travel'],
      pains: ['Long queues'],
      goals: ['A slow morning'],
      objections: ['The price of parking'],
      channels: ['instagram'],
      tone: 'warm',
      status: 'active',
      source: 'manual',
    },
  ],
  saAudiences: [
    {
      id: '711',
      name: 'Visitors, 30 days',
      kind: 'website',
      recipe: { match: 'all', days: 30 },
      status: 'ready',
      last_error: null,
      size_lower: 1100,
      size_upper: 1300,
      uploaded_count: null,
      usable: true,
      note: null,
      on_meta: true,
    },
  ],
  saBoard: [
    {
      id: '721',
      source: 'meta',
      ...found('L1', 'Pier Kitchen', 'Why wait for a table? Book your Sunday with one tap.'),
      note: 'A question first.',
      tags: [],
      saved_at: ago(90),
    },
  ],
  saFollowed: [],
  saHooks: null,
  saPixels: [
    {
      id: '801',
      platform: 'meta',
      platform_label: 'Meta Pixel (Facebook + Instagram)',
      pixel_id: '100200300400500',
      name: 'Harbor website',
      public_key: 'harborkey1',
      test_event_code: null,
      site_url: 'https://harborcafe.test',
      auto_page_view: true,
      advanced_matching: true,
      enabled: true,
      status: 'active',
      last_error: null,
      last_event_at: ago(1),
      last_sent_at: ago(1),
      events_7d: 412,
      has_access_token: true,
      metadata: { payment_conversions: false },
    },
  ],
});

// ── SEO ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** The AI readers a person may let in or keep out, with what each is for: the server's own list, cut to four. */
const AI_CRAWLERS = [
  { agent: 'GPTBot', operator: 'OpenAI', purpose: 'Trains the models behind ChatGPT' },
  { agent: 'OAI-SearchBot', operator: 'OpenAI', purpose: 'Lets ChatGPT search show and link the site' },
  { agent: 'ClaudeBot', operator: 'Anthropic', purpose: 'Trains and informs Claude' },
  { agent: 'PerplexityBot', operator: 'Perplexity', purpose: 'Lets Perplexity answers cite the site' },
];
const price = (credits, extra = {}) => ({ credits, open: false, exact: true, free: false, ...extra });
const PRICES = {
  data: {
    balance_credits: 900,
    actions: {
      audit: price(50),
      first_analysis: price(75, { open: true }),
      keyword_discover: price(6, { open: true }),
      keyword_research: price(4),
      keyword_ideas: price(3),
      keyword_metrics: price(2),
      rank_refresh: price(9),
      meta_generate: price(2, { exact: false }),
      ai_ask: price(12, { count: 4 }),
      ai_schedule: price(12, { every_days: 7 }),
    },
    reports: Object.fromEntries(
      [
        'backlinks_summary',
        'referring_domains',
        'backlinks',
        'anchors',
        'backlinks_history',
        'organic_overview',
        'organic_keywords',
        'organic_competitors',
        'gap_missing',
        'gap_shared',
      ].map((k) => [k, price(4)]),
    ),
  },
};
const S = '/marketing/seo/sites/:id';
const HOSTS = { 'harbor-cafe': 'harborcafe.test', 'quay-books': 'quaybooks.test' };
const addressOf = (slug) => ({
  url: `https://${HOSTS[slug]}`,
  hostname: HOSTS[slug],
  own_domain: true,
  source: 'domain',
  platform_hostname: `${slug}.orkosi.app`,
  manage_path: `/app/${slug}/domains`,
});

/** A report bought once: until it is asked for (`fetch` or `refresh`), it is said to be missing. */
const report =
  (key, data) =>
  ({ query, state }) => {
    if (query.fetch || query.refresh) state.saReports[key] = ago(0);
    const at = state.saReports[key];
    if (Array.isArray(data)) {
      if (!at) return { ...list([]), meta: { missing: true } };
      let rows = data;
      if (query.status === 'new') rows = rows.filter((r) => r.is_new);
      if (query.status === 'lost') rows = rows.filter((r) => r.is_lost);
      const by = { authority: 'authority', backlinks: 'backlinks', spam: 'spam_score', referring_domains: 'referring_domains' }[query.sort];
      if (by) rows = [...rows].sort((a, b) => Number(b[by] ?? b.source_authority ?? 0) - Number(a[by] ?? a.source_authority ?? 0));
      if (query.sort === 'newest') rows = [...rows].sort((a, b) => String(b.first_seen).localeCompare(String(a.first_seen)));
      const limit = Number(query.limit) || 100;
      const offset = Number(query.offset) || 0;
      return {
        data: rows.slice(offset, offset + limit),
        page: { limit, offset, total: rows.length, has_more: offset + limit < rows.length },
        meta: { fetched_at: at, total: rows.length, limit, offset },
      };
    }
    return { data: at ? { ...data, fetched_at: at } : { missing: true } };
  };

const seo = {
  'GET /marketing/seo/sites': ({ query, state }) => {
    const rows = state.saSites.filter((s) => !query.brand || s.product_slug === query.brand);
    return items(rows, { address: HOSTS[query.brand] ? addressOf(query.brand) : null, source_site: null });
  },
  [`PATCH ${S}`]: ({ params, body, state }) => {
    const one = find(state.saSites, params.id, 'Site');
    // (as the server: only the fields sent change; an untouched one is kept)
    const { settings, ...fields } = body;
    if (!Object.keys(fields).length && !settings) throw refuse(400, 'VALIDATION_ERROR', 'Nothing to update');
    Object.assign(one, fields, settings ? { settings: { ...one.settings, ...settings } } : {});
    return { site: one };
  },
  'GET /marketing/seo/prices': () => PRICES,
  [`GET ${S}/prices`]: () => PRICES,
  'POST /marketing/seo/onboard': ({ body, state }) => {
    const made = site(next(state), body.product_slug, body.url, {
      last_score: null,
      last_audit_id: null,
      audits_count: 0,
      tracked_keywords: 0,
      settings: { max_pages: 50, country: 'PT', language: 'en' },
      onboarding: {
        status: 'auditing',
        error: null,
        steps: { crawl: 'done', analyse: 'running', keywords: 'pending', plan: 'pending' },
        pages_crawled: 9,
      },
    });
    state.saSites.push(made);
    return [201, { site: made }];
  },
  [`GET ${S}/audits`]: ({ state }) => items(state.saAudits),
  [`POST ${S}/audit`]: ({ state }) => {
    state.saAudits.unshift({
      id: next(state),
      status: 'queued',
      trigger: 'manual',
      score: null,
      category_scores: null,
      pages_crawled: null,
      error: null,
      finished_at: null,
      created_at: ago(0),
    });
    return [202, { audit_id: state.saAudits[0].id, status: 'queued' }];
  },
  [`GET ${S}/recommendations`]: () =>
    items([
      {
        check_id: 'meta_description',
        title: 'Pages without a description',
        priority: 'high',
        count: 3,
        details: 'Search engines write one themselves when it is missing.',
        description: 'Write one or two sentences for each page.',
        affected_paths: ['/menu', '/about', '/find-us'],
      },
      {
        check_id: 'alt',
        title: 'Pictures without a description',
        priority: 'medium',
        count: 1,
        details: null,
        description: 'Say what each picture shows.',
        affected_paths: ['/'],
      },
    ]),
  [`GET ${S}/action-plan`]: () => ({
    finished_at: ago(50),
    action_plan: {
      plan: [
        {
          title: 'Describe every page',
          impact: 'high',
          effort: 'low',
          why: 'Three pages have no description.',
          how: 'Two sentences each, with the place in them.',
          pages: ['/menu', '/about'],
        },
        {
          title: 'Write about brunch',
          impact: 'medium',
          effort: 'medium',
          why: 'It is what people search for here.',
          how: 'One article a week.',
          pages: [],
        },
      ],
    },
  }),
  [`GET ${S}/pages`]: () =>
    items([
      {
        path: '/',
        url: 'https://harborcafe.test/',
        title: 'Harbor Cafe',
        description: 'Coffee by the water.',
        h1: 'Harbor Cafe',
        score: 88,
        word_count: 420,
        response_ms: 310,
        internal_links: 12,
        images_missing_alt: 1,
        indexable: true,
        issues: [{ check_id: 'alt', status: 'warn', title: 'A picture has no description', details: null }],
      },
      {
        path: '/menu',
        url: 'https://harborcafe.test/menu',
        title: 'Menu',
        description: null,
        h1: 'Menu',
        score: 61,
        word_count: 180,
        response_ms: 420,
        internal_links: 8,
        images_missing_alt: 0,
        indexable: true,
        issues: [{ check_id: 'd', status: 'fail', title: 'No description', details: 'Search engines write their own.' }],
      },
    ]),
  [`GET ${S}/score-history`]: () =>
    items([
      { audit_id: '30', score: 64, pages_crawled: 12, at: ago(800) },
      { audit_id: '31', score: 78, pages_crawled: 14, at: ago(50) },
    ]),
  [`GET ${S}/schedules`]: ({ state }) => ({ data: state.saSchedules }),
  [`PUT ${S}/schedules`]: ({ body, state }) => {
    for (const [k, v] of Object.entries(body)) {
      const on = v.on ?? v.frequency !== 'off';
      state.saSchedules[k] = { ...state.saSchedules[k], ...v, on, next_at: on ? ago(-168) : null };
    }
    return { data: state.saSchedules };
  },
  [`GET ${S}/overview`]: ({ params, state }) => {
    // (a website still in its first analysis has nothing yet: the dashboard waits, it does not show another site's figures)
    const one = find(state.saSites, params.id, 'Site');
    if (one.onboarding && one.onboarding.status !== 'done')
      return {
        data: {
          audit: null,
          tracking: { keywords: 0, positions: {}, movement: {} },
          search: { connected: false },
          quick_wins: { total: 0, items: [] },
          decay: { total: 0, items: [] },
          backlinks: null,
          authority: { domain: one.url, sources: [], refresh: { available: false, connected: [] } },
          ai: null,
        },
      };
    return overviewOf(state);
  },
  [`POST ${S}/authority/refresh`]: () => ({
    data: {
      results: [
        { id: 'opr', outcome: 'read' },
        { id: 'moz', outcome: 'kept' },
      ],
      sources: AUTHORITY_TILES,
      refresh: { available: false, connected: ['opr', 'moz'], next_at: ago(-7 * 24), fresh_days: 7 },
    },
  }),
  [`GET ${S}/keywords`]: ({ state }) => items(state.saKeywords),
  // (as the real route: a keyword kept already, a suggestion not followed, is followed from now on, not added twice)
  [`POST ${S}/keywords`]: ({ body, state }) => {
    let existing = 0;
    const made = body.keywords.map((k) => {
      const have = state.saKeywords.find((row) => row.keyword === k);
      if (have) {
        existing += 1;
        return Object.assign(have, { is_tracking: true });
      }
      const fresh = keyword(next(state), k);
      state.saKeywords.push(fresh);
      return fresh;
    });
    // (as services/marketing/seo-keyword-add.js answers: the rows, how many are new, how many were there)
    return [201, { items: made, added: made.length - existing, existing, total: state.saKeywords.length }];
  },
  // (as the real route: the suggestions are kept as keywords not followed, `recommended` ones first; nothing is followed by itself)
  [`POST ${S}/keywords/discover`]: ({ state }) => {
    const found = [
      {
        keyword: 'cafe with a view',
        intent: 'local',
        difficulty: 25,
        search_volume: null,
        recommended: true,
        reason: 'The pages talk about the view',
      },
      {
        keyword: 'harbor coffee roastery',
        intent: 'commercial',
        difficulty: 50,
        search_volume: null,
        recommended: false,
        reason: 'Named on two pages',
      },
    ].map((it) => {
      const have = state.saKeywords.find((k) => k.keyword === it.keyword);
      if (!have)
        state.saKeywords.push(keyword(next(state), it.keyword, { is_tracking: false, source: 'discovery', difficulty: it.difficulty }));
      return { ...it, source: 'discovery', is_tracking: Boolean(have?.is_tracking) };
    });
    return { items: found, country: 'pt', language: 'en', tracked: 0, cost_cents: 600, waived: false };
  },
  [`POST ${S}/keywords/ideas`]: ({ body }) => {
    const from = body.seed || body.domain;
    return {
      data: {
        items: [
          { keyword: `${from} for two`, search_volume: 210, difficulty: 12, cpc_cents: 45, intent: 'commercial', tracked: false },
          { keyword: `${from} by the harbor`, search_volume: 320, difficulty: 18, cpc_cents: null, intent: 'local', tracked: true },
        ],
        country: 'pt',
        language: 'en',
      },
    };
  },
  [`GET ${S}/keywords/refresh`]: ({ state }) => ({ data: { run: state.saRun || null } }),
  [`POST ${S}/keywords/refresh`]: () => {
    throw refuse(402, 'INSUFFICIENT_CREDITS', 'Insufficient credits to check the positions');
  },
  'PATCH /marketing/seo/keywords/:id': ({ params, body, state }) => ({
    keyword: Object.assign(find(state.saKeywords, params.id, 'Keyword'), body),
  }),
  'DELETE /marketing/seo/keywords/:id': ({ params, state }) => (drop(state.saKeywords, params.id), { deleted: true }),
  'GET /marketing/seo/keywords/:id/rankings': () => ({
    keyword: null,
    items: lastDays(6, (d, i) => ({ date: day(d * 7), position: 14 - i })),
  }),
  'GET /marketing/seo/keywords/:id/detail': ({ params, state }) => ({
    data: {
      keyword: state.saKeywords.find((k) => k.id === params.id) || null,
      trend: Array.from({ length: 12 }, (_v, i) => ({ month: day(30 * (11 - i)).slice(0, 7), search_volume: 240 + ((i * 37) % 90) })),
      trend_change: 0.12,
      top_results: [
        { position: 1, url: 'https://pier-kitchen.test/brunch', domain: 'pier-kitchen.test', title: 'Brunch at the pier', own: false },
        { position: 6, url: 'https://harborcafe.test/', domain: 'harborcafe.test', title: 'Harbor Cafe', own: true },
      ],
      results_date: day(1),
      history: [],
    },
  }),
  [`GET ${S}/quick-wins`]: ({ state }) => {
    const items = [
      {
        keyword: 'harbor brunch menu',
        position: 11.4,
        impressions: 640,
        clicks: 9,
        ctr: 0.014,
        expected_ctr: 0.021,
        potential_clicks: 38,
        action: 'move_up',
      },
      {
        keyword: 'brunch by the harbor',
        position: 6,
        impressions: 320,
        clicks: 4,
        ctr: 0.0125,
        expected_ctr: 0.05,
        potential_clicks: 20,
        action: 'improve_snippet',
      },
    ];
    return { data: { source: state.saSites[0].gsc?.connected ? 'gsc' : 'tracked', total: items.length, items } };
  },
  [`GET ${S}/content-decay`]: ({ query }) => {
    const key = query.dimension === 'query' ? 'harbor cafe menu' : 'https://harborcafe.test/menu';
    const items = [
      {
        key,
        clicks: 51,
        previous_clicks: 90,
        change: -39,
        change_pct: -0.433,
        impressions: 900,
        previous_impressions: 1100,
        position: 8.2,
        previous_position: 6.1,
        severity: 'medium',
      },
    ];
    return { data: { total: items.length, items } };
  },
  [`GET ${S}/share-of-voice`]: () => ({
    data: {
      keywords: 3,
      counted: 2,
      visibility_pct: 21,
      average_position: 7.5,
      positions: { top_3: 0, top_10: 1, top_20: 0, beyond: 0, not_ranking: 1 },
      not_checked: 1,
      has_results: true,
      domains: [
        { domain: 'pier-kitchen.test', share_pct: 38, keywords: 2, own: false, competitor: true },
        { domain: 'harborcafe.test', share_pct: 21, keywords: 1, own: true, competitor: false },
      ],
    },
  }),
  [`GET ${S}/performance`]: ({ query, state }) => {
    const days = Number(query.days) || 28;
    return {
      data: {
        connected: Boolean(state.saSites[0].gsc?.connected),
        days,
        synced_at: state.saSites[0].gsc?.last_sync_at || null,
        points: lastDays(days, (d, i) => ({
          date: day(d),
          clicks: 3 + (i % 7),
          impressions: 90 + ((i * 13) % 60),
          ctr: 0.04,
          position: 9.6,
        })),
        totals: {
          current: { clicks: 168, impressions: 4210, ctr: 0.04, position: 9.6 },
          previous: { clicks: 150, impressions: 4600, ctr: 0.033, position: 11 },
          change: { clicks: 0.12, impressions: -0.085, ctr: 0.21, position: -1.4 },
        },
      },
    };
  },
  [`GET ${S}/performance/rows`]: ({ query }) => {
    const page = query.dimension === 'page';
    const rows = Array.from({ length: 30 }, (_v, i) => ({
      key: page
        ? `https://harborcafe.test/${['', 'menu', 'brunch', 'about', 'book'][i % 5]}${i > 4 ? `-${i}` : ''}`
        : `harbor cafe ${['', 'menu', 'brunch', 'hours', 'booking'][i % 5]}`.trim(),
      clicks: 72 - i * 2,
      impressions: 610 - i * 12,
      ctr: 0.118 - i * 0.002,
      position: 1.4 + i * 0.6,
      previous: i % 3 ? { clicks: 70 - i * 2, impressions: 600 - i * 12, position: 1.6 + i * 0.6 } : null,
    }));
    if (query.sort === 'position') rows.sort((a, b) => a.position - b.position);
    if (query.sort === 'change')
      rows.sort((a, b) => a.clicks - (a.previous?.clicks ?? a.clicks) - (b.clicks - (b.previous?.clicks ?? b.clicks)));
    const offset = Number(query.offset) || 0;
    const limit = Number(query.limit) || 25;
    return {
      data: rows.slice(offset, offset + limit),
      page: { limit, offset, total: rows.length, has_more: offset + limit < rows.length },
    };
  },
  [`POST ${S}/performance/sync`]: ({ state }) => {
    if (!state.saSites[0].gsc?.connected) throw refuse(409, 'GSC_NOT_CONNECTED', 'Search Console is not connected for this site');
    state.saSites[0].gsc.last_sync_at = ago(0);
    return { data: { days: 90, queries: 40, pages: 12, synced_at: ago(0) } };
  },
  [`GET ${S}/gsc/connect`]: () => ({ url: 'https://consent.search.test/start' }),
  [`DELETE ${S}/gsc`]: ({ state }) => (
    Object.assign(state.saSites[0], { gsc_connected: false, gsc: { connected: false, property: null } }),
    { data: { id: state.saSites[0].id, gsc_connected: false } }
  ),
  [`GET ${S}/competitors`]: ({ state }) => ({
    data: state.saRivals,
    meta: { max: 10, suggestions: [{ domain: 'dock-bakery.test', name: 'Dock Bakery' }] },
  }),
  [`POST ${S}/competitors`]: ({ body, state }) => {
    const made = { id: next(state), domain: body.domain, brand_name: body.brand_name || null };
    state.saRivals.push(made);
    return [201, { data: made }];
  },
  [`DELETE ${S}/competitors/:rival`]: ({ params, state }) => (drop(state.saRivals, params.rival), { data: { deleted: true } }),
  'GET /marketing/seo/explorer/backlinks/summary': report('summary', {
    authority: 12,
    backlinks: 41,
    referring_domains: 9,
    broken_backlinks: 1,
    spam_score: 3,
  }),
  'GET /marketing/seo/explorer/backlinks/referring-domains': report(
    'domains',
    Array.from({ length: 30 }, (_v, i) => ({
      domain: i ? `site-${i}.test` : 'morning.test',
      authority: 44 - i,
      spam_score: (i * 7) % 90,
      backlinks: 3 + ((i * 5) % 20),
      first_seen: ago(2000 - i * 40),
    })),
  ),
  'GET /marketing/seo/explorer/backlinks/links': report('links', [
    {
      source_url: 'https://morning.test/91',
      source_domain: 'morning.test',
      source_title: 'Ten breakfasts',
      anchor: 'Harbor Cafe',
      dofollow: true,
      is_new: true,
      is_lost: false,
      source_authority: 44,
      first_seen: ago(60),
    },
  ]),
  'GET /marketing/seo/explorer/backlinks/anchors': report('anchors', [
    { anchor: 'Harbor Cafe', backlinks: 22, referring_domains: 6, first_seen: ago(2000) },
  ]),
  'GET /marketing/seo/explorer/organic/competitors': report('rivals', [
    { domain: 'pier-kitchen.test', shared_keywords: 14, keywords: 90, traffic: 1200 },
  ]),
  'GET /marketing/seo/explorer/organic/keywords': report('organic', [
    { keyword: 'harbor cafe', position: 1, search_volume: 90, traffic: 40 },
  ]),
  'POST /marketing/seo/explorer/gap': ({ body }) => ({
    data: {
      competitors: body.competitors.map((domain) => ({ domain, missing_total: 48, shared_total: 14 })),
      limit: 100,
      fetched_at: ago(0),
      cached: false,
      stale: false,
      missing: [
        {
          keyword: 'pier brunch',
          search_volume: 140,
          difficulty: 9,
          best_position: 2,
          competitors: [{ domain: 'pier-kitchen.test', position: 2 }],
        },
      ],
      weak: [
        {
          keyword: 'brunch',
          search_volume: 2400,
          difficulty: 40,
          site_position: 18,
          gap: 12,
          competitors: [{ domain: 'pier-kitchen.test', position: 6 }],
        },
      ],
    },
  }),
  'GET /marketing/seo/ai/sites/:id/summary': () => ({
    data: {
      score: 34,
      mention_rate: 50,
      citation_rate: 0,
      answers: 2,
      engines: [
        { engine: 'chatgpt', answers: 1, mention_rate: 100, citation_rate: 0 },
        { engine: 'perplexity', answers: 1, mention_rate: 0, citation_rate: 0 },
      ],
      competitors: [{ domain: 'pier-kitchen.test', brand_name: 'Pier Kitchen', mention_rate: 50, citation_rate: 50 }],
      trend: [
        { date: day(14), mention_rate: 0 },
        { date: day(1), mention_rate: 50 },
      ],
      sources: [{ domain: 'morning.test', share_pct: 50, own: false }],
      available_engines: ['chatgpt', 'perplexity'],
      max_prompts: 10,
      running: null,
    },
  }),
  'GET /marketing/seo/ai/sites/:id/prompts': ({ state }) => list(state.saPrompts),
  'POST /marketing/seo/ai/sites/:id/prompts': ({ body, state }) => {
    for (const p of body.prompts) state.saPrompts.push({ id: next(state), prompt: p, is_active: true, last_run_at: null, latest: [] });
    return [201, list(state.saPrompts)];
  },
  'GET /marketing/seo/ai/sites/:id/prompts/suggestions': () => ({ data: ['Which cafe has the best view of the harbor?'] }),
  'PATCH /marketing/seo/ai/sites/:id/prompts/:prompt': ({ params, body, state }) => ({
    data: Object.assign(find(state.saPrompts, params.prompt, 'Question'), body),
  }),
  'DELETE /marketing/seo/ai/sites/:id/prompts/:prompt': ({ params, state }) => (
    drop(state.saPrompts, params.prompt),
    { data: { deleted: true } }
  ),
  'GET /marketing/seo/ai/sites/:id/prompts/:prompt/runs': () =>
    list([{ engine: 'chatgpt', run_date: day(1), mentioned: true, cited: false, answer: 'Try **Harbor Cafe**, right by the water.' }]),
  'POST /marketing/seo/ai/sites/:id/run': ({ body, state }) => {
    if (!body || body.quoted_answers === undefined || body.quoted_credits === undefined)
      throw refuse(400, 'VALIDATION_ERROR', 'quoted_answers and quoted_credits are required');
    // nothing to ask: the press comes back with why, and nothing is charged
    if (!state.saPrompts.some((p) => p.is_active))
      return { data: { started: false, joined: false, answers: 0, engines: [], reason: 'no_prompts', running: null } };
    const joined = Boolean(state.saAiRun);
    state.saAiRun = state.saAiRun || { status: 'running', total: 4, done: 0, started_at: ago(0) };
    return [202, { data: { started: !joined, joined, answers: 4, engines: ['chatgpt', 'perplexity'], running: state.saAiRun } }];
  },
  [`GET ${S}/meta-tags`]: ({ state }) => ({ items: state.saMeta, limits: { title: 70, description: 160 } }),
  [`PUT ${S}/meta-tags/:path`]: ({ params, body, state }) => {
    const was = state.saMeta.find((t) => t.path === params.path);
    const now = {
      status: 'ready',
      warnings: [],
      on_site: { state: 'not_sent', task_id: null, at: null },
      ...was,
      path: params.path,
      ...body,
    };
    if (was) Object.assign(was, now);
    else state.saMeta.push(now);
    return now;
  },
  [`DELETE ${S}/meta-tags/:path`]: ({ params, state }) => (
    (state.saMeta = state.saMeta.filter((t) => t.path !== params.path)),
    { deleted: true }
  ),
  [`POST ${S}/meta-tags/generate`]: ({ body, state }) => {
    const made = {
      path: body.path,
      title: 'A menu for slow mornings',
      description: 'What we serve.',
      status: 'ready',
      warnings: [],
      on_site: { state: 'not_sent', task_id: null, at: null },
    };
    state.saMeta.push(made);
    return made;
  },
  [`POST ${S}/meta-tags/put-on-site`]: ({ state }) => {
    for (const t of state.saMeta) t.on_site = { state: 'working', task_id: 41, at: ago(0) };
    return [201, { task_id: 41 }];
  },
  [`POST ${S}/sitemap/crawl`]: () => ({ pages_crawled: 14, urls: 14 }),
  [`GET ${S}/site-files`]: () => ({
    data: {
      origin: 'https://harborcafe.test',
      robots: { found: true, sitemaps: ['https://harborcafe.test/sitemap.xml'] },
      crawlers: AI_CRAWLERS.map((c) => ({
        ...c,
        status: c.agent === 'PerplexityBot' ? 'blocked' : 'allowed',
        rule: c.agent === 'PerplexityBot' ? 'own' : 'none',
      })),
      ai_crawlers: AI_CRAWLERS,
      llms: { found: false, status: 404, bytes: 0 },
      humans: { found: false, status: 404, bytes: 0 },
      score: 70,
      issues: [{ id: 'llms_missing', severity: 'medium', text: 'The site has no llms.txt, the summary AI assistants read first.' }],
    },
  }),
  // the files as the server writes them: the readers kept out get their own group of the robots.txt
  [`POST ${S}/site-files/build`]: ({ body }) => {
    const blocked = AI_CRAWLERS.map((c) => c.agent).filter((a) => body?.crawlers?.[a] === 'block');
    const robots = ['# robots.txt', 'User-agent: *', 'Allow: /', ...blocked.flatMap((a) => [`User-agent: ${a}`, 'Disallow: /'])];
    robots.push('Sitemap: https://harborcafe.test/sitemap.xml');
    const llms = ['# Harbor Cafe', '', `> ${body?.summary || 'A cafe by the harbor.'}`];
    return {
      data: {
        robots_txt: robots.join('\n'),
        llms_txt: llms.join('\n'),
        humans_txt: `/* TEAM */\nContact: ${body?.contact || 'Ana'}`,
        pages: 14,
      },
    };
  },
};

// ── the blog ──────────────────────────────────────────────────────────────────────────────────────────────────

const CATALOGUE = [
  {
    id: 'wordpress',
    name: 'WordPress',
    group: 'cms', // (the real catalogue groups each service: cms, store, builder, automation, webhook)
    summary: 'A WordPress website or blog.',
    website: 'https://wordpress.test',
    connect: 'form',
    ready: true,
    steps: ['In WordPress, open Users, then Profile.', 'Make an application password and paste it here.'],
    fields: [
      { key: 'site_url', label: 'Address of the blog', type: 'url', required: true, placeholder: 'https://' },
      { key: 'username', label: 'User name', type: 'text', required: true },
      { key: 'app_password', label: 'Application password', type: 'secret', required: true },
    ],
    settings: [
      {
        key: 'status',
        label: 'Arrives as',
        type: 'select',
        default: 'publish',
        options: [
          { value: 'publish', label: 'Published' },
          { value: 'draft', label: 'A draft' },
        ],
      },
    ],
  },
  {
    id: 'webflow',
    name: 'Webflow',
    group: 'builder',
    summary: 'A collection of a Webflow website.',
    website: 'https://webflow.test',
    connect: 'oauth',
    ready: true,
    steps: [],
    fields: [],
    settings: [],
  },
];
const act =
  (status, more = {}) =>
  ({ params, body, state }) => {
    const one = find(state.saArticles, params.id, 'Article');
    Object.assign(one, { status, updated_at: ago(0) }, typeof more === 'function' ? more(body) : more);
    // (the real route answers the row with `on_site` and what the site said of it)
    return { data: { ...one, on_site: status === 'published', site: { live: status === 'published', reason: null, message: null } } };
  };
const OPTIONS = {
  article_lengths: [
    { id: 'short', label: 'Short', words: 'About 700 words' },
    { id: 'medium', label: 'Medium', words: 'About 1,200 words' },
  ],
  tones: [{ id: 'warm', label: 'Warm', description: 'Like a person who knows the place.' }],
  languages: [{ id: 'en', label: 'English' }],
  image_styles: [{ id: 'photo', label: 'Photographs' }],
  content: [{ key: 'include_faq', label: 'Questions and answers', hint: 'A few at the end of each article.' }],
};

/** The settings as the real route answers them (routes/marketing/blog.js settingsAnswer). */
const blogSettings = (state) => ({
  product_slug: 'harbor-cafe',
  auto_share_account_ids: [],
  blog_page_url: null,
  ...state.saBlog,
  options: OPTIONS,
  external: false,
  publishing_connections: null,
  site_env: 'prod',
  test_copy_separate: false,
  site: { available: true, reason: null, message: null, action: null },
  blog_on_site: true,
  default_blog_title: 'Harbor Cafe blog',
  site_name: 'Harbor Cafe',
  blog_url: 'https://harbor-cafe.orkosi.app/blog',
  feed_url: 'https://harbor-cafe.orkosi.app/blog/feed.xml',
  limits: {
    tone_instructions: 500,
    fact_sheet: 4000,
    image_style_instructions: 300,
    title: 200,
    slug: 120,
    excerpt: 300,
    content: 200000,
    url: 2000,
    tags: 10,
    tag: 40,
    author_name: 120,
    meta_title: 70,
    meta_title_ideal: 60,
    meta_description: 160,
    primary_keyword: 80,
    blog_title: 120,
    blog_description: 300,
    topic: 300,
    share_accounts: 20,
  },
  draft_price_cents: 20,
  draft_writing_cents: 32,
  cover_price_cents: 25,
  picture_price_cents: 25,
  article_pictures: 2,
  draft_wait_ms: 240000,
});

const blog = {
  'GET /marketing/blog': ({ query, state }) => {
    const mine = query.product_slug === 'harbor-cafe' ? state.saArticles : [];
    const rows = mine.filter(
      (a) => (!query.status || a.status === query.status) && (!query.q || a.title.toLowerCase().includes(query.q.toLowerCase())),
    );
    const counts = {};
    for (const a of mine) counts[a.status] = (counts[a.status] || 0) + 1;
    // (`on_site` as the real route adds it: a published row the product's site holds)
    const shaped = rows.map((a) => ({ ...a, on_site: a.on_site ?? a.status === 'published' }));
    return list(shaped, { meta: { counts, blog_url: `https://${query.product_slug}.orkosi.app/blog`, total: rows.length } });
  },
  'POST /marketing/blog': ({ body, state }) => {
    const made = article(next(state), body.title, 'draft', { ...body, tags: body.tags || [], updated_at: ago(0) });
    state.saArticles.unshift(made);
    return [201, { data: made }];
  },
  'GET /marketing/blog/:id': ({ params, state }) => {
    const one = find(state.saArticles, params.id, 'Article');
    return { data: { ...one, on_site: one.on_site ?? one.status === 'published' } };
  },
  'PATCH /marketing/blog/:id': ({ params, body, state }) => {
    const one = Object.assign(find(state.saArticles, params.id, 'Article'), body, { updated_at: ago(0) });
    return { data: { ...one, on_site: one.on_site ?? one.status === 'published' } };
  },
  'DELETE /marketing/blog/:id': ({ params, state }) => (drop(state.saArticles, params.id), { data: { deleted: true } }),
  'POST /marketing/blog/:id/publish': act('published', () => ({ published_at: ago(0), scheduled_at: null })),
  'POST /marketing/blog/:id/schedule': act('scheduled', (body) => ({ scheduled_at: body.scheduled_at })),
  'POST /marketing/blog/:id/unpublish': act('draft', { published_at: null, scheduled_at: null }),
  'POST /marketing/blog/:id/archive': act('archived'),
  // (the real route answers what came of it: the drafts made and the accounts skipped, with the reason)
  'POST /marketing/blog/:id/share': ({ body }) => [
    201,
    {
      data: {
        created: body.account_ids
          .filter((id) => String(id) !== '2')
          .map((id) => ({ account_id: id, post_id: 700 + Number(id), status: 'draft' })),
        skipped: body.account_ids
          .filter((id) => String(id) === '2')
          .map((id) => ({ account_id: id, reason: 'This account cannot post links.' })),
      },
    },
  ],
  'GET /marketing/blog/jobs': ({ state }) => ({ data: { jobs: state.saJobs } }),
  'GET /marketing/blog/generate/options': ({ state }) => ({
    data: {
      keywords: state.saKeywords.map((k) => ({ id: k.id, keyword: k.keyword })),
      prompts: state.saPrompts.map((p) => ({ id: p.id, prompt: p.prompt })),
      competitors: state.saRivals,
      article_types: [
        { id: 'guide', label: 'A guide' },
        { id: 'list', label: 'A list' },
      ],
      competitor_article_types: [{ id: 'comparison', label: 'A comparison' }],
      article: { sections: 5, pictures: 2, cover: true },
      prices: { draft_cents: 20, cover_cents: 25, picture_cents: 25, writing_cents: 32 },
    },
  }),
  // (the real route: 202 `{ job, replayed, cost }`; the same retry key answers the run already queued, charged once)
  'POST /marketing/blog/generate': ({ body, state }) => {
    const before = state.saJobs.find((j) => j.generation_key === body.idempotency_key);
    if (before) return [202, { data: { job: before, replayed: true } }];
    const source = { keyword: state.saKeywords, prompt: state.saPrompts, competitor: state.saRivals }[body.source];
    const row = source?.find((r) => String(r.id) === String(body[`${body.source}_id`]));
    const job = {
      id: Number(next(state)),
      product_slug: body.product_slug,
      status: 'queued',
      source: body.source,
      phase: null,
      phase_description: null,
      progress: 0,
      done: 0,
      total: 9,
      title: body.topic || row?.keyword || row?.prompt || (row && `About ${row.name || row.domain}`) || null,
      keyword: body.keyword || row?.keyword || null,
      free_from_orkosi: false,
      post_id: null,
      error: null,
      error_code: null,
      cost: null,
      cover: null,
      pictures: null,
      created_at: ago(0),
      started_at: null,
      finished_at: null,
      generation_key: body.idempotency_key,
    };
    state.saJobs.push(job);
    return [202, { data: { job, replayed: false, cost: { amount_cents: 97, waived: false, balance_cents: 89903 } } }];
  },
  // (the real answer of the settings: the limits of an article, where published articles appear, the prices)
  'GET /marketing/blog/settings': ({ state }) => ({ data: blogSettings(state) }),
  'PUT /marketing/blog/settings': ({ body, state }) => {
    const form = without(body, 'product_slug');
    if (form.auto_share === true && !(form.auto_share_account_ids || state.saBlog.auto_share_account_ids || []).length)
      throw refuse(400, 'BLOG_VALIDATION', 'Choose at least one account to share new articles to.');
    Object.assign(state.saBlog, form, { updated_at: ago(0) });
    return { data: blogSettings(state) };
  },
  'GET /marketing/blog/publishing': ({ state }) => ({
    data: {
      site: { available: true, external: false, message: 'Published articles show on harborcafe.test/blog.' },
      destinations: state.saDestinations,
      catalogue: CATALOGUE,
      limit: 5,
    },
  }),
  'POST /marketing/blog/destinations': ({ body, state }) => {
    if (body.credentials.app_password === 'wrong')
      throw refuse(422, 'DESTINATION_REFUSED', 'WordPress did not accept that application password.');
    const made = {
      id: next(state),
      provider: body.provider,
      name: 'WordPress',
      label: body.credentials.site_url,
      status: 'connected',
      is_active: true,
      remove_on_unpublish: true,
      fields: { site_url: body.credentials.site_url, username: body.credentials.username, app_password: { configured: true } },
      settings: { status: 'publish' },
      options: {},
      has_generated_secret: false,
      capabilities: { update: true, remove: true, draft: true },
      last_error: null,
      last_delivery_at: null,
    };
    state.saDestinations.push(made);
    return [201, { data: made }];
  },
  'PATCH /marketing/blog/destinations/:id': ({ params, body, state }) => ({
    data: Object.assign(find(state.saDestinations, params.id, 'Destination'), body),
  }),
  'DELETE /marketing/blog/destinations/:id': ({ params, state }) => (drop(state.saDestinations, params.id), { data: { deleted: true } }),
  'POST /marketing/blog/destinations/:id/test': ({ params, state }) => ({
    data: { ok: true, message: null, destination: find(state.saDestinations, params.id, 'Destination') },
  }),
  'POST /marketing/blog/destinations/:id/secret': () => ({ data: { secret: 'a-secret-shown-once' } }),
  'GET /marketing/blog/destinations/oauth/:provider/start': () => ({ data: { url: 'https://consent.webflow.test/start' } }),
  'GET /marketing/blog/deliveries': () =>
    list([
      {
        id: '1',
        post_id: '81',
        post_title: 'Five tables with a view',
        name: 'WordPress',
        action: 'publish',
        status: 'failed',
        url: null,
        error: 'The blog did not answer.',
        updated_at: ago(3),
      },
    ]),
  'POST /marketing/blog/deliveries/:id/retry': ({ params }) => ({ data: { id: params.id, status: 'pending' } }),
  'GET /marketing/blog/autopilot': ({ state }) => ({
    data: {
      settings: state.saAutopilot,
      cadence: { min_days: 4, max_days: 30, message: 'At most one article every 4 days: more than that hurts a website in search.' },
      plan: { included: true },
      usage: { this_month: 1, limit: 8, remaining: 7 },
      price_cents: 20,
      writing_cents: 32,
      queue: { next_publication_at: state.saAutopilot.enabled ? ago(-60) : null },
      topics: { remaining: 6 },
      options: {
        sources: [
          { id: 'keywords', label: 'Your keywords' },
          { id: 'prompts', label: 'Your AI questions' },
        ],
        types: [
          { id: 'guide', label: 'Guides' },
          { id: 'list', label: 'Lists' },
        ],
      },
      paused: null,
    },
  }),
  'PUT /marketing/blog/autopilot': ({ body, state }) => {
    const form = without(body, 'product_slug');
    Object.assign(state.saAutopilot, form);
    return { data: { settings: state.saAutopilot } };
  },
  'GET /marketing/blog/calendar': ({ state }) => ({
    data: {
      items: state.saArticles
        .filter((a) => a.published_at || a.scheduled_at)
        .map((a) => ({ id: a.id, title: a.title, status: a.status, at: a.published_at || a.scheduled_at })),
      // (the real route lists the drafts without a date, and what autopilot charges and at what pace)
      drafts: state.saArticles.filter((a) => a.status === 'draft').map((a) => ({ id: a.id, title: a.title, updated_at: a.updated_at })),
      planned: [{ at: ago(-120) }],
      autopilot: { enabled: state.saAutopilot.enabled, price_cents: 20, cadence: { min_days: 4 } },
    },
  }),
  'GET /marketing/media-library': () =>
    list([
      {
        id: 'library:1',
        source: 'library',
        type: 'image',
        url: picture('The bar'),
        key: 'k1',
        label: 'The bar',
        alt: '',
        created_at: ago(90),
      },
    ]),
  'GET /marketing/address': ({ query }) => ({ address: addressOf(query.product_slug) }),
};

// ── the brand radar ───────────────────────────────────────────────────────────────────────────────────────────

const PLACES = [
  {
    id: 'web',
    label: 'Web',
    description: 'Newspapers and magazines.',
    paid: true,
    price: { credits: 45, basis: 'at_most', units: 20 },
    default: true,
    available: true,
    unavailable_reason: null,
  },
  {
    id: 'lookalike',
    label: 'Lookalike websites',
    description: 'New addresses that look like yours.',
    paid: false,
    price: null,
    default: true,
    available: true,
    unavailable_reason: null,
  },
  {
    id: 'reviews',
    label: 'Reviews',
    description: 'Review websites.',
    paid: true,
    price: null,
    default: false,
    available: false,
    unavailable_reason: 'It is not ready yet.',
  },
];
const OWN_SITE = {
  domain: 'harborcafe.test',
  risk: 'low',
  checked_at: ago(24),
  signals: [{ level: 'good', text: 'The address is nine years old.' }],
};

const radar = {
  'GET /marketing/brand-radar': ({ query, state }) => {
    const mine = query.product_slug === 'harbor-cafe';
    const m = state.saMentions;
    return {
      data: {
        monitor: mine ? state.saMonitor : null,
        suggested: mine ? null : { url: 'https://quaybooks.test', brand_name: 'Quay Books' },
        sources: PLACES,
        price: { key: 'brand_radar.scan', usd: 0.25, credits: 25 },
        limits: { max_terms: 8, max_new_per_scan: 60 },
        summary: mine
          ? {
              total: m.length,
              last_30_days: m.length,
              unread: m.filter((x) => x.status === 'new').length,
              harmful_open: m.filter((x) => x.harmful && x.status === 'new').length,
              harmful_total: 1,
              sentiment: { positive: 1, negative: 1, neutral: 0 },
              by_source: [
                { source: 'web', mentions: 1, harmful: 0 },
                { source: 'lookalike', mentions: 1, harmful: 1 },
              ],
              by_day: lastDays(10, (d, i) => ({ day: day(d), mentions: i % 4 })),
            }
          : null,
        scans: mine ? state.saScans : [],
        running: mine ? state.saScans.find((s) => s.status === 'running') || null : null,
        own_site: mine ? OWN_SITE : null,
      },
    };
  },
  'PUT /marketing/brand-radar/monitor': ({ body, state }) => ({ data: Object.assign(state.saMonitor, body) }),
  'POST /marketing/brand-radar/monitors/:id/scans': ({ state }) => {
    const scan = {
      id: next(state),
      status: 'running',
      found: 0,
      added: 0,
      harmful: 0,
      sources: [],
      charged_cents: null,
      error: null,
      started_at: ago(0),
      finished_at: null,
    };
    state.saScans.unshift(scan);
    return [202, { data: scan }];
  },
  'GET /marketing/brand-radar/monitors/:id/mentions': ({ query, state }) =>
    list(
      state.saMentions.filter(
        (m) =>
          (query.status === 'all' || ((query.status || 'open') === 'open' ? m.status !== 'dismissed' : m.status === query.status)) &&
          (!query.harmful || m.harmful) &&
          (!query.source || m.source === query.source) &&
          (!query.sentiment || m.sentiment === query.sentiment),
      ),
    ),
  'GET /marketing/brand-radar/monitors/:id/site': () => ({ data: OWN_SITE }),
  'GET /marketing/brand-radar/mentions/:id': ({ params, state }) => {
    const one = find(state.saMentions, params.id, 'Mention');
    const reading = {
      domain: one.source_domain,
      risk: 'high',
      checked_at: ago(1),
      signals: [{ level: 'bad', text: 'It was registered six days ago.' }],
    };
    const known = {
      domain: one.source_domain,
      risk: 'low',
      checked_at: ago(30),
      signals: [{ level: 'good', text: 'The name is eleven years old.' }],
    };
    return { data: { ...one, site: one.source === 'lookalike' ? reading : known } };
  },
  'PATCH /marketing/brand-radar/mentions/:id': ({ params, body, state }) => ({
    data: Object.assign(find(state.saMentions, params.id, 'Mention'), body),
  }),
  'POST /marketing/brand-radar/mentions/:id/task': ({ params, state }) => [
    201,
    { data: Object.assign(find(state.saMentions, params.id, 'Mention'), { task_id: 41 }) },
  ],
};

// ── ads ───────────────────────────────────────────────────────────────────────────────────────────────────────

const C = '/marketing/ads/campaigns/:id';
const here = (query) => (query.product || query.product_slug || 'harbor-cafe') === 'harbor-cafe';
const goLive = ({ params, body, state }) => {
  const one = find(state.saCampaigns, params.id, 'Campaign');
  if (!body.confirm) throw refuse(428, 'CONFIRM_REQUIRED', 'Read what the campaign will spend, then confirm it.');
  // (the server puts a campaign live in steps: the first answer has work left)
  if (!one.stepped) return ((one.stepped = true), { ...one, partial: true, left: 1 });
  return Object.assign(one, { status: 'active', external_id: `c-${one.id}`, last_synced_at: ago(0) });
};
const PLATFORMS = [
  {
    id: 'meta',
    label: 'Meta Pixel (Facebook + Instagram)',
    id_label: 'Pixel / dataset id',
    id_hint: 'Events Manager, Data sources, your pixel, Settings (15 or 16 digits)',
    token_label: 'Conversions API access token',
    token_hint: 'Events Manager, Settings, Conversions API, Generate access token',
    test_code_label: 'Test event code',
    standard_events: ['PageView', 'Purchase', 'Lead'],
    network: null,
    auth: 'token',
    browser_pixel: true,
    event_map: null,
    test_without_code: false,
  },
  {
    id: 'google',
    label: 'Google Ads conversions',
    id_label: 'Google Ads account id',
    id_hint: 'The 10-digit number at the top of Google Ads.',
    token_label: null,
    token_hint: null,
    test_code_label: null,
    standard_events: ['Purchase', 'Lead'],
    network: 'google',
    auth: 'account',
    browser_pixel: false,
    event_map: { label: 'Conversion action id', hint: 'The number after ctId= in the address of the action.' },
    test_without_code: false,
  },
];
const guide = (id, kind, label, extra = {}) => ({
  id,
  kind,
  label,
  short: label,
  provider: id.split('_')[0],
  available: true,
  summary: `Connect ${label} so Orkosi can work with it.`,
  prerequisites: ['An account you can sign in to.', 'A way to pay, set up at the network.'],
  steps: [
    {
      n: 1,
      title: 'Open the account',
      minutes: 5,
      where: 'The network, Settings',
      detail: 'Sign in and look for the number of the account.',
    },
    { n: 2, title: 'Connect it', minutes: 3, where: 'Orkosi, Ads, Ad accounts', detail: 'Press Connect and agree on the page that opens.' },
  ],
  verify: ['The account is in the list, marked as connected.'],
  left: ['Old invoices are not brought in.'],
  total_minutes: 8,
  status: { connected: 0, provider_configured: true, ready: true },
  ...extra,
});

const ads = {
  // (as the real list answers each row: why it has no numbers, its pacing against its limit, whether it was imported)
  'GET /marketing/ads/campaigns': ({ query, state }) =>
    list(
      (here(query)
        ? state.saCampaigns.filter(
            (c) => (!query.status || c.status === query.status) && (!query.provider || c.provider === query.provider),
          )
        : []
      ).map((c) => ({
        ...c,
        imported: c.imported === true,
        metrics_status: !c.external_id
          ? 'not_published'
          : c.sync_status === 'error' && c.sync_error
            ? 'sync_error'
            : !c.last_synced_at
              ? 'never_synced'
              : 'ok',
        budget: {
          budget: {
            daily_cents: c.daily_budget_cents,
            lifetime_cents: c.lifetime_budget_cents,
            type: c.daily_budget_cents > 0 ? 'daily' : c.lifetime_budget_cents > 0 ? 'lifetime' : 'none',
          },
          spend_cap_cents: c.spend_cap_cents,
          budget_alert_pct: c.budget_alert_pct || 80,
          auto_pause_at_cap: c.auto_pause_at_cap !== false,
          spent_total_cents: c.external_id ? 13440 : 0,
          pct_of_cap: c.spend_cap_cents > 0 && c.external_id ? Math.round((13440 / c.spend_cap_cents) * 100) : null,
          cap_reached: Boolean(c.spend_cap_cents > 0 && c.external_id && 13440 >= c.spend_cap_cents),
          alerts: [],
        },
        ad_set_budgets: null,
      })),
    ),
  'POST /marketing/ads/campaigns': ({ body, state }) => {
    const made = campaign(next(state), body.name, 'draft', { ...body, provider: 'google', currency: 'EUR' });
    state.saCampaigns.unshift(made);
    return [201, made];
  },
  [`GET ${C}`]: ({ params, state }) => find(state.saCampaigns, params.id, 'Campaign'),
  [`PATCH ${C}`]: ({ params, body, state }) => Object.assign(find(state.saCampaigns, params.id, 'Campaign'), body),
  [`DELETE ${C}`]: ({ params, state }) => (drop(state.saCampaigns, params.id), { deleted: true }),
  [`GET ${C}/go-live`]: ({ params, state }) => {
    const one = find(state.saCampaigns, params.id, 'Campaign');
    const problems = one.ads.length || one.status === 'paused' ? [] : [{ code: 'NO_ADS', message: 'Add at least one ad.' }];
    return {
      data: {
        ready: !problems.length,
        problems,
        refused: null,
        account: { id: '11', name: 'Harbor Cafe', provider: 'google' },
        paid_from: 'network',
        budget: { daily_cents: one.daily_budget_cents, lifetime_cents: one.lifetime_budget_cents, currency: 'EUR' },
        confirm: { account_id: '11', daily_budget_cents: one.daily_budget_cents },
      },
    };
  },
  [`POST ${C}/publish`]: goLive,
  [`POST ${C}/resume`]: goLive,
  [`POST ${C}/pause`]: ({ params, state }) => Object.assign(find(state.saCampaigns, params.id, 'Campaign'), { status: 'paused' }),
  [`POST ${C}/sync`]: ({ params, state }) => Object.assign(find(state.saCampaigns, params.id, 'Campaign'), { last_synced_at: ago(0) }),
  [`POST ${C}/duplicate`]: ({ params, state }) => {
    const from = find(state.saCampaigns, params.id, 'Campaign');
    const made = campaign(next(state), `${from.name} (copy)`, 'draft');
    state.saCampaigns.unshift(made);
    return [201, made];
  },
  [`GET ${C}/metrics`]: ({ params, state }) =>
    find(state.saCampaigns, params.id, 'Campaign').external_id ? { series: METRICS, totals: TOTALS } : { series: [], totals: {} },
  [`POST ${C}/adsets`]: ({ params, body, state }) => {
    const made = { id: next(state), daily_budget_cents: null, ...body };
    find(state.saCampaigns, params.id, 'Campaign').ad_sets.push(made);
    return [201, made];
  },
  [`DELETE ${C}/adsets/:set`]: ({ params, state }) => {
    const one = find(state.saCampaigns, params.id, 'Campaign');
    drop(one.ad_sets, params.set);
    one.ads = one.ads.filter((a) => String(a.ad_set_id) !== params.set);
    return { deleted: true };
  },
  [`POST ${C}/ads/bulk`]: ({ params, body, state }) => {
    const one = find(state.saCampaigns, params.id, 'Campaign');
    const made = body.creative_ids.map((id) => {
      const c = find(state.saCreatives, id, 'Creative');
      return {
        id: next(state),
        ad_set_id: String(body.ad_set_ids[0]),
        name: c.name,
        status: 'active',
        sync_error: null,
        creative_name: c.name,
        creative_headline: c.headline,
        creative_image_url: c.image_url,
        metrics_7d: null,
      };
    });
    one.ads.push(...made);
    return [201, { items: made, created: made.length }];
  },
  [`PATCH ${C}/ads/:ad`]: ({ params, body, state }) =>
    Object.assign(find(find(state.saCampaigns, params.id, 'Campaign').ads, params.ad, 'Ad'), body),
  [`DELETE ${C}/ads/:ad`]: ({ params, state }) => (drop(find(state.saCampaigns, params.id, 'Campaign').ads, params.ad), { deleted: true }),
  'GET /marketing/ads/objectives': () => ({
    items: [
      { id: 'OUTCOME_TRAFFIC', label: 'Traffic', description: 'People who open your website.' },
      { id: 'OUTCOME_LEADS', label: 'Leads', description: 'People who leave their contact.' },
    ],
    cta_types: ['LEARN_MORE', 'BOOK_TRAVEL', 'SHOP_NOW', 'NO_BUTTON'],
    limits: { headline: 40, primary_text: 125, description: 30, max_creatives_per_batch: 10 },
  }),
  // (the real shape: from, to, totals, the series of the window asked for, and the sums per campaign: ads-econ.mjs)
  'GET /marketing/ads/metrics/overview': ({ query, state }) => adsOverviewOf(query, state),
  'GET /marketing/ads/creatives': ({ query, state }) => items(here(query) ? state.saCreatives : []),
  'POST /marketing/ads/creatives': ({ body, state }) => {
    const made = creative(next(state), body.headline, body.primary_text, body);
    state.saCreatives.unshift(made);
    return [201, made];
  },
  'POST /marketing/ads/creatives/generate': ({ body, state }) => {
    const made = Array.from({ length: body.count }, (_v, i) => creative(next(state), `Slow mornings ${i + 1}`, body.brief));
    state.saCreatives.unshift(...made);
    return [201, { items: made, created: made.length, failed: 0 }];
  },
  'POST /marketing/ads/creatives/reference-images': ({ body, files }) => [
    201,
    {
      id: '1',
      url: picture(files[0].name),
      file_name: files[0].name,
      file_type: files[0].type,
      size_bytes: files[0].size,
      product_slug: body.product_slug,
      metadata: {},
      created_at: ago(0),
    },
  ],
  'PATCH /marketing/ads/creatives/:id/copy': ({ params, body, state }) =>
    Object.assign(find(state.saCreatives, params.id, 'Creative'), body),
  'DELETE /marketing/ads/creatives/:id': ({ params, state }) => {
    if (
      state.saCampaigns.some(
        (c) => c.status === 'active' && c.ads.some((a) => a.creative_name === find(state.saCreatives, params.id, 'Creative').name),
      )
    )
      throw refuse(409, 'CREATIVE_IN_USE', 'This creative is used by a running ad. Pause the ad first.');
    drop(state.saCreatives, params.id);
    return { deleted: true };
  },
  // (the shape of services/marketing/ads-creative-insights.js: each creative with its numbers, the best one, the groups, the totals)
  'GET /marketing/ads/creatives/insights': ({ query, state }) => {
    const mine = here(query);
    const row = (id, over) => ({ ...state.saCreatives.find((c) => c.id === id), currency: 'EUR', ...over });
    const creatives = mine
      ? [
          row('501', { spend_cents: 9800, results: 12, cost_per_result_cents: 816, roas: 3.5, ctr: 3.8, ads: 1, active_ads: 1, frequency_7d: 1.6, format: 'square', angle: 'social_proof', fatigue: { state: 'fresh', reasons: [] } }), // prettier-ignore
          row('502', { spend_cents: 3640, results: 2, cost_per_result_cents: 1820, roas: null, ctr: 0.9, ads: 2, active_ads: 0, frequency_7d: 4.2, format: 'portrait', angle: 'offer', fatigue: { state: 'fatigued', reasons: ['frequency'] } }), // prettier-ignore
        ]
      : [];
    return {
      from: query.from || day(29),
      to: query.to || day(0),
      currency: 'EUR',
      one_currency: true,
      best_id: mine ? '501' : null,
      creatives,
      groups: mine
        ? [
            {
              attribute: 'format',
              label: 'Format',
              values: [
                { value: 'square', creatives: 1, spend_cents: 9800, results: 12, spend_share_pct: 72.9, result_share_pct: 85.7 },
                { value: 'portrait', creatives: 1, spend_cents: 3640, results: 2, spend_share_pct: 27.1, result_share_pct: 14.3 },
              ],
            },
          ]
        : [],
      totals: { spend_cents: 13440, results: 14, cost_per_result_cents: 960, roas: 2.55, ctr: 2.9 },
      complete: true,
    };
  },
  'GET /marketing/ads/check': ({ query, state }) => ({ findings: here(query) ? state.saFindings : [] }),
  'POST /marketing/ads/check/dismiss': ({ body, state }) => (
    (state.saFindings = state.saFindings.filter((f) => f.key !== body.key)),
    { dismissed: true }
  ),
  // (the shape of services/marketing/ads-business.js: the period and the one compared, both sides, the goals' progress)
  'GET /marketing/ads/business': ({ query, state }) => {
    const now = day(0).slice(0, 7);
    const mine = here(query);
    const month = query.month || now;
    const today = day(0);
    const complete = month !== now;
    const to = complete ? `${month}-28` : today;
    const dayN = Number(to.slice(8, 10));
    const before = `${month.slice(0, 4)}-${String(Number(month.slice(5, 7)) - 1 || 12).padStart(2, '0')}`;
    const g = state.saGoals;
    const progress = [];
    if (mine && g.revenue_cents)
      progress.push({ id: 'revenue_cents', kind: 'at_least', goal: g.revenue_cents, value: 218000, projected: Math.round((218000 * 30) / dayN), pct: Math.round((218000 / g.revenue_cents) * 1000) / 10, state: 'on_track' }); // prettier-ignore
    if (mine && g.ad_spend_cents)
      progress.push({ id: 'ad_spend_cents', kind: 'at_most', goal: g.ad_spend_cents, value: 13440, projected: Math.round((13440 * 30) / dayN), pct: Math.round((13440 / g.ad_spend_cents) * 1000) / 10, state: 'on_track' }); // prettier-ignore
    if (mine && g.return_ratio)
      progress.push({ id: 'return_ratio', kind: 'at_least', goal: g.return_ratio, value: 16.2, projected: null, pct: Math.round((16.2 / g.return_ratio) * 1000) / 10, state: 16.2 >= g.return_ratio ? 'reached' : 'off_track' }); // prettier-ignore
    return {
      product: 'harbor-cafe',
      month,
      months: [now, day(35).slice(0, 7)],
      period: { from: `${month}-01`, to, complete },
      previous: { from: `${before}-01`, to: `${before}-${to.slice(8, 10)}` },
      currency: 'EUR',
      payments: { status: mine ? 'ok' : 'no_account', reason: null, mode: mine ? 'connect' : null, truncated: false },
      revenue: mine
        ? {
            cents: 218000,
            payments: 64,
            customers: 51,
            new_customers: 20,
            unidentified_payments: 0,
            partial: false,
            new_customers_exact: true,
            previous: { cents: 200000, payments: 58, customers: 47, new_customers: 25 },
            other_currencies: [],
          }
        : null,
      spend: {
        cents: mine ? 13440 : 0,
        previous_cents: mine ? 12000 : 0,
        by_network: mine
          ? [
              { provider: 'google', cents: 10000 },
              { provider: 'meta', cents: 3440 },
            ]
          : [],
        other_currencies: [],
        comparable: true,
      },
      blended: {
        return_ratio: mine ? 16.2 : null,
        cost_per_new_customer_cents: mine ? 672 : null,
        after_ads_cents: mine ? 204560 : null,
        previous: {
          return_ratio: mine ? 16.7 : null,
          cost_per_new_customer_cents: mine ? 480 : null,
          after_ads_cents: mine ? 188000 : null,
        },
      },
      daily: mine ? lastDays(14, (d, i) => ({ date: day(d), revenue_cents: 9000 + (i % 4) * 2500, spend_cents: 700 + i * 40 })) : [],
      goals: mine ? g : {},
      progress,
      new_customer_lookback_days: 365,
      generated_at: ago(0),
    };
  },
  'PUT /marketing/ads/business/goals': ({ body, state }) => ({ goals: Object.assign(state.saGoals, body) }),
  // (the shape of services/marketing/budget.js overview(): pacing per campaign, totals per currency, the accounts, the events)
  'GET /marketing/ads/budget': ({ query, state }) => {
    const mine = here(query) ? state.saCampaigns : [];
    const items = mine.map((c) => {
      const live = Boolean(c.external_id);
      const total = live ? 13440 : 0;
      const cap = c.spend_cap_cents ?? null;
      const alerts = [];
      if (cap && total >= (cap * (c.budget_alert_pct || 80)) / 100 && total < cap)
        alerts.push({ kind: 'cap_near', message: `${Math.round((total / cap) * 100)}% of the spend cap used` });
      if (c.paused_reason === 'spend_cap') alerts.push({ kind: 'paused_by_cap', message: 'Paused automatically at the spend cap' });
      return {
        id: c.id,
        name: c.name,
        status: c.status,
        paused_reason: c.paused_reason || null,
        objective: c.objective,
        product_slug: c.product_slug,
        sync_status: live ? 'synced' : null,
        sync_error: null,
        external_id: c.external_id,
        start_at: c.start_at,
        end_at: c.end_at,
        last_synced_at: c.last_synced_at,
        budget_alert_sent_at: null,
        currency: c.currency,
        ad_account_id: '11',
        ad_account_name: 'Harbor Cafe',
        ad_account_is_platform_default: false,
        tracking_pixel_id: live ? '801' : null,
        tracking_pixel_external_id: live ? '100200300400500' : null,
        tracking_pixel_name: live ? 'Harbor website' : null,
        budget: {
          type: c.daily_budget_cents > 0 ? 'daily' : c.lifetime_budget_cents > 0 ? 'lifetime' : null,
          daily_cents: c.daily_budget_cents || 0,
          lifetime_cents: c.lifetime_budget_cents || 0,
        },
        spend_cap_cents: cap,
        budget_alert_pct: c.budget_alert_pct || 80,
        auto_pause_at_cap: c.auto_pause_at_cap !== false,
        spent_total_cents: total,
        spent_today_cents: live ? 910 : 0,
        spent_period_cents: live ? 6240 : 0,
        pct_of_cap: cap ? Math.round((total / cap) * 100) : null,
        pct_of_lifetime: null,
        remaining_to_cap_cents: cap ? Math.max(0, cap - total) : null,
        days_running: live ? 17 : 0,
        days_remaining: c.end_at ? 12 : null,
        run_rate_cents_per_day: live ? 790 : 0,
        projected_spend_cents: live ? 23700 : null,
        projection_basis: live ? '30d' : null,
        alert_basis: cap ? { kind: 'cap', cents: cap } : null,
        alert_pct_now: cap ? Math.round((total / cap) * 100) : null,
        cap_reached: Boolean(cap && total >= cap),
        alerts,
        events: [],
      };
    });
    const sum = (key) => items.reduce((n, c) => n + Number(c[key] || 0), 0);
    const totals = mine.length
      ? {
          currency: 'EUR',
          campaigns: items.length,
          active: items.filter((c) => c.status === 'active').length,
          paused_by_cap: items.filter((c) => c.paused_reason === 'spend_cap').length,
          capped: items.filter((c) => c.spend_cap_cents > 0).length,
          spent_total_cents: sum('spent_total_cents'),
          spent_today_cents: sum('spent_today_cents'),
          spent_period_cents: sum('spent_period_cents'),
          projected_spend_cents: sum('projected_spend_cents'),
          daily_budget_cents: items.filter((c) => c.status === 'active').reduce((n, c) => n + c.budget.daily_cents, 0),
          spend_cap_cents: sum('spend_cap_cents'),
        }
      : null;
    return {
      from: query.from || day(6),
      to: query.to || day(0),
      as_of: ago(0),
      currency: mine.length ? 'EUR' : null,
      totals_by_currency: totals ? { EUR: totals } : {},
      totals,
      accounts: mine.length
        ? [
            {
              id: '11',
              name: 'Harbor Cafe',
              external_id: 'act_11',
              is_platform_default: false,
              status: 'active',
              currency: 'EUR',
              balance_cents: 48200,
              amount_spent_cents: 151800,
              spend_cap_cents: null,
              account_synced_at: ago(2),
            },
          ]
        : [],
      items,
      events: mine.length
        ? [
            {
              id: 'e1',
              campaign_id: '201',
              campaign_name: 'Spring brunch',
              kind: 'alert',
              details: { pct: 82, basis: 'cap', spent_total_cents: 24600, basis_cents: 30000, threshold_pct: 80, currency: 'EUR' },
              created_at: ago(30),
            },
            {
              id: 'e2',
              campaign_id: '201',
              campaign_name: 'Spring brunch',
              kind: 'cap_changed',
              details: {
                before: { spend_cap_cents: 20000, budget_alert_pct: 80, auto_pause_at_cap: true },
                after: { spend_cap_cents: 30000, budget_alert_pct: 80, auto_pause_at_cap: true },
                actor: 'Ana',
              },
              created_at: ago(70),
            },
          ]
        : [],
    };
  },
  'GET /marketing/ads/rules': ({ state }) => list(state.saRules),
  // (the shape of routes/marketing/ads/rules.js present(): the rule, its sentence, its currency and campaign, its checks)
  'POST /marketing/ads/rules': ({ body, state }) => {
    const campaign = body.campaign_id ? state.saCampaigns.find((c) => String(c.id) === String(body.campaign_id)) : null;
    const made = {
      id: next(state),
      enabled: false,
      ...body,
      summary: sentenceOf(body, campaign?.name),
      currency: 'EUR',
      campaign_name: campaign?.name || null,
      campaign_network: campaign ? 'meta' : null,
      confirmed_at: null,
      last_fired_at: null,
      last_check: null,
      runs_total: 0,
    };
    state.saRules.push(made);
    return [201, { data: made }];
  },
  'DELETE /marketing/ads/rules/:id': ({ params, state }) => (drop(state.saRules, params.id), { data: { deleted: true } }),
  // (the shape of GET /rules/options: every metric, what each network allows, the limits the server holds a rule to)
  'GET /marketing/ads/rules/options': () => ({
    data: {
      metrics: [
        { id: 'spend', label: 'spend', unit: 'money' },
        { id: 'cpa', label: 'cost per result', unit: 'money' },
        { id: 'cpc', label: 'cost per click', unit: 'money' },
        { id: 'ctr', label: 'click rate', unit: 'percent' },
        { id: 'conversions', label: 'results', unit: 'count' },
        { id: 'roas', label: 'return on ad spend', unit: 'ratio' },
      ],
      comparators: [
        { id: 'gt', symbol: '>', label: 'more than' },
        { id: 'lt', symbol: '<', label: 'less than' },
        { id: 'gte', symbol: '>=', label: 'at least' },
        { id: 'lte', symbol: '<=', label: 'at most' },
      ],
      windows: [
        { id: 'today', days: 1, label: 'today' },
        { id: 'last_3d', days: 3, label: 'over the last 3 days' },
        { id: 'last_7d', days: 7, label: 'over the last 7 days' },
        { id: 'last_14d', days: 14, label: 'over the last 14 days' },
        { id: 'last_30d', days: 30, label: 'over the last 30 days' },
      ],
      actions: ['pause', 'raise_budget', 'lower_budget', 'notify', 'resume'],
      networks: [
        { id: 'meta', label: 'Meta', actions: ['pause', 'raise_budget', 'lower_budget', 'notify', 'resume'] },
        { id: 'google', label: 'Google Ads', actions: ['notify'] },
      ],
      limits: {
        max_raise_pct: 50,
        max_change_pct: 90,
        min_daily_budget_cents: 100,
        default_cooldown_hours: 24,
        stale_after_minutes: 60,
        check_every_minutes: 15,
        restart_spacing_hours: 72,
        min_rest_hours: 24,
        max_rules: 100,
      },
    },
  }),
  // (the shape of services/marketing/ads-rule-tactics-data.js: the baseline the numbers come from, each tactic with its group and basis)
  'GET /marketing/ads/rules/tactics': ({ state }) => {
    const made = (key) => state.saRules.filter((r) => r.tactic === key);
    const use = (key) => ({ rules: made(key).length, switched_on: made(key).filter((r) => r.enabled).length });
    return {
      data: {
        baseline: { days: 30, currency: 'EUR', usual: { cost_per_result_cents: 1034, click_rate_pct: 2.1, return: 3.5 }, results: 14, since: day(29), until: day(0), complete: true }, // prettier-ignore
        tactics: [
          {
            key: 'stop_loss',
            title: 'Stop a loss early',
            what: 'Pauses a campaign that spent twice the usual with no result.',
            group: 'protect',
            available: true,
            unavailable: null,
            basis: 'A result usually costs you €10.34 over the last 30 days; the line is set at twice that.',
            ...use('stop_loss'),
            rule: { name: 'Stop a loss early', scope_type: 'all', campaign_id: null, network: null, metric: 'cpa', comparator: 'gt', threshold: 2068, time_window: 'last_7d', min_spend_cents: 2068, action: 'pause', cooldown_hours: 24, results_only: true, tactic: 'stop_loss' }, // prettier-ignore
          },
          {
            key: 'scale_winner',
            title: 'Give a winner more budget',
            what: 'Raises the daily budget of a campaign whose return beats what is usual for you.',
            group: 'grow',
            available: true,
            unavailable: null,
            basis: 'Your ads usually bring back 3.5x what they cost; this acts above 4.2x, with a ceiling of €30.00 a day.',
            ...use('scale_winner'),
            rule: { name: 'Give a winner more budget', scope_type: 'all', campaign_id: null, network: null, metric: 'roas', comparator: 'gte', threshold: 4.2, time_window: 'last_7d', min_spend_cents: 5000, action: 'raise_budget', change_pct: 20, max_daily_budget_cents: 3000, cooldown_hours: 24, results_only: true, tactic: 'scale_winner' }, // prettier-ignore
          },
          {
            key: 'click_drought',
            title: 'Tell me when nobody clicks',
            what: 'Tells you when the click rate of a campaign falls well under what is usual for you.',
            group: 'protect',
            available: false,
            unavailable: {
              code: 'too_few_impressions',
              message: 'Needs 1,000 impressions in the last 30 days to know your usual click rate; there were 640.',
            },
            basis: null,
            ...use('click_drought'),
            rule: null,
          },
        ],
      },
    };
  },
  'POST /marketing/ads/rules/:id/enable': ({ params, body, state }) => {
    const one = find(state.saRules, params.id, 'Rule');
    if (body.confirm_summary !== one.summary) throw refuse(409, 'SUMMARY_MISMATCH', 'The rule changed since you read it.');
    return { data: Object.assign(one, { enabled: true, confirmed_at: ago(0) }) };
  },
  'POST /marketing/ads/rules/:id/disable': ({ params, state }) => ({
    data: Object.assign(find(state.saRules, params.id, 'Rule'), { enabled: false }),
  }),
  // (the shape of POST /rules/:id/dry-run: what the rule would do now, campaign by campaign, nothing changed)
  'POST /marketing/ads/rules/:id/dry-run': ({ params, state }) => {
    const one = find(state.saRules, params.id, 'Rule');
    return {
      data: {
        rule_id: one.id,
        summary: one.summary,
        checked_at: ago(0),
        dry_run: true,
        would_act: 0,
        results: [
          { campaign_id: '201', campaign_name: 'Spring brunch', would: 'nothing', why: null, reason: 'condition_not_met', metric: one.metric, metric_value: 1034, currency: 'EUR', no_results_yet: false, totals: { spend_cents: 6240, conversions: 6 } }, // prettier-ignore
          { campaign_id: '202', campaign_name: 'Christmas tables', would: 'nothing', why: null, reason: 'not_active', metric: one.metric, metric_value: null, currency: 'EUR', no_results_yet: true, totals: { spend_cents: 0, conversions: 0 } }, // prettier-ignore
        ],
      },
    };
  },
  'GET /marketing/ads/rules/:id/runs': () => list([]),
  // (the shape of services/marketing/ad-comments.js summary(): the rows, the totals, the ad accounts looked at, the guard)
  'GET /marketing/ads/comments/summary': ({ query }) => {
    const rows = here(query)
      ? [
          {
            id: '1',
            ad_name: 'Brunch by the water',
            campaign_name: 'Spring brunch',
            network: 'instagram',
            permalink: 'https://social.test/p/1',
            own_account: true,
            connected: true,
            social_account: { id: '41', name: 'harborcafe' },
            thread_id: '3001',
            comments: 12,
            unanswered: 2,
            hidden: 1,
            last_comment_at: ago(4),
          },
          {
            id: '2',
            ad_name: 'A quiet table',
            campaign_name: 'Spring brunch',
            network: 'facebook',
            permalink: 'https://social.test/p/2',
            own_account: true,
            connected: false,
            social_account: null,
            thread_id: null,
            comments: 0,
            unanswered: 0,
            hidden: 0,
            last_comment_at: null,
          },
        ]
      : [];
    const sum = (key) => rows.reduce((n, r) => n + r[key], 0);
    return list(rows, {
      meta: {
        totals: { ads: rows.length, posts: rows.length, not_connected: rows.filter((r) => !r.connected).length, comments: sum('comments'), unanswered: sum('unanswered'), hidden: sum('hidden') }, // prettier-ignore
        accounts: here(query) ? [{ id: '301', name: 'Harbor Cafe', own: true, page_id: '7001', page_name: 'Harbor Cafe', looked_at: ago(1), look_failed: false }] : [], // prettier-ignore
        guard: { available: true, enabled: true, scope: 'ads', ai_enabled: true, days: 7, hidden: 1, judged: 14 },
      },
    });
  },
  'POST /marketing/ads/comments/refresh': () => ({ data: { skipped: false, accounts: [{ id: '301', name: 'Harbor Cafe' }], running: 2, connected: 1, failed: 0 } }), // prettier-ignore
  'GET /marketing/ads/accounts/:id/remote-campaigns': () => list([{ id: 'r1', name: 'Autumn menu', imported: false }]),
  'POST /marketing/ads/accounts/:id/campaigns/import': ({ body, state }) => {
    state.saCampaigns.push(...body.campaign_ids.map((id) => campaign(next(state), `Autumn menu`, 'paused', { external_id: id })));
    return { data: { imported: body.campaign_ids.length, updated: 0, left: [] } };
  },
  'GET /marketing/ads/icps': ({ query, state }) => ({ data: here(query) ? state.saIcps : [] }),
  'POST /marketing/ads/icps': ({ body, state }) => {
    const made = { id: next(state), status: 'active', source: 'manual', ...body };
    state.saIcps.push(made);
    return [201, { data: made }];
  },
  'POST /marketing/ads/icps/draft': ({ state }) => {
    const made = {
      ...state.saIcps[0],
      id: next(state),
      name: 'Remote workers',
      summary: 'People who work from a cafe in the morning.',
      source: 'ai',
    };
    state.saIcps.push(made);
    return [201, { data: made }];
  },
  'PATCH /marketing/ads/icps/:id': ({ params, body, state }) => ({
    data: Object.assign(find(state.saIcps, params.id, 'Ideal customer'), body),
  }),
  'DELETE /marketing/ads/icps/:id': ({ params, state }) => (drop(state.saIcps, params.id), { data: { deleted: true } }),
  'GET /marketing/ads/accounts/:id/audience-sources': () => ({
    data: {
      pixels: [{ id: '801', name: 'Harbor website', pixel_id: '100200300400500' }],
      pages: [{ id: '7001', name: 'Harbor Cafe' }],
      instagram: [],
      audiences: [{ external_id: '99001', name: 'Visitors, 30 days', size: 1200, usable: true }],
      contacts: { subscribed: 214, would_send: 210 },
      website: { events: ['Purchase'], default_days: 30, max_days: 180 },
      engagement: {
        page_events: ['page_engaged', 'page_messaged'],
        instagram_events: ['ig_business_profile_all'],
        default_days: 30,
        max_days: 365,
      },
      lookalike: { min_percent: 1, max_percent: 10, needs_country: false },
    },
  }),
  'GET /marketing/ads/accounts/:id/audiences-made': ({ state }) => list(state.saAudiences),
  'POST /marketing/ads/accounts/:id/audiences-made': ({ body, state }) => {
    const { kind, name } = body;
    const recipe = without(body, 'kind', 'name', 'product_slug', 'pixel_id');
    const made = {
      id: next(state),
      name,
      kind,
      recipe,
      status: 'creating',
      last_error: null,
      size_lower: null,
      size_upper: null,
      uploaded_count: null,
      usable: false,
      note: null,
      on_meta: false,
    };
    state.saAudiences.unshift(made);
    return [201, { data: made }];
  },
  'POST /marketing/ads/accounts/:id/audiences-made/:audience/refresh': ({ params, state }) => ({
    data: find(state.saAudiences, params.audience, 'Audience'),
  }),
  'DELETE /marketing/ads/accounts/:id/audiences-made/:audience': ({ params, state }) => (
    drop(state.saAudiences, params.audience),
    { data: { deleted: true } }
  ),

  // the ads of other companies
  'GET /marketing/ads/competitors/status': () => ({
    data: {
      configured: true,
      countries: [
        { code: 'PT', name: 'Portugal' },
        { code: 'ES', name: 'Spain' },
      ],
      default_country: 'PT',
      statuses: ['ACTIVE', 'INACTIVE', 'ALL'],
      searches: { per_hour: 60, used: 2, left: 58 },
      sources: [
        { source: 'meta', label: 'Facebook and Instagram', network: 'meta', connected: true, reason: null, why: null, gives_words: true },
        {
          source: 'linkedin',
          label: 'LinkedIn',
          network: 'linkedin',
          connected: false,
          reason: 'not_connected',
          why: 'Connect LinkedIn Ads first.',
          gives_words: true,
        },
      ],
    },
  }),
  'GET /marketing/ads/competitors/search': ({ query, state }) => {
    const rows = [
      found('L2', 'Dock Bakery', `Warm ${query.q || 'bread'} from seven in the morning.`),
      found('L3', 'Pier Kitchen', 'Book your Sunday with one tap.'),
    ];
    return {
      data: rows.map((r) => ({ ...r, saved_id: state.saBoard.find((b) => b.library_id === r.library_id)?.id || null })),
      page: { limit: 25, has_more: false, next_cursor: null },
      searches: { per_hour: 60, used: 3, left: 57 },
    };
  },
  'GET /marketing/ads/competitors/saved': ({ query, state }) => list(here(query) ? state.saBoard : []),
  'POST /marketing/ads/competitors/saved': ({ body, state }) => {
    const made = { ...body.ad, id: next(state), note: null, tags: [], saved_at: ago(0) };
    state.saBoard.unshift(made);
    return [201, { data: made }];
  },
  'PATCH /marketing/ads/competitors/saved/:id': ({ params, body, state }) => ({
    data: Object.assign(find(state.saBoard, params.id, 'Ad'), body),
  }),
  'DELETE /marketing/ads/competitors/saved/:id': ({ params, state }) => (drop(state.saBoard, params.id), { data: { deleted: true } }),
  'GET /marketing/ads/competitors/pages': ({ query, state }) => list(here(query) ? state.saFollowed : []),
  'POST /marketing/ads/competitors/pages': ({ body, state }) => {
    const made = {
      id: next(state),
      source: body.source,
      page_id: body.page_id,
      page_name: body.page_name,
      countries: body.countries,
      followed_at: ago(0),
    };
    state.saFollowed.push(made);
    return [201, { data: made }];
  },
  'DELETE /marketing/ads/competitors/pages/:id': ({ params, state }) => (drop(state.saFollowed, params.id), { data: { deleted: true } }),
  'GET /marketing/ads/competitors/hooks': ({ state }) => ({
    data: {
      price_cents: 12,
      affordable: true,
      reason: null,
      min_ads: 1,
      max_ads: 40,
      saved_ads: state.saBoard.length,
      enough_ads: state.saBoard.length > 0,
      facts: null,
      latest: state.saHooks,
    },
  }),
  'POST /marketing/ads/competitors/hooks': ({ state }) => {
    state.saHooks = {
      created_at: ago(0),
      ads_read: state.saBoard.length,
      summary: {
        opening_patterns: [
          { name: 'A question', what: 'The first line asks about waiting.', quote: 'Why wait for a table?', examples: [] },
        ],
        angles: [],
        offers: [],
        calls_to_action: [{ name: 'Book now', what: 'The reader is told to book.', quote: null, examples: [] }],
        ideas: ['Open with the wait your guests do not have.'],
      },
    };
    return [201, { data: state.saHooks }];
  },
};

// ── pixels and guides ─────────────────────────────────────────────────────────────────────────────────────────

const T = '/marketing/tracking/pixels/:id';
const tracking = {
  'GET /marketing/tracking/platforms': () => ({ items: PLATFORMS }),
  'GET /marketing/tracking/pixels': ({ query, state }) => ({ items: here(query) ? state.saPixels : [] }),
  'POST /marketing/tracking/pixels': ({ body, state }) => {
    const {
      access_token: token,
      ad_account_id: account,
      event_map: map,
      payment_conversions: payments,
      extra_origins: extra,
      ...rest
    } = body;
    const made = {
      id: next(state),
      platform_label: PLATFORMS.find((p) => p.id === body.platform).label,
      public_key: `key${state.saId}`,
      enabled: true,
      status: 'active',
      last_error: null,
      last_event_at: null,
      last_sent_at: null,
      events_7d: 0,
      has_access_token: Boolean(token),
      metadata: { ad_account_id: account, event_map: map, payment_conversions: payments, extra_origins: extra },
      ...rest,
    };
    state.saPixels.push(made);
    return [201, made];
  },
  [`PATCH ${T}`]: ({ params, body, state }) => {
    const one = find(state.saPixels, params.id, 'Pixel');
    const { payment_conversions: payments, extra_origins: extra, ...rest } = without(body, 'access_token');
    return Object.assign(one, rest, { metadata: { ...one.metadata, payment_conversions: payments, extra_origins: extra } });
  },
  [`DELETE ${T}`]: ({ params, state }) => (drop(state.saPixels, params.id), { deleted: true }),
  [`POST ${T}/rotate-key`]: ({ params, state }) =>
    Object.assign(find(state.saPixels, params.id, 'Pixel'), { public_key: `key${next(state)}` }),
  [`GET ${T}/install`]: ({ params, state }) => {
    const one = find(state.saPixels, params.id, 'Pixel');
    const url = `https://orkosi.test/api/track/${one.public_key}.js`;
    return {
      pixel: one,
      tag_url: url,
      app_tag_url: null,
      snippet_html: `<script async src="${url}"></script>`,
      events_example: "window.orkosi.track('Purchase', { value: 49, currency: 'EUR' });",
      hosted_note: 'Orkosi-hosted product sites load the app tag automatically; paste the snippet only on sites you host elsewhere.',
    };
  },
  [`POST ${T}/test-event`]: () => ({ ok: true, response: { events_received: 1 } }),
  [`POST ${T}/flush`]: () => ({ sent: 3, failed: 0, skipped: 0 }),
  [`GET ${T}/events`]: ({ query }) =>
    items(
      [
        {
          id: '1',
          pixel_id: '801',
          event_name: 'PageView',
          event_time: ago(1),
          source_url: 'https://harborcafe.test/menu',
          custom_data: {},
          status: 'sent',
          attempts: 1,
          last_error: null,
        },
        {
          id: '2',
          pixel_id: '801',
          event_name: 'Purchase',
          event_time: ago(5),
          source_url: 'https://harborcafe.test/book',
          custom_data: { value: 49, currency: 'EUR' },
          status: 'failed',
          attempts: 3,
          last_error: 'The network said the time of the event is too old.',
        },
      ].filter((e) => !query.status || e.status === query.status),
    ),
  [`GET ${T}/stats`]: () => ({
    days: 14,
    series: lastDays(14, (d, i) => ({ day: day(d), events: 20 + (i % 6) * 5 })),
    by_event: [{ event_name: 'PageView', events: 450 }],
    by_status: { sent: 448, failed: 2 },
    conversions: 6,
    revenue: 294,
  }),
  'GET /marketing/tracking/health': ({ query, state }) =>
    here(query) && state.saPixels.length
      ? {
          window_days: 7,
          score: 72,
          verdict: 'fair',
          summary: 'Meta learns of most of your sales, and Google of none.',
          conversions: 6,
          delivered_pct: 83,
          identified_pct: 50,
          tags: [
            {
              id: '801',
              name: 'Harbor website',
              network_label: 'Meta',
              state: 'working',
              conversions: 6,
              delivered_pct: 83,
              identified_pct: 50,
              signals: [],
            },
          ],
          fixes: [
            {
              key: 'no_tag',
              severity: 'high',
              title: 'Google has no tag',
              fact: 'You advertise on Google, and it does not learn which ads bring sales.',
              action: { type: 'add_tag', network: 'google', label: 'Add the tag' },
            },
            {
              key: 'refused',
              severity: 'medium',
              title: 'Meta refused an event',
              fact: 'One purchase was too old when it arrived.',
              action: { type: 'open_events', tag_id: '801', label: 'See the refused events' },
            },
          ],
        }
      : {
          window_days: 7,
          score: null,
          verdict: 'no_data',
          summary: 'No tag is connected, so no ad network learns what happens on your site.',
          conversions: 0,
          delivered_pct: null,
          identified_pct: null,
          tags: [],
          fixes: [],
        },
  'GET /marketing/integrations/guides': () => ({
    items: [
      guide('google_ads', 'ads', 'Google Ads', { status: { connected: 1, provider_configured: true, ready: true } }),
      guide('meta_ads', 'ads', 'Meta Ads'),
      guide('meta_pixel', 'tracking', 'Meta Pixel', { total_minutes: 68 }),
      guide('instagram', 'social', 'Instagram', { available: false, status: { connected: 0, provider_configured: false, ready: false } }),
    ],
  }),
};

export const routes = { ...seo, ...blog, ...radar, ...ads, ...tracking };
