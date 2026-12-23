/**
 * r2-acct-usage.js — what the Credits dashboard works out itself, with no React in it: the days of a period on a
 * continuous axis, the four figures of the period, a row's share of what was charged, the words of a credit cell,
 * and where the month is heading. Every figure is a field the server answered or a plain ratio of two such fields;
 * nothing here knows a price.
 *
 * Shapes: GET /credits/usage-breakdown (services/credit-usage.js) — `{ days, from, to, credits_per_dollar,
 * totals: { cents, credits, count }, by_day: [{ day, cents, credits, count }], by_category, by_model, by_product,
 * by_user }`; GET /billing/meter/debits (lib/meter-debits.js burnRate) — `summary: { window_days, spent_credits,
 * credits_per_day, balance_credits, projected_days_left }`, `by_source: [{ source, label, credits, lines }]`;
 * GET /billing/summary (lib/billing-summary.js) — rows `{ label, count|requests, total_cents, refund }`.
 */

const DAY = 86_400_000;
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** 'YYYY-MM-DD' (or a timestamp) as the UTC midnight of that day, or null. */
export function dayToUtc(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || ''));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
const utcToDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Ledger cents as credits at the rate the answer carried; the row's own `credits` when the rate is unknown. */
export function creditsOfRow(row, cpd) {
  const credits = num(row?.credits);
  const cents = num(row?.cents);
  if (cents !== null && num(cpd) > 0) return (cents / 100) * Number(cpd);
  return credits ?? 0;
}

/**
 * The days of the period, every one of them, so the bars sit on a continuous axis: a day the server did not name
 * used nothing. `from`/`to` bound it when given; else the `days` count ending today (UTC).
 * @returns {{ day: string, credits: number, count: number }[]}
 */
export function dailySeries(breakdown, now = Date.now()) {
  if (!breakdown) return [];
  const cpd = breakdown.credits_per_dollar;
  const byDay = new Map();
  for (const row of breakdown.by_day || []) {
    const key = String(row.day || '').slice(0, 10);
    if (key) byDay.set(key, row);
  }
  const days = num(breakdown.days) || 0;
  const end = dayToUtc(breakdown.to) ?? dayToUtc(utcToDay(now));
  const start = dayToUtc(breakdown.from) ?? (end !== null && days > 0 ? end - (days - 1) * DAY : null);
  if (start === null || end === null || end < start) {
    return [...byDay.values()]
      .sort((a, b) => String(a.day).localeCompare(String(b.day)))
      .map((r) => ({ day: String(r.day).slice(0, 10), credits: creditsOfRow(r, cpd), count: num(r.count) || 0 }));
  }
  const out = [];
  for (let t = start; t <= end; t += DAY) {
    const day = utcToDay(t);
    const r = byDay.get(day);
    out.push({ day, credits: r ? creditsOfRow(r, cpd) : 0, count: r ? num(r.count) || 0 : 0 });
  }
  return out;
}

/**
 * The four figures of the period: credits spent, their cost in cents, how many charges, and the credits of an
 * average day that had any. `activeDays` says how many days had usage; a period with none is `empty`.
 */
export function periodFigures(breakdown, series = dailySeries(breakdown)) {
  const totals = breakdown?.totals || {};
  const cpd = breakdown?.credits_per_dollar;
  const spent = creditsOfRow(totals, cpd);
  const cents = num(totals.cents);
  const count = num(totals.count) || 0;
  const activeDays = series.filter((d) => d.count > 0 || d.credits > 0).length;
  return {
    spent,
    cents,
    count,
    activeDays,
    perActiveDay: activeDays > 0 ? spent / activeDays : null,
    empty: count === 0 && spent === 0,
  };
}

/** A share of a whole as words: one decimal, and a share that is not zero never reads "0%". */
export function shareWords(pct) {
  const v = num(pct);
  if (v === null) return '';
  if (v === 0) return '0%';
  if (v > 0 && Number(v.toFixed(1)) === 0) return '<0.1%';
  if (v < 100 && Number(v.toFixed(1)) === 100) return '>99.9%';
  return `${v.toFixed(1)}%`;
}

/**
 * The rows of a breakdown with each one's share of the whole (the positive rows together, so a refund never makes
 * a share negative), largest first. `nameOf` names a row; the share is `null` on a row that gave credits back.
 * @returns {{ key: string, name: string, sub: string|null, credits: number, count: number, pct: number|null }[]}
 */
