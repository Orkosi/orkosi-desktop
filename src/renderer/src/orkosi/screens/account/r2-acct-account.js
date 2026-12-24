/**
 * r2-acct-account.js — what the account pages work out themselves: who did a thing and what a spend charged and
 * gave back (Activity), the tiles and the price line of the products (Products and brands, a port of the website's
 * Brands/BrandDashboard.jsx and lib/next-product-quote.js startSentence), and the week of an agent's credits
 * (Agents, PersonaAgents/SpendCard.jsx). No React, no formatting beyond what is handed in.
 */

const known = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// ── Activity ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Who did it: you, the teammate by name, a teammate without one, else Orkosi (a row without a person is Orkosi's). */
export function whoOf(row, me) {
  if (row?.actor_user_id !== null && row?.actor_user_id !== undefined) {
    return String(row.actor_user_id) === String(me) ? 'You' : row.actor || 'A teammate';
  }
  return 'Orkosi';
}

/**
 * What a spend charged and gave back, after the net: "(220 credits charged, 40 credits refunded)" when the server
 * says both and something was refunded; '' otherwise. `credits(cents)` says an amount of ledger cents.
 */
export function chargedSuffix(details, credits) {
  const refunded = Math.abs(known(details?.refunded_cents) || 0);
  const spent = known(details?.spent_cents);
  if (!(refunded > 0) || spent === null) return '';
  return ` (${credits(Math.abs(spent))} charged, ${credits(refunded)} refunded)`;
}

/** The second line of a row: when · who · kind. */
export function secondLine(whenWords, who, kindLabel) {
  return [whenWords, who, kindLabel].filter(Boolean).join(' · ');
}

// ── Products and brands ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The three tiles: brands, products, and what they cost a month together from each product's own `price_usd_month`.
 * The cost is null when no product carries a price (an older payload): the tile says so, never $0.
 */
export function productTiles(brands, loose) {
  const list = Array.isArray(brands) ? brands : [];
  const inBrands = list.flatMap((b) => (Array.isArray(b.products) ? b.products : []));
  const all = [...inBrands, ...(Array.isArray(loose) ? loose : [])];
  const priced = all.map((p) => known(p?.price_usd_month)).filter((n) => n !== null);
  return {
    brands: list.length,
    products: all.length,
    monthlyUsd: priced.length > 0 ? priced.reduce((sum, n) => sum + n, 0) : null,
  };
}

/** One brand's monthly total from its products' prices; null when none carries one. */
export function brandMonthlyUsd(brand) {
  const priced = (Array.isArray(brand?.products) ? brand.products : []).map((p) => known(p?.price_usd_month)).filter((n) => n !== null);
  return priced.length > 0 ? priced.reduce((sum, n) => sum + n, 0) : null;
}

/** The price line of a product: "$49 a month · Pro plan", the plan alone, the price alone, or ''. `money(cents)` prints. */
export function priceLine(product, money) {
  const usd = known(product?.price_usd_month);
  const plan = product?.tier_name ? `${product.tier_name} plan` : '';
  const price = usd === null ? '' : `${money(Math.round(usd * 100))} a month`;
  return [price, plan].filter(Boolean).join(' · ');
}

/**
 * What starting the next product does to the bill, from GET /billing/products/quote: the server's own sentence when
 * it sends one; else the kind read as the website reads it. '' when there is nothing to say (the product is
 * included and the plan is not paid).
 */
export function startWords(quote, money) {
  if (!quote) return '';
  if (quote.message) return String(quote.message);
  if (quote.kind === 'billed_line' && quote.line) {
    const plan = quote.line.tier_name || quote.line.tier || 'its plan';
    const price = known(quote.line.monthly_cents) === null ? '' : `: ${money(quote.line.monthly_cents)} a month`;
    return quote.charge?.state === 'not_charged'
      ? `The next product starts on ${plan}${price}. Nothing is charged for it today; it is listed as not billed yet under Billing until it is on your invoice.`
      : `The next product starts on ${plan}${price}, charged to the card on file the moment it starts.`;
  }
  if (quote.kind === 'not_allowed') return 'This workspace pays only for credits. Pick a plan to add a product.';
  return quote.plan?.paid ? 'Already paid for: the next product adds nothing to what you pay each month.' : '';
}

// ── Agents ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The week of credits: one bar per day the server names, the total, and whether anything was spent. */
export function weekOfCredits(daily) {
  const rows = Array.isArray(daily) ? daily : [];
  const points = rows.map((d) => ({ x: d.day, y: known(d.credits_cents) ?? 0, turns: known(d.turns) ?? 0 }));
  const totalCents = points.reduce((sum, p) => sum + p.y, 0);
  const turns = points.reduce((sum, p) => sum + p.turns, 0);
  return { points, totalCents, turns, days: points.length, empty: points.length === 0 || totalCents === 0 };
}
