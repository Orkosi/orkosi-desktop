/**
 * Commands.jsx — the command lines a person runs again and again in a project (main/commands.js): kept by name,
 * run in a terminal of the folder with one press, beside the scripts the project itself names.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';

/**
 * @param {{ workspace: any, onClose: () => void, onRun: (run: { id?: string, script?: string }) => void,
 *   toast: (words: string, kind?: string) => void }} props
 */
export default function Commands({ workspace, onClose, onRun, toast }) {
  const [list, setList] = useState(null); // { saved, scripts }
  const [name, setName] = useState('');
  const [line, setLine] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      call('cmd:list', workspace.id)
        .then(setList)
        .catch(() => setList({ saved: [], scripts: [] })),
    [workspace.id],
  );
  useEffect(() => {
    load();
  }, [load]);

  const add = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await call('cmd:add', { workspaceId: workspace.id, name, line });
      setName('');
      setLine('');
      await load();
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = (id) =>
    call('cmd:remove', { workspaceId: workspace.id, id })
      .then(load)
      .catch((err) => toast(err.message));

  const row = (command, run, more = null) => (
    <li key={command.id || command.name} className="command">
      <span className="command-text">
        <strong>{command.name}</strong>
        <span className="mono muted">{command.line}</span>
      </span>
      {more}
      <button type="button" className="btn btn-sm" aria-label={`Run ${command.name}`} onClick={() => onRun(run)}>
        <Icon name="play" /> Run
      </button>
    </li>
  );
  return (
    <Dialog label="Commands" onClose={onClose}>
      <h2>Commands of this project</h2>
      <p className="muted">
        A command runs in a new terminal of this folder, typed as you would type it. The ones you keep are the same in every branch folder
        of the project.
      </p>
      {list === null ? (
        <p className="muted">Reading…</p>
      ) : (
        <div className="commands">
          {list.saved.length > 0 && (
            <ul className="list" aria-label="Kept commands">
              {list.saved.map((c) =>
                row(
                  c,
                  { id: c.id },
                  <button type="button" className="icon-btn" aria-label={`Remove ${c.name}`} title="Remove" onClick={() => remove(c.id)}>
                    <Icon name="trash-2" />
                  </button>,
                ),
              )}
            </ul>
          )}
          {list.scripts.length > 0 && (
            <>
              <h3 className="side-title">The project’s own scripts</h3>
              <ul className="list" aria-label="Scripts of the project">
                {list.scripts.map((c) => row(c, { script: c.name }))}
              </ul>
            </>
          )}
          {list.saved.length === 0 && list.scripts.length === 0 && <p className="muted">No command is kept for this project yet.</p>}
        </div>
      )}
      <form className="command-form" onSubmit={add}>
        <input
          className="input"
          placeholder="Name"
          aria-label="Name of the command"
          maxLength={40}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <input
          className="input mono"
          placeholder="The command, as you type it"
          aria-label="The command"
          maxLength={500}
          value={line}
          onChange={(event) => setLine(event.target.value)}
        />
        <button type="submit" className="btn" disabled={busy || !name.trim() || !line.trim()}>
          <Icon name="plus" /> Keep
        </button>
      </form>
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
