/**
 * api/product.mjs — the routes behind the pages of Product (preview, code, product health), Connections and Files.
 * The apps, the pictures of a site and the pull requests waiting are home.mjs's; the environments and their
 * deployments are hosting.mjs's. (The website's code editor is not a page of the app: its routes are not here.)
 */
import { refuse } from './index.mjs';

const NOW = Date.now();
const ago = (hours) => new Date(NOW - hours * 3600e3).toISOString();
const sha = (n) => `${n}`.repeat(40).slice(0, 40);
const REPO = 'https://github.com/harbor-test/harbor-cafe';

const FILES = {
  'README.md': '# Harbor Cafe\n\nThe website of the cafe by the harbor.\n',
  'client/src/config/@custom/landing.json': '{\n  "hero": { "layout": "split", "visual": "emblem" }\n}\n',
  'client/src/pages/Home.jsx':
    "import { Hours } from '../parts/Hours.jsx';\n\nexport default function Home() {\n  return (\n    <main>\n      <h1>Coffee by the water</h1>\n      <Hours />\n    </main>\n  );\n}\n",
  'client/src/parts/Hours.jsx': 'export const Hours = () => <p>Open every day from 8 to 18</p>;\n',
  'package.json': '{\n  "name": "harbor-cafe",\n  "private": true\n}\n',
};

const rule = (id, title, section, status, extra = {}) => ({
  id,
  title,
  section,
  status,
  summary: '',
  details: [],
  customer: '',
  severity: 'medium',
  measures: 'the page answers and is linked from the home page',
  why: 'visitors and search engines expect it',
  our_side: false,
  owner: 'customer',
  ...extra,
});

const social = (id, label, extra = {}) => ({
  id,
  label,
  connect: { mode: 'oauth', picker: false, fields: [] },
  metrics: { account: true, post: true },
  configured: true,
  awaiting_review: false,
  soon_reason: null,
  ...extra,
});
const app = (slug, name, line, extra = {}) => ({
  slug,
  name,
  line,
  logo: null,
  test: false,
  auth_kind: 'oauth2',
  key_fields: [],
  key_notes: '',
  categories: ['PRODUCTIVITY'],
  app_registered: true,
  status: 'not_connected',
  connected: false,
  state: 'ready',
  account_name: null,
  connected_at: null,
  ...extra,
});
// one dot, as a PNG: the picture a stored picture of the fixture shows
const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const stored = (key, size, type, extra = {}) => ({
  key,
  name: key.split('/').at(-1),
  size,
  lastModified: ago(30),
  type,
  ext: `.${key.split('.').at(-1)}`,
  source: 'outputs',
  manageable: true,
  ...extra,
});

