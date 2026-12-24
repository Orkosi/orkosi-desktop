/**
 * Ready.jsx — what a task built on this computer still needs, as the app read it (ready.js through `ready:check`):
 * one line per thing that is missing, each with its fix (a command to copy, a guide to open). The lines are the same
 * on the steps screen of a new computer (Welcome.jsx) and in the small window shown before a task is taken.
 */
import { useState } from 'react';
import { Icon } from './icons.jsx';
import { Dialog } from './Dialogs.jsx';
import { call } from './desktop.js';
import { codeSpans } from './markdown-parts.js';

/** The checks that did not pass, without the ones another part of the screen already shows (`except`). */
export const missingOf = (ready, except = []) => (ready?.checks || []).filter((c) => !c.ok && !except.includes(c.id));

/** One missing thing: its words, and the command to copy or the guide to open. */
function Line({ check, toast }) {
  const fix = check.fix || {};
  return (
    <li className="start-install" data-ready={check.id} data-blocks={check.blocks}>
      <Icon name={check.blocks ? 'circle-alert' : 'info'} />
      <span className="start-install-words">
        <span>
          {codeSpans(check.words).map((part, n) =>
            part.code ? (
              <code key={n} className="mono">
                {part.text}
              </code>
            ) : (
              part.text
            ),
          )}
        </span>
        {fix.command && <code className="mono">{fix.command}</code>}
      </span>
      {fix.command && (
        <button
          type="button"
          className="btn btn-sm"
          aria-label={`Copy the line: ${fix.command}`}
          onClick={() =>
            navigator.clipboard.writeText(fix.command).then(
              () => toast('Copied. Paste it in a terminal.', 'ok'),
              () => toast('It could not be copied.'),
            )
          }
        >
          <Icon name="copy" /> Copy
        </button>
      )}
      {fix.guide && (
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => call('open:external', fix.guide).catch(() => {})}>
          Guide
        </button>
      )}
    </li>
  );
}

/** The lines of what is missing. Nothing is drawn when everything is there. */
export function ReadyLines({ ready, toast, except = [] }) {
  const missing = missingOf(ready, except);
  if (!missing.length) return null;
  return (
    <ul className="start-installs" aria-label="What is still missing">
      {missing.map((c) => (
        <Line key={c.id} check={c} toast={toast} />
      ))}
    </ul>
  );
}

/**
 * Shown before a task is taken, when something is missing. What blocks (git, the tool, a tool too old) must be
 * there before the take; the rest is said, and "Go on" takes the task anyway.
 * @param {{ task: any, ready: { checks: any[], blocked: boolean }, toolName?: string, toast: Function,
 *   onLook: () => Promise<any>, onGoOn: () => void, onCancel: () => void }} props
 */
export function ReadyAsk({ task, ready, toolName, toast, onLook, onGoOn, onCancel }) {
  const [busy, setBusy] = useState(false);
  const tool = toolName || 'your coding tool';
  const look = () => {
    setBusy(true);
    Promise.resolve(onLook()).finally(() => setBusy(false));
  };
  const submit = (event) => {
    event.preventDefault();
    if (ready.blocked) look();
    else onGoOn();
  };
  return (
    <Dialog label="Before this task is taken" onClose={() => !busy && onCancel()} onSubmit={submit}>
      <h2>{ready.blocked ? 'This computer is not ready yet' : 'Before this task is taken'}</h2>
      <p className="muted" data-ready-task={task.id}>
        {task.title ? <strong>{task.title}</strong> : `Task ${task.id}`} would be built here with {tool}.{' '}
        {ready.blocked
          ? 'Nothing is taken until what is marked below is in place. Fix it in a terminal, then look again.'
          : 'A few things are worth knowing first; you can go on.'}
      </p>
      <ReadyLines ready={ready} toast={toast} />
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Not now
        </button>
        {ready.blocked ? (
          <button type="submit" className="btn btn-primary" disabled={busy} autoFocus>
            <Icon name={busy ? 'loader-circle' : 'refresh-cw'} className={busy ? 'spin' : ''} /> Look again
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={look} disabled={busy}>
              <Icon name={busy ? 'loader-circle' : 'refresh-cw'} className={busy ? 'spin' : ''} /> Look again
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy} autoFocus>
              <Icon name="hammer" /> Go on
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}
