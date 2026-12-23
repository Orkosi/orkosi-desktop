/**
 * r2-crm-model.js: the figures of Bookings › Statistics and of the CRM board, worked out from what the server
 * answers and nothing else (test/r2-crm-model.test.js). No React and no network here. Ported from the website's
 * `views/bookings/stats-model.js`, `bookings-copy.js` and `crm/crm-model.js`.
 *
 * Money is never added up here: a bucket's value is the list the server computed from the deals
 * (`[{ currency, amount }]`, one entry per currency); this file only reads it.
 */
import { addDays, rangeIso } from './r2-crm-grid.js';

// ── Bookings › Statistics (GET /customer-apps/:app/bookings/stats) ────────────────────────────────────────────────

export const PERIODS = Object.freeze([
  { id: '7', label: '7 days' },
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: 'month', label: 'This month' },
]);
export const DEFAULT_PERIOD = '30';

/** The first and the last calendar day of a period that ends on `today`. */
export function periodDays(period, today) {
  if (period === 'month') return { first: `${today.slice(0, 8)}01`, last: today };
  const days = Number(period) > 0 ? Number(period) : Number(DEFAULT_PERIOD);
  return { first: addDays(today, -(days - 1)), last: today };
}

/** The `from` / `to` instants GET /stats wants for a period, with its first and last day. */
export function periodRange(period, today, timeZone) {
  const { first, last } = periodDays(period, today);
  return { first, last, ...rangeIso(first, last, timeZone) };
}

/** One row per calendar day from `first` to `last`, with 0 for a day the server left out. */
export function fillDays(byDay, first, last) {
  const counts = new Map((byDay || []).map((d) => [d.date, Number(d.count) || 0]));
  const rows = [];
  // a guard on the length: a malformed range never loops for ever
  for (let date = first, i = 0; date <= last && i < 400; date = addDays(date, 1), i += 1) rows.push({ date, count: counts.get(date) || 0 });
  return rows;
}

/** A share as a whole percent; null when there is nothing to share (never a 0 nobody measured). */
export function sharePercent(part, total) {
  const t = Number(total);
  return t > 0 ? Math.round((Number(part) / t) * 100) : null;
}

/** The share of appointments nobody came to, of the ones that were due (not cancelled); null when none was due. */
export function noShowPercent(byStatus) {
  const s = byStatus || {};
  const due = ['confirmed', 'completed', 'no_show'].reduce((sum, key) => sum + (Number(s[key]) || 0), 0);
  return sharePercent(s.no_show, due);
}

export const STATUS_WORDS = Object.freeze({ completed: 'Came', confirmed: 'Confirmed', no_show: 'Did not come', cancelled: 'Cancelled' });
/** The statuses in the order the donut draws them; each keeps its colour slot whatever the period. */
export const STATUS_ORDER = Object.freeze(['completed', 'confirmed', 'no_show', 'cancelled']);
const STATUS_SLOT = Object.freeze({ completed: 1, confirmed: 0, no_show: 2, cancelled: 3 });

/** How the appointments ended, one slice per status in a fixed order; `total` adds them up. */
export function statusSlices(byStatus) {
  const s = byStatus || {};
  const rows = STATUS_ORDER.map((key) => ({ key, name: STATUS_WORDS[key], value: Number(s[key]) || 0, slot: STATUS_SLOT[key] }));
  return { rows, total: rows.reduce((sum, r) => sum + r.value, 0) };
}

export const SOURCE_WORDS = Object.freeze({
  online: 'Booked online',
  backoffice: 'Added by the team',
  google: 'Booked on Google',
  assistant: 'Booked by the assistant',
  api: 'Booked through another app',
});
/** The origins every business has: shown even at 0. The others appear once one appointment came that way. */
const ALWAYS_SHOWN = Object.freeze(['online', 'backoffice']);

/**
 * Where the appointments came from, one row per origin in the order of SOURCE_WORDS. `slot` is the origin's fixed
 * place in that order (so it keeps its colour whichever rows are shown); `total` adds every origin up.
 */
export function sourceRows(bySource) {
  const counts = bySource || {};
  const rows = Object.keys(SOURCE_WORDS)
    .map((key, slot) => ({ key, name: SOURCE_WORDS[key], value: Number(counts[key]) || 0, slot }))
    .filter((row) => row.value > 0 || ALWAYS_SHOWN.includes(row.key));
  return { rows, total: rows.reduce((sum, row) => sum + row.value, 0) };
}

