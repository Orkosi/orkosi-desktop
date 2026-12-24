/**
 * kit.jsx — what every screen of Orkosi in the app is built from: reading a route and showing its three states
 * (reading, refused, nothing yet), the page frame, panels, numbers, lists, forms, a small chart, and the windows that
 * ask before something is changed. One look for every page; a screen holds what is its own.
 *
 *   const tasks = useLoad(() => api.get('/tasks', { limit: 50 }), [product?.id]);
 *   <Page actions={<button className="btn btn-primary">New</button>}>
 *     <Load state={tasks} empty={<Empty icon="list-todo" title="No task yet" />} isEmpty={(b) => !listOf(b).length}>
 *       {(body) => <Table cols={…} rows={listOf(body)} />}
 *     </Load>
 *   </Page>
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { Dialog } from '../Dialogs.jsx';
import { Rich } from '../ChatView.jsx';
import { call } from '../desktop.js';
import { useOrkosi } from './context.js';
import { api } from './api.js';
import { skeletonPlan } from './skeleton-shape.js';
import { statusLabel, statusTone } from './status-tones.js';
import { tabOf } from './tabs.js';

// ── reading and changing ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Reads something when the screen opens and again when `deps` change. The answer of an earlier read never
 * replaces a later one. `every` (ms) reads again while the window is in front.
 * @template T
 * @param {() => Promise<T>} read
 * @param {any[]} deps
 * @param {{ every?: number, skip?: boolean }} [opts]
 * @returns {{ data: T|undefined, error: any, loading: boolean, reload: () => Promise<void>, setData: (next: any) => void }}
 */
export function useLoad(read, deps, { every = 0, skip = false } = {}) {
  const [state, setState] = useState({ data: undefined, error: null, loading: !skip });
  const turn = useRef(0);
  const reader = useRef(read);
  reader.current = read;
  const reload = useCallback(async (quiet = false) => {
    const mine = (turn.current += 1);
    if (!quiet) setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await reader.current();
      if (mine === turn.current) setState({ data, error: null, loading: false });
    } catch (error) {
      // (a read again in the background that failed keeps what is shown: the next one may succeed)
      if (mine === turn.current) setState((s) => (quiet && s.data !== undefined ? s : { data: undefined, error, loading: false }));
    }
  }, []);
  useEffect(() => {
    if (skip) {
      turn.current += 1;
      setState({ data: undefined, error: null, loading: false });
      return undefined;
    }
    reload();
    if (!every) return undefined;
    const timer = setInterval(() => document.hasFocus() && reload(true), every);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller names what a new read depends on
  }, [...deps, skip, every, reload]);
  const setData = useCallback((next) => setState((s) => ({ ...s, data: typeof next === 'function' ? next(s.data) : next })), []);
  return { ...state, reload, setData };
}

/**
 * Something the person does: `run(() => api.post(…), 'Saved.')` answers the result, or undefined after saying the
 * refusal in the server's own words. `busy` is true while it runs (a button is disabled with it).
 */
