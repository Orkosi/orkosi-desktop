/**
 * _words.js — the words and the arithmetic the Analytics pages share: periods, measures, what visits can be grouped
 * and filtered by, and how a duration, a share or an hour is written. The lists are the website's own, value for
 * value (they are what the API takes); nothing here reads or draws anything.
 */
import { fmt } from '../../kit.jsx';

export const RANGES = [
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
];
export const rangeWords = (range) => (RANGES.find((r) => r.id === range)?.label || range).toLowerCase();

// ── numbers ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** A value that was measured (null and '' were not: they are said as such, never as a zero). */
export const has = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
export const short = (v) => fmt.num(v ?? 0, Math.abs(Number(v)) >= 10000);

/** 412 → 6m 52s */
export function duration(seconds) {
  if (!has(seconds)) return '—';
  const s = Math.max(0, Math.round(Number(seconds)));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
/** 245 ms, 1.2 s */
export const ms = (v) =>
  !has(v) ? '—' : Number(v) < 1000 ? `${Math.round(v)} ms` : `${(Number(v) / 1000).toFixed(1).replace(/\.0$/, '')} s`;
export const percent = (v, digits = 1) => (has(v) ? `${Number(v).toLocaleString(undefined, { maximumFractionDigits: digits })}%` : '—');
/** A share kept as 0 to 1. */
export const share = (v) => (has(v) ? `${Math.round(Number(v) * 100)}%` : '—');
export const plural = (n, one, many = `${one}s`) => `${fmt.num(n)} ${Number(n) === 1 ? one : many}`;

/** A day the server wrote as `2026-12-20` is that day everywhere: read at noon here, never at midnight elsewhere. */
export const dayWords = (day) => {
  const d = new Date(`${String(day).slice(0, 10)}T12:00`);
  return Number.isNaN(d.getTime()) ? String(day) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
export const monthWords = (month) => {
  const d = new Date(`${String(month).slice(0, 7)}-15T12:00`);
  return Number.isNaN(d.getTime()) ? String(month) : d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
};
/** A moment on the foot of a chart: an hour in a short period, a day in a long one. */
export const momentWords = (range) => (t) => {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '';
  return /h$/.test(range)
    ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

// ── places and sources ────────────────────────────────────────────────────────────────────────────────────────────

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
/** PT → Portugal; null for what is not a country. */
export function countryName(code) {
  const c = String(code || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return null;
  try {
    return regions.of(c) || c;
  } catch {
    return c;
  }
}
export const placeWords = (s) => [s.city, countryName(s.country) || s.country].filter(Boolean).join(', ') || 'Unknown';
export const sourceWords = (source) => (!source || source === 'direct' || source === '(direct)' ? 'Direct' : String(source));
export const deviceWords = (d) => fmt.words(d) || 'Unknown';

export const SOURCE_GROUPS = {
  direct: { label: 'Direct', icon: 'mouse-pointer-click' },
  search: { label: 'Search', icon: 'search' },
  social: { label: 'Social', icon: 'users' },
  ai: { label: 'AI assistants', icon: 'sparkles' },
  email: { label: 'Email', icon: 'mail' },
  other: { label: 'Other sources', icon: 'globe' },
};

/** The sources of visits gathered in the server's six groups, busiest first, each with its share of all visits. */
export function groupSources(rows) {
  const groups = new Map();
  let all = 0;
  for (const r of rows) {
    const key = SOURCE_GROUPS[r.group] ? r.group : sourceWords(r.host) === 'Direct' ? 'direct' : 'other';
    const g = groups.get(key) || { key, ...SOURCE_GROUPS[key], visits: 0, visitors: 0, sources: 0 };
    g.visits += Number(r.visits) || 0;
    g.visitors += Number(r.visitors) || 0;
    g.sources += 1;
    all += Number(r.visits) || 0;
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => ({ ...g, share: all ? g.visits / all : 0 })).sort((a, b) => b.visits - a.visits);
}

// ── Explore: what a view of the visits is made of ─────────────────────────────────────────────────────────────────

export const PERIODS = [
  ['day', 'Today'],
  ['realtime', 'Realtime (last 30 minutes)'],
  ['7d', 'Last 7 days'],
  ['28d', 'Last 28 days'],
  ['30d', 'Last 30 days'],
  ['90d', 'Last 90 days'],
  ['month', 'This month'],
  ['last_month', 'Last month'],
  ['year', 'This year'],
  ['12mo', 'Last 12 months'],
  ['all', 'All time'],
  ['custom', 'Custom range'],
];
export const COMPARISONS = [
  ['none', 'No comparison'],
  ['previous', 'Previous period'],
  ['year', 'Same period last year'],
];
/** key, name, how it is written, and whether a rise is bad news */
export const METRICS = [
  { key: 'visitors', label: 'Unique visitors', write: short },
  { key: 'visits', label: 'Total visits', write: short },
  { key: 'pageviews', label: 'Total pageviews', write: short },
  { key: 'views_per_visit', label: 'Views per visit', write: (v) => Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }) },
  { key: 'bounce_rate', label: 'Bounce rate', write: percent, bad: true },
  { key: 'visit_duration', label: 'Visit duration', write: duration },
  { key: 'time_on_page', label: 'Time on page', write: duration },
  { key: 'scroll_depth', label: 'Scroll depth', write: percent },
];
export const metricOf = (key) => METRICS.find((m) => m.key === key) || METRICS[0];
export const metricWords = (key, value) => (has(value) ? metricOf(key).write(value) : '—');
export const INTERVALS = { minute: 'Minutes', hour: 'Hours', day: 'Days', week: 'Weeks', month: 'Months' };
export const OPERATORS = [
  ['is', 'is'],
  ['is_not', 'is not'],
  ['contains', 'contains'],
  ['contains_not', 'does not contain'],
];
export const DIMENSIONS = {
  page: 'Page',
  entry_page: 'Entry page',
  exit_page: 'Exit page',
  source: 'Source',
  referrer: 'Referrer',
  utm_source: 'UTM source',
  utm_medium: 'UTM medium',
  utm_campaign: 'UTM campaign',
  utm_content: 'UTM content',
  utm_term: 'UTM term',
  country: 'Country',
  region: 'Region',
  city: 'City',
  device: 'Device',
  browser: 'Browser',
  browser_version: 'Browser version',
  os: 'Operating system',
  os_version: 'OS version',
  event: 'Event',
  goal: 'Goal',
};
export const PROP = 'prop:';
export const dimensionWords = (dim) => (dim.startsWith(PROP) ? `Property ${dim.slice(PROP.length)}` : DIMENSIONS[dim] || fmt.words(dim));

/** A value of a breakdown as a person reads it: "(none)" becomes words that fit what it is a value of. */
export function valueWords(dim, value) {
  if (value === '(none)' || value === null || value === undefined || value === '') {
    if (dim === 'source' || dim === 'referrer') return 'Direct / none';
    return ['country', 'region', 'city'].includes(dim) ? 'Unknown' : 'Not set';
  }
  if (dim === 'country') return countryName(value) || String(value);
  if (dim === 'region') return String(value).split('-').slice(1).join('-') || String(value);
  return dim === 'device' || value === 'unknown' ? deviceWords(value) : String(value);
}
export const filterWords = (f) =>
  `${dimensionWords(f.dim)} ${OPERATORS.find(([id]) => id === f.op)?.[1] || 'is'} ${f.value.map((v) => valueWords(f.dim, v)).join(' or ')}`;

/** One filter more, or one more value in the filter of the same thing. */
export function withFilter(filters, { dim, op = 'is', value }) {
  const at = filters.findIndex((f) => f.dim === dim && f.op === op);
  if (at < 0) return [...filters, { dim, op, value: [String(value)] }];
  return filters.map((f, i) => (i === at ? { ...f, value: [...new Set([...f.value, String(value)])].slice(0, 10) } : f));
}

const zone = () => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && tz !== 'Etc/Unknown' ? tz : 'UTC';
};
/** What every read of a view sends. */
export function queryOf(view, { interval = false } = {}) {
  const comparable = view.period !== 'realtime' && view.period !== 'all';
  return {
    period: view.period,
    tz: zone(),
    ...(view.period === 'custom' ? { from: view.from, to: view.to } : {}),
    ...(comparable && view.compare !== 'none' ? { compare: view.compare } : {}),
    ...(interval && view.interval ? { interval: view.interval } : {}),
    ...(view.filters.length ? { filters: JSON.stringify(view.filters) } : {}),
  };
}
/** `2026-11-10T14:00`, in the product's own time → what stands under the chart. */
export function bucketWords(t, interval) {
  const [day, hour] = String(t).split('T');
  if (interval === 'minute' || interval === 'hour') return hour || day;
  return interval === 'month' ? monthWords(day) : dayWords(day);
}
export const isoDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ── the product's own users ───────────────────────────────────────────────────────────────────────────────────────

export const userName = (u) => u.name || u.email || `User ${u.external_user_id ?? ''}`.trim();

const PLAN_STATES = {
  active: ['Paying', 'ok'],
  cancelling: ['Cancelling', 'warn'],
  cancelled: ['Cancelled', 'muted'],
};
/** Where a user's plan stands; null for one who never paid. */
export function planOf(user) {
  const state = user.subscription_status || null;
  if (!state && !user.paid_at) return null;
  const [words, tone] = PLAN_STATES[state] || ['Paid once', 'muted'];
  const left = state === 'cancelling' || state === 'cancelled';
  return {
    name: user.plan_name || 'Paid plan',
    words,
    tone,
    reason: left ? user.cancel_reason : null,
    comment: left ? user.cancel_comment : null,
  };
}
