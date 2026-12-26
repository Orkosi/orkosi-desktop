/**
 * Schedules.jsx — the messages a coding tool is started on in this folder at set times (main/schedules.js) or when
 * something happens (main/triggers.js, drawn by Triggers.jsx): the list, one more, on or off, run now, what became
 * of the last runs, remove. A schedule starts the person's own tool in a terminal of the folder, exactly as the
 * button does; it runs while the app is open.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { Dialog } from './Dialogs.jsx';
import { ago } from './Sessions.jsx';
import ScheduleWhen, { ScheduleNext, WhenWords, momentOf, whenOf } from './ScheduleWhen.jsx';
import ScheduleRuns, { CAME } from './ScheduleRuns.jsx';
import { TriggerList, TriggerNote, TriggerWhen, eventOf } from './Triggers.jsx';

/** What the last run came to, in words. */
function lastWords(last) {
  if (!last) return 'Has not run yet';
  const at = ago(new Date(last.at).getTime());
  if (last.state === 'started') return `Started ${at}${last.came ? `, ${CAME[last.came]}` : ''}`;
  if (last.state === 'missed') return `Skipped ${at}: the app was closed at its time`;
  return `Could not start ${at}: ${last.why || 'no reason given'}`;
}

/**
 * @param {{ workspace: any, agents: any[], defaultAgent: string|null, onClose: () => void,
 *   onShow: (terminalId: string) => void, onFolder: (workspaceId: string) => void, toast: (words: string, kind?: string) => void }} props
 *   `agents`: the coding tools installed on this computer; `onFolder`: goes to another folder (the one a run was given)
 */
