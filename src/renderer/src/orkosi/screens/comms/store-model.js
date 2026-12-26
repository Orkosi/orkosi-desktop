/**
 * store-model.js — what the Store screen decides without React: the words of a product's stock and pictures, its
 * badge, the line that counts the catalogue, an order's words (its badge, its title, its facts, the buyer's address,
 * the confirmation e-mail), what is left to refund and the body of a refund, and the body of the checkout settings.
 * Money is in cents all through; `money(cents, currency)` is the app's one formatter, given by the screen.
 */

/** How many are left: unlimited when the stock is null, sold out at zero. */
export function stockWords(stock) {
  if (stock === null || stock === undefined) return 'Unlimited';
  const n = Number(stock);
  if (n <= 0) return 'Sold out';
  return `${n} left`;
}

/** 'No picture', '1 picture', '2 pictures'. */
export const pictureWords = (n) => (!n ? 'No picture' : n === 1 ? '1 picture' : `${n} pictures`);

/** The product's badge: sold out wins over the state it is in. */
export function productBadge(p) {
  if (p?.stock !== null && p?.stock !== undefined && Number(p.stock) <= 0) return { label: 'Sold out', tone: 'warn' };
  return p?.status === 'active' ? { label: 'For sale', tone: 'ok' } : { label: 'Hidden', tone: 'muted' };
}

/** The line under the page's name: 'No products yet.' or '3 for sale, 1 hidden, 2 sold out.' */
export function countsLine(counts) {
  if (!counts) return 'The products your online store sells: names, pictures, prices and stock.';
  const active = Number(counts.active || 0);
  const hidden = Number(counts.hidden || 0);
  const out = Number(counts.sold_out || 0);
  if (!active && !hidden) return 'No products yet.';
  const parts = [`${active} for sale`, `${hidden} hidden`];
  if (out > 0) parts.push(`${out} sold out`);
  return `${parts.join(', ')}.`;
}

/** The checkout line: 'Free shipping · no tax added' or 'Shipping €4.90 · 23% tax added at checkout'. */
export function checkoutLine(shop, money) {
  const ship = Number(shop?.shipping_cents || 0) > 0 ? `Shipping ${money(shop.shipping_cents, shop.currency)}` : 'Free shipping';
  const tax = Number(shop?.tax_percent || 0) > 0 ? `${Number(shop.tax_percent)}% tax added at checkout` : 'no tax added';
  return `${ship} · ${tax}`;
}

/** What the person wrote for the checkout settings, as the service takes it; `error` says what stops it. */
export function checkoutBody({ tax, shipping } = {}) {
  const t = String(tax ?? '')
    .trim()
    .replace(',', '.');
  const s = String(shipping ?? '')
    .trim()
    .replace(',', '.');
  const taxN = t === '' ? 0 : Number(t);
  const shipN = s === '' ? 0 : Number(s);
  if (!Number.isFinite(taxN) || taxN < 0 || taxN > 100)
    return { error: 'Write the tax as a percent between 0 and 100, such as 23 or 6,5.' };
  if (!Number.isFinite(shipN) || shipN < 0 || !/^\d{0,7}([.,]\d{1,2})?$/.test(s))
    return { error: 'Write the shipping cost, such as 4,90, or 0 for free shipping.' };
  return { body: { tax_percent: Math.round(taxN * 100) / 100, shipping_cents: Math.round(shipN * 100) } };
}

// ── orders ────────────────────────────────────────────────────────────────────────────────────────────────────────

