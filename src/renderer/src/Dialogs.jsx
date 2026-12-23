/**
 * Dialogs.jsx — the small windows of a workspace: hand a task back, save a commit, open a pull request, start a
 * branch in a folder of its own.
 */
import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import DraftButton from './DraftButton.jsx';
import { api, itemOf } from './orkosi/api.js';

/**
 * A pause the task still carries when it is handed back: the one that took it from Orkosi's own builder (a new task
 * is started the moment it exists) or its owner's own. Orkosi's review never starts on a paused task, so the branch
 * would wait for ever. It is lifted here, and only now: while the task was with its owner, lifting it would have
 * given the task back to Orkosi's builder. Answers whether the task is free of a pause.
 * @param {number|string} taskId
 */
async function liftPause(taskId) {
  const path = `/customer/tasks/${Number(taskId)}`;
  let control;
  try {
    control = itemOf(await api.get(`${path}/control`));
  } catch {
    return true; // (a computer connected with a key only cannot read it: nothing is known, nothing is said)
  }
  if (!control?.paused) return true;
  if (control.status !== 'review') return false;
  try {
    await api.post(`${path}/resume`, {});
    return true;
  } catch {
    return false;
  }
}

export function Dialog({ label, wide, onClose, onSubmit, children }) {
  useEffect(() => {
    const key = (event) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const Box = onSubmit ? 'form' : 'div';
  // Drawn at the top of the window, not where it is asked from: a dialog asked from inside a page's form would be a
  // form in a form, which the browser does not keep (its button then did nothing). What happens in it stays in it:
  // a press or a sent form is not also a press on the row, or a send of the form, it was opened from.
  const mine = (fn) => (event) => {
    event.stopPropagation();
    fn?.(event);
  };
  return createPortal(
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={mine(onClose)}
      onSubmit={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        // (a key pressed in the dialog stays in it, so the window's listener above never hears Escape from here)
        e.stopPropagation();
        if (e.key === 'Escape' && !e.defaultPrevented) onClose();
      }}
    >
      <Box className={`dialog ${wide ? 'dialog-wide' : ''}`} onSubmit={onSubmit ? mine(onSubmit) : undefined} onClick={mine()}>
        {children}
      </Box>
    </div>,
    document.body,
  );
}

function Actions({ busy, words, busyWords, icon, onCancel, disabled }) {
  return (
    <div className="row end">
      <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
        Cancel
      </button>
      <button type="submit" className="btn btn-primary" disabled={busy || disabled}>
        <Icon name={busy ? 'loader-circle' : icon} className={busy ? 'spin' : ''} /> {busy ? busyWords : words}
      </button>
    </div>
  );
}

export function HandBack({ workspace, status, onDone, onCancel, toast }) {
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  useEffect(() => desktop.on('workspace:step', (msg) => msg.taskId === workspace.taskId && setStep(msg.words)), [workspace.taskId]);

  const send = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const out = await call('ws:hand-back', { id: workspace.id, notes });
      if (!(await liftPause(workspace.taskId)))
        toast('Handed back, but the task is still paused. Press Resume on its page, and Orkosi’s review starts.');
      onDone(out);
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog label="Hand the task back" onClose={() => !busy && onCancel()} onSubmit={send}>
      <h2>Hand this task back to Orkosi</h2>
      <p className="muted">
        {status.uncommitted > 0 ? `${status.uncommitted} unsaved ${status.uncommitted === 1 ? 'file is' : 'files are'} saved first. ` : ''}
        The branch <span className="mono">{workspace.branch}</span> is sent to the product&apos;s repository, then Orkosi runs its checks,
        reviews the work and ships it.
      </p>
      <label className="field">
        <span>What you built (optional, shown with the task)</span>
        <textarea className="input" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} autoFocus />
      </label>
      <Actions busy={busy} words="Hand back" busyWords={step || 'Sending'} icon="cloud-upload" onCancel={onCancel} />
    </Dialog>
  );
}

