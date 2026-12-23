/**
 * _change-words.js — what a change of plan does and costs, said before it is pressed: from the server's preview of
 * the workspace's plan (GET /billing/change-plan/preview) or of one product's (GET /billing/products/:id/preview).
 * The sentences are the website's; every amount is the preview's.
 */
import { fmt } from '../../kit.jsx';
import { credits, count, known, period, usd } from './_words.js';

// ── the plan of the workspace ─────────────────────────────────────────────────────────────────────────────────────

export function changeRows(p) {
  if (p.effective === 'checkout')
    return [
      ['What changes', p.from_name === p.to_name ? p.to_name : `${p.from_name || p.from} to ${p.to_name || p.to}`],
      ['Billing', period(p.interval) === 'yearly' ? 'Yearly' : 'Monthly'],
      ['Payment', 'You see the price with its tax and pay on the payment page. Nothing is charged before that.'],
    ];
  const upgrade = p.direction === 'upgrade';
  const now = p.bills_now ?? upgrade;
  const booked = p.effective ? p.effective === 'at_period_end' : !upgrade;
  const when = fmt.date(p.effective_at);
  const from = p.from_name || p.from;
  const to = p.to_name || p.to;
  const what =
    p.direction === 'interval'
      ? `${to}: ${period(p.from_interval)} to ${period(p.interval)} billing`
      : p.interval_changes
        ? `${from} (${period(p.from_interval)}) to ${to} (${period(p.interval)})`
        : `${from} to ${to}`;
  const tax = Number(p.tax_today_cents) || 0;
  const today = !now
    ? 'Nothing'
    : known(p.charge_today_cents) === null
      ? 'The difference for the rest of this period, shown on your invoice'
      : `${usd(p.charge_today_cents)}${tax > 0 ? `, ${usd(tax)} tax included` : ''}`;
  return [
    ['What changes', what],
    ['For', p.per_product && p.product_name ? p.product_name : ''],
    ['Billed today', today],
    [
      'Then',
      p.next_price_label
        ? `${p.next_price_label} plus VAT where it applies, from ${booked ? when || 'the end of the billing period' : 'the next renewal'}`
        : '',
    ],
    ['Takes effect', booked ? (when ? `On ${when}, when the period you paid for ends` : 'At the end of the billing period') : 'Right away'],
    [
      'Credits',
      Number(p.credits_now) > 0 ? `${credits(p.credits_now)} now, then ${p.credits_label || 'every month'}` : p.credits_label || '',
    ],
  ];
}

export const changeBlocker = (p) =>
  p.payer === 'other'
    ? 'This subscription is paid by another member; only they can change it.'
    : p.direction === 'same'
      ? 'You are already on this plan.'
      : null;

export function changeButton(p) {
  const name = p.to_name || p.to;
  if (p.effective === 'checkout') return 'Pay in your browser';
  if (p.effective === 'at_period_end')
    return p.direction === 'interval' ? `Book ${period(p.interval)} billing for the period end` : `Switch to ${name} at the period end`;
  if (p.bills_now && Number(p.charge_today_cents) > 0) return `Pay ${usd(p.charge_today_cents)} now`;
  return p.direction === 'interval' ? `Switch to ${period(p.interval)} billing` : `Switch to ${name}`;
}

// ── the plan of one product ───────────────────────────────────────────────────────────────────────────────────────

/** What the card pays today, or null when the server could not say. */
export function chargedToday(pick) {
  const c = pick?.charge || {};
  if (c.state !== 'charged') {
    if (!pick?.ack || c.reason === 'nothing_to_charge') return 'Nothing';
    return c.reason === 'mirror_off' ? 'Nothing today: this subscription is listed as not billed yet until it is on your invoice' : null;
  }
  if (Number(c.credit_cents) > 0)
    return `Nothing. This change leaves a credit of ${usd(c.credit_cents)} on your subscription, taken off your next invoice.`;
  const today = known(c.today_cents);
  const total = known(c.total_cents);
  const tax = Number(c.tax_cents) || 0;
  const span = c.full_price ? 'for its first month' : 'pro rata for the rest of this period';
  if (today === null || today < 0) return null;
  if (total === null || total < 0) return today > 0 ? `${usd(today)} ${span}, plus tax where it applies` : 'Nothing';
  if (total === 0) return today > 0 ? 'Nothing on your card: it is paid from the credit on your billing account' : 'Nothing';
  return tax > 0 && total === today + tax ? `${usd(total)}: ${usd(today)} ${span} plus ${usd(tax)} tax` : `${usd(total)} ${span}`;
}

