import { useEffect, useRef, useState } from 'react';
import { Dialog } from './Dialogs.jsx';
import { call } from './desktop.js';
import { createEditor } from './editor.js';
import { ageOf } from './worklist.js';
import { unsavedIn } from './unsaved.js';
import './git-review.css';

const views = { branches: 'Branches', changes: 'Changes', history: 'History', aside: 'Put aside', checkpoints: 'Checkpoints' };

function Diff({ file }) {
  const host = useRef(null);
  useEffect(() => {
    if (!host.current) return undefined;
    const editor = createEditor({
      parent: host.current,
      path: file.path,
      text: file.after ?? '',
      base: file.before ?? '',
      readOnly: true,
      collapse: true,
    });
    return () => editor.destroy();
  }, [file]);
  if ((file.before === null && file.status !== 'A') || (file.after === null && file.status !== 'D'))
    return <p>Text preview unavailable for this file.</p>;
  return <div className="git-diff" ref={host} />;
}

function Details({ data }) {
  const [index, select] = useState(0);
  const file = data.files[index];
  return (
    <div className="git-detail">
      {data.subject && <h3>{data.subject}</h3>}
      <p className="muted">
        {data.files.length} {data.files.length === 1 ? 'file' : 'files'}
        {data.more ? ' shown · ' + data.more + ' more' : ''}
      </p>
      {file && (
        <>
          <select className="input select" aria-label="File to compare" value={index} onChange={(e) => select(Number(e.target.value))}>
            {data.files.map((f, i) => (
              <option value={i} key={f.path}>
                {f.path}
              </option>
            ))}
          </select>
          <Diff file={file} />
        </>
      )}
    </div>
  );
}

