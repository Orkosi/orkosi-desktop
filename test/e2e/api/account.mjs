/**
 * api/account.mjs — the stand-in's side of the Settings pages about the account and the product as a whole: the
 * activity, the problem reports, the products and starting one, the setup and the copied website. (The agents and
 * the library are in account-agents.mjs.) The shapes are the real server's; every name is invented.
 *
 * Some routes are read by other pages too, whose files answer them: their answer is kept as it is and only what these
 * pages read is added to it (`adding`). A route another file has already is left to that file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { refuse } from './index.mjs';
import { limitHit } from './free-plan.mjs';

const elsewhere = new Map();
const plain = (key) => key.replace(/:\w+/g, ':');
for (const name of fs.readdirSync(import.meta.dirname).sort()) {
  if (!name.endsWith('.mjs') || name === 'index.mjs' || name.startsWith('account')) continue;
  const { routes: theirs = {} } = await import(pathToFileURL(path.join(import.meta.dirname, name)).href);
  for (const [key, handler] of Object.entries(theirs)) if (!elsewhere.has(plain(key))) elsewhere.set(plain(key), handler);
}
const unlessElsewhere = (routes) => Object.fromEntries(Object.entries(routes).filter(([key]) => !elsewhere.has(plain(key))));
/** Another file's answer to `key` with more in it. */
const adding = (key, more) =>
  // (`adds`: the loader does not count this as the same route answered twice)
  Object.assign(
    async (asked) => {
      const theirs = await elsewhere.get(plain(key))?.(asked);
      return { ...theirs, data: more(theirs?.data || {}, asked) };
    },
    { adds: true },
  );

const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
const SITE = 'c09e0000-0000-4000-8000-000000000001';
const NEW_SITE = 'c09e0000-0000-4000-8000-000000000002';
const SETUP = 9101; // the number the setup of Harbor Cafe is known by

const event = (id, kind, action, hours, more = {}) => ({
  id: `${kind}-${id}`,
  kind,
  action,
  actor: null,
  actor_user_id: null,
  title: null,
  details: {},
  created_at: ago(hours),
  ...more,
});
const report = (id, title, status, hours, more = {}) => ({
  id,
  title,
  description: `${title}. It happens every time.`,
  status,
  user_severity: 'major',
  severity_level: 'S2',
  page_url: 'https://harbor-cafe.orkosi.app/book',
  steps_to_reproduce: null,
  expected_behavior: null,
  actual_behavior: null,
  screenshot_url: null,
  credits_awarded: 0,
  fix_description: null,
  fix_deployed_at: null,
  verified_at: null,
  closing: null,
  reporter_name: 'Ana',
  created_at: ago(hours),
  timeline: [{ id: 1, action: 'filed', actor: 'reporter', message: null, status_label: null, created_at: ago(hours) }],
  ...more,
});
const pageTask = (id, route, state, percent) => ({
  id: String(id),
  route,
  title: `Build the ${route.slice(1)} page`,
  status: state === 'built' ? 'done' : 'on_hold',
  state,
  match: percent ? { percent, target_percent: 90, below_target: percent < 90 } : null,
  credits_cost: 150,
});
const STAGES = ['database', 'code_repo', 'website_copy', 's3_storage', 'dns', 'hosting', 'env_vars', 'verify', 'activate'];
const stages = (until, failed) =>
  Object.fromEntries(
    STAGES.map((key, n) => [
      key,
      {
        number: n + 1,
        label: key,
        status: n < until ? 'done' : n === until ? (failed ? 'failed' : 'running') : 'pending',
        error: n === until && failed ? 'The address could not be registered.' : null,
        started_at: n <= until ? ago(400 - n * 0.02) : null,
        completed_at: n < until ? ago(399.99 - n * 0.02) : null,
        details: key === 'dns' && n < until ? { deferred_to: 'hosting' } : {},
      },
    ]),
  );

