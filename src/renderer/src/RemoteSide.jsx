/**
 * RemoteSide.jsx — beside the terminals of a folder on another computer: which coding tools are there, and what
 * changed in the folder, as git there says it. Everything here is read through the person's own ssh, asked without
 * stopping for a password; nothing is written on the other computer from this panel.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';

const LETTER = { M: 'Changed', A: 'Added', D: 'Removed', R: 'Renamed', C: 'Copied', U: 'In conflict', '?': 'New' };

/** One line of a change, by what its first letter says. */
const kindOf = (line) =>
  line.startsWith('@@')
    ? 'hunk'
    : line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ') || line.startsWith('index ')
      ? 'meta'
      : line.startsWith('+')
        ? 'add'
        : line.startsWith('-')
          ? 'del'
          : 'same';

function RemoteChange({ workspaceId, host, file, onClose }) {
  const [shown, setShown] = useState(null);
  const [failed, setFailed] = useState(null);
  useEffect(() => {
    let live = true;
    call('remote:diff', workspaceId, file.path)
      .then((got) => live && setShown(got))
      .catch((err) => live && setFailed(err.message));
    return () => {
      live = false;
    };
  }, [workspaceId, file.path]);
  const lines = shown?.text ? shown.text.replace(/\n$/, '').split('\n') : [];
  return (
    <Dialog label="The change of a file there" wide onClose={onClose}>
      <h2>
        <bdi>{file.path}</bdi>
      </h2>
      <p className="muted">
        {LETTER[file.status] || 'Changed'} on {host}, since its last commit. Read through your own ssh; to change it, work in a terminal
        there.
      </p>
      {failed ? (
        <p className="warn">{failed}</p>
      ) : !shown ? (
        <p className="muted">
          <Icon name="loader-circle" className="spin" /> Asking {host}…
        </p>
      ) : lines.length === 0 ? (
        <p className="muted">Git there shows no text for this change (a picture, or a file that is the same again).</p>
      ) : (
        <pre className="remote-diff" aria-label="The change">
          {lines.map((line, n) => (
            // the lines of one answer never move: their place is their name
            <span key={n} className={`rd rd-${kindOf(line)}`}>
              {line || ' '}
              {'\n'}
            </span>
          ))}
        </pre>
      )}
      {shown?.cut && <p className="muted">The change is long: only its beginning is shown.</p>}
      <div className="row end">
        <button type="button" className="btn" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}

/**
 * A port of the other computer, brought here: the site a tool started there is opened in the preview of this
 * computer. ssh carries it, in a terminal of its own; closing that terminal ends it.
 */
function PortsThere({ workspace, host, brought, asked, onStarted, toast }) {
  const [port, setPort] = useState('');
  const [busy, setBusy] = useState(false);
  // the ports the programs of the folder listen on, there: asked when the folder is shown, then every so often
  const [there, setThere] = useState([]);
  useEffect(() => {
    let over = false;
    const look = () =>
      call('remote:ports', workspace.id)
        .then((got) => !over && setThere(got.ports))
        .catch(() => !over && setThere([])); // (why the computer does not answer is said by the list of changes above)
    look();
    const again = setInterval(look, 15000);
    return () => {
      over = true;
      clearInterval(again);
    };
  }, [workspace.id, asked]); // (and whenever the person looks again at what changed there)
  const start = async (wanted) => {
    setBusy(true);
    try {
      onStarted(await call('remote:forward', { id: workspace.id, port: Number(wanted), cols: 110, rows: 32 }));
      setPort('');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  const bring = (event) => {
    event.preventDefault();
    return start(port);
  };
  const waiting = there.filter((p) => !brought.some((t) => t.forward.port === p.port));
  return (
    <>
      <h3 className="side-title">Ports of {host}, here</h3>
      {brought.length > 0 && (
        <ul className="list ports" aria-label="Ports brought here">
          {brought.map((t) => (
            <li key={t.id} className="port-row">
              <button
                type="button"
                className="port-open"
                title="Open it in the preview"
                onClick={() => call('remote:forward-open', { id: workspace.id, terminal: t.id }).catch((err) => toast(err.message))}
              >
                <span className="mono">localhost:{t.forward.local}</span>
                <span className="muted">port {t.forward.port} there</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {waiting.length > 0 && (
        <ul className="list ports" aria-label="Ports that listen there">
          {waiting.map((p) => (
            <li key={p.port} className="port-row">
              <span className="port-there">
                <span className="mono">port {p.port}</span>
                <span className="muted">{p.command}</span>
              </span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={`Bring port ${p.port} here`}
                disabled={busy}
                onClick={() => start(p.port)}
              >
                Bring it here
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="port-bring" onSubmit={bring}>
        <input
          className="input"
          aria-label="A port of that computer"
          inputMode="numeric"
          placeholder="A port there"
          value={port}
          onChange={(e) => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))}
        />
        <button type="submit" className="btn btn-sm" disabled={busy || !port}>
          Bring it here
        </button>
      </form>
      <p className="muted">
        A site a tool starts there is reached here through your own ssh, in a terminal of its own: close that terminal to end it.
      </p>
    </>
  );
}

/**
 * The files of the folder there: one is found by a part of its name, or by words it holds, and opened in the editor,
 * read and saved through ssh.
 */
function FilesThere({ workspace, host, asked, onOpen }) {
  const [all, setAll] = useState(null);
  const [filter, setFilter] = useState('');
  const [lines, setLines] = useState(null); // the lines there that hold the words (null: not asked, or asking)
  const [linesFailed, setLinesFailed] = useState(null);
  // the words are looked for there a moment after the person stops typing: each look is one ssh
  useEffect(() => {
    const words = filter.trim();
    setLines(null);
    setLinesFailed(null);
    if (words.length < 3) return undefined;
    let over = false;
    const timer = setTimeout(() => {
      call('file:search', { id: workspace.id, query: words })
        .then((got) => !over && setLines(got))
        .catch((err) => !over && (setLines([]), setLinesFailed(err.message)));
    }, 500);
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [filter, workspace.id, asked]);
  useEffect(() => {
    let over = false;
    call('file:list', workspace.id)
      .then((got) => !over && setAll(got))
      .catch(() => !over && setAll([])); // (why the computer does not answer is said by the list of changes above)
    return () => {
      over = true;
    };
  }, [workspace.id, asked]);
  const wanted = filter.trim().toLowerCase();
  const found = wanted && all ? all.filter((name) => name.toLowerCase().includes(wanted)) : [];
  return (
    <>
      <h3 className="side-title">Files there</h3>
      <input
        className="input side-filter"
        aria-label="Find a file there"
        placeholder={
          all
            ? `A name or words, in ${all.length >= 5000 ? 'the first 5000' : all.length} ${all.length === 1 ? 'file' : 'files'}`
            : `Asking ${host}…`
        }
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {wanted && (
        <ul className="list files remote-files" aria-label="Files there">
          {found.slice(0, 30).map((name) => (
            <li key={name}>
              <button type="button" className="file" title={name} onClick={() => onOpen(name)}>
                <span className="file-path">
                  <bdi>{name}</bdi>
                </span>
              </button>
            </li>
          ))}
          {found.length === 0 && <li className="muted">No file there has that in its name.</li>}
        </ul>
      )}
      {found.length > 30 && <p className="muted">The first 30 of {found.length}: type more of the name.</p>}
      {filter.trim().length >= 3 && (
        <>
          <h3 className="side-title">Lines with these words</h3>
          {linesFailed ? (
            <p className="muted">{linesFailed}</p>
          ) : lines === null ? (
            <p className="muted">Asking {host}…</p>
          ) : lines.length === 0 ? (
            <p className="muted">No line there holds that.</p>
          ) : (
            <ul className="list files remote-files" aria-label="Lines found there">
              {lines.slice(0, 60).map((l) => (
                <li key={`${l.path}:${l.line}`}>
                  <button
                    type="button"
                    className="file hit"
                    title={`${l.path}, line ${l.line}`}
                    onClick={() => onOpen(l.path, 'file', l.line)}
                  >
                    <span className="hit-where">
                      <bdi>{l.path}</bdi>:{l.line}
                    </span>
                    <span className="hit-text">{l.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {lines && lines.length > 60 && <p className="muted">The first 60 of {lines.length} lines: write more words.</p>}
        </>
      )}
    </>
  );
}

/**
 * @param {{ workspace: object, remote: { host: string, dir: string }, agents: { name: string }[], busy: number,
 *   brought?: any[], onStarted: (terminal: any) => void, onChanged: () => void, toast: (words: string) => void }} props
 *   `busy`: how many tools work there now; `brought`: the terminals that bring a port of that computer here
 */
export default function RemoteSide({ workspace, remote, agents, busy, brought = [], onStarted, onChanged, onOpen, toast }) {
  const [read, setRead] = useState(null);
  const [failed, setFailed] = useState(null);
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(null);
  const turn = useRef(0);

  const look = useCallback(() => {
    const mine = ++turn.current;
    setAsking(true);
    return call('remote:changes', workspace.id)
      .then((got) => {
        if (mine !== turn.current) return;
        setRead(got);
        setFailed(null);
      })
      .catch((err) => mine === turn.current && setFailed(err.message))
      .finally(() => mine === turn.current && setAsking(false));
  }, [workspace.id]);

  // when the folder comes to the front, and each time a tool there starts or stops working
  useEffect(() => {
    setRead(null);
    setFailed(null);
  }, [workspace.id]);
  useEffect(() => {
    look();
  }, [look, busy]);

  const [asked, setAsked] = useState(0); // how often the person looked again: the ports there are asked anew too
  const again = () => {
    look();
    setAsked((n) => n + 1);
    call('remote:look', workspace.id)
      .then(() => onChanged())
      .catch((err) => toast(err.message));
  };

  return (
    <aside className="ws-side remote-side" aria-label="On another computer">
      <div className="remote-head">
        <h3 className="side-title">On {remote.host}</h3>
        <button type="button" className="icon-btn" aria-label="Look again" title="Look again" onClick={again} disabled={asking}>
          <Icon name="refresh-cw" className={asking ? 'spin' : ''} />
        </button>
      </div>
      <p className="muted">
        This folder is on another computer. Its terminals and coding tools run there, through your own ssh; a tool&apos;s state is read from
        its screen.
      </p>
      <p className="muted">
        {agents.length > 0 ? `Coding tools found there: ${agents.map((a) => a.name).join(', ')}.` : 'No coding tool was found there.'}
      </p>

      <h3 className="side-title">What changed there</h3>
      {failed ? (
        <p className="muted">{failed}</p>
      ) : !read ? (
        <p className="muted">Asking {remote.host}…</p>
      ) : !read.repo ? (
        <p className="muted">That folder is not a git repository, so there is no list of changes.</p>
      ) : (
        <>
          {(read.ahead > 0 || read.behind > 0) && (
            <p className="muted">
              {[
                read.ahead > 0 && `${read.ahead} ${read.ahead === 1 ? 'commit' : 'commits'} not pushed`,
                read.behind > 0 && `${read.behind} to get`,
              ]
                .filter(Boolean)
                .join(', ')}
              .
            </p>
          )}
          {read.files.length === 0 ? (
            <p className="muted">Nothing changed since the last commit.</p>
          ) : (
            <ul className="list files remote-files" aria-label="What changed there">
              {read.files.map((f) => (
                <li key={f.path}>
                  <button
                    type="button"
                    className="file"
                    onClick={() => setOpen(f)}
                    disabled={!f.shown}
                    title={f.shown ? f.path : `${f.path} (its name cannot be asked for from here)`}
                  >
                    <span className={`file-st st-${f.status === '?' ? 'A' : f.status}`}>{f.status === '?' ? 'A' : f.status}</span>
                    <span className="file-path">
                      <bdi>{f.path}</bdi>
                    </span>
                    <span className="sr">{LETTER[f.status] || 'Changed'}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {read.more && <p className="muted">Only the first {read.files.length} are listed.</p>}
        </>
      )}
      <p className="muted">Commit and push in a terminal there, or ask the coding tool to.</p>
      <FilesThere workspace={workspace} host={remote.host} asked={asked} onOpen={onOpen} />
      <PortsThere workspace={workspace} host={remote.host} brought={brought} asked={asked} onStarted={onStarted} toast={toast} />
      {open && <RemoteChange workspaceId={workspace.id} host={remote.host} file={open} onClose={() => setOpen(null)} />}
    </aside>
  );
}
