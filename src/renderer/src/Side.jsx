/**
 * Side.jsx — beside the terminals of a workspace: what changed in it (files, then commits), or every file of the
 * folder with a filter. A file opens in the app's own editor (FilePane.jsx).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from './icons.jsx';
import './look.css';
import { call } from './desktop.js';
import CheckLog from './CheckLog.jsx';
import { PullMerge, ThreadReply } from './PullActions.jsx';
import FileTree from './FileTreeActions.jsx';
import { ReviewShelf } from './ReviewNotes.jsx';

const LETTER = { M: 'Changed', A: 'New', D: 'Removed', R: 'Renamed', '?': 'New', '??': 'New' };

/**
 * The ports the programs of the folder listen on: the site a tool started, a server a script runs. One opens in
 * the preview; its program can be asked to stop. Asked of the system every few seconds while the list is shown.
 */
function Ports({ workspaceId, toast }) {
  const [read, setRead] = useState(null);
  const look = useCallback(
    () =>
      call('ports:list', workspaceId)
        .then(setRead)
        .catch(() => setRead({ supported: true, ports: [], why: 'The system did not say which programs listen.' })),
    [workspaceId],
  );
  useEffect(() => {
    setRead(null);
    look();
    const timer = setInterval(look, 4000);
    return () => clearInterval(timer);
  }, [look]);
  const act = (what, port) =>
    call(what, { id: workspaceId, port })
      .catch((err) => toast?.(err.message))
      .then(look);
  if (!read) return <p className="muted pad">Asking the system…</p>;
  if (!read.supported) return <p className="muted pad">On this system the app cannot tell which programs of a folder listen on a port.</p>;
  if (read.why) return <p className="muted pad">{read.why}</p>;
  if (read.ports.length === 0)
    return <p className="muted pad">No program of this folder listens on a port now. A site a tool starts here shows up in this list.</p>;
  return (
    <ul className="list ports" aria-label="Ports of this folder">
      {read.ports.map((p) => (
        <li key={p.port} className="port-row">
          <button type="button" className="port-open" onClick={() => act('ports:open', p.port)} title="Open it in the preview">
            <span className="mono">localhost:{p.port}</span>
            <span className="muted">{p.command}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Stop the program on port ${p.port}`}
            title="Stop this program"
            onClick={() => act('ports:stop', p.port)}
          >
            <Icon name="circle-stop" size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
}
const MOST = 300;

/**
 * @param {{ workspaceId: string, status: any, pull: any, open: string|null, tool?: { id: string, name: string }|null,
 *   onRefresh: () => void, onOpen: (path: string, view: 'changes'|'file', line?: number) => void,
 *   onAsk: (about: 'review'|'checks'|{ log: string }) => void, onPull: () => void, onRemove?: (() => void)|null }} props
 *   `open`: the path of the file shown now; `tool`: the coding tool at work here, which a review can be handed to;
 *   `review`: the notes on the changes (ReviewNotes.jsx); `onOpenAll`: every change in one view (AllChanges.jsx);
 *   `onPull`: open a pull request for the branch; `onRemove`: remove this branch folder (once its work is merged)
 */
export default function Side({
  workspaceId,
  status,
  pull,
  open,
  tool = null,
  onRefresh,
  onOpen,
  onAsk,
  onPull,
  onRemove = null,
  toast = null,
  review = null,
  onOpenAll,
  name = '',
  tools = null,
}) {
  const [tab, setTab] = useState('changes');
  const [all, setAll] = useState(null);
  const [filter, setFilter] = useState('');
  const changed = status ? status.files.length : 0;

  // the list of all files is read when it is looked at, and again whenever the workspace was read again
  const readFiles = useCallback(
    () =>
      call('file:list', workspaceId)
        .then(setAll)
        .catch(() => setAll([])),
    [workspaceId],
  );
  useEffect(() => {
    if (tab === 'files') readFiles();
  }, [tab, readFiles, status]);

  // the same words are looked for in the text of the files, a moment after the person stops typing
  const [lines, setLines] = useState([]);
  useEffect(() => {
    const wanted = filter.trim();
    if (tab !== 'files' || wanted.length < 2) return setLines([]);
    let gone = false;
    const timer = setTimeout(() => {
      call('file:search', { id: workspaceId, query: wanted })
        .then((now) => !gone && setLines(now))
        .catch(() => !gone && setLines([]));
    }, 250);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [tab, filter, workspaceId]);

  const found = useMemo(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
    return (all || []).filter((p) => words.every((w) => p.toLowerCase().includes(w)));
  }, [all, filter]);

  return (
    <aside className="ws-side">
      {/* a list, as the coding apps have it: what there is of this folder, the one in front marked */}
      <div className="side-on">
        <span title={name || undefined}>On {name || 'this folder'}</span>
        <button type="button" className="icon-btn" aria-label="Refresh changes" onClick={onRefresh}>
          <Icon name="refresh-cw" size={13} />
        </button>
      </div>
      <div className="side-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'files'}
          className={tab === 'files' ? 'is-on' : ''}
          onClick={() => setTab('files')}
        >
          <Icon name="folder-open" size={14} />
          <span>Files</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'changes'}
          className={tab === 'changes' ? 'is-on' : ''}
          onClick={() => setTab('changes')}
        >
          <Icon name="file-diff" size={14} />
          <span>Changes</span>
          {status && !status.missing && <span className={`side-count ${changed ? 'is-some' : ''}`}>{changed}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ports'}
          className={tab === 'ports' ? 'is-on' : ''}
          onClick={() => setTab('ports')}
        >
          <Icon name="globe" size={14} />
          <span>Ports</span>
        </button>
      </div>
      {tools}
      {tab === 'changes' && status && !status.missing && (
        <ReviewShelf
          review={review}
          tool={tool}
          changed={changed}
          reading={open === true}
          onOpen={(note) => onOpen(note.filePath, status.files.some((f) => f.path === note.filePath) ? 'changes' : 'file', note.lineNumber)}
          onOpenAll={onOpenAll}
        />
      )}
      {!status ? (
        <p className="muted pad">Reading…</p>
      ) : status.missing ? (
        <p className="warn pad">This folder is no longer on this computer.</p>
      ) : tab === 'ports' ? (
        <Ports workspaceId={workspaceId} toast={toast} />
      ) : tab === 'files' ? (
        <>
          <input
            className="input side-filter"
            type="search"
            placeholder="Find a file, or text in the files"
            aria-label="Find a file, or text in the files"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {!all ? (
            <p className="muted pad">Reading…</p>
          ) : filter.trim() && found.length === 0 ? (
            <p className="muted pad">No file has that in its name.</p>
          ) : (
            <FileTree
              workspaceId={workspaceId}
              files={all}
              found={filter.trim() ? found.slice(0, MOST) : null}
              open={open}
              onOpen={onOpen}
              onChanged={() => (readFiles(), onRefresh())}
              toast={toast}
            />
          )}
          {lines.length > 0 && (
            <>
              <h3 className="side-title">In the text ({lines.length})</h3>
              <ul className="list files found">
                {lines.map((hit) => (
                  <li key={`${hit.path}:${hit.line}`}>
                    <button
                      type="button"
                      className="file hit"
                      onClick={() => onOpen(hit.path, 'file', hit.line)}
                      title={`${hit.path}, line ${hit.line}`}
                    >
                      <span className="hit-where">
                        <bdi>{hit.path}</bdi>:{hit.line}
                      </span>
                      <span className="hit-text">{hit.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {filter.trim() && found.length > MOST && (
            <p className="muted pad">
              The first {MOST} of {found.length} files. Type more of the name to narrow it.
            </p>
          )}
        </>
      ) : changed === 0 ? (
        <p className="muted pad">Nothing changed yet.</p>
      ) : (
        <ul className="list files">
          {status.files.map((f) => (
            <li key={`${f.committed}-${f.path}`}>
              <button
                type="button"
                className={`file ${f.path === open ? 'is-open' : ''}`}
                onClick={() => onOpen(f.path, 'changes')}
                title={f.path}
              >
                <span className={`file-st st-${f.status[0] === '?' ? 'A' : f.status[0]}`}>{f.status[0] === '?' ? 'A' : f.status[0]}</span>
                <span className="file-path">
                  {/* the path is cut at its start (right-to-left box); isolated, a leading dot stays where it is */}
                  <bdi>{f.path}</bdi>
                </span>
                <span className="sr">{LETTER[f.status] || 'Changed'}</span>
                {!f.committed && <span className="dot" title="Not saved in a commit yet" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {tab === 'changes' && status?.commits?.length > 0 && (
        <>
          <h3 className="side-title">Commits ({status.commits.length})</h3>
          <ul className="list commits">
            {status.commits.map((c) => (
              <li key={c.hash}>
                <span className="mono muted">{c.hash}</span> {c.subject}
              </li>
            ))}
          </ul>
        </>
      )}
      {tab === 'changes' && pull?.found && (
        <PullRequest
          pull={pull}
          tool={tool}
          onAsk={onAsk}
          onOpen={onOpen}
          onRemove={onRemove}
          workspaceId={workspaceId}
          onRefresh={onRefresh}
          toast={toast}
        />
      )}
      {tab === 'changes' &&
        (pull?.github || pull?.gitlab) &&
        pull.available &&
        !pull.found &&
        pull.why !== 'signed-out' &&
        status?.ahead > 0 && (
          <>
            <h3 className="side-title">{pull.gitlab ? 'Merge request' : 'Pull request'}</h3>
            <div className="pull">
              <p className="muted pull-none">This branch has no {pull.gitlab ? 'merge' : 'pull'} request yet.</p>
              <button type="button" className="btn btn-sm" onClick={onPull}>
                <Icon name="git-branch" /> Open a {pull.gitlab ? 'merge' : 'pull'} request
              </button>
            </div>
          </>
        )}
    </aside>
  );
}

const STATE = { OPEN: 'Open', DRAFT: 'Draft', MERGED: 'Merged', CLOSED: 'Closed' };
const REVIEW = { APPROVED: 'Approved', CHANGES_REQUESTED: 'Changes asked for', REVIEW_REQUIRED: 'Waits for a review' };

/** What the checks of a pull request say, in one line. */
export function checksWords({ passed, failed, running, total }) {
  if (!total) return 'No checks on it';
  if (failed) return `${failed} of ${total} checks failed`;
  if (running) return `${passed} of ${total} checks passed, ${running} still running`;
  return total === 1 ? 'Its check passed' : `All ${total} checks passed`;
}

/**
 * The pull request of the branch: its state, what its checks and its reviewers say, and the way to its page. What
 * the review asks for, or the checks that failed, can be handed to the coding tool at work in the folder.
 * `pull.host` names the service when it is not GitHub or GitLab (Bitbucket, Azure DevOps, a Gitea: main/forges.js).
 */
function PullRequest({ pull, tool, onAsk, onOpen, onRemove, workspaceId, onRefresh, toast }) {
  const tone = pull.checks.failed ? 'bad' : pull.checks.running ? 'wait' : 'ok';
  const threads = pull.threads || [];
  const reviews = pull.reviews || [];
  const asked = threads.length + reviews.length;
  const noTool = 'Start a coding tool in this folder first';
  const where = pull.gitlab ? 'GitLab' : pull.host || 'GitHub';
  return (
    <>
      <h3 className="side-title">{pull.gitlab ? 'Merge request' : 'Pull request'}</h3>
      <div className="pull">
        <button
          type="button"
          className="pull-title"
          onClick={() => pull.url && call('open:external', pull.url)}
          title={`Open it on ${where}`}
        >
          <span className="mono muted">
            {pull.gitlab ? '!' : '#'}
            {pull.number}
          </span>{' '}
          {pull.title} <Icon name="external-link" size={12} />
        </button>
        <p className="pull-line">
          <span className="chip">{STATE[pull.state] || pull.state}</span>
          {REVIEW[pull.review] && <span className="chip">{REVIEW[pull.review]}</span>}
        </p>
        <p className={`pull-line pull-checks is-${tone}`}>
          <Icon name={tone === 'bad' ? 'circle-alert' : tone === 'wait' ? 'clock' : 'circle-check'} size={14} /> {checksWords(pull.checks)}
        </p>
        {pull.failing.length > 0 && (
          <ul className="pull-failing">
            {pull.failing.map((name, n) => (
              <li key={name} className="mono">
                {name}
                <CheckLog workspaceId={workspaceId} check={pull.failed?.[n]} tool={tool} onAsk={onAsk} />
              </li>
            ))}
          </ul>
        )}
        {pull.failing.length > 0 && ['OPEN', 'DRAFT'].includes(pull.state) && (
          <button
            type="button"
            className="btn btn-sm pull-ask"
            disabled={!tool}
            title={tool ? undefined : noTool}
            onClick={() => onAsk('checks')}
          >
            <Icon name="bot" /> Ask {tool?.name || 'the tool'} to fix {pull.failing.length === 1 ? 'it' : 'them'}
          </button>
        )}
        <PullMerge workspaceId={workspaceId} pull={pull} onDone={onRefresh} toast={toast} />
        {pull.state === 'MERGED' && (
          <div className="pull-merged">
            <p className="pull-line pull-checks is-ok">
              <Icon name="circle-check" size={14} /> Merged: this branch&apos;s work is in.
            </p>
            {onRemove && (
              <button type="button" className="btn btn-sm" onClick={onRemove}>
                <Icon name="trash-2" /> Remove this folder
              </button>
            )}
          </div>
        )}
      </div>
      {asked > 0 && (
        <>
          <h3 className="side-title">Review asks for ({asked})</h3>
          <ul className="list pull-review">
            {reviews.map((r, n) => (
              <li key={`r-${n}`} className="pull-thread">
                <span className="pull-by">{r.by}</span>
                <span className="pull-said">{r.text}</span>
              </li>
            ))}
            {threads.map((t, n) => (
              <li key={`t-${t.comment || n}`} className="pull-thread">
                <button
                  type="button"
                  className="pull-where mono"
                  onClick={() => onOpen(t.path, 'file', t.line || undefined)}
                  title="Open the file there"
                >
                  <bdi>{t.path}</bdi>
                  {t.line ? `:${t.line}` : ''}
                </button>
                {t.comments.map((c, m) => (
                  <span key={m} className="pull-said">
                    <span className="pull-by">{c.by}</span> {c.text}
                  </span>
                ))}
                <ThreadReply workspaceId={workspaceId} thread={t} onDone={onRefresh} toast={toast} />
              </li>
            ))}
          </ul>
          <div className="pull">
            <button
              type="button"
              className="btn btn-sm pull-ask"
              disabled={!tool}
              title={tool ? undefined : noTool}
              onClick={() => onAsk('review')}
            >
              <Icon name="bot" /> Hand {asked === 1 ? 'it' : 'them'} to {tool?.name || 'the tool'}
            </button>
          </div>
        </>
      )}
    </>
  );
}
