/**
 * OwnChecks.jsx — the product's own checks, run on this computer (main/own-checks.js), as the window shows them:
 * the list in the hand-back window, the line under a task's header while they run and once they are done, and the
 * files that look like secrets a hand-back stopped on.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import './OwnChecks.css';

/** Seconds as people say them. */
export const secondsOf = (ms) => {
  const s = Math.max(0, Math.round((ms || 0) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
};

/** "lint at the root", "typecheck in backend", "installing the packages in backend". */
export const nameOf = (item) =>
  item.kind === 'install'
    ? `installing the packages ${item.dir === '.' ? 'at the root' : `in ${item.dir}`}`
    : `${item.script} ${item.dir === '.' ? 'at the root' : `in ${item.dir}`}`;

const STATE_WORDS = { waiting: 'waiting', running: 'running', passed: 'passed', failed: 'failed', could_not_run: 'could not run here' };
const STATE_ICON = {
  waiting: 'clock',
  running: 'loader-circle',
  passed: 'circle-check',
  failed: 'circle-alert',
  could_not_run: 'circle-stop',
};

/**
 * The run of a task folder's checks, followed as it goes. `start`: the checks start when the component appears
 * (the hand-back window), unless a run is going already.
 * @returns {{ declared: any[], run: any, rounds: any, loaded: boolean, error: boolean, stop: () => void, start: () => void }}
 */
export function useChecksRun(workspaceId, { start = false } = {}) {
  const [state, setState] = useState({ declared: [], run: null, rounds: null, loaded: false, error: false });
  useEffect(() => {
    if (!workspaceId) return undefined;
    let live = true;
    call('checks:state', workspaceId)
      .then(async (now) => {
        if (!live) return;
        // A reopened hand-back must not offer actions from the previous run while the new one starts.
        const run = start && now.declared.length && !now.run?.running ? await call('checks:start', workspaceId) : now.run;
        if (!live) return;
        // Progress for this run can arrive before IPC returns its initial snapshot.
        setState((s) => ({
          ...now,
          run: s.run?.workspaceId === workspaceId && (!run || s.run.startedAt >= run.startedAt) ? s.run : run,
          loaded: true,
          error: false,
        }));
      })
      .catch(() => live && setState((s) => ({ ...s, loaded: !start, error: true })));
    return () => {
      live = false;
    };
  }, [workspaceId, start]);
  useEffect(
    () =>
      desktop.on('checks:progress', (run) => {
        if (run?.workspaceId === workspaceId) setState((s) => ({ ...s, run }));
      }),
    [workspaceId],
  );
  const stop = useCallback(() => call('checks:stop', workspaceId).catch(() => {}), [workspaceId]);
  const begin = useCallback(() => call('checks:start', workspaceId).catch(() => {}), [workspaceId]);
  return { ...state, stop, start: begin };
}

/** A clock that ticks once a second while something runs, so an elapsed time can be drawn. */
function useTick(on) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, [on]);
}

/** One check as a line: its name, its state, and for a red one the end of what it printed. */
function CheckRow({ item, now }) {
  const elapsed =
    item.state === 'running'
      ? secondsOf(now - item.startedAt)
      : item.state === 'passed' || item.state === 'failed'
        ? secondsOf(item.ms)
        : null;
  const words =
    item.state === 'failed' ? `failed${item.code === null ? '' : ` (exit code ${item.code})`}` : STATE_WORDS[item.state] || item.state;
  return (
    <li className={`check is-${item.state}`} data-check={item.key}>
      <div className="check-row">
        <Icon name={STATE_ICON[item.state] || 'clock'} className={item.state === 'running' ? 'spin' : ''} />
        <span className="check-name">
          {item.kind === 'install' ? (
            nameOf(item)
          ) : (
            <>
              <span className="mono">npm run {item.script}</span> {item.dir === '.' ? 'at the root' : `in ${item.dir}`}
            </>
          )}
        </span>
        <span className="check-state">
          {words}
          {elapsed ? ` · ${elapsed}` : ''}
        </span>
      </div>
      {item.state === 'could_not_run' && item.words ? <div className="check-why">{item.words}</div> : null}
      {item.state === 'failed' && item.tail?.length ? (
        <pre className="check-tail" aria-label={`What ${nameOf(item)} printed`}>
          {item.tail.slice(-12).join('\n')}
        </pre>
      ) : null}
    </li>
  );
}

