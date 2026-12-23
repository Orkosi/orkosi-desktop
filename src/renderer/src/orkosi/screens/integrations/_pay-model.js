/**
 * _pay-model.js — what the money of the product's own customers is written as and what a change sends: every sentence,
 * amount and request of the parts under Payments is a function here. The website's `seller-payments-model.js` and
 * `seller-dispute-model.js`, kept word for word so both say the same.
 *
 * Money arrives as a whole number of the currency's SMALLEST unit (2500 eur, 500 jpy) and is written through the one
 * money writer of the kit after being brought to the main unit. A figure that could not be read is "Unknown", never 0.
 */
import { fmt } from '../../kit.jsx';

const formatDateOnly = fmt.date;
const formatNumber = (n) => fmt.num(n);

export const SELLER_TABS = Object.freeze(['problems', 'links', 'promos', 'payments', 'subscriptions']);
export const UNKNOWN = 'Unknown';
export const NO_CUSTOMER = 'A customer Stripe holds no name for';

const CURRENCY_RE = /^[a-z]{3}$/;
const codeOf = (currency) => (typeof currency === 'string' ? currency.trim().toLowerCase() : '');

/** How many decimals the smallest unit of a currency stands for: 0 (JPY), 3 (KWD) or 2. */
export function unitDigits(currency, units) {
  const code = codeOf(currency);
  if ((units?.zero || []).includes(code)) return 0;
  return (units?.three || []).includes(code) ? 3 : 2;
}

/**
 * The money writer of one account: `money(2500, 'eur')` → "€25.00". Unknown stays unknown.
 * @param {{ zero?: string[], three?: string[] }|null|undefined} units the API's `money_units`
 * @returns {(amount: unknown, currency: unknown, opts?: { empty?: string }) => string}
 */
export function moneyOf(units) {
  return (amount, currency, { empty = UNKNOWN } = {}) => {
    if (amount === null || amount === undefined || amount === '') return empty;
    const n = Number(amount);
    const code = codeOf(currency);
    if (!Number.isInteger(n) || !CURRENCY_RE.test(code)) return empty;
    // fmt.money reads hundredths of the main unit
    return fmt.money((n / 10 ** unitDigits(code, units)) * 100, code);
  };
}

/**
 * An amount a person typed in the currency's main unit ("25", "25.5", "25,50") as the smallest unit (2500), or null
 * when it is not an amount of that currency (letters, a minus, more decimals than the currency has, zero).
 */
export function minorOf(text, currency, units) {
  const digits = unitDigits(currency, units);
  const found = /^(\d{1,9})(?:[.,](\d+))?$/.exec(String(text ?? '').trim());
  if (!found || !CURRENCY_RE.test(codeOf(currency))) return null;
  const decimals = found[2] || '';
  if (decimals.length > digits) return null;
  const minor = Number(found[1]) * 10 ** digits + Number(decimals.padEnd(digits, '0') || 0);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

/** The smallest unit as the text of a field in the main unit ("25.00"), '' for a figure that could not be read. */
export function mainUnitText(amount, currency, units) {
  const n = Number(amount);
  if (amount === null || amount === undefined || !Number.isInteger(n)) return '';
  const digits = unitDigits(currency, units);
  return (n / 10 ** digits).toFixed(digits);
}

/** Who a payment or a subscription is of, in words. */
export const customerText = (customer) => customer?.email || customer?.name || NO_CUSTOMER;
/** Who the request names: what the route checks again against Stripe (null when Stripe holds neither). */
export const customerRef = (customer) => customer?.email || customer?.name || null;

const plural = (n, one, many) => `${formatNumber(n)} ${n === 1 ? one : many}`;

// ── Payment links ───────────────────────────────────────────────────────────
export const INTERVALS = Object.freeze([
  { value: 'once', label: 'One payment' },
  { value: 'week', label: 'Every week' },
  { value: 'month', label: 'Every month' },
  { value: 'year', label: 'Every year' },
]);
export const MAX_QUESTIONS = 3;

/** "€25.00 every month", or "Unknown" when the price could not be read. */
export function linkPriceText(link, money) {
  const amount = money(link?.amount, link?.currency);
  return amount === UNKNOWN || !link?.interval ? amount : `${amount} every ${link.interval}`;
}

/** How often a link was paid: the count, "100 or more" when the count stopped there, "Unknown" when it was not read. */
export function paidCountText(link) {
  if (link?.paid_count === null || link?.paid_count === undefined) return UNKNOWN;
  const n = Number(link.paid_count);
  if (!Number.isInteger(n)) return UNKNOWN;
  return link.paid_count_capped ? `${formatNumber(n)} or more` : formatNumber(n);
}

/** What a link asks of its buyer beyond the price, in one line ('' for a plain link). */
export function linkOptionsText(link) {
  const parts = [];
  const q = link?.adjustable_quantity;
  if (q) parts.push(`Quantity ${formatNumber(q.min)} to ${formatNumber(q.max)}`);
  else if (Number(link?.quantity) > 1) parts.push(`Quantity ${formatNumber(link.quantity)}`);
  const countries = link?.shipping_countries || [];
  if (countries.length)
    parts.push(countries.length > 4 ? `Ships to ${plural(countries.length, 'country', 'countries')}` : `Ships to ${countries.join(', ')}`);
  const questions = link?.custom_fields || [];
  if (questions.length) parts.push(plural(questions.length, 'question', 'questions'));
  if (link?.allow_promotion_codes) parts.push('Takes promo codes');
  return parts.join(' · ');
}

/** Why a link is off, when the platform switched it off itself. */
export const linkStateText = (link) => (link?.active ? 'On' : link?.paused_at_limit ? "Off: your plan's sales limit was reached" : 'Off');

export const emptyLinkDraft = (currency = 'eur') => ({
  name: '',
  amount: '',
  currency,
  interval: 'once',
  adjustable: false,
  min: '1',
  max: '10',
  shipping: '',
  questions: [],
  promo: false,
});

const countryCodes = (text) =>
  String(text || '')
    .split(/[\s,;]+/)
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);

