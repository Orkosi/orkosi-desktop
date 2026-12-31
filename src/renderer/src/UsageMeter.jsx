/**
 * UsageMeter.jsx — in the status bar, how much of each coding tool's plan is used, as the tool itself reports it
 * (main/limits.js): the tool's mark and the percent of the window nearest its limit, a refresh, and a panel with one
 * row per tool (its plan, when the window resets, a bar, the percent) and the detail of one tool: each window (the
 * five hours, the week), its reset in the person's own time zone and as "in 6d 16h", the credits when the tool has
 * them, when the figure was last read, and where it came from. A tool whose limit cannot be read is said so in
 * words, never shown with a guessed percent. A narrow bar shows the tool nearest its limit and how many have one.
 * (After the usage meter of Orca's status bar: stablyai/orca, MIT: NOTICE.md.)
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { ToolIcon } from './ToolIcon.jsx';
import { Switch } from './SettingRow.jsx';
import { call, desktop } from './desktop.js';
import {
  LEVEL_WORDS,
  SOURCE_WORDS,
  agoWords,
  atWords,
  barOf,
  creditWords,
  headline,
  levelOf,
  percentWords,
  untilWords,
} from './usage-level.js';
import './UsageMeter.css';

const EVERY = 5 * 60 * 1000; // read again at a modest pace while the app is open
const NARROW = '(max-width: 980px)';

/** A tool's mark and its percent, coloured by its level. */
function Mark({ t }) {
  const words = `${t.name}: ${percentWords(t.used)} of its ${t.window.name.toLowerCase()} limit used. ${LEVEL_WORDS[t.level]}.`;
  return (
    <span className={`usage-tool is-${t.level}`} title={words} aria-label={words}>
      <ToolIcon tool={t.tool} size={12} />
      <span aria-hidden="true">{percentWords(t.used)}</span>
    </span>
  );
}

/** A small bar of a share. */
function Share({ window, label }) {
  const level = levelOf(window);
  return <progress className={`usage-bar is-${level}`} max={100} value={Math.min(100, window.used)} aria-label={label} />;
}