/**
 * The checks of the hand-back window: each declared one with its state, "Stop" while they run.
 * @param {{ declared: any[], run: any, loaded: boolean, onStop: () => void }} props
 */
export function ChecksBlock({ declared, run, loaded, onStop }) {
  useTick(Boolean(run?.running));
  const now = Date.now();
  if (!loaded) return null;
  if (!declared.length)
    return <p className="muted checks-none">This product declares no checks for Orkosi to run first: the work goes back as it is.</p>;
  const items =
    run?.items ||
    declared.map((c) => ({ key: `check:${c.dir}:${c.script}`, kind: 'check', dir: c.dir, script: c.script, state: 'waiting' }));
  const head = !run
    ? 'Checks of this product'
    : run.running
      ? `Running the checks of this product · ${secondsOf(now - run.startedAt)}`
      : `Checks of this product: ${run.words}`;
  return (
    <div className="field" aria-label="Checks">
      <div className="checks-head">
        <span>{head}</span>
        {run?.running && (
          <button type="button" className="link" onClick={onStop}>
            Stop
          </button>
        )}
      </div>
      <ul className="checks">
        {items.map((item) => (
          <CheckRow key={item.key} item={item} now={now} />
        ))}
      </ul>
    </div>
  );
}

/**
 * The files that look like secrets, named before the commit: left out of the commit (the repository's local exclude
 * file), or kept because they belong in the work.
 * @param {{ files: { path: string, words: string }[], keep: boolean, onKeep: (yes: boolean) => void, onLeaveOut: () => void, busy: boolean }} props
 */
export function SecretsAsk({ files, keep, onKeep, onLeaveOut, busy }) {
  return (
    <div className="secrets" role="alert" aria-label="Files that look like secrets">
      <span>
        {files.length === 1
          ? 'This file looks like a secret and would go into the commit:'
          : 'These files look like secrets and would go into the commit:'}
      </span>
      <ul>
        {files.map((f) => (
          <li key={f.path}>
            <span className="mono">{f.path}</span> <span className="muted">({f.words})</span>
          </li>
        ))}
      </ul>
      <div className="row">
        <button type="button" className="btn btn-sm" onClick={onLeaveOut} disabled={busy}>
          <Icon name="x" /> Leave them out
        </button>
        <label className="commit-file">
          <input type="checkbox" checked={keep} onChange={(e) => onKeep(e.target.checked)} disabled={busy} />
          <span>These files belong in the work</span>
        </label>
      </div>
      <p className="muted">
        Left out, they stay on this computer and never go into a commit of this repository (its local exclude file, not .gitignore).
      </p>
    </div>
  );
}

/**
 * The line under the header of a task's workspace: the checks running after the coding tool finished a turn, and
 * what they came to ("Checks: 3 of 3 passed", "Round 1 of 2: gave the typecheck failures to Claude Code").
 */
export function ChecksLine({ workspace }) {
  const isTask = workspace.kind !== 'folder';
  const { run, stop } = useChecksRun(isTask ? workspace.id : null);
  const [hidden, setHidden] = useState(null); // the run that was put away (by its start)
  useTick(Boolean(run?.running));
  if (!isTask || !run || hidden === run.startedAt || workspace.state !== 'building') return null;
  const running = run.items.find((i) => i.state === 'running');
  const s = run.summary;
  const tone = run.running ? '' : s.failed ? 'notice-warn' : '';
  return (
    <div className={`notice checks-line ${tone}`} role="status" aria-label="Checks run on this computer">
      <Icon name={run.running ? 'loader-circle' : s.failed ? 'circle-alert' : 'circle-check'} className={run.running ? 'spin' : ''} />
      <span>
        {run.running ? (
          <>
            Checks: running {running ? nameOf(running) : ''} · {secondsOf(Date.now() - run.startedAt)}
          </>
        ) : (
          <>
            Checks: <span className="check-state">{run.words}</span>
            {run.note ? ` · ${run.note}` : ''}
          </>
        )}
      </span>
      {run.running ? (
        <button type="button" className="btn btn-sm" onClick={stop}>
          Stop
        </button>
      ) : (
        <button type="button" className="icon-btn" aria-label="Hide" title="Hide this line" onClick={() => setHidden(run.startedAt)}>
          <Icon name="x" />
        </button>
      )}
    </div>
  );
}
