/**
 * _r2-integ-pay-dash.js — the figures over the money of the product's own customers, read from the lists the server
 * answers (seller-payments: watch, payments, subscriptions, links, promo-codes) and nothing else. Pure: no React, no
 * request, no formatter; the screen passes `money(amount, currency)` in. A list that was not read yet, or that the
 * server refused, is "not read": never 0.
 *
 * Every figure is a field of an answer (`meta.total`, `paid_count`, `times_redeemed`, `urgent` …) or a count or a
 * sum over the rows of one answer, said with its bound (`truncated`, `has_more`, `paid_count_capped`).
 */

const DAY = 86_400_000;
const isInt = (n) => Number.isInteger(n);
const rowsOf = (body) => (Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : []);
const totalOf = (body, rows) => (isInt(body?.meta?.total) ? body.meta.total : isInt(body?.page?.total) ? body.page.total : rows.length);

/** Sums the smallest units of `field` per currency: `{ eur: 8400 }`. A row without a currency is left out. */
export function sumByCurrency(rows, field = 'amount') {
  const out = {};
  for (const row of rows) {
    const code = typeof row?.currency === 'string' ? row.currency.toLowerCase() : '';
    const n = Number(row?.[field]);
    if (!code || !isInt(n) || n <= 0) continue;
    out[code] = (out[code] || 0) + n;
  }
  return out;
}

/** The one currency of a sum, or null when there are none or several. */
export const oneCurrency = (sums) => {
  const codes = Object.keys(sums);
  return codes.length === 1 ? codes[0] : null;
};

/**
 * The sum as words: "€84.00", or "in 2 currencies" when they cannot be added, or null when there is nothing.
 * @param {(amount: number, currency: string) => string} money
 */
export function sumText(sums, money) {
  const codes = Object.keys(sums);
  if (!codes.length) return null;
  if (codes.length === 1) return money(sums[codes[0]], codes[0]);
  return `in ${codes.length} currencies`;
}

/** The problems Stripe listed: how many, how many need the owner now, and whether every list was read. */
export function problemsFigure(body) {
  const rows = rowsOf(body);
  const read = body?.meta?.read || {};
  const unread = ['payouts', 'invoices', 'disputes'].filter((k) => read[k] !== true);
  const urgent = rows.filter((p) => p?.urgent).length;
  return {
    total: rows.length,
    urgent,
    unread,
    hint: urgent ? `${urgent} need${urgent === 1 ? 's' : ''} you now` : unread.length ? 'some lists not read' : 'nothing to do',
  };
}

/** What was paid in the period: the count the server gives, the sum of what it listed, and whether the list was cut. */
export function paymentsFigure(body) {
  const rows = rowsOf(body);
  const sums = sumByCurrency(rows, 'amount');
  return { count: totalOf(body, rows), sums, truncated: body?.meta?.truncated === true, days: Number(body?.meta?.days) || null };
}

/** What went back: how many of the listed payments were refunded (in whole or in part), and how much. */
export function refundedFigure(body) {
  const rows = rowsOf(body).filter((p) => isInt(p?.amount_refunded) && p.amount_refunded > 0);
  return { count: rows.length, sums: sumByCurrency(rows, 'amount_refunded') };
}

/** The subscriptions that are not over: all of them, the ones ending with their period, the ones with a late payment. */
export function subscriptionsFigure(body) {
  const rows = rowsOf(body);
  return {
    count: totalOf(body, rows),
    ending: rows.filter((s) => s?.cancel_at_period_end === true).length,
    late: rows.filter((s) => s?.status === 'past_due' || s?.status === 'unpaid').length,
    truncated: body?.meta?.truncated === true,
  };
}

/** The payment links read so far: how many are on, how many were read, and how often they were paid in all. */
export function linksFigure(body) {
  const rows = rowsOf(body);
  let paid = 0;
  let capped = false;
  for (const link of rows) {
    if (isInt(link?.paid_count)) paid += link.paid_count;
    if (link?.paid_count_capped) capped = true;
  }
  return { on: rows.filter((l) => l?.active).length, read: rows.length, paid, paidCapped: capped, more: body?.page?.has_more === true };
}

/** The promo codes read so far: how many work now, how many were read, and how often they were used in all. */
export function promosFigure(body) {
  const rows = rowsOf(body);
  return {
    on: rows.filter((p) => p?.active && !p?.ended).length,
    read: rows.length,
    used: rows.reduce((n, p) => n + (isInt(p?.times_redeemed) ? p.times_redeemed : 0), 0),
    more: body?.page?.has_more === true,
  };
}

/** "3 of 5 read" when the list goes on, "3 of 5" when it is whole. */
export const ofText = (on, read, more) => `${on} of ${read}${more ? ' read' : ''}`;

/** How wide one bar of the chart is for a period: a day up to 31 days, a week up to 120, else a month. */
export const bucketOf = (days) => (days <= 31 ? 'day' : days <= 120 ? 'week' : 'month');

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const startOf = (date, bucket) => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (bucket === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  if (bucket === 'month') d.setDate(1);
  return d;
};
const next = (d, bucket) => {
  const n = new Date(d);
  if (bucket === 'day') n.setDate(n.getDate() + 1);
  else if (bucket === 'week') n.setDate(n.getDate() + 7);
  else n.setMonth(n.getMonth() + 1);
  return n;
};

/**
 * What came in per day, week or month of the period, in the one currency of the payments: the points of a bars
 * chart, oldest first, every bucket of the period present (a bucket with no payment is 0: the list is whole unless
 * `truncated`, which the caller says beside the chart). Null when there is nothing to draw: no payment, or payments
 * in more than one currency (they cannot be added on one scale).
 * @returns {{ currency: string, points: { x: string, y: number }[], bucket: string } | null}
 */
export function paymentsByPeriod(rows, days, now = new Date()) {
  const paid = rowsOf({ data: rows }).filter((p) => p?.paid_at && isInt(Number(p.amount)) && Number(p.amount) > 0);
  const currency = oneCurrency(sumByCurrency(paid, 'amount'));
  if (!currency || !(days > 0)) return null;
  const bucket = bucketOf(days);
  const from = startOf(new Date(now.getTime() - (days - 1) * DAY), bucket);
  const last = startOf(now, bucket);
  const points = [];
  const at = new Map();
  for (let d = from; d.getTime() <= last.getTime(); d = next(d, bucket)) {
    const key = dayKey(d);
    at.set(key, points.length);
    points.push({ x: key, y: 0 });
  }
  for (const p of paid) {
    const when = new Date(p.paid_at);
    if (Number.isNaN(when.getTime())) continue;
    const key = dayKey(startOf(when, bucket));
    const i = at.get(key);
    if (i !== undefined) points[i].y += Number(p.amount);
  }
  return { currency, points, bucket };
}

/** The Connect rail's limit as a meter: what was sold against the cap, and what is left, in words. */
export function railFigure(rail) {
  if (!rail || rail.limited !== true || !(Number(rail.cap_cents) > 0)) return null;
  const cap = Number(rail.cap_cents);
  const sold = Math.max(0, Number(rail.revenue_cents) || 0);
  const left = isInt(rail.remaining_cents) ? Math.max(0, rail.remaining_cents) : Math.max(0, cap - sold);
  return { cap, sold, left, capped: rail.capped === true, share: Math.min(1, sold / cap) };
}