export const seed = () => ({
  accountEvents0: [
    event(1, 'task', 'task.status_changed', 2, {
      title: 'Add opening hours to the home page',
      details: { task_id: 501, from: 'in_progress', to: 'waiting_for_user' },
    }),
    event(2, 'deploy', 'deploy.live', 5, { title: 'New photo for the top of the site', details: { env: 'prod', task_id: 502 } }),
    event(3, 'billing', 'billing.spend', 5, { details: { amount_cents: -180, category: 'task', task_id: 502 } }),
    event(4, 'team', 'team.invited', 30, { actor: 'Ana', actor_user_id: 77, details: { email: 'ben@harbor.test', role: 'member' } }),
    event(5, 'provisioning', 'provisioning.done', 400, { details: { attempt: 1 } }),
    ...Array.from({ length: 45 }, (_v, n) =>
      event(100 + n, 'task', 'task.created', 60 + n, {
        actor: 'Ana',
        actor_user_id: 77,
        title: `Small change ${n + 1}`,
        details: { task_id: 300 + n },
      }),
    ),
  ],
  accountReports: [
    report(71, 'The booking form does not send', 'fix_deployed', 40, {
      fix_description: 'The form waited for an answer that never came. It now sends at once.',
      fix_deployed_at: ago(4),
      credits_awarded: 50,
    }),
    report(70, 'The logo is cut off on a phone', 'verified_fixed', 200, {
      user_severity: 'minor',
      credits_awarded: 20,
      verified_at: ago(150),
    }),
    report(69, 'Prices show no comma', 'invalid', 300, {
      closing: { reason: 'The prices follow the language of the visitor.', by: 'automatic', can_disagree: true },
    }),
  ],
  accountDrafts: [],
  accountSetup: {
    provisioning_status: 'done',
    provisioning_step: 9,
    progress: 100,
    steps: stages(9),
    setup: { state: 'done', message: 'Setup complete', reason: null, retry_at: null, attempts: 1, max_attempts: 3 },
  },
  accountSite: {
    id: SITE,
    source_url: 'https://old.harborcafe.test/',
    status: 'applied',
    can_cancel: false,
    cancelled: null,
    clone_mode: 'faithful',
    pages_cloned: 3,
    money_plan: {
      found: 9,
      to_import: 2,
      to_import_routes: ['/press', '/jobs'],
      past_plan: 0,
      skipped: 1,
      credits_per_page: 150,
      free_pages: [{ route: '/old-menu', reason: 'no_page' }],
    },
    import_rest: { pages: 2, routes: ['/press', '/jobs'], credits_per_page: 150, credits_max: 300, ready: true, importing: false },
    page_states: { waiting_setup: 2, waiting_credits: 0, building: 0, built: 1, closed: 0, listed: 0 },
    page_tasks: [
      pageTask(601, '/menu', 'built', 96),
      pageTask(602, '/events', 'waiting_setup'),
      pageTask(603, '/gallery', 'waiting_setup'),
    ],
    clone_line: '3 pages copied from old.harborcafe.test · 2 waiting · 2 not copied yet',
    queue_line: null,
    copy_links: { counted: true, not_copied: 4, host: 'old.harborcafe.test' },
    similarity: { sentence: 'The menu page is 96% similar to your site.', state: 'done', pages: [] },
    media_summary: { bytes: 646831, byCategory: { font: { count: 2 }, favicon: { count: 1 }, 'css-image': { count: 3 } } },
    source_missing: { count: 1, urls: ['https://old.harborcafe.test/img/terrace.jpg'] },
  },
  accountBrands: [
    {
      id: 'b4a00000-0000-4000-8000-000000000001',
      name: 'Harbor Cafe',
      slug: 'harbor-cafe',
      description: 'Coffee by the water',
      logo_url: null,
      design_tokens: { colors: { primary: '#1D4E5F', accent: '#E0A458' } },
      products: ['harbor-cafe'],
    },
  ],
  accountMade: [], // the products started in this run
  accountLeaving: [],
  accountImport: null,
  accountQuote: 'included',
  accountDraft: null,
});

