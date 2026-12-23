/**
 * _blog-credits.js — the blog's prices said in the workspace's credits. The blog routes answer cents
 * (`draft_cents`, `price_cents`, …); the platform counts in credits, and how many a cent is comes from
 * GET /api/credits/balance (`credits_per_dollar`). Until that is read an amount is said as "credits", never as a
 * figure nobody computed.
 *
 *   const credits = useCreditWords();
 *   credits.say(20)        "20 credits" · "credits" while the rate is not known
 *   credits.creditsOf(20)  20 · null while the rate is not known
 *   credits.price(cents, { exact })   a price of the shape ./_price-words.js reads, or null
 */
import { api, itemOf } from '../../api.js';
import { fmt, useLoad } from '../../kit.jsx';

/** "20 credits", "1 credit". */
export const creditWordsOf = (n) => `${fmt.num(Math.round(Number(n) || 0))} credit${Math.abs(Math.round(Number(n) || 0)) === 1 ? '' : 's'}`;

/** Cents as credits at a rate of `perDollar` credits a dollar; null while the rate is not known. */
export function creditsOf(cents, perDollar) {
  if (!Number.isFinite(Number(perDollar)) || Number(perDollar) <= 0) return null;
  if (cents === null || cents === undefined || !Number.isFinite(Number(cents))) return null;
  return Math.round((Number(cents) * Number(perDollar)) / 100);
}

export function useCreditWords() {
  const balance = useLoad(() => api.get('/credits/balance'), []);
  const row = itemOf(balance.data) || null;
  const perDollar = Number(row?.credits_per_dollar) || 0;
  const of = (cents) => creditsOf(cents, perDollar);
  return {
    ready: perDollar > 0,
    failed: Boolean(balance.error),
    loading: balance.loading,
    perDollar,
    balanceCents: row?.balance_cents ?? null,
    balanceCredits: of(row?.balance_cents),
    creditsOf: of,
    say: (cents) => (of(cents) === null ? 'credits' : creditWordsOf(of(cents))),
    price: (cents, { exact = true, ceiling = false } = {}) => (of(cents) === null ? null : { credits: of(cents), exact, ceiling }),
    reload: balance.reload,
  };
}