/** Saves what changed in the folder as one commit: all of it, or the files left ticked. */
/** What the coding tool is asked when the person leaves the commit to it. */
export const commitAsk = (files) =>
  `Commit ${files ? `only these files: ${files.join(', ')}` : 'what changed in this folder'}, as one commit on the current branch. Read the changes first and write a message that says what changed and why. Do not push.`;

/** `tool`: the coding tool at work in the folder ({ id, name }), which can be asked to write the commit itself;
 * `drafters`: the tools of this computer that can draft its message (DraftButton.jsx). */
export function CommitDialog({ workspace, status, tool = null, drafters = [], onDone, onAsked, onCancel, toast }) {
  const [message, setMessage] = useState('');
  const [long, setLong] = useState(false); // a drafted message has more than its first line
  const [busy, setBusy] = useState(false);
  const changed = status.files.filter((f) => !f.committed);
  const [left, setLeft] = useState(() => new Set()); // the files left out of this commit
  const chosen = changed.filter((f) => !left.has(f.path));
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const files = left.size ? chosen.map((f) => f.path) : undefined;
      onDone(await call('ws:commit', { id: workspace.id, message, files }));
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog label="Save a commit" onClose={() => !busy && onCancel()} onSubmit={save}>
      <h2>Save these changes</h2>
      <p className="muted">
        {chosen.length} of {changed.length} changed {changed.length === 1 ? 'file' : 'files'} saved as one commit
        {status.branch ? (
          <>
            {' '}
            on <span className="mono">{status.branch}</span>
          </>
        ) : null}
        .
      </p>
      {changed.length > 1 && (
        <ul className="list commit-files" aria-label="Files in this commit">
          {changed.map((f) => (
            <li key={f.path}>
              <label className="commit-file">
                <input
                  type="checkbox"
                  checked={!left.has(f.path)}
                  onChange={(e) =>
                    setLeft((now) => {
                      const next = new Set(now);
                      if (e.target.checked) next.delete(f.path);
                      else next.add(f.path);
                      return next;
                    })
                  }
                />
                <span className={`file-st st-${f.status[0] === '?' ? 'A' : f.status[0]}`}>{f.status[0] === '?' ? 'A' : f.status[0]}</span>
                <span className="file-path">
                  <bdi>{f.path}</bdi>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <label className="field">
        <span>What changed, in a few words</span>
        {long ? (
          <textarea className="input" rows={7} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={5000} />
        ) : (
          <input className="input" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} autoFocus />
        )}
      </label>
      <DraftButton
        channel="draft:commit"
        input={{ id: workspace.id, files: left.size ? chosen.map((f) => f.path) : null }}
        tools={drafters}
        now={{ message }}
        hasWords={Boolean(message.trim())}
        disabled={busy || chosen.length === 0}
        onDraft={(made) => {
          setMessage(made.message);
          setLong(made.message.includes('\n'));
        }}
      />
      {tool && chosen.length > 0 && (
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() =>
            call('chat:send', { id: tool.id, text: commitAsk(left.size ? chosen.map((f) => f.path) : null) })
              .then((sent) => (sent ? onAsked(tool) : toast(`${tool.name} is no longer running.`)))
              .catch((err) => toast(err.message))
          }
        >
          Or have {tool.name} write the commit
        </button>
      )}
      <Actions
        busy={busy}
        words="Save"
        busyWords="Saving"
        icon="check"
        onCancel={onCancel}
        disabled={!message.trim() || chosen.length === 0}
      />
    </Dialog>
  );
}

/** A note the person keeps on a folder: what it is for, what is left to do. Shown in the list and on the board. */
export function NoteDialog({ workspace, onDone, onCancel, toast }) {
  const [note, setNote] = useState(workspace.note || '');
  const [busy, setBusy] = useState(false);
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      onDone(await call('ws:note', { id: workspace.id, note }));
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog label="A note on this folder" onClose={() => !busy && onCancel()} onSubmit={save}>
      <h2>A note on this folder</h2>
      <p className="muted">One line of your own, shown under its name in the list and on the board. Kept on this computer only.</p>
      <label className="field">
        <span>The note (empty takes it away)</span>
        <input className="input" aria-label="The note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} autoFocus />
      </label>
      <Actions busy={busy} words="Keep it" busyWords="Keeping" icon="check" onCancel={onCancel} />
    </Dialog>
  );
}

/** Opens a pull request on GitHub for the branch, with the person's own gh (on GitLab a merge request, with glab). */
export function PullDialog({ workspace, status, gitlab = false, drafters = [], onDone, onCancel, toast }) {
  const request = gitlab ? 'merge request' : 'pull request';
  const where = gitlab ? 'GitLab' : 'GitHub';
  const commits = status.commits || [];
  // one commit: its own words; several: the branch's name as words, and the commits as the list of what was done
  const [title, setTitle] = useState(() =>
    commits.length === 1
      ? commits[0].subject
      : String(status.branch || '')
          .split('/')
          .pop()
          .replace(/[-_]+/g, ' ')
          .replace(/^./, (c) => c.toUpperCase()),
  );
  const [body, setBody] = useState(() =>
    commits.length > 1
      ? [...commits]
          .reverse()
          .map((c) => `- ${c.subject}`)
          .join('\n')
      : '',
  );
  const [draft, setDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      onDone(await call('ws:pr-create', { id: workspace.id, title, body, draft }));
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog label={`Open a ${request}`} onClose={() => !busy && onCancel()} onSubmit={send}>
      <h2>Open a {request}</h2>
      <p className="muted">
        For the branch <span className="mono">{status.branch}</span>, as it was last pushed. It is opened on {where} in your name, with the{' '}
        {where} tool of this computer.
      </p>
      <label className="field">
        <span>Title</span>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={256} autoFocus />
      </label>
      <label className="field">
        <span>What it does (optional)</span>
        <textarea className="input" rows={6} value={body} onChange={(e) => setBody(e.target.value)} maxLength={20000} />
      </label>
      <DraftButton
        channel="draft:pull"
        input={{ id: workspace.id, title, body, draft, gitlab }}
        tools={drafters}
        now={{ title, body, draft }}
        hasWords={Boolean(title.trim() || body.trim())}
        disabled={busy}
        onDraft={(made) => {
          setTitle(made.title);
          setBody(made.body);
          setDraft(made.draft);
        }}
      />
      <label className="commit-file">
        <input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} />
        <span>A draft: not ready for review yet</span>
      </label>
      <Actions busy={busy} words="Open it" busyWords="Opening" icon="git-branch" onCancel={onCancel} disabled={!title.trim()} />
    </Dialog>
  );
}

