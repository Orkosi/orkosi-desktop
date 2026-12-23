/**
 * _words.js — how the billing screens say money, credits and days. Every number is the server's; nothing here knows
 * a price, a plan or a limit.
 */
import { fmt } from '../../kit.jsx';

export const known = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
/** Cents as dollars, or nothing when the server did not say. */
export const usd = (cents) => (known(cents) === null ? '' : fmt.money(cents));
export const count = (n) => (known(n) === null ? '0' : fmt.num(Math.round(Number(n) * 10) / 10));
export const credits = (n) => `${count(n)} ${Math.abs(Number(n)) === 1 ? 'credit' : 'credits'}`;
/** Cents of the ledger as credits: how many a dollar buys is in the answer that carried the cents. */
export const creditsOf = (cents, perDollar) =>
  known(cents) === null || !(Number(perDollar) > 0) ? null : (Number(cents) / 100) * Number(perDollar);
/** The credits when the rate is known, else the dollars. */
export const usedWords = (cents, perDollar) => {
  const n = creditsOf(cents, perDollar);
  return n === null ? usd(cents) : credits(n);
};
export const plural = (n, one, many = `${one}s`) => `${count(n)} ${Number(n) === 1 ? one : many}`;
export const period = (interval) => (interval === 'year' ? 'yearly' : 'monthly');

/** A tier's name when only its slug is known. */
export const cap = (s) => (s ? String(s)[0].toUpperCase() + String(s).slice(1) : '');

/** The words of a card: "Visa ending 4242, expires 12/2028". */
export function cardWords(pm) {
  if (!pm) return '';
  const brand = pm.brand || pm.card_brand || pm.type;
  const last4 = pm.last4 || pm.card_last4;
  const month = pm.exp_month || pm.card_exp_month;
  const year = pm.exp_year || pm.card_exp_year;
  return `${fmt.words(brand) || 'Card'}${last4 ? ` ending ${last4}` : ''}${month && year ? `, expires ${month}/${year}` : ''}`;
}
