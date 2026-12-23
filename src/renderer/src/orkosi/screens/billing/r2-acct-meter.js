/**
 * r2-acct-meter.js — what the Meter tab says about the month's usage alerts and the hosting spending limit, from
 * GET /billing/meter `alerts` and `spend_cap` (lib/infra-billing getActiveAlerts, lib/infra-spend-cap
 * spendCapStatus). A port of the website's InfraMeter alert words and SpendCapCard. No React, no formatting.
 */

const known = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * The alerts worth saying: not yet acknowledged, and only when the meter the page shows has really reached the
 * threshold (an alert row is raised on the calendar month against one plan). Credits say what happens next: work
 * goes on from the balance, never "limit reached".
 * @returns {Array<{ metric: string, threshold_pct: number, words: string, plan: boolean }>}
 */
export function alertRows(alerts, meters) {
  return (Array.isArray(alerts) ? alerts : [])
    .filter((a) => !a.acknowledged)
    .map((a) => {
      const pct = known(a.threshold_pct) || 0;
      const meter = meters?.[a.metric];
      const label = meter?.label || a.label || a.metric;
      const reached = meter
        ? (known(meter.percentage) ?? (known(meter.included) > 0 ? (Number(meter.used) / Number(meter.included)) * 100 : null))
        : null;
      if (reached !== null && reached < pct) return null;
      if (meter?.ledger_priced || a.metric === 'ai_credits') {
        return {
          metric: a.metric,
          threshold_pct: pct,
          plan: false,
          words:
            pct >= 100
              ? "This month's plan credits are used. Work goes on with the credits in your balance."
              : `${pct}% of this month's plan credits are used. After them, work is paid from your balance.`,
        };
      }
      return {
        metric: a.metric,
        threshold_pct: pct,
        plan: true,
        words:
          pct >= 100
            ? `${label}: all of what your plan includes this month is used.`
            : `${label}: ${pct}% of what your plan includes this month is used.`,
      };
    })
    .filter(Boolean);
}

/**
 * The spending limit as the card says it. `money(cents)` prints dollars.
 * @returns {{ capCents: number|null, applied: boolean, reached: boolean, paused: number, badge: string, tone: string|undefined, lines: string[] }}
 */
export function capWords(cap, money) {
  const capCents = known(cap?.cap_cents);
  const paused = known(cap?.paused_environments) || 0;
  const applied = cap?.enforced !== false;
  const reached = cap?.reached === true && applied;
  const capText = capCents === null ? '' : money(capCents);
  let badge = 'No limit';
  if (reached) badge = paused > 0 ? 'Limit reached: environments paused' : 'Limit reached';
  else if (capCents !== null && cap.source === 'tenant') badge = `Your limit: ${capText} a month`;
  else if (capCents !== null && cap.source === 'tier') badge = `The plan default: ${capText} a month`;
  else if (capCents !== null) badge = `${capText} a month`;
  const lines = [`Charged this month: ${money(known(cap?.settled_cents) || 0)}.`];
  if (known(cap?.remaining_cents) !== null) lines.push(`Left under the limit: ${money(cap.remaining_cents)}.`);
  if (paused > 0) lines.push(`${paused} ${paused === 1 ? 'environment is' : 'environments are'} paused for the limit.`);
  if (!applied) lines.push('The limit is applied only while your company has a paid plan, so it is not applied today.');
  if (applied && capCents === 0) lines.push(`A limit of ${money(0)} is reached at once: every environment pauses at the next daily check.`);
  return { capCents, applied, reached, paused, badge, tone: reached ? 'bad' : undefined, lines };
}

/** Cents as the value of the dollar field: 5000 → "50.00". */
export const fieldDollars = (cents) => (known(cents) === null ? '' : (Number(cents) / 100).toFixed(2));

/**
 * What the field says, as the server takes it: null for an empty field (back to the plan default), else cents.
 * @returns {{ cents: number|null }|{ error: string }}
 */
export function parseCap(text, maxCapCents) {
  const t = String(text ?? '').trim();
  if (t === '') return { cents: null };
  const dollars = Number(t);
  if (!Number.isFinite(dollars) || dollars < 0) return { error: 'Enter a dollar amount, or leave it empty for the plan default.' };
  const cents = Math.round(dollars * 100);
  if (known(maxCapCents) !== null && cents > Number(maxCapCents)) return { error: 'That is above the largest limit we accept.' };
  return { cents };
}