/** A new branch in a folder of its own, so two pieces of work on one repository never share files. */
export function WorktreeDialog({ workspace, status, onDone, onCancel, toast }) {
  const [branch, setBranch] = useState('');
  const [base, setBase] = useState('');
  const [busy, setBusy] = useState(false);
  // the open issues of the repository on GitHub, when there are any: a branch can start from one
  const [issues, setIssues] = useState([]);
  const [issue, setIssue] = useState(null);
  // and its open pull requests: one can be opened in a folder of its own, to read it or to work on it
  const [pulls, setPulls] = useState([]);
  const [onLab, setOnLab] = useState(false); // on GitLab they are merge requests
  const [pull, setPull] = useState(null);
  // the issues Linear has for the person, when it is connected (Settings)
  const [linearIssues, setLinearIssues] = useState([]);
  const [linear, setLinear] = useState(null);
  useEffect(() => {
    call('linear:issues')
      .then((found) => setLinearIssues(found.issues || []))
      .catch(() => {});
  }, []);
  const pickLinear = (i) => {
    setPull(null);
    setIssue(null);
    setJira(null);
    setLinear(i);
    setBranch(i.branch);
  };
  // and the ones Jira has for them, when that is connected
  const [jiraIssues, setJiraIssues] = useState([]);
  const [jira, setJira] = useState(null);
  useEffect(() => {
    call('jira:issues')
      .then((found) => setJiraIssues(found.issues || []))
      .catch(() => {});
  }, []);
  const pickJira = (i) => {
    setPull(null);
    setIssue(null);
    setLinear(null);
    setJira(i);
    setBranch(i.branch);
  };
  // and the ones a Gitea has for them (the one picked is kept where Jira's is, said to be `of` Gitea)
  const [giteaIssues, setGiteaIssues] = useState([]);
  useEffect(() => {
    call('gitea:issues')
      .then((found) => setGiteaIssues((found.issues || []).map((i) => ({ ...i, of: 'gitea' }))))
      .catch(() => {});
  }, []);
  // and the work items Azure DevOps has for them, the same way
  const [azureItems, setAzureItems] = useState([]);
  useEffect(() => {
    call('azure:items')
      .then((found) => setAzureItems((found.issues || []).map((i) => ({ ...i, of: 'azure' }))))
      .catch(() => {});
  }, []);
  // the service the pull requests are read from when it is not GitHub or GitLab (Bitbucket, Azure DevOps, a Gitea)
  const [pullHost, setPullHost] = useState(null);
  useEffect(() => {
    call('ws:issues', workspace.id)
      .then((found) => setIssues(found.issues || []))
      .catch(() => {});
    call('ws:pulls', workspace.id)
      .then((found) => {
        setPulls(found.pulls || []);
        setOnLab(Boolean(found.gitlab));
        setPullHost(found.host || null);
      })
      .catch(() => {});
  }, [workspace.id]);
  const pickPull = (p) => {
    if (pull?.number === p.number) {
      setPull(null);
      setBranch('');
      return;
    }
    setPull(p);
    setIssue(null);
    setLinear(null);
    setJira(null);
    setBase('');
    setBranch(p.cross ? `pr-${p.number}` : p.branch);
  };
  const pick = (i) => {
    setPull(null);
    setLinear(null);
    setJira(null);
    setIssue(i);
    const words = i.title
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '');
    setBranch(`issue-${i.number}${words ? `-${words}` : ''}`);
  };
  const make = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const from = { issue, pull: pull?.number, linear: linear?.id, [jira?.of || 'jira']: jira?.id };
      onDone(await call('ws:add-worktree', { fromId: workspace.id, branch, base, ...from }));
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog label="New branch" onClose={() => !busy && onCancel()} onSubmit={make}>
      <h2>Start a branch in its own folder</h2>
      <p className="muted">
        The branch gets a folder of its own beside this one, so a coding tool working there never touches the files of another piece of
        work. A branch that exists already is opened as it is.
      </p>
      <label className="field">
        <span>Name of the branch</span>
        <input
          className="input mono"
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          placeholder="feat/opening-hours"
          maxLength={120}
          disabled={Boolean(pull)}
          autoFocus
        />
      </label>
      <label className="field">
        <span>Starts from (a branch or commit; empty means where {status?.branch || 'this folder'} is now)</span>
        <input
          className="input mono"
          value={base}
          onChange={(e) => setBase(e.target.value)}
          placeholder="origin/main"
          maxLength={200}
          disabled={Boolean(pull)}
        />
      </label>
      {issues.length > 0 && (
        <div className="field">
          <span>Or start from an open issue: the coding tool is told which one it is there for</span>
          <div className="issues" role="listbox" aria-label="Open issues">
            {issues.map((i) => (
              <button
                key={i.number}
                type="button"
                role="option"
                aria-selected={issue?.number === i.number}
                className={`issue ${issue?.number === i.number ? 'is-on' : ''}`}
                onClick={() => pick(i)}
              >
                <span className="issue-n mono">#{i.number}</span>
                <span className="issue-title">{i.title}</span>
                {i.labels.slice(0, 2).map((l) => (
                  <span key={l} className="chip">
                    {l}
                  </span>
                ))}
              </button>
            ))}
          </div>
          {issue?.message && (
            <p className="issue-told">
              <span className="muted">The tool started there is told:</span> {issue.message}
            </p>
          )}
        </div>
      )}
      {linearIssues.length > 0 && (
        <div className="field">
          <span>Or start from one of your issues in Linear: what it says is written into the folder for the coding tool</span>
          <div className="issues" role="listbox" aria-label="Linear issues">
            {linearIssues.map((i) => (
              <button
                key={i.id}
                type="button"
                role="option"
                aria-selected={linear?.id === i.id}
                className={`issue ${linear?.id === i.id ? 'is-on' : ''}`}
                onClick={() => pickLinear(i)}
              >
                <span className="issue-n mono">{i.id}</span>
                <span className="issue-title">{i.title}</span>
                {i.state && <span className="chip">{i.state}</span>}
              </button>
            ))}
          </div>
          {linear?.message && (
            <p className="issue-told">
              <span className="muted">The tool started there is told:</span> {linear.message}
            </p>
          )}
        </div>
      )}
      {[
        ['Jira', jiraIssues, 'issues'],
        ['Gitea', giteaIssues, 'issues'],
        ['Azure DevOps', azureItems, 'work items'],
      ].map(
        ([name, list, noun]) =>
          list.length > 0 && (
            <div className="field" key={name}>
              <span>
                Or start from one of your {noun} in {name}: what it says is written into the folder for the coding tool
              </span>
              <div className="issues" role="listbox" aria-label={`${name} ${noun}`}>
                {list.map((i) => {
                  const on = jira?.id === i.id && jira.of === i.of;
                  return (
                    <button
                      key={i.id}
                      type="button"
                      role="option"
                      aria-selected={on}
                      className={`issue ${on ? 'is-on' : ''}`}
                      onClick={() => pickJira(i)}
                    >
                      <span className="issue-n mono">{i.id}</span>
                      <span className="issue-title">{i.title}</span>
                      {i.state && <span className="chip">{i.state}</span>}
                    </button>
                  );
                })}
              </div>
              {jira?.message && list.includes(jira) && (
                <p className="issue-told">
                  <span className="muted">The tool started there is told:</span> {jira.message}
                </p>
              )}
            </div>
          ),
      )}
      {pulls.length > 0 && (
        <div className="field">
          <span>
            Or open a {onLab ? 'merge' : 'pull'} request{pullHost ? ` of ${pullHost}` : ''}: its branch as it is, and the coding tool is
            asked to read it
          </span>
          <div className="issues" role="listbox" aria-label={onLab ? 'Open merge requests' : 'Open pull requests'}>
            {pulls.map((p) => (
              <button
                key={p.number}
                type="button"
                role="option"
                aria-selected={pull?.number === p.number}
                className={`issue ${pull?.number === p.number ? 'is-on' : ''}`}
                onClick={() => pickPull(p)}
              >
                <span className="issue-n mono">
                  {onLab ? '!' : '#'}
                  {p.number}
                </span>
                <span className="issue-title">{p.title}</span>
                {p.draft && <span className="chip">draft</span>}
                {p.by && <span className="chip">{p.by}</span>}
              </button>
            ))}
          </div>
          {pull?.message && (
            <p className="issue-told">
              <span className="muted">The tool started there is told:</span> {pull.message}
            </p>
          )}
        </div>
      )}
      <Actions
        busy={busy}
        words={pull ? 'Open it' : 'Create'}
        busyWords={pull ? 'Opening' : 'Creating'}
        icon="git-branch"
        onCancel={onCancel}
        disabled={!branch.trim()}
      />
    </Dialog>
  );
}

