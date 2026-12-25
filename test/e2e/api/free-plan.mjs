/**
 * api/free-plan.mjs — the free plan as the server answers it: the limits answer (GET /billing/plan-limits) and
 * the refusal every route gives at a limit of the plan with the limit named in `details[0]`: most in the platform's
 * envelope, the doors of a product and of a domain in their own flat body (`flat` on the row), as the service
 * answers. The figures and sentences here stand for the rows of the real price list; the app reads them and holds
 * none of its own.
 *
 * `state.fp` is a run's switch:
 *   on       the workspace is on the free plan (else on Starter: the same route answers the limits lifted)
 *   open     a new account may start on the free plan (GET /pricing `meta.free_plan.open`)
 *   absent   an older server: the route does not exist (404), so nothing of the free plan is drawn
 *   reached  the limits that are met, by key (`{ credits: true }`); a limit with figure 0 is always met
 *   silent   the limits whose refusal names no button (`action` null), by key
 *
 * `limitHit(state, key)` is called by the route a limit guards (a new task, a social link, an agent, a domain, a
 * clip, a new product) and throws the refusal when the free plan has met that limit.
 */
import { refuse } from './index.mjs';

export const seed = () => ({
  fp: {
    on: false,
    open: false,
    absent: false,
    reached: {},
    silent: [],
    used: { chat_messages: 12, social_accounts: 1, hosting_requests: 3200 },
  },
});

const LIFT = { slug: 'starter', name: 'Starter' };
const ACTION = { kind: 'upgrade', label: 'See the Starter plan', url: '/app/billing?tab=plans', plan: 'starter', plan_name: 'Starter' };

/** Midnight UTC after now, and the first of next month UTC. */
const nextDay = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
};
const nextMonth = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
};

/** The limits of the free plan, in the order the server serves them. */
const ROWS = [
  {
    key: 'chat_messages',
    label: 'Chat messages today',
    unit: 'messages',
    period: 'day',
    figure: 50,
    code: 'CHAT_DAILY_LIMIT',
    status: 429,
    resets: nextDay,
    message:
      'You have sent the 50 chat messages your plan has for today. The count starts again at 00:00 UTC. The Starter plan has no daily count.',
  },
  {
    key: 'credits',
    label: 'Credits',
    unit: 'credits',
    period: 'month',
    figure: 150,
    balance: 212,
    code: 'INSUFFICIENT_CREDITS',
    status: 402,
    resets: nextMonth,
    message: 'Your credits are used up. 150 more arrive on the first of the month. The Starter plan brings 2,000 credits every month.',
  },
  {
    key: 'products',
    label: 'Products',
    unit: 'products',
    figure: 1,
    code: 'PLAN_PRODUCT_LIMIT',
    status: 402,
    flat: true,
    message: 'Your plan has one product, and it is started. The Starter plan lets you start more.',
  },
  {
    key: 'hosting_requests',
    label: 'Requests to your site',
    unit: 'requests',
    period: 'month',
    figure: 10000,
    code: 'HOSTING_REQUESTS_LIMIT',
    status: 403,
    resets: nextMonth,
    message: 'Your site answered the 10,000 requests your plan has this month and is paused until the first. The Starter plan has no cap.',
  },
  {
    key: 'social_accounts',
    label: 'Social accounts',
    unit: 'accounts',
    figure: 2,
    code: 'SOCIAL_ACCOUNTS_LIMIT',
    status: 403,
    message: 'Your plan connects 2 social accounts, and they are connected. The Starter plan lets you connect more.',
  },
  {
    key: 'ai_employees',
    label: 'AI employees',
    unit: 'employees',
    figure: 1,
    code: 'AI_EMPLOYEES_LIMIT',
    status: 403,
    message: 'Your plan has one AI employee, and it is at work. The Starter plan lets you add more.',
  },
  {
    key: 'own_domain',
    label: 'Your own domain',
    unit: 'domains',
    figure: 0,
    code: 'PLAN_CUSTOM_DOMAINS_LIMIT',
    status: 403,
    flat: true,
    message: 'Your own domain is not on your plan: your site lives on its orkosi.app address. The Starter plan connects one.',
  },
  {
    key: 'video',
    label: 'Video',
    unit: 'clips',
    figure: 0,
    code: 'OPTION_NOT_IN_PLAN',
    status: 403,
    message: 'Video is not on your plan. The Starter plan makes clips.',
  },
  { key: 'ai_models', label: 'AI models', unit: 'models', figure: 2, value_label: 'DeepSeek only' },
];