function PlanAccount({ id, onRead, state, onState }) {
  const setting = id === 'cursor' ? 'cursorPlanRequired' : 'claudePlanRequired';
  const provider = id === 'codex' ? 'ChatGPT' : id === 'cursor' ? 'Cursor' : 'Claude';
  const toolName = id === 'codex' ? 'Codex' : id === 'cursor' ? 'Cursor Agent' : 'Claude Code';
  async function requirePlan(on) {
    onState(await call('settings:set', { [setting]: on }));
  }
  const [pending, setPending] = useState('');
  const [message, setMessage] = useState('');
  const name = id === 'claude' ? 'Anthropic' : provider;
  const [profiles, setProfiles] = useState(null);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [confirmOut, setConfirmOut] = useState(false);
  useEffect(() => {
    if (id !== 'claude') return;
    let active = true;
    call('accounts:list')
      .then((rows) => {
        if (active) setProfiles(rows.find((t) => t.tool === 'claude'));
      })
      .catch((err) => setMessage(err.message));
    return () => {
      active = false;
    };
  }, [id]);
  const current = profiles?.current;
  async function switchProfile(next) {
    setPending('switch');
    setMessage('');
    setAdding(false);
    setConfirmOut(false);
    try {
      const rows = await call('accounts:choose', { tool: 'claude', id: next || null });
      setProfiles(rows.find((t) => t.tool === 'claude'));
    } catch (error) {
      setMessage(error.message);
    } finally {
      setPending('');
    }
  }
  async function run(login, logout = false) {
    setPending(logout ? 'logout' : login ? 'login' : 'check');
    setConfirmOut(false);
    setMessage('');
    try {
      if (login && id !== 'codex' && !(id === 'claude' && (adding || current))) await requirePlan(true);
      const result = logout
        ? await call('limits:claude-logout', { expected: current })
        : login
          ? id === 'claude'
            ? await call('limits:claude-login', { expected: current, name: adding ? label.trim() : undefined })
            : await call(id === 'cursor' ? 'limits:cursor-login' : 'limits:codex-login')
          : await call('limits:account-status', id);
      if (adding && result === 'account') {
        setAdding(false);
        setLabel('');
      }

      setMessage(
        {
          account: (login ? 'Sign-in finished. ' : '') + 'Signed in with ' + provider + '. Open New chat and choose ' + toolName + '.',
          key: 'This tool uses an API key. Requests may be billed separately. Sign in with your subscription before chatting.',
          out: 'You are signed out. Sign in to use your account.',
          unknown: 'Could not verify the sign-in method. Check your account in the coding tool.',
        }[result],
      );
      await onRead(true); // the row says what the check just found
    } catch (error) {
      setMessage(error.message);
    } finally {
      if (id === 'claude')
        await call('accounts:list')
          .then((rows) => {
            const claude = rows.find((t) => t.tool === 'claude');
            setProfiles(claude);
            const staged = adding && claude?.accounts.find((a) => a.name.toLowerCase() === label.trim().replace(/\s+/g, ' ').toLowerCase());
            if (staged && staged.id !== claude.current) {
              setAdding(false);
              setMessage('The active account is unchanged. Choose ' + staged.name + ' from the list to check sign-in or retry.');
            }
          })
          .catch(() => {});
      setPending('');
    }
  }
  return (
    <div className="usage-ask">
      <div className="usage-ask-words">
        <strong>{name} account</strong>
        {id === 'claude' && profiles && (
          <>
            <div className="plan-account-actions">
              <select
                className="input select select-sm"
                disabled={!!pending}
                value={current || ''}
                aria-label="Claude account for new chats"
                onChange={(e) => switchProfile(e.target.value)}
              >
                <option value="">System default</option>
                {profiles.accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!!pending}
                onClick={() => {
                  setAdding(!adding);
                  setMessage('');
                  setConfirmOut(false);
                }}
              >
                {adding ? 'Cancel' : 'Add Claude account'}
              </button>
            </div>
            {adding ? (
              <>
                <input
                  className="input"
                  maxLength={30}
                  aria-label="Claude account name"
                  placeholder="Account name, e.g. Work"
                  disabled={!!pending}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
                <small className="usage-muted">
                  Claude Code opens your browser. The new account becomes active after verification. Your system login stays separate.
                </small>
              </>
            ) : (
              <small className="usage-muted">New chats use this account. Existing chats keep their original account.</small>
            )}
          </>
        )}

        {!(id === 'claude' && (current || adding)) && (
          <small className="usage-muted">
            Check the local sign-in or open your browser to sign in. Usage figures can be from an earlier session.
          </small>
        )}
        {id !== 'codex' && !(id === 'claude' && (current || adding)) && (
          <>
            <label>
              <input
                type="checkbox"
                checked={!!state[setting]}
                onChange={(e) => requirePlan(e.target.checked).catch((err) => setMessage(err.message))}
              />{' '}
              Require a {provider} subscription for new chats
            </label>
            <small className="usage-muted">
              Signing in turns this on. Checks the account when opening a local chat. Extra usage and terminal billing are separate.
            </small>
          </>
        )}
        <div className="plan-account-actions">
          <button type="button" className="btn btn-sm" disabled={!!pending || adding} onClick={() => run(false)}>
            {pending === 'check' ? 'Checking…' : 'Check sign-in'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!!pending || (id === 'claude' && (!profiles || (adding && !label.trim())))}
            onClick={() => run(true)}
          >
            {pending === 'login' ? 'Finish sign-in in your browser' : 'Sign in with ' + name}
          </button>
        </div>
        {current && !adding && (
          <>
            <small className="usage-muted">
              A verified Claude subscription is required for new local chats on this profile. Usage appears after a turn. Extra usage may
              cost more.
            </small>
            <div className="plan-account-actions">
              <button
                type="button"
                disabled={!!pending}
                className="btn btn-sm"
                onClick={() => (confirmOut ? run(false, true) : setConfirmOut(true))}
              >
                {confirmOut ? 'Confirm sign out' : 'Sign out'}
              </button>
              {confirmOut && (
                <button type="button" className="btn btn-sm" onClick={() => setConfirmOut(false)}>
                  Cancel
                </button>
              )}
            </div>
          </>
        )}
        {message && <small role="status">{message}</small>}
      </div>
    </div>
  );
}

/**
 * One tool in detail: its windows, credits, the age of the figure and its source; the switch of a tool whose maker
 * can be asked. `wantSwitch`: set by "Turn on" in a row, it puts the keyboard on that switch once it is on screen.
 */