/**
 * A part of the page in the preview was chosen (main/point.js): what it is, a picture of it, and the person's own
 * words about it, told to the coding tool at work in the folder.
 * @param {{ pointed: any, tool: { id: string, name: string }|null, onDone: () => void, onCancel: () => void, toast: Function }} props
 */
export function PointDialog({ pointed, tool, onDone, onCancel, toast }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const { facts, picture } = pointed;
  const tell = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await call('preview:tell', { terminal: tool.id, note });
      onDone();
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog label="About this part of the page" onClose={() => !busy && onCancel()} onSubmit={tell}>
      <h2>About this part of the page</h2>
      <p className="muted point-what">
        The <span className="mono">{facts.tag}</span>
        {facts.text ? <> that reads “{facts.text}”</> : null} at <span className="mono">{facts.selector}</span>
      </p>
      {picture && <img className="point-picture" src={picture} alt="The part of the page that was chosen" />}
      <label className="field">
        <span>What should change?</span>
        <textarea
          className="input sched-text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Make it wider, and the same blue as the header."
          maxLength={4000}
          rows={3}
          autoFocus
        />
      </label>
      {!tool && <p className="muted">No coding tool is running in this folder. Start one, then point at it again.</p>}
      <Actions
        busy={busy}
        words={tool ? `Tell ${tool.name}` : 'Tell the tool'}
        busyWords="Telling"
        icon="send"
        onCancel={onCancel}
        disabled={!tool}
      />
    </Dialog>
  );
}

