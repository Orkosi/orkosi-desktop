/**
 * api/analytics-experiments.mjs — the experiments of Harbor Cafe's site: one running on /pricing, a draft, one ended
 * with B kept. Shapes read from backend/routes/customer-apps/experiments.js and backend/lib/site-experiments/
 * (experiments.js, significance.js); the sentences of `results.message` are the service's own templates. The
 * platform switch `site_experiments.enabled` is `state.anExpOn`: off, the list still answers (with
 * `meta.enabled: false`) and only create and start are refused.
 */
import { refuse } from './index.mjs';

const E = '/customer-apps/:id/experiments';
const MIN = 100;
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
const pct = (rate) => `${(rate * 100).toFixed(1)}%`;

const NOT_ENOUGH = `Not enough data yet. Each version needs at least ${MIN} visitors and a few conversions before the difference means anything. Keep it running.`;
const results = (a, b, state, confidence = null) => ({
  state,
  a: { visitors: a[0], conversions: a[1], rate: a[0] ? a[1] / a[0] : 0 },
  b: { visitors: b[0], conversions: b[1], rate: b[0] ? b[1] / b[0] : 0 },
  lift: a[0] && b[0] && a[1] ? Number((((b[1] / b[0] - a[1] / a[0]) / (a[1] / a[0])) * 100).toFixed(1)) : null,
  p_value: confidence === null ? null : Number(((100 - confidence) / 100).toFixed(3)),
  confidence,
  min_visitors: MIN,
  message:
    state === 'not_enough_data'
      ? NOT_ENOUGH
      : state === 'no_difference_yet'
        ? `No real difference yet. B converts ${pct(b[1] / b[0])} of its visitors, A ${pct(a[1] / a[0])}. A gap this size could still be chance (${confidence}% confidence, 95% needed). Keep it running or keep the version you prefer.`
        : `${state === 'b_better' ? 'B' : 'A'} is doing better. B converts ${pct(b[1] / b[0])} of its visitors, A ${pct(a[1] / a[0])}. The difference is real with ${confidence}% confidence.`,
});
const goal = { goal_id: 1, goal_name: 'Signed up', goal_kind: 'event', goal_event_name: 'signup', goal_page_path: null };
const experiment = (id, name, page_path, changes, status, more = {}) => ({
  id,
  app_id: null,
  name,
  page_path,
  ...goal,
  changes,
  status,
  winner: null,
  started_at: null,
  ended_at: null,
  created_at: ago(20 - id),
  updated_at: ago(1),
  ...more,
});

export const seed = () => ({
  anExpOn: true,
  anExperiments: [
    experiment(12, 'Signed up on /pricing', '/pricing', [{ kind: 'text', find: 'Start free', replace: 'Book a call' }], 'running', {
      started_at: ago(6),
      results: results([61, 4], [58, 6], 'not_enough_data'),
    }),
    experiment(11, 'Hero picture on /', '/', [{ kind: 'image', find: '/images/hero.jpg', replace: '/images/hero-terrace.jpg' }], 'draft', {
      results: results([0, 0], [0, 0], 'not_enough_data'),
    }),
    experiment(9, 'Menu words on /menu', '/menu', [{ kind: 'text', find: 'See the menu', replace: 'What we bake today' }], 'ended', {
      winner: 'b',
      started_at: ago(40),
      ended_at: ago(12),
      results: results([412, 31], [398, 52], 'b_better', 98.7),
    }),
  ],
});

const one = (state, id) => {
  const found = state.anExperiments.find((e) => String(e.id) === String(id));
  if (!found) throw refuse(404, 'NOT_FOUND', 'Experiment not found');
  return found;
};
const closed = (state) => {
  if (!state.anExpOn) throw refuse(403, 'FORBIDDEN', 'Experiments are not switched on for this workspace yet. Ask Orkosi to open them.');
};
const sorted = (rows) =>
  [...rows].sort((a, b) => (b.status === 'running') - (a.status === 'running') || b.created_at.localeCompare(a.created_at));

export const routes = {
  [`GET ${E}`]: ({ state, query }) => {
    const limit = Math.min(100, Number(query.limit || 20));
    const offset = Number(query.offset || 0);
    const rows = sorted(state.anExperiments);
    return {
      data: rows.slice(offset, offset + limit),
      page: { limit, offset, total: rows.length },
      meta: { enabled: state.anExpOn, can_edit: true, min_visitors: MIN, total: rows.length, limit, offset },
    };
  },
  [`POST ${E}`]: ({ state, body }) => {
    if (!body || typeof body.page_path !== 'string' || !body.page_path.startsWith('/'))
      throw refuse(400, 'BAD_REQUEST', 'The page is its path on your site, like / or /pricing');
    if (!Array.isArray(body.changes) || !body.changes.length) throw refuse(400, 'BAD_REQUEST', 'Variant B needs at least one change');
    closed(state);
    const found = (state.anGoals || []).find((g) => String(g.id) === String(body.goal_id));
    if (!found) throw refuse(404, 'NOT_FOUND', 'Pick a goal of this site (Analytics, Goal conversions)');
    const id = Math.max(0, ...state.anExperiments.map((e) => e.id)) + 1;
    const made = experiment(id, body.name || `${found.name} on ${body.page_path}`, body.page_path, body.changes, 'draft', {
      goal_id: found.id,
      goal_name: found.name,
      goal_kind: found.kind,
      goal_event_name: found.event_name,
      goal_page_path: found.page_path,
      created_at: new Date().toISOString(),
      results: results([0, 0], [0, 0], 'not_enough_data'),
    });
    state.anExperiments.push(made);
    return [201, { data: made }];
  },
  [`GET ${E}/:experimentId`]: ({ state, params }) => ({ data: one(state, params.experimentId) }),
  [`POST ${E}/:experimentId/start`]: ({ state, params }) => {
    closed(state);
    const exp = one(state, params.experimentId);
    if (exp.status !== 'draft') throw refuse(409, 'CONFLICT', 'This experiment has already started');
    if (state.anExperiments.some((e) => e.status === 'running'))
      throw refuse(409, 'CONFLICT', 'Another experiment is already running on this site. End it first.');
    Object.assign(exp, { status: 'running', started_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    return { data: exp };
  },
  [`POST ${E}/:experimentId/end`]: ({ state, params, body }) => {
    const exp = one(state, params.experimentId);
    if (body?.keep !== 'a' && body?.keep !== 'b') throw refuse(400, 'BAD_REQUEST', 'Say which version to keep: a or b');
    if (exp.status !== 'running') throw refuse(409, 'CONFLICT', 'Only a running experiment can be ended');
    Object.assign(exp, { status: 'ended', winner: body.keep, ended_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    return { data: exp };
  },
  [`DELETE ${E}/:experimentId`]: ({ state, params }) => {
    const exp = one(state, params.experimentId);
    if (exp.status === 'running') throw refuse(409, 'CONFLICT', 'End the experiment before deleting it');
    state.anExperiments = state.anExperiments.filter((e) => e !== exp);
    return { data: { id: exp.id }, meta: { deleted: true } };
  },
};
