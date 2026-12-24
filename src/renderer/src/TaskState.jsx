/**
 * TaskState.jsx — what Orkosi says about a task now, in the task's own workspace: after a hand back the workspace
 * follows the task through Orkosi's checks, review and shipping, and when the checks or the review send it back
 * (the main process reads that as `fix_needed`: task-watch.js statusOf), the person can build it again in the
 * same folder.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, STATUS_WORDS, OWN_WORDS } from './desktop.js';
import { Dialog } from './Dialogs.jsx';
import { Rich } from './ChatView.jsx';

const BAD = new Set(['fix_needed', 'failed', 'cancelled', 'blocked']);

/**
 * The task of a workspace as Orkosi has it (null: a folder of the person's own, not connected, or not read yet).
 * Asked every half minute while the workspace is in front and the task is not being built here.
 * @returns {[{ status: string, step: string|null, prUrl: string|null }|null, () => void]}
 */
export function useTaskState(workspace, active) {
  const [task, setTask] = useState(null);
  const watched = workspace.kind !== 'folder' && workspace.state !== 'building';
  const load = useCallback(() => {
    if (!watched) return setTask(null);
    return call('ws:task', workspace.id)
      .then(setTask)
      .catch(() => {});
  }, [watched, workspace.id]);
  useEffect(() => {
    if (!active || !watched) return undefined;
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [active, watched, load]);
  return [watched ? task : null, load];
}

/** The mark in the workspace's bar: where the task is in Orkosi after it was handed back. */
export function TaskChip({ workspace, task }) {
  if (workspace.state === 'given_back')
    return <span className="chip">With Orkosi{task ? `: ${STATUS_WORDS[task.status] || task.status}` : ''}</span>;
  if (workspace.state !== 'handed_back') return null;
  if (!task) return <span className="chip chip-ok">Handed back</span>;
  return (
    <span className={`chip ${BAD.has(task.status) ? 'chip-warn' : 'chip-ok'}`} title={task.step || undefined}>
      Orkosi: {OWN_WORDS[task.status] || task.status}
    </span>
  );
}

/** The review sent the task back: said in a line above the terminals, with the way to build it again here. */
export function SentBack({ workspace, task, busy, onAgain }) {
  if (workspace.state !== 'handed_back' || task?.status !== 'fix_needed') return null;
  return (
    <div className="notice notice-warn sent-back" role="status">
      <Icon name="circle-alert" />
      <span>
        Orkosi sent this task back: its checks or its review ask for changes. What was asked is written into the task&apos;s brief when you
        take it again; Orkosi never rebuilds a task you build yourself.
      </span>
      <button type="button" className="btn btn-primary btn-sm" onClick={onAgain} disabled={busy}>
        <Icon name={busy ? 'loader-circle' : 'rotate-cw'} className={busy ? 'spin' : ''} /> Build it again here
      </button>
    </div>
  );
}

/**
 * The report Orkosi wrote of the task: what was built, as its owner reads it in Orkosi, here beside the code.
 * The button is there once the task is no longer being built on this computer.
 */
export function TaskReport({ workspace }) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setReport(null);
    setFailed('');
    call('ws:report', workspace.id)
      .then((now) => live && setReport(now))
      .catch((err) => live && setFailed(err.message));
    return () => {
      live = false;
    };
  }, [open, workspace.id]);
  if (workspace.kind === 'folder' || workspace.state === 'building') return null;
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
        <Icon name="file-diff" /> Report
      </button>
      {open && (
        <Dialog label="Report of the task" size="mid" onClose={() => setOpen(false)}>
          <h2>{report?.title || workspace.title}</h2>
          {failed ? (
            <p className="muted">{failed}</p>
          ) : !report ? (
            <p className="muted">Asking Orkosi…</p>
          ) : (
            <>
              <p className="muted">
                Task #{workspace.taskId}
                {report.status ? ` · ${STATUS_WORDS[report.status] || report.status}` : ''}
                {report.completedAt ? ` · finished ${new Date(report.completedAt).toLocaleDateString()}` : ''}
              </p>
              <div className="report">
                {report.markdown.trim() ? (
                  <Rich text={report.markdown} />
                ) : (
                  <p className="muted">Orkosi has written no report of this task yet.</p>
                )}
              </div>
            </>
          )}
          <div className="row end">
            {report?.prUrl && (
              <button type="button" className="btn btn-ghost" onClick={() => call('open:external', report.prUrl)}>
                <Icon name="external-link" /> Its pull request
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
