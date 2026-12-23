/**
 * _pay-words.js — what the Payments page says about a Stripe account, in the website's words: one sentence per state of
 * what the product's clients can do now, what is wrong with a pair of keys, and what each step of the set-up needs.
 */

/** State → [the badge, its tone, the sentence]. */
export const STATES = {
  not_connected: [
    'Clients cannot pay yet',
    'muted',
    'Nobody can pay yet: connect a Stripe account or paste your own Stripe keys and checkout opens.',
  ],
  stopping: [
    'Clients can still pay for a few minutes',
    'warn',
    'Payments stop within a few minutes: your site is restarting without your Stripe keys. Until it has restarted, a buyer can still pay.',
  ],
  onboarding: [
    'Clients cannot pay yet',
    'warn',
    'Nobody can pay yet: your Stripe account is opened but its form is not finished. Finish it in Stripe and checkout opens the moment Stripe enables payments.',
  ],
  in_review: [
    'Clients cannot pay yet',
    'warn',
    'Nobody can pay yet: Stripe is checking the details you sent. There is nothing for you to do; checkout opens by itself when Stripe finishes.',
  ],
  enabled: [
    'Clients can pay',
    'ok',
    'Your clients can pay: checkout, subscriptions and invoices work. The money goes straight to your Stripe account; Stripe takes its fees there, and refunds and disputes are settled there.',
  ],
  restricted: [
    'Clients cannot pay',
    'bad',
    'Payments are paused by Stripe: your clients cannot pay until the reason below is resolved in your Stripe dashboard.',
  ],
  reconnect: [
    'Clients cannot pay yet',
    'warn',
    'Nobody can pay yet: this Stripe account was opened under an earlier setup. Press Connect Stripe to open a Stripe account of your own; it takes about three minutes.',
  ],
  keys_pending: [
    'Clients cannot pay yet',
    'warn',
    'Nobody can pay yet: your Stripe keys are saved, but your product has not received them. Save the keys again once your product is live and checkout opens.',
  ],
  keys_test: [
    'Test cards only',
    'warn',
    'Test mode: checkout works with Stripe test cards only (4242 4242 4242 4242); no real money moves. Switch to live keys to charge real cards.',
  ],
  keys_live: [
    'Clients can pay',
    'ok',
    'Your clients can pay with real cards: checkout, subscriptions and invoices run on your own Stripe account; the money is yours, no platform fee.',
  ],
};

export const VIA = {
  express: 'Connected with Stripe',
  connect: 'Connected with Stripe Connect',
  keys: 'Connected with your API keys',
};

const NEEDS = {
  business: 'Your business details',
  identity: 'Your identity',
  bank: 'Your bank account',
  terms: 'Accept Stripe’s terms',
  other: 'A few more details',
};
/** What Stripe still asks for, never its field names. */
export function needsOf(status) {
  const known = [...new Set((status.requirement_groups || []).filter((g) => NEEDS[g]))];
  if (known.length) return known.map((g) => NEEDS[g]);
  return status.requirements_due?.length ? [NEEDS.other] : [];
}

const SITES = { prod: 'Live site', dev: 'Test site' };
export const siteName = (env) => SITES[env] || 'Site';
export const STOPPING = {
  restarting: 'restarting without your keys',
  failed: 'could not restart, still holds your keys',
  paused: 'paused, it serves nobody; it starts without your keys',
  stopped: 'restarted without your keys',
};

/** What disconnecting does, line by line; own keys leave the site only when it has restarted. */
export const disconnectLines = (mode) => [
  'Your clients can no longer pay: checkout in your app stops until you connect Stripe again.',
  'Your plans stay here exactly as they are, ready for when you connect again.',
  'Your Stripe account is not deleted. Its balance, its payouts and its payment history stay yours, at Stripe.',
  ...(mode === 'keys'
    ? [
        'The keys you saved are removed from your app, and so is the webhook that was registered in your Stripe account.',
        'Your site restarts without the keys, which takes a few minutes. Until it has restarted, a buyer can still pay.',
      ]
    : []),
];

