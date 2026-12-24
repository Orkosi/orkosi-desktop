/**
 * api/hosting-data.mjs — what the Hosting pages of the stand-in start with (hosting.mjs answers with it): Harbor
 * Cafe's two environments and everything on them. Shapes of the real server, invented names, no real address.
 */
const HOUR = 3600_000;
/** `ago(2)`: two hours ago, as the server writes a time. */
export const ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
const later = (hours) => ago(-hours);

// ── environments and versions ────────────────────────────────────────────────────────────────────────────────────

export const version = (more) => ({
  id: '0',
  environment_id: '501',
  status: 'superseded',
  trigger: 'push',
  branch: 'dev',
  commit_sha: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
  commit_short: 'a1b2c3d4e5f6',
  commit_message: 'chore: tidy',
  task_id: null,
  task_title: null,
  image_digest: `sha256:${more.commit_short || more.id}`,
  digest_short: 'a1b2c3d4e5f6',
  promoted_from: null,
  rollback_of: null,
  error: null,
  started_by: null,
  started_by_actor: null,
  started_by_rule: null,
  started_by_name: null,
  started_at: ago(0),
  finished_at: ago(0),
  created_at: ago(0),
  duration_ms: 214000,
  queue: null,
  redeployable: true,
  instant_rollback: true,
  ...more,
});
const past = (hours, more) => version({ created_at: ago(hours), started_at: ago(hours), finished_at: ago(hours - 0.06), ...more });

const VERSIONS = [
  past(3, {
    id: '5106',
    environment_id: '502',
    status: 'live',
    commit_short: 'c41d09e2ab10',
    commit_message: 'fix(task-812): land task/812',
    task_id: 812,
    task_title: 'Show the winter menu on the home page',
  }),
  past(26, {
    id: '5104',
    environment_id: '502',
    status: 'failed',
    commit_short: '77ab01c3de22',
    commit_message: 'feat(menu): add prices',
    image_digest: null,
    redeployable: false,
    error: 'The build stopped: a file the menu page needs is missing.',
  }),
  past(50, {
    id: '5098',
    environment_id: '501',
    status: 'live',
    trigger: 'promote',
    branch: 'main',
    commit_short: '9f02be44aa01',
    commit_message: 'fix(task-798): land task/798',
    task_id: 798,
    task_title: 'Let people book a table for lunch',
    started_by_name: 'Ana',
    duration_ms: 113074,
  }),
  past(52, {
    id: '5097',
    environment_id: '502',
    commit_short: '9f02be44aa01',
    commit_message: 'fix(task-798): land task/798',
    task_id: 798,
    task_title: 'Let people book a table for lunch',
  }),
  past(170, {
    id: '900',
    environment_id: '501',
    trigger: 'provision',
    branch: 'main',
    commit_short: '51c0de77fe90',
    commit_message: 'The template',
    started_by_name: 'Ana',
    duration_ms: 98000,
  }),
];

const environment = (id, env, more) => ({
  id,
  env,
  label: env === 'dev' ? 'Development' : 'Production',
  branch: env === 'dev' ? 'dev' : 'main',
  hostname: env === 'dev' ? 'harbor-cafe.dev.orkosi.app' : 'harbor-cafe.orkosi.app',
  runtime: 'lambda',
  url: `https://harbor-cafe.${env === 'dev' ? 'dev.' : ''}orkosi.app`,
  custom_domain: null,
  public_url: `https://harbor-cafe.${env === 'dev' ? 'dev.' : ''}orkosi.app`,
  status: 'running',
  health: 'healthy',
  site_state: 'live',
  paused_reason: null,
  hostname_status: 'active',
  hostname_error: null,
  cpu: '1 vCPU',
  memory: '2 GB',
  min_instances: 1,
  max_instances: 3,
  has_service: true,
  region: 'eu-west-1',
  active_deployment: null,
  created_at: ago(2000),
  updated_at: ago(3),
  ...more,
});