/** The rows of a ranking (services, people), busiest first, at most `limit`. */
export function topRows(rows, limit = 8) {
  return [...(rows || [])]
    .filter((r) => r && Number(r.count) > 0)
    .sort((a, b) => Number(b.count) - Number(a.count) || Number(b.revenue_cents || 0) - Number(a.revenue_cents || 0))
    .slice(0, limit);
}

/**
 * The arcs of a donut from its slices: each with the share of the whole it covers and where it starts, as parts of
 * 1 (the drawing turns them into a dash of the ring). A slice of 0 draws nothing.
 */
export function donutArcs(rows, total) {
  if (!(Number(total) > 0)) return [];
  let at = 0;
  const arcs = [];
  for (const row of rows) {
    const share = Number(row.value) / Number(total);
    if (share > 0) arcs.push({ key: row.key, slot: row.slot, share, from: at });
    at += share;
  }
  return arcs;
}

// ── the CRM board (GET /customer-apps/:app/crm/board) ─────────────────────────────────────────────────────────────

/**
 * The win rate of the month: the deals won of the ones closed (won + lost) this month, as a whole percent, from the
 * two buckets the board answers; null when nothing was closed yet (said in words, never 0).
 */
export function winRate(board) {
  const won = Number(board?.won_this_month?.count) || 0;
  const lost = Number(board?.lost_this_month?.count) || 0;
  return sharePercent(won, won + lost);
}

/**
 * The open value per stage as the server computed it: one row per column with its count and the amount in the
 * currency that leads (the first of `value`, biggest first in the server's list), and the biggest amount of all,
 * so each bar is a share of it. A stage without an amount keeps a count and no bar.
 */
export function stageBars(board) {
  const columns = Array.isArray(board?.columns) ? board.columns : [];
  const rows = columns.map((c) => {
    const lead = Array.isArray(c.value) && c.value.length ? c.value[0] : null;
    return {
      id: c.stage?.id,
      name: c.stage?.name,
      count: Number(c.count) || 0,
      amount: lead ? Number(lead.amount) || 0 : null,
      currency: lead?.currency || null,
      more: Array.isArray(c.value) && c.value.length > 1 ? c.value.slice(1) : [],
    };
  });
  const top = Math.max(0, ...rows.map((r) => r.amount || 0));
  return { rows, top };
}

/** The stages before and after a stage, in the order of the pipeline (null at either end). */
export function moveTargets(stages, stageId) {
  const list = Array.isArray(stages) ? stages : [];
  const at = list.findIndex((s) => String(s.id) === String(stageId));
  if (at < 0) return { prev: null, next: null };
  return { prev: list[at - 1] || null, next: list[at + 1] || null };
}

/** The board after a deal moved, before the server answered: the card changes column, the totals wait. */
export function moveCard(board, dealId, stageId) {
  if (!board || !Array.isArray(board.columns)) return board;
  let card = null;
  for (const column of board.columns) {
    const found = column.deals.find((d) => String(d.id) === String(dealId));
    if (found) card = found;
  }
  const target = board.columns.find((c) => String(c.stage.id) === String(stageId));
  if (!card || !target || String(card.stage?.id) === String(stageId)) return board;
  const moved = { ...card, stage: { id: target.stage.id, name: target.stage.name } };
  return {
    ...board,
    columns: board.columns.map((c) => {
      const without = c.deals.filter((d) => String(d.id) !== String(dealId));
      return c === target ? { ...c, deals: [moved, ...without] } : { ...c, deals: without };
    }),
  };
}

/** The line under the title of the CRM: what is open and what waits (the website's homeLine). */
export function homeLine(home, plural) {
  const counts = home?.counts || {};
  const parts = [
    plural(Number(counts.open_deals) || 0, 'open deal'),
    plural(Number(counts.accounts) || 0, 'account'),
    plural(Number(counts.people) || 0, 'person', 'people'),
  ];
  const overdue = Number(home?.due?.overdue) || 0;
  const today = Number(home?.due?.due_today) || 0;
  if (overdue > 0) parts.push(`${plural(overdue, 'follow-up')} overdue`);
  else if (today > 0) parts.push(`${plural(today, 'follow-up')} due today`);
  return `${parts.join(', ')}.`;
}

/**
 * The follow-ups that come later: the open ones the server answered for `due=upcoming`, without any that is already
 * under Overdue or Due today (a stand-in that ignores the filter would repeat them; the real server never does).
 */
export function laterRows(upcoming, due) {
  const shown = new Set([...(due?.overdue?.items || []), ...(due?.due_today?.items || [])].map((c) => String(c.id)));
  return (upcoming || []).filter(
    (c) => !shown.has(String(c.id)) && c.state !== 'overdue' && c.state !== 'today' && c.state !== 'due_today',
  );
}
