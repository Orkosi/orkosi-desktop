/**
 * Triggers.jsx — the messages a coding tool is started on in this folder when something happens (main/triggers.js):
 * which event (a pull request, a failing check, a new task in Orkosi, a file), what that event would read now, the
 * list with when each last looked and last fired, paused or not, look now, its runs, remove. Drawn inside the "On a
 * schedule" window (Schedules.jsx) beside the schedules of the folder.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { ago } from './Sessions.jsx';
import { momentOf } from './ScheduleWhen.jsx';
import { CAME } from './ScheduleRuns.jsx';
import './Triggers.css';

/** The events a person can choose, in the words of the list. */
export const EVENTS = [
  ['pull', 'A pull request is opened or updated'],
  ['checks', 'A check of this branch’s pull request fails'],
  ['task', 'A new task is assigned in Orkosi'],
  ['file', 'A file changes in this folder'],
];

/** What the form holds as the app takes it. */
export const eventOf = ({ kind, path }) => (kind === 'file' && path.trim() ? { kind, path: path.trim() } : { kind });

/** The event, and for a file the place to watch. @param {{ value: { kind: string, path: string }, onChange: (value: any) => void }} props */
export function TriggerWhen({ value, onChange }) {
  const set = (change) => onChange({ ...value, ...change });
  return (
    <>
      <select className="input select select-sm" aria-label="Event" value={value.kind} onChange={(e) => set({ kind: e.target.value })}>
        {EVENTS.map(([kind, words]) => (
          <option key={kind} value={kind}>
            {words}
          </option>
        ))}
      </select>
      {value.kind === 'file' && (
        <input
          className="input trig-path"
          aria-label="Folder or file to watch"
          placeholder="the whole folder, or src/pages"
          spellCheck={false}
          maxLength={200}
          value={value.path}
          onChange={(e) => set({ path: e.target.value })}
        />
      )}
    </>
  );
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** What the event would read now, in words: its pace and how many there are, or why it cannot be read. */
function readsWords(kind, said) {
  if (said.count === undefined) return said.why;
  const n = said.count;
  const now =
    kind === 'pull'
      ? `${plural(n, 'open pull request', 'open pull requests')} now`
      : kind === 'checks'
        ? n
          ? `${plural(n, 'check fails', 'checks fail')} now`
          : 'no check fails now'
        : kind === 'task'
          ? `${plural(n, 'task', 'tasks')} to work on now`
          : `${plural(n, 'file', 'files')} watched`;
  return `It ${said.pace}; ${now}. What is there when it is kept does not start it; what comes after does.`;
}

/** What the chosen event would read now, asked of the app; or why it cannot be read. @param {{ workspaceId: string, value: any }} props */
export function TriggerNote({ workspaceId, value }) {
  const [said, setSaid] = useState(null);
  const asked = JSON.stringify(eventOf(value));
  useEffect(() => {
    let live = true;
    setSaid(null);
    call('trig:preview', { workspaceId, event: JSON.parse(asked) })
      .then((now) => live && setSaid(now))
      .catch((err) => live && setSaid({ ok: false, why: err.message }));
    return () => {
      live = false;
    };
  }, [asked, workspaceId]);
  return (
    <p className={`sched-next trig-note ${said && !said.ok ? 'is-wrong' : ''}`} role="status">
      {said ? readsWords(value.kind, said) : 'Reading what is there…'}
    </p>
  );
}

/** When it last looked, and what it found then, in words. */
function lookedWords(t) {
  if (!t.looked) return 'Has not looked yet';
  const at = ago(new Date(t.looked.at).getTime());
  return t.looked.why ? `Could not look ${at}: ${t.looked.why}` : `Looked ${at}`;
}

/** When it last fired, in words. */
function firedWords(last) {
  if (!last) return 'has not fired yet';
  const at = ago(new Date(last.at).getTime());
  if (last.state === 'started') return `fired ${at}${last.came ? `, ${CAME[last.came]}` : ''}`;
  return `could not start ${at}: ${last.why || 'no reason given'}`;
}

/** The runs one trigger fired: when, why, what became of the tool, and the way to it while it is open. */
function TriggerFires({ fires, onShow }) {
  return (
    <ul className="sched-runs trig-fires" aria-label="Its runs">
      {fires.map((f) => (
        <li key={`${f.at}-${f.terminal || f.state}`}>
          <span className="sched-run-at">{momentOf(f.at)}</span>
          <span className="sched-run-what">
            {f.state === 'failed'
              ? `Could not start: ${f.why || 'no reason given'}`
              : `Started${f.came ? `, ${CAME[f.came]}` : ''}${f.branch ? ` · ${f.branch}` : ''}`}
            {f.about ? <span className="trig-about"> — {f.about}</span> : null}
          </span>
          {f.open && (
            <button type="button" className="link" onClick={() => onShow(f)}>
              Show
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * The triggers of a folder, as a list that reads itself again when one looked or fired.
 * @param {{ workspace: any, nameOf: (agentId: string) => string, onShow: (run: any) => void, toast: (words: string) => void, turn: number,
 *   onCount?: (count: number) => void }} props
 *   `turn`: moves on when one was added, so the list is read again; `onCount`: how many the folder has, each time it is read
 */
export function TriggerList({ workspace, nameOf, onShow, toast, turn, onCount = () => {} }) {
  const [list, setList] = useState([]);
  const [history, setHistory] = useState(null);
  const load = useCallback(
    () =>
      call('trig:list', workspace.id)
        .catch(() => [])
        .then((now) => {
          setList(now);
          onCount(now.length);
        }),
    [workspace.id, onCount],
  );
  useEffect(() => {
    load();
    const off = [
      desktop.on('trigger:changed', (msg) => msg.workspaceId === workspace.id && load()),
      desktop.on('terminal:activity', (msg) => msg.activity === 'waiting' && load()),
      desktop.on('terminal:exit', load),
    ];
    return () => off.forEach((stop) => stop());
  }, [load, workspace.id, turn]);

  const look = async (t) => {
    try {
      const was = t.fires.length;
      const now = await call('trig:look', t.id);
      await load();
      if (now.fires.length > was && now.last?.state === 'started' && now.last.terminal) onShow(now.last);
      else if (now.fires.length > was) toast(firedWords(now.last));
      else toast(now.looked?.why || 'Looked: nothing new since the last look.');
    } catch (err) {
      toast(err.message);
    }
  };

  if (!list.length) return null;
  return (
    <ul className="list scheds trigs" aria-label="On an event">
      {list.map((t) => (
        <li key={t.id} className={`sched trig ${t.on ? '' : 'is-off'}`}>
          <div className="sched-what">
            <span className="sched-message">{t.message}</span>
            <span className="sched-meta">
              {t.words} · {nameOf(t.agent)}
              {t.branch ? ' · a new branch folder each time' : ''} · {t.on ? t.pace : 'paused'}
            </span>
            <span className="sched-meta sched-last trig-last">
              {lookedWords(t)} · {firedWords(t.last)}
            </span>
            {t.fires.length > 0 && (
              <button
                type="button"
                className="link sched-history"
                aria-expanded={history === t.id}
                onClick={() => setHistory((id) => (id === t.id ? null : t.id))}
              >
                {history === t.id ? 'Hide its runs' : `Its runs (${t.fires.length})`}
              </button>
            )}
            {history === t.id && <TriggerFires fires={t.fires} onShow={onShow} />}
          </div>
          <label className="commit-file sched-on">
            <input
              type="checkbox"
              checked={t.on}
              aria-label={`On: ${t.message.slice(0, 60)}`}
              onChange={(e) => call('trig:turn', { id: t.id, on: e.target.checked }).then(load)}
            />
            <span>On</span>
          </label>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => look(t)}
            title="Look at its source now, and start the tool if there is something new"
          >
            <Icon name="refresh-cw" /> Look now
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Remove: ${t.message.slice(0, 60)}`}
            title="Remove"
            onClick={() => call('trig:remove', t.id).then(load)}
          >
            <Icon name="trash-2" />
          </button>
        </li>
      ))}
    </ul>
  );
}
