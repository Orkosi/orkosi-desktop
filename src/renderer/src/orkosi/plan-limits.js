/**
 * plan-limits.js — what the app works out from the limits answer (GET /billing/plan-limits) and the price list
 * (GET /pricing) about the plan in force: the two meters of the frame, the rows of Billing and the Overview, the
 * wall a refusal opens and the words a new account is told. Every figure, sentence, plan name and button label is
 * the server's; the app adds only the title of a wall when the answer names none, and the words of a meter when
 * the answer carries no `value_label`. No React: use-plan-limits.js reads the route, Wall.jsx draws the wall.
 *
 * The limits answer: `{ data: { plan: { slug, name, free, lifted_by }, limits: [ { key, label, unit, period,
 * figure, used, remaining, reached, resets_at, value_label, refusal: { code, message, action } } ] } }`.
 * `figure` null is no limit, 0 is not on the plan. A server without the route, or with another shape, gives null
 * here and nothing of the free plan is drawn: the app stays as it was.
 *
 * A refusal at a limit: `{ error: { code, message, details: [ { limit, figure, used, resets_at, action } ] } }`.
 * `details[0].limit` is the one signal (a code alone opens no wall); `action` null is a wall without a button.
 */

export const LIMITS_PATH = '/billing/plan-limits';

/** The two limits that change within a day, kept in sight on every screen of a free workspace. */
export const FRAME_KEYS = ['chat_messages', 'credits'];

/** The title of a wall when the limits answer has no label for its limit (a plain name, never a figure). */
const TITLES = {
  chat_messages: 'Chat messages today',
  credits: 'Credits',
  products: 'Products',
  hosting_requests: 'Requests to your site',
  social_accounts: 'Social accounts',
  ai_employees: 'AI employees',
  own_domain: 'Your own domain',
  video: 'Video',
  ai_models: 'AI models',
  free_day_stop: 'Free use today',
};

const num = (v) => {
  if (typeof v === 'string' && v.trim()) v = Number(v);
  return Number.isFinite(v) ? v : null;
};
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
const wordsOf = (key) => {
  const s = String(key || '').replace(/[_-]+/g, ' ');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
};

/** A button of a wall as the server names it, or null when there is none to press. */
export function actionOf(action) {
  if (!action || typeof action !== 'object') return null;
  const label = str(action.label);
  if (!label) return null;
  return {
    kind: str(action.kind) || 'upgrade',
    label,
    url: str(action.url) || null,
    plan: str(action.plan) || null,
    plan_name: str(action.plan_name) || null,
  };
}

function limitFrom(l) {
  const figure = num(l.figure);
  const used = num(l.used);
  const remaining = num(l.remaining) ?? (figure !== null && used !== null ? Math.max(0, figure - used) : null);
  const reached =
    typeof l.reached === 'boolean'
      ? l.reached
      : figure === 0 || (figure !== null && used !== null && used >= figure) || (figure !== null && remaining !== null && remaining <= 0);
  const refusal = l.refusal && typeof l.refusal === 'object' ? l.refusal : null;
  return {
    key: l.key,
    label: str(l.label) || wordsOf(l.key),
    unit: str(l.unit) || null,
    period: str(l.period) || null,
    figure,
    used,
    remaining,
    reached,
    resets_at: str(l.resets_at) || null,
    value_label: str(l.value_label),
    refusal: refusal ? { code: str(refusal.code) || null, message: str(refusal.message), action: actionOf(refusal.action) } : null,
  };
}

/**
 * The limits answer as the screens read it, or null when the server has no such answer (an older server, a 404
 * read as a body, another shape). Only an answer with a plan and a list of limits counts.
 */
export function limitsAnswer(body) {
  const data = body && typeof body === 'object' && !Array.isArray(body) && body.data !== undefined ? body.data : body;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (!Array.isArray(data.limits) || !data.plan || typeof data.plan !== 'object') return null;
  const lifted = data.plan.lifted_by && typeof data.plan.lifted_by === 'object' ? data.plan.lifted_by : null;
  return {
    plan: {
      slug: str(data.plan.slug) || null,
      name: str(data.plan.name) || wordsOf(data.plan.slug) || 'Your plan',
      free: data.plan.free === true,
      lifted_by: lifted ? { slug: str(lifted.slug) || null, name: str(lifted.name) || wordsOf(lifted.slug) } : null,
    },
    limits: data.limits.filter((l) => l && typeof l === 'object' && str(l.key)).map(limitFrom),
  };
}

/** Whether the workspace is on the plan that costs nothing. */
export const isFree = (answer) => answer?.plan?.free === true;

/** One limit of the answer by its key, or null. */
export const limitOf = (answer, key) => answer?.limits?.find((l) => l.key === key) || null;

/** How much of a limit is used, 0 to 1; null when the limit has no figure to measure against. */
export function shareOf(limit) {
  if (!limit || limit.figure === null || limit.figure <= 0) return null;
  const used = limit.used ?? (limit.remaining === null ? null : limit.figure - limit.remaining);
  // (more left than the figure, a balance above the month's credits: there is no share of it to draw)
  if (used === null || used < 0) return null;
  return Math.min(1, used / limit.figure);
}

/** The tone a meter is drawn in: bad when the limit is reached, warn near the end, nothing before. */
export function meterTone(limit) {
  if (!limit) return null;
  if (limit.reached) return 'bad';
  const share = shareOf(limit);
  if (share !== null && share >= 0.8) return 'warn';
  return null;
}