// ── activity and problem reports ────────────────────────────────────────────────────────────────────────────────
const activity = ({ query, state }) => {
  const rows = state.accountEvents0.filter(
    (e) => (!query.kind || e.kind === query.kind) && Date.parse(e.created_at) > Date.now() - Number(query.days || 30) * 86400000,
  );
  const [limit, offset] = [Number(query.limit), Number(query.offset) || 0];
  return { data: rows.slice(offset, offset + limit), meta: { limit, offset, has_more: offset + limit < rows.length } };
};
const reportOf = (state, id) => {
  const row = state.accountReports.find((r) => String(r.id) === String(id));
  if (!row) throw refuse(404, 'NOT_FOUND', 'This report does not exist.');
  return row;
};
const told = (row, action, message = null) =>
  row.timeline.push({ id: row.timeline.length + 1, action, actor: 'team', message, created_at: ago(0) });
const file = (state, words) => {
  const row = report(72 + state.accountReports.length, words.title, 'pending', 0, words);
  state.accountReports.unshift(row);
  return [201, { data: row }];
};
const reports = (rows) => ({ data: rows, page: { limit: 50, page: 1, total: rows.length }, meta: { total: rows.length } });
const reportRoutes = {
  'GET /activity-feed': activity,
  'GET /customer-apps/:appId/activity': activity,
  'GET /bug-reports': ({ state }) => reports(state.accountReports),
  'GET /bug-reports/team': ({ state }) => reports(state.accountReports),
  'GET /bug-reports/mine/drafts': ({ state }) => ({ data: state.accountDrafts }),
  'GET /bug-reports/mine/:id': ({ params, state }) => ({ data: reportOf(state, params.id) }),
  'GET /bug-reports/team/:id': ({ params, state }) => ({ data: reportOf(state, params.id) }),
  'GET /bug-bounty/rules': () => ({
    data: {
      enabled: true,
      levels: [
        { level: 'S1', credits: 100, label: 'S1 · Blocking', description: 'Nobody can use the product.' },
        { level: 'S2', credits: 50, label: 'S2 · Broken', description: 'A feature does not work.' },
        { level: 'S3', credits: 20, label: 'S3 · Visual', description: 'Something looks wrong.' },
      ],
    },
  }),
  'POST /bug-reports': ({ body, state }) => file(state, body),
  'POST /bug-reports/intake': () => [201, { data: { report_id: 900, conversation_id: null, card: null } }],
  'POST /bug-reports/intake/:id/screenshots': ({ files }) => [201, { data: { filename: files[0].name } }],
  'POST /bug-reports/intake/:id/submit': ({ body, state }) =>
    file(state, { title: body.description.split('\n')[0], description: body.description }),
  'POST /bug-reports/:id/verify': ({ params, body, state }) => {
    const row = Object.assign(reportOf(state, params.id), { status: body.verified ? 'verified_fixed' : 'reopened' });
    told(row, body.verified ? 'verified' : 'reopened', body.comment);
    return { data: row };
  },
  'POST /bug-reports/:id/disagree': ({ params, body, state }) => {
    const row = Object.assign(reportOf(state, params.id), { status: 'reopened', closing: null });
    told(row, 'reopened', body.comment);
    return { data: row };
  },
  'POST /bug-reports/team/:id/action': ({ params, body, state }) => {
    const row = reportOf(state, params.id);
    if (body.action === 'duplicate' && !state.accountReports.some((r) => r.id === body.duplicate_of))
      throw refuse(404, 'NOT_FOUND', `There is no report number ${body.duplicate_of} in this workspace.`);
    if (body.action !== 'reply') row.status = { wont_fix: 'wont_fix', duplicate: 'duplicate' }[body.action] || row.status;
    told(row, body.action === 'reply' ? 'replied' : 'status', body.message);
    return { data: row };
  },
};