export const OVERVIEW = {
  tasks_on_test_copy: 1,
  publishes_by_itself: false,
  not_by_itself: null,
  app: { id: 'harbor', slug: 'harbor-cafe' },
  hosting: {
    customer_app_id: 53,
    github_url: 'https://github.com/harbor-example/harbor-cafe',
    provisioning_status: 'done',
    hosting_status: 'running',
    subdomain: 'harbor-cafe',
  },
  entitlement: { allowed: true, code: null, reason: null, tier: { slug: 'business', name: 'Business', plan_active: true } },
  domain: 'orkosi.app',
};
export const GATES = { require_green_verify: true, min_hours_on_test_copy: 0, require_manual_confirm: false, auto_promote_green: false };
export const WAITING = {
  count: 1,
  line: '1 finished change is on the test copy only. Press Promote to live to publish it.',
  tasks: [{ id: 812, title: 'Show the winter menu on the home page' }],
  promoted_by: 'owner',
  in_flight: null,
  last_promote: { id: 5098, status: 'live', trigger: 'promote', error: null },
  checks: { pending: 0, line: null, task_ids: [] },
  edits: [{ sha: 'c41d09e2ab10', message: 'fix(menu): the price of the soup', at: ago(4), by: 'owner' }],
  edit_count: 1,
};
export const NOTHING_WAITS = { ...WAITING, count: 0, line: 'Everything on the test copy is live.', tasks: [], edits: [], edit_count: 0 };
export const BUILD_LOG = [
  'Reading the code of the dev branch',
  'Installing what the product needs',
  'npm warn deprecated an old package',
  'Building the pages: 24 pages in 11 s',
  'The site answers: /api/health 200',
  'Visitors are on the new version',
].join('\n');

export const buildOf = (d, state) => ({
  id: `deployment-${d.id}`,
  status: d.status === 'queued' ? 'queued' : 'completed',
  conclusion: d.status === 'queued' ? null : d.status === 'failed' ? 'failure' : 'success',
  head_sha: d.commit_sha,
  head_branch: d.branch,
  event: d.trigger,
  created_at: d.created_at,
  updated_at: d.finished_at || d.created_at,
  html_url: null,
  run_number: d.id,
  name: `${state.hosting.environments.find((e) => e.id === d.environment_id)?.env} build`,
  error: d.error,
  error_detail: null,
});

const change = (task_id, title, hours, more) => ({
  task_id,
  title,
  sha_short: 'c41d09e2ab10',
  merged_at: ago(hours),
  checks: {
    state: 'passed',
    headline: 'All checks passed after the change went in.',
    detail: null,
    items: [
      { label: 'Code style', state: 'passed' },
      { label: 'Site build', state: 'passed' },
      { label: 'Frontend tests', state: 'known_issue' },
    ],
  },
  image: { state: 'built', label: 'Image built', tag: 'sha-c41d09e2ab10' },
  test_copy: { state: 'live', label: 'Live on the test copy', since: ago(hours - 0.1), health: 'healthy' },
  promotion: { state: 'none', label: 'Not promoted yet', at: null },
  checks_request: null,
  ...more,
});
const CHANGES = () => [
  change('812', 'Show the winter menu on the home page', 3),
  change('798', 'Let people book a table for lunch', 52, {
    test_copy: { state: 'replaced', label: 'Replaced by a later change', since: ago(51), health: null },
    promotion: { state: 'promoted', label: 'Promoted to production', at: ago(50) },
  }),
  change('790', 'Faster pictures on the gallery', 90, {
    checks: { state: 'failed', headline: 'One check failed.', detail: null, items: [{ label: 'Site build', state: 'failed' }] },
    image: { state: 'none', label: 'Not built' },
    test_copy: { state: 'none', label: 'Not on the test copy' },
  }),
];

// ── size, usage, access ──────────────────────────────────────────────────────────────────────────────────────────

