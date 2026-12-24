/**
 * r2-home-revenue.js — the pure half of the Revenue widget, as the website's dashboard/MoneySection.jsx and
 * RevenueRailMeter.jsx: the recurring revenue of the connected account (GET …/insights/revenue), the steps to the
 * first money with their count (the server's own `steps`), and the Orkosi Stripe rail against its lifetime limit
 * (GET …/stripe/status `rail`). Figures are the server's; the only ratios are done over total and used over cap.
 */
import { paymentsFacts } from './r2-home-model.js';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * The headline of the card: the monthly recurring revenue when a client can pay and the account reported it, else
 * what stands in its way. `mrr` null = not reported, never 0.
 * @param {object|null|undefined} revenue GET …/insights/revenue
 */
export function revenueFigure(revenue) {
  const pay = paymentsFacts(revenue?.stripe);
  const raw = revenue?.mrr_cents ?? revenue?.income?.mrr_cents;
  const mrr = pay.canPay && raw !== null && raw !== undefined && Number.isFinite(Number(raw)) ? Number(raw) : null;
  return {
    connected: pay.canPay,
    waiting: pay.waiting,
    state: pay.state,
    mrr,
    currency: revenue?.income?.currency || 'USD',
    caption: pay.canPay
      ? mrr !== null
        ? 'Monthly recurring revenue'
        : 'Payments connected · recurring revenue not reported yet'
      : pay.waiting
        ? pay.label
        : 'No payments connected yet',
    sentence: pay.sentence,
    cta: pay.cta,
  };
}

/** The steps done of the steps there are; a step still being read (done null) is not done. */
export function stepsProgress(steps) {
  const rows = Array.isArray(steps) ? steps : [];
  const total = rows.length;
  const done = rows.filter((s) => s.done === true).length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0, complete: total > 0 && done === total };
}

/**
 * The rail meter: what the product took through Orkosi's Stripe rail against the plan's lifetime limit. null when
 * the account is not Orkosi's rail (own keys carry no limit) or the server said nothing of it.
 * @param {object|null|undefined} status GET …/stripe/status
 * @returns {{ allowed: boolean, unlimited: boolean, capped: boolean, used: number, cap: number, held: number, left: number, pct: number }|null}
 */
export function railMeter(status) {
  const rail = status?.rail;
  if (!rail || (status.mode !== 'express' && status.mode !== 'connect')) return null;
  const used = num(rail.revenue_cents);
  const cap = num(rail.cap_cents);
  const held = num(rail.held_cents);
  const unlimited = Boolean(rail.exempt) || !(cap > 0);
  return {
    allowed: Boolean(rail.allowed),
    unlimited,
    capped: Boolean(rail.capped),
    used,
    cap,
    held,
    left: unlimited ? null : Math.max(0, cap - used - held),
    pct: cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 0,
  };
}
