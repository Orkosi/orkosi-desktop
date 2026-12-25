/**
 * api/hosting.mjs — the stand-in's side of the Hosting pages: the two environments of Harbor Cafe and their
 * versions, builds, logs, jobs, variables, architecture, database, domains, and what the workspace rents. The shapes
 * are the real server's (backend/routes/customer-apps/*, domain-*, customer-infra); the names are invented.
 */
import { file, refuse } from './index.mjs';
import { limitHit } from './free-plan.mjs';
import * as data from './hosting-data.mjs';

const A = '/customer-apps/:app';
const H = `${A}/hosting`;
const E = `${H}/environments/:env`;
const D = '/apps/:app/domains';

export const seed = data.start;

const envOf = (state, env) => {
  const row = state.hosting.environments.find((e) => e.env === env);
  if (!row) throw refuse(404, 'NOT_FOUND', 'No such environment');
  return row;
};
const find = (rows, id, words = 'Not found') => {
  const row = rows.find((r) => String(r.id ?? r.name ?? r.key) === String(id));
  if (!row) throw refuse(404, 'NOT_FOUND', words);
  return row;
};
const page = (rows, query = {}) => {
  const limit = Number(query.limit) || 50;
  const offset = Number(query.offset) || 0;
  return { data: rows.slice(offset, offset + limit), page: { limit, offset, total: rows.length }, meta: { total: rows.length } };
};
/** A new version on its way to an environment, the newest first. */
function deployment(state, env, more) {
  const row = data.version({
    id: String((state.hosting.nextId += 1)),
    environment_id: env.id,
    status: 'queued',
    finished_at: null,
    duration_ms: null,
    image_digest: null,
    ...more,
  });
  state.hosting.deployments.unshift(row);
  return row;
}
/** The version of an environment changes and is live. */
const nowLive = (state, env, more) => {
  const row = deployment(state, env, { status: 'live', finished_at: new Date().toISOString(), duration_ms: 41000, ...more });
  env.current_deployment = row;
  return row;
};
const varsOf = (state, env) => (state.hosting.vars[env] ||= []);