export default function Schedules({ workspace, agents, defaultAgent, onClose, onShow, onFolder, toast }) {
  const [list, setList] = useState(null);
  const [message, setMessage] = useState('');
  const [when, setWhen] = useState({ kind: 'weekdays', at: '09:00', every: 4, days: [1], cron: '' });
  const [branch, setBranch] = useState(false);
  const [history, setHistory] = useState(null); // the schedule whose runs are listed
  const [agent, setAgent] = useState(defaultAgent || agents[0]?.id || '');
  const [busy, setBusy] = useState(false);
  // one more is started at a time (a schedule) or on an event (a trigger, Triggers.jsx)
  const [mode, setMode] = useState('time');
  const [chosen, setChosen] = useState({ kind: 'pull', path: '' });
  const [added, setAdded] = useState(0); // moves on when a trigger was added: its list is read again
  const [triggers, setTriggers] = useState(0); // how many the folder has (the empty line is for both lists)
  const nameOf = (id) => agents.find((a) => a.id === id)?.name || id;

  const load = useCallback(
    () =>
      call('sched:list', workspace.id)
        .then(setList)
        .catch(() => setList([])),
    [workspace.id],
  );
  useEffect(() => {
    load();
    // one that ran while the window is open says so in its line
    const off = [
      desktop.on('terminal:started', (msg) => msg.workspaceId === workspace.id && load()),
      desktop.on('terminal:activity', (msg) => msg.activity === 'waiting' && load()),
      desktop.on('terminal:exit', load),
    ];
    return () => off.forEach((stop) => stop());
  }, [load, workspace.id]);

  const add = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === 'event') {
        await call('trig:add', { workspaceId: workspace.id, message, agent, event: eventOf(chosen), branch });
        setAdded((n) => n + 1);
      } else {
        await call('sched:add', {
          workspaceId: workspace.id,
          message,
          agent,
          when: whenOf(when),
          branch,
        });
      }
      setMessage('');
      await load();
    } catch (err) {
      toast(err.message);
    }
    setBusy(false);
  };
  /** A run's terminal, in this folder or in the one it was given. */
  const show = (r) => (r.folder ? onFolder(r.folder) : onShow(r.terminal));
  const run = async (s) => {
    try {
      const now = await call('sched:run', s.id);
      await load();
      if (now.last?.state === 'started' && now.last.terminal) show(now.last);
      else toast(lastWords(now.last));
    } catch (err) {
      toast(err.message);
    }
  };

  return (
    <Dialog label="On a schedule" onClose={onClose} onSubmit={add}>
      <h2>On a schedule in this folder</h2>
      <p className="muted">
        At its time, or when something happens, the coding tool is started in a terminal of this folder on the message you wrote, as when
        you start it yourself, and asks you the same questions it would then. This works only while the app is open (Orkosi in the menu bar
        keeps it open when the window is closed): a time that passed while it was closed is run on opening when it is less than an hour
        late, and what happened while it was closed does not start anything.
      </p>
      {list === null ? (
        <p className="muted">Reading…</p>
      ) : list.length === 0 ? (
        triggers === 0 && <p className="muted sched-none">Nothing is scheduled in this folder yet.</p>
      ) : (
        <ul className="list scheds">
          {list.map((s) => (
            <li key={s.id} className={`sched ${s.on ? '' : 'is-off'}`}>
              <div className="sched-what">
                <span className="sched-message">{s.message}</span>
                <span className="sched-meta">
                  <WhenWords words={s.words} /> · {nameOf(s.agent)}
                  {s.branch ? ' · a new branch folder each time' : ''} · {s.on ? `next ${momentOf(s.next)}` : 'turned off'}
                </span>
                <span className="sched-meta sched-last">{lastWords(s.last)}</span>
                {s.runs.length > 0 && (
                  <button
                    type="button"
                    className="link sched-history"
                    aria-expanded={history === s.id}
                    onClick={() => setHistory((id) => (id === s.id ? null : s.id))}
                  >
                    {history === s.id ? 'Hide its runs' : `Its runs (${s.runs.length})`}
                  </button>
                )}
                {history === s.id && <ScheduleRuns runs={s.runs} onShow={show} />}
              </div>
              <label className="commit-file sched-on">
                <input
                  type="checkbox"
                  checked={s.on}
                  aria-label={`On: ${s.message.slice(0, 60)}`}
                  onChange={(e) => call('sched:turn', { id: s.id, on: e.target.checked }).then(load)}
                />
                <span>On</span>
              </label>
              <button type="button" className="btn btn-sm" onClick={() => run(s)} title="Start the tool on this message now">
                <Icon name="play" /> Run now
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove: ${s.message.slice(0, 60)}`}
                title="Remove"
                onClick={() => call('sched:remove', s.id).then(load)}
              >
                <Icon name="trash-2" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <TriggerList workspace={workspace} nameOf={nameOf} onShow={show} toast={toast} turn={added} onCount={setTriggers} />
      <h3 className="side-title sched-new">One more</h3>
      {agents.length === 0 ? (
        <p className="muted">No coding tool is installed on this computer yet (Settings shows how to install one).</p>
      ) : (
        <>
          <label className="field">
            <span>What the tool is asked to do</span>
            <textarea
              className="input sched-text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Read what changed on main since yesterday and tell me what could break."
              maxLength={4000}
              rows={3}
            />
          </label>
          <div className="seg sched-mode" role="group" aria-label="Started">
            <button type="button" className={mode === 'time' ? 'is-on' : ''} aria-pressed={mode === 'time'} onClick={() => setMode('time')}>
              At a time
            </button>
            <button
              type="button"
              className={mode === 'event' ? 'is-on' : ''}
              aria-pressed={mode === 'event'}
              onClick={() => setMode('event')}
            >
              On an event
            </button>
          </div>
          <div className="row sched-when">
            {mode === 'event' ? <TriggerWhen value={chosen} onChange={setChosen} /> : <ScheduleWhen value={when} onChange={setWhen} />}
            <span className="muted">with</span>
            <select className="input select select-sm" aria-label="Coding tool" value={agent} onChange={(e) => setAgent(e.target.value)}>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          {mode === 'event' ? <TriggerNote workspaceId={workspace.id} value={chosen} /> : <ScheduleNext value={when} />}
          {workspace.repoDir && !workspace.remote && (
            <label className="commit-file sched-branch">
              <input type="checkbox" checked={branch} onChange={(e) => setBranch(e.target.checked)} />
              <span>Each run in a new branch, in a folder of its own</span>
            </label>
          )}
        </>
      )}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || !message.trim() || !agent || (mode === 'time' && !whenOf(when))}
        >
          <Icon name={mode === 'event' ? 'refresh-cw' : 'calendar-clock'} /> {mode === 'event' ? 'Watch for it' : 'Schedule it'}
        </button>
      </div>
    </Dialog>
  );
}