/** What is wrong with a link draft, as one sentence, or null. */
export function linkProblem(draft, units) {
  if (!draft.name.trim()) return 'Say what is sold: the buyer reads it on the payment page.';
  if (!CURRENCY_RE.test(codeOf(draft.currency))) return 'The currency is three letters, like EUR.';
  if (minorOf(draft.amount, draft.currency, units) === null) return 'The price is an amount above zero, like 25 or 25.50.';
  if (draft.adjustable) {
    const min = Number(draft.min);
    const max = Number(draft.max);
    if (!Number.isInteger(min) || min < 1 || !Number.isInteger(max) || max < min)
      return 'The quantity goes from a whole number of at least 1 to a larger or equal one.';
  }
  if (countryCodes(draft.shipping).some((c) => !/^[A-Z]{2}$/.test(c)))
    return 'Countries are two-letter codes separated by commas, like PT, ES, FR.';
  if (draft.questions.some((q) => !q.label.trim())) return 'Every question needs its words, or remove it.';
  return null;
}

/** The request of a new link (POST /links). */
export function linkBody(draft, units) {
  const body = {
    name: draft.name.trim(),
    amount: minorOf(draft.amount, draft.currency, units),
    currency: codeOf(draft.currency),
  };
  if (draft.interval !== 'once') body.interval = draft.interval;
  if (draft.adjustable) body.adjustable_quantity = { min: Number(draft.min), max: Number(draft.max) };
  const countries = countryCodes(draft.shipping);
  if (countries.length) body.shipping_countries = countries;
  if (draft.questions.length)
    body.custom_fields = draft.questions.map((q) => ({ label: q.label.trim(), type: 'text', optional: q.optional }));
  if (draft.promo) body.allow_promotion_codes = true;
  return body;
}

// ── Promo codes ─────────────────────────────────────────────────────────────
export const PROMO_DURATIONS = Object.freeze([
  { value: 'once', label: 'One payment' },
  { value: 'repeating', label: 'The first months of a subscription' },
  { value: 'forever', label: 'Every payment of a subscription' },
]);

export const PROMO_KINDS = Object.freeze([
  { value: 'percent', label: 'A percent' },
  { value: 'amount', label: 'An amount' },
]);
const MAX_MONTHS = 36;

export const emptyPromoDraft = (currency = 'eur') => ({
  code: '',
  kind: 'percent',
  percent: '',
  amount: '',
  currency,
  duration: 'once',
  months: '3',
  expires: '',
  maxUses: '',
  firstOnly: false,
});

/** "20% off" or "€5.00 off". */
export function promoOffText(promo, money) {
  if (Number(promo?.percent_off) > 0) return `${formatNumber(Number(promo.percent_off))}% off`;
  const amount = money(promo?.amount_off, promo?.currency);
  return amount === UNKNOWN ? UNKNOWN : `${amount} off`;
}

/** The limits of a code in one line; a code without any says so, because it works for everyone until switched off. */
export function promoLimitsText(promo) {
  const parts = [];
  if (promo?.expires_at) parts.push(`until ${formatDateOnly(promo.expires_at)}`);
  if (Number.isInteger(promo?.max_redemptions)) parts.push(`${plural(promo.max_redemptions, 'use', 'uses')} at most`);
  if (promo?.first_purchase_only) parts.push('first purchase only');
  return parts.length ? parts.join(', ') : 'No limit';
}