function Detail({ tool, now, state, onState, onRead, toast, wantSwitch }) {
  const ask = useRef(null);
  useEffect(() => {
    if (!wantSwitch.current) return;
    wantSwitch.current = false;
    ask.current?.querySelector('input')?.focus();
  });
  if (!tool) return null;
  return (
    <section className="usage-detail" aria-label={`${tool.name} in detail`}>
      <header>
        <ToolIcon tool={tool.tool} size={15} />
        <strong>{tool.name}</strong>
        {tool.plan && <span className="usage-plan">{tool.plan} plan</span>}
        <span className="grow" />
        {tool.readAt ? <span className="usage-updated">Updated {agoWords(tool.readAt, now)}</span> : null}
      </header>
      {tool.windows.map((w) => {
        const level = levelOf(w);
        return (
          <div className="usage-window" key={w.id}>
            <div className="usage-window-head">
              <strong>{w.name}</strong>
              {w.resetsAt ? <span className="usage-muted"> · resets {untilWords(w.resetsAt, now)}</span> : null}
              <span className="grow" />
              <span className={`usage-level is-${level}`}>{LEVEL_WORDS[level]}</span>
              <strong className={`usage-window-pct is-${level}`}>{percentWords(w.used)}</strong>
            </div>
            <Share window={w} label={`${w.name}: ${percentWords(w.used)} used, ${LEVEL_WORDS[level]}`} />
            {w.resetsAt ? <small className="usage-muted">Resets {atWords(w.resetsAt)}</small> : null}
          </div>
        );
      })}
      {tool.credits && (
        <p className="usage-credits">
          <span className="usage-label">Credits</span>
          {creditWords(tool.credits)}
        </p>
      )}
      {tool.why && <p className="usage-why">{tool.why}</p>}
      {tool.source && <p className="usage-source">{SOURCE_WORDS[tool.source]}</p>}
      {['claude', 'codex', 'cursor'].includes(tool.tool) && (
        <PlanAccount state={state} onState={onState} key={tool.tool} id={tool.tool} onRead={onRead} />
      )}
      {tool.ask && (
        <div className="usage-ask" ref={ask}>
          <div className="usage-ask-words">
            <span>{tool.ask.words}</span>
            <small className="usage-muted">
              Read only at the moment of asking, kept in memory, sent to {tool.ask.host} and nowhere else, never written down.
              {tool.ask.keychain ? ' On a Mac the system asks once whether Orkosi may read that sign-in from the keychain.' : ''}
            </small>
            {tool.ask.error && <small className="warn">{tool.ask.error}</small>}
          </div>
          <Switch
            label={tool.ask.words}
            checked={state[tool.ask.setting] === true}
            onChange={(on) =>
              call('settings:set', { [tool.ask.setting]: on })
                .then(onState)
                .then(() => onRead(true))
                .catch((err) => toast(err.message))
            }
          />
        </div>
      )}
    </section>
  );
}

/**
 * @param {{ open: boolean, onToggle: () => void, onClose: () => void, onDetails: () => void, state: any,
 *   onState: (s: any) => void, toast: (m: string) => void }} props
 *   `onDetails`: opens the Use screen (answers and tokens by day)
 */
