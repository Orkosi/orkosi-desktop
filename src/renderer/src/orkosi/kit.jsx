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
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { Dialog } from '../Dialogs.jsx';
import { Rich } from '../ChatView.jsx';
import { call } from '../desktop.js';
import { useOrkosi } from './context.js';
import { api } from './api.js';
import { fmt } from './format.js';
import { onLive, useLiveState } from './live.js';
import { hrefOf, wallOf } from './plan-limits.js';
import { skeletonPlan } from './skeleton-shape.js';
import { statusLabel, statusTone } from './status-tones.js';
import { tabFocusIndex, tabOf } from './tabs.js';

// ── reading and changing ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Reads something when the screen opens and again when `deps` change. The answer of an earlier read never
 * replaces a later one. `every` (ms) reads again while the window is in front. `live` (a kind, or kinds: 'task',
 * 'message', 'notification', 'credit') reads again the moment the app's live connection to Orkosi says something
 * of that kind changed (live.js); while that connection is up, the timer reads only now and then, as a fallback.
 * @template T
 * @param {() => Promise<T>} read
 * @param {any[]} deps
 * @param {{ every?: number, skip?: boolean, live?: string|string[] }} [opts]
 * @returns {{ data: T|undefined, error: any, loading: boolean, reload: () => Promise<void>, setData: (next: any) => void }}
 */
export function useLoad(read, deps, { every = 0, skip = false, live = null } = {}) {
  // Hide a prior query's answer on the very render that changes the product, period or filter.
  // Refreshes with identical inputs may keep their figures while the next request is pending.
  const inputs = [...deps, skip];
  const [active, setActive] = useState(inputs);
  const same = active.length === inputs.length && active.every((value, i) => Object.is(value, inputs[i]));
  const empty = { data: undefined, error: null, loading: !skip };
  const [state, setState] = useState(empty);
  const turn = useRef(0);
  const reader = useRef(read);
  reader.current = read;
  const kinds = live ? (Array.isArray(live) ? live : [live]).join(',') : '';
  const { connected } = useLiveState();
  // (a read that follows the live connection leaves its timer to the slow fallback while the connection is up)
  const period = every && kinds && connected ? Math.max(every * 5, 60000) : every;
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
    if (!same) {
      setActive(inputs);
      setState(empty);
    }
    if (skip) {
      turn.current += 1;
      setState({ data: undefined, error: null, loading: false });
      return undefined;
    }
    reload();
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller names what a new read depends on
  }, [...deps, skip, reload]);
  useEffect(() => {
    if (skip || !period) return undefined;
    const timer = setInterval(() => document.hasFocus() && reload(true), period);
    return () => clearInterval(timer);
  }, [skip, period, reload]);
  useEffect(() => {
    if (skip || !kinds) return undefined;
    let soon = null;
    // (changes that arrive together are one read; the window need not be in front: it is current when it is)
    const off = onLive(kinds.split(','), () => {
      if (soon) return;
      soon = setTimeout(() => {
        soon = null;
        reload(true);
      }, 150);
    });
    return () => {
      off();
      if (soon) clearTimeout(soon);
    };
  }, [skip, kinds, reload]);
  const setData = useCallback((next) => setState((s) => ({ ...s, data: typeof next === 'function' ? next(s.data) : next })), []);
  return { ...(same ? state : empty), reload, setData };
}

/**
 * Something the person does: `run(() => api.post(…), 'Saved.')` answers the result, or undefined after saying the
 * refusal in the server's own words. A refusal at a limit of the plan opens the wall instead (Wall.jsx, through
 * the context's `wall`). `busy` is true while it runs (a button is disabled with it).
 */
