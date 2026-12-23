/**
 * api/product.mjs — the routes behind the pages of Product (preview, code editor, code, environments, product health),
 * Connections and Files. The apps, the pictures of a site and the pull requests waiting are home.mjs's.
 */
import { refuse } from './index.mjs';

const NOW = Date.now();
const ago = (hours) => new Date(NOW - hours * 3600e3).toISOString();
const sha = (n) => `${n}`.repeat(40).slice(0, 40);
const REPO = 'https://github.com/harbor-test/harbor-cafe';

const deploy = (id, env, extra = {}) => ({
  id: String(id),
  status: 'live',
  trigger: 'push',
  branch: env === 'prod' ? 'main' : 'dev',
  commit_sha: sha(id % 10),
  commit_short: sha(id % 10).slice(0, 12),
  commit_message: 'feat: the opening hours on the home page',
  task_id: null,
  task_title: null,
  error: null,
  started_by_name: null,
  started_at: ago(5),
  finished_at: ago(4.9),
  created_at: ago(5),
  duration_ms: 214000,
  redeployable: true,
  instant_rollback: true,
  env,
  ...extra,
});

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

const OPTIONS = {
  layouts: [
    { id: 'split', label: 'Side by side', description: 'The headline on the left and the picture on the right.' },
    { id: 'centered', label: 'Centred', description: 'The headline in the middle and the picture across the page under it.' },
  ],
  visuals: [
    { id: 'emblem', label: 'Logo', description: 'Your logo on its own, large, with nothing drawn or moving around it.' },
    { id: 'bento', label: 'Feature cards', description: 'A mosaic of small cards: progress, a checklist, a chart and switches.' },
  ],
  defaults: { layout: 'split', visual: 'emblem' },
  sections: [{ id: 'showcase', label: 'Product preview', description: 'A drawn screen of the product under the features.', default: true }],
  notes: {},
};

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
  pdEnvs: { prod: 'running', dev: 'running' },
  pdDeploys: [
    deploy(903, 'dev', { task_id: 41, task_title: 'Add the opening hours to the home page' }),
    deploy(902, 'dev', {
      status: 'failed',
      error: 'The build stopped: a file it needs is missing.',
      started_at: ago(20),
      redeployable: false,
    }),
    deploy(901, 'prod', { trigger: 'promote', started_at: ago(70), finished_at: ago(69.9), commit_message: 'chore: the first version' }),
    deploy(900, 'prod', {
      status: 'superseded',
      trigger: 'provision',
      started_at: ago(400),
      finished_at: ago(399.94),
      commit_message: 'The template',
    }),
  ],
  pdWaiting: [{ id: 41, title: 'Add the opening hours to the home page', test_live_at: ago(4.9) }],
  pdGates: { require_green_verify: true, min_hours_on_test_copy: 0, require_manual_confirm: false, auto_promote_green: false },
  pdUpdates: true,
  pdUpgrade: null,
  pdFiles: { ...FILES },
  pdBranches: [
    { name: 'dev', sha: sha(3), protected: true, kind: 'development', label: null, platform: false },
    { name: 'edit/menu', sha: sha(4), protected: false, kind: 'edit', label: null, platform: false },
    { name: 'main', sha: sha(1), protected: true, kind: 'production', label: null, platform: false },
  ],
  pdSettings: { branch_mode: 'branch', working_branch: null },
  pdPull: null,
  pdPreview: null,
  pdDesign: { hero: { layout: 'split', visual: 'emblem' }, sections: { showcase: true } },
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
  pdProposals: [
    {
      id: 7,
      prompt: 'Make the opening hours stand out',
      mode: 'inline',
      summary: 'The opening hours are bold now.',
      status: 'proposed',
      stage: 'proposed',
      commit_sha: null,
      task_id: null,
      credits_charged: 5,
      error: null,
      created_at: ago(1),
      branch: 'dev',
      details: null,
      files: [
        {
          path: 'client/src/parts/Hours.jsx',
          action: 'update',
          before: FILES['client/src/parts/Hours.jsx'],
          content: 'export const Hours = () => <strong>Open every day from 8 to 18</strong>;\n',
        },
      ],
    },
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

const envOf = (state, env) => {
  const prod = env === 'prod';
  const url = prod ? 'https://harbor-cafe.orkosi.app' : 'https://harbor-cafe.dev.orkosi.app';
  return {
    id: prod ? '951' : '950',
    env,
    label: prod ? 'Production' : 'Development',
    branch: prod ? 'main' : 'dev',
    hostname: url.slice(8),
    url,
    custom_domain: null,
    public_url: url,
    status: state.pdEnvs[env],
    health: 'healthy',
    paused_reason: null,
    current_deployment: state.pdDeploys.find((d) => d.env === env && d.status === 'live') || null,
    active_deployment: null,
  };
};
const started = (state, env, extra) => {
  const made = deploy(904 + state.pdDeploys.length, env, {
    status: 'building',
    started_at: new Date().toISOString(),
    finished_at: null,
    duration_ms: null,
    ...extra,
  });
  state.pdDeploys.unshift(made);
  return made;
};
const commit = (state, subject, branch = 'dev') => {
  const id = `${state.pdVersions.length + 5}`.repeat(40).slice(0, 40);
  state.pdVersions.unshift({
    sha: id,
    short: id.slice(0, 7),
    subject,
    at: new Date().toISOString(),
    by: 'Ana',
    kind: 'edit',
    url: `${REPO}/commit/${id}`,
  });
  return { sha: id, url: `${REPO}/commit/${id}`, branch };
};
const fileOf = (state, path) => {
  if (!(path in state.pdFiles)) throw refuse(404, 'NOT_FOUND', `${path} is not on this branch`);
  const content = state.pdFiles[path];
  return { path, sha: `s${content.length}`, size: content.length, content, binary: false };
};
const search = (state, q) =>
  Object.entries(state.pdFiles).flatMap(([path, text]) =>
    text.split('\n').flatMap((line, i) => (line.includes(q) ? [{ path, line: i + 1, column: line.indexOf(q) + 1, text: line }] : [])),
  );
const proposal = (state, id) => state.pdProposals.find((p) => p.id === Number(id)) || refuseNow(404, 'NOT_FOUND', 'Proposal not found');
const refuseNow = (...why) => {
  throw refuse(...why);
};
const A = '/customer-apps/:id';
const E = `${A}/editor`;
const LR = '/apps/:id/launch-readiness';

export const routes = {
  // ── hosting ───────────────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${A}/hosting`]: ({ state }) => ({
    data: {
      app: { slug: 'harbor-cafe' },
      entitlement: { allowed: true, reason: null },
      environments: [envOf(state, 'dev'), envOf(state, 'prod')],
    },
  }),
  [`GET ${A}/hosting/pending-promote`]: ({ state }) => ({
    data: {
      count: state.pdWaiting.length,
      total: state.pdWaiting.length,
      line: state.pdWaiting.length ? '1 change is ready on the test copy.' : 'Everything on the test copy is live.',
      tasks: state.pdWaiting,
      prod_url: 'https://harbor-cafe.orkosi.app',
      in_flight: null,
      checks: { pending: 0, line: null, task_ids: [] },
      not_built: { count: 0, parts: [], line: null },
      edits: [],
      platform_updates: [],
    },
  }),
  [`POST ${A}/hosting/promote`]: ({ body, state }) => {
    if (!body.confirm) throw refuse(400, 'CONFIRM', 'Say yes first');
    state.pdWaiting = [];
    return [202, { data: { merged: true, deployment: started(state, 'prod', { trigger: 'promote' }), task_id: null } }];
  },
  [`GET ${A}/hosting/environments/:env/deployments`]: ({ params, state }) => ({
    data: state.pdDeploys.filter((d) => d.env === params.env),
  }),
  [`GET ${A}/hosting/deployments/:deploy`]: ({ params, state }) => {
    const d = state.pdDeploys.find((x) => x.id === params.deploy) || refuseNow(404, 'NOT_FOUND', 'Deployment not found');
    return { data: { ...d, build_log: '08:00:01 Building this version\n08:03:20 The site answers\n08:03:34 Live' } };
  },
  [`POST ${A}/hosting/environments/:env/deploy`]: ({ params, state }) => [202, { data: started(state, params.env, { trigger: 'manual' }) }],
  [`POST ${A}/hosting/environments/:env/deployments/:deploy/rollback`]: ({ params, state }) => [
    202,
    { data: started(state, params.env, { trigger: 'rollback' }) },
  ],
  [`POST ${A}/hosting/deployments/:deploy/cancel`]: ({ params, state }) => {
    state.pdDeploys.find((x) => x.id === params.deploy).status = 'cancelled';
    return { data: { cancelled: true } };
  },
  [`POST ${A}/hosting/environments/dev/reset-from-prod`]: ({ state }) => [202, { data: started(state, 'dev', { trigger: 'reset' }) }],
  [`POST ${A}/hosting/environments/:env/pause`]: ({ params, state }) => (
    (state.pdEnvs[params.env] = 'paused'),
    { data: { status: 'paused' } }
  ),
  [`POST ${A}/hosting/environments/:env/resume`]: ({ params, state }) => (
    (state.pdEnvs[params.env] = 'running'),
    { data: { status: 'running' } }
  ),
  [`GET ${A}/pipeline/gates`]: ({ state }) => ({ data: { gates: state.pdGates, publishes_by_itself: state.pdGates.auto_promote_green } }),
  [`PUT ${A}/pipeline/gates`]: ({ body, state }) => ({ data: { gates: Object.assign(state.pdGates, body) } }),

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

  // ── the editor ────────────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${E}`]: ({ query, state }) => {
    const branch = query.branch || 'dev';
    return {
      data: {
        entitlement: { allowed: true, code: null, reason: null, tier: 'pro' },
        repo: { owner: 'harbor-test', name: 'harbor-cafe', url: REPO },
        head: state.pdVersions[0].sha,
        branch,
        protected_branch: 'main',
        writable: branch !== 'main',
        project: { kind: 'template', own_code: false, has_page: true, preview_supported: true },
        settings: state.pdSettings,
        prices: { question_cents: 2, change_cents: 50 },
      },
    };
  },
  [`GET ${E}/project`]: () => ({ data: { project: { kind: 'template', own_code: false, has_page: true, preview_supported: true } } }),
  [`GET ${E}/tree`]: ({ state }) => ({
    data: {
      head: state.pdVersions[0].sha,
      truncated: false,
      entries: Object.keys(state.pdFiles).map((path) => ({ path, type: 'file', size: null, sha: 'x', editable: true })),
    },
  }),
  [`GET ${E}/file`]: ({ query, state }) => ({ data: fileOf(state, query.path) }),
  [`PUT ${E}/file`]: ({ body, state }) => {
    if (body.sha !== fileOf(state, body.path).sha) throw refuse(409, 'FILE_CHANGED', 'This file changed since you opened it.');
    if (body.content.includes('REFUSE')) throw refuse(422, 'SECRET_FOUND', 'This file has a key in it. Keep it in the config vars.');
    state.pdFiles[body.path] = body.content;
    return [
      201,
      { data: { commit: commit(state, `Update ${body.path}`, body.branch), file: { path: body.path, sha: `s${body.content.length}` } } },
    ];
  },
  [`POST ${E}/commit`]: ({ body, state }) => {
    for (const f of body.files) {
      if (f.action === 'delete') delete state.pdFiles[f.path];
      else state.pdFiles[f.path] = f.content;
    }
    return [201, { data: { commit: commit(state, body.message, body.branch) } }];
  },
  [`POST ${E}/move`]: ({ body, state }) => {
    state.pdFiles[body.to] = state.pdFiles[body.from];
    delete state.pdFiles[body.from];
    return { data: { commit: commit(state, `Rename ${body.from}`), moved: [{ from: body.from, to: body.to }] } };
  },
  [`POST ${E}/upload`]: ({ body, state }) => {
    for (const f of body.files)
      state.pdFiles[body.dir ? `${body.dir}/${f.name}` : f.name] = Buffer.from(f.data_base64, 'base64').toString();
    return [201, { data: { commit: commit(state, 'Add files'), files: body.files.map((f) => ({ path: f.name, action: 'create' })) } }];
  },
  [`GET ${E}/search`]: ({ query, state }) => ({ data: { query: query.q, matches: search(state, query.q), partial: false, branch: 'dev' } }),
  [`POST ${E}/replace`]: ({ body, state }) => {
    const paths = [...new Set(search(state, body.q).map((m) => m.path))];
    for (const p of paths) state.pdFiles[p] = state.pdFiles[p].replaceAll(body.q, body.replace);
    return {
      data: { commit: commit(state, 'Replace words'), files: paths.length, replacements: paths.length, lines: paths.length, paths },
    };
  },
  [`GET ${E}/branches`]: ({ state }) => ({
    data: { branches: state.pdBranches, platform_count: 4, dev: 'dev', prod: 'main', dev_ahead_of_prod: 2, dev_behind_prod: 0 },
  }),
  [`POST ${E}/branches`]: ({ body, state }) => {
    if (state.pdBranches.some((b) => b.name === body.name)) throw refuse(409, 'BRANCH_EXISTS', 'A branch with that name is there already.');
    state.pdBranches.push({ name: body.name, sha: sha(3), protected: false, kind: 'edit', label: null, platform: false });
    return [201, { data: { branch: { name: body.name, sha: sha(3), from: body.from } } }];
  },
  [`DELETE ${E}/branches/:name`]: ({ params, state }) => {
    state.pdBranches = state.pdBranches.filter((b) => b.name !== params.name);
    return { data: { branch: { name: params.name, deleted: true } } };
  },
  [`GET ${E}/branches/:name/pull-request`]: ({ state }) => ({ data: { pull_request: state.pdPull } }),
  [`POST ${E}/branches/:name/pull-request`]: ({ params, state }) => {
    state.pdPull = {
      number: 31,
      url: `${REPO}/pull/31`,
      state: 'open',
      title: 'Edits',
      head: params.name,
      base: 'dev',
      next: { state: 'waiting', reason: 'The checks start by themselves.', wait_minutes: 2 },
    };
    return [201, { data: { pull_request: state.pdPull } }];
  },
  [`PATCH ${E}/settings`]: ({ body, state }) => ({ data: { settings: Object.assign(state.pdSettings, body) } }),
  [`GET ${E}/preview`]: ({ state }) => ({
    data: { preview: { enabled: true, workspace: state.pdPreview, unavailable_reason: null, idle_minutes: 30 } },
  }),
  [`POST ${E}/preview`]: ({ body, state }) => {
    state.pdPreview = {
      status: 'ready',
      branch: body.branch,
      url: 'https://harbor-cafe.preview.orkosi.test/',
      error: null,
      last_change_at: ago(0.01),
    };
    return [202, { data: { preview: { enabled: true, workspace: state.pdPreview, unavailable_reason: null } } }];
  },
  [`DELETE ${E}/preview`]: ({ state }) => ((state.pdPreview = null), { data: { stopped: true } }),
  [`GET ${E}/landing-design`]: ({ state }) => ({
    data: {
      supported: true,
      file: 'client/src/config/@custom/landing.json',
      options: OPTIONS,
      design: state.pdDesign,
      branch: 'dev',
      writable: true,
    },
  }),
  [`PUT ${E}/landing-design`]: ({ body, state }) => {
    state.pdDesign = { hero: { ...state.pdDesign.hero, ...body.hero }, sections: { ...state.pdDesign.sections, ...body.sections } };
    return [201, { data: { changed: true, commit: commit(state, 'Page design'), design: state.pdDesign } }];
  },
  [`POST ${A}/visual-edit`]: ({ body, state }) => {
    if (!state.pdFiles[body.path]?.includes(body.old)) throw refuse(409, 'STALE_TEXT', 'The page changed since. Look at it again.');
    state.pdFiles[body.path] = state.pdFiles[body.path].replace(body.old, body.new);
    return [201, { data: { commit: commit(state, 'Change the words'), file: { path: body.path, line: 6 }, credits: 0 } }];
  },
  [`GET ${E}/proposals`]: ({ state }) => ({ data: state.pdProposals.map((p) => ({ ...p, files: undefined })) }),
  [`GET ${E}/proposals/:proposal`]: ({ params, state }) => ({ data: proposal(state, params.proposal) }),
  [`POST ${E}/assist`]: ({ body, state }) => {
    if (/expensive/.test(body.prompt)) throw refuse(402, 'INSUFFICIENT_CREDITS', 'You need 50 credits for a change and have 12.');
    const made = {
      id: 8,
      prompt: body.prompt,
      mode: 'answer',
      summary: 'The cafe opens at 8.',
      status: 'accepted',
      stage: 'answered',
      commit_sha: null,
      task_id: null,
      credits_charged: 2,
      error: null,
      created_at: new Date().toISOString(),
      branch: body.branch,
      details: null,
      files: [],
    };
    state.pdProposals.unshift(made);
    return [202, { data: { proposal: made } }];
  },
  [`POST ${E}/proposals/:proposal/accept`]: ({ params, state }) => {
    const p = proposal(state, params.proposal);
    for (const f of p.files) state.pdFiles[f.path] = f.content;
    Object.assign(p, { status: 'accepted', stage: 'saved', commit_sha: commit(state, p.prompt).sha });
    return { data: { proposal: p, commit: { sha: p.commit_sha } } };
  },
  [`POST ${E}/proposals/:proposal/reject`]: ({ params, state }) => ({
    data: { proposal: Object.assign(proposal(state, params.proposal), { status: 'rejected', stage: 'rejected' }) },
  }),
  [`POST ${E}/proposals/:proposal/cancel`]: ({ params, state }) => ({
    data: { proposal: Object.assign(proposal(state, params.proposal), { status: 'cancelled', stage: 'cancelled' }) },
  }),
  [`GET ${E}/versions`]: ({ state }) => ({
    data: { versions: state.pdVersions.map((v, i) => ({ ...v, is_head: i === 0 })), page: 1, has_more: false, branch: 'dev' },
  }),
  [`GET ${E}/versions/:sha/changes`]: ({ params, state }) => ({
    data: {
      version: params.sha,
      head: state.pdVersions[0].sha,
      files: [{ path: 'client/src/pages/Home.jsx', action: 'update' }],
      total: 1,
      restorable: true,
    },
  }),
  [`POST ${E}/versions/:sha/restore`]: ({ params, state }) => [
    201,
    { data: { commit: commit(state, 'Go back to an earlier version'), restored: params.sha, files: 1 } },
  ],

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
  'GET /connectors': ({ state }) => ({ connectors: state.pdApps }),
  'POST /connectors/:app/connect': ({ params, body, state }) => {
    const one = state.pdApps.find((a) => a.slug === params.app);
    if (one.auth_kind === 'oauth2') return { data: { url: 'https://vendor.test/consent' } };
    if (body.values.token === 'wrong') throw refuse(422, 'KEY_REFUSED', 'Airtable did not accept that token.');
    Object.assign(one, { connected: true, state: 'connected', connected_at: new Date().toISOString() });
    return { data: { connected: true, provider: one.slug } };
  },
  'DELETE /connectors/:app': ({ params, state }) => (
    Object.assign(
      state.pdApps.find((a) => a.slug === params.app),
      { connected: false, state: 'ready', account_name: null },
    ),
    { data: { deleted: true } }
  ),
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
