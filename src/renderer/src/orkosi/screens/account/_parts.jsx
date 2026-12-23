/**
 * _parts.jsx — what the account pages share that the kit does not have: the hosting of the product in front, a list
 * whose rows carry their own buttons, lists read one part at a time, and amounts said in credits.
 *
 *   GET /api/apps               the products that have hosting: { data: [{ id, slug, name, … }] }
 *   GET /api/credits/balance    { data: { credits_per_dollar, … } }: how many credits a ledger cent is
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Failed, Icon, Loading, fmt, useLoad } from '../../kit.jsx';
import './account.css';

/**
 * The hosting of the product in front: the routes under `/customer-apps/:appId` name it, not the product.
 * `id` is its id there, null for a product without hosting.
 */
export function useApp() {
  const { product } = useOrkosi();
  const apps = useLoad(() => api.get('/apps', { limit: 200 }), [product?.id]);
  const app = listOf(apps.data, 'apps').find((a) => a.slug === product?.slug) || null;
  return {
    id: app ? String(app.id) : null,
    base: app ? `/customer-apps/${app.id}` : null,
    ready: apps.data !== undefined,
    error: apps.error,
    reload: apps.reload,
  };
}

/** The page once the hosting is known; `none` says what a product without hosting misses here. */
export function WithApp({ app, none, children }) {
  if (app.error) return <Failed error={app.error} onRetry={app.reload} />;
  if (!app.ready) return <Loading />;
  if (!app.base)
    return (
      <Empty icon="server" title="Not set up on Orkosi yet">
        {none}
      </Empty>
    );
  return children;
}

/** `credits(1200)` → "1,200 credits": ledger cents as the platform counts them; just "credits" until the rate is known. */
export function useCredits() {
  const balance = useLoad(() => api.get('/credits/balance'), []);
  const perDollar = Number(itemOf(balance.data)?.credits_per_dollar) || 0;
  const words = (cents) => (perDollar ? creditWords((Number(cents) || 0) * (perDollar / 100)) : 'credits');
  return words;
}
export const creditWords = (n) => {
  const whole = Math.round(Number(n) || 0);
  return `${fmt.num(whole)} ${Math.abs(whole) === 1 ? 'credit' : 'credits'}`;
};
export const countOf = (n, one, many = `${one}s`) => `${fmt.num(Number(n) || 0)} ${Number(n) === 1 ? one : many}`;

/**
 * A list whose rows carry their own buttons: `[{ id, icon, tone, title, sub, right, actions, onOpen, children }]`.
 */
export function Lines({ items, label, empty = 'Nothing here yet.' }) {
  if (!items?.length) return <p className="ok-none muted">{empty}</p>;
  return (
    <ul className="ac-lines" aria-label={label}>
      {items.map((item) => (
        <li key={item.id}>
          <div className="ac-line">
            {item.lead || (item.icon && <Icon name={item.icon} size={15} className={item.tone ? `ac-tone-${item.tone}` : 'ac-tone'} />)}
            <div className="ac-line-words">
              {item.onOpen ? (
                <button type="button" className="ac-line-open" onClick={item.onOpen}>
                  {item.title}
                </button>
              ) : (
                <span className="ac-line-title">{item.title}</span>
              )}
              {item.sub && <span className="muted">{item.sub}</span>}
              {item.children}
            </div>
            {item.right && <span className="ac-line-right">{item.right}</span>}
            {item.actions && <span className="ac-line-actions">{item.actions}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * A list read one part at a time. `read(from)` answers `{ rows, next }`; `next` is what the following part is asked
 * with, null at the end. The first part is read again with `every`; a row that is in two parts is shown once.
 */
export function useParts(read, deps, opts) {
  const key = JSON.stringify(deps);
  const first = useLoad(() => read(null), deps, opts);
  const [older, setOlder] = useState({ key, rows: [], next: undefined });
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(null);
  const mine = older.key === key ? older : { key, rows: [], next: undefined };
  const next = mine.next === undefined ? first.data?.next : mine.next;
  const seen = new Set();
  const rows = [...(first.data?.rows || []), ...mine.rows].filter((r) => !seen.has(String(r.id)) && seen.add(String(r.id)));
  const more = async () => {
    setBusy(true);
    setRefused(null);
    try {
      const part = await read(next);
      setOlder({ key, rows: [...mine.rows, ...part.rows], next: part.next });
    } catch (err) {
      setRefused(err.message);
    } finally {
      setBusy(false);
    }
  };
  const reload = async () => {
    setOlder({ key, rows: [], next: undefined });
    await first.reload(true);
  };
  return { state: first, rows, hasMore: next !== null && next !== undefined, more, busy, refused, reload };
}

/** "Show older …" under a list read with `useParts`. */
export function More({ list, label }) {
  if (!list.hasMore) return null;
  return (
    <div className="ac-more">
      {list.refused && <p className="ok-field-error">{list.refused}</p>}
      <button type="button" className="btn btn-sm" onClick={list.more} disabled={list.busy}>
        {list.busy && <Icon name="loader-circle" className="spin" />} {label}
      </button>
    </div>
  );
}

/** A choice of one out of a few, as the system's own list: `[{ value, label }]`. */
export function Pick({ label, value, options, onChange, disabled }) {
  return (
    <select
      className="input select select-sm"
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** A sentence that stands out on a page: something waits, failed or needs to be known first. */
export const Note = ({ tone = 'info', title, children, action }) => (
  <div className={`ac-note is-${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
    <div>
      {title && <strong>{title}</strong>}
      {children && <p>{children}</p>}
    </div>
    {action}
  </div>
);

/** The host of an address, without `www.`. */
export function hostOf(url) {
  try {
    return new URL(String(url)).hostname.replace(/^www\./, '');
  } catch {
    return String(url || '');
  }
}