const fp = (state) => state.fp || seed().fp;
const isMet = (state, row) => row.figure === 0 || Boolean(fp(state).reached[row.key]);
const usedOf = (state, row) => {
  if (row.key === 'credits') return null;
  if (row.figure === 0) return null;
  return isMet(state, row) ? row.figure : (fp(state).used[row.key] ?? 0);
};
const actionOf = (state, row) => (fp(state).silent.includes(row.key) ? null : ACTION);

function freeLimit(state, row) {
  const used = usedOf(state, row);
  const met = isMet(state, row);
  const remaining = row.key === 'credits' ? (met ? 0 : row.balance) : row.figure === 0 ? null : row.figure - used;
  const value_label =
    row.value_label ??
    (row.figure === 0
      ? 'Not on your plan'
      : row.key === 'credits'
        ? `${remaining.toLocaleString('en-GB')} left`
        : `${used.toLocaleString('en-GB')} of ${row.figure.toLocaleString('en-GB')}`);
  return {
    key: row.key,
    label: row.label,
    unit: row.unit,
    period: row.period || null,
    figure: row.figure,
    used,
    remaining,
    reached: row.code ? met : false,
    resets_at: row.resets ? row.resets() : null,
    value_label,
    refusal: row.code ? { code: row.code, message: row.message, action: actionOf(state, row) } : null,
  };
}

const paidLimit = (row) => ({
  key: row.key,
  label: row.label,
  unit: row.unit,
  period: row.period || null,
  figure: null,
  used: null,
  remaining: null,
  reached: false,
  resets_at: null,
  value_label: row.key === 'ai_models' ? 'Every model' : 'No limit',
  refusal: null,
});

/** The limits answer of the workspace as it stands now. */
export function limitsAnswer(state) {
  const on = fp(state).on;
  return {
    data: {
      plan: on
        ? { slug: 'free', name: 'Free forever', free: true, lifted_by: LIFT }
        : { slug: 'starter', name: 'Starter', free: false, lifted_by: null },
      limits: ROWS.map((row) => (on ? freeLimit(state, row) : paidLimit(row))),
    },
  };
}

/** Throws the refusal of `key` when the workspace is on the free plan and that limit is met. */
export function limitHit(state, key) {
  if (!fp(state).on) return;
  const row = ROWS.find((r) => r.key === key);
  if (!row?.code || !isMet(state, row)) return;
  // (an older server refuses in its old shape: the words and the code, nothing beside them)
  if (fp(state).absent) throw refuse(row.status, row.code, row.message);
  const limit = freeLimit(state, row);
  const details = [{ limit: key, figure: limit.figure, used: limit.used, resets_at: limit.resets_at, action: actionOf(state, row) }];
  // the doors of a product and of a domain refuse in their own flat body, as the service does: the sentence in
  // `error`, the figures beside it (`limit` is a NUMBER there, not the key), and the list in `details`
  if (row.flat) {
    const body = {
      error: row.message,
      code: row.code,
      plan: 'free',
      limit: limit.figure,
      ...(key === 'products' ? { count: limit.used } : { used: limit.used, upgrade_url: ACTION.url }),
      upgrade_to: LIFT.slug,
      upgrade_name: LIFT.name,
      details,
    };
    throw Object.assign(new Error(row.message), { status: row.status, code: row.code, body });
  }
  throw refuse(row.status, row.code, row.message, details);
}

export const routes = {
  'GET /billing/plan-limits': ({ state }) => {
    if (fp(state).absent) throw refuse(404, 'NOT_FOUND', 'Orkosi has nothing at that place.');
    return limitsAnswer(state);
  },
};
