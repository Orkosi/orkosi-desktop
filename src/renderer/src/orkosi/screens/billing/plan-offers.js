/** Separate the store managing a subscription from the payment card used for other purchases. */
export function storeOf(sub) {
  if (sub?.seller === 'app_store')
    return { name: 'App Store', steps: 'On your iPhone or iPad, open Settings, tap your name, then Subscriptions and choose Orkosi.' };
  if (sub?.seller === 'google_play')
    return { name: 'Google Play', steps: 'In Google Play, tap your profile, then Payments & subscriptions, Subscriptions and Orkosi.' };
  return null;
}

export function paidPlan(sub) {
  if (!sub || sub.plan_active === false || ['canceled', 'cancelled', 'expired', 'incomplete_expired'].includes(sub.status)) return false;
  return Boolean(
    sub.stripe_subscription_id || (storeOf(sub) && (sub.plan_active === true || ['active', 'trialing', 'past_due'].includes(sub.status))),
  );
}

/** The call offer lives beside the pricing rows. Never put it in a self-service tier picker. */
export function planOffers(rows, meta, tiers, current) {
  const yearly = new Map(tiers.map((t) => [t.slug, t]));
  const plans = rows
    .filter((t) => t.slug === current || (t.pricing_model !== 'custom' && Number(t.price_cents) > 0))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const offer = meta?.agency;
  if (offer?.sold_by === 'call' && offer.name && offer.slug && Number(offer.price_cents) > 0 && !plans.some((t) => t.slug === offer.slug))
    plans.push(offer);
  return plans.map((plan) => {
    const term = yearly.get(plan.slug);
    const annual = meta?.yearly?.enabled === false ? null : (plan.yearly?.price_cents ?? term?.annual_price_cents ?? null);
    return { ...plan, annual_price_cents: annual, saves: plan.yearly?.savings_pct ?? term?.annual_savings_percent ?? null };
  });
}