const SIZES = [
  {
    step: 's',
    name: 'S',
    kind: 'standard',
    memory_mb: 1769,
    speed_factor: 1,
    warm_instances: 0,
    always_on: false,
    monthly_price_cents: 951,
  },
  {
    step: 'm',
    name: 'M',
    kind: 'standard',
    memory_mb: 3538,
    speed_factor: 2,
    warm_instances: 1,
    always_on: false,
    monthly_price_cents: 8118,
  },
  {
    step: 'l',
    name: 'L',
    kind: 'standard',
    memory_mb: 7076,
    speed_factor: 4,
    warm_instances: 1,
    always_on: false,
    monthly_price_cents: 16236,
    allowed: false,
    plans: [{ slug: 'scale', name: 'Scale' }],
  },
];
export function sizes(id, step) {
  const own = SIZES.find((s) => s.step === step);
  return {
    environment_id: id,
    plan: { slug: 'business', name: 'Business' },
    current: {
      step: step || null,
      is_plan_default: !own,
      size: own || null,
      memory_mb: own?.memory_mb || 2048,
      speed_factor: own?.speed_factor || 1.2,
      monthly_price_cents: own?.monthly_price_cents || 0,
    },
    plan_default: { memory_mb: 2048, speed_factor: 1.2, monthly_price_cents: 0 },
    billing: { currency: 'USD', prorated: false, refunded: false },
    sizes: SIZES.map((s) => ({
      cpu_count: null,
      allowed: true,
      available: true,
      unavailable_reason: null,
      plans: [],
      month_already_charged: false,
      ...s,
      current: s.step === step,
    })),
  };
}
export const CACHE = {
  cached_hostnames: ['harbor-cafe.orkosi.app'],
  direct_hostnames: [],
  kept: { max_age_seconds: 31536000, never_kept_path: '/api/*' },
  publish_needs_clear: false,
  can_manage: true,
  clear: { available: true, reason: null, per_hour: 4, remaining: 4, last_cleared_at: null, next_allowed_at: null },
};
const ACCESS = () => ({
  hostname: 'harbor-cafe.orkosi.app',
  available: true,
  can_manage: true,
  effect_within_seconds: 60,
  maintenance: {
    enabled: false,
    title: null,
    message: null,
    since: null,
    default_title: 'Down for maintenance',
    default_message: 'We are making some improvements and will be back shortly. Thank you for your patience.',
    title_max: 80,
    message_max: 500,
  },
  ip_rules: { mode: 'off', rules: [], max_rules: 50, note_max: 80 },
  caller: { ip: '203.0.113.9', would_block: false },
});

// ── logs, jobs, variables ────────────────────────────────────────────────────────────────────────────────────────

export const requests = () =>
  [
    [2, 'GET', '/', 200, 41, 18200],
    [6, 'GET', '/menu', 200, 63, 40210],
    [9, 'POST', '/api/newsletter', 500, 310, 120],
    [17, 'GET', '/old-menu', 404, 12, 900],
    [25, 'POST', '/api/bookings', 201, 88, 240],
  ].map(([minutes, method, path, status, duration_ms, bytes], n) => ({
    id: `q${n}`,
    time: ago(minutes / 60),
    host: 'harbor-cafe.orkosi.app',
    method,
    path,
    status,
    duration_ms,
    bytes,
  }));

