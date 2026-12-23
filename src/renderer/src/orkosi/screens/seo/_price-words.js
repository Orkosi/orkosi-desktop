/**
 * _price-words.js — the words of a price and where a paid button stands with it: the pure half of the one price
 * gate of the Organic SEO screens (./_price.jsx draws it). Ported from the website's seo/prices/priceWords.js.
 *
 * No figure lives here: every price is read from GET /api/marketing/seo/sites/:id/prices, as
 * `{ credits, open?, exact?, free?, ceiling?, unpriced?, count? }`.
 *
 *   priceText(price)             "50 credits" · "about 51 credits" (exact: false) · "from 3 credits" (open) ·
 *                                "at most 6 credits" (ceiling) · "free" · '' while it is not read
 *   priceGate(price, loading)    'priced' · 'reading' · 'unpriced' · 'unread'
 *   buttonParts(label, price, unread)   { label, after }: "Run audit" and "· about 51 credits"
 *   NO_PRICE                     what a button without a price says, and what a press without one leaves
 *   sumPrices(list) · times(price, n) · askCost(price, balance)
 *
 * No React, no network: test/seo-a-price.test.js loads it as it is.
 */

/** A price with no figure (not read, or an assistant with none set) is not a price of 0. */
export const usable = (price) =>
  Boolean(price) && price.credits !== null && price.credits !== undefined && Number.isFinite(Number(price.credits));

const figure = (n) => Number(n).toLocaleString();
const credits = (n) => `${figure(n)} credit${Number(n) === 1 ? '' : 's'}`;

/** @param {{ credits?: number|null, open?: boolean, exact?: boolean, free?: boolean, ceiling?: boolean }|null|undefined} price */
export function priceText(price) {
  if (!price) return '';
  if (price.free) return 'free';
  if (!usable(price)) return '';
  // a ceiling: the charge is what the work cost and never above this figure
  if (price.ceiling) return `at most ${credits(price.credits)}`;
  if (price.open) return `from ${credits(price.credits)}`;
  return price.exact === false ? `about ${credits(price.credits)}` : credits(price.credits);
}

/** The same with its first letter up, for a line of its own: "At most 6 credits", "Free". */
export function priceLine(price) {
  const words = priceText(price);
  return words ? words[0].toUpperCase() + words.slice(1) : '';
}

/**
 * Where a button stands with its price (nothing in SEO spends unless the person pressed a button that states it).
 *   'priced'    the price is on it: the press goes on
 *   'reading'   the prices are on their way: no press until they show
 *   'unpriced'  the server says there is no price to state: no press
 *   'unread'    the prices could not be read: a press reads them again and starts nothing
 * @param {object|null|undefined} price @param {boolean} [loading]
 * @returns {'priced'|'reading'|'unpriced'|'unread'}
 */
export function priceGate(price, loading = false) {
  if (usable(price) || price?.free) return 'priced';
  if (price?.unpriced) return 'unpriced';
  return loading ? 'reading' : 'unread';
}

/** What a button without a price says: its hover text while it waits, and the line a press leaves when there is still none. */
export const NO_PRICE = Object.freeze({
  reading: 'The price is being read. The button works as soon as it shows.',
  unread: 'The price could not be read, so nothing was started. Try again in a moment.',
  unpriced: 'This cannot be started right now: its price is not set yet. Nothing is charged.',
  shown: 'The price is on the button now. Nothing was started: press again to go on.',
});

/** The cost line when the price could not be read: it still says that it spends. */
export const UNKNOWN_PRICE = 'Uses credits. The amount shows under Credits once it has run.';

/** What stands in the place of a price that could not be read. */
export const unreadPriceText = (rereading = false) => (rereading ? 'price not read, trying again' : 'price not read');

/**
 * The words of a paid button as the two pieces it is drawn in: its label, and what stands after it (which goes to a
 * second line as one piece when the two do not fit).
 * @param {string} label @param {object|null|undefined} price @param {string|null} [unread]
 * @returns {{ label: string, after: string|null }}
 */
export function buttonParts(label, price, unread = null) {
  const words = priceText(price);
  if (!words) return { label, after: unread ? `· ${unread}` : null };
  return { label, after: `· ${words}` };
}

/** Several prices paid by one press. Null when one of them is not read: a sum with a hole would be a wrong price. */
export function sumPrices(prices) {
  const list = Array.isArray(prices) ? prices : [];
  if (!list.length || !list.every(usable)) return null;
  const total = list.reduce((sum, p) => sum + Number(p.credits), 0);
  const open = list.some((p) => p.open);
  return { credits: total, open, exact: list.every((p) => p.exact !== false) && !open, free: list.every((p) => p.free) };
}

/** One price n times. */
export function times(price, n) {
  const count = Math.max(0, Math.round(Number(n) || 0));
  if (!usable(price)) return null;
  return { ...price, credits: Number(price.credits) * count, free: Boolean(price.free) || count === 0 };
}

/**
 * The cost of the question a paid button asks: what it is expected to cost and what is left.
 * @param {object|null|undefined} price @param {number|null|undefined} balance in credits
 * @returns {{ free: boolean, estimate: number|null, balance: number|null, short: boolean, words: string }}
 *   `short`: the balance does not cover the estimate; `words`: the cost line ("About 51 credits", or UNKNOWN_PRICE)
 */
export function askCost(price, balance) {
  const bal = balance === null || balance === undefined || !Number.isFinite(Number(balance)) ? null : Number(balance);
  if (!usable(price) && !price?.free) return { free: false, estimate: null, balance: bal, short: false, words: UNKNOWN_PRICE };
  if (price.free) return { free: true, estimate: 0, balance: bal, short: false, words: 'Free' };
  const estimate = Number(price.credits);
  return { free: false, estimate, balance: bal, short: bal !== null && bal < estimate, words: priceLine(price) };
}

/** "You have 900 credits", or '' when the balance is not known. */
export function balanceWords(balance) {
  const n = Number(balance);
  if (balance === null || balance === undefined || !Number.isFinite(n)) return '';
  return `You have ${credits(n)}`;
}