export default function GitReview({ workspace, initial, onClose, onChanged }) {
  const id = workspace.id;
  const [view, setView] = useState(initial);
  const [data, setData] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState(0);
  const [revision, refresh] = useState(0);
  const detailAnchor = useRef(null);
  useEffect(() => {
    if (detail) detailAnchor.current?.scrollIntoView({ block: 'nearest' });
  }, [detail]);
  const [selected, select] = useState('');
  useEffect(() => {
    let live = true;
    setData(null);
    setBusy(true);
    call('git:review', { id, op: view, skip: page * 30, limit: 30 })
      .then((result) => {
        if (live) setData(result);
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [view, id, page, revision]);
  const visit = (next) => {
    if (view === next) return;
    setData(null);
    setView(next);
    setDetail(null);
    setPage(0);
    setError('');
    setNotice('');
    setName('');
    select('');
  };
  const run = async (op, args = {}, success = '', confirm = '') => {
    const dirty = unsavedIn(id);
    if (success && dirty && op !== 'automatic') {
      setError('Save your edits of ' + dirty + ' first.');
      return;
    }
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await call('git:review', { id, op, ...args });
      if (!success) {
        setDetail(result);
        select(args.path || args.key);
        return;
      }
      setNotice(success);
      setName('');
      setDetail(null);
      select('');
      if (op === 'keep' || op === 'discard' || op === 'unstage') {
        setDetail(result);
        select(result.path);
      }
      refresh((n) => n + 1);
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const row = (key, title, sub, op, extra = null) => (
    <div className="git-row" key={key}>
      <button
        className={'git-choice ' + (selected === key ? 'is-on' : '')}
        onClick={() => run(op, op === 'blocks' ? { path: key } : { key })}
      >
        <strong>{title}</strong>
        <span className="muted">{sub}</span>
      </button>
      {extra}
    </div>
  );
  const prompt = { branches: 'New branch name', aside: 'Note about these changes', checkpoints: 'Checkpoint name' }[view];
  const submit = () => {
    if (view === 'branches') run('create', { name }, 'Created and switched to ' + name + '.');
    if (view === 'aside') run('put', { name }, 'Changes put aside.', 'Put all changes aside, including new files?');
    if (view === 'checkpoints') run('capture', { name }, 'Checkpoint saved.');
  };
  const canSwitch = workspace.kind === 'folder' && !workspace.worktree;
  return (
    <Dialog wide label="Git history and changes" onClose={onClose}>
      <div className="row">
        <h2>Git history and changes</h2>
        <span className="grow" />
        <button className="btn btn-sm" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="seg">
        {Object.entries(views)
          .filter(([k]) => canSwitch || k !== 'branches')
          .map(([k, label]) => (
            <button key={k} className={view === k ? 'is-on' : ''} aria-pressed={view === k} disabled={busy} onClick={() => visit(k)}>
              {label}
            </button>
          ))}
      </div>
      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!data && busy && <p>Reading the repository…</p>}
      {data && (
        <fieldset className="git-body" disabled={busy}>
          {prompt && (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <input
                aria-label={prompt}
                placeholder={prompt}
                className="input grow"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <button className="btn btn-primary" disabled={view === 'branches' && !name.trim()}>
                {{ branches: 'Create and switch', aside: 'Put changes aside', checkpoints: 'Save checkpoint' }[view]}
              </button>
            </form>
          )}
          {view === 'branches' && (
            <>
              <p className="muted">Put changes aside or commit them before switching.</p>
              {data.locals.map((b) => (
                <div className="git-row" key={b.name}>
                  <strong>{b.name}</strong>
                  <span className="muted">{b.short}</span>
                  <span className="grow" />
                  {b.current ? (
                    'Current branch'
                  ) : b.elsewhere ? (
                    'Open in another folder'
                  ) : (
                    <button className="btn btn-sm" onClick={() => run('switch', { name: b.name }, 'Switched to ' + b.name + '.')}>
                      Switch
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
          {view === 'history' && (
            <>
              {!data.commits.length && <p>No commits yet.</p>}
              {data.commits.map((c) => row(c.id, c.subject, c.short + ' · ' + c.who + ' · ' + ageOf(c.at), 'commit'))}
              <div className="row">
                <button className="btn btn-sm" disabled={!page} onClick={() => setPage(page - 1)}>
                  Newer
                </button>
                <button className="btn btn-sm" disabled={!data.more} onClick={() => setPage(page + 1)}>
                  Older
                </button>
              </div>
            </>
          )}
          {view === 'aside' && (
            <>
              <p className="muted">Bring changes back into this branch. A copy stays in the list.</p>
              {!data.length && <p>Nothing put aside yet.</p>}
              {data.map((s) =>
                row(
                  s.id,
                  s.note || s.branch || 'Saved changes',
                  s.files + ' files · ' + ageOf(s.at),
                  'inspect',
                  <button className="btn btn-sm" onClick={() => run('bring', { key: s.id }, 'Changes brought back.')}>
                    Bring back
                  </button>,
                ),
              )}
            </>
          )}
          {view === 'checkpoints' && (
            <>
              <label className="row">
                <input
                  type="checkbox"
                  checked={data.automatic}
                  onChange={(e) => run('automatic', { key: e.target.checked }, 'Checkpoint preference saved.')}
                />{' '}
                Save before each chat message in this folder
              </label>
              <p className="muted">
                Local checkpoints include tracked files and new files up to 10 MB. Ignored files and nested repositories stay out. Select a
                checkpoint to compare it with your files now.
              </p>
              {data.snapshots.map((s) =>
                row(
                  s.commit,
                  s.words || 'Checkpoint',
                  ageOf(s.at) + ' · ' + s.changed + ' changed' + (s.skipped.length || s.nested.length ? ' · some files excluded' : ''),
                  'compare',
                  <button
                    className="btn btn-sm"
                    disabled={!s.changed}
                    onClick={() =>
                      run(
                        'restore',
                        { key: s.commit },
                        'Restored. To undo, restore the checkpoint named Before the restore.',
                        'Restore the files of this branch to this point? Later files will be removed. A checkpoint of your current files will be saved first. Staged changes stay staged.',
                      )
                    }
                  >
                    Restore to here
                  </button>,
                ),
              )}
            </>
          )}
          {view === 'changes' && (
            <>
              <p className="muted">Choose Keep to stage a block of lines in Git or Discard to remove those edits.</p>
              {data.undo && (
                <button className="btn btn-sm" onClick={() => run('undo', { path: data.undo.path }, 'Discard undone.')}>
                  Undo discard in {data.undo.path}
                </button>
              )}
              {!data.files.length && <p>No changes to review.</p>}
              {data.files.map((f) => row(f.path, f.path, 'Review changes', 'blocks'))}
              {detail && (
                <div ref={detailAnchor} className="git-detail">
                  <h3>{detail.path}</h3>
                  {detail.kept > 0 && (
                    <button className="btn btn-sm" onClick={() => run('unstage', { path: detail.path }, 'File unstaged.')}>
                      Unstage this file
                    </button>
                  )}
                  {!detail.hunks.length && (
                    <p>No unstaged text blocks. New, removed and binary files are reviewed as whole files in the file pane.</p>
                  )}
                  {detail.hunks.map((h) => (
                    <div key={h.id}>
                      <pre className="git-patch">
                        {h.text.split('\n').map((line, i) => (
                          <span key={i} className={line.startsWith('+') ? 'git-added' : line.startsWith('-') ? 'git-removed' : ''}>
                            {line}
                            {'\n'}
                          </span>
                        ))}
                      </pre>
                      <div className="row">
                        <button className="btn btn-sm" onClick={() => run('keep', { path: detail.path, block: h.id }, 'Block staged.')}>
                          Keep
                        </button>
                        <button
                          className="btn btn-sm btn-danger"
                          onClick={() =>
                            run('discard', { path: detail.path, block: h.id }, 'Block discarded.', 'Discard this block of changed lines?')
                          }
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {view !== 'changes' && detail && (
            <div ref={detailAnchor}>
              <Details key={selected} data={detail} />
            </div>
          )}
        </fieldset>
      )}
    </Dialog>
  );
}