const RUN = {
  id: 'r1',
  name: 'send-reminders',
  trigger: 'schedule',
  status: 'succeeded',
  started_at: ago(12),
  finished_at: ago(12),
  due_at: ago(12),
  duration_ms: 2310,
  error: null,
};
const JOB = (name, more) => ({
  name,
  source: 'app',
  scheduled: true,
  enabled: true,
  schedule: 'cron(0 9 * * ? *)',
  schedule_text: 'Every day at 09:00',
  timezone: 'Europe/Lisbon',
  target: { kind: 'path', value: `/jobs/${name}` },
  next_run_at: later(12),
  next_run_within_sec: null,
  last_run: null,
  actions: { run: true, toggle: true, edit: true, remove: true },
  ...more,
});
// the shape of backend lib/hosting/app-jobs.js normalizeBackground: queued_at, not created_at
export const BACKGROUND = [
  {
    id: 'b1',
    name: 'send-booking-email',
    status: 'done',
    queued_at: ago(1),
    started_at: ago(1),
    finished_at: ago(1),
    duration_ms: 1840,
    attempts: 1,
    error: null,
  },
  {
    id: 'b2',
    name: 'resize-picture',
    status: 'failed',
    queued_at: ago(5),
    started_at: ago(5),
    finished_at: ago(5),
    duration_ms: 12300,
    attempts: 3,
    error: 'The picture could not be opened.',
  },
  {
    id: 'b3',
    name: 'send-weekly-digest',
    status: 'queued',
    queued_at: ago(0),
    started_at: null,
    finished_at: null,
    duration_ms: null,
    attempts: 0,
    error: null,
  },
];
export const variable = (key, value, more) => ({
  key,
  value,
  is_secret: false,
  managed: false,
  component_id: '327',
  source: 'literal',
  reference: null,
  required: false,
  updated_at: ago(0),
  ...more,
});
const VARS = () => [
  variable('BOOKINGS_PER_HOUR', '12', { updated_at: ago(80) }),
  variable('NEWSLETTER_API_KEY', null, { is_secret: true, updated_at: ago(200) }),
  variable('APP_URL', 'https://harbor-cafe.orkosi.app', { managed: true, updated_at: ago(900) }),
  variable('DATABASE_URL', null, { managed: true, is_secret: true, updated_at: ago(900) }),
];

// ── the architecture ─────────────────────────────────────────────────────────────────────────────────────────────

export const component = (id, name, kind, more) => ({
  id,
  name,
  kind,
  repo_id: null,
  repo_full_name: 'harbor-example/harbor-cafe',
  root_dir: '.',
  build_engine: 'dockerfile',
  start_command: null,
  port: null,
  health_path: null,
  schedule: null,
  depends_on: [],
  recommendation: {
    placement: 'orkosi_shared',
    label: 'Orkosi shared',
    reason: 'request-response traffic scales per request at no fixed cost',
    ask: true,
  },
  placements: {},
  ...more,
});
const PLACED = {
  placement: 'orkosi_shared',
  target_id: null,
  external_endpoint: null,
  path_prefix: '/',
  status: 'running',
  health: 'healthy',
  last_health_at: ago(0.1),
};
export function architecture({ hosting }) {
  const now = (e) => e.current_deployment;
  return {
    product: { id: '53', slug: 'harbor-cafe', kind: 'template' },
    environments: hosting.environments.map((e) => ({
      id: e.id,
      env: e.env,
      hostname: e.hostname,
      status: e.status,
      health: e.health,
      branch: e.branch,
      current_deployment: now(e),
      network: {
        hostname: e.hostname,
        https_status: 'active',
        https_error: null,
        domains: e.env === 'prod' ? hosting.domains.map(({ id, domain: name, status }) => ({ id, domain: name, status })) : [],
        routes: [{ prefix: '/', component: 'app', kind: 'function', port: 3000 }],
      },
    })),
    components: hosting.components.map((c) => ({
      ...c,
      placements: Object.fromEntries(
        Object.entries(c.placements).map(([env, p]) => [
          env,
          { ...p, current_deployment: now(hosting.environments.find((e) => e.env === env)) },
        ]),
      ),
    })),
    // (the server derives the edges from depends_on, between parts it knows: lib/hosting/architecture.js)
    edges: hosting.components.flatMap((c) =>
      (c.depends_on || []).filter((d) => hosting.components.some((m) => m.name === d)).map((d) => ({ from: c.name, to: d })),
    ),
    repositories: hosting.repos,
    databases: hosting.databases,
    machines: hosting.rented.filter((r) => r.kind === 'machine').map(({ id, name, status, plan_key }) => ({ id, name, status, plan_key })),
  };
}

// ── the database ─────────────────────────────────────────────────────────────────────────────────────────────────

