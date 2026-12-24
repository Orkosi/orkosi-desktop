/**
 * Kit.jsx — what the coding tools have to work with in a folder (main/kit.js): the skills they were given and the
 * servers they may call, each with where it comes from. Read from the tools' own files. A server of Claude Code
 * that belongs to the folder is added or taken away here, by Claude Code's own command (main/kit-change.js); the
 * app writes none of the tools' settings itself.
 */
import { useEffect, useRef, useState } from 'react';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';

const FROM = { project: 'This project', yours: 'Yours, in every folder', 'yours, for this folder': 'Yours, for this folder' };

/** @param {{ workspace: { id: string, title: string }, onClose: () => void, toast: (words: string) => void }} props */
export default function Kit({ workspace, onClose, toast }) {
  const [kit, setKit] = useState(null);
  // (read once, when the window opens: what to do when it cannot be read is kept beside, so it never starts a second read)
  const failed = useRef(null);
  failed.current = (err) => {
    toast(err.message);
    onClose();
  };
  useEffect(() => {
    call('ws:kit', workspace.id)
      .then(setKit)
      .catch((err) => failed.current(err));
  }, [workspace.id]);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [from, setFrom] = useState('yours, for this folder');
  const change = (channel, input, done) => {
    setBusy(true);
    return call(channel, { id: workspace.id, ...input })
      .then((now) => {
        setKit(now.kit);
        toast(done, 'ok'); // (the tool's own last words name a file of its settings: the list above shows what changed)
        return true;
      })
      .catch((err) => (toast(err.message), false))
      .finally(() => setBusy(false));
  };
  const add = async (event) => {
    event.preventDefault();
    if (await change('kit:add-server', { name: name.trim(), target, from }, 'Added.')) {
      setName('');
      setTarget('');
    }
  };
  const remove = (s) => {
    const where = s.from === 'project' ? 'this project (everyone who works on it loses it)' : 'your list for this folder';
    if (window.confirm(`Take the server ${s.name} away from ${where}?`))
      change('kit:remove-server', { name: s.name, from: s.from }, 'Taken away.');
  };
  const mine = (s) => s.tool === 'Claude Code' && (s.from === 'project' || s.from === 'yours, for this folder');
  return (
    <Dialog label="Skills and servers of the coding tools" size="mid" onClose={onClose}>
      <h2>Skills and servers of the coding tools</h2>
      <p className="muted">
        What Claude Code and Codex have to work with in this folder, read from their own files on this computer. A server is shown by its
        name and how it is reached, never by its arguments or its keys. A server of Claude Code for this folder is added or taken away
        below, by Claude Code&apos;s own command; anything else is changed in the tool itself.
      </p>
      {!kit ? (
        <p className="muted">Reading…</p>
      ) : (
        <>
          <h3 className="side-title">Skills ({kit.skills.length})</h3>
          {kit.skills.length === 0 ? (
            <p className="muted">No skill was found for this folder.</p>
          ) : (
            <table className="usage-table" aria-label="Skills">
              <thead>
                <tr>
                  <th>Skill</th>
                  <th>Tool</th>
                  <th>From</th>
                  <th>What it says of itself</th>
                </tr>
              </thead>
              <tbody>
                {kit.skills.map((s, n) => (
                  <tr key={`${s.tool}:${s.from}:${s.name}:${n}`}>
                    <td className="mono">{s.name}</td>
                    <td>{s.tool}</td>
                    <td>{FROM[s.from] || s.from}</td>
                    <td className="muted">{s.about || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h3 className="side-title">Servers ({kit.servers.length})</h3>
          {kit.servers.length === 0 ? (
            <p className="muted">No server was found for this folder.</p>
          ) : (
            <table className="usage-table" aria-label="Servers">
              <thead>
                <tr>
                  <th>Server</th>
                  <th>Tool</th>
                  <th>From</th>
                  <th>Reached as</th>
                  <th aria-label="Take away" />
                </tr>
              </thead>
              <tbody>
                {kit.servers.map((s) => (
                  <tr key={`${s.tool}:${s.from}:${s.name}`}>
                    <td className="mono">{s.name}</td>
                    <td>{s.tool}</td>
                    <td>{FROM[s.from] || s.from}</td>
                    <td className="muted">{s.how}</td>
                    <td>
                      {mine(s) && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          disabled={busy}
                          aria-label={`Take ${s.name} away`}
                          onClick={() => remove(s)}
                        >
                          Take away
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h3 className="side-title">Add a server for Claude Code</h3>
          <form className="kit-add" onSubmit={add} aria-label="Add a server for Claude Code">
            <input
              className="input mono"
              aria-label="Name of the server"
              placeholder="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              className="input mono kit-target"
              aria-label="Its address, or the command that starts it"
              placeholder="https://… or the command that starts it"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
            <select className="input select" aria-label="For whom" value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="yours, for this folder">For you, in this folder</option>
              <option value="project">For this project (kept in its files)</option>
            </select>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !name.trim() || !target.trim()}>
              Add
            </button>
          </form>
          <p className="muted">
            A server that needs a key or a sign-in is given it in Claude Code itself (its own command, in a terminal of this folder).
          </p>
        </>
      )}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