export const seed = () => ({
  pdUpdates: true,
  pdUpgrade: null,
  pdFiles: { ...FILES },
  pdBranches: [
    { name: 'dev', sha: sha(3), protected: true, kind: 'development', label: null, platform: false },
    { name: 'edit/menu', sha: sha(4), protected: false, kind: 'edit', label: null, platform: false },
    { name: 'main', sha: sha(1), protected: true, kind: 'production', label: null, platform: false },
  ],
  pdVersions: [
    {
      sha: sha(3),
      short: '3333333',
      subject: 'feat: the opening hours',
      at: ago(5),
      by: 'Ana',
      kind: 'edit',
      url: `${REPO}/commit/3`,
      task_id: 41,
      task_title: 'Add the opening hours to the home page',
    },
    { sha: sha(2), short: '2222222', subject: 'Change the headline', at: ago(28), by: 'Ana', kind: 'edit', url: `${REPO}/commit/2` },
  ],
  pdIssues: [
    {
      number: 12,
      title: 'The menu is hard to read on a phone',
      url: `${REPO}/issues/12`,
      state: 'open',
      author: 'quay-reader',
      labels: ['design'],
      comments: 1,
      created_at: ago(50),
      updated_at: ago(40),
      task: null,
    },
  ],
  pdRun: null,
  // the first-tasks block of the product's first landing page (null: the landing page is there)
  pdFirstLanding: null,
  pdSocial: [
    {
      id: 16,
      platform: 'facebook',
      handle: 'harborcafe',
      display_name: 'Harbor Cafe',
      avatar_url: null,
      status: 'active',
      last_error: null,
      product_slug: 'harbor-cafe',
      followers_count: 340,
    },
    {
      id: 17,
      platform: 'x',
      handle: '@harborcafe',
      display_name: 'Harbor on X',
      avatar_url: null,
      status: 'expired',
      last_error: 'The login is no longer accepted.',
      product_slug: 'harbor-cafe',
      followers_count: null,
    },
  ],
  pdAds: [
    {
      id: 11,
      provider: 'google',
      external_id: '100-200-3000',
      name: 'Harbor Cafe',
      currency: 'EUR',
      status: 'active',
      last_error: null,
      source: 'own',
      is_platform_default: false,
      read_failed: false,
    },
  ],
  pdChannels: [],
  pdLinks: [],
  pdApps: [
    app('gmail', 'Gmail', 'Send mail from your own address.', {
      connected: true,
      state: 'connected',
      account_name: 'ana@harbor.test',
      connected_at: ago(200),
    }),
    app('google-drive', 'Google Drive', 'Create files in Drive and work with the ones Orkosi made.'),
    app('airtable', 'Airtable', 'Read and write the rows of your bases.', {
      auth_kind: 'api-key',
      key_fields: [
        { name: 'token', title: 'Personal access token', description: 'From your Airtable developer hub.', required: true, secret: true },
      ],
    }),
    ...['Asana', 'Calendly', 'Dropbox', 'HubSpot', 'Notion', 'Trello'].map((n) =>
      app(n.toLowerCase(), n, `Use ${n} from tasks and the assistant.`),
    ),
  ],
  pdStored: [
    stored('harbor-cafe/menu-winter.pdf', 184320, 'document'),
    stored('harbor-cafe/terrace.png', 412000, 'image'),
    stored('harbor-cafe/reports/visits.csv', 2048, 'data', {
      source: 'tasks',
      manageable: false,
      task_id: 41,
      task_title: 'Add the opening hours to the home page',
    }),
  ],
});

// ── the parts several routes say ────────────────────────────────────────────────────────────────────────────────

const fileOf = (state, path) => {
  if (!(path in state.pdFiles)) throw refuse(404, 'NOT_FOUND', `${path} is not on this branch`);
  const content = state.pdFiles[path];
  return { path, sha: `s${content.length}`, size: content.length, content, binary: false };
};
const A = '/customer-apps/:id';
const E = `${A}/editor`;
const LR = '/apps/:id/launch-readiness';