export const TABLES = [
  { table_name: 'bookings', kind: 'table', row_count: 318, estimated_rows: 318, total_bytes: 262144 },
  { table_name: 'menu_items', kind: 'table', row_count: 46, estimated_rows: 46, total_bytes: 98304 },
  { table_name: 'orders', kind: 'table', row_count: 64, estimated_rows: 64, total_bytes: 131072 },
];
export const COLUMNS = [
  { column_name: 'id', data_type: 'integer', nullable: false, column_default: "nextval('orders_id_seq')" },
  { column_name: 'item', data_type: 'text', nullable: false, column_default: null },
  { column_name: 'price_cents', data_type: 'integer', nullable: true, column_default: null },
  { column_name: 'created_at', data_type: 'timestamp with time zone', nullable: true, column_default: 'now()' },
];
export const EMAIL_COLUMN = { column_name: 'email', data_type: 'text', nullable: true, column_default: null };
export const orders = () =>
  Array.from({ length: 64 }, (_v, i) => ({
    id: i + 1,
    item: ['Flat white', 'Cinnamon bun', 'Fish soup'][i % 3],
    price_cents: [320, 280, 890][i % 3],
    created_at: i === 4 ? null : ago(i * 2),
  }));
export const BACKUPS = {
  covers: 'workspace_database',
  retention_days: 30,
  automatic: { nightly: true, last_at: ago(13) },
  storage_unavailable: false,
  manual: { limit: 3, used: 0, remaining: 3, failed: 0, paused: false },
  can_manage: true,
  restore: { enabled: true, confirm_name: 'Harbor Cafe' },
};
const backup = (n) => ({
  id: `n-${n}`,
  taken_at: ago(13 + 24 * n),
  size_bytes: 31085140 - n * 90000,
  status: 'completed',
  source: 'automatic',
  message: null,
});
export const TOOLS = {
  enabled: true,
  refused: null,
  limits: { max_rows: 100, max_chars: 40000, daily_queries: 500, statement_timeout_ms: 5000 },
  asked_today: 2,
  environments: ['dev', 'production'],
  storage: [],
  access_choices: [
    { access: 'all', words: 'The Orkosi assistant and outside agents that use an API key of this workspace may read this database.' },
    { access: 'assistant', words: 'Only the Orkosi assistant may read this database. An outside agent is refused.' },
    { access: 'off', words: 'No agent may read this database. The Database page works as before.' },
  ],
};
export const advice = () => ({
  id: 1,
  environment: 'production',
  ran_at: ago(0),
  tables_checked: 3,
  counts: { security: 0, performance: 1, warn: 1, info: 0 },
  findings: [
    {
      rule: 'foreign_key_no_index',
      kind: 'performance',
      level: 'warn',
      title: 'orders is searched slowly by booking',
      detail: 'Each search by booking reads the whole table.',
      fix: 'CREATE INDEX ON orders (booking_id);',
    },
  ],
  asked_by: { source: 'owner', name: 'Ana' },
  duration_ms: 40,
});
export const ASKED = [
  {
    id: 3,
    environment: 'production',
    statement: 'select count(*) from bookings',
    outcome: 'ok',
    refusal_code: null,
    row_count: 1,
    truncated: false,
    duration_ms: 6,
    asked_by: { source: 'assistant', name: '' },
    asked_at: ago(5),
  },
];
export const storage = ({ environment, folder = '' }) => ({
  environment,
  folder,
  source: 'store',
  folders: folder ? [] : ['pictures/'],
  objects: folder
    ? [{ key: 'pictures/soup.jpg', bytes: 2411724, modified_at: ago(40) }]
    : [{ key: 'menu.pdf', bytes: 88213, modified_at: ago(90) }],
  next_cursor: null,
});

// ── domains ──────────────────────────────────────────────────────────────────────────────────────────────────────

