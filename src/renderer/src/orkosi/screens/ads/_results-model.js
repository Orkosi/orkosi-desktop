/**
 * _results-model.js — what the Results tab of Ads says about a month and about the creatives, ported from the
 * website's business-model.js and insights-model.js. Pure: no React, no request. The API decides every figure; this
 * file decides how a figure reads. Money is written by the `money(cents, currency)` the screen passes in.
 */

const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const monthDate = (month) => new Date(`${String(month).slice(0, 7)}-15T12:00:00`);

/** "2026-11" reads "November 2026". Noon of the 15th, so no time zone moves it into a neighbouring month. */
export const monthLabel = (month) =>
  /^\d{4}-\d{2}/.test(String(month || '')) ? monthDate(month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : '';
const monthName = (month) =>
  /^\d{4}-\d{2}/.test(String(month || '')) ? monthDate(month).toLocaleDateString(undefined, { month: 'long' }) : '';
const dayOf = (ymd) => Number(String(ymd || '').slice(8, 10)) || 0;

/** "1 to 19 November 2026", or "November 2026" for a month that is over. */
export function periodText(data) {
  const p = data?.period;
  if (!p) return monthLabel(data?.month);
  if (p.complete) return monthLabel(data.month);
  return `1 to ${dayOf(p.to)} ${monthLabel(data.month)}`;
}

/** What the month is compared with: "1 to 19 October" (the same days), or "October" (a whole month). */
export function comparedText(data) {
  const before = data?.previous;
  if (!before) return '';
  const name = monthName(before.from);
  return data?.period?.complete ? name : `1 to ${dayOf(before.to)} ${name}`;
}

/** The change against the days compared, in percent with one decimal; null when there is nothing to compare with. */
export function changePct(now, before) {
  if (!known(now) || !known(before) || Number(before) <= 0) return null;
  return Math.round(((Number(now) - Number(before)) / Number(before)) * 1000) / 10;
}

/** Whether the month holds anything to show: money in, money spent, or a goal that was set. */
export function hasNumbers(data) {
  return Boolean(
    Number(data?.revenue?.cents) > 0 ||
    Number(data?.revenue?.payments) > 0 ||
    Number(data?.spend?.cents) > 0 ||
    data?.spend?.other_currencies?.length ||
    data?.progress?.length,
  );
}

/** The month in one sentence. Null when the two sides cannot be set against each other: the notices say why. */
export function summaryOf(data, money) {
  const after = data?.blended?.after_ads_cents;
  if (!data?.revenue || !known(after)) return null;
  const c = data.currency;
  const when = data.period?.complete ? `In ${monthLabel(data.month)}` : `${monthLabel(data.month)} so far`;
  const sides = `${money(data.revenue.cents, c)} came in and the ads cost ${money(data.spend.cents, c)}`;
  if (Number(data.spend.cents) <= 0) return `${when}: ${money(data.revenue.cents, c)} came in and no ad spend is on record.`;
  return Number(after) >= 0
    ? `${when}: ${sides}, which leaves ${money(after, c)} after ads.`
    : `${when}: ${sides}, ${money(Math.abs(Number(after)), c)} more than came in.`;
}

/** What came back for one unit spent: "3.2x". A network that reports no purchase value leaves it empty. */
export const returnText = (roas) => (known(roas) && Number(roas) > 0 ? `${Number(roas).toFixed(2)}x` : '—');
/** How often one person saw the ad in 7 days. */
export const seenText = (frequency) => (known(frequency) && Number(frequency) > 0 ? Number(frequency).toFixed(1) : '—');
export const rateText = (pct) => (known(pct) ? `${Number(pct).toFixed(2)}%` : '—');
export const countText = (n) => (known(n) ? Number(n).toLocaleString() : '—');
/** A share of a whole: "45%", "12.5%". */
export const shareText = (pct) => (known(pct) ? `${Number(pct).toFixed(1).replace(/\.0$/, '')}%` : '—');

/**
 * The four figures of the month, in reading order.
 * @returns {{ id: string, label: string, value: string, sub: string, delta: number|null }[]}
 */
export function tilesOf(data, money) {
  const c = data?.currency;
  const revenue = data?.revenue || null;
  const spend = data?.spend || {};
  const blended = data?.blended || {};
  const compared = comparedText(data);
  const payments = revenue ? `${countText(revenue.payments)} ${Number(revenue.payments) === 1 ? 'payment' : 'payments'}` : '';
  const cost = blended.cost_per_new_customer_cents;
  return [
    {
      id: 'revenue',
      label: 'Earned',
      value: revenue ? money(revenue.cents, c) : 'Not read',
      sub: revenue ? payments : 'No payments are connected',
      delta: revenue ? changePct(revenue.cents, revenue.previous?.cents) : null,
    },
    {
      id: 'spend',
      label: 'Spent on ads',
      value: money(spend.cents ?? 0, c),
      sub: compared ? `${money(spend.previous_cents ?? 0, c)} in ${compared}` : '',
      delta: null,
    },
    {
      id: 'return',
      label: 'Return',
      value: returnText(blended.return_ratio),
      sub: known(blended.return_ratio)
        ? `${money(Math.round(Number(blended.return_ratio) * 100), c)} earned for each ${money(100, c)} of ads`
        : 'All revenue against all ad spend',
      delta: changePct(blended.return_ratio, blended.previous?.return_ratio),
    },
    {
      id: 'customers',
      label: 'New customers',
      value: revenue ? countText(revenue.new_customers) : 'Not read',
      sub: known(cost) ? `${money(cost, c)} of ads for each` : revenue ? 'First payment on record' : '',
      delta: revenue ? changePct(revenue.new_customers, revenue.previous?.new_customers) : null,
    },
  ];
}

const amounts = (list, money) => list.map((o) => money(o.cents, o.currency ? String(o.currency).toUpperCase() : null));
const joined = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] || '');

