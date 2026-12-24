/**
 * format.js — words for numbers and dates, the same on every screen (kit.jsx exports them as `fmt`): a date, a
 * moment, "3 minutes ago", a count, money, a share, a size, a counter of what is used ("33 of 4,000"). One money
 * formatter: an amount with no currency of its own is written in the account's (`setCurrency`), never in dollars by
 * habit.
 */

/** @param {any} value a Date, a moment as a string or as seconds / ms, or a day written alone (2026-12-22) */
export const asDate = (value) => {
  if (value === null || value === undefined || value === '') return null;
  // (a day written alone, 2026-12-22, is that day here: read as a moment it is the evening before, west of Greenwich)
  const day = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (day) return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
  const d = value instanceof Date ? value : new Date(typeof value === 'number' && value < 1e12 ? value * 1000 : value);
  return Number.isNaN(d.getTime()) ? null : d;
};

const none = (value, n) => value === null || value === undefined || value === '' || !Number.isFinite(n);

let accountCurrency = 'USD';
/** The currency of the account in front: what an amount without a currency of its own is written in. */
export function setCurrency(code) {
  accountCurrency = /^[a-z]{3}$/i.test(String(code || '')) ? String(code).toUpperCase() : 'USD';
}

export const fmt = {
  /** 22 Dec 2026 */
  date: (value) => asDate(value)?.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) ?? '',
  /** 22 Dec, 14:05 */
  time: (value) => asDate(value)?.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) ?? '',
  /** 3 minutes ago, 2 days ago; a date once it is more than a month */
  ago(value) {
    const d = asDate(value);
    if (!d) return '';
    const s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 0) return fmt.time(d);
    if (s < 60) return 'just now';
    const steps = [
      [60, 'minute'],
      [24, 'hour'],
      [30, 'day'],
    ];
    let n = Math.floor(s / 60);
    for (const [size, word] of steps) {
      if (n < size) return `${n} ${word}${n === 1 ? '' : 's'} ago`;
      n = Math.floor(n / size);
    }
    return fmt.date(d);
  },
  /** 12,480 · 1.2M with `short` */
  num: (value, short = false) => {
    const n = Number(value);
    if (none(value, n)) return '—';
    return short ? new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n) : n.toLocaleString();
  },
  /** "33 of 4,000": how much of a limit is used, the one shape of a counter. Without a limit, the count alone. */
  of: (used, limit) => {
    const n = Number(used);
    const words = none(used, n) ? '0' : n.toLocaleString();
    const max = Number(limit);
    return none(limit, max) ? words : `${words} of ${max.toLocaleString()}`;
  },
  /** The currency an amount without one is written in. */
  get currency() {
    return accountCurrency;
  },
  /**
   * An amount kept in cents: `fmt.money(1290, 'EUR')` → €12.90; `round` leaves the cents out (€13, for the scale of
   * a chart). No currency: the account's.
   */
  money: (cents, currency, { round = false } = {}) => {
    const n = Number(cents);
    if (none(cents, n)) return '—';
    const code = /^[a-z]{3}$/i.test(String(currency || '')) ? String(currency).toUpperCase() : accountCurrency;
    const digits = round ? { maximumFractionDigits: 0 } : {};
    try {
      // (the plain sign of the currency, "$50.00", as the website writes it, never "US$50.00")
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol', ...digits }).format(
        n / 100,
      );
    } catch {
      return `${round ? Math.round(n / 100) : (n / 100).toFixed(2)} ${code}`;
    }
  },
  /** A share: `fmt.pct(0.124)` → 12.4% (give `whole` when the value is already 12.4). A whole share has no decimal: 0%, 25%. */
  pct: (value, whole = false) => {
    const n = Number(value);
    if (value === null || value === undefined || !Number.isFinite(n)) return '—';
    const p = whole ? n : n * 100;
    const one = Number(p.toFixed(1));
    return `${Math.abs(p) < 10 && !Number.isInteger(one) ? one.toFixed(1) : Math.round(p)}%`;
  },
  /** 1.4 MB */
  bytes: (value) => {
    let n = Number(value);
    if (!Number.isFinite(n) || value === null || value === undefined) return '—';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let u = 0;
    while (n >= 1024 && u < units.length - 1) {
      n /= 1024;
      u += 1;
    }
    return `${n >= 10 || u === 0 ? Math.round(n) : n.toFixed(1)} ${units[u]}`;
  },
  /** `in_progress` → In progress */
  words: (value) => {
    const s = String(value ?? '')
      .replace(/[_-]+/g, ' ')
      .trim();
    return s ? s[0].toUpperCase() + s.slice(1) : '';
  },
};