// the four steps of services/domains/domain-manager.js stepsFor, by key; `at` is the step in progress
const STEP_KEYS = [
  ['dns_validation', 'Ownership verified'],
  ['certificate', 'SSL certificate'],
  ['mapping', 'Connected to hosting'],
  ['dns_target', 'Domain points at Orkosi'],
];
const steps = (at) => STEP_KEYS.map(([key, label], i) => ({ key, label, done: i < at, active: i === at }));
export const domain = (id, name, more) => ({
  id,
  domain: name,
  dns_mode: 'external',
  status: 'pending_verification',
  ssl_status: 'pending',
  attach_status: 'pending',
  is_primary: false,
  created_at: ago(0.1),
  last_checked_at: null,
  activated_at: null,
  ownership_verified_at: null,
  last_error: null,
  connect_target: 'sites.orkosi.app',
  name_servers: [],
  dns_records: [
    { type: 'CNAME', name, value: 'sites.orkosi.app', purpose: 'points the domain at your product', status: 'pending' },
    {
      type: 'TXT',
      name: `_orkosi.${name}`,
      value: 'orkosi-verify=invented-for-the-test',
      purpose: 'proves the domain is yours',
      status: 'pending',
    },
  ],
  next_step: `Create the records below for ${name}. We check every minute and tell you when it is live.`,
  steps: steps(1),
  public_url: null,
  ...more,
});
export const DOMAIN_META = {
  setup_fee_cents: 0,
  default_hostname: 'harbor-cafe.orkosi.app',
  entitlement: {
    allowed: true,
    limit: 3,
    used: 1,
    remaining: 2,
    domains: ['harborcafe.example'],
    plan: 'business',
    plan_name: 'Business',
    reason: null,
  },
  address: { url: 'https://harborcafe.example', hostname: 'harborcafe.example', own_domain: true, source: 'custom' },
};
export const names = (own) => [
  {
    env: 'prod',
    primary: 'harbor-cafe.orkosi.app',
    slug_address: 'harbor-cafe.orkosi.app',
    names: own.map((n) => ({ hostname: `${n}.orkosi.app`, kind: 'owner' })),
  },
  {
    env: 'dev',
    primary: 'harbor-cafe.dev.orkosi.app',
    slug_address: 'harbor-cafe.dev.orkosi.app',
    names: own.map((n) => ({ hostname: `${n}.dev.orkosi.app`, kind: 'owner' })),
  },
];
const PERSON = {
  type: 'PERSON',
  first_name: 'Ana',
  last_name: 'Harbor',
  email: 'ana@harbor.test',
  phone: '+351 200000000',
  address_line_1: '1 Harbor Street',
  city: 'Lisbon',
  zip_code: '1000-001',
  country_code: 'PT',
};
export const MAY_BUY = {
  allowed: true,
  plan: 'business',
  plan_name: 'Business',
  reason: null,
  contact_prefill: PERSON,
  registers_here: true,
};
export function found(query) {
  const label = String(query)
    .toLowerCase()
    .replace(/\..*$/, '')
    .replace(/[^a-z0-9]/g, '');
  const row = (tld, more) => ({
    domain: `${label}.${tld}`,
    available: true,
    state: 'free',
    price_cents: 1400,
    renewal_price_cents: 1600,
    reason: null,
    ...more,
  });
  return {
    query,
    exact: null,
    results: [
      row('com', { available: false, state: 'taken', price_cents: null, renewal_price_cents: null }),
      row('cafe', { price_cents: 3200, renewal_price_cents: 3200 }),
      row('app'),
      row('co', { available: false, state: 'unknown', price_cents: null, renewal_price_cents: null }),
    ],
  };
}
const PRICE = { credits: 4900, cents: 4900, usd: 49 };
export const STOCK = [
  { domain: 'saltquay.example', tld: 'example', available: true, name: 'Saltquay', tagline: 'Saltquay. By the water.', price: PRICE },
  { domain: 'brinery.example', tld: 'example', available: true, name: 'Brinery', tagline: 'Brinery. Made slowly.', price: PRICE },
];
export const transferCheck = (name) => ({
  domain: name,
  status: 'ok',
  transferable: true,
  blockers: [],
  warnings: [],
  quote: { price_cents: 1400, renewal_price_cents: 1600, needs_auth_code: true },
  current_expiry: later(24 * 90),
  expiry_after: later(24 * 455),
  current_registrar: 'Another Registrar',
  dnssec: 'unsigned',
  dns: {
    modes: [
      { mode: 'orkosi', allowed: true },
      { mode: 'keep', allowed: true },
    ],
  },
  records: [{ type: 'MX', name, values: ['10 mail.harbor.test'], email: true }],
  has_website: false,
  ownership: { proven: true, method: 'txt', challenge: null },
  contact_prefill: PERSON,
});
export const transfer = (name) => ({
  id: 3,
  domain: name,
  status: 'requested',
  price_cents: 1400,
  refunded_cents: 0,
  refund_pending_cents: 0,
  next_step: 'We sent the request to the registry. Watch the e-mail of the owner of the domain.',
  timeline: ['Requested', 'Waiting for approval', 'Transferring', 'Done'].map((label, i) => ({
    key: `t${i}`,
    label,
    state: i ? 'upcoming' : 'current',
  })),
  can_retry_code: false,
  can_cancel: false,
  can_switch_dns: false,
});

