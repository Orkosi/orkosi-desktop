/**
 * ChatFork.jsx — a conversation continued in a new chat (a side chat): the new chat starts with the conversation
 * so far and the first one stays as it was; from there each goes its own way. For Claude Code it is the tool's own
 * fork of a session (main/chats-ipc.js, `--resume <id> --fork-session`); a tool that cannot fork is not offered it.
 * The new chat goes into a branch and folder of its own (the safe way: two tools never edit one folder at once),
 * or shares the folder when the person says so.
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { Dialog } from './Dialogs.jsx';
import { forkBranchName } from './chat-marks.js';
import './chat-marks.css';

let toolsOnce = null;
/** Whether a tool can continue a conversation as a new one, as the tools' own list says (asked once). */
export function canForkOf(agent) {
  toolsOnce = toolsOnce || call('tools:detect').catch(() => ({ agents: [] }));
  return toolsOnce.then((tools) => Boolean((tools?.agents || []).find((a) => a.id === agent)?.canFork));
}

/**
 * @param {{ workspaceId: string, agent: string, session: string, name: string, toolName: string, inTerminal?: boolean,
 *   onDone: (made: { workspaceId: string, terminalId: string, folder: boolean }) => void, onCancel: () => void,
 *   toast: (words: string, kind?: string) => void }} props `name`: what the conversation goes by (the branch is named after it)
 */
export function ForkDialog({ workspaceId, agent, session, name, toolName, inTerminal = false, onDone, onCancel, toast }) {
  const [folder, setFolder] = useState(null); // the folder of the conversation: whether it can have a branch of its own
  const [where, setWhere] = useState('branch');
  const [branch, setBranch] = useState(() => forkBranchName(name));
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState('');
  useEffect(() => {
    let live = true;
    call('ws:list')
      .then((list) => {
        if (!live) return;
        const ws = list.find((w) => w.id === workspaceId) || null;
        setFolder(ws);
        if (!ws?.repoDir || ws.remote) setWhere('here');
      })
      .catch(() => live && (setFolder({}), setWhere('here')));
    return () => {
      live = false;
    };
  }, [workspaceId]);
  const canBranch = Boolean(folder?.repoDir && !folder.remote);
  const start = async (event) => {
    event.preventDefault();
    setBusy(true);
    setRefused('');
    try {
      const made = await call('chats:fork', {
        workspaceId,
        agent,
        session,
        inTerminal,
        branch: where === 'branch' && canBranch ? branch.trim() : '',
      });
      toast(
        made.folder ? 'The new chat has a branch and folder of its own.' : 'The new chat goes on from here; this one stays as it was.',
        'ok',
      );
      onDone(made);
    } catch (err) {
      setRefused(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog label="Continue in a new chat from here" onClose={onCancel} onSubmit={start}>
      <h2>Continue in a new chat from here</h2>
      <p className="muted">
        {toolName} copies the conversation so far into a new chat and leaves this one as it is. From here on the two go their own way.
      </p>
      {folder === null ? (
        <p className="muted">Looking at the folder…</p>
      ) : (
        <div className="choices" role="radiogroup" aria-label="Where the new chat works">
          {canBranch && (
            <label className={`choice fork-choice ${where === 'branch' ? 'is-active' : ''}`}>
              <input type="radio" name="fork-where" checked={where === 'branch'} onChange={() => setWhere('branch')} />
              <span>
                <span className="fork-words">
                  <strong>In a branch and folder of its own</strong>
                  <span className="muted">
                    The new chat edits its own copy of the files, so the two chats never change one folder at once.
                  </span>
                </span>
              </span>
            </label>
          )}
          {canBranch && where === 'branch' && (
            <div className="fork-branch">
              <label htmlFor="fork-branch-name">Branch</label>
              <input
                id="fork-branch-name"
                className="input mono"
                value={branch}
                onChange={(event) => setBranch(event.target.value)}
                aria-label="Name of the branch"
                spellCheck={false}
              />
            </div>
          )}
          <label className={`choice fork-choice ${where === 'here' ? 'is-active' : ''}`}>
            <input type="radio" name="fork-where" checked={where === 'here'} onChange={() => setWhere('here')} />
            <span>
              <span className="fork-words">
                <strong>In this folder</strong>
                <span className="muted">
                  {canBranch
                    ? 'Both chats edit the same files. Two tools at work in one folder at once can undo each other’s changes.'
                    : 'This folder is not a git repository, so the new chat shares it with this one.'}
                </span>
              </span>
            </span>
          </label>
        </div>
      )}
      {refused && <p className="warn">{refused}</p>}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || folder === null || (where === 'branch' && !branch.trim())}>
          <Icon name={busy ? 'loader-circle' : 'git-fork'} className={busy ? 'spin' : ''} /> {busy ? 'Starting…' : 'Start the new chat'}
        </button>
      </div>
    </Dialog>
  );
}

/**
 * The control under a chat: "Continue in a new chat from here". Shown once the conversation has something to carry
 * and the tool can fork; the Build menu's action of the same name opens it for the chat in front.
 * @param {{ term: any, workspaceId: string, active: boolean, name: string, toolName: string, hasItems: boolean,
 *   toast: (words: string, kind?: string) => void }} props
 */
export function ForkControl({ term, workspaceId, active, name, toolName, hasItems, toast }) {
  const [can, setCan] = useState(false);
  const [open, setOpen] = useState(false);
  const session = term?.session || term?.sessionId || null;
  useEffect(() => {
    let live = true;
    if (term?.agent) canForkOf(term.agent).then((yes) => live && setCan(yes));
    return () => {
      live = false;
    };
  }, [term?.agent]);
  const offered = Boolean(can && session && hasItems);
  useEffect(() => {
    if (!active || !offered) return undefined;
    return desktop.on('menu:action', (action) => action === 'fork' && setOpen(true));
  }, [active, offered]);
  if (!offered) return null;
  return (
    <>
      <button
        type="button"
        className="chat-chip chat-fork"
        title="Start a second chat that carries this conversation so far; this one stays as it is"
        onClick={() => setOpen(true)}
      >
        <Icon name="git-fork" size={12} /> Continue in a new chat from here
      </button>
      {open && (
        <ForkDialog
          workspaceId={workspaceId}
          agent={term.agent}
          session={session}
          name={name}
          toolName={toolName}
          inTerminal={!term.direct}
          toast={toast}
          onCancel={() => setOpen(false)}
          onDone={() => setOpen(false)}
        />
      )}
    </>
  );
}