const modeOfKey = (key) => /^(?:pk|sk|rk)_(test|live)_/.exec(key)?.[1] || null;
const kindOfKey = (key) => /^(pk|sk|rk)_/.exec(key)?.[1] || null;

/** What is wrong with the two keys, each under its own field; `note` warns without stopping the save. */
export function keyProblems(publishable, secret, mode) {
  const pk = publishable.trim();
  const sk = secret.trim();
  const out = { publishable: null, secret: null, note: null };
  if (pk && ['sk', 'rk'].includes(kindOfKey(pk)))
    out.publishable = 'This is a secret key. It goes in the Secret key field below; the key that starts with pk_ goes here.';
  else if (pk && !(kindOfKey(pk) === 'pk' && modeOfKey(pk)))
    out.publishable = 'The publishable key starts with pk_test_ or pk_live_ (Developers › API keys).';
  if (sk && kindOfKey(sk) === 'pk')
    out.secret = 'This is a publishable key. It goes in the Publishable key field above; the key that starts with sk_ goes here.';
  else if (sk && !modeOfKey(sk)) out.secret = 'The secret key starts with sk_test_ or sk_live_ (or rk_ for a restricted key).';
  if (out.publishable || out.secret) return out;
  const found = modeOfKey(sk) || modeOfKey(pk);
  if (pk && sk && modeOfKey(pk) !== modeOfKey(sk)) out.secret = 'Both keys must be test keys or both live keys.';
  else if (found && found !== mode)
    out.secret =
      mode === 'test'
        ? 'These are live keys: choose Live, or paste your test keys to try the flow first.'
        : 'These are test keys: choose Test, or paste your live keys to take real payments.';
  else if (pk && sk && sk.length < pk.length)
    out.note = 'This key is shorter than your publishable key, so part of it may be missing. Copy it again in Stripe with its copy button.';
  return out;
}

const STEP_WORDS = {
  account_missing: 'Connect Stripe or save your own keys',
  account_onboarding: 'Account opened, the Stripe form is not finished',
  account_in_review: 'Stripe is checking your details',
  account_restricted: 'Stripe paused payments on this account',
  account_reconnect: 'This account must be connected again',
  account_enabled: 'Your Stripe account can take payments',
  account_keys_pending: 'Your own Stripe keys are saved, your product has not received them yet',
  account_keys_test: 'Your own Stripe keys are saved, in test mode',
  account_keys_live: 'Your own Stripe keys are saved',
  plans_none: 'No active plan yet',
  webhook_wait_account: 'Set up the Stripe account first',
  webhook_platform: 'Payments and renewals are reported to your app by itself',
  webhook_needs_deploy: 'Publish your app once so it hears about payments',
  webhook_registered: 'Your Stripe account reports payments and renewals to your app',
  webhook_not_registered: 'Your Stripe account does not report payments to your app yet',
  app_wait_account: 'Set up the Stripe account first',
  app_configured: 'Your app carries its payment settings',
  app_needs_deploy: 'Publish your app once so it picks the payment settings up',
};
export const STEP_NAMES = {
  account: 'Stripe account',
  plans: 'Plans & products',
  webhook: 'Events from Stripe',
  environment: 'Your app',
};
export function stepWords(step) {
  const count = Number(step.count) || 0;
  const sells = Number(step.sellable) || 0;
  if (step.code === 'plans_wait_account')
    return count === 1 ? 'Your plan is waiting for your Stripe account' : 'Your plans are waiting for your Stripe account';
  if (step.code === 'plans_not_in_stripe')
    return count === 1
      ? 'Your active plan is not in Stripe yet, so nobody can buy it'
      : 'None of your active plans is in Stripe yet, so nobody can buy them';
  if (step.code === 'plans_partly') return `${sells} of ${count} active plans can be bought; the others are not in Stripe yet`;
  if (step.code === 'plans_ready') return `${sells} ${sells === 1 ? 'plan' : 'plans'} your clients can buy`;
  return STEP_WORDS[step.code] || step.detail;
}

