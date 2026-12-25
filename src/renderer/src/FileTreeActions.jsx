import { fileMoved } from './browser-bus.js';
/**
 * FileTreeActions.jsx — the files of a workspace as a tree (Side.jsx, "Files"), and what is done to them there: a
 * new file or folder, another name, to the trash. A name is typed in the row itself, and a refusal is said under it.
 * While the person filters, the files found are listed by their whole path, with the same menu.
 *
 * The behaviour follows Orca's file explorer (github.com/stablyai/orca, components/right-sidebar/file-explorer).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { foldersOf, movedPath, rowsOf, treeOf } from './file-tree.js';
import { unsavedIn } from './unsaved.js';
import './file-tree.css';

const MOST = 1000;
const indent = (depth) => ({ paddingLeft: 6 + depth * 14 });

/**
 * @param {{ workspaceId: string, files: string[], found: string[]|null, open: string|null,
 *   onOpen: (path: string, view: 'file') => void, onChanged: () => void, toast?: Function|null }} props
 *   `found`: the files the filter leaves (null: no filter); `onChanged`: read the files and the changes again
 */
export default function FileTree({ workspaceId, files, found, open, onOpen, onChanged, toast }) {
  const [listed, setListed] = useState({ files, empty: [] });
  const [opened, setOpened] = useState(() => new Set(open ? foldersOf(open) : []));
  const [menu, setMenu] = useState(null); // the path whose menu is open
  const [naming, setNaming] = useState(null); // { kind: 'file'|'folder'|'rename', at: the folder it goes in, or the path renamed }

  // no list of files names an empty folder, so those are asked for beside it; the tree changes once both are known, or
  // a folder whose last file went would vanish for a moment
  useEffect(() => {
    let gone = false;
    call('file:folders', workspaceId)
      .catch(() => [])
      .then((empty) => !gone && setListed({ files, empty }));
    return () => {
      gone = true;
    };
  }, [workspaceId, files]);

  // the file in front is in view: its folders open with it
  useEffect(() => {
    if (open) setOpened((was) => (foldersOf(open).every((f) => was.has(f)) ? was : new Set([...was, ...foldersOf(open)])));
  }, [open]);

  useEffect(() => {
    if (!menu) return undefined;
    const away = (event) => !event.target.closest?.('.tree-menu, .tree-more') && setMenu(null);
    const key = (event) => event.key === 'Escape' && setMenu(null);
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', key);
    };
  }, [menu]);

  const root = useMemo(() => treeOf(listed.files, listed.empty), [listed]);
  const all = useMemo(
    () => (found ? found.map((path) => ({ name: path, path, folder: false, open: false, depth: 0 })) : rowsOf(root, opened)),
    [found, root, opened],
  );
  const rows = all.slice(0, found ? 300 : MOST);

  const turn = (path) =>
    setOpened((was) => {
      const now = new Set(was);
      if (!now.delete(path)) now.add(path);
      return now;
    });
  const start = (kind, at) => {
    setMenu(null);
    if (kind !== 'rename' && at) setOpened((was) => new Set([...was, ...foldersOf(at), at]));
    setNaming({ kind, at });
  };
  const stop = useCallback(() => setNaming(null), []);

  /** Asks for the change; a refusal is thrown to the row, which says it. */
  const named = async (name) => {
    const { kind, at } = naming;
    if (kind === 'rename') {
      const unsaved = unsavedIn(workspaceId, at);
      if (unsaved) throw new Error(`Save your edits of ${unsaved} first.`);
      const now = await call('file:rename', { id: workspaceId, path: at, name });
      setOpened((was) => new Set([...was].map((path) => movedPath(path, at, now.path))));
      fileMoved(workspaceId, at, now.path);
      if (open && movedPath(open, at, now.path) !== open) onOpen(movedPath(open, at, now.path), 'file');
      if (now.hidden) toast?.(`Renamed. This project ignores “${name.trim()}”, so it is not in this list.`, 'ok');
    } else {
      const now = await call('file:create', { id: workspaceId, folder: at, name, kind });
      if (now.hidden) toast?.(`Made. This project ignores “${name.trim()}”, so it is not in this list.`, 'ok');
      // a new file is there to be written in; never over edits that are not saved
      if (kind === 'file' && !unsavedIn(workspaceId)) onOpen(now.path, 'file');
      if (kind === 'folder') setListed((was) => ({ ...was, empty: [...was.empty, now.path] }));
    }
    setNaming(null);
    onChanged();
  };

  const remove = async (row) => {
    setMenu(null);
    const unsaved = unsavedIn(workspaceId, row.path);
    if (unsaved) return toast?.(`Save your edits of ${unsaved} first.`);
    if (!window.confirm(`Move ${row.path}${row.folder ? ' and everything in it' : ''} to the trash?`)) return undefined;
    try {
      await call('file:remove', { id: workspaceId, path: row.path });
    } catch (err) {
      if (err.code !== 'NO_TRASH') return toast?.(err.message);
      if (!window.confirm(`${err.message} Delete it for good? It cannot be brought back.`)) return undefined;
      try {
        await call('file:remove', { id: workspaceId, path: row.path, forGood: true });
      } catch (again) {
        return toast?.(again.message);
      }
    }
    fileMoved(workspaceId, row.path);
    onChanged();
    return undefined;
  };

  const adding = naming && naming.kind !== 'rename' ? naming : null;
  const newRow = adding && (
    <NameRow
      key={`new:${adding.kind}:${adding.at}`}
      kind={adding.kind}
      depth={found || !adding.at ? 0 : adding.at.split('/').length}
      onName={named}
      onStop={stop}
    />
  );
  return (
    <>
      <div className="tree-new">
        <button type="button" className="btn btn-sm" onClick={() => start('file', '')}>
          <Icon name="file-plus" size={14} /> New file
        </button>
        <button type="button" className="btn btn-sm" onClick={() => start('folder', '')}>
          <Icon name="folder" size={14} /> New folder
        </button>
      </div>
      {rows.length === 0 && !adding && <p className="muted pad">This folder is empty.</p>}
      <ul className="list files tree" aria-label="Files of this folder">
        {adding && (found || !adding.at) && newRow}
        {rows.map((row) => [
          naming?.kind === 'rename' && naming.at === row.path ? (
            <NameRow
              key={row.path}
              kind="rename"
              folder={row.folder}
              was={row.path.split('/').pop()}
              depth={row.depth}
              onName={named}
              onStop={stop}
            />
          ) : (
            <li
              key={row.path}
              className="tree-row"
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu(row.path);
              }}
            >
              <button
                type="button"
                className={`file ${row.path === open ? 'is-open' : ''}`}
                style={indent(row.depth)}
                aria-expanded={row.folder ? row.open : undefined}
                title={row.path}
                onClick={() => (row.folder ? turn(row.path) : onOpen(row.path, 'file'))}
              >
                {!found && <Icon name={row.folder ? (row.open ? 'folder-open' : 'folder') : 'file'} size={14} />}
                <span className={`file-path ${found ? '' : 'tree-name'}`}>
                  <bdi>{row.name}</bdi>
                </span>
              </button>
              <button
                type="button"
                className="icon-btn tree-more"
                aria-label={`What to do with ${row.path}`}
                aria-haspopup="menu"
                aria-expanded={menu === row.path}
                onClick={() => setMenu((was) => (was === row.path ? null : row.path))}
              >
                <Icon name="ellipsis" size={14} />
              </button>
              {menu === row.path && (
                <div className="menu tree-menu" role="menu" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>
                  {row.folder && (
                    <>
                      <button type="button" role="menuitem" onClick={() => start('file', row.path)}>
                        <Icon name="file-plus" /> New file here
                      </button>
                      <button type="button" role="menuitem" onClick={() => start('folder', row.path)}>
                        <Icon name="folder" /> New folder here
                      </button>
                    </>
                  )}
                  <button type="button" role="menuitem" onClick={() => start('rename', row.path)}>
                    <Icon name="pencil" /> Rename
                  </button>
                  <button type="button" role="menuitem" onClick={() => remove(row)}>
                    <Icon name="trash-2" /> Move to the trash
                  </button>
                </div>
              )}
            </li>
          ),
          !found && adding?.at === row.path && newRow,
        ])}
      </ul>
      {!found && all.length > MOST && (
        <p className="muted pad">The first {MOST} rows. Close a folder, or type a name above, to reach the others.</p>
      )}
    </>
  );
}