// ── the products, and starting one ──────────────────────────────────────────────────────────────────────────────
const TYPES = [
  ['saas', 'SaaS / Web App', 'app', false, 'A full web app with accounts, billing and a dashboard, hosted for you.'],
  ['informational', 'Website', 'app', false, 'A multi-page company website with a blog, forms and an editor.'],
  ['image_studio', 'Image studio', 'studio', false, 'Brand kit and on-brand AI images, no website required.'],
  ['mobile', 'Mobile app', 'mobile', true, 'A native app for iOS and Android.'],
];
const inBrand = (state, slug) => {
  const p = state.products.find((x) => x.slug === slug);
  const made = state.accountMade.includes(slug);
  return (
    p && {
      customer_app_id: made ? 9200 : SETUP,
      app_id: `a99a0000-0000-4000-8000-${String(p.id).padStart(12, '0')}`,
      name: p.name,
      slug,
      product_type: made ? 'saas' : 'informational',
      provisioning_status: made ? 'running' : 'done',
      hosting_status: made ? null : 'running',
      subdomain: slug,
      status: 'active',
      tier_slug: 'pro',
      tier_name: 'Pro',
      price_usd_month: 49,
    }
  );
};
const productOf = (state, slug) => {
  const p = state.products.find((x) => x.slug === slug);
  if (!p) throw refuse(404, 'NOT_FOUND', 'Product not found');
  return p;
};
const named = (state, params, body) => {
  const p = productOf(state, params.slug);
  if (body.confirm_name !== p.name) throw refuse(400, 'NAME_MISMATCH', 'The name does not match.');
  return p;
};
const QUOTES = {
  included: {
    kind: 'included',
    line: null,
    card_required: false,
    message: 'This is the product your subscription already pays for: it adds nothing to what you pay each month.',
  },
  billed_line: {
    kind: 'billed_line',
    line: { tier: 'starter', tier_name: 'Starter', monthly_cents: 2500 },
    card_required: false,
    message: 'This product starts on Starter: $25.00 a month. Its first month is charged to the card on file the moment it starts.',
  },
  not_allowed: {
    kind: 'not_allowed',
    line: null,
    card_required: false,
    message: 'This workspace pays only for credits. Pick a plan to add a product.',
  },
};
const productRoutes = {
  'GET /brands': ({ state }) => ({
    data: state.accountBrands.map((b) => {
      const products = b.products.map((slug) => inBrand(state, slug)).filter(Boolean);
      return { ...b, products, live_product_count: products.length };
    }),
  }),
  'GET /product-types': () => ({
    data: TYPES.map(([slug, name, kind, coming_soon, tagline]) => ({
      slug,
      name,
      kind,
      coming_soon,
      tagline,
      in_catalogue: true,
      credits_estimate: 600,
    })),
  }),
  'GET /products/deletions/pending': ({ state }) => ({ data: state.accountLeaving }),
  'GET /products/:slug/deletion': ({ params, state }) => {
    const p = productOf(state, params.slug);
    return {
      data: {
        product: { id: p.id, slug: p.slug, name: p.name },
        touch: {
          items: [
            { kind: 'cloud_infra', label: 'Hosting and cloud infrastructure', keep: false, count: 1, items: [] },
            { kind: 'media', label: 'Uploads and generated media', keep: false, count: 76, items: [] },
            { kind: 'tasks', label: 'Tasks and their outputs', keep: true, count: 3, items: [] },
          ],
          purge_at_if_now: ago(-168),
        },
        request: null,
        can_delete: true,
      },
    };
  },
  'POST /products/:slug/deletion': ({ params, body, state }) => {
    const p = named(state, params, body);
    state.accountLeaving.push({ id: 1, product_slug: p.slug, product_name: p.name, purge_at: ago(-168) });
    return [202, { data: state.accountLeaving.at(-1) }];
  },
  'POST /products/:slug/deletion/now': ({ params, body, state }) => {
    const p = named(state, params, body);
    state.products = state.products.filter((x) => x !== p);
    return [202, { data: { id: 2, purge_at: ago(0) } }];
  },
  'POST /products/:slug/deletion/restore': ({ params, state }) => {
    state.accountLeaving = state.accountLeaving.filter((r) => r.product_slug !== params.slug);
    return { data: { id: 1 } };
  },
  'GET /onboarding/wizard/market-tags': () => ({
    data: [],
    meta: {
      default_market: 'US',
      markets: [
        { code: 'US', label: 'United States', locale: 'en' },
        { code: 'PT', label: 'Portugal', locale: 'pt' },
        { code: 'DE', label: 'Germany', locale: 'de' },
      ],
    },
  }),
  'GET /brand-presets': () => ({
    data: [
      {
        slug: 'threshold',
        name: 'Threshold',
        mode: 'light',
        palette: { primary: '#1F3BD6', accent: '#F59E0B' },
        typography: { display: 'Inter Tight', body: 'Inter' },
      },
    ],
  }),
  'POST /onboarding/landing-template': ({ body, state }) => {
    state.accountLook = body;
    return {
      data: {
        suggested: { key: 'menu' },
        options: [
          { id: 'menu', label: 'Menu board', description: 'Let guests browse your menu before booking.' },
          { id: 'table', label: 'Table booking', description: 'Lead with the reservation form.' },
        ],
      },
    };
  },
  'GET /billing/products/quote': ({ state, query }) => {
    state.accountQuotedGoals = query.features;
    return { data: { products: state.products.length, currency: 'usd', charge: null, ...QUOTES[state.accountQuote] } };
  },
  'GET /onboarding/brand/state': ({ state }) => ({
    data: state.accountDraft
      ? { exists: true, open_draft_id: 9300, ...state.accountDraft }
      : { exists: false, open_draft_id: null, step: 0 },
  }),
  'POST /onboarding/brand/state': ({ body }) => ({ data: { saved: true, ...body } }),
  'PUT /products/drafts': ({ body, state }) => {
    state.accountDraft = body.draft_state;
    return { data: { draftId: 9300, lifecycle_state: 'draft', draft_step: body.draft_step } };
  },
  'POST /onboarding/wizard/from-description': ({ body }) => {
    if (!/ /.test(body.description))
      throw refuse(422, 'UNPROCESSABLE_ENTITY', 'We could not tell what this is. Say what it is and who it is for.');
    return {
      data: {
        tags: ['booking'],
        idea: { title: 'Table booking', summary: 'A page where guests of a small cafe reserve a table.' },
        ai_generated: true,
      },
    };
  },
  'POST /onboarding/wizard/identity': ({ body }) => ({
    data: {
      field: body.field,
      identity: {
        names: ['Tablelo', 'Seatly'],
        tagline: 'Reserve your table in seconds',
        category: 'saas',
        business_type: 'saas',
        target_audience: 'Guests of small cafes',
        competitors: [],
      },
      ai_generated: true,
    },
  }),
  'POST /onboarding/wizard/complete': ({ body, state }) => {
    limitHit(state, 'products'); // (the free plan's one product is started)
    const slug = body.company_name.toLowerCase().replace(/\W+/g, '-');
    const product = {
      ...state.products[0],
      id: String(200 + state.products.length),
      slug,
      name: body.company_name,
      tagline: body.brand.tagline,
      description: '',
    };
    state.products.push(product);
    state.accountMade.push(slug);
    state.accountBrands.push({
      id: `b4a00000-0000-4000-8000-${product.id.padStart(12, '0')}`,
      name: product.name,
      slug,
      description: null,
      logo_url: null,
      design_tokens: { colors: { primary: body.brand.palette[0].hex, accent: body.brand.accent_color } },
      products: [slug],
    });
    state.accountLaunched = body;
    state.launchedDraft = state.accountDraft;
    state.accountDraft = null;
    return [
      201,
      {
        data: {
          lifecycle_state: 'queued',
          app_id: `a99a0000-0000-4000-8000-${product.id.padStart(12, '0')}`,
          customer_app_id: 9200,
          added_product: true,
        },
      },
    ];
  },
};