/** What the reader must know before trusting the figures, most important first. Each is one plain sentence. */
export function noticesOf(data, money) {
  const out = [];
  const status = data?.payments?.status;
  if (status === 'no_account')
    out.push({
      id: 'no_account',
      text: 'This product has no payments connected, so only its ad spend is shown. Connect its payments to see what came in beside it.',
    });
  else if (status && status !== 'ok')
    out.push({ id: 'unread', text: 'What came in could not be read just now, so only the ad spend is shown. Try again in a minute.' });
  const revenue = data?.revenue;
  if (revenue?.partial)
    out.push({
      id: 'partial',
      text: 'This month has more payments than are read at once: the newest were counted, so what came in is at least what is shown, and the goals that depend on it are not judged.',
    });
  else if (revenue && revenue.new_customers_exact === false)
    out.push({ id: 'history', text: 'Payments older than the ones read are not known, so a returning customer may be counted as new.' });
  const spentElsewhere = data?.spend?.other_currencies || [];
  if (spentElsewhere.length)
    out.push({
      id: 'spend_currency',
      text: `${joined(amounts(spentElsewhere, money))} of ad spend ${spentElsewhere.length > 1 ? 'are' : 'is'} in another currency. Nothing is converted, so the return and what is left after ads are left out rather than guessed.`,
    });
  const paidElsewhere = revenue?.other_currencies || [];
  if (paidElsewhere.length)
    out.push({
      id: 'revenue_currency',
      text: `${joined(amounts(paidElsewhere, money))} came in in another currency and ${paidElsewhere.length > 1 ? 'are' : 'is'} not added to what came in.`,
    });
  if (Number(revenue?.unidentified_payments) > 0) {
    const n = Number(revenue.unidentified_payments);
    out.push({
      id: 'unidentified',
      text: `${countText(n)} ${n === 1 ? 'payment names' : 'payments name'} no payer: ${n === 1 ? 'it counts' : 'they count'} as money in, not as a customer.`,
    });
  }
  return out;
}

/** The ad spend per network with its share of the month's spend. */
export function networkRows(data, money) {
  const total = Number(data?.spend?.cents) || 0;
  return (data?.spend?.by_network || []).map((n) => ({
    id: n.provider || n.network,
    amount: money(n.cents ?? n.spend_cents, data.currency),
    share: total > 0 ? Math.round((Number(n.cents ?? n.spend_cents) / total) * 1000) / 10 : 0,
  }));
}

