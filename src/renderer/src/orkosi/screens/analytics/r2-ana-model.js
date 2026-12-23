/**
 * r2-ana-model.js — the arithmetic of the Analytics number pages, without React: the headline tiles of Visitors with
 * their change against the period before, the shares of a breakdown, what Stripe's income answer allows beyond its
 * three figures, the groups of a product's subscriptions, the sum of its payments, and where the sign-ups came
 * from. Every figure here is a field the server answered or a plain ratio of two of them; nothing is guessed.
 */

/** A value that was measured (null, undefined and '' were not). */
const has = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/** The change of `now` against `before`, in percent; null when there is nothing to compare against. */
export function changeOf(now, before) {
  if (!has(now) || !has(before) || Number(before) === 0) return null;
  return Math.round(((Number(now) - Number(before)) / Math.abs(Number(before))) * 1000) / 10;
}

const sumOf = (rows, key) => (rows || []).reduce((n, r) => n + (Number(r[key]) || 0), 0);

/**
 * The headline tiles of Visitors: the counts of GET …/insights/traffic, the engagement and every change from
 * GET …/insights/stats/overview?compare=previous (`delta` is the server's own percent per measure). `bad`: for that
 * tile a rise is not good news. Without the overview the tiles are the counts alone.
 */
export function visitorTiles(traffic = {}, overview = null) {
  const delta = overview?.delta || {};
  const totals = overview?.totals || {};
  const d = (key) => (has(delta[key]) ? Number(delta[key]) : null);
  return [
    { key: 'visitors', label: 'Visitors', value: sumOf(traffic.daily, 'visitors'), delta: d('visitors'), kind: 'count' },
    { key: 'pageviews', label: 'Pageviews', value: sumOf(traffic.daily, 'pageviews'), delta: d('pageviews'), kind: 'count' },
    { key: 'sessions', label: 'Sessions', value: Number(traffic.sessions) || 0, delta: d('visits'), kind: 'count' },
    {
      key: 'bounce_rate',
      label: 'Bounce rate',
      value: has(totals.bounce_rate) ? Number(totals.bounce_rate) : null,
      delta: d('bounce_rate'),
      kind: 'percent',
      bad: true,
    },
    {
      key: 'visit_duration',
      label: 'Visit duration',
      value: has(totals.visit_duration) ? Number(totals.visit_duration) : null,
      delta: d('visit_duration'),
      kind: 'duration',
    },
  ];
}

/** The rows of a breakdown with the share each holds of the whole: `[{ value, visitors, share }]`, biggest first. */
export function shares(rows, key = 'visitors') {
  const all = sumOf(rows, key);
  return (rows || [])
    .map((r) => ({ ...r, share: all ? (Number(r[key]) || 0) / all : 0 }))
    .sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0));
}

/** `2026-12` → `2026-11` */
export function monthBefore(month) {
  const [y, m] = String(month).split('-').map(Number);
  if (!y || !m) return null;
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * What Stripe's income answer (lib/stripe/connected-revenue.js) says beyond its three tiles: this month against the
 * month before (the last two entries of `monthly_12m`), the twelve months together, the income each paying customer
 * brings a month (MRR over paying customers), the first payment and whether the oldest months are cut. Null unless
 * the account answered.
 */
export function incomeFacts(income) {
  if (!income || income.status !== 'ok') return null;
  const months = Array.isArray(income.monthly_12m) ? income.monthly_12m : [];
  const last = months[months.length - 1] || null;
  const before = last ? months.find((m) => m.month === monthBefore(last.month)) : null;
  const thisMonth = has(income.month_cents) ? Number(income.month_cents) : last ? Number(last.cents) || 0 : null;
  const lastMonth = before ? Number(before.cents) || 0 : null;
  const customers = has(income.paying_customers) ? Number(income.paying_customers) : null;
  return {
    currency: income.currency || 'usd',
    thisMonth,
    lastMonth,
    change: changeOf(thisMonth, lastMonth),
    total12m: sumOf(months, 'cents'),
    perCustomer: customers > 0 && has(income.mrr_cents) ? Math.round(Number(income.mrr_cents) / customers) : null,
    firstPaymentAt: income.first_payment_at || null,
    truncated: income.truncated === true,
  };
}

/**
 * The product's subscriptions (GET …/seller-payments/subscriptions) in three groups: running, begun in the last
 * `days` (new), and ending when the paid period ends (lost soon). A row without `started_at` cannot be called new
 * and is counted in `unknownStart`.
 */
export function subscriptionGroups(rows, { days = 30, now = Date.now() } = {}) {
  const since = Number(now) - days * 86400000;
  const all = Array.isArray(rows) ? rows : [];
  const running = all.filter((s) => ['active', 'trialing', 'past_due'].includes(String(s.status)));
  const ending = all.filter((s) => s.cancel_at_period_end === true);
  const fresh = all.filter((s) => s.started_at && new Date(s.started_at).getTime() >= since);
  return {
    running,
    ending,
    fresh,
    unknownStart: all.filter((s) => !s.started_at).length,
    mrr: running.reduce((n, s) => n + (s.interval === 'month' && has(s.amount) && !s.cancel_at_period_end ? Number(s.amount) : 0), 0),
  };
}

/** The product's payments of a window (GET …/seller-payments/payments) summed per currency, most paid first. */
export function paymentsFacts(rows) {
  const by = new Map();
  for (const p of Array.isArray(rows) ? rows : []) {
    const cur = String(p.currency || 'usd').toLowerCase();
    const one = by.get(cur) || { currency: cur, count: 0, gross: 0, refunded: 0, disputed: 0 };
    one.count += 1;
    one.gross += Number(p.amount) || 0;
    one.refunded += Number(p.amount_refunded) || 0;
    one.disputed += p.disputed === true ? 1 : 0;
    by.set(cur, one);
  }
  return [...by.values()].sort((a, b) => b.gross - a.gross);
}

/**
 * Where the sign-ups came from: the acquisition rows of GET …/insights/traffic that brought at least one, most
 * sign-ups first, each with the share of its visits that signed up.
 */
export function signupSources(acquisition) {
  return (Array.isArray(acquisition) ? acquisition : [])
    .filter((a) => Number(a.signups) > 0)
    .map((a) => ({
      source: a.source,
      kind: a.kind,
      signups: Number(a.signups) || 0,
      visits: Number(a.visits) || 0,
      rate: Number(a.visits) > 0 ? Number(a.signups) / Number(a.visits) : null,
    }))
    .sort((a, b) => b.signups - a.signups);
}