// ── the setup, and a website copied ─────────────────────────────────────────────────────────────────────────────
const newImport = (status) => ({
  id: NEW_SITE,
  status,
  source_url: 'https://www.quaybooks.test/',
  detected_type: 'informational',
  signals: { lowConfidence: false },
  stats: { pagesCrawled: status === 'crawling' ? 1 : 2 },
  brand:
    status === 'crawling'
      ? null
      : {
          name: 'Quay Street Reads',
          tagline: 'Old books, good coffee',
          primaryColor: '#33475B',
          accentColor: '#C98B5A',
          headingFont: 'Lora',
          bodyFont: 'Inter',
          logoUrl: null,
        },
});
const waiting = (state) => state.accountSite.page_tasks.filter((t) => ['waiting_setup', 'listed'].includes(t.state));
const count = (state) => {
  const states = { waiting_setup: 0, waiting_credits: 0, building: 0, built: 0, closed: 0, listed: 0 };
  for (const t of state.accountSite.page_tasks) states[t.state] += 1;
  state.accountSite.page_states = states;
};
const siteRoutes = {
  'GET /apps/provision/status': ({ query, state }) => ({
    app_id: Number(query.app_id),
    ...state.accountSetup,
    current_step: state.accountSetup.current_step ?? { key: 'activate', number: 9, label: 'Activation', doing: 'Activating your product' },
    eta: state.accountSetup.eta ?? { remaining_seconds: 0, per_step: { database: 1, code_repo: 49, hosting: 231, activate: 105 } },
    setup_phase: state.accountSetup.setup_phase ?? null,
    runs: [
      {
        id: '1',
        attempt: 1,
        started_at: ago(400),
        finished_at: ago(399.9),
        outcome: state.accountSetup.provisioning_status,
        error_sentence: null,
      },
    ],
    first_tasks: state.accountSetup.first_tasks ?? {
      items: [
        {
          key: 'logo',
          label: 'Logo and brand kit',
          purpose: 'Your logo, colours and fonts as one brand kit.',
          task_id: '501',
          status: 'done',
          state: 'done',
        },
        {
          key: 'landing_page',
          label: 'Landing page for your business',
          purpose: 'The first page visitors see.',
          task_id: '502',
          status: 'cancelled',
          state: 'stopped',
        },
      ],
    },
    self_heal: null,
    paused: state.accountSetup.paused ?? null,
    app: { subdomain: 'harbor-cafe', github_url: 'https://github.com/harbor-cafe/site' },
  }),
  'POST /apps/:number/provision/retry': ({ state }) => {
    state.accountSetup = {
      provisioning_status: 'running',
      progress: 55,
      steps: stages(5),
      setup: { state: 'queued', attempts: 2, max_attempts: 3 },
    };
    return [202, { data: { queued: true } }];
  },
  'POST /products/drafts/:number/discard': () => ({ data: { discarded: true } }),
  'POST /website-import/discover': ({ body }) => {
    if (/nowhere/.test(body.url)) throw refuse(422, 'SOURCE_UNREACHABLE', 'We could not open this address. Check it and try again.');
    const pages = ['/', '/shop', '/events', '/about', '/contact'];
    return {
      data: {
        url: body.url,
        pagesFound: pages.length,
        message: `Found ${pages.length} pages`,
        ranked: pages.map((route) => ({ route, title: route === '/' ? 'Home' : route.slice(1), credits: route === '/' ? 0 : 150 })),
        setup: {
          covered: pages.slice(0, 3).map((route) => ({ route })),
          setup_pages: 3,
          planned_routes: pages,
          credits_per_page: 150,
          balance_cents: 48200,
          line: 'Your credits cover all 5 pages.',
        },
        not_offered: [],
        content: { rules: [], routes: { blog: [], help: [] } },
      },
    };
  },
  'POST /website-import': ({ body, state }) => {
    state.accountImport = body;
    return [202, { data: newImport('crawling') }];
  },
  'GET /website-import/:id': () => ({ data: newImport('ready') }),
  'GET /website-import/:id/build-offer': ({ params, state }) => ({
    data: {
      import_id: params.id,
      pages: waiting(state).length,
      routes: waiting(state).map((t) => t.route),
      credits_per_page: 150,
      covered_by_setup: 1,
      balance_cents: 48200,
      at_once: 3,
    },
  }),
  'POST /website-import/:id/import-rest': ({ body, state }) => {
    const site = state.accountSite;
    if (body.routes) for (const t of site.page_tasks) if (body.routes.includes(t.route)) t.state = 'building';
    if (!body.routes) site.import_rest = { ...site.import_rest, pages: 0, routes: [], importing: true };
    if (!body.routes) site.money_plan = { ...site.money_plan, to_import: 0, to_import_routes: [] };
    count(state);
    return [201, { data: { task_id: 610, remaining: 0, kind: 'page_tasks' } }];
  },
  'POST /website-import/:id/queue-rest': ({ body, state }) => {
    for (const t of waiting(state)) t.state = body.build ? 'waiting_setup' : 'listed';
    count(state);
    return { data: { build: body.build } };
  },
  'POST /website-import/:id/add-page': ({ body, state }) => {
    if (/nothing/.test(body.address)) return { data: { ok: false, message: 'Your website has no page at this address.' } };
    state.accountSite.page_tasks.push(pageTask(611, body.address, 'building'));
    count(state);
    return { data: { ok: true, message: 'The page is being copied.', route: body.address, task_id: 611, credits: 150 } };
  },
  'POST /website-import/:id/cancel': ({ params }) => ({ data: { id: params.id, status: 'cancelled' } }),
  'POST /website-import/:id/retry': ({ state }) => {
    Object.assign(state.accountSite, { status: 'crawling', can_cancel: true, cancelled: null });
    return [202, { data: newImport('crawling') }];
  },
  'GET /marketing/telephony/numbers': () => ({ data: [] }),
};

export const routes = {
  ...unlessElsewhere({ ...reportRoutes, ...productRoutes, ...siteRoutes }),
  'GET /customer-apps/:appId/overview': adding('GET /customer-apps/:appId/overview', (theirs, { state }) => ({
    ...theirs,
    provisioning: { ...theirs.provisioning, customer_app_id: SETUP },
    website_import: state.accountSite,
    brand: {
      name: 'Harbor Cafe',
      tagline: 'Coffee by the water',
      logo_url: null,
      primary_color: '#1D4E5F',
      accent_color: '#E0A458',
      ...theirs.brand,
    },
  })),
  // (`adds`: a change without a name is another page's setting, handed on to the file that answers it)
  'PATCH /customer-apps/:appId/settings': Object.assign(
    (asked) => {
      const { params, body, state } = asked;
      if (!body.name) return elsewhere.get(plain('PATCH /customer-apps/:appId/settings'))(asked);
      if (/^orkosi$/i.test(body.name)) throw refuse(400, 'VALIDATION_ERROR', 'This name is reserved. Pick another one.');
      const p = state.products.find((x) => params.appId.endsWith(String(x.id)));
      if (p) p.name = body.name;
      return { data: { id: params.appId, name: body.name } };
    },
    { adds: true },
  ),
};