export const CURRENCIES = {
  eur: 'EUR · Euro',
  usd: 'USD · US dollar',
  gbp: 'GBP · British pound',
  chf: 'CHF · Swiss franc',
  sek: 'SEK · Swedish krona',
  nok: 'NOK · Norwegian krone',
  dkk: 'DKK · Danish krone',
  pln: 'PLN · Polish zloty',
  czk: 'CZK · Czech koruna',
  ron: 'RON · Romanian leu',
  bgn: 'BGN · Bulgarian lev',
  cad: 'CAD · Canadian dollar',
  aud: 'AUD · Australian dollar',
  nzd: 'NZD · New Zealand dollar',
  brl: 'BRL · Brazilian real',
  mxn: 'MXN · Mexican peso',
  sgd: 'SGD · Singapore dollar',
  hkd: 'HKD · Hong Kong dollar',
  inr: 'INR · Indian rupee',
  aed: 'AED · UAE dirham',
  ils: 'ILS · Israeli shekel',
  try: 'TRY · Turkish lira',
  zar: 'ZAR · South African rand',
};
export const BILLING = { one_off: 'One-off', month: 'Monthly', year: 'Yearly', week: 'Weekly', day: 'Daily' };

const PROBLEMS = {
  key: [
    'Stripe key not accepted',
    'Stripe no longer accepts the secret key saved here. Disconnect Stripe above and save your keys again; your plans are sent to Stripe by themselves then.',
  ],
  permission: [
    'Stripe key cannot add plans',
    'The Stripe key saved here is not allowed to create products and prices. Disconnect Stripe above and save a standard secret key; your plans are sent to Stripe by themselves then.',
  ],
  unavailable: ['Stripe did not answer', 'Stripe did not answer when this plan was sent. Nothing is wrong with the plan: try again.'],
  refused: [
    'Stripe did not accept this plan',
    'Stripe did not accept this plan as it is written. Change its price, currency or billing period and save it again.',
  ],
  platform: [
    'Not sent to Stripe',
    'This plan did not reach Stripe because of a fault on our side, not yours and not Stripe’s. Try again; if it fails again, write to support and we fix it.',
  ],
};

/** Where one plan stands with Stripe: the badge, why, and whether sending it again can help. */
export function planSync(plan, status) {
  const mode = status.mode || null;
  if (!mode)
    return {
      label: 'Waiting for your Stripe account',
      tone: 'muted',
      words: 'Connect Stripe or save your keys above; this plan is sent to Stripe by itself then.',
    };
  const connected = mode === 'express' || mode === 'connect';
  const blocked =
    plan.active === false
      ? ''
      : status.can_pay === false
        ? 'Nobody can buy this plan yet: your Stripe account above cannot take payments.'
        : plan.stripe_price_id && !plan.stripe_sync_error
          ? ''
          : connected
            ? 'Your clients can still buy it: checkout charges the price shown here.'
            : 'Until it is in Stripe, your clients cannot buy this plan.';
  if (plan.stripe_sync_error) {
    let problem = PROBLEMS[plan.stripe_sync_problem] ? plan.stripe_sync_problem : 'platform';
    // (on a connected account the key is Orkosi's, so a key that is refused is ours to mend)
    if (connected && (problem === 'key' || problem === 'permission')) problem = 'platform';
    const [label, words] = PROBLEMS[problem];
    return {
      label,
      tone: 'bad',
      words: `${words} ${blocked}`.trim(),
      again: problem !== 'key' && problem !== 'permission' ? 'Try again' : '',
    };
  }
  if (plan.stripe_price_id) return { label: 'In Stripe', tone: 'ok', words: blocked };
  return { label: 'Not in Stripe yet', tone: 'warn', words: blocked, again: 'Send to Stripe' };
}