export default function UsageMeter({ open, onToggle, onClose, onDetails, state, onState, toast }) {
  const [read, setRead] = useState(null); // { at, tools }
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  const [picked, setPicked] = useState(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  const wasOpen = useRef(false);
  const wantSwitch = useRef(false);
  const request = useRef(0);

  const load = useCallback(
    (fresh = false) => {
      const latest = ++request.current;
      setBusy(true);
      return call('limits:read', { fresh })
        .then((r) => {
          if (request.current !== latest) return;
          setRead(r);
          setNow(Date.now());
        })
        .catch((err) => fresh && request.current === latest && toast(err.message))
        .finally(() => {
          if (request.current === latest) setBusy(false);
        });
    },
    [toast],
  );
  // as the bar appears, at a modest pace, and a moment after a tool finished a turn
  useEffect(() => {
    let timer = null;
    load();
    const again = setInterval(() => !document.hidden && load(), EVERY);
    const soon = (p) => {
      if (p && p.activity && p.activity !== 'waiting') return;
      clearTimeout(timer);
      timer = setTimeout(() => load(), 1500);
    };
    const changed = () => {
      clearTimeout(timer);
      setRead(null);
      load();
    };
    const off = [
      desktop.on('chat:turn', soon),
      desktop.on('terminal:activity', soon),
      desktop.on('chat:limits', soon),
      desktop.on('usage:changed', changed),
    ];
    return () => (clearInterval(again), clearTimeout(timer), off.forEach((stop) => stop()));
  }, [load]);
  // Put the keyboard on the selected row before the first paint. A timer can
  // miss the first arrow key, or take focus back after the user has moved it.
  const hasTools = Boolean(read?.tools?.length);
  useLayoutEffect(() => {
    if (open && hasTools) {
      wasOpen.current = true;
      panel.current?.querySelector('.usage-row.is-picked')?.focus();
    } else if (!open && wasOpen.current) {
      wasOpen.current = false;
      trigger.current?.focus();
    }
  }, [open, hasTools]);
  useEffect(() => {
    if (!open) return undefined;
    load();
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(tick);
  }, [open, load]);
  useEffect(() => {
    const media = window.matchMedia(NARROW);
    const look = () => setNarrow(media.matches);
    media.addEventListener('change', look);
    return () => media.removeEventListener('change', look);
  }, []);

  const tools = read?.tools || [];
  if (!tools.length) return null;
  const bar = barOf(tools, narrow);
  const shown = (picked && tools.find((t) => t.tool === picked)) || tools.find((t) => headline(t)) || tools[0];
  const keys = (event) => {
    if (event.target.matches('input,select')) return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...(panel.current?.querySelectorAll('.usage-row') || [])];
    if (!rows.length) return;
    event.preventDefault();
    const at = rows.indexOf(document.activeElement);
    const next = event.key === 'ArrowDown' ? Math.min(rows.length - 1, at + 1) : Math.max(0, at - 1);
    rows[next].focus();
    setPicked(tools[next].tool);
  };
  return (
    <>
      <button
        type="button"
        className="status-item usage-meter"
        ref={trigger}
        aria-label="How much of each coding tool’s plan is used"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="How much of each coding tool’s plan is used, as the tool reports it. Press for the windows, their resets and the details."
        onClick={onToggle}
      >
        <span className="usage-word">Used</span>
        {Array.isArray(bar) && bar.map((t) => <Mark key={t.tool} t={t} />)}
        {Array.isArray(bar) && !bar.length && <span className="usage-none">not reported</span>}
        {bar && !Array.isArray(bar) && (
          <>
            <Mark t={bar} />
            <span className="usage-count">{bar.count === 1 ? '1 tool' : `${bar.count} tools`}</span>
          </>
        )}
        {!bar && <span className="usage-none">not reported</span>}
      </button>
      <button
        type="button"
        className={`status-item usage-refresh ${busy ? 'is-busy' : ''}`}
        aria-label="Read the plan use again"
        title="Read the plan use again"
        disabled={busy}
        onClick={() => load(true)}
      >
        <Icon name="refresh-cw" size={13} />
      </button>
      {open && (
        <div className="usage-panel" role="dialog" aria-label="Plan use" ref={panel} onKeyDown={keys}>
          <header className="usage-head">
            <h3>Plan use</h3>
            <span className="usage-sub">your coding tools</span>
            <span className="grow" />
            <button
              type="button"
              className="icon-btn"
              aria-label="Read again"
              title="Read again"
              disabled={busy}
              onClick={() => load(true)}
            >
              <Icon name="refresh-cw" size={13} />
            </button>
          </header>
          <div className="usage-rows" role="list">
            {tools.map((t) => {
              const head = headline(t);
              const level = levelOf(head);
              return (
                <button
                  type="button"
                  role="listitem"
                  key={t.tool}
                  className={`usage-row ${t.tool === shown.tool ? 'is-picked' : ''}`}
                  aria-pressed={t.tool === shown.tool}
                  aria-label={`${t.name}${t.plan ? `, ${t.plan}` : ''}: ${head ? `${percentWords(head.used)} of its ${head.name.toLowerCase()} limit used, ${LEVEL_WORDS[level]}` : `${t.signedIn ? 'Signed in' : 'not reported'}${t.ask && !t.ask.on ? '; a switch below turns it on' : ''}`}`}
                  onClick={(event) => {
                    // "Turn on" in the row: the keyboard lands on the switch of that tool, just below
                    const turnOn = Boolean(event.target.closest('.usage-turn-on'));
                    if (turnOn && t.tool === shown.tool) panel.current?.querySelector('.usage-ask input')?.focus();
                    else wantSwitch.current = turnOn;
                    setPicked(t.tool);
                  }}
                >
                  <ToolIcon tool={t.tool} size={15} />
                  <span className="usage-row-name">
                    {t.name}
                    {t.plan && <span className="usage-plan"> · {t.plan}</span>}
                  </span>
                  <span className="grow" />
                  {head ? (
                    <>
                      <span className="usage-row-until">{untilWords(head.resetsAt, now)}</span>
                      <Share window={head} label={`${head.name}: ${percentWords(head.used)} used`} />
                      <span className={`usage-row-pct is-${level}`}>{percentWords(head.used)}</span>
                    </>
                  ) : (
                    <span className="usage-row-none">
                      {t.signedIn ? 'Signed in' : 'not reported'}
                      {t.ask && !t.ask.on && (
                        <>
                          {' · '}
                          <span className="usage-turn-on">Turn on</span>
                        </>
                      )}
                    </span>
                  )}
                  <Icon name="chevron-right" size={12} className="usage-row-go" />
                </button>
              );
            })}
          </div>
          <Detail tool={shown} now={now} state={state} onState={onState} onRead={load} toast={toast} wantSwitch={wantSwitch} />
          <button type="button" className="usage-more" onClick={() => (onClose(), onDetails())}>
            <Icon name="list-todo" size={13} />
            <span>Usage details and history</span>
            <span className="grow" />
            <Icon name="chevron-right" size={12} />
          </button>
        </div>
      )}
    </>
  );
}
