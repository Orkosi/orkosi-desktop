/**
 * r2-acct-plan.js — what the Plan overview says, worked out from the server's answers and nothing else. A port of
 * the website's Billing overview (pages/BillingDashboard/components/OverviewCards.jsx, PlanUsageRows.jsx,
 * utils/usedWindow.js): the plan tile is built from every product's own line, never from one plan name standing
 * for several products; the "used" tile names the window the server counts from; the usage rows carry the plan's
 * own numbers. No React, no formatting: the screen prints these through fmt.*.
 */
/** A number the server sent, else null (the same reading as _words.js `known`, which this file cannot import: it pulls in the kit). */
const known = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * Where one product stands, from its line of GET /billing/products.
 * @returns {'trial'|'paused'|'ending'|'unbilled'|'plan'}
 */
export function lineStanding(line) {
  if (line?.card_trial?.ends_at || line?.trial) return 'trial';
  if (line?.trial_expired || line?.cancelled || line?.paused) return 'paused';
  if (line?.cancel_at) return 'ending';
  if (line?.extra && !line?.billed && !line?.paid_pending) return 'unbilled';
  return 'plan';
}

/** "2 on Starter, 1 on Pro": the plans of the products that are on one. */
export function planMix(lines) {
  const byPlan = new Map();
  for (const line of lines) {
    const name = line.tier_name || line.tier || '';
    byPlan.set(name, (byPlan.get(name) || 0) + 1);
  }
  return [...byPlan.entries()].map(([name, n]) => (name ? `${n} on ${name}` : `${n}`)).join(', ');
}

/**
 * Several products: how many are on a plan, which plans, what they cost a month together and how many are not on
 * one. `money(cents)` prints the total. Null with fewer than two lines.
 * @returns {{ value: string, parts: string[] }|null}
 */
export function severalOnPlans(productLines, money) {
  const lines = Array.isArray(productLines?.lines) ? productLines.lines : [];
  if (lines.length < 2) return null;
  const on = lines.filter((l) => lineStanding(l) === 'plan');
  const count = (standing) => lines.filter((l) => lineStanding(l) === standing).length;
  const rest = [
    [count('trial'), (n) => `${n} on a free trial`],
    [count('unbilled'), (n) => `${n} not billed yet`],
    [count('ending'), (n) => `${n} ending`],
    [count('paused'), (n) => `${n} paused`],
  ]
    .filter(([n]) => n > 0)
    .map(([n, words]) => words(n));
  const total = known(productLines.monthly_total_cents) === null ? null : `${money(productLines.monthly_total_cents)} a month in total`;
  return {
    value: on.length === 1 ? '1 product on a plan' : `${on.length} products on a plan`,
    parts: [planMix(on), total, ...rest].filter(Boolean),
  };
}

/** One product that is not simply on a plan: what the tile says about it instead of a price. */
function lineWords(line, date) {
  const standing = lineStanding(line);
  if (standing === 'trial') {
    const until = date(line.card_trial?.ends_at || line.trial_ends_at);
    return until ? `free trial until ${until}` : 'on a free trial';
  }
  if (standing === 'paused') return line.cancelled ? 'cancelled and paused' : line.trial_expired ? 'trial ended, paused' : 'paused';
  if (standing === 'ending') return `ends ${date(line.cancel_at) || 'soon'}`;
  return 'not billed yet';
}

/**
 * The plan in force as the tile says it: its name, what it costs and gives, what happens next.
 * `live` and `ending` are the screen's reading of the subscription; `date(value)` prints a day.
 * @returns {{ value: string, hint: string, tone: string|undefined, state: 'ended'|'ending'|'past_due'|'active', then: string|null }}
 */
