/**
 * UsageMeter.jsx — in the status bar, how much of each coding tool's plan is used, as the tool itself reports it
 * (main/limits.js): the tool's mark and the percent of the window nearest its limit, a refresh, and a panel with one
 * row per tool (its plan, when the window resets, a bar, the percent) and the detail of one tool: each window (the
 * five hours, the week), its reset in the person's own time zone and as "in 6d 16h", the credits when the tool has
 * them, when the figure was last read, and where it came from. A tool whose limit cannot be read is said so in
 * words, never shown with a guessed percent. A narrow bar shows the tool nearest its limit and how many have one.
 * (After the usage meter of Orca's status bar: stablyai/orca, MIT: NOTICE.md.)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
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
const ASK_WORDS = 'Ask Anthropic for your plan use with the sign-in Claude Code keeps on this computer';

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

/** One tool in detail: its windows, credits, the age of the figure and its source; the switch for Claude Code. */
function Detail({ tool, now, state, onState, onRead, toast }) {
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
      {tool.tool === 'claude' && (
        <div className="usage-ask">
          <div className="usage-ask-words">
            <span>{ASK_WORDS}</span>
            <small className="usage-muted">
              Read only at the moment of asking, kept in memory, sent to api.anthropic.com and nowhere else, never written down.
              {tool.anthropic?.keychain ? ' On a Mac the system asks once whether Orkosi may read that sign-in from the keychain.' : ''}
            </small>
            {tool.anthropic?.error && <small className="warn">{tool.anthropic.error}</small>}
          </div>
          <Switch
            label={ASK_WORDS}
            checked={state.claudeUsageFromAnthropic === true}
            onChange={(on) =>
              call('settings:set', { claudeUsageFromAnthropic: on })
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

  const load = useCallback(
    (fresh = false) => {
      setBusy(true);
      return call('limits:read', { fresh })
        .then((r) => (setRead(r), setNow(Date.now())))
        .catch((err) => fresh && toast(err.message))
        .finally(() => setBusy(false));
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
    const off = [desktop.on('chat:turn', soon), desktop.on('terminal:activity', soon), desktop.on('chat:limits', soon)];
    return () => (clearInterval(again), clearTimeout(timer), off.forEach((stop) => stop()));
  }, [load]);
  // open: read again, keep "in 6d 16h" and "2 min ago" moving, give the first row the keyboard; closed: the
  // keyboard goes back to the bar
  useEffect(() => {
    if (open) {
      load();
      const tick = setInterval(() => setNow(Date.now()), 30000);
      wasOpen.current = true;
      setTimeout(() => panel.current?.querySelector('.usage-row.is-picked, .usage-row')?.focus(), 0);
      return () => clearInterval(tick);
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      trigger.current?.focus();
    }
    return undefined;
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
                  aria-label={`${t.name}${t.plan ? `, ${t.plan}` : ''}: ${head ? `${percentWords(head.used)} of its ${head.name.toLowerCase()} limit used, ${LEVEL_WORDS[level]}` : 'not reported'}`}
                  onClick={() => setPicked(t.tool)}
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
                    <span className="usage-row-none">not reported</span>
                  )}
                  <Icon name="chevron-right" size={12} className="usage-row-go" />
                </button>
              );
            })}
          </div>
          <Detail tool={shown} now={now} state={state} onState={onState} onRead={load} toast={toast} />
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