export function useAct() {
  const { toast } = useOrkosi();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (act, done) => {
      setBusy(true);
      try {
        const out = await act();
        if (done) toast(done, 'ok');
        return out === undefined ? true : out;
      } catch (err) {
        toast(err.message);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return { run, busy };
}

// ── words for numbers and dates ───────────────────────────────────────────────────────────────────────────────────

const asDate = (value) => {
  if (value === null || value === undefined || value === '') return null;
  // (a day written alone, 2026-12-22, is that day here: read as a moment it is the evening before, west of Greenwich)
  const day = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (day) return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
  const d = value instanceof Date ? value : new Date(typeof value === 'number' && value < 1e12 ? value * 1000 : value);
  return Number.isNaN(d.getTime()) ? null : d;
};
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
    if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return '—';
    return short ? new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n) : n.toLocaleString();
  },
  /** An amount kept in cents: `fmt.money(1290, 'EUR')` → €12.90 */
  money: (cents, currency = 'USD') => {
    const n = Number(cents);
    if (cents === null || cents === undefined || cents === '' || !Number.isFinite(n)) return '—';
    try {
      // (the plain sign of the currency, "$50.00", as the website writes it, never "US$50.00")
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: String(currency || 'USD').toUpperCase(),
        currencyDisplay: 'narrowSymbol',
      }).format(n / 100);
    } catch {
      return `${(n / 100).toFixed(2)} ${currency}`;
    }
  },
  /** A share: `fmt.pct(0.124)` → 12.4% (give `whole` when the value is already 12.4) */
  pct: (value, whole = false) => {
    const n = Number(value);
    if (value === null || value === undefined || !Number.isFinite(n)) return '—';
    return `${(whole ? n : n * 100).toFixed(Math.abs(whole ? n : n * 100) < 10 ? 1 : 0)}%`;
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

// ── the frame of a page ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * The body of a screen: the page's name and what it is for (from the bar's own data), what can be done on it at
 * the right, then its content. `title` and `hint` replace the bar's words when a screen shows one thing of a list.
 * @param {{ title?: string, hint?: string, actions?: any, back?: { label: string, onClick: () => void }, narrow?: boolean, children: any }} props
 */
export function Page({ title, hint, actions, back, narrow = false, children }) {
  const { page } = useOrkosi();
  return (
    <div className="ok-page" data-screen={page?.id}>
      <div className={`ok-page-in ${narrow ? 'is-narrow' : ''}`}>
        {back && (
          <button type="button" className="ok-back" onClick={back.onClick}>
            <Icon name="arrow-left" size={13} /> {back.label}
          </button>
        )}
        <header className="ok-head">
          <div className="ok-head-words">
            <h1>{title || page?.label}</h1>
            {(hint ?? page?.hint) && <p className="muted">{hint ?? page?.hint}</p>}
          </div>
          {actions && <div className="ok-actions">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}

/** A titled block of a page. `flush`: its content reaches the edges (a table, a list). */
export function Panel({ title, hint, actions, flush = false, children, label }) {
  return (
    <section className={`ok-panel ${flush ? 'is-flush' : ''}`} aria-label={label || (typeof title === 'string' ? title : undefined)}>
      {(title || actions) && (
        <header className="ok-panel-head">
          <div>
            {title && <h2>{title}</h2>}
            {hint && <p className="muted">{hint}</p>}
          </div>
          {actions && <div className="ok-actions">{actions}</div>}
        </header>
      )}
      <div className="ok-panel-body">{children}</div>
    </section>
  );
}

/** Headline numbers: `[{ label, value, hint, tone: 'ok'|'warn'|'bad' }]`. */
export function Stats({ items }) {
  return (
    <div className="ok-stats" data-count={items.length}>
      {items.map((item) => (
        <div key={item.label} className="ok-stat">
          <span className="ok-stat-label">{item.label}</span>
          <strong className={item.tone ? `is-${item.tone}` : ''}>{item.value ?? '—'}</strong>
          {item.hint && <span className="muted">{item.hint}</span>}
        </div>
      ))}
    </div>
  );
}

/** Two or three blocks side by side (they stack when the window is narrow). */
export const Columns = ({ children, wide = false }) => <div className={`ok-columns ${wide ? 'is-wide-first' : ''}`}>{children}</div>;

// ── the three states of something read ────────────────────────────────────────────────────────────────────────────

export function Loading({ words = 'Reading…' }) {
  return (
    <div className="ok-state" role="status">
      <Icon name="loader-circle" className="spin" /> {words}
    </div>
  );
}

/** Nothing here yet: what would be here, and the way to make the first one. */
export function Empty({ icon = 'inbox', title, children, action }) {
  return (
    <div className="ok-empty">
      <Icon name={icon} size={22} />
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

/** A read that was refused, in the server's own words, and the way to ask again. */
export function Failed({ error, onRetry }) {
  const { go } = useOrkosi();
  const plan = error?.status === 402 || /upgrade|plan/i.test(String(error?.code || ''));
  // A product whose site is not made yet has nothing to show here: that is where it stands, not a read that failed.
  if (error?.code === 'NOT_PROVISIONED')
    return (
      <Empty
        icon="package"
        title="Not set up yet"
        action={
          <button type="button" className="btn btn-sm" onClick={onRetry}>
            <Icon name="rotate-cw" /> Look again
          </button>
        }
      >
        {error.message}. This page fills once the product has its site.
      </Empty>
    );
  return (
    <div className="ok-empty ok-failed" role="alert">
      <Icon name={error?.status === 403 ? 'lock-keyhole' : 'circle-alert'} size={22} />
      <h3>
        {error?.status === 403
          ? 'Not for your role'
          : error?.status === 404
            ? 'Not here'
            : plan
              ? 'Not in your plan'
              : 'This could not be read'}
      </h3>
      <p className="muted">{error?.message || 'Orkosi did not answer.'}</p>
      <div className="row">
        {onRetry && error?.status !== 403 && (
          <button type="button" className="btn btn-sm" onClick={() => onRetry()}>
            <Icon name="rotate-cw" /> Try again
          </button>
        )}
        {plan && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => go('plan')}>
            See the plans
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Loading in the shape of what is coming, so the page does not jump when it arrives: lines of text, the rows of a
 * table, stat tiles, or one block. No words: the content's own words take its place.
 *
 *   <Skeleton lines={3} />              lines of text of varying width
 *   <Skeleton rows={5} cols={4} />      the rows of a table
 *   <Skeleton tiles={4} />              stat tiles, laid out like <Stats />
 *   <Skeleton card />                   a block with a panel's look · <Skeleton height={120} /> a block that tall
 *
 * @param {{ lines?: number, rows?: number, cols?: number, tiles?: number, card?: boolean, height?: number, className?: string }} props
 */
export function Skeleton({ className = '', ...shape }) {
  const plan = skeletonPlan(shape);
  const bone = (part, key) => <span key={key} className="ok-bone" style={part.width ? { width: part.width } : undefined} />;
  return (
    <div className={`ok-skeleton is-${plan.kind} ${className}`} role="status" aria-busy="true" aria-label="Reading" data-state="loading">
      {plan.kind === 'lines' && plan.lines.map(bone)}
      {plan.kind === 'rows' &&
        plan.rows.map((cells, r) => (
          <span key={r} className="ok-skeleton-row">
            {cells.map((cell, c) => (
              <span key={c} className="ok-skeleton-cell">
                {bone(cell)}
              </span>
            ))}
          </span>
        ))}
      {plan.kind === 'tiles' &&
        Array.from({ length: plan.tiles }, (_, i) => (
          <span key={i} className="ok-skeleton-tile">
            <span className="ok-bone" style={{ width: '45%' }} />
            <span className="ok-bone is-tall" style={{ width: '60%' }} />
          </span>
        ))}
      {plan.kind === 'block' && <span className={`ok-bone is-block ${plan.card ? 'is-card' : ''}`} style={{ height: plan.height }} />}
    </div>
  );
}

/**
 * Shows what `useLoad` read: reading, refused, nothing yet (`isEmpty`), or the content. `skeleton`: what is shown
 * in place of the centred "Reading…" while the first read is under way (`<Skeleton rows={5} />`).
 * @param {{ state: ReturnType<typeof useLoad>, children: (data: any) => any, empty?: any, isEmpty?: (data: any) => boolean, skeleton?: any }} props
 */
export function Load({ state, children, empty = null, isEmpty, skeleton }) {
  if (state.error) return <Failed error={state.error} onRetry={state.reload} />;
  if (state.data === undefined) return state.loading ? (skeleton ?? <Loading />) : null;
  if (empty && isEmpty?.(state.data)) return empty;
  return children(state.data);
}

// ── lists ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const TONES = { ok: 'is-ok', warn: 'is-warn', bad: 'is-bad', info: 'is-info', muted: '' };
/** A short word about a state: `<Badge tone="ok">Live</Badge>`. `status`: the word as the API wrote it, for a test to find. */
export const Badge = ({ tone = 'muted', status, children }) => (
  <span className={`ok-badge ${TONES[tone] || ''}`} data-status={status || undefined}>
    {children}
  </span>
);

/**
 * A status word of Orkosi's API as a badge: one map (status-tones.js) from the word to its tone and its words in
 * sentence case, so "scheduled" is said the same on every screen. `label` replaces the words; an unknown status
 * shows its own words in the muted tone.
 * @param {{ status: string|null|undefined, label?: any }} props
 */
export const StatusBadge = ({ status, label }) => (
  <Badge tone={statusTone(status)} status={status}>
    {label ?? statusLabel(status)}
  </Badge>
);

/** The tone a state's word is usually said in. */
export function toneOf(status) {
  const s = String(status || '').toLowerCase();
  if (
    /^(active|live|done|ok|healthy|success|succeeded|paid|verified|connected|published|sent|delivered|approved|merged|open|enabled|ready|up|completed|running)$/.test(
      s,
    )
  )
    return 'ok';
  if (
    /^(failed|error|down|bounced|rejected|cancelled|canceled|expired|blocked|overdue|unhealthy|critical|disconnected|past_due|suspended)$/.test(
      s,
    )
  )
    return 'bad';
  if (
    /^(pending|queued|draft|scheduled|paused|waiting|waiting_for_user|pending_approval|review|in_review|warning|degraded|trialing|on_hold|building|in_progress|processing|unverified)$/.test(
      s,
    )
  )
    return 'warn';
  return 'muted';
}

/**
 * A table. `cols`: `[{ key, label, render?: (row) => any, align?: 'right', width?, mono? }]`. `onRow` makes a row
 * something to press. Text in a cell can be selected and copied.
 */
export function Table({ cols, rows, keyOf = (row, n) => row.id ?? n, onRow, label, empty = 'Nothing here yet.' }) {
  if (!rows?.length) return <p className="ok-none muted">{empty}</p>;
  return (
    <div className="ok-table-wrap">
      <table className="ok-table" aria-label={label}>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.key} className={c.align === 'right' ? 'num' : ''} style={c.width ? { width: c.width } : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, n) => (
            <tr
              key={keyOf(row, n)}
              className={onRow ? 'is-press' : ''}
              tabIndex={onRow ? 0 : undefined}
              onClick={onRow ? () => onRow(row) : undefined}
              onKeyDown={onRow ? (e) => e.key === 'Enter' && onRow(row) : undefined}
            >
              {cols.map((c) => (
                <td key={c.key} className={`${c.align === 'right' ? 'num' : ''} ${c.mono ? 'mono' : ''}`}>
                  {c.render ? c.render(row) : (row[c.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * A list of rows with a title, a line under it and something at the right: conversations, files, members.
 * `items`: `[{ id, title, sub?, right?, icon?, picture?, tone? }]`.
 */
export function Rows({ items, onOpen, empty = 'Nothing here yet.', current }) {
  if (!items?.length) return <p className="ok-none muted">{empty}</p>;
  return (
    <ul className="ok-rows">
      {items.map((item) => {
        const inside = (
          <>
            {item.picture ? <Picture src={item.picture} size={28} /> : item.icon ? <Icon name={item.icon} /> : null}
            <span className="ok-row-words">
              <span className="ok-row-title">{item.title}</span>
              {item.sub && <span className="muted">{item.sub}</span>}
            </span>
            {item.right && <span className="ok-row-right">{item.right}</span>}
          </>
        );
        return (
          <li key={item.id} className={item.actions ? 'has-actions' : undefined}>
            {onOpen ? (
              <button type="button" className={`ok-row ${current === item.id ? 'is-current' : ''}`} onClick={() => onOpen(item)}>
                {inside}
              </button>
            ) : (
              <div className="ok-row">{inside}</div>
            )}
            {/* buttons of the row's own (never inside the button that opens it) */}
            {item.actions && <span className="ok-row-actions">{item.actions}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** A strip of choices above a list: `[{ id, label, count? }]`. */
export function Tabs({ items, value, onChange, label = 'Show' }) {
  return (
    <div className="ok-tabs" role="tablist" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={value === item.id}
          className={value === item.id ? 'is-on' : ''}
          onClick={() => onChange(item.id)}
        >
          {item.label}
          {item.count !== undefined && item.count !== null && <span className="ok-count">{item.count}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * A tabbed screen keeps its tab in the place it is at: the tab comes from what the page was opened with
 * (`params.tab`, `go('ads', { tab: 'results' })`), falls back to `fallback` when that names no tab of the list, and
 * choosing one writes it back through the app's own navigation, so the arrows and a "go to" land on the same tab.
 *
 *   const [tab, setTab] = useTab(TABS, 'overview');
 *   <Tabs items={…} value={tab} onChange={setTab} />
 *
 * `tabs` is the screen's own list, however it writes it: ids, `[id, label, Tab]` rows or `{ id }` items (tabs.js).
 * @param {any[]} tabs
 * @param {string} [fallback]
 * @returns {[string|undefined, (tab: string) => void]}
 */
export function useTab(tabs, fallback) {
  const { page, params, go } = useOrkosi();
  const tab = tabOf(tabs, params?.tab, fallback);
  const pageId = page?.id;
  const setTab = useCallback((next) => pageId && go(pageId, { ...params, tab: next }), [go, pageId, params]);
  return [tab, setTab];
}

/** Pairs of a name and its value, in two columns: `[['Plan', 'Pro'], ['Renews', '1 Jan']]`. */
export function Facts({ items }) {
  return (
    <dl className="ok-facts">
      {items
        .filter((pair) => pair && pair[1] !== undefined && pair[1] !== null && pair[1] !== '')
        .map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

// ── forms ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A labelled control: `<Field label="Name"><input className="input" … /></Field>`. */
export function Field({ label, hint, error, children }) {
  return (
    <label className="ok-field">
      <span className="ok-field-label">{label}</span>
      {children}
      {error ? <span className="ok-field-error">{error}</span> : hint ? <span className="muted">{hint}</span> : null}
    </label>
  );
}

/** A switch with its words. */
export function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={`ok-toggle ${disabled ? 'is-off' : ''}`}>
      <input type="checkbox" role="switch" checked={Boolean(checked)} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="ok-toggle-track" aria-hidden="true" />
      <span className="ok-toggle-words">
        <span>{label}</span>
        {hint && <span className="muted">{hint}</span>}
      </span>
    </label>
  );
}

/** A search box that tells its words a moment after the person stops typing. */
export function SearchBox({ value, onChange, placeholder = 'Search', wait = 250 }) {
  const [words, setWords] = useState(value || '');
  const tell = useRef(onChange);
  tell.current = onChange;
  useEffect(() => {
    const timer = setTimeout(() => words !== (value || '') && tell.current(words), wait);
    return () => clearTimeout(timer);
  }, [words, value, wait]);
  return (
    <span className="ok-search">
      <Icon name="search" size={14} />
      <input
        className="input"
        type="search"
        value={words}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => setWords(e.target.value)}
      />
    </span>
  );
}

/**
 * A window over the page with a form or details. `onSubmit` makes it a form (Enter sends it); `footer` replaces
 * the usual Cancel / `yes` buttons.
 */
export function Modal({
  title,
  hint,
  onClose,
  onSubmit,
  yes = 'Save',
  busy = false,
  danger = false,
  disabled = false,
  wide = false,
  footer,
  children,
}) {
  const submit = onSubmit
    ? (event) => {
        event.preventDefault();
        if (!busy && !disabled) onSubmit();
      }
    : undefined;
  return (
    <Dialog label={title} wide={wide} onClose={() => !busy && onClose()} onSubmit={submit}>
      <h2>{title}</h2>
      {hint && <p className="muted">{hint}</p>}
      <div className="ok-modal-body">{children}</div>
      {footer !== undefined ? (
        footer
      ) : (
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            {onSubmit ? 'Cancel' : 'Close'}
          </button>
          {onSubmit && (
            <button type="submit" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy || disabled}>
              {busy && <Icon name="loader-circle" className="spin" />} {yes}
            </button>
          )}
        </div>
      )}
    </Dialog>
  );
}

/**
 * Asks before something that cannot be taken back, or that spends, sends or publishes:
 *   const [confirm, asking] = useConfirm();
 *   if (await confirm({ title: 'Delete this contact?', body: 'It cannot be brought back.', yes: 'Delete', danger: true })) …
 *   return <>{asking}…</>;
 */
export function useConfirm() {
  const [ask, setAsk] = useState(null);
  const confirm = useCallback((question) => new Promise((resolve) => setAsk({ ...question, resolve })), []);
  const answer = (yes) => {
    ask?.resolve(yes);
    setAsk(null);
  };
  const asking = ask ? (
    <Modal title={ask.title} onClose={() => answer(false)} onSubmit={() => answer(true)} yes={ask.yes || 'Yes'} danger={ask.danger}>
      {ask.body && <p>{ask.body}</p>}
    </Modal>
  ) : null;
  return [confirm, asking];
}

// ── pictures, text, charts ────────────────────────────────────────────────────────────────────────────────────────

/** The address of a picture or a file Orkosi names: one kept by Orkosi is often written from the root (`/api/media/…`). */
export function useMediaUrl() {
  const { origin } = useOrkosi();
  return useCallback(
    (src) => {
      const s = String(src || '').trim();
      if (!s) return '';
      if (/^(https?:|data:image\/)/i.test(s)) return s;
      return s.startsWith('/') ? `${origin}${s}` : '';
    },
    [origin],
  );
}

/**
 * A picture by its address; a picture that cannot be read shows its fallback (an icon, or a letter). A picture of
 * Orkosi's own that is not public (it needs the person's session) is read by the app and shown from its bytes.
 */
export function Picture({ src, alt = '', size, className = '', fallback = null, fit = 'cover' }) {
  const { origin } = useOrkosi();
  const url = useMediaUrl()(src);
  const [broken, setBroken] = useState(false);
  const [own, setOwn] = useState(''); // the picture as the app read it with the session
  useEffect(() => {
    setBroken(false);
    setOwn('');
  }, [url]);
  useEffect(() => () => void (own && URL.revokeObjectURL(own)), [own]);
  const failed = () => {
    const api0 = `${origin}/api/`;
    if (own || !url.startsWith(api0)) return setBroken(true);
    const [path, query = ''] = url.slice(api0.length - 1).split('?');
    return api
      .file(path, Object.fromEntries(new URLSearchParams(query)))
      .then((file) => {
        if (!/^image\//.test(file.type)) throw new Error('not a picture');
        setOwn(URL.createObjectURL(new Blob([file.data], { type: file.type })));
      })
      .catch(() => setBroken(true));
  };
  const box = size ? { width: size, height: size } : undefined;
  if (!url || broken)
    return (
      <span className={`ok-picture is-none ${className}`} style={box} aria-hidden={alt ? undefined : true}>
        {fallback}
      </span>
    );
  return (
    <img
      className={`ok-picture ${className}`}
      style={{ ...box, objectFit: fit }}
      src={own || url}
      alt={alt}
      loading="lazy"
      onError={failed}
    />
  );
}

/** Text Orkosi wrote (a report, an answer, a description): headings, lists, code, links, as text only. */
export const Prose = ({ text }) => (
  <div className="ok-prose">
    <Rich text={String(text ?? '')} />
  </div>
);

/** A link that leaves the app: opened in the person's browser. */
export function Out({ href, children }) {
  return (
    <button type="button" className="ok-out" onClick={() => call('open:external', href).catch(() => {})} title={href}>
      {children} <Icon name="external-link" size={12} />
    </button>
  );
}

/** Copies words to the clipboard and says so. */
export function Copy({ text, label = 'Copy' }) {
  const { toast } = useOrkosi();
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={() =>
        navigator.clipboard.writeText(String(text ?? '')).then(
          () => toast('Copied.', 'ok'),
          () => toast('It could not be copied.'),
        )
      }
    >
      <Icon name="copy" /> {label}
    </button>
  );
}

/**
 * A small chart of values over time or by name. `series`: `[{ label, points: [{ x, y }] }]` (`x` a date or a name);
 * `kind`: 'line' (one line per series) or 'bars' (the first series). The values are also read out in a table for
 * a screen reader. A point without a value (`y: null`) is a gap: nothing was measured there, which is not zero.
 */
export function Chart({ series, kind = 'line', height = 180, format = (v) => fmt.num(v, true), label = 'Chart' }) {
  const shown = useMemo(() => (series || []).filter((s) => s?.points?.length), [series]);
  const [at, setAt] = useState(null);
  if (!shown.length) return <p className="ok-none muted">No numbers for this period yet.</p>;
  const W = 720;
  const H = height;
  const xs = shown[0].points.map((p) => p.x);
  const has = (p) => p && p.y !== null && p.y !== undefined && p.y !== '' && Number.isFinite(Number(p.y));
  const top = Math.max(1, ...shown.flatMap((s) => s.points.map((p) => Number(p.y) || 0)));
  const nice = (() => {
    const pow = 10 ** Math.floor(Math.log10(top));
    return [1, 2, 5, 10].map((m) => m * pow).find((v) => v >= top) || top;
  })();
  // (the left edge gives the longest word of the scale its room: an amount with its currency is longer than a count)
  const widest = Math.max(...[0, 0.5, 1].map((part) => String(format(nice * part)).length));
  const pad = { l: Math.max(44, Math.min(96, 12 + widest * 6.4)), r: 10, t: 10, b: 22 };
  // a line is drawn in the runs that have values: it does not fall to zero where nothing was measured
  const runsOf = (points) => {
    const runs = [];
    let run = [];
    points.forEach((p, i) => {
      if (has(p)) run.push(`${xOf(i)},${yOf(p.y)}`);
      else if (run.length) {
        runs.push(run);
        run = [];
      }
    });
    if (run.length) runs.push(run);
    return runs;
  };
  const n = xs.length;
  const xOf = (i) => pad.l + (n === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (n - 1));
  const yOf = (v) => pad.t + (1 - (Number(v) || 0) / nice) * (H - pad.t - pad.b);
  const band = (W - pad.l - pad.r) / n;
  const wordOf = (x) =>
    asDate(x) && !/^\d{1,4}$/.test(String(x)) ? asDate(x).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : String(x);
  const every = Math.max(1, Math.ceil(n / 7));
  return (
    <figure className="ok-chart" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseLeave={() => setAt(null)}>
        {[0, 0.5, 1].map((part) => (
          <g key={part}>
            <line className="ok-chart-grid" x1={pad.l} x2={W - pad.r} y1={yOf(nice * part)} y2={yOf(nice * part)} />
            <text className="ok-chart-axis" x={pad.l - 6} y={yOf(nice * part) + 3} textAnchor="end">
              {format(nice * part)}
            </text>
          </g>
        ))}
        {xs.map((x, i) =>
          i % every === 0 ? (
            // (the first and the last word of a line start and end with the plot, so neither is cut at its edge)
            <text
              key={i}
              className="ok-chart-axis"
              x={kind === 'bars' ? pad.l + band * (i + 0.5) : xOf(i)}
              y={H - 6}
              textAnchor={kind === 'bars' || n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
            >
              {wordOf(x)}
            </text>
          ) : null,
        )}
        {kind === 'bars'
          ? shown[0].points.map((p, i) =>
              !has(p) ? null : (
                <rect
                  key={i}
                  className={`ok-chart-bar ${at === i ? 'is-at' : ''}`}
                  x={pad.l + band * i + band * 0.15}
                  width={Math.max(1, band * 0.7)}
                  y={yOf(p.y)}
                  height={Math.max(0, H - pad.b - yOf(p.y))}
                  onMouseEnter={() => setAt(i)}
                />
              ),
            )
          : shown.flatMap((s, k) =>
              runsOf(s.points).map((run, r) =>
                run.length === 1 ? (
                  <circle
                    key={`${s.label || k}:${r}`}
                    className={`ok-chart-dot is-${k % 4}`}
                    cx={run[0].split(',')[0]}
                    cy={run[0].split(',')[1]}
                    r="2"
                  />
                ) : (
                  <polyline key={`${s.label || k}:${r}`} className={`ok-chart-line is-${k % 4}`} points={run.join(' ')} />
                ),
              ),
            )}
        {kind !== 'bars' &&
          xs.map((x, i) => (
            <rect key={i} className="ok-chart-hit" x={xOf(i) - band / 2} width={band} y={0} height={H} onMouseEnter={() => setAt(i)} />
          ))}
        {kind !== 'bars' && at !== null && <line className="ok-chart-at" x1={xOf(at)} x2={xOf(at)} y1={pad.t} y2={H - pad.b} />}
      </svg>
      <figcaption>
        {at !== null ? (
          <>
            <strong>{wordOf(xs[at])}</strong>
            {shown.map((s, k) => (
              <span key={s.label || k} className={`ok-chart-key is-${k % 4}`}>
                {s.label ? `${s.label}: ` : ''}
                {has(s.points[at]) ? format(s.points[at].y) : 'not measured'}
              </span>
            ))}
          </>
        ) : (
          shown.map((s, k) =>
            s.label ? (
              <span key={s.label} className={`ok-chart-key is-${k % 4}`}>
                {s.label}
              </span>
            ) : null,
          )
        )}
      </figcaption>
    </figure>
  );
}

/** A share of a whole as a bar: `<Meter value={320} of={1000} />`. */
export function Meter({ value, of, tone }) {
  const part = of > 0 ? Math.max(0, Math.min(1, Number(value) / Number(of))) : 0;
  return (
    <span
      className={`ok-meter ${tone ? `is-${tone}` : part > 0.9 ? 'is-bad' : part > 0.7 ? 'is-warn' : ''}`}
      role="meter"
      aria-valuenow={Math.round(part * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: `${part * 100}%` }} />
    </span>
  );
}

/**
 * A screen of something the app does not do itself yet (a drawing canvas, a code editor of the hosted product):
 * said plainly, with what the page is for and the way to it in the browser. Used only where a part truly is not
 * in the app; everything that can be read or changed through Orkosi's routes is a screen of its own.
 */
export function InBrowser({ what, path, children }) {
  const { origin } = useOrkosi();
  return (
    <div className="ok-empty">
      <Icon name="app-window" size={22} />
      <h3>{what}</h3>
      {children && <p className="muted">{children}</p>}
      <button type="button" className="btn btn-sm" onClick={() => call('open:external', `${origin}${path}`).catch(() => {})}>
        Open it in the browser <Icon name="external-link" size={12} />
      </button>
    </div>
  );
}

export { Icon };
