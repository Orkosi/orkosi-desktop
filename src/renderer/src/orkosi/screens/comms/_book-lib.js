/**
 * _book-lib.js: the clock and the words of Bookings. Every time on the screen is on the clock of the business, whatever
 * the clock of this computer says; minutes of a day are counted from midnight; money is in cents.
 */
import { fmt } from '../../kit.jsx';

export const basesOf = (app) => `/customer-apps/${encodeURIComponent(app)}/bookings`;
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const COLORS = ['blue', 'slate', 'red', 'orange', 'amber', 'green', 'teal', 'indigo', 'purple', 'pink'].map((id) => ({
  id,
  label: id[0].toUpperCase() + id.slice(1),
}));

const parts = (instant, zone) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  );
/** The day and the time of a moment on the clock of the business. */
export const clockDay = (instant, zone) => {
  const p = parts(instant, zone);
  return `${p.year}-${p.month}-${p.day}`;
};
export const clockTime = (instant, zone) => {
  const p = parts(instant, zone);
  return `${p.hour}:${p.minute}`;
};
/** The moment a day and a time of the business are. */
export function momentOf(day, time, zone) {
  const guess = Date.parse(`${day}T${time}:00Z`);
  const seen = (at) => Date.parse(`${clockDay(at, zone)}T${clockTime(at, zone)}:00Z`);
  let at = guess - (seen(guess) - guess);
  at -= seen(at) - guess;
  return new Date(at).toISOString();
}
export const dayWords = (day, opts = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, opts);
export const mondayOf = (day) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const timeOf = (minute) => `${String(Math.floor((minute % 1440) / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export const minuteOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const spansWords = (spans = []) =>
  spans.length ? spans.map((s) => `${timeOf(s.start_minute)} to ${timeOf(s.end_minute)}`).join(', ') : 'Closed';

export const priceWords = (cents, currency) =>
  cents === null || cents === undefined ? 'On request' : Number(cents) === 0 ? 'Free' : fmt.money(Number(cents), currency);
export const longWords = (minutes) => {
  const n = Number(minutes || 0);
  return n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}`;
};

export const STATUS = {
  confirmed: ['Confirmed', 'info'],
  completed: ['Came', 'ok'],
  no_show: ['Did not come', 'warn'],
  cancelled: ['Cancelled', 'bad'],
};
export const SOURCE = {
  backoffice: 'The team',
  online: 'The booking page',
  google: 'Google',
  assistant: 'The assistant',
  api: 'Another app',
};
export const METHODS = [
  { id: 'cash', label: 'Cash' },
  { id: 'card', label: 'Card' },
  { id: 'mbway', label: 'MB WAY' },
  { id: 'transfer', label: 'Bank transfer' },
  { id: 'online', label: 'Online' },
  { id: 'other', label: 'Another way' },
];
export const choices = (rows, none) => [
  ...(none ? [{ id: '', label: none }] : []),
  ...rows.filter((r) => r.active !== false).map((r) => ({ id: r.id, label: r.name })),
];
