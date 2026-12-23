/**
 * api/r2-integ.mjs — what the second round of Integrations and Widgets adds to the stand-in. No route of its own:
 * every route of the area is answered by integrations.mjs. This file only widens that file's seed (a seed is merged
 * by name, and this file loads after it): more payments of the product's customers, so the dashboard over them has
 * bars to draw, and a Connect rail with a limit, so its meter has something to show. The first payment stays the
 * one integrations.mjs seeds (`pi_1`, newest), which its test refunds. Every row is in the shape of the real
 * server (routes/customer-apps/seller-payments.js listPayments; routes/customer-apps/stripe.js rail).
 */

const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const customer = (id, name, email) => ({ id, name, email });
const MARTA = customer('cus_1', 'Marta Reis', 'marta@quay.test');
const TOM = customer('cus_2', 'Tom Hale', 'tom@quay.test');
const INES = customer('cus_3', 'Inês Costa', 'ines@quay.test');

const paid = (id, amount, daysAgo, who, description, more = {}) => ({
  id,
  amount,
  amount_refunded: 0,
  refundable: amount,
  currency: 'eur',
  paid_at: at(-daysAgo),
  description,
  customer: who,
  disputed: false,
  refund_here: true,
  receipt_url: null,
  ...more,
});

export const seed = () => ({
  // the same account as integrations.mjs seeds (no account yet), with the Connect rail limited by the plan: the
  // route that connects it keeps the rail, so the meter has its figures once the account is on
  integStripe: {
    connected: false,
    mode: null,
    publishable_key: null,
    secret_key_set: false,
    connect_available: true,
    express_available: true,
    charges_enabled: false,
    payouts_enabled: false,
    details_submitted: false,
    requirements_due: [],
    requirement_groups: [],
    status_synced_at: null,
    test_charge: null,
    webhook_registered: null,
    stopping: null,
    state: 'not_connected',
    reason: null,
    can_pay: false,
    test_mode: false,
    rail: {
      rail: 'stripe_connect',
      allowed: true,
      cap_cents: 100000,
      revenue_cents: 25000,
      remaining_cents: 75000,
      limited: true,
      capped: false,
    },
    environments: [],
    fee_percent: 0,
  },
  integPaid: [
    paid('pi_1', 4200, 3, MARTA, 'Coffee box'),
    paid('pi_2', 1900, 9, INES, 'Coffee club'),
    paid('pi_3', 4200, 16, TOM, 'Coffee box', { amount_refunded: 4200, refundable: 0 }),
    paid('pi_4', 1900, 23, MARTA, 'Coffee club'),
    paid('pi_5', 8400, 31, INES, 'Two coffee boxes', { amount_refunded: 4200, refundable: 4200 }),
    paid('pi_6', 1900, 44, TOM, 'Coffee club'),
    paid('pi_7', 4200, 58, INES, 'Coffee box', { refund_here: false }),
    paid('pi_8', 1900, 72, MARTA, 'Coffee club'),
    paid('pi_9', 4200, 86, TOM, 'Coffee box'),
  ],
});

export const routes = {};