/** The goals a product can set, the bound of each, and whether it is money. */
export const GOAL_FIELDS = [
  { id: 'revenue_cents', label: 'Earned in the month', bound: 'At least', money: true },
  { id: 'ad_spend_cents', label: 'Spent on ads in the month', bound: 'At most', money: true },
  { id: 'return_ratio', label: 'Return', bound: 'At least', money: false },
  { id: 'cost_per_customer_cents', label: 'Ads spent for a new customer', bound: 'At most', money: true },
];
const FIELD = Object.fromEntries(GOAL_FIELDS.map((f) => [f.id, f]));

const STANDING = {
  at_least: {
    reached: ['ok', 'Reached'],
    on_track: ['ok', 'On track'],
    off_track: ['warn', 'Behind'],
    missed: ['bad', 'Missed'],
  },
  at_most: {
    reached: ['ok', 'Within the limit'],
    on_track: ['ok', 'On track'],
    off_track: ['warn', 'Heading over'],
    missed: ['bad', 'Over the limit'],
  },
};
/** The return and the cost per customer have no pace: on the wrong side today is said as where they are. */
const WRONG_SIDE = { at_least: ['warn', 'Below the goal'], at_most: ['warn', 'Above the goal'] };
const UNKNOWN = ['muted', 'Not known yet'];

/**
 * One line per goal that is set: what was asked, where the month stands, and where it ends at this pace.
 * @returns {{ id, label, target, now, pace, pct: number|null, over: boolean, standing: [tone, words] }[]}
 */
export function goalRows(data, money) {
  const c = data?.goals?.currency || data?.currency;
  return (data?.progress || []).map((p) => {
    const field = FIELD[p.id] || { label: p.id, bound: '', money: false };
    const write = (v) => (field.money ? money(v, c) : returnText(v));
    const paced = known(p.projected) && !data?.period?.complete && p.state !== 'reached';
    return {
      id: p.id,
      label: field.label,
      target: `${field.bound} ${write(p.goal)}`.trim(),
      now: known(p.value) ? write(p.value) : '—',
      pace: paced ? `At this pace the month ends at ${write(p.projected)}.` : '',
      pct: known(p.pct) ? Number(p.pct) : null,
      over: p.kind === 'at_most' && known(p.pct) && Number(p.pct) > 100,
      standing: (p.state === 'off_track' && !known(p.projected) && WRONG_SIDE[p.kind]) || STANDING[p.kind]?.[p.state] || UNKNOWN,
    };
  });
}

// ── the creatives ─────────────────────────────────────────────────────────────────────────────────────────────

export const PERIODS = [
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
];

/** A stored value as the page writes it: "social_proof" and "SHOP_NOW" read "Social proof" and "Shop now". */
export function valueText(value) {
  const words = String(value ?? '')
    .replace(/_/g, ' ')
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : '—';
}

/** How worn a creative is, in the words of the list. Only what the reader should act on gets a badge. */
export function wearOf(fatigue) {
  if (fatigue?.state === 'fatigued') return ['warn', 'Wearing out'];
  if (fatigue?.state === 'watch') return ['muted', 'Keep an eye on it'];
  return null;
}

/** A share of the results clearly above (or below) the share of the money is worth a word; a close call is not. */
const CLEAR_POINTS = 5;
export function groupVerdict(value) {
  const gap = Number(value?.result_share_pct) - Number(value?.spend_share_pct);
  if (!Number.isFinite(gap) || Math.abs(gap) < CLEAR_POINTS) return null;
  return gap > 0 ? ['ok', 'Brings more than it costs'] : ['warn', 'Costs more than it brings'];
}

/** What the best ad earned, in a sentence. */
export function bestText(creative, money) {
  const cur = creative.currency;
  const earned =
    known(creative.roas) && Number(creative.roas) > 0
      ? `Every ${money(100, cur)} spent on it brought back ${money(Math.round(creative.roas * 100), cur)}.`
      : `A result costs ${money(creative.cost_per_result_cents, cur)} with it.`;
  return `${earned} ${countText(creative.results)} ${Number(creative.results) === 1 ? 'result' : 'results'} from ${money(creative.spend_cents, cur)}.`;
}

/** "Running in 2 ads" · "Not running now". */
export const runningText = (n) => (Number(n) > 0 ? `Running in ${Number(n)} ${Number(n) === 1 ? 'ad' : 'ads'}` : 'Not running now');
