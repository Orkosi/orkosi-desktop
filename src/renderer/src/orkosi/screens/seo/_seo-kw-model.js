/**
 * _seo-kw-model.js — what is really known about a keyword, and the words of a position check, so the Keywords tab
 * never shows one sign for two different things (ported from the website's seo/keywordStates.js and
 * PositionRefresh.jsx; no React, no network: test/seo-b-keywords.test.js reads it with plain Node).
 *
 *   positionState(k)   'ranked' · 'not_found' · 'not_checked' · 'not_tracked'
 *   positionWords(k)   the cell's words for the three states without a number, or null when a position is known
 *   delta(k)           { moved, up } how the position moved since the check before, or null
 *   figuresOf(k)       { volume, difficulty, estimate }: null where nothing was read; estimate = the figures come
 *                      from the model that suggested the keyword, not from measured search data
 *   runWords(run)      the sentence of a finished or failed check: "3 of 12 keywords checked, 9 credits used"
 *   runShare(run)      0 to 100, how far a running check is
 *   trendPoints(trend) the monthly searches as chart points, oldest first
 *   trendChange(n)     a fraction (0.25) as a whole percentage (25), or null
 *   refreshWords(price, tracked)  the sentence under the title: where positions come from and what a check costs
 */

/** How many results a position check reads (backend services/marketing/seo-data getSerpPosition). */
export const SERP_DEPTH = 100;

/** Where a keyword's figures came from when no search data was read for it: the model's own guess. */
const ESTIMATED_SOURCES = new Set(['llm', 'discovery']);

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** @param {Record<string, any>} k a keyword row */
export function positionState(k) {
  const position = num(k?.current_position ?? k?.position);
  if (position !== null && position >= 1) return 'ranked';
  if (k?.last_checked_at) return 'not_found';
  return k?.is_tracking === false ? 'not_tracked' : 'not_checked';
}

const POSITION_WORDS = Object.freeze({
  not_found: {
    text: `Not in the top ${SERP_DEPTH}`,
    title: `The last check read the first ${SERP_DEPTH} results and this website was not among them.`,
  },
  not_checked: { text: 'Not checked yet', title: 'No position check has run for this keyword yet. Check the positions to run one.' },
  not_tracked: { text: 'Not followed', title: 'Positions are checked for followed keywords only. Follow it to check them.' },
});

/**
 * A check reads up to SERP_DEPTH results, and the search engine often returns fewer: `last_check_depth` is how many
 * the last check of this keyword really read, so "not in the top N" names the N that is true.
 * @returns {{ text: string, title: string }|null} null when a position is known
 */
export function positionWords(k) {
  const state = positionState(k);
  const read = num(k?.last_check_depth);
  if (state === 'not_found' && read !== null && read > 0 && read < SERP_DEPTH) {
    return {
      text: `Not in the first ${read} results`,
      title: `The last check read the ${read} results the search engine returned and this website was not among them.`,
    };
  }
  return POSITION_WORDS[state] || null;
}

/** How the position moved since the check before: a smaller position is a better one. Null when not known or still. */
export function delta(k) {
  const now = num(k?.current_position ?? k?.position);
  const before = num(k?.previous_position);
  if (now === null || before === null || now === before) return null;
  return { moved: Math.abs(before - now), up: now < before };
}

export function figuresOf(k) {
  const volume = num(k?.volume ?? k?.search_volume);
  const difficulty = num(k?.difficulty);
  const estimate = !k?.metrics_checked_at && ESTIMATED_SOURCES.has(String(k?.source || ''));
  return { volume, difficulty, estimate: estimate && (volume !== null || difficulty !== null) };
}

const centsToCredits = (cents) => Math.round(Number(cents) / 100);
const credits = (n) => `${n.toLocaleString()} credit${n === 1 ? '' : 's'}`;

/** What a check used is a ledger amount in cents; the sentence says it in credits, as the rest of the area does. */
export function chargedWords(run) {
  const cents = num(run?.charged_cents);
  return cents && cents > 0 ? `${credits(centsToCredits(cents))} used` : 'no credits used';
}

/** The sentence a finished check ends with: "3 of 12 keywords checked, 1 could not be checked …, 9 credits used". */
export function runWords(run) {
  if (!run) return '';
  const r = run.result || {};
  const checked = r.updated ?? run.done ?? 0;
  const parts = [`${checked} of ${run.total ?? 0} keyword${Number(run.total) === 1 ? '' : 's'} checked`];
  if (Number(r.failed) > 0) parts.push(`${r.failed} could not be checked and ${Number(r.failed) === 1 ? 'was' : 'were'} not charged`);
  if (r.capped) parts.push('the rest are over the limit of one run');
  parts.push(chargedWords(run));
  return parts.join(', ');
}

/** How far a running check is, 0 to 100. */
export function runShare(run) {
  const total = num(run?.total);
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round(((num(run?.done) || 0) / total) * 100)));
}

/**
 * Monthly searches as chart points, oldest first. The server sends `[{ month: 'YYYY-MM', search_volume }]`; a month
 * that is not a date is left out.
 */
export function trendPoints(trend) {
  return (Array.isArray(trend) ? trend : [])
    .map((m) => ({ x: `${String(m?.month ?? '').slice(0, 7)}-01`, y: num(m?.search_volume) ?? 0 }))
    .filter((p) => /^\d{4}-(0[1-9]|1[0-2])-01$/.test(p.x))
    .sort((a, b) => (a.x < b.x ? -1 : a.x > b.x ? 1 : 0));
}

/** A change as a fraction (0.25 = +25%) as the whole percentage it is said with (25), or null without a "before". */
export function trendChange(change) {
  const n = num(change);
  return n === null ? null : Math.round(n * 1000) / 10;
}

/**
 * The sentence under the title of the tab: where the positions come from and what one check of them costs.
 * @param {{ source?: string|null, credits?: number|null, tracked?: number }|null} price the `rank_refresh` price
 * @param {string} cost the price as words ("9 credits"), or '' when it is not read
 * @param {number} tracked how many keywords are followed now
 */
export function refreshWords(price, cost, tracked) {
  if (price?.source === 'gsc') return 'Positions come from your Search Console: checking them is free.';
  const n = price?.tracked ?? tracked;
  if (cost) return `Positions are checked by searching Google once for each followed keyword: ${cost} for the ${n} followed now.`;
  return 'Positions are checked by searching Google once for each followed keyword, which uses credits.';
}