export function shareRows(rows, cpd, nameOf, subOf = () => null) {
  const shaped = (rows || []).map((r, i) => ({
    key: String(r.key ?? r.category ?? r.model ?? r.customer_app_id ?? r.user_id ?? i),
    name: nameOf(r, i),
    sub: subOf(r) || null,
    credits: creditsOfRow(r, cpd),
    count: num(r.count) || 0,
  }));
  const whole = shaped.filter((r) => r.credits > 0).reduce((s, r) => s + r.credits, 0);
  return shaped
    .map((r) => ({ ...r, pct: r.credits < 0 || !(whole > 0) ? null : Math.min(100, (r.credits / whole) * 100) }))
    .sort((a, b) => b.credits - a.credits);
}

/**
 * The credits of a row as a customer reads them: credits given back are "2 returned", never a minus sign; a row
 * that was charged less than half a credit says "under 1", never a 0 beside its requests.
 */
export function creditsCellWords(credits, count = (n) => String(Math.round(n))) {
  const c = num(credits) || 0;
  if (c < 0) return `${count(-c)} returned`;
  const said = count(c);
  return c > 0 && /^0(\.0+)?$/.test(said) ? 'under 1' : said;
}

/**
 * Where the month is heading, from the meter's summary: the days the balance lasts at the window's pace, or the
 * plain fact that nothing was spent. `partial` means the window held more charges than were read: a floor.
 * @returns {{ words: string, tone: 'ok'|'warn'|'bad'|undefined, hint: string }}
 */
export function headingWords(summary) {
  const left = num(summary?.projected_days_left);
  const perDay = num(summary?.credits_per_day) || 0;
  const window = num(summary?.window_days) || 30;
  if (left === null || perDay <= 0)
    return { words: 'No spend yet', tone: undefined, hint: `Nothing was charged in the last ${window} days.` };
  const floor = summary?.partial ? ' at least' : '';
  if (left === 0) return { words: 'Today', tone: 'bad', hint: `At ${window}-day pace the balance runs out today.` };
  const tone = left < 7 ? 'bad' : left < 30 ? 'warn' : 'ok';
  return {
    words: `${left.toLocaleString()} ${left === 1 ? 'day' : 'days'}`,
    tone,
    hint: `At the pace of the last ${window} days${floor}; the balance lasts about that long.`,
  };
}

/** The buckets of the meter as shares of what was charged, largest first; estimates (no credits) are left out. */
export function sourceShares(bySource) {
  const rows = (bySource || []).filter((b) => num(b.credits) > 0);
  const whole = rows.reduce((s, b) => s + Number(b.credits), 0);
  return rows
    .map((b) => ({
      key: b.source,
      name: b.label || b.source,
      credits: Number(b.credits),
      count: num(b.lines) || 0,
      pct: whole > 0 ? (Number(b.credits) / whole) * 100 : null,
    }))
    .sort((a, b) => b.credits - a.credits);
}

/**
 * The totals of a view of GET /billing/summary: the net (debits less refunds), what was charged (the base of each
 * row's share) and whether a refund line is among the rows. Ported from the website's usage-totals.js.
 */
export function viewTotals(rows) {
  const all = rows || [];
  const charged = all.filter((r) => !r?.refund);
  const sum = (list) => list.reduce((s, r) => s + (num(r?.total_cents) || 0), 0);
  return { netCents: sum(all), chargedCents: sum(charged), hasRefunds: charged.length !== all.length };
}

/** A charge row's share of what was charged, 0 to 100; a refund line has none. */
export function shareOfCharged(row, chargedCents) {
  if (row?.refund || !(chargedCents > 0)) return null;
  return ((num(row?.total_cents) || 0) / chargedCents) * 100;
}

/** "22 Nov – 21 Dec", or "Last 30 days" when the server named no bounds. */
export function rangeWords(breakdown, dayWords) {
  const from = dayToUtc(breakdown?.from);
  const to = dayToUtc(breakdown?.to);
  if (from !== null && to !== null) return `${dayWords(utcToDay(from))} to ${dayWords(utcToDay(to))}`;
  return `Last ${num(breakdown?.days) || 30} days`;
}