export const routes = {
  // the state of the first landing page, and the press that builds one that was never built
  'GET /apps/:id/first-landing': ({ state }) => ({
    data: { first_tasks: state.pdFirstLanding || { items: [{ key: 'landing_page', state: 'done', task_id: 31 }] }, launch_brand: null },
  }),
  'POST /apps/:id/first-landing/build': ({ state }) => {
    state.pdFirstLanding = { items: [{ key: 'landing_page', state: 'queued', task_id: 77 }] };
    return { data: { task_id: 77 } };
  },
  // (the environments, their deployments, the promotion, the reset and the gates are answered by hosting.mjs, the one
  // home of those routes)

  // ── the template ──────────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${A}/template/version`]: ({ state }) => ({
    data: {
      template: { slug: 'site', name: 'Business website' },
      current: { version: '2.8.3', released_at: ago(1600) },
      latest: { version: '2.9.0', released_at: ago(20), title: 'Fixes and improvements' },
      upgrade_available: true,
      card: {
        state: 'update_available',
        sentence: 'Version 2.9.0 of the template is ready for your product.',
        latest_version: '2.9.0',
        can_upgrade: true,
      },
      versions_behind: 2,
      changelog: [
        {
          version: '2.9.0',
          released_at: ago(20),
          title: 'Fixes and improvements',
          notes_md: 'Upgrade: no action needed.\n\nPages open faster on a phone.',
        },
      ],
      pending_upgrade: state.pdUpgrade,
      last_upgrade: null,
    },
  }),
  [`POST ${A}/template/upgrade`]: ({ body, state }) => {
    state.pdUpgrade = { id: 5, status: 'running', from_version: '2.8.3', to_version: body.target_version, pr_url: null };
    return [202, { data: state.pdUpgrade }];
  },
  [`GET ${A}/template/updates`]: ({ state }) => ({
    data: { by_itself: state.pdUpdates, says: 'Small and medium template updates are brought to your test copy by themselves.' },
  }),
  [`PUT ${A}/template/updates`]: ({ body, state }) => {
    state.pdUpdates = body.by_itself;
    return {
      data: {
        by_itself: state.pdUpdates,
        says: state.pdUpdates ? 'Updates come by themselves.' : 'An update waits for you to press Update.',
      },
    };
  },

  // ── the repository, to read ───────────────────────────────────────────────────────────────────────────────────
  [`GET ${A}/code`]: ({ query, state }) => ({
    data: {
      state: 'ready',
      reason: null,
      repo: { owner: 'harbor-test', repo: 'harbor-cafe', url: REPO },
      branch: query.branch || 'dev',
      default_branch: 'main',
      branches: state.pdBranches,
      dev_ahead_of_prod: 2,
      dev_behind_prod: 0,
    },
  }),
  [`GET ${A}/code/files`]: ({ query, state }) => {
    const under = query.path ? `${query.path}/` : '';
    const rows = new Map();
    for (const path of Object.keys(state.pdFiles).filter((p) => p.startsWith(under))) {
      const [name, ...more] = path.slice(under.length).split('/');
      rows.set(name, {
        name,
        path: `${under}${name}`,
        type: more.length ? 'dir' : 'file',
        size: more.length ? 0 : state.pdFiles[path].length,
      });
    }
    return { data: [...rows.values()] };
  },
  [`GET ${A}/code/file`]: ({ query, state }) => ({ data: fileOf(state, query.path), meta: { branch: query.branch } }),
  [`GET ${A}/code/branches`]: ({ state }) => ({
    data: state.pdBranches.map((b) => ({
      ...b,
      is_default: b.name === 'main',
      last_commit: { sha: b.sha, message: 'feat: the opening hours', date: ago(5), author: 'Ana' },
    })),
    meta: { total: 3, default_branch: 'main', dev: 'dev', prod: 'main' },
  }),
  [`GET ${A}/code/commits`]: ({ query, state }) => ({
    data: state.pdVersions.map((v) => ({
      sha: v.sha,
      message: v.subject,
      author: v.by,
      date: v.at,
      url: v.url,
      task_id: v.task_id,
      task_title: v.task_title,
    })),
    meta: { branch: query.branch, page: 1, per_page: 30, has_more: false },
  }),
  [`GET ${A}/github-issues`]: ({ state }) => ({
    data: state.pdIssues,
    page: { limit: 30, offset: 0, total: 1, has_more: false },
    meta: { repo: { issues_url: `${REPO}/issues` } },
  }),
  [`POST ${A}/github-issues/:number/task`]: ({ params, state }) => {
    const issue = state.pdIssues.find((i) => i.number === Number(params.number));
    issue.task = { id: 58, status: 'todo' };
    return [201, { data: { id: 58, title: issue.title, status: 'todo' } }];
  },

  // (the change that waits is home.mjs's: Overview shows the same one)
  [`POST ${A}/pending-changes/:number/:how`]: ({ params, state }) => {
    state.homeChange = false;
    return { data: { number: Number(params.number), merged: params.how === 'apply' } };
  },

  // ── the editor (a page of the website, not of the app; the preview still asks whether the project has a page) ──
  [`GET ${E}/project`]: () => ({ data: { project: { kind: 'template', own_code: false, has_page: true, preview_supported: true } } }),

  // ── product health ────────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${LR}`]: () => ({
    data: {
      status: 'fail',
      checked_at: ago(0.4),
      pass_count: 3,
      fail_count: 2,
      warn_count: 1,
      total: 7,
      ran_count: 6,
      source: 'auto',
      timing: { seconds: 34, bytes: 812000 },
      url: 'https://harbor-cafe.orkosi.app',
      site_online: true,
      paused: null,
      rules: [
        rule('launch_privacy_page', 'Privacy policy page', 'launch', 'fail', {
          summary: 'the /privacy page does not answer',
          customer: 'Publish a privacy policy page and link it from the footer.',
          why: 'a public site without a privacy policy breaks GDPR and loses trust',
          details: ['/privacy answered 404'],
        }),
        rule('launch_favicon', 'Icon in the browser tab', 'launch', 'pass'),
        rule('speed_images', 'Pictures are small enough', 'speed', 'warn', { summary: '2 pictures are larger than they are shown' }),
        rule('speed_cache', 'Files are kept by the browser', 'speed', 'fail', {
          owner: 'platform',
          our_side: true,
          owner_words: 'Orkosi sets how long files are kept. It is being changed for every product.',
        }),
        rule('a11y_contrast', 'Text is easy to read', 'accessibility', 'pass'),
        rule('seo_title', 'Every page has a title', 'seo', 'pass'),
        rule('code_tests', 'The tests pass', 'code', 'skip', { summary: 'it runs with the next change' }),
      ],
      seo_signals: {
        checked_at: ago(9),
        pagespeed: { status: 'ok', performance_score: 91, lcp_ms: 1900, cls: 0.02, inp_ms: 120 },
        search_console: {
          status: 'ok',
          days: 28,
          clicks: 84,
          impressions: 2310,
          ctr: 0.036,
          position: 11.2,
          top_queries: [
            { query: 'harbor cafe', clicks: 41, impressions: 300 },
            { query: 'cafe by the harbor', clicks: 12, impressions: 410 },
          ],
        },
      },
      trend: [0, 1, 2, 3].map((i) => ({
        id: 70 - i,
        checked_at: ago(i + 0.4),
        status: 'fail',
        pass: 3 - (i > 1 ? 1 : 0),
        fail: 2 + (i > 1 ? 1 : 0),
        warn: 1,
        unavailable: 0,
        source: 'auto',
        seconds: 34,
      })),
    },
  }),
  [`GET ${LR}/run`]: ({ state }) => {
    const run = state.pdRun;
    if (run?.status === 'running' && Date.now() - run.at > 1500) state.pdRun = { ...run, status: 'done', message: null };
    return { data: { run: state.pdRun, usual_seconds: 35 } };
  },
  [`POST ${LR}/run`]: ({ state }) => {
    state.pdRun = {
      id: 1,
      status: 'running',
      message: 'Opening the site on a phone.',
      started_at: new Date().toISOString(),
      at: Date.now(),
    };
    return [202, { data: { run: state.pdRun, usual_seconds: 35 } }];
  },
  [`POST ${LR}/fix/estimate`]: () => ({ data: { credits: 120, low: 70, high: 180, balance_credits: 900, sufficient: true } }),
  [`POST ${LR}/fix`]: () => [201, { data: { task_id: 41, deduplicated: true } }],

  // ── connections ───────────────────────────────────────────────────────────────────────────────────────────────
  'GET /marketing/social/platforms': () => ({
    items: [
      social('instagram', 'Instagram'),
      social('facebook', 'Facebook Page'),
      social('x', 'X'),
      social('linkedin', 'LinkedIn', {
        connect: {
          mode: 'oauth',
          accounts: [
            { id: 'person', label: 'Your profile', configured: true },
            { id: 'page', label: 'A company page', configured: true },
          ],
        },
      }),
      social('bluesky', 'Bluesky', {
        connect: {
          mode: 'credentials',
          fields: [
            { key: 'handle', label: 'Handle', required: true },
            { key: 'app_password', label: 'App password', required: true, secret: true },
          ],
        },
      }),
      social('threads', 'Threads', { configured: false, awaiting_review: true, soon_reason: 'Meta is reviewing it.' }),
    ],
  }),
  'GET /marketing/social/accounts': ({ state }) => ({ items: state.pdSocial }),
  'POST /marketing/social/accounts/credentials': ({ body, state }) => {
    if (body.credentials.app_password === 'wrong') throw refuse(422, 'CREDENTIALS_REFUSED', 'Bluesky did not accept that app password.');
    const made = {
      id: 18,
      platform: body.platform,
      handle: body.credentials.handle,
      display_name: null,
      avatar_url: null,
      status: 'active',
      last_error: null,
      followers_count: null,
    };
    state.pdSocial.push(made);
    return [201, made];
  },
  'POST /marketing/social/accounts/:account/:act': ({ params, state }) => {
    const one = state.pdSocial.find((a) => a.id === Number(params.account));
    one.status = { pause: 'paused', resume: 'active' }[params.act] || one.status;
    return one;
  },
  'DELETE /marketing/social/accounts/:account': ({ params, state }) => {
    state.pdSocial = state.pdSocial.filter((a) => a.id !== Number(params.account));
    return { ok: true };
  },
  // (the first look finds the person still signing in, the second finds it done)
  'GET /white-label/links/:link': ({ params, state }) => {
    const link = state.pdLinks.find((l) => l.id === params.link);
    link.asked += 1;
    if (link.asked > 1 && link.state !== 'completed') {
      link.state = 'completed';
      state.pdSocial.push({
        id: 19,
        platform: link.network,
        handle: 'harbor.cafe',
        display_name: 'Harbor on Instagram',
        avatar_url: null,
        status: 'active',
        last_error: null,
        followers_count: 90,
      });
    }
    return { data: { id: link.id, network: link.network, state: link.state, error_message: null } };
  },
  'GET /marketing/ads/networks': () => ({
    data: [
      {
        id: 'google',
        label: 'Google Ads',
        available: true,
        connect: 'oauth',
        configured: true,
        soon: false,
        login_requirement: {
          text: 'Google only lets you connect Google Ads after you sign in with a passkey.',
          url: 'https://g.co/passkeys',
          link_label: 'Create a passkey at Google',
        },
        awaiting_choice: 0,
      },
      {
        id: 'linkedin',
        label: 'LinkedIn Ads',
        available: true,
        connect: 'oauth',
        configured: true,
        soon: false,
        login_requirement: null,
        awaiting_choice: 2,
      },
    ],
    page: { limit: 100, offset: 0, total: 2 },
    meta: { meta_ads_soon: false, meta_ads_soon_reason: null, meta_ads: { connect_notice: null, awaiting_choice: 0 } },
  }),
  'GET /marketing/ads/accounts': ({ state }) => ({ items: state.pdAds, default_account_id: null, platform_configured: false }),
  'GET /marketing/ads/accounts/connect/:network': () => ({ url: 'https://ads.network.test/consent' }),
  'GET /marketing/ads/accounts/available': () => ({
    data: [
      { id: 21, provider: 'linkedin', external_id: '555001', name: 'Harbor Cafe', currency: 'EUR' },
      { id: 22, provider: 'linkedin', external_id: '555002', name: 'Quay Books', currency: 'EUR' },
    ],
    page: { limit: 200, offset: 0, total: 2 },
  }),
  'POST /marketing/ads/accounts/choose': ({ body, state }) => {
    for (const id of body.account_ids)
      state.pdAds.push({
        id,
        provider: body.network,
        external_id: `55500${id - 20}`,
        name: 'Harbor on LinkedIn',
        currency: 'EUR',
        status: 'active',
        last_error: null,
        source: 'own',
      });
    return { data: { network: body.network, accounts: [] } };
  },
  'POST /marketing/ads/accounts/:account/verify': ({ params, state }) => ({
    data: state.pdAds.find((a) => a.id === Number(params.account)),
  }),
  'DELETE /marketing/ads/accounts/:account': ({ params, state }) => (
    (state.pdAds = state.pdAds.filter((a) => a.id !== Number(params.account))),
    { data: { deleted: true } }
  ),
  'GET /marketing/messaging/channels': ({ state }) => ({
    data: state.pdChannels,
    page: { limit: 100, offset: 0, total: state.pdChannels.length },
  }),
  'POST /marketing/messaging/channels/:kind': ({ params, body, state }) => {
    const made = {
      id: 61,
      kind: params.kind,
      address: 'Harbor team',
      display_name: null,
      status: 'connected',
      last_error: null,
      health: { receiving: false },
    };
    if (!body.product_slug) throw refuse(400, 'VALIDATION_ERROR', 'Choose a product');
    state.pdChannels.push(made);
    return [
      201,
      {
        data: {
          ...made,
          setup: { webhook_url: 'https://orkosi.test/api/messaging/slack/61', verify_token: null },
          checks: [{ key: 'token', ok: true, message: 'Slack accepted the token.' }],
        },
      },
    ];
  },
  'POST /marketing/messaging/channels/:channel/verify': ({ state }) => (
    (state.pdChannels[0].health = { receiving: true }),
    { data: state.pdChannels[0] }
  ),
  'PATCH /marketing/messaging/channels/:channel': ({ body, state }) => ({ data: Object.assign(state.pdChannels[0], body) }),
  'DELETE /marketing/messaging/channels/:channel': ({ state }) => ((state.pdChannels = []), { data: { vendor_note: null } }),
  'GET /connectors': ({ state, query }) => ({ connectors: [...state.pdApps, ...(state.mcp?.[query.product_slug] || [])] }),
  'POST /connectors/:app/connect': ({ params, body, state }) => {
    if (params.app === 'mcp') {
      const { product_slug: slug, values } = body;
      const provider = 'mcp-1234567890abcdef1234';
      const host = 'tools.example.test';
      const tools = ['echo', 'delete'].map((name, i) => ({ name, id: String(i + 1).repeat(64), description: 'External ' + name }));
      if (!values.approved) return { data: { host, provider, tools } };
      if (values.approved !== tools[0].id) throw refuse(422, 'REFUSED', 'Review tools again.');
      state.mcp ||= {};
      state.mcp[slug] = [{ slug: provider, name: host, auth_kind: 'mcp', actions: [{ name: 'echo' }], connected: true }];
      return [201, { data: { provider, connected: true } }];
    }
    const one = state.pdApps.find((a) => a.slug === params.app);
    if (one.auth_kind === 'oauth2') return { data: { url: 'https://vendor.test/consent' } };
    if (body.values.token === 'wrong') throw refuse(422, 'KEY_REFUSED', 'Airtable did not accept that token.');
    Object.assign(one, { connected: true, state: 'connected', connected_at: new Date().toISOString() });
    return { data: { connected: true, provider: one.slug } };
  },
  'DELETE /connectors/:app': ({ params, state, query }) => {
    if (params.app.startsWith('mcp-')) {
      delete state.mcp[query.product_slug];
      return { data: { deleted: true } };
    }
    return (
      Object.assign(
        state.pdApps.find((a) => a.slug === params.app),
        { connected: false, state: 'ready', account_name: null },
      ),
      { data: { deleted: true } }
    );
  },
  'GET /public-content/message-channels': () => ({
    data: {
      whatsapp: { state: 'soon', reason: 'The quick connection is not set up yet.' },
      line: { state: 'available', reason: null },
      wechat: { state: 'available', reason: null },
    },
  }),
  'GET /public-content/beta-labels': () => ({ data: { marks: { beta_badge: false, status_notice: false, soon: false } } }),
  'GET /marketing/prices': () => ({
    items: [
      { key: 'ads.creative_copy', label: 'Ad copy set (headline, text, description)', usd: 0.05 },
      { key: 'ads.campaign_activate', label: 'Ad campaign activation', usd: 0 },
      { key: 'seo.audit', label: 'SEO on-page audit', usd: 0.5 },
    ],
  }),
  'GET /marketing/charges': () => ({
    items: [
      {
        id: 2,
        feature_key: 'blog.cover_image',
        label: 'Blog article cover picture',
        quantity: 1,
        amount_cents: 25,
        waived: false,
        refunded: false,
        paid_by: null,
        created_at: ago(90),
      },
      {
        id: 1,
        feature_key: 'seo.audit',
        label: 'SEO on-page audit',
        quantity: 1,
        amount_cents: 0,
        waived: true,
        refunded: false,
        paid_by: null,
        created_at: ago(120),
      },
    ],
  }),

  // ── files ─────────────────────────────────────────────────────────────────────────────────────────────────────
  'GET /customer-files': ({ query, state }) => {
    const under = query.prefix ? `${query.prefix}/` : '';
    const here = state.pdStored.filter((f) => f.key.startsWith(under));
    const files = here.filter((f) => !f.key.slice(under.length).includes('/'));
    const folders = [
      ...new Set(here.filter((f) => f.key.slice(under.length).includes('/')).map((f) => f.key.slice(under.length).split('/')[0])),
    ];
    const meta = { total: files.length, limit: 100, offset: 0, has_more: false };
    return {
      ok: true,
      prefix: query.prefix || '',
      files,
      folders,
      labels: { 'harbor-cafe': 'Harbor Cafe', 'harbor-cafe/reports': 'Reports' },
      total: files.length,
      meta,
    };
  },
  // (storage is the stand-in's own: what the app puts at the address is kept in `state.storage`, and read back from it)
  'GET /customer-files/download': ({ query, state, origin }) => {
    // (a file of the fixture that was never put there is in storage from the first time it is asked for)
    state.storage = state.storage || {};
    if (!state.storage[query.key]) {
      const picture = /\.png$/.test(query.key);
      const data = picture ? Buffer.from(DOT, 'base64') : Buffer.from(`The file ${query.key}`);
      state.storage[query.key] = { type: picture ? 'image/png' : 'application/octet-stream', size: data.length, data };
    }
    return {
      ok: true,
      url: `${origin}/storage/${encodeURIComponent(query.key)}?signature=x`,
      key: query.key,
    };
  },
  'GET /customer-files/upload-url': ({ query, state, origin }) => {
    const folder = String(query.folder || 'uploads');
    if (/(^|\/)(tasks|outputs|brand)(\/|$)/.test(folder))
      throw refuse(400, 'FOLDER_RESERVED', 'folder is reserved (task workspaces, outputs and brand files are server-written)');
    const name = String(query.fileName || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `${folder}/${name}`;
    // (the list shows it once it is there: the stand-in lists it from the moment its address is asked for)
    if (!state.pdStored.some((f) => f.key === key))
      state.pdStored.push({
        key,
        name,
        ext: `.${name.split('.').pop()}`,
        type: 'document',
        size: 0,
        lastModified: new Date().toISOString(),
        source: 'outputs',
        manageable: true,
      });
    return { ok: true, url: `${origin}/storage/${encodeURIComponent(key)}?signature=x`, key };
  },
  'PATCH /customer-files': ({ body, state }) => {
    const file = state.pdStored.find((f) => f.key === body.key);
    const key = file.key.replace(file.name, body.name);
    if (state.pdStored.some((f) => f.key === key)) throw refuse(409, 'CONFLICT', 'A file with that name is in this folder already.');
    Object.assign(file, { key, name: body.name });
    return { data: { key, name: body.name, previous_key: body.key, old_copy_left: false } };
  },
  'DELETE /customer-files': ({ query, state }) => (
    (state.pdStored = state.pdStored.filter((f) => f.key !== query.key)),
    { data: { id: query.key, deleted: true } }
  ),
};