const ORDER_BADGES = {
  paid: { label: 'To send', tone: 'info' },
  fulfilled: { label: 'Fulfilled', tone: 'ok' },
  refunded: { label: 'Refunded', tone: 'warn' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
};
/** The order's badge by its state word; one not paid says so. */
export const orderBadge = (o) => ORDER_BADGES[o?.status] || { label: 'Not paid', tone: 'muted' };

/** The filters over the orders, as the website offers them. */
export const ORDER_FILTERS = [
  ['', 'All orders'],
  ['paid', 'To send'],
  ['fulfilled', 'Fulfilled'],
  ['refunded', 'Refunded'],
  ['cancelled', 'Cancelled'],
];

/** 'Order #12 · Ana Silva', else the e-mail, else the number alone. */
export function orderTitle(o) {
  const who = o?.buyer_name || o?.buyer_email || '';
  return `Order #${o?.number ?? o?.id ?? ''}${who ? ` · ${who}` : ''}`;
}

/** How many things the order holds: its lines' quantities, else `items`. */
export function itemCount(o) {
  if (Array.isArray(o?.lines)) return o.lines.reduce((n, l) => n + Number(l.quantity || 0), 0);
  if (Array.isArray(o?.items)) return o.items.reduce((n, l) => n + Number(l.quantity || 1), 0);
  return Number(o?.items || 0);
}

/** The facts under an order's title: '3 items · €46.74 · €9.00 refunded'. */
export function orderFacts(o, money) {
  const n = itemCount(o);
  const parts = [`${n} item${n === 1 ? '' : 's'}`, money(o?.total_cents, o?.currency)];
  const back = Number(o?.refunded_cents || 0);
  if (back > 0 && o?.status !== 'refunded') parts.push(`${money(back, o.currency)} refunded`);
  return parts.join(' · ');
}

/** The buyer's address, one line each, nothing empty. */
export function addressLines(a) {
  if (!a || typeof a !== 'object') return [];
  const town = [a.postal_code, a.city].filter(Boolean).join(' ');
  return [a.line1, a.line2, town, a.state, a.country].map((s) => String(s || '').trim()).filter(Boolean);
}

/** What became of the confirmation e-mail. */
export function confirmationWords(o) {
  if (!o?.buyer_email) return 'The buyer gave no e-mail address.';
  if (o.confirmation_status === 'sent') return `Confirmation e-mail sent to ${o.buyer_email}.`;
  if (o.confirmation_status === 'failed') return `The confirmation e-mail to ${o.buyer_email} could not be sent.`;
  return 'No confirmation e-mail was sent.';
}

/** What is left to give back, in cents. */
export const refundLeft = (o) => Math.max(0, Number(o?.total_cents || 0) - Number(o?.refunded_cents || 0));

/** A paid order not sent yet can be marked fulfilled. */
export const canFulfil = (o) => o?.status === 'paid';

/** Something is left to give back on a paid order. */
export const canRefund = (o) => ['paid', 'partially_refunded'].includes(o?.payment_status) && refundLeft(o) > 0;

/**
 * The amount written for a refund, in cents, against what is left: `{ cents, body }` (the body is empty when
 * everything left goes back, as the website sends it), or `{ error }`.
 */
export function refundBody(written, left) {
  const s = String(written ?? '')
    .trim()
    .replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return { error: 'Write the amount to refund, such as 12 or 12,50.' };
  const cents = Math.round(Number(s) * 100);
  if (cents <= 0) return { error: 'The amount to refund must be above zero.' };
  if (cents > left) return { error: 'too much', cents, left };
  return { cents, body: cents === left ? {} : { amount_cents: cents } };
}

/** An amount in cents as the box of a form shows it: 39 → '39', 4674 → '46.74'. */
export const amountInput = (cents) => (Number(cents) % 100 === 0 ? String(Number(cents) / 100) : (Number(cents) / 100).toFixed(2));

/** The service's refusal in the website's words where it has them; else the service's own sentence. */
export function errorWords(err) {
  const words = {
    ROLE_REQUIRED: 'Only an admin of this product can change the store.',
    STORE_UNAVAILABLE: 'The online store is not available yet.',
    STORE_NOT_SET_UP: 'Set up the store first.',
    ORDER_NOT_OPEN: 'Only a paid order that was not sent, refunded in full or cancelled can be fulfilled.',
    ORDER_NOT_REFUNDABLE: 'This order has nothing left to refund.',
    REFUND_TOO_LARGE: 'That is more than what is left to refund.',
    STRIPE_NOT_CONNECTED: 'Connect a Stripe account under Integrations first.',
  };
  return words[err?.code] || err?.message || 'Could not save. Try again.';
}

/** The words of the card when the service keeps stores closed. */
export const OFF_TITLE = 'The online store is not available yet.';
export const OFF_WORDS =
  'When it opens, this page keeps the products you sell, your site shows them to buyers, and they pay on your own Stripe account.';

/** The currencies the website's setup offers. */
export const CURRENCIES = [
  ['EUR', 'Euro (EUR)'],
  ['USD', 'US dollar (USD)'],
  ['GBP', 'British pound (GBP)'],
  ['CHF', 'Swiss franc (CHF)'],
  ['SEK', 'Swedish krona (SEK)'],
  ['DKK', 'Danish krone (DKK)'],
  ['NOK', 'Norwegian krone (NOK)'],
  ['PLN', 'Polish zloty (PLN)'],
  ['CZK', 'Czech koruna (CZK)'],
  ['BRL', 'Brazilian real (BRL)'],
  ['CAD', 'Canadian dollar (CAD)'],
  ['AUD', 'Australian dollar (AUD)'],
];