export function planStatus(sub, { live, ending }, date) {
  const name = sub?.tier_name || (sub?.tier ? String(sub.tier)[0].toUpperCase() + String(sub.tier).slice(1) : '');
  const when = date(sub?.current_period_end) || null;
  const price = [sub?.price_label, (live && sub?.credit_allowance?.label) || sub?.credits_label].filter(Boolean).join(' · ');
  if (!live && sub?.paid_ended_at) {
    const ended = date(sub.paid_ended_at) || when;
    return {
      value: 'No active plan',
      hint: `Your paid plan ended${ended ? ` on ${ended}` : ''}. Pick a plan to continue.`,
      tone: 'muted',
      state: 'ended',
      then: null,
    };
  }
  if (ending) {
    const ends = `ends ${when || 'at period end'}`;
    return { value: name, hint: [price, ends].filter(Boolean).join(' · '), tone: 'warn', state: 'ending', then: ends };
  }
  if (sub?.status === 'past_due') {
    const overdue = 'payment overdue: update your card';
    return { value: name, hint: [price, overdue].filter(Boolean).join(' · '), tone: 'warn', state: 'past_due', then: overdue };
  }
  const booked = sub?.pending_downgrade;
  const next = booked ? booked.name || booked.to_name || booked.to || booked.tier || sub.pending_tier : null;
  if (next && next !== name) {
    const moves = `moves to ${next} on ${date(booked.effective_at || booked.at) || when || 'the next renewal'}`;
    return { value: name, hint: [price, moves].filter(Boolean).join(' · '), tone: undefined, state: 'active', then: `${name} ${moves}` };
  }
  const renews = live && sub?.stripe_subscription_id && when ? when : null;
  return {
    value: name || 'No paid plan',
    hint: renews ? [price, `renews ${renews}`].filter(Boolean).join(' · ') : price,
    tone: undefined,
    state: 'active',
    then: renews ? `renews ${renews}` : null,
  };
}

/**
 * The Plan tile: one product reads its own name and standing; several read how many are on a plan and what they
 * cost together; no lines read the subscription alone.
 */
export function planTile(sub, productLines, reading, { date, money }) {
  const base = planStatus(sub, reading, date);
  const lines = Array.isArray(productLines?.lines) ? productLines.lines : [];
  if (lines.length === 0 || base.state === 'ended') return base;
  if (lines.length === 1) {
    const [line] = lines;
    const name = line.name || 'Your product';
    if (lineStanding(line) === 'plan' && (line.on_plan_subscription || line.tier === productLines.plan)) {
      return { ...base, hint: `${name} · ${base.hint}` };
    }
    return {
      ...base,
      value: line.tier_name || base.value,
      hint: `${name} · ${lineWords(line, date)}`,
      tone: lineStanding(line) === 'plan' ? base.tone : 'warn',
    };
  }
  const several = severalOnPlans(productLines, money);
  return { ...base, value: several.value, hint: [...several.parts, base.then].filter(Boolean).join(' · ') };
}

/**
 * The window the "used" tile covers, from GET /billing/dashboard/balance `period_from` / `period_kind`.
 * `since(from, kind)` prints the instant. An older payload names no window.
 * @returns {{ label: string, hint: string }}
 */
export function usedWindow(balance, since) {
  const from = balance?.period_from;
  if (!from) return { label: 'This period', hint: 'Credits used in the current billing period' };
  const words = since(from, balance.period_kind);
  if (balance.period_kind === 'subscription') {
    return { label: `Used since ${words}`, hint: "Credits used since your plan's current period began" };
  }
  return { label: `Used since ${words}`, hint: 'Credits used this calendar month (UTC)' };
}

/** What the period used, in cents of credits; an older payload carries only the dollar figure. Null when neither. */
export function periodUsedCents(balance) {
  const cents = known(balance?.current_month_spend_cents);
  if (cents !== null) return cents;
  const usd = known(balance?.current_month_spend_usd);
  return usd === null ? null : Math.round(usd * 100);
}

/**
 * The balance tile's figures from GET /credits/balance: the balance and what the account received, in credits
 * (cents × credits a dollar ÷ 100); the balance's worth in cents. A figure the server did not send is null.
 */
