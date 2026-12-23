/**
 * CheckLog.jsx — the log of a check that failed, read in the app (main/pull-more.js, main/check-log.js): it opens at
 * the line that says what went wrong, and goes to the coding tool at work in the folder with one press.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';
import './source-control.css';

function LogDialog({ workspaceId, check, tool, onHand, onClose }) {
  const [log, setLog] = useState(null);
  const [why, setWhy] = useState(null);
  const [copied, setCopied] = useState(false);
  const box = useRef(null);
  const at = useRef(null);
  useEffect(() => {
    let gone = false;
    call('pull:log', { id: workspaceId, job: check.job })
      .then((read) => !gone && setLog(read))
      .catch((err) => !gone && setWhy(err.message));
    return () => {
      gone = true;
    };
  }, [workspaceId, check.job]);
  // the line that says what went wrong, with a few before it; else the end, where a log says how it went
  useEffect(() => {
    if (!log || !box.current) return;
    const line = at.current;
    box.current.scrollTop = line ? line.offsetTop - box.current.offsetTop - box.current.clientHeight / 4 : box.current.scrollHeight;
  }, [log]);
  return (
    <Dialog label={`The log of ${check.name}`} wide onClose={onClose}>
      <h2>
        What <span className="mono">{check.name}</span> said
      </h2>
      {why ? (
        <p className="warn" role="alert">
          {why}
        </p>
      ) : !log ? (
        <p className="muted">Reading the log…</p>
      ) : (
        <>
          <p className="muted">{log.cut ? 'The end of the log, and the errors before it.' : 'The steps that failed.'}</p>
          <div className="check-log mono" ref={box} tabIndex={0} role="region" aria-label="The log">
            {log.text.split('\n').map((line, n) => (
              <div
                key={n}
                ref={n === log.at ? at : undefined}
                className={n === log.at ? 'is-error' : line.startsWith('── ') ? 'is-step' : ''}
              >
                {line || ' '}
              </div>
            ))}
          </div>
        </>
      )}
      <div className="row end">
        {check.url && (
          <button type="button" className="btn btn-ghost" onClick={() => call('open:external', check.url)}>
            <Icon name="external-link" /> Open on GitHub
          </button>
        )}
        {log && (
          <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(log.text).then(() => setCopied(true))}>
            <Icon name={copied ? 'check' : 'copy'} /> {copied ? 'Copied' : 'Copy'}
          </button>
        )}
        <button type="button" className="btn" onClick={onClose}>
          Close
        </button>
        {log && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!tool}
            title={tool ? undefined : 'Start a coding tool in this folder first'}
            onClick={onHand}
          >
            <Icon name="bot" /> Hand it to {tool?.name || 'the tool'}
          </button>
        )}
      </div>
    </Dialog>
  );
}

/** Beside the name of a failed check: its log, or its page when it does not run on GitHub itself. */
export default function CheckLog({ workspaceId, check, tool, onAsk }) {
  const [open, setOpen] = useState(false);
  if (!check?.job && !check?.url) return null;
  if (!check.job)
    return (
      <button
        type="button"
        className="link check-read"
        title="It runs outside GitHub: its log is on its own page"
        onClick={() => call('open:external', check.url)}
      >
        Open its page
      </button>
    );
  return (
    <>
      <button type="button" className="link check-read" aria-label={`Read the log of ${check.name}`} onClick={() => setOpen(true)}>
        Read the log
      </button>
      {open && (
        <LogDialog
          workspaceId={workspaceId}
          check={check}
          tool={tool}
          onClose={() => setOpen(false)}
          onHand={() => {
            setOpen(false);
            onAsk({ log: check.job });
          }}
        />
      )}
    </>
  );
}