/**
 * Before a folder of a project is removed: the project's own clean-up script (orca.yaml `scripts.archive`), shown
 * as it is, run first only when the person leaves it ticked.
 */
export function RemoveDialog({ script, onDone, onCancel }) {
  const [run, setRun] = useState(true);
  return (
    <Dialog
      label="Remove the folder"
      onClose={onCancel}
      onSubmit={(event) => {
        event.preventDefault();
        onDone(run);
      }}
    >
      <h2>Remove this folder</h2>
      <p className="muted">This project has a clean-up script for a folder that is removed. It is the project&apos;s own program:</p>
      <pre className="chat-code remove-script">{script}</pre>
      <label className="commit-file">
        <input type="checkbox" checked={run} onChange={(e) => setRun(e.target.checked)} />
        <span>Run it in the folder first</span>
      </label>
      <Actions busy={false} words="Remove the folder" busyWords="Removing" icon="trash-2" onCancel={onCancel} />
    </Dialog>
  );
}

/**
 * A folder on another computer, reached with the person's own ssh (main/remote.js): which computer, which folder.
 * The app asks that computer whether the folder is there before it is kept in the list.
 */
export function RemoteDialog({ onDone, onCancel, toast }) {
  const [hosts, setHosts] = useState([]);
  const [host, setHost] = useState('');
  const [dir, setDir] = useState('~');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    call('remote:hosts')
      .then(setHosts)
      .catch(() => {});
  }, []);
  const open = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      onDone(await call('ws:add-remote', { host, dir }));
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog label="A folder on another computer" onClose={() => !busy && onCancel()} onSubmit={open}>
      <h2>Open a folder on another computer</h2>
      <p className="muted">
        Its terminals and coding tools run on that computer, through your own ssh: your keys and your ssh config, exactly as in a terminal.
        This app never asks for a password or a key. Nothing of the folder is copied here.
      </p>
      <label className="field">
        <span>The computer, as ssh knows it (a host of your ssh config, or user@machine)</span>
        <input
          className="input mono"
          list="remote-hosts"
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder="dev-server"
          aria-label="The other computer"
          maxLength={300}
          autoFocus
        />
        <datalist id="remote-hosts">
          {hosts.map((h) => (
            <option key={h} value={h} />
          ))}
        </datalist>
      </label>
      <label className="field">
        <span>The folder there (from its top, or from your home there with ~)</span>
        <input
          className="input mono"
          value={dir}
          onChange={(e) => setDir(e.target.value)}
          placeholder="~/code/site"
          aria-label="The folder there"
          maxLength={400}
        />
      </label>
      <Actions
        busy={busy}
        words="Open it"
        busyWords="Asking that computer"
        icon="plug"
        onCancel={onCancel}
        disabled={!host.trim() || !dir.trim()}
      />
    </Dialog>
  );
}