export function useAct() {
  const { toast, wall } = useOrkosi();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (act, done) => {
      setBusy(true);
      try {
        const out = await act();
        if (done) toast(done, 'ok');
        return out === undefined ? true : out;
      } catch (err) {
        if (!wall?.(err)) toast(err.message);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [toast, wall],
  );
  return { run, busy };
}

// ── words for numbers and dates: format.js (`fmt`), re-exported below ─────────────────────────────────────────────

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

/**
 * Headline numbers: `[{ label, value, hint, tone: 'ok'|'warn'|'bad' }]`. One shape for every tile: the label on
 * one line, the figure under it at the same height on every tile, and a line of words under the figure (empty
 * when there is none, so the figures of a row line up). A tile with no figure shows a dash, never a word in the
 * figure's place. `hint` may be a list: each part on a line of its own.
 */
export function Stats({ items }) {
  const dash = (value) => value === null || value === undefined || value === '';
  return (
    <div className="ok-stats" data-count={items.length}>
      {items.map((item) => (
        <div key={item.label} className="ok-stat">
          <span className="ok-stat-label" title={typeof item.label === 'string' ? item.label : undefined}>
            {item.label}
          </span>
          <strong className={item.tone ? `is-${item.tone}` : ''}>{dash(item.value) ? '—' : item.value}</strong>
          <span className="muted ok-stat-hint">
            {Array.isArray(item.hint) ? item.hint.filter(Boolean).map((part, i) => <span key={i}>{part}</span>) : item.hint}
          </span>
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

/**
 * A read that was refused, in the server's own words, and the way to ask again. A read refused at a limit of the
 * plan (the refusal names the limit) shows the limit's title and the server's button, which opens the plans on the
 * website in the browser.
 */
export function Failed({ error, onRetry }) {
  const { go, origin } = useOrkosi();
  const wall = wallOf(error);
  const plan = !wall && (error?.status === 402 || /upgrade|plan/i.test(String(error?.code || '')));
  const href = wall ? hrefOf(wall.action, origin) : null;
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
      <Icon name={wall || error?.status === 403 ? 'lock-keyhole' : 'circle-alert'} size={22} />
      <h3>
        {wall
          ? wall.title
          : error?.status === 403
            ? 'Not for your role'
            : error?.status === 404
              ? 'Not here'
              : plan
                ? 'Not in your plan'
                : 'This could not be read'}
      </h3>
      <p className="muted">{error?.message || 'Orkosi did not answer.'}</p>
      <div className="row">
        {onRetry && error?.status !== 403 && !wall && (
          <button type="button" className="btn btn-sm" onClick={() => onRetry()}>
            <Icon name="rotate-cw" /> Try again
          </button>
        )}
        {plan && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => go('plan')}>
            See the plans
          </button>
        )}
        {href && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => call('open:external', href).catch(() => {})}>
            {wall.action.label} <Icon name="external-link" size={12} />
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
 * something to press. Text in a cell can be selected and copied. A table wider than its place scrolls sideways and
 * says so: the edge that hides more columns is shaded (`data-edge` on the wrap: left, right, both, none).
 */
export function Table({ cols, rows, keyOf = (row, n) => row.id ?? n, onRow, label, empty = 'Nothing here yet.' }) {
  const wrap = useRef(null);
  const [edge, setEdge] = useState('none');
  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const look = () => setEdge(scrollEdges(el));
    look();
    el.addEventListener('scroll', look, { passive: true });
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => {
      el.removeEventListener('scroll', look);
      watch.disconnect();
    };
  }, [rows, cols]);
  if (!rows?.length) return <p className="ok-none muted">{empty}</p>;
  return (
    <div className="ok-table-edge" data-edge={edge}>
      <div className="ok-table-wrap" ref={wrap}>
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
    </div>
  );
}

/** Which edges of a box that scrolls sideways hide more of it: 'none', 'left', 'right' or 'both'. */
export function scrollEdges(el) {
  const more = el.scrollWidth - el.clientWidth;
  if (more <= 1) return 'none';
  const left = el.scrollLeft > 1;
  const right = el.scrollLeft < more - 1;
  return left && right ? 'both' : left ? 'left' : right ? 'right' : 'none';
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
  const [focus, setFocus] = useState(null);
  const selected = items.findIndex((item) => item.id === value);
  const stop = focus !== null && focus < items.length ? focus : Math.max(0, selected);
  return (
    <div className="ok-tabs" role="tablist" aria-label={label}>
      {items.map((item, index) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={value === item.id}
          tabIndex={index === stop ? 0 : -1}
          onFocus={() => setFocus(index)}
          onBlur={() => setFocus(null)}
          onKeyDown={(event) => {
            const next = tabFocusIndex(event, index, items.length);
            if (next === null) return;
            event.preventDefault();
            event.currentTarget.parentElement.children[next]?.focus();
          }}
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
 * A window over the page with a form or details: its title and footer stay in place, the body scrolls, and it is
 * never taller than the window. `onSubmit` makes it a form (Enter sends it). `size`: 'narrow' for one small thing
 * (a picker, a key), 'wide' for a form in two columns (`wide` says the same), 'full' for a board or a wide table.
 * `actions`: more buttons of the dialog's own, in the one footer row beside Close / `yes`; `footer` replaces the
 * whole row.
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
  size,
  actions,
  footer,
  children,
}) {
  const submit = onSubmit
    ? (event) => {
        event.preventDefault();
        if (!busy && !disabled) onSubmit();
      }
    : undefined;
  const body = useRef(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = body.current;
    if (!el) return undefined;
    const look = () => setScrolls(el.scrollHeight > el.clientHeight + 1);
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const shape = size || (wide ? 'wide' : undefined);
  return (
    <Dialog label={title} wide={shape === 'full'} onClose={() => !busy && onClose()} onSubmit={submit}>
      <h2>{title}</h2>
      {hint && <p className="muted">{hint}</p>}
      <div className={`ok-modal-body ${scrolls ? 'is-scroll' : ''}`} data-size={shape} ref={body}>
        {children}
      </div>
      {footer !== undefined ? (
        footer
      ) : (
        <div className="row end ok-modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            {onSubmit ? 'Cancel' : 'Close'}
          </button>
          {actions}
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
      // (a picture chosen on this computer and not sent yet is shown from its own bytes: `blob:`)
      if (/^(https?:|data:image\/|blob:)/i.test(s)) return s;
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

/** Closes something when the pointer lands outside `box` or Escape is pressed. */
export function useAway(box, open, close) {
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => !box.current?.contains(e.target) && close();
    const key = (e) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [box, open, close]);
}

/**
 * The one menu of actions under a button, the same on a page's head, a row and a card: `items` is
 * `[{ id?, label, icon?, do, danger? }]`, `null` between two of them draws a line. The button shows `label` as its
 * words (More); `iconOnly` keeps the words for a screen reader and shows the icon alone (a row's menu). `busy`
 * turns the icon while something of it runs; `children` go above the items (a note, a filter).
 */
export function Menu({ label, items, disabled = false, busy = false, icon = 'ellipsis', iconOnly = false, children }) {
  const [open, setOpen] = useState(false);
  const [fit, setFit] = useState({ up: false, dx: 0 });
  const box = useRef(null);
  const list = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useAway(box, open, close);
  // the list stays in the window: it opens upward when the room under the button is short (the last row of a
  // table), and slides left when its right edge would leave the window (a cell past the edge of a wide table)
  useLayoutEffect(() => {
    if (!open || !list.current) return;
    const r = list.current.getBoundingClientRect();
    const up = r.bottom > window.innerHeight - 8 && r.top - r.height - box.current.offsetHeight > 8;
    const dx = r.right > window.innerWidth - 8 ? window.innerWidth - 8 - r.right : r.left < 8 ? 8 - r.left : 0;
    setFit({ up, dx });
  }, [open]);
  const shown = items.filter((item, i) => item !== null || (i > 0 && i < items.length - 1));
  const why = shown.find((item) => item?.disabled && item.why)?.why; // (one greyed item says why, under the list)
  if (!shown.some(Boolean)) return null;
  return (
    // (pressing the menu never presses the row it sits on; Escape still reaches the document, which closes it)
    <span
      className="ok-more"
      ref={box}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation()}
    >
      <button
        type="button"
        className={iconOnly ? 'icon-btn' : 'btn'}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled || busy}
        onClick={() => {
          setFit({ up: false, dx: 0 });
          setOpen(!open);
        }}
      >
        <Icon name={busy ? 'loader-circle' : icon} className={busy ? 'spin' : ''} />
        {!iconOnly && ` ${label}`}
      </button>
      {open && (
        <span
          ref={list}
          className={`ok-more-list ${fit.up ? 'is-up' : ''}`}
          role="menu"
          aria-label={label}
          style={fit.dx ? { translate: `${fit.dx}px 0` } : undefined}
        >
          {children}
          {shown.map((item, i) =>
            item === null ? (
              <span key={`sep-${i}`} className="is-sep" role="separator" />
            ) : (
              <button
                key={item.id || item.label}
                type="button"
                role="menuitem"
                className={item.danger ? 'is-danger' : ''}
                disabled={item.disabled}
                title={item.why}
                onClick={() => {
                  setOpen(false);
                  item.do();
                }}
              >
                {item.icon && <Icon name={item.icon} size={14} />} {item.label}
              </button>
            ),
          )}
          {why && <span className="muted">{why}</span>}
        </span>
      )}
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

export { Icon, fmt };
export { Chart, Meter } from './kit-chart.jsx';
