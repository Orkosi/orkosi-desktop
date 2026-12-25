/**
 * Customize.jsx — the person's own setup of their coding tool, in Settings (main/customize.js): for the folder in
 * front and for their account on this computer, what shapes how the tool works, each with where it comes from and
 * the file that holds it. The instruction files, the commands and the skills open in the app's own editor
 * (CustomizeEditor.jsx); the hooks, the servers and the permissions are read only, with the settings file one press
 * away. What Orkosi itself hands the tool for a task is marked as Orkosi's: that is the kit (Kit.jsx), not this.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import CustomizeEditor from './CustomizeEditor.jsx';
import { eventWords, modeWords, codexWords } from './customize-words.js';
import './customize.css';

const FROM = {
  project: 'This folder',
  yours: 'Every folder of yours',
  'yours, for this folder': 'You, in this folder',
  orkosi: 'Orkosi, for a task',
};

/** Where a thing comes from, as a small mark. */
function From({ from }) {
  return <span className={`chip ${from === 'orkosi' ? 'chip-ok' : ''}`}>{FROM[from] || from}</span>;
}

/** @param {{ folder: string|null, toast: (words: string, kind?: string) => void, onBack: () => void }} props
 *   `folder`: the folder in front in the work on this computer, when there is one */
export default function Customize({ folder, toast, onBack }) {
  const [folders, setFolders] = useState(null); // the folders on this computer, the one in front first
  const [folderId, setFolderId] = useState(folder || null);
  useEffect(() => {
    call('ws:list')
      .then((all) => {
        const here = all.filter((w) => !w.remote);
        setFolders(here);
        setFolderId((was) => (was && here.some((w) => w.id === was) ? was : here[0]?.id || null));
      })
      .catch(() => setFolders([]));
  }, []);
  const [tool, setTool] = useState(null);
  const [setup, setSetup] = useState(null);
  const [failed, setFailed] = useState(null);
  const [editing, setEditing] = useState(null); // { file, readOnly }
  const [newName, setNewName] = useState('');
  const [newFrom, setNewFrom] = useState('project');
  const [busy, setBusy] = useState(false);
  const read = useCallback(() => {
    if (!folderId) return;
    call('customize:read', { id: folderId, tool })
      .then((now) => (setSetup(now), setFailed(null)))
      .catch((err) => setFailed(err.message));
  }, [folderId, tool]);
  useEffect(read, [read]);

  const open = (file, readOnly = false) => setEditing({ file, readOnly });
  const closeEditor = () => (setEditing(null), read());
  const create = async (file) => {
    setBusy(true);
    try {
      await call('customize:file-create', { id: folderId, file, tool: setup?.tool.id });
      toast('Made, with a few lines to start from.', 'ok');
      open(file);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  const newCommand = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const made = await call('customize:new-command', { id: folderId, name: newName, from: newFrom, tool: setup?.tool.id });
      setNewName('');
      toast('Made, from the template.', 'ok');
      open(made.file);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  const reveal = (file) => call('customize:reveal', { id: folderId, file }).catch((err) => toast(err.message));

  if (folders && !folders.length)
    return (
      <div className="card">
        <Head onBack={onBack} />
        <p className="muted">Open a folder in Build first: the setup is read for the folder in front and for your account.</p>
      </div>
    );
  const name = setup?.tool.name || 'the coding tool';
  return (
    <>
      <div className="card">
        <Head onBack={onBack} />
        <p className="muted">
          What shapes how {name} works: in the folder in front, and for your account in every folder of this computer. Read from the
          tool&apos;s own files, which open here in the app&apos;s editor. This is your own setup. What Orkosi hands the tool for a task
          (its connection to Orkosi, the hooks that tell this app what the tool is doing) is marked as Orkosi&apos;s; the kit of a task is
          under &ldquo;Skills and servers of the coding tools&rdquo; in the folder&apos;s menu.
        </p>
        <div className="row customize-pick">
          <label className="row">
            <span className="muted">Folder</span>
            <select
              className="input select select-sm"
              aria-label="Folder"
              value={folderId || ''}
              onChange={(e) => setFolderId(e.target.value)}
            >
              {(folders || []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.title}
                </option>
              ))}
            </select>
          </label>
          {setup && (
            <label className="row">
              <span className="muted">Tool</span>
              <select
                className="input select select-sm"
                aria-label="Coding tool"
                value={setup.tool.id}
                onChange={(e) => setTool(e.target.value)}
              >
                {setup.tools.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.installed ? '' : ' (not installed)'}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {failed && <p className="muted">{failed}</p>}
        {!setup && !failed && <p className="muted">Reading…</p>}
      </div>

      {setup && (
        <>
          <div className="card" aria-label="Rules">
            <h2>Rules</h2>
            <p className="muted">
              The instruction files {name} reads before any work: what to keep to, what never to touch. One for this folder, one of yours
              for every folder.
            </p>
            <ul className="tools customize-list">
              {setup.rules.map((r) => (
                <li key={r.file} className="tool customize-row">
                  <Icon name={r.exists ? 'file-diff' : 'plus'} />
                  <span className="tool-name">
                    <strong className="mono">{r.folder ? `rules/${r.name}` : r.name}</strong>
                    <span className="muted">
                      {r.exists ? (r.lines === null ? 'A long file' : r.lines === 1 ? '1 line' : `${r.lines} lines`) : 'Not there yet'}
                    </span>
                  </span>
                  <From from={r.from} />
                  {r.exists ? (
                    <>
                      <button type="button" className="btn btn-sm" onClick={() => open(r.file)}>
                        <Icon name="pencil" /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        aria-label={`Show ${r.name} in the file manager`}
                        onClick={() => reveal(r.file)}
                      >
                        <Icon name="folder-open" />
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => create(r.file)}>
                      <Icon name="plus" /> Create it
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {(setup.commands.length > 0 || setup.skills.length > 0 || setup.tool.id === 'claude') && (
            <div className="card" aria-label="Commands and skills">
              <h2>Commands and skills</h2>
              <p className="muted">
                A command is a message you send with a slash and its name; a skill is a folder of know-how the tool picks up when it fits.
              </p>
              {setup.commands.length + setup.skills.length === 0 && <p className="muted">None yet.</p>}
              <ul className="tools customize-list">
                {setup.commands.map((c) => (
                  <li key={c.file} className="tool customize-row">
                    <Icon name="terminal" />
                    <span className="tool-name">
                      <strong className="mono">/{c.name}</strong>
                      <span className="muted">{c.about || 'No description yet'}</span>
                    </span>
                    <From from={c.from} />
                    <button type="button" className="btn btn-sm" onClick={() => open(c.file)}>
                      <Icon name="pencil" /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      aria-label={`Show ${c.name} in the file manager`}
                      onClick={() => reveal(c.file)}
                    >
                      <Icon name="folder-open" />
                    </button>
                  </li>
                ))}
                {setup.skills.map((s) => (
                  <li key={`${s.from}:${s.name}`} className="tool customize-row">
                    <Icon name="brain" />
                    <span className="tool-name">
                      <strong className="mono">{s.name}</strong>
                      <span className="muted">{s.about || 'A skill'}</span>
                    </span>
                    <From from={s.from} />
                    {s.file && (
                      <>
                        <button type="button" className="btn btn-sm" onClick={() => open(s.file)}>
                          <Icon name="pencil" /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          aria-label={`Show ${s.name} in the file manager`}
                          onClick={() => reveal(s.file)}
                        >
                          <Icon name="folder-open" />
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              {setup.tool.id === 'claude' && (
                <form className="row customize-new" onSubmit={newCommand} aria-label="New command">
                  <input
                    className="input mono"
                    aria-label="Name of the new command"
                    placeholder="name-of-the-command"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                  <select
                    className="input select select-sm"
                    aria-label="For whom"
                    value={newFrom}
                    onChange={(e) => setNewFrom(e.target.value)}
                  >
                    <option value="project">For this folder</option>
                    <option value="yours">For you, in every folder</option>
                  </select>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !newName.trim()}>
                    <Icon name="plus" /> New command
                  </button>
                </form>
              )}
            </div>
          )}

          {setup.hooks.length > 0 && (
            <div className="card" aria-label="Hooks">
              <h2>Hooks</h2>
              <p className="muted">
                What runs at the moments of a session. Changed in the settings file, which opens here; the ones Orkosi adds for a task are
                marked and live in no file of yours.
              </p>
              <ul className="tools customize-list">
                {setup.hooks.map((h, n) => (
                  <li key={`${h.from}:${h.event}:${n}`} className="tool customize-row">
                    <Icon name={h.orkosi ? 'hammer' : 'play'} />
                    <span className="tool-name">
                      <strong>
                        {eventWords(h.event)}
                        {h.matcher && h.matcher !== '*' ? <span className="muted"> · {h.matcher}</span> : ''}
                      </strong>
                      <span className="muted mono customize-command">{h.command}</span>
                    </span>
                    <From from={h.from} />
                    {h.file && (
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => open(h.file)}>
                        Open the settings file
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {setup.servers.length > 0 && (
            <div className="card" aria-label="Servers">
              <h2>Servers</h2>
              <p className="muted">
                The servers (MCP) {name} is connected to: by name and how each is reached, never by its keys. A key or a token is said to be
                set, never shown. Changed in the tool itself.
              </p>
              <ul className="tools customize-list">
                {setup.servers.map((s) => (
                  <li key={`${s.from}:${s.name}`} className="tool customize-row">
                    <Icon name={s.orkosi ? 'hammer' : 'plug'} />
                    <span className="tool-name">
                      <strong className="mono">{s.name}</strong>
                      <span className="muted">
                        {s.how}
                        {s.set > 0 ? ` · ${s.set === 1 ? 'a key or value is set, hidden' : `${s.set} keys or values set, hidden`}` : ''}
                      </span>
                    </span>
                    <From from={s.from} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {setup.permissions.length > 0 && (
            <div className="card" aria-label="Permissions">
              <h2>Permissions</h2>
              <p className="muted">
                What {name} may do without asking, what it must ask about and what is refused, from its settings files.
              </p>
              {setup.permissions.map((p) => (
                <div key={`${p.from}:${p.file}`} className="customize-perms">
                  <div className="row between">
                    <strong>{FROM[p.from] || p.from}</strong>
                    {p.tool === 'Claude Code' ? (
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => open(p.file)}>
                        Open the settings file
                      </button>
                    ) : (
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => reveal(p.file)}>
                        <Icon name="folder-open" /> Show the settings file
                      </button>
                    )}
                  </div>
                  {p.tool === 'Codex' ? (
                    <ul className="customize-rules">
                      {p.mode && <li>Approval: {codexWords(p.mode)}</li>}
                      {p.sandbox && <li>Sandbox: {codexWords(p.sandbox)}</li>}
                      {p.trusted !== null && <li>{p.trusted ? 'This folder is trusted.' : 'This folder is not trusted.'}</li>}
                    </ul>
                  ) : (
                    <>
                      {p.mode && <p>{modeWords(p.mode)}</p>}
                      <Rules title="Allowed without asking" list={p.allow} />
                      <Rules title="Asked about" list={p.ask} />
                      <Rules title="Refused" list={p.deny} />
                      <Rules title="Other folders it may reach" list={p.folders} />
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
          {setup.tool.id !== 'claude' && setup.tool.id !== 'codex' && (
            <p className="muted center">What else shapes {name} (its hooks, servers and permissions) is set in the tool itself.</p>
          )}
        </>
      )}
      {editing && (
        <CustomizeEditor folderId={folderId} file={editing.file} readOnly={editing.readOnly} onClose={closeEditor} toast={toast} />
      )}
    </>
  );
}

function Head({ onBack }) {
  return (
    <div className="row customize-head">
      <button type="button" className="btn btn-sm btn-ghost" onClick={onBack}>
        <Icon name="arrow-left" /> Settings
      </button>
      <h2>Your coding tool’s setup</h2>
    </div>
  );
}

function Rules({ title, list }) {
  if (!list?.length) return null;
  return (
    <div className="customize-rules-block">
      <h3 className="customize-rules-title">{title}</h3>
      <ul className="customize-rules mono">
        {list.map((r, n) => (
          <li key={`${r}-${n}`}>{r}</li>
        ))}
      </ul>
    </div>
  );
}
