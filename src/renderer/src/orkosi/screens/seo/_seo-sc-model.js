/**
 * _seo-sc-model.js — the pure part of the Search Console and Opportunities tabs of Organic SEO: how a change, a
 * position, a loss or a sync is worded, and the small decisions the panels share. No React, no requests. After the
 * website's seo/insights/insightsModel.js and SearchConsolePanel.jsx.
 */

const finite = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

/** A change as a fraction (0.25 = up 25%) → a whole percentage (25), or null when there is no "before". */
export function deltaPercent(change) {
  const n = finite(change);
  return n === null ? null : Math.round(n * 100);
}

/**
 * A change against the period before, as words and a tone: "Up 12% on the 28 days before" (ok), "Down 8%…" (bad),
 * "The same as the 28 days before". `lowerIsBetter` for a position. Null when there is no period before.
 * @returns {{ text: string, tone: 'ok'|'bad'|'muted' }|null}
 */
export function changeWords(change, days, { lowerIsBetter = false, places = false } = {}) {
  const n = finite(change);
  if (n === null) return null;
  const before = `the ${days} days before`;
  if (n === 0) return { text: `The same as ${before}`, tone: 'muted' };
  const up = n > 0;
  const good = lowerIsBetter ? !up : up;
  const size = places ? `${Math.abs(Math.round(n * 10) / 10)} place${Math.abs(n) === 1 ? '' : 's'}` : `${Math.abs(deltaPercent(n))}%`;
  return { text: `${up ? 'Up' : 'Down'} ${size} on ${before}`, tone: good ? 'ok' : 'bad' };
}

/** A position with one decimal, without a trailing ".0"; '' when the site does not rank. */
export function positionText(position) {
  const n = finite(position);
  return n === null || n <= 0 ? '' : String(Math.round(n * 10) / 10);
}

/** A fraction (0.1234) as a percentage with one decimal: "12.3%"; '' when there is no figure. */
export function percent(fraction, digits = 1) {
  const n = finite(fraction);
  return n === null ? '' : `${(n * 100).toFixed(digits)}%`;
}

/** What to do about a quick win, in the customer's words. */
export function quickWinAdvice(item) {
  if (item?.action === 'improve_snippet') return 'Ranks well but few people click. Rewrite the title and description of the page.';
  return 'Close to the top. Improve the page for this search and link to it from related pages.';
}

/** The figures of a quick win in one line: where it stands, how often shown, how often pressed against the usual. */
export function quickWinFigures(item, fromGsc) {
  const parts = [];
  const pos = positionText(item?.position);
  if (pos) parts.push(`Position ${pos}`);
  const shown = finite(item?.impressions);
  if (shown !== null) parts.push(`${shown.toLocaleString('en-GB')} ${fromGsc ? 'times shown' : 'searches a month'}`);
  const rate = percent(item?.ctr);
  if (rate) parts.push(`${rate} pressed${percent(item?.expected_ctr) ? ` (${percent(item.expected_ctr)} is usual)` : ''}`);
  return parts.join(' · ');
}

const SEVERITY = Object.freeze({
  high: { label: 'Lost over half', tone: 'bad' },
  medium: { label: 'Dropping', tone: 'warn' },
  low: { label: 'Slipping', tone: 'muted' },
});
/** The badge of a page or search that lost clicks. */
export const decaySeverity = (severity) => SEVERITY[severity] || SEVERITY.low;

/** "90 clicks before, 51 now · position 6.1 to 8.2" of a page or search that lost clicks. */
export function decayFigures(item) {
  const before = finite(item?.previous_clicks);
  const now = finite(item?.clicks);
  const parts = [];
  if (before !== null && now !== null) parts.push(`${before.toLocaleString('en-GB')} clicks before, ${now.toLocaleString('en-GB')} now`);
  const was = positionText(item?.previous_position);
  const is = positionText(item?.position);
  if (was && is) parts.push(`position ${was} to ${is}`);
  else if (is) parts.push(`position ${is}`);
  return parts.join(' · ');
}

/** A loss as "-43%" (change_pct is a fraction, negative when clicks fell); '' when there is none. */
export function lossText(item) {
  const n = finite(item?.change_pct);
  return n === null ? '' : `${Math.round(n * 100)}%`;
}

/** The sentence over the share of voice: who gets the clicks, and the site's own share. */
export function voiceSentence(data) {
  if (!data?.has_results) return 'Who gets the clicks of the keywords you follow: this website, its competitors and everyone else.';
  const counted = finite(data.counted) ?? 0;
  const own = finite(data.visibility_pct);
  return `Who gets the clicks of the ${counted} followed keyword${counted === 1 ? '' : 's'} with kept results, weighted by how often each is searched.${
    own === null ? '' : ` This website's own share is ${own}% of what ranking first everywhere would bring.`
  }`;
}

/** What a Search Console connection says under its title: the property, the Google account, the last read. */
export function connectionLine(site, lastSync = null) {
  const gsc = site?.gsc || {};
  if (!(site?.gsc_connected || gsc.connected)) return 'Sign in with the Google account that owns this property.';
  const parts = [gsc.property || site?.gsc_property || site?.url];
  if (gsc.email) parts.push(gsc.email);
  parts.push(lastSync ? `last read ${lastSync}` : 'not read yet');
  return parts.filter(Boolean).join(' · ');
}

const SOURCE_WORDS = Object.freeze({ gsc: 'Search Console', serp: 'the search results' });

/** What a sync answered, as one sentence: the source, the keywords updated, what it cost. */
export function syncSentence(result) {
  if (!result) return '';
  const source = result.source ? SOURCE_WORDS[result.source] || String(result.source).replace(/_/g, ' ') : null;
  const parts = [`Read${source ? ` from ${source}` : ''}`];
  const updated = finite(result.updated);
  if (updated !== null) parts.push(`${updated} keyword${updated === 1 ? '' : 's'} updated`);
  const checked = finite(result.checked);
  if (checked !== null) parts.push(`${checked} checked${finite(result.skipped) ? `, ${result.skipped} skipped` : ''}`);
  const cents = finite(result.charged_cents);
  parts.push(cents ? `${Math.round(cents / 100)} credits used` : 'nothing charged');
  return `${parts.join(' · ')}.`;
}

/** One spelling of a keyword, to know whether it is followed already. */
export const keyOf = (words) =>
  String(words ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const SORTS = Object.freeze([
  ['clicks', 'Most clicks'],
  ['impressions', 'Most times shown'],
  ['position', 'Best position'],
  ['change', 'Biggest loss of clicks'],
]);
export const DIMENSIONS = Object.freeze([
  { id: 'page', label: 'Pages' },
  { id: 'query', label: 'Searches' },
]);
export const PAGE_SIZE = 25;
