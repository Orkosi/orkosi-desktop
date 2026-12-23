/**
 * Sessions.jsx — the earlier conversations a folder had with its coding tools: read one again, or have the tool
 * continue it. The list and the messages come from the tools' own files (main/sessions.js); continuing one starts
 * the tool in a terminal with its own "resume", as ever.
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { Dialog } from './Dialogs.jsx';
import { ChatRows } from './ChatView.jsx';

/** How long ago, in words. */
export function ago(at, now = Date.now()) {
  const minutes = Math.round((now - at) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return days === 1 ? 'yesterday' : `${days} days ago`;
  return new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * @param {{ workspace: any, allAgents: any[], initial?: { agent: string, id: string }|null, onClose: () => void, onContinue: (session: any) => void,
 *   onShow: (terminalId: string) => void }} props
 */
export default function Sessions({ workspace, allAgents, initial = null, onClose, onContinue, onShow }) {
  const [list, setList] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [past, setPast] = useState(null);
  const [filter, setFilter] = useState('');
  const tool = (id) => allAgents.find((a) => a.id === id);

  useEffect(() => {
    let live = true;
    call('ws:sessions', workspace.id, initial)
      .then((found) => {
        if (!live) return;
        setList(found);
        // the one a search led here for, else the newest
        setChosen((initial && found.find((s) => s.agent === initial.agent && s.id === initial.id)) || found[0] || null);
      })
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [workspace.id, initial]);

  useEffect(() => {
    if (!chosen) return undefined;
    let key = null;
    let live = true;
    setPast(null);
    const off = desktop.on('chat:items', (msg) => {
      if (!key || msg.id !== key) return;
      setPast((p) => (p ? { ...p, items: msg.reset ? msg.items || [] : [...p.items, ...(msg.items || [])].slice(-800) } : p));
    });
    call('past:open', { workspaceId: workspace.id, agent: chosen.agent, id: chosen.id })
      .then((now) => {
        key = now.key;
        if (live) setPast(now);
        else desktop.send('past:close', key);
      })
      .catch((err) => live && setPast({ items: [], failed: err.message }));
    return () => {
      live = false;
      off();
      if (key) desktop.send('past:close', key);
    };
  }, [chosen, workspace.id]);

  const name = chosen ? tool(chosen.agent)?.name || chosen.agent : '';
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (list || []).filter((s) => words.every((w) => `${s.title || ''} ${s.first}`.toLowerCase().includes(w)));
  return (
    <Dialog label="Earlier conversations" wide onClose={onClose}>
      <h2>Earlier conversations in this folder</h2>
      {list === null ? (
        <p className="muted">Looking on this computer…</p>
      ) : list.length === 0 ? (
        <p className="muted">No coding tool has had a conversation in this folder yet, or its record is no longer on this computer.</p>
      ) : (
        <div className="sessions">
          <div className="sessions-list" role="listbox" aria-label="Conversations">
            {list.length > 6 && (
              <input
                className="input side-filter"
                type="search"
                placeholder="Find a conversation"
                aria-label="Find a conversation"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            )}
            {shown.map((s) => (
              <button
                key={`${s.agent}:${s.id}`}
                type="button"
                role="option"
                aria-selected={chosen?.id === s.id && chosen?.agent === s.agent}
                className={`session ${chosen?.id === s.id && chosen?.agent === s.agent ? 'is-on' : ''}`}
                onClick={() => setChosen(s)}
              >
                <span className="session-title">{s.title || s.first}</span>
                <span className="session-meta">
                  {tool(s.agent)?.name || s.agent} · {ago(s.at)}
                  {s.terminal ? ' · open now' : ''}
                </span>
              </button>
            ))}
          </div>
          <div className="sessions-read">
            {!past ? (
              <p className="muted">Reading…</p>
            ) : past.failed ? (
              <p className="muted">{past.failed}</p>
            ) : (
              <div className="chat-list">
                {past.cutStart && <div className="chat-note">The beginning of this long conversation is not shown.</div>}
                <ChatRows items={past.items} />
              </div>
            )}
          </div>
        </div>
      )}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
        {chosen &&
          (chosen.terminal ? (
            <button type="button" className="btn btn-primary" onClick={() => onShow(chosen.terminal)}>
              <Icon name="message-square" /> Show it
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!tool(chosen.agent)?.installed}
              title={tool(chosen.agent)?.installed ? undefined : `${name} is not installed on this computer`}
              onClick={() => onContinue(chosen)}
            >
              <Icon name="undo-2" /> Continue with {name}
            </button>
          ))}
      </div>
    </Dialog>
  );
}