// ── rented machines ──────────────────────────────────────────────────────────────────────────────────────────────

const plan = (key, kind, label, ram_gb, disk_gb, day) => ({
  key,
  kind,
  label,
  vcpu: 2,
  ram_gb,
  disk_gb,
  smallest: day < 40,
  regions: ['eu-west-1'],
  price_cents_per_day: day,
  price_cents_per_month: day * 30,
  stopped_cents_per_day: 3,
});
export const PLANS = [
  plan('machine.nano', 'machine', 'Machine Nano', 0.5, 8, 17),
  plan('machine.small', 'machine', 'Machine Small', 2, 20, 61),
  plan('database.micro', 'database', 'Postgres Micro', 1, 20, 57),
];
export const rented = (id, kind, name, p, more) => ({
  id,
  kind,
  name,
  status: 'running',
  plan_key: p.key,
  plan_label: p.label,
  price_cents_per_day: p.price_cents_per_day,
  has_credentials: kind === 'database',
  region: 'eu-west-1',
  created_at: ago(300),
  hosts_environment_id: null,
  ssh_public_key_fingerprint: null,
  last_error: null,
  simulated: false,
  access:
    kind === 'machine'
      ? { host: 'web-1.harbor.test', port: 22, ssh_user: 'ubuntu' }
      : { host: 'db.harbor.test', port: 5432, username: 'harbor', database: 'app', engine: 'postgres 16' },
  ...more,
});