export function pickBlocker(pick) {
  if (pick.already) return `${pick.product_name || 'This product'} is already on ${pick.to?.tier_name || 'this plan'}. Nothing is charged.`;
  if (chargedToday(pick) !== null) return null;
  const reason = pick.charge?.state === 'not_charged' ? pick.charge.reason : null;
  if (reason === 'no_live_subscription')
    return 'This account has no active subscription to charge this plan to. Pick a plan on the Plans tab first, then pick the plan for this product here.';
  if (reason === 'stripe_refused' || reason === 'no_stripe_price')
    return 'This plan cannot be charged right now, so nothing was changed and nothing was charged. Try again in a few minutes, or contact support.';
  return 'The amount charged today could not be worked out just now, so there is nothing to confirm yet. Nothing was charged. Try again.';
}

export function pickRows(pick) {
  if (pick.already) return [];
  const from = pick.from || {};
  const to = pick.to || {};
  const c = pick.charge || {};
  const paying = Number(from.monthly_cents) > 0;
  const leaves = (pick.kind === 'stop' || pick.kind === 'downgrade') && paying;
  return [
    ['Product', pick.product_name],
    [
      'Plan',
      pick.kind === 'start' || !from.tier_name || from.tier_name === to.tier_name ? to.tier_name : `${from.tier_name} to ${to.tier_name}`,
    ],
    ['Charged today', chargedToday(pick) ?? 'Not known yet'],
    [
      'Card',
      pick.ack && known(c.today_cents) > 0
        ? c.card_last4
          ? `${fmt.words(c.card_brand) || 'Card'} ending ${c.card_last4}`
          : 'The card on file'
        : '',
    ],
    [
      'Then',
      pick.ack
        ? `${usd(to.monthly_cents)} a month plus VAT where it applies, for this product only`
        : pick.kind === 'covered'
          ? 'Nothing more: your subscription already pays for this product'
          : `Nothing: ${to.tier_name} has no monthly price`,
    ],
    ['What stops', leaves ? `The ${from.tier_name} subscription of ${usd(from.monthly_cents)} a month stops now.` : ''],
    [
      'Credits',
      pick.kind === 'stop'
        ? 'Its monthly credits are no longer added. The credits you have stay.'
        : Number(to.credits_per_month) > 0
          ? `${count(to.credits_per_month)} a month`
          : `None: ${to.tier_name} adds no monthly credits. The credits you have stay.`,
    ],
  ];
}

export function pickTitle(pick) {
  const product = pick.product_name || 'this product';
  const plan = pick.to?.tier_name || 'this plan';
  if (pick.already) return `${product} is already on ${plan}`;
  if (pick.kind === 'stop' || pick.kind === 'downgrade') return `Move ${product} to ${plan}?`;
  return pick.kind === 'start' ? `Start ${plan} for ${product}?` : `Change ${product} to ${plan}?`;
}

export function pickButton(pick) {
  const c = pick.charge || {};
  const plan = pick.to?.tier_name || 'this plan';
  if (c.state === 'charged' && !(Number(c.credit_cents) > 0)) {
    if (known(c.total_cents) > 0) return `Pay ${usd(c.total_cents)} now`;
    if (pick.ack && known(c.total_cents) === null && known(c.today_cents) > 0) return `Pay ${usd(c.today_cents)} plus tax now`;
  }
  return pick.kind === 'stop' || pick.kind === 'downgrade' ? `Move to ${plan}` : `Switch to ${plan}`;
}

/** What was charged, after the change went through. */
export function pickDone(name, plan, charge) {
  const paid = known(charge?.paid_cents);
  const lead = `${name} is on ${plan}.`;
  if (charge?.state !== 'charged') return lead;
  if (paid === 0) return `${lead} Nothing was charged to your card today.`;
  return paid > 0 ? `${lead} ${usd(paid)} was charged to your card today.` : `${lead} The charge is on your invoice.`;
}
