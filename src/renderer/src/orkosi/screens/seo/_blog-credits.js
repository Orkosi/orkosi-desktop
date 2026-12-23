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
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { fmt, useLoad } from '../../kit.jsx';
import { articleEstimate } from './_blog-model.js';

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

/**
 * The prices of "Draft it for me", in the shape the one price gate of the SEO screens reads (./_price.jsx):
 * GET /api/marketing/blog/generate/options (the choices and what an article costs, in cents) and the credit rate,
 * read together.
 *   loading / failed / balance / reload()   what PricedButton and usePaidAsk read; `reload` answers the fresh
 *                                           `{ balance_credits, article, options }`, null when the read failed
 *   options                                 the choices, or null while they are not read
 *   price                                   what one article is expected to cost, as a price (`exact: false` when
 *                                           the writing is an estimate), `{ unpriced: true }` when the server sent
 *                                           no price, null while nothing is read
 *   say(cents)                              an amount in words
 */
export function useBlogPrices(productSlug) {
  const [state, setState] = useState({ data: null, loading: true, failed: false, error: null });
  const turn = useRef(0);
  const reload = useCallback(async () => {
    const mine = (turn.current += 1);
    try {
      const [options, balance] = await Promise.all([
        api.get('/marketing/blog/generate/options', { product_slug: productSlug }),
        api.get('/credits/balance'),
      ]);
      const data = viewOf(itemOf(options) || {}, itemOf(balance) || {});
      if (mine === turn.current) setState({ data, loading: false, failed: false, error: null });
      return data;
    } catch (error) {
      if (mine === turn.current) setState((s) => ({ ...s, loading: false, failed: true, error }));
      return null;
    }
  }, [productSlug]);
  useEffect(() => {
    setState({ data: null, loading: true, failed: false, error: null });
    reload();
  }, [reload]);
  const data = state.data;
  return {
    loading: state.loading,
    failed: state.failed,
    error: state.error,
    rereading: false,
    balance: data?.balance_credits ?? null,
    options: data?.options ?? null,
    price: data?.article ?? null,
    say: (cents) => (data ? data.say(cents) : 'credits'),
    reload,
  };
}

/** The fresh read, as the gate and the window read it. */
function viewOf(options, balance) {
  const perDollar = Number(balance.credits_per_dollar) || 0;
  const of = (cents) => creditsOf(cents, perDollar);
  const estimate = articleEstimate(options);
  const article = !estimate
    ? { unpriced: true }
    : of(estimate.cents) === null
      ? null
      : { credits: of(estimate.cents), exact: estimate.exact };
  return {
    options,
    article,
    balance_credits: of(balance.balance_cents),
    say: (cents) => (of(cents) === null ? 'credits' : creditWordsOf(of(cents))),
  };
}
