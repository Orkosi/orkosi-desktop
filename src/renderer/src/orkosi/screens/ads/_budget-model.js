/**
 * _budget-model.js — what the Budget tab works out without the API (ported from the website's BudgetPanel and
 * AdRailMeter): the share of a bar and its tone, the words of a budget event, the days a chart covers, the
 * cumulative spend of a series, and how the daily ad allowance reads. Pure: no React, no request. Money is written
 * by the `money(cents, currency)` the screen passes in, so this file can be read by plain Node.
 */

export const RANGES = [7, 14, 30];

/** `{ from, to }` as YYYY-MM-DD, the last `days` days up to today. */
export function rangeOf(days, now = new Date()) {
  const ymd = (t) => new Date(t).toISOString().slice(0, 10);
  const n = Math.max(1, Number(days) || 1);
  return { from: ymd(now.getTime() - (n - 1) * 86_400_000), to: ymd(now) };
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * A bar of spent against a total: its share (0..100), and its tone: plain, `warn` past the alert line,
 * `bad` once the total is reached. Null when there is no total to measure against.
 * @returns {{ pct: number, round: number, tone: 'warn'|'bad'|undefined }|null}
 */
export function barOf(spent, total, alertPct = 80) {
  const of = num(total);
  if (!(of > 0)) return null;
  const raw = (num(spent) / of) * 100;
  const pct = Math.max(0, Math.min(100, raw));
  return { pct, round: Math.round(raw), tone: raw >= 100 ? 'bad' : raw >= num(alertPct) ? 'warn' : undefined };
}

/** The tone of an alert of the pacing: reached and paused are bad, the rest a warning. */
export const alertTone = (kind) => (/_reached$/.test(String(kind)) || kind === 'paused_by_cap' ? 'bad' : 'warn');

export const EVENT_TONE = { alert: 'warn', auto_pause: 'warn', cap_changed: 'muted', budget_changed: 'muted' };
export const EVENT_LABEL = {
  alert: 'Alert',
  auto_pause: 'Paused at the cap',
  cap_changed: 'Cap changed',
  budget_changed: 'Budget changed',
};

/**
 * What a budget event says, in one line.
 * @param {{ kind: string, details?: any }} e @param {string} currency @param {(cents: any, currency: string) => string} money
 */
export function eventSummary(e, currency, money) {
  const d = e.details || {};
  const cur = d.currency || currency;
  const by = d.actor ? `, by ${d.actor}` : '';
  switch (e.kind) {
    case 'auto_pause':
      return `Paused at the cap: ${money(d.spent_total_cents, cur)} of ${money(d.cap_cents, cur)} spent.`;
    case 'alert':
      return `${d.pct}% of the ${d.basis === 'cap' ? 'spend cap' : 'lifetime budget'} used: ${money(d.spent_total_cents, cur)} of ${money(d.basis_cents, cur)}. The line was ${d.threshold_pct}%.`;
    case 'cap_changed': {
      const capOf = (b) => (b?.spend_cap_cents ? money(b.spend_cap_cents, currency) : 'none');
      return `Cap ${capOf(d.before)} to ${capOf(d.after)}, alert at ${d.after?.budget_alert_pct}%, pause at the cap ${d.after?.auto_pause_at_cap ? 'on' : 'off'}${by}.`;
    }
    case 'budget_changed': {
      const budgetOf = (b) =>
        b?.daily_budget_cents
          ? `${money(b.daily_budget_cents, currency)} a day`
          : b?.lifetime_budget_cents
            ? `${money(b.lifetime_budget_cents, currency)} in total`
            : 'none';
      return `Budget ${budgetOf(d.before)} to ${budgetOf(d.after)}${by}.`;
    }
    default:
      return String(e.kind || '').replace(/_/g, ' ');
  }
}

/** "3 running" · "3 running, 12 left": how long a campaign ran and has left. */
export function daysWords(c) {
  const parts = [`${num(c.days_running)} running`];
  if (c.days_remaining !== null && c.days_remaining !== undefined) parts.push(`${num(c.days_remaining)} left`);
  return parts.join(', ');
}

/** The heading of the projected figure: what it is projected to. */
export function projectedLabel(c) {
  if (c.projection_basis === 'end_at') return 'Projected to the end';
  if (c.projection_basis) return `Projected over ${String(c.projection_basis).replace(/d$/, ' days')}`;
  return 'Projected';
}

/** What a campaign may spend, in one line, with its cap and its pixel. */
export function budgetLine(c, money) {
  const cur = c.currency;
  const b = c.budget || {};
  const budget =
    b.type === 'daily' || (!b.type && b.daily_cents > 0)
      ? `${money(b.daily_cents, cur)} a day`
      : b.type === 'lifetime' || (!b.type && b.lifetime_cents > 0)
        ? `${money(b.lifetime_cents, cur)} in total`
        : 'No budget';
  return [
    budget,
    c.spend_cap_cents ? `cap ${money(c.spend_cap_cents, cur)}` : 'no cap',
    c.tracking_pixel_name ? `pixel ${c.tracking_pixel_name}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The spend of a series, day by day and summed up to each day. */
export function cumulative(series) {
  let acc = 0;
  return (series || []).map((r) => {
    const spend = num(r.spend_cents);
    acc += spend;
    return { date: r.date, spend_cents: spend, cumulative_cents: acc };
  });
}

/**
 * How the daily ad allowance of the plan reads, from GET /ads/money-rail/usage. Null when the card has nothing to
 * say: the campaigns run on an ad account of the workspace's own, so the plan's caps do not apply.
 * @returns {{ state: 'locked'|'exempt'|'meter', upgrade?: string, upgradeUrl?: string|null,
 *   budget?: { used: number, cap: number, left: number }, ads?: { used: number, cap: number, left: number }, reserved?: number }|null}
 */
export function railView(m) {
  if (!m || Array.isArray(m) || !m.caps || !m.on_shared_account) return null;
  if (!m.allowed)
    return {
      state: 'locked',
      upgrade: m.upgrade_name ? `Upgrade to ${m.upgrade_name}` : 'See the paid plans',
      upgradeUrl: m.upgrade_url || null,
    };
  if (m.exempt) return { state: 'exempt' };
  const today = m.today || {};
  const row = (used, cap) => ({ used: num(used), cap: num(cap), left: Math.max(0, num(cap) - num(used)) });
  return {
    state: 'meter',
    budget: row(today.ad_spend_cents, m.caps.ad_spend_day_cents),
    ads: row(today.ads_published, m.caps.ads_per_day),
    reserved: num(today.reserved_cents),
  };
}
