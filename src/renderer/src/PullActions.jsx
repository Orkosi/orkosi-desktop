/**
 * PullActions.jsx — answering a thread of a review, and merging the pull request, from beside the changes. Both go
 * through the person's own `gh` (main/pull-more.js); what it refuses is shown in its own words.
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';
import './source-control.css';

/** Under a thread: a reply of the person. The words stay in the field when GitHub does not take them. */
export function ThreadReply({ workspaceId, thread, onDone, toast }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState(null);
  if (!thread.comment) return null;
  if (!open)
    return (
      <button type="button" className="link thread-answer" onClick={() => setOpen(true)}>
        Reply
      </button>
    );
  const send = async (event) => {
    event.preventDefault();
    setBusy(true);
    setWhy(null);
    try {
      await call('pull:reply', { id: workspaceId, comment: thread.comment, text });
      setOpen(false);
      setText('');
      toast?.('Your reply is on GitHub.', 'ok');
      onDone();
    } catch (err) {
      setWhy(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="thread-reply" onSubmit={send}>
      <textarea
        className="input"
        rows={3}
        aria-label="Your reply"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={20000}
        autoFocus
      />
      {why && (
        <p className="warn draft-why" role="alert">
          {why}
        </p>
      )}
      <div className="row end">
        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !text.trim()}>
          <Icon name={busy ? 'loader-circle' : 'send'} size={14} className={busy ? 'spin' : ''} /> {busy ? 'Sending' : 'Send'}
        </button>
      </div>
    </form>
  );
}

const WAYS = {
  squash: 'Squash: all its commits become one',
  merge: 'Merge commit: every commit is kept',
  rebase: 'Rebase: its commits are put on top, one by one',
};

function MergeDialog({ workspaceId, onDone, onClose, toast }) {
  const [now, setNow] = useState(null);
  const [method, setMethod] = useState('');
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState(null);
  useEffect(() => {
    let gone = false;
    call('pull:merge-look', workspaceId)
      .then((read) => {
        if (gone) return;
        setNow(read);
        setMethod(read.methods[0] || '');
      })
      .catch((err) => !gone && setWhy(err.message));
    return () => {
      gone = true;
    };
  }, [workspaceId]);
  const merge = async (event) => {
    event.preventDefault();
    setBusy(true);
    setWhy(null);
    try {
      const after = await call('pull:merge', { id: workspaceId, method, sha: now.sha });
      // a repository with a merge queue takes it now and merges it when its turn comes
      toast?.(
        after.state === 'MERGED' ? `${now.branch} is merged into ${now.into}.` : 'GitHub took it: it is merged when its turn comes.',
        'ok',
      );
      onDone();
    } catch (err) {
      setWhy(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog label="Merge the pull request" onClose={() => !busy && onClose()} onSubmit={merge}>
      <h2>Merge this pull request?</h2>
      {now ? (
        <>
          <p>
            <span className="mono">{now.branch}</span> goes into <span className="mono">{now.into}</span> on GitHub, in your name: #
            {now.number} {now.title}
          </p>
          {now.blocked && <p className="warn">{now.blocked}</p>}
          {now.behind && <p className="warn">This folder is not at the commit GitHub has. Only what was pushed is merged.</p>}
          {!now.blocked && now.checks.total === 0 && <p className="muted">It has no checks: nothing was tested on GitHub.</p>}
          {now.methods.length > 1 ? (
            <label className="field">
              <span>How</span>
              <select className="input select" value={method} onChange={(e) => setMethod(e.target.value)}>
                {now.methods.map((m) => (
                  <option key={m} value={m}>
                    {WAYS[m]}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="muted">{WAYS[method] || 'This repository allows no way of merging.'}</p>
          )}
        </>
      ) : (
        !why && <p className="muted">Asking GitHub…</p>
      )}
      {why && (
        <p className="warn gh-said" role="alert">
          {why}
        </p>
      )}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || !now || Boolean(now.blocked) || !method}>
          <Icon name={busy ? 'loader-circle' : 'git-merge'} className={busy ? 'spin' : ''} />{' '}
          {busy ? 'Merging' : now ? `Merge into ${now.into}` : 'Merge'}
        </button>
      </div>
    </Dialog>
  );
}

/** Under an open pull request: the merge once its checks are green; on another service, where that is done. */
export function PullMerge({ workspaceId, pull, onDone, toast }) {
  const [open, setOpen] = useState(false);
  if (!['OPEN', 'DRAFT'].includes(pull.state)) return null;
  if (!pull.github)
    return (
      <p className="muted pull-elsewhere">
        Check logs, replies and the merge are here for GitHub only. On {pull.gitlab ? 'GitLab' : pull.host || 'this service'}, use its page.
      </p>
    );
  if (pull.state !== 'OPEN' || pull.checks.failed || pull.checks.running) return null;
  return (
    <>
      <button type="button" className="btn btn-sm pull-ask" onClick={() => setOpen(true)}>
        <Icon name="git-merge" /> Merge
      </button>
      {open && (
        <MergeDialog
          workspaceId={workspaceId}
          toast={toast}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            onDone();
          }}
        />
      )}
    </>
  );
}
