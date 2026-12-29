/**
 * HandBack.jsx — the window that hands a task back to Orkosi. The product's own checks run here first
 * (main/own-checks.js): all green, the work goes back; something red, what failed is given to the coding tool at
 * work in the folder. The main process verifies the checked tree before pushing.
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { Dialog, liftPause } from './Dialogs.jsx';
import { ChecksBlock, SecretsAsk, useChecksRun } from './OwnChecks.jsx';

/**
 * @param {{ workspace: any, status: any, tool: { id: string, name: string }|null, onDone: Function, onAsked?: Function,
 *   onCancel: Function, toast: Function }} props `tool`: the coding tool at work in the folder, which can be given what failed
 */
export function HandBack({ workspace, status, tool = null, onDone, onAsked = null, onCancel, toast }) {
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [secrets, setSecrets] = useState(null); // the files the hand-back stopped on
  const [keep, setKeep] = useState(false); // they belong in the work
  useEffect(() => desktop.on('workspace:step', (msg) => msg.taskId === workspace.taskId && setStep(msg.words)), [workspace.taskId]);
  const checks = useChecksRun(workspace.id, { start: true });
  const run = checks.run;
  const running = Boolean(run?.running);
  const failed = Boolean(run && !run.running && run.summary.failed > 0);
  const green =
    checks.loaded &&
    !checks.error &&
    (!checks.declared.length || (run?.tree && !running && !run.stopped && run.summary.passed === run.summary.total));

  const send = async (allowSecrets = keep) => {
    setBusy(true);
    try {
      const out = await call('ws:hand-back', { id: workspace.id, notes, allowSecrets });
      if (!(await liftPause(workspace.taskId)))
        toast('Handed back, but the task is still paused. Press Resume on its page, and Orkosi’s review starts.');
      onDone(out);
    } catch (err) {
      if (err.code === 'SECRET_FILES' && Array.isArray(err.details?.files)) {
        setSecrets(err.details.files);
        setBusy(false);
        return;
      }
      toast(err.message);
      setBusy(false);
    }
  };
  const leaveOut = async () => {
    setBusy(true);
    try {
      await call('ws:exclude', { id: workspace.id, files: secrets.map((f) => f.path) });
      setSecrets(null);
      setBusy(false);
      if (checks.declared.length) checks.start();
      else await send(false);
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  };
  const give = async () => {
    setBusy(true);
    try {
      await call('checks:give', { id: workspace.id, terminal: tool.id });
      onAsked?.(tool);
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  };
  const submit = (event) => {
    event.preventDefault();
    if (busy || mainDisabled) return;
    if (failed && tool) give();
    else if (green) send();
  };
  const cancel = () => {
    if (busy) return;
    if (running) checks.stop();
    onCancel();
  };
  const mainWords = failed && tool ? `Give the failures to ${tool.name}` : 'Hand back';
  const mainIcon = failed && tool ? 'send' : 'cloud-upload';
  const mainDisabled = (!green && !(failed && tool)) || (secrets && !keep);

  return (
    <Dialog label="Hand the task back" onClose={cancel} onSubmit={submit}>
      <h2>Hand this task back to Orkosi</h2>
      <p className="muted">
        {status.uncommitted > 0 ? `${status.uncommitted} unsaved ${status.uncommitted === 1 ? 'file is' : 'files are'} saved first. ` : ''}
        The branch <span className="mono">{workspace.branch}</span> is sent to the product&apos;s repository, then Orkosi runs its checks,
        reviews the work and ships it.
      </p>
      {checks.error && (
        <p className="warn" role="alert">
          Could not load the checks. Close this window and try again.
        </p>
      )}
      <ChecksBlock declared={checks.declared} run={run} loaded={checks.loaded} onStop={checks.stop} />
      {checks.loaded && !running && !green && !checks.error && (
        <p className="warn" role="alert">
          All required checks must pass on the current files before hand-back.{' '}
          <button type="button" className="link" disabled={busy} onClick={checks.start}>
            Run again
          </button>
        </p>
      )}
      <label className="field">
        <span>What you built (optional, shown with the task)</span>
        <textarea className="input" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} autoFocus />
      </label>
      {secrets && <SecretsAsk files={secrets} keep={keep} onKeep={setKeep} onLeaveOut={leaveOut} busy={busy} />}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={cancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || mainDisabled}>
          <Icon name={busy ? 'loader-circle' : mainIcon} className={busy ? 'spin' : ''} /> {busy ? step || 'Sending' : mainWords}
        </button>
      </div>
    </Dialog>
  );
}
