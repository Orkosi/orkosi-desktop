import { useCallback, useEffect, useState } from 'react';
import { desktop } from './desktop.js';
import { onOpenFileAt, onFileMoved } from './browser-bus.js';
import { closeTab, openTab, markTab, labelsOf, renameTab, reopenTab, fromSaved, toSaved } from './file-tabs.js';
import { unsavedIn } from './unsaved.js';
import FilePane from './FilePane.jsx';
import { Icon } from './icons.jsx';

const allFiles = { all: true };
export function useFileTabs(workspaceId, active) {
  const key = 'orkosi.files.' + workspaceId;
  const [tabs, set] = useState(() => {
    try {
      return fromSaved(JSON.parse(localStorage.getItem(key)));
    } catch {
      return fromSaved(null);
    }
  });
  const [all, setAll] = useState(false);
  const [visible, show] = useState(false);
  const file = all ? allFiles : visible && tabs.list.find((t) => t.path === tabs.active);
  const openFile = useCallback((next) => {
    setAll(Boolean(next?.all));
    show(Boolean(next?.path));
    if (next?.path) set((was) => openTab(was, next));
  }, []);
  const close = useCallback(
    (path) => {
      if (unsavedIn(workspaceId, path) && !window.confirm('Close ' + path + ' without saving your edits?')) return;
      set((was) => closeTab(was, path));
    },
    [workspaceId],
  );
  const mark = useCallback((path, dirty) => set((was) => markTab(was, path, { dirty })), []);
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(toSaved(tabs)));
  }, [tabs, key]);
  useEffect(
    () =>
      onOpenFileAt((msg) => {
        if (msg.workspaceId === workspaceId) openFile({ ...msg, view: 'file', asked: Date.now() });
      }),
    [workspaceId, openFile],
  );
  useEffect(
    () =>
      onFileMoved(({ id, from, to }) => {
        if (id !== workspaceId) return;
        set((was) =>
          to
            ? renameTab(was, from, to)
            : was.list.filter((t) => t.path === from || t.path.startsWith(from + '/')).reduce((s, t) => closeTab(s, t.path), was),
        );
      }),
    [workspaceId],
  );
  useEffect(() => {
    if (!active) return undefined;
    desktop.send('files:front', Boolean(file));
    const off = desktop.on('menu:action', (action) => {
      if (action === 'close-file' && file?.path) close(file.path);
      if (action === 'close-file' && file?.all) setAll(false);
      if (action === 'reopen-file') {
        set(reopenTab);
        show(true);
        setAll(false);
      }
    });
    return () => {
      off();
      desktop.send('files:front', false);
    };
  }, [active, close, file]);
  return { tabs, file, openFile, close, mark };
}

export default function FileTabs({ state, ...props }) {
  const { tabs, file, openFile, close, mark } = state;
  const labels = labelsOf(tabs.list);
  const current = file?.path;
  useEffect(() => {
    if (current)
      document.querySelector('.file-deck:not([hidden]) .tab-name.is-on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current]);
  if (!tabs.list.length) return null;
  return (
    <div className="file-deck" hidden={!current}>
      <div className="workspace-strip" aria-label="Open files">
        {tabs.list.map((t) => (
          <div key={t.path} className="row">
            <button
              className={'tab-name btn btn-sm ' + (current === t.path ? 'is-on' : '')}
              aria-pressed={current === t.path}
              title={t.path}
              onClick={() => openFile({ path: t.path })}
            >
              {t.dirty ? '• ' : ''}
              {labels.get(t.path)}
            </button>
            <button className="icon-btn" aria-label={'Close ' + t.path} onClick={() => close(t.path)}>
              <Icon name="x" size={12} />
            </button>
          </div>
        ))}
        <button className="btn btn-sm" onClick={() => openFile(null)}>
          Back to work
        </button>
      </div>
      {tabs.list
        .filter((t) => t.dirty || current === t.path)
        .map((t) => (
          <div key={t.path} className="file-slot" hidden={current !== t.path}>
            <FilePane {...props} file={t} visible={current === t.path} onDirty={mark} onClose={() => close(t.path)} />
          </div>
        ))}
    </div>
  );
}