/** What `state.hosting` starts with. */
export const start = () => ({
  hosting: {
    nextId: 5106,
    environments: [
      environment('502', 'dev', { current_deployment: VERSIONS[0] }),
      environment('501', 'prod', { current_deployment: VERSIONS[2] }),
    ],
    deployments: VERSIONS.map((v) => ({ ...v })),
    promoted: false,
    gates: { ...GATES },
    hooks: ['dev', 'prod'].map((env) => ({
      env,
      branch: env === 'dev' ? 'dev' : 'main',
      active: false,
      url_hint: null,
      created_at: null,
      last_used_at: null,
      use_count: 0,
    })),
    changes: CHANGES(),
    size: {},
    access: ACCESS(),
    cleared: null,
    jobs: [
      JOB('send-reminders', { last_run: RUN }),
      JOB('clean-old-carts', { enabled: false, schedule: 'rate(1 hour)', schedule_text: 'Every hour', next_run_at: null }),
      // (a cron part of the product's code that nothing fires yet: app-jobs.js lists it as scheduled: false)
      JOB('nightly-report', {
        source: 'component',
        scheduled: false,
        enabled: false,
        schedule: 'cron(0 2 * * ? *)',
        schedule_text: 'Every day at 02:00',
        timezone: null,
        target: { kind: 'command', value: 'node jobs/report.js' },
        next_run_at: null,
        actions: { run: false, toggle: false, edit: false, remove: false },
      }),
    ],
    runs: {
      'send-reminders': [
        RUN,
        {
          ...RUN,
          id: 'r0',
          status: 'failed',
          due_at: ago(36),
          started_at: ago(36),
          finished_at: ago(36),
          error: 'The mail server did not answer.',
        },
      ],
    },
    vars: { prod: VARS(), dev: VARS() },
    keys: [{ key: 'WEATHER_API_KEY', kind: 'server', scope: 'both', saved_at: ago(400) }],
    components: [
      component('327', 'app', 'backend', {
        port: 3000,
        health_path: '/api/health',
        depends_on: ['mailer'],
        placements: { dev: { ...PLACED }, prod: { ...PLACED } },
      }),
      // (the app hands its e-mails to a worker, not placed yet: an edge for the diagram)
      component('328', 'mailer', 'worker', { placements: {} }),
    ],
    databases: [
      {
        id: '61',
        env: 'prod',
        kind: 'orkosi_cell',
        engine: 'postgres',
        version: '16',
        component_id: '327',
        storage: { used_gb: 0.03, included_gb: 5 },
        rented: null,
        migration_tool: 'knex',
        last_import_status: null,
      },
    ],
    repos: [{ id: '70', full_name: 'harbor-example/harbor-cafe', is_primary: true, dev_branch: 'dev', production_branch: 'main' }],
    backups: Array.from({ length: 12 }, (_v, n) => backup(n)),
    restores: [],
    reads: 'all',
    advice: null,
    domains: [
      domain('31', 'harborcafe.example', {
        status: 'active',
        ssl_status: 'active',
        attach_status: 'attached',
        is_primary: true,
        created_at: ago(500),
        ownership_verified_at: ago(500),
        activated_at: ago(490),
        last_checked_at: ago(1),
        next_step: null,
        steps: steps(4),
        public_url: 'https://harborcafe.example',
        dns_mode: 'route53',
        route53_zone_id: 'zone-1',
      }),
      // (a domain whose certificate could not be issued: its ownership record was found, the validation one was not)
      domain('32', 'shop.harbor.example', {
        status: 'failed',
        ssl_status: 'failed',
        created_at: ago(80),
        last_checked_at: ago(0.5),
        ownership_verified_at: ago(79),
        last_error: 'The certificate could not be issued: the validation record was not found within 72 hours.',
        next_step: 'Create the validation record below, then press Check again to start over.',
        steps: steps(1),
        dns_records: [
          {
            type: 'TXT',
            name: '_orkosi.shop.harbor.example',
            value: 'orkosi-verify=invented-for-the-test',
            purpose: 'proves the domain is yours',
            status: 'ok',
          },
          { type: 'CNAME', name: 'shop.harbor.example', value: 'sites.orkosi.app', purpose: 'target', status: 'pending' },
          {
            type: 'CNAME',
            name: '_a1b2c3.shop.harbor.example',
            value: '_d4e5f6.acm-validations.aws.',
            purpose: 'validates the certificate',
            status: 'pending',
          },
        ],
      }),
    ],
    redirect: false,
    dns: [
      {
        name: 'harborcafe.example',
        type: 'A',
        ttl: 300,
        values: ['Orkosi'],
        editable: false,
        managed: 'system',
        managed_note: 'Opens your product',
      },
      { name: 'harborcafe.example', type: 'MX', ttl: 300, values: ['10 mail.harbor.test'], editable: true },
    ],
    names: [],
    transfers: [],
    rented: [
      rented('0b6e0000-0000-4000-8000-00000000000a', 'machine', 'web-1', PLANS[0]),
      rented('0b6e0000-0000-4000-8000-00000000000b', 'database', 'app-db', PLANS[2]),
    ],
    ran: [],
  },
});
