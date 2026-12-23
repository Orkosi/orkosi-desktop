/**
 * _radar-words.js — the Brand radar's words, as the website says them: places, tones, harm, risk, how often.
 */
const PLACES = {
  web: 'Web',
  reddit: 'Reddit',
  reviews: 'Review site',
  social: 'Social page',
  hackernews: 'Hacker News',
  bluesky: 'Bluesky',
  x: 'X',
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
  lookalike: 'Website named like yours',
};
export const placeWords = (id) => PLACES[id] || 'Web';

export const SCHEDULES = [
  ['daily', 'Every day'],
  ['weekly', 'Every week'],
  ['manual', 'Only when I start one'],
];
const MOST_A_MONTH = { daily: 31, weekly: 5 };
/** What a schedule can cost in a month at most: a scan that finds nothing new is free, so it is often less. */
export const monthlyMost = (schedule, credits) => (MOST_A_MONTH[schedule] && credits ? MOST_A_MONTH[schedule] * credits : null);

export const STATES = [
  { id: 'open', label: 'Open' },
  { id: 'new', label: 'New' },
  { id: 'reviewed', label: 'Reviewed' },
  { id: 'dismissed', label: 'Dismissed' },
  { id: 'all', label: 'All' },
];
export const TONES = [
  ['', 'Any tone'],
  ['positive', 'Positive'],
  ['neutral', 'Neutral'],
  ['negative', 'Negative'],
];
export const SENTIMENT_TONE = { positive: 'ok', neutral: 'muted', negative: 'warn' };

const RISK = {
  low: ['ok', 'Low risk', 'Nothing unusual in its public records.'],
  medium: ['warn', 'Medium risk', 'Something in its public records deserves a look.'],
  high: ['bad', 'High risk', 'Its public records look like a throwaway, hidden or harmful site.'],
  unknown: ['muted', 'Not read', 'Its public records could not be read.'],
};
export const riskOf = (risk) => RISK[risk] || RISK.unknown;

/** What the harm badge of a mention says: `[tone, words]`, or null when it is not harmful. */
export function harmOf(m) {
  if (!m?.harmful) return null;
  const severity = Number(m.severity) || 0;
  const kind = m.harm_label || 'Harmful';
  return [severity >= 2 ? 'bad' : 'warn', severity >= 3 ? `${kind}, severe` : kind];
}