export function balanceFigures(creditBalance) {
  const perDollar = known(creditBalance?.credits_per_dollar);
  const toCredits = (cents) => (known(cents) === null || perDollar === null ? null : Math.round((Number(cents) * perDollar) / 100));
  const balanceCents = known(creditBalance?.balance_cents);
  const receivedCents = known(creditBalance?.lifetime_deposited_cents);
  return {
    perDollar,
    balanceCents,
    balanceCredits: toCredits(balanceCents),
    receivedCredits: receivedCents !== null && receivedCents > 0 ? toCredits(receivedCents) : null,
  };
}

/** The products row: the count, how many are on a paid plan, which are not. */
export function productsRow(summary, allowance) {
  const current = known(summary?.usage?.products?.current);
  const onPlan = known(allowance?.products);
  const notOnPlan = Array.isArray(allowance?.not_on_plan) ? allowance.not_on_plan : [];
  const lines = [];
  if (onPlan !== null && onPlan > 0 && notOnPlan.length > 0) {
    lines.push(
      onPlan === 1
        ? '1 product is on a paid plan and adds monthly credits.'
        : `${onPlan} products are on a paid plan and add monthly credits.`,
    );
  }
  if (notOnPlan.length > 0) {
    const names = notOnPlan.map((p) => p.name || `product ${p.customer_app_id}`).join(', ');
    lines.push(
      notOnPlan.length === 1
        ? `Not on a paid plan, so it adds no monthly credits: ${names}.`
        : `Not on a paid plan, so they add no monthly credits: ${names}.`,
    );
  }
  return { current, lines };
}

/** "8 running, 10 waiting to start, 2 being checked" from the split the server sends; '' when it sends none. */
export function splitWords(data, open) {
  if (data?.running === undefined || data?.waiting === undefined) return '';
  const running = known(data.running) || 0;
  const waiting = known(data.waiting) || 0;
  const rest = Math.max(0, open - running - waiting);
  const parts = [`${running} running`, `${waiting} waiting to start`];
  if (rest > 0) parts.push(`${rest} being checked`);
  return parts.join(', ');
}

/**
 * The open-tasks row: the count against the number the plan sets (GET /billing/plan-summary `usage.open_tasks`,
 * the same number POST /tasks refuses with). `limit` null = the plan sets none; `toFinish` how many must finish
 * before a new task is accepted; `share` the ratio for the meter (null without a limit).
 */
export function openTasksRow(data) {
  const open = known(data?.current) ?? 0;
  const limit = data?.unlimited || known(data?.limit) === null ? null : known(data.limit);
  const split = splitWords(data, open);
  if (limit === null) {
    return {
      open,
      limit: null,
      share: null,
      toFinish: 0,
      lines: [
        'This workspace has no limit on how many agent tasks are open at once. Each task uses credits as it runs.',
        split && open > 0 ? `Open now: ${split}.` : null,
      ].filter(Boolean),
    };
  }
  const toFinish = known(data?.to_finish) ?? Math.max(0, open + 1 - limit);
  const limitWords = `${limit} agent ${limit === 1 ? 'task' : 'tasks'}`;
  const rule =
    toFinish > 0
      ? `Your plan accepts a task you add while fewer than ${limitWords} are open. ${open} ${open === 1 ? 'is' : 'are'} open now, so a new task is accepted once ${toFinish} of them ${toFinish === 1 ? 'finishes' : 'finish'}.`
      : `Your plan accepts a task you add while fewer than ${limitWords} are open. There is no monthly number of tasks: each task uses credits as it runs.`;
  return {
    open,
    limit,
    share: limit > 0 ? Math.min(open / limit, 1) : 1,
    toFinish,
    lines: [
      rule,
      split && open > 0 ? `Open now: ${split}.` : null,
      open > limit
        ? `The tasks Orkosi creates to set up a product are not held back by this number, so more than ${limit} can be open.`
        : null,
    ].filter(Boolean),
  };
}