/** The words of a meter: the server's `value_label`; without one, the figures it gave, as plainly as they can be said. */
export function meterWords(limit) {
  if (!limit) return '';
  if (limit.value_label) return limit.value_label;
  if (limit.figure === null) return 'No limit';
  if (limit.figure === 0) return 'Not on your plan';
  if (limit.remaining !== null) return `${limit.remaining.toLocaleString()} of ${limit.figure.toLocaleString()} left`;
  if (limit.used !== null) return `${limit.used.toLocaleString()} of ${limit.figure.toLocaleString()}`;
  return limit.figure.toLocaleString();
}

/** The wall of a limit the answer says is reached: its title, the server's sentence and button; null without a sentence. */
export function wallFromLimit(limit) {
  if (!limit?.refusal?.message) return null;
  return {
    limit: limit.key,
    title: limit.label || TITLES[limit.key] || 'Your plan stops here',
    message: limit.refusal.message,
    action: limit.refusal.action,
    resetsAt: limit.resets_at,
    code: limit.refusal.code,
  };
}

/**
 * The meters of the frame: the chat messages and the credits of a free workspace, in the answer's own order.
 * A paid plan has no daily count, so it shows none. `[]` without an answer.
 */
export function frameMeters(answer) {
  if (!isFree(answer)) return [];
  return answer.limits
    .filter((l) => FRAME_KEYS.includes(l.key))
    .map((l) => ({ key: l.key, label: l.label, words: meterWords(l), tone: meterTone(l), reached: l.reached, limit: l }));
}

/** Every limit of the answer as a row of Billing: its label, words, share for a meter, tone, and its wall when reached. */
export function limitRows(answer) {
  if (!answer) return [];
  return answer.limits.map((l) => ({
    key: l.key,
    label: l.label,
    words: meterWords(l),
    share: shareOf(l),
    tone: meterTone(l),
    reached: l.reached,
    resetsAt: l.resets_at,
    wall: l.reached ? wallFromLimit(l) : null,
    limit: l,
  }));
}

/**
 * The detail of a refusal that names the limit. Two shapes reach the app: the envelope's `details` is the list
 * itself; a flat body (an older door with its sentence in `error` and its figures beside it, `limit: 1`, `count`,
 * `upgrade_to`, and the list in its own `details`) reaches the app as one object with that list inside it.
 * @param {unknown} details
 * @returns {Record<string, any>|null}
 */
function detailOf(details) {
  if (Array.isArray(details)) {
    const first = details[0];
    return first && typeof first === 'object' && !Array.isArray(first) ? first : null;
  }
  if (!details || typeof details !== 'object') return null;
  if (Array.isArray(/** @type {any} */ (details).details)) return detailOf(/** @type {any} */ (details).details);
  return /** @type {Record<string, any>} */ (details);
}

/**
 * The wall a refusal opens, or null when the refusal is not about a limit of the plan. `error.details[0].limit` is
 * the one signal: the server says which limit stopped the action, the app never works it out from a code or a
 * status. A refusal without it (an older server, a paid plan's credits, any other refusal) stays what it was: a
 * toast, or the form's own note. The limits answer, when there is one, lends the wall its label, button and date.
 * @param {{ message?: string, code?: string|null, status?: number|null, details?: unknown }} error
 * @param {ReturnType<typeof limitsAnswer>|null|undefined} [answer]
 */
export function wallOf(error, answer = null) {
  if (!error || typeof error !== 'object') return null;
  const d = detailOf(error.details);
  // (the key is a word; a figure in that place, the flat body's own `limit: 1`, is a figure and never a key)
  const key = str(d?.limit) || null;
  if (!key) return null;
  const known = limitOf(answer, key);
  const action = d && 'action' in d ? actionOf(d.action) : (known?.refusal?.action ?? null);
  const message = str(error.message) || known?.refusal?.message || '';
  if (!message) return null;
  return {
    limit: key,
    title: known?.label || TITLES[key] || 'Your plan stops here',
    message,
    action,
    resetsAt: str(d?.resets_at) || known?.resets_at || null,
    code: str(error.code) || null,
  };
}

/** The address a wall's button opens, on the stage's own website; null when there is nothing to open. */
export function hrefOf(action, origin) {
  if (!action?.url) return null;
  if (/^https:\/\//i.test(action.url)) return action.url;
  if (action.url.startsWith('/')) return `${String(origin || '').replace(/\/$/, '')}${action.url}`;
  return null;
}

/** After "look again": the limit is lifted when the server no longer says it is reached, or the plan is no longer free. */
export function lifted(answer, key) {
  if (!answer) return false;
  if (!isFree(answer)) return true;
  const limit = limitOf(answer, key);
  return Boolean(limit) && !limit.reached;
}

/**
 * What a new account is told, from the price list: the free plan's row when the list says the plan is open to a
 * new person (`meta.free_plan.open`), else null and nothing is said. The row is the one billed as `free` (before
 * the plan's own row: the `trial` row at no price), by the server's words.
 */
export function freeOffer(body) {
  if (body?.meta?.free_plan?.open !== true) return null;
  const rows = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
  const row =
    rows.find((r) => r && r.billing_model === 'free') ||
    rows.find((r) => r && r.billing_model === 'trial' && num(r.price_cents) === 0) ||
    rows.find((r) => r && num(r.price_cents) === 0 && r.pricing_model !== 'custom');
  // (a row the server did not name is not offered: the app holds no plan name of its own)
  if (!row || !str(row.name)) return null;
  return {
    slug: str(row.slug) || null,
    name: str(row.name),
    price_label: str(row.price_label),
    credits_label: str(row.credits_label),
    features: Array.isArray(row.features) ? row.features.filter((f) => typeof f === 'string' && f.trim()).map((f) => f.trim()) : [],
  };
}