/** A row where a name is typed: Enter keeps it, Escape leaves, and so does a press elsewhere when nothing was typed. */
function NameRow({ kind, folder = kind === 'folder', was = '', depth, onName, onStop }) {
  const [name, setName] = useState(was);
  const [why, setWhy] = useState(null);
  const busy = useRef(false);
  const left = useRef(false);
  const input = useRef(null);
  useEffect(() => {
    input.current.focus();
    // the end of a file's name stays (Orca's): what is usually changed is what stands before it
    const dot = folder ? -1 : was.lastIndexOf('.');
    if (was) input.current.setSelectionRange(0, dot > 0 ? dot : was.length);
  }, [was, folder]);
  const leave = () => {
    left.current = true;
    onStop();
  };
  const keep = async () => {
    if (busy.current || left.current) return;
    if (!name.trim() || name === was) return leave();
    busy.current = true;
    try {
      await onName(name);
      left.current = true;
    } catch (err) {
      setWhy(err.message);
    } finally {
      busy.current = false;
    }
    return undefined;
  };
  return (
    <li className="tree-naming" style={indent(depth)}>
      <Icon name={folder ? 'folder' : 'file'} size={14} />
      <input
        ref={input}
        className="input"
        aria-label={kind === 'rename' ? `New name of ${was}` : folder ? 'Name of the new folder' : 'Name of the new file'}
        aria-invalid={Boolean(why)}
        placeholder={folder ? 'Name of the folder' : 'Name of the file'}
        spellCheck={false}
        value={name}
        onChange={(event) => (setName(event.target.value), setWhy(null))}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') keep();
          if (event.key === 'Escape') leave();
        }}
        onBlur={() => !why && keep()}
      />
      {why && (
        <p className="tree-why" role="alert">
          {why}
        </p>
      )}
    </li>
  );
}