export const routes = {
  // ── the environments ────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${H}`]: ({ state }) => ({ data: { ...data.OVERVIEW, environments: state.hosting.environments } }),
  [`POST ${H}/provision`]: () => [202, { data: { started: true } }],
  // (an environment's metrics and its server log are answered by analytics.mjs, the one home of those two routes)
  [`POST ${E}/pause`]: ({ params, state }) => {
    Object.assign(envOf(state, params.env), { status: 'paused', site_state: 'paused', paused_reason: 'Paused by you.' });
    return { data: envOf(state, params.env) };
  },
  [`POST ${E}/resume`]: ({ params, state }) => {
    Object.assign(envOf(state, params.env), { status: 'running', site_state: 'live', paused_reason: null });
    return { data: envOf(state, params.env) };
  },
  [`POST ${E}/reset-from-prod`]: ({ state }) => ({ data: { deployment: nowLive(state, envOf(state, 'dev'), { trigger: 'reset' }) } }),
  'GET /hosting/environments/:id/sizes': ({ params, state }) => ({ data: data.sizes(params.id, state.hosting.size[params.id]) }),
  'PUT /hosting/environments/:id/size': ({ params, body, state }) => {
    state.hosting.size[params.id] = body.step;
    return { data: { applied: true, charge: { charged: true, amount_cents: 951 } } };
  },
  'DELETE /hosting/environments/:id/size': ({ params, state }) => {
    delete state.hosting.size[params.id];
    return { data: { cleared: true } };
  },
  [`GET ${H}/access`]: ({ query, state }) => ({ data: { ...state.hosting.access, env: query.env } }),
  [`PUT ${H}/access/maintenance`]: ({ body, state }) => {
    Object.assign(state.hosting.access.maintenance, {
      enabled: body.enabled,
      title: body.title,
      message: body.message,
      since: body.enabled ? new Date().toISOString() : null,
    });
    return { data: state.hosting.access };
  },
  [`PUT ${H}/access/ip-rules`]: ({ body, state }) => {
    if (body.mode === 'allow_only' && !body.confirm_block_self)
      throw refuse(409, 'WOULD_BLOCK_CALLER', 'These rules would block your own address, 203.0.113.9.');
    Object.assign(state.hosting.access.ip_rules, { mode: body.mode, rules: body.rules });
    return { data: state.hosting.access };
  },
  [`GET ${H}/edge-cache`]: ({ query, state }) => ({
    data: { ...data.CACHE, env: query.env, clear: { ...data.CACHE.clear, last_cleared_at: state.hosting.cleared } },
  }),
  [`POST ${H}/edge-cache/clear`]: ({ state }) => {
    state.hosting.cleared = new Date().toISOString();
    return [202, { data: { cleared: true } }];
  },

  // ── deploys, builds, the pipeline ───────────────────────────────────────────────────────────────────────────
  [`GET ${E}/deployments`]: ({ params, query, state }) => {
    const env = envOf(state, params.env);
    return { data: state.hosting.deployments.filter((d) => d.environment_id === env.id).slice(0, Number(query.limit) || 20) };
  },
  [`GET ${H}/deployments/:id`]: ({ params, state }) => ({
    data: { ...find(state.hosting.deployments, params.id, 'Deployment not found'), build_log: data.BUILD_LOG },
  }),
  [`GET ${H}/deployments/:id/events`]: () => ({
    data: { group: null, events: [{ t: data.ago(1), stream: 'build', message: 'Waiting for a place in the queue' }] },
  }),
  [`POST ${E}/deploy`]: ({ params, state }) => [202, { data: deployment(state, envOf(state, params.env), { trigger: 'manual' }) }],
  [`POST ${H}/deployments/:id/cancel`]: ({ params, state }) => {
    const row = find(state.hosting.deployments, params.id);
    if (row.status !== 'queued') throw refuse(409, 'NOT_CANCELLABLE', 'Only a deployment that is still waiting can be cancelled.');
    row.status = 'cancelled';
    return { data: row };
  },
  [`POST ${E}/deployments/:id/rollback`]: ({ params, state }) => {
    const { commit_sha, commit_short, commit_message, task_id, task_title, image_digest } = find(state.hosting.deployments, params.id);
    return [
      202,
      {
        data: nowLive(state, envOf(state, params.env), {
          trigger: 'rollback',
          rollback_of: params.id,
          commit_sha,
          commit_short,
          commit_message,
          task_id,
          task_title,
          image_digest,
        }),
      },
    ];
  },
  [`GET ${H}/pending-promote`]: ({ state }) => ({ data: state.hosting.promoted ? data.NOTHING_WAITS : data.WAITING }),
  [`POST ${H}/promote`]: ({ body, state }) => {
    if (state.hosting.gates.require_manual_confirm && !body.confirm)
      throw refuse(409, 'PROMOTION_GATE_CONFIRM', 'You asked to confirm each promotion by hand.');
    const from = envOf(state, 'dev').current_deployment;
    const row = nowLive(state, envOf(state, 'prod'), {
      trigger: 'promote',
      branch: 'main',
      promoted_from: from.id,
      started_by_name: 'Ana',
      commit_short: from.commit_short,
      commit_message: from.commit_message,
      task_id: from.task_id,
      task_title: from.task_title,
      image_digest: from.image_digest,
    });
    state.hosting.promoted = true;
    return [202, { data: { reused: false, already_up_to_date: false, deployment: row, task_id: null } }];
  },
  [`GET ${A}/pipeline/gates`]: ({ state }) => ({
    data: { gates: state.hosting.gates, defaults: data.GATES, publishes_by_itself: state.hosting.gates.auto_promote_green },
  }),
  [`PUT ${A}/pipeline/gates`]: ({ body, state }) => {
    state.hosting.gates = body;
    return { data: { gates: body, defaults: data.GATES } };
  },
  [`GET ${H}/deploy-hooks`]: ({ state }) => ({ data: { environments: state.hosting.hooks, can_manage: true } }),
  [`POST ${H}/deploy-hooks/:env`]: ({ params, state }) => {
    Object.assign(
      state.hosting.hooks.find((h) => h.env === params.env),
      { active: true, created_at: new Date().toISOString(), url_hint: '…invented' },
    );
    return [201, { data: { env: params.env, url: 'https://orkosi.test/api/hooks/deploy/invented-for-the-test' } }];
  },
  [`DELETE ${H}/deploy-hooks/:env`]: ({ params, state }) => {
    Object.assign(
      state.hosting.hooks.find((h) => h.env === params.env),
      { active: false },
    );
    return { data: { deleted: true } };
  },
  [`GET ${A}/builds`]: ({ query, state }) =>
    page(
      state.hosting.deployments.map((d) => data.buildOf(d, state)),
      query,
    ),
  [`GET ${A}/pipeline`]: ({ query, state }) => page(state.hosting.changes, query),
  [`POST ${A}/pipeline/run-checks`]: ({ state }) => {
    state.hosting.changes[0].checks_request = { state: 'requested', requested_at: new Date().toISOString() };
    return [202, { data: { task_id: state.hosting.changes[0].task_id, sha_short: state.hosting.changes[0].sha_short, request: {} } }];
  },

  // ── logs, jobs, variables ───────────────────────────────────────────────────────────────────────────────────
  [`GET ${H}/access-logs`]: ({ query }) => ({
    data: data.requests().filter((r) => !query.status || String(r.status)[0] === query.status[0]),
    page: { has_more: false, next_cursor: null },
    meta: { available: true, reason: null },
  }),
  [`GET ${H}/access-logs/summary`]: () => ({
    data: { available: true, reason: null, requests: 214, classes: { '2xx': 198, '3xx': 6, '4xx': 9, '5xx': 1 } },
  }),
  [`GET ${H}/jobs/scheduled`]: ({ query, state }) => ({
    ...page(state.hosting.jobs, query),
    meta: { env: query.env, can_manage: true, retention_days: 30, paused: null },
  }),
  [`GET ${H}/jobs/scheduled/:name/runs`]: ({ params, query, state }) => page(state.hosting.runs[params.name] || [], query),
  [`POST ${H}/jobs/scheduled/:name/run`]: ({ params, state }) => {
    const now = new Date().toISOString();
    const run = {
      id: `r${Date.now()}`,
      name: params.name,
      trigger: 'manual',
      status: 'succeeded',
      started_at: now,
      finished_at: now,
      duration_ms: 1840,
      error: null,
    };
    (state.hosting.runs[params.name] ||= []).unshift(run);
    find(state.hosting.jobs, params.name).last_run = run;
    return [202, { data: run }];
  },
  [`PATCH ${H}/jobs/scheduled/:name`]: ({ params, body, state }) => {
    const change = { ...body };
    delete change.env;
    const job = find(state.hosting.jobs, params.name);
    if (change.schedule && !/^(rate|cron)\(.+\)$/.test(change.schedule))
      throw refuse(400, 'VALIDATION_ERROR', 'That schedule is not one we can read.');
    Object.assign(
      job,
      change,
      change.schedule ? { schedule_text: change.schedule === 'rate(1 hour)' ? 'Every hour' : change.schedule } : {},
    );
    return { data: job };
  },
  [`DELETE ${H}/jobs/scheduled/:name`]: ({ params, state }) => {
    state.hosting.jobs = state.hosting.jobs.filter((j) => j.name !== params.name);
    return { data: { removed: true } };
  },
  [`GET ${H}/jobs/background`]: ({ query }) =>
    page(
      data.BACKGROUND.filter((j) => !query.status || j.status === query.status),
      query,
    ),
  [`GET ${E}/env-vars`]: ({ params, state }) => {
    const rows = varsOf(state, params.env);
    // (one group per part once the environment runs more than the product's own)
    const parts = state.hosting.components.filter((c) => c.placements[params.env]);
    return {
      data: {
        env: params.env,
        vars: rows.filter((v) => v.component_id === '327'),
        managed_keys: ['APP_ENV', 'APP_URL', 'DATABASE_URL'],
        components:
          parts.length > 1
            ? parts.map(({ id, name, kind }) => ({ id, name, kind, vars: rows.filter((v) => v.component_id === id) }))
            : null,
      },
    };
  },
  [`PUT ${E}/env-vars/:key`]: ({ params, body, state }) => {
    const rows = varsOf(state, params.env);
    const part = body.component ? state.hosting.components.find((c) => c.name === body.component) : null;
    if (body.component && !part) throw refuse(404, 'NOT_FOUND', `Component ${body.component} not found`);
    const component_id = part?.id || '327';
    const at = rows.findIndex((v) => v.key === params.key && v.component_id === component_id);
    // (the four fields of a part's variable are kept only when the part is named)
    const more = part
      ? {
          source: body.source || 'literal',
          reference: body.reference || null,
          required: Boolean(body.required),
          description: body.description || rows[at]?.description || null,
          generated: body.source === 'generated' ? 'pending' : null,
        }
      : {};
    const row = data.variable(params.key, body.is_secret ? null : body.value, { is_secret: body.is_secret, component_id, ...more });
    if (at < 0) rows.push(row);
    else rows[at] = row;
    return { data: { var: row, deployment: deployment(state, envOf(state, params.env), { trigger: 'env_vars' }) } };
  },
  [`DELETE ${E}/env-vars/:key`]: ({ params, query, state }) => {
    const id = state.hosting.components.find((c) => c.name === query.component)?.id || '327';
    state.hosting.vars[params.env] = varsOf(state, params.env).filter((v) => v.key !== params.key || v.component_id !== id);
    return { data: { removed: params.key, deployment: null } };
  },
  [`GET ${H}/saved-keys`]: ({ state }) => ({
    data: state.hosting.keys,
    page: { total: state.hosting.keys.length },
    meta: { product_name: 'Harbor Cafe' },
  }),
  [`POST ${H}/saved-keys/:key/replace`]: ({ params }) => ({
    data: { card: { id: 'box-1', kind: 'secret_request', var_name: params.key }, already_open: false },
  }),
  [`DELETE ${H}/saved-keys/:key`]: ({ params, state }) => {
    state.hosting.keys = state.hosting.keys.filter((k) => k.key !== params.key);
    return { data: { removed: true, sites: [] } };
  },
  'POST /secret-requests/:id/save': ({ state }) => {
    state.hosting.keys[0].saved_at = new Date().toISOString();
    return { data: { card: { id: 'box-1', status: 'saved', masked: '••••' }, resumed: false } };
  },
  'POST /secret-requests/:id/cancel': () => ({ data: { card: { id: 'box-1', status: 'cancelled' } } }),

  // ── the architecture ────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${H}/architecture`]: ({ state }) => ({ data: data.architecture(state) }),
  [`POST ${H}/architecture/components`]: ({ body, state }) => {
    const row = data.component(String(330 + state.hosting.components.length), body.name, body.kind, {
      port: Number(body.port) || null,
      placements: {},
    });
    state.hosting.components.push(row);
    return [201, { data: row }];
  },
  [`PATCH ${H}/architecture/components/:id/placement`]: ({ params, body, state }) => {
    const { env, ...place } = body;
    const row = find(state.hosting.components, params.id);
    row.placements[env] = { status: 'running', health: 'unknown', ...row.placements[env], ...place };
    return { data: row };
  },
  [`POST ${H}/architecture/components/:id/deploy`]: () => [202, { data: { deployment_id: '5107' } }],
  [`POST ${H}/architecture/databases`]: ({ body, state }) => {
    const row = { id: String(60 + state.hosting.databases.length), ...body, version: '16' };
    state.hosting.databases.push(row);
    return [201, { data: row }];
  },
  [`PATCH ${H}/databases/:id`]: ({ params, body, state }) => ({ data: Object.assign(find(state.hosting.databases, params.id), body) }),
  [`POST ${H}/databases/:id/import`]: ({ params, state }) => {
    find(state.hosting.databases, params.id).last_import_status = 'running';
    return [202, { data: { job_id: 'j1' } }];
  },
  [`POST ${H}/repositories`]: ({ body, state }) => {
    const row = {
      id: String(80 + state.hosting.repos.length),
      full_name: body.repo,
      is_primary: false,
      dev_branch: body.dev_branch,
      production_branch: body.production_branch,
    };
    state.hosting.repos.push(row);
    return [201, { data: row }];
  },
  [`DELETE ${H}/repositories/:id`]: ({ params, state }) => {
    state.hosting.repos = state.hosting.repos.filter((r) => r.id !== params.id);
    return { data: { deleted: true } };
  },

  // ── the database ────────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${E}/database/tables`]: () => ({ data: { schema: 'harbor_cafe', tables: data.TABLES } }),
  [`GET ${E}/database/tables/:table`]: ({ params }) => ({
    data: {
      table: params.table,
      columns: params.table === 'bookings' ? [...data.COLUMNS, data.EMAIL_COLUMN] : data.COLUMNS,
      primaryKey: ['id'],
    },
  }),
  [`GET ${E}/database/tables/:table/rows`]: ({ params, query }) => {
    // bookings holds a column stored encrypted; a viewer reads it as stored (db-viewer.js: encrypted { columns, readable })
    const sealed = params.table === 'bookings';
    const rows = sealed ? data.orders().map((r) => ({ ...r, email: `enc:v1:${r.id.toString(16).padStart(6, '0')}` })) : data.orders();
    if (query.orderBy)
      rows.sort((a, b) => String(a[query.orderBy]).localeCompare(String(b[query.orderBy])) * (query.desc === 'true' ? -1 : 1));
    return {
      data: {
        rows: rows.slice(Number(query.offset) || 0, (Number(query.offset) || 0) + 50),
        total: rows.length,
        limit: 50,
        offset: Number(query.offset) || 0,
        ...(sealed ? { encrypted: { columns: ['email'], readable: false } } : {}),
      },
    };
  },
  [`GET ${E}/database/export`]: () => ({
    data: { can_export: true, formats: ['csv', 'json'], max_rows: 100000, max_mb: 50, timeout_seconds: 20 },
  }),
  [`GET ${E}/database/tables/:table/export`]: ({ params, query }) =>
    file(query.format === 'csv' ? 'text/csv' : 'application/json', `${params.table}.${query.format}`, 'id,item\n1,Flat white'),
  [`POST ${E}/database/query/export`]: ({ params, body }) => {
    if (!/^\s*(select|with)\b/i.test(body.sql)) throw refuse(400, 'QUERY_REFUSED', 'Only a statement that reads can be run here.');
    const rows = data.orders();
    return body.format === 'json'
      ? file('application/json', `query-${params.env}.json`, JSON.stringify(rows))
      : file('text/csv', `query-${params.env}.csv`, ['id,item', ...rows.map((r) => `${r.id},${r.item}`)].join('\n'));
  },
  [`POST ${E}/database/query`]: ({ body }) => {
    if (!/^\s*(select|with)\b/i.test(body.sql)) throw refuse(400, 'QUERY_REFUSED', 'Only a statement that reads can be run here.');
    return {
      data: {
        columns: ['item', 'sold'],
        rows: [
          { item: 'Flat white', sold: 41 },
          { item: 'Cinnamon bun', sold: 26 },
        ],
        rowCount: 2,
        truncated: false,
        durationMs: 12,
      },
    };
  },
  [`GET ${H}/backups`]: ({ query, state }) => ({
    data: { ...data.BACKUPS, env: query.env, backups: state.hosting.backups, restores: state.hosting.restores },
  }),
  [`POST ${H}/backups`]: ({ state }) => {
    const row = {
      id: `m-${state.hosting.backups.length}`,
      taken_at: new Date().toISOString(),
      size_bytes: 31085140,
      status: 'completed',
      source: 'manual',
      message: null,
    };
    state.hosting.backups.unshift(row);
    return [202, { data: row }];
  },
  [`POST ${H}/backups/restore`]: ({ body, state }) => {
    if (body.confirm_name !== 'Harbor Cafe') throw refuse(400, 'CONFIRM_NAME', 'The name does not match.');
    state.hosting.restores = [
      {
        status: 'running',
        step: 'safety_backup',
        backup_taken_at: find(state.hosting.backups, body.backup_id).taken_at,
        started_at: new Date().toISOString(),
      },
    ];
    return [202, { data: state.hosting.restores[0] }];
  },
  [`GET ${A}/database-tools`]: ({ state }) => ({
    data: { ...data.TOOLS, access: data.TOOLS.access_choices.find((c) => c.access === state.hosting.reads) },
  }),
  [`PUT ${A}/database-tools/access`]: ({ body, state }) => {
    state.hosting.reads = body.access;
    return { data: { access: body.access } };
  },
  [`GET ${A}/database-tools/advisor`]: ({ state }) => ({ data: state.hosting.advice }),
  [`POST ${A}/database-tools/advisor`]: ({ state }) => {
    state.hosting.advice = data.advice();
    return [201, { data: state.hosting.advice }];
  },
  [`GET ${A}/database-tools/queries`]: () => ({ data: data.ASKED, page: { limit: 20, has_more: false, next_cursor: null } }),
  [`GET ${A}/database-tools/storage`]: ({ query }) => ({ data: data.storage(query) }),

  // ── domains ─────────────────────────────────────────────────────────────────────────────────────────────────
  [`GET ${D}`]: ({ state }) => ({
    data: state.hosting.domains,
    meta: { ...data.DOMAIN_META, total: state.hosting.domains.length, redirect_to_primary: state.hosting.redirect },
  }),
  [`POST ${D}`]: ({ body, state }) => {
    limitHit(state, 'own_domain'); // (an own domain is not on the free plan)
    if (state.hosting.domains.some((d) => d.domain === body.domain)) throw refuse(409, 'DOMAIN_TAKEN', 'Domain already registered');
    const row = data.domain(String(40 + state.hosting.domains.length), body.domain, { dns_mode: body.dns_mode });
    state.hosting.domains.push(row);
    return [201, { data: row, meta: { created: true, dev_row: body.with_dev ? { domain: `dev.${body.domain}` } : null, dev_error: null } }];
  },
  [`POST ${D}/:id/verify`]: ({ params, state }) => {
    const row = find(state.hosting.domains, params.id);
    Object.assign(row, { last_checked_at: new Date().toISOString() });
    return { data: row };
  },
  [`DELETE ${D}/:id`]: ({ params, state }) => {
    state.hosting.domains = state.hosting.domains.filter((d) => d.id !== params.id);
    return { data: { id: params.id, archived: true } };
  },
  [`GET ${D}/:id/dns`]: ({ state }) => ({ data: state.hosting.dns }),
  [`PUT ${D}/:id/dns`]: ({ body, state }) => {
    state.hosting.dns = [...state.hosting.dns.filter((r) => r.name !== body.name || r.type !== body.type), { ...body, editable: true }];
    return { data: state.hosting.dns };
  },
  [`DELETE ${D}/:id/dns`]: ({ body, state }) => {
    state.hosting.dns = state.hosting.dns.filter((r) => r.name !== body.name || r.type !== body.type);
    return { data: state.hosting.dns };
  },
  [`GET ${D}/names`]: ({ state }) => ({
    data: data.names(state.hosting.names),
    meta: { default_hostname: 'harbor-cafe.orkosi.app', max_owner_names: 5 },
  }),
  [`POST ${D}/names`]: ({ body, state }) => {
    state.hosting.names.push(body.name);
    return [201, { data: { hostnames: [`${body.name}.orkosi.app`] } }];
  },
  [`DELETE ${D}/names/:name`]: ({ params, state }) => {
    state.hosting.names = state.hosting.names.filter((n) => n !== params.name);
    return { data: { deleted: true } };
  },
  'POST /domains/:id/primary': ({ params, state }) => {
    for (const d of state.hosting.domains) d.is_primary = d.id === params.id;
    return { data: find(state.hosting.domains, params.id), meta: { primary: true, redeploying: true } };
  },
  'PUT /domains/:id/redirect': ({ body, state }) => ({ data: { enabled: (state.hosting.redirect = body.enabled) } }),
  // (GET /domain-purchases, the list, is answered by email.mjs)
  'GET /domain-purchases/entitlement': () => ({ data: data.MAY_BUY }),
  'POST /domain-purchases/search': ({ body }) => ({ data: data.found(body.query) }),
  'POST /domain-purchases/quote': ({ body }) => ({ data: { domain: body.domain, price_cents: 1450, sellable: true } }),
  'POST /domain-purchases': ({ body }) => [
    201,
    { data: { id: 9, domain: body.domain, status: 'registering', app_id: body.app_id, auto_renew: body.auto_renew, dns_ready: false } },
  ],
  'POST /domain-purchases/:id/connect': ({ params, body }) => ({ data: { id: Number(params.id), app_id: body.app_id } }),
  'PATCH /domain-purchases/:id': ({ body }) => ({ data: body }),
  'POST /domain-purchases/:id/transfer-code': () => ({ data: { domain: 'harborcoffee.example', auth_code: 'invented-code' } }),
  'GET /domain-purchases/:id/dns': ({ state }) => ({ data: state.hosting.dns }),
  'GET /domain-store': () => ({
    data: data.STOCK,
    meta: { price: data.STOCK[0].price, total: data.STOCK.length },
    page: { total: data.STOCK.length },
  }),
  'GET /domain-store/access': () => ({ data: { allowed: true, code: null, reason: null } }),
  'POST /domain-store/:domain/buy': ({ params, body }) => [
    201,
    { data: { id: 10, domain: params.domain, status: 'registered', app_id: body.app_id } },
  ],
  'GET /domain-transfers/entitlement': () => ({ data: { allowed: true, code: null, reason: null, can_cancel: false } }),
  'GET /domain-transfers': ({ state }) => ({ data: state.hosting.transfers, page: { total: state.hosting.transfers.length } }),
  'POST /domain-transfers/check': ({ body }) => ({ data: data.transferCheck(body.domain) }),
  'POST /domain-transfers': ({ body, state }) => {
    const row = data.transfer(body.domain);
    state.hosting.transfers.unshift(row);
    return [201, { data: row }];
  },

  // ── machines and databases the workspace rents ──────────────────────────────────────────────────────────────
  'GET /customer-infra/catalog': () => ({ data: { plans: data.PLANS, regions: ['eu-west-1'], provider: 'aws', simulated: false } }),
  'GET /customer-infra/resources': ({ state }) => page(state.hosting.rented),
  'GET /customer-infra/environments': () => ({
    data: [{ id: '501', env: 'prod', customer_app_id: '53', app_name: 'Harbor Cafe', app_slug: 'harbor-cafe' }],
  }),
  'POST /customer-infra/resources': ({ body, state }) => {
    const plan = data.PLANS.find((p) => p.key === body.plan_key);
    const row = data.rented('0b6e0000-0000-4000-8000-00000000000c', body.kind, body.name, plan, {
      status: 'provisioning',
      access: {},
      has_credentials: false,
    });
    state.hosting.rented.push(row);
    return [201, { data: row }];
  },
  'POST /customer-infra/resources/:id/actions': ({ params, body, state }) => {
    const row = find(state.hosting.rented, params.id);
    if (body.action === 'resize') {
      const plan = data.PLANS.find((p) => p.key === body.plan_key);
      Object.assign(row, { plan_key: plan.key, plan_label: plan.label, price_cents_per_day: plan.price_cents_per_day });
    } else row.status = body.action === 'stop' ? 'stopped' : 'running';
    return { data: row };
  },
  'DELETE /customer-infra/resources/:id': ({ params, state }) => {
    state.hosting.rented = state.hosting.rented.filter((r) => r.id !== params.id);
    return { data: { deleted: true } };
  },
  'POST /customer-infra/resources/:id/credentials': () => ({
    data: { username: 'harbor', password: 'invented', connection_url: 'postgres://harbor:invented@db.harbor.test:5432/app' },
  }),
  'POST /customer-infra/resources/:id/host': ({ params, body, state }) => ({
    data: Object.assign(find(state.hosting.rented, params.id), { hosts_environment_id: String(body.environment_id) }),
  }),
  'DELETE /customer-infra/resources/:id/host': ({ params, state }) => ({
    data: Object.assign(find(state.hosting.rented, params.id), { hosts_environment_id: null }),
  }),
  'GET /customer-infra/resources/:id/console': ({ params, state }) => ({
    data: {
      prompt: find(state.hosting.rented, params.id).kind === 'database' ? 'app=> ' : 'ubuntu@web-1:~$ ',
      banner: 'Connected. What you run here is recorded.',
      history: state.hosting.ran,
    },
  }),
  'POST /customer-infra/resources/:id/console/exec': ({ body, state }) => {
    state.hosting.ran.unshift({
      id: String(state.hosting.ran.length + 1),
      created_at: new Date().toISOString(),
      actor_email: 'ana@harbor.test',
      via: 'app',
      text: body.command,
      ok: true,
    });
    return { data: { stdout: 'Linux web-1 6.8.0 aarch64 GNU/Linux\n', stderr: '', exit_code: 0, ms: 40 } };
  },
  'POST /customer-infra/resources/:id/console/sql': ({ body }) =>
    /select/i.test(body.sql)
      ? { data: { columns: ['version'], rows: [['PostgreSQL 16.4']], row_count: 1, command: 'SELECT', error: null, ms: 8 } }
      : { data: { columns: [], rows: [], error: 'syntax error at or near "' + body.sql + '"', ms: 3 } },
};
