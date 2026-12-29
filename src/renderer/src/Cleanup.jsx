/**
 * Cleanup.jsx — the folders this app made whose work is finished, removed together. Each says why it is finished;
 * the person leaves ticked the ones that go. A folder goes, never its branch: the commits stay in the repository.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';

/** @param {{ onClose: () => void, onRemoved: (ids: string[]) => void, toast: (words: string, kind?: string) => void }} props */
export default function Cleanup({ workspaces, onClose, onRemoved, toast }) {
  const [found, setFound] = useState(null);
  const [chosen, setChosen] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState([]);
  const [failed, setFailed] = useState('');

  const look = useCallback(
    () =>
      call('cleanup:look')
        .then((got) => {
          got.folders = got.folders.filter((f) => workspaces.some((w) => w.id === f.id));
          setFound(got);
          setChosen(new Set(got.folders.filter((f) => f.chosen && !f.script).map((f) => f.id)));
          setFailed('');
        })
        .catch((err) => setFailed(err.message)),
    [workspaces],
  );
  useEffect(() => {
    look();
  }, [look]);

  const turn = (id) =>
    setChosen((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const remove = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const got = await call('cleanup:remove', { ids: [...chosen] });
      setKept(got.kept);
      if (got.removed.length) {
        toast(
          `${got.removed.length} ${got.removed.length === 1 ? 'folder was' : 'folders were'} removed. Their branches are still in the repository.`,
          'ok',
        );
        onRemoved(got.removed);
      }
      if (!got.kept.length) return onClose();
      await look();
    } catch (err) {
      setFailed(err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const folders = found?.folders || [];
  const whyKept = (id) => kept.find((k) => k.id === id)?.why || null;
  return (
    <Dialog label="Clean up finished folders" size="mid" onClose={() => !busy && onClose()} onSubmit={remove}>
      <h2>Clean up finished folders</h2>
      <p className="muted">
        The folders this app made whose work is finished, with nothing uncommitted and no terminal running in them. A folder goes, its
        branch stays in the repository.
      </p>
      {failed ? (
        <p className="warn">{failed}</p>
      ) : !found ? (
        <p className="muted">
          <Icon name="loader-circle" className="spin" /> Looking at each folder…
        </p>
      ) : folders.length === 0 ? (
        <p className="muted">No folder is finished: each still has work in it, a terminal running, or a task that is not shipped yet.</p>
      ) : (
        <ul className="list cleanup" aria-label="Finished folders">
          {folders.map((f) => (
            <li key={f.id}>
              <label className={`cleanup-row ${f.script ? 'is-off' : ''}`}>
                <input type="checkbox" checked={chosen.has(f.id)} onChange={() => turn(f.id)} disabled={busy || f.script} />
                <span className="ws-text">
                  <span className="task-title">{f.title}</span>
                  <span className="task-meta">
                    {f.words}
                    {f.script ? '. Its project has a clean-up script: remove it from its own menu, where the script is shown' : ''}
                  </span>
                  {f.ignored?.length > 0 && (
                    <span className="task-meta">
                      Goes with it, being in no commit (git ignores it): <bdi>{f.ignored.join(', ')}</bdi>
                      {f.ignoredMore > 0 ? ` and ${f.ignoredMore} more` : ''}
                    </span>
                  )}
                  {whyKept(f.id) && <span className="task-meta warn">{whyKept(f.id)}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {found?.partial && <p className="muted">There are many folders: not every one was looked at. Open this again after removing some.</p>}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
          Close
        </button>
        <button type="submit" className="btn btn-danger" disabled={busy || chosen.size === 0}>
          <Icon name={busy ? 'loader-circle' : 'trash-2'} className={busy ? 'spin' : ''} />{' '}
          {chosen.size === 1 ? 'Remove 1 folder' : `Remove ${chosen.size} folders`}
        </button>
      </div>
    </Dialog>
  );
}