/** "4 of 50", "4", or "Unknown". */
export function promoUsedText(promo) {
  if (!Number.isInteger(promo?.times_redeemed)) return UNKNOWN;
  const used = formatNumber(promo.times_redeemed);
  return Number.isInteger(promo.max_redemptions) ? `${used} of ${formatNumber(promo.max_redemptions)}` : used;
}

export const promoStateText = (promo) =>
  promo?.ended === 'expired' ? 'Expired' : promo?.ended === 'used_up' ? 'Used up' : promo?.active ? 'On' : 'Off';

/** The end of the chosen day, in the browser's time, as the instant the code stops working; null for no day. */
function endOfDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return null;
  const at = new Date(`${day}T23:59:59`);
  return Number.isNaN(at.getTime()) ? null : at;
}

export function promoProblem(draft, units, now = new Date()) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,39}$/.test(draft.code.trim())) return 'The code is 3 to 40 letters and digits, without spaces.';
  if (draft.kind === 'percent') {
    const percent = Number(String(draft.percent).replace(',', '.'));
    if (!(percent > 0 && percent <= 100)) return 'The percent off is above 0 and at most 100.';
  } else {
    if (!CURRENCY_RE.test(codeOf(draft.currency))) return 'The currency is three letters, like EUR.';
    if (minorOf(draft.amount, draft.currency, units) === null) return 'The amount off is above zero, like 5 or 5.50.';
  }
  const months = Number(draft.months);
  if (draft.duration === 'repeating' && !(Number.isInteger(months) && months >= 1 && months <= MAX_MONTHS))
    return `Say for how many months the discount lasts, from 1 to ${MAX_MONTHS}.`;
  if (draft.expires) {
    const at = endOfDay(draft.expires);
    if (!at) return 'The last day is a date.';
    if (at.getTime() <= now.getTime()) return 'The last day must be today or later.';
  }
  if (draft.maxUses !== '' && !(Number.isInteger(Number(draft.maxUses)) && Number(draft.maxUses) >= 1))
    return 'The number of uses is a whole number of at least 1.';
  return null;
}

/** The request of a new promo code (POST /promo-codes). */
export function promoBody(draft, units) {
  const body = { code: draft.code.trim().toUpperCase(), duration: draft.duration };
  if (draft.kind === 'percent') body.percent_off = Number(String(draft.percent).replace(',', '.'));
  else Object.assign(body, { amount_off: minorOf(draft.amount, draft.currency, units), currency: codeOf(draft.currency) });
  if (draft.duration === 'repeating') body.duration_months = Number(draft.months);
  const at = endOfDay(draft.expires);
  if (at) body.expires_at = at.toISOString();
  if (draft.maxUses !== '') body.max_redemptions = Number(draft.maxUses);
  if (draft.firstOnly) body.first_purchase_only = true;
  return body;
}

// ── Refunds and cancellations ───────────────────────────────────────────────
/** Why a payment cannot be refunded from here, or null when it can. */
export function refundBlocked(payment) {
  if (payment?.refund_here === false) return 'Taken under an earlier setup: refund it in your Stripe dashboard.';
  if (payment?.disputed) return "Disputed: the customer's bank decides this one.";
  if (!Number.isInteger(payment?.refundable) || !payment?.currency) return 'Stripe did not say what can be refunded.';
  if (payment.refundable <= 0) return 'Refunded in full.';
  return null;
}

/** The amount of a refund draft in the smallest unit, or the reason it is not one. */
export function refundAmount(payment, text, units) {
  const amount = minorOf(text, payment.currency, units);
  if (amount === null) return { problem: 'The amount is above zero, like 15 or 15.50.' };
  if (amount > payment.refundable) return { problem: 'That is more than what is left to refund on this payment.' };
  return { amount };
}

export const PAYMENT_DAYS = Object.freeze([
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last 12 months' },
]);
export const NO_REASON = 'none';
export const REFUND_REASONS = Object.freeze([
  { value: NO_REASON, label: 'No reason given' },
  { value: 'requested_by_customer', label: 'The customer asked for it' },
  { value: 'duplicate', label: 'They were charged twice' },
  { value: 'fraudulent', label: 'The payment was a fraud' },
]);

/** "€5.00 refunded" for a payment part of which went back, '' for one that is whole. */
export function refundedText(payment, money) {
  if (!Number.isInteger(payment?.amount_refunded) || payment.amount_refunded <= 0) return '';
  return payment.refundable === 0 ? 'Refunded in full' : `${money(payment.amount_refunded, payment.currency)} refunded`;
}

/** The request of a refund: what the person saw, so the route refuses a payment that changed meanwhile. */
export function refundBody(payment, amount, reason = NO_REASON) {
  const body = {
    amount,
    currency: payment.currency,
    customer: customerRef(payment.customer),
    expected_refunded: payment.amount_refunded,
  };
  if (reason && reason !== NO_REASON) body.reason = reason;
  return body;
}

/** The sentence above the Refund button: whose money, how much, to whom. */
export function refundSentence(payment, amount, money, product) {
  return `${money(amount, payment.currency)} goes back to ${customerText(payment.customer)}. It comes out of the Stripe balance of ${product || 'your product'}, not ours. A refund cannot be undone.`;
}

export const CANCEL_WHEN = Object.freeze([
  { value: 'period_end', label: 'When the paid period ends' },
  { value: 'now', label: 'Now' },
]);

/** What ending a subscription does, by when. No money moves either way. */
export function cancelSentence(subscription, when) {
  const who = customerText(subscription.customer);
  if (when === 'now')
    return `The subscription of ${who} ends at once and is never charged again. It cannot be started again. Nothing is refunded for time they paid for.`;
  const day = subscription.current_period_end ? ` on ${formatDateOnly(subscription.current_period_end)}` : '';
  return `${who} keeps what they paid for until the period ends${day}. Then the subscription stops and is not charged again. No money moves.`;
}

const SUBSCRIPTION_STATES = Object.freeze({
  active: 'Running',
  trialing: 'In its trial',
  past_due: 'A payment is late',
  unpaid: 'Unpaid',
  paused: 'Paused',
  incomplete: 'Waiting for its first payment',
});

/** Where a subscription stands, in words: one that ends with its period says the day. */
export function subscriptionStateText(subscription) {
  if (subscription?.cancel_at_period_end) {
    const day = subscription.current_period_end ? ` on ${formatDateOnly(subscription.current_period_end)}` : '';
    return `Ends${day}`;
  }
  return SUBSCRIPTION_STATES[subscription?.status] || UNKNOWN;
}

/** The request that ends a subscription: when, and who the person saw. */
export const cancelBody = (subscription, when) => ({ when, customer: customerRef(subscription.customer) });

export function subscriptionPriceText(subscription, money) {
  const amount = money(subscription?.amount, subscription?.currency);
  return amount === UNKNOWN || !subscription?.interval ? amount : `${amount} every ${subscription.interval}`;
}

// ── Money problems ──────────────────────────────────────────────────────────
export const PROBLEM_KINDS = Object.freeze({
  dispute_open: 'Dispute',
  payout_failed: 'Failed payout',
  invoice_past_due: 'Unpaid invoice',
});
const WATCH_LISTS = Object.freeze({ payouts: 'payouts', invoices: 'unpaid invoices', disputes: 'disputes' });

/** The lists Stripe did not answer for: "no problems" is only said of what was read. */
export function watchUnread(meta) {
  const read = meta?.read || {};
  return Object.keys(WATCH_LISTS).filter((key) => read[key] !== true);
}

/** The sentence about the lists that were not read, '' when all three were. */
export function watchUnreadText(meta) {
  const names = watchUnread(meta).map((key) => WATCH_LISTS[key]);
  if (!names.length) return '';
  const said = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `Stripe did not answer for ${said}, so they are not shown here. That is not the same as none: try again in a moment.`;
}

/** What "nothing to do" covers, said only of the lists that were read. */
export function watchClearText(meta) {
  const read = meta?.read || {};
  const parts = [];
  if (read.payouts === true) {
    const days = Number.isInteger(meta?.payout_days) ? ` in the last ${plural(meta.payout_days, 'day', 'days')}` : '';
    parts.push(`no failed payout${days}`);
  }
  if (read.invoices === true) parts.push('no unpaid invoice');
  if (read.disputes === true) parts.push('no open dispute');
  if (!parts.length) return '';
  const said = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `${said.charAt(0).toUpperCase()}${said.slice(1)} on this Stripe account.`;
}

/** How many problems need the owner now. */
export const urgentCount = (rows) => (Array.isArray(rows) ? rows.filter((p) => p?.urgent).length : 0);

/** "Answer by 20 Dec 2026, 10 days left", '' for a problem without a deadline. */
export function deadlineText(problem) {
  if (!problem?.due_by || !problem.needs_answer) return '';
  const days = problem.days_left;
  const left = !Number.isInteger(days) ? '' : days === 0 ? ', today is the last day' : `, ${plural(days, 'day', 'days')} left`;
  return `Answer by ${formatDateOnly(problem.due_by)}${left}`;
}
