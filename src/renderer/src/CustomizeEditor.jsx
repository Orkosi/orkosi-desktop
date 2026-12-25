/**
 * CustomizeEditor.jsx — one file of the person's coding tool's setup (a CLAUDE.md, a command, a rule, a settings
 * file) in the app's own editor (editor.js), opened from Customize.jsx: read, changed, saved in place, shown in
 * the file manager. Only a file the main process lists is ever opened (customize-files.js).
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Dialog } from './Dialogs.jsx';
import { createEditor } from './editor.js';
import { setUnsaved } from './unsaved.js';

/** The last part of a path, as a title. */
const nameOf = (file) =>
  String(file || '')
    .split(/[\\/]/)
    .pop();

/** @param {{ folderId: string, file: string, readOnly?: boolean, onClose: () => void, toast: (words: string, kind?: string) => void }} props */
export default function CustomizeEditor({ folderId, file, readOnly = false, onClose, toast }) {
  const host = useRef(null);
  const editor = useRef(null);
  const [info, setInfo] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let live = true;
    call('customize:file-read', { id: folderId, file })
      .then((now) => live && setInfo(now))
      .catch((err) => {
        toastRef.current(err.message);
        closeRef.current();
      });
    return () => {
      live = false;
    };
  }, [folderId, file]);

  const save = async () => {
    if (!editor.current || busy || readOnly) return;
    setBusy(true);
    try {
      const source = editor.current;
      const text = source.text();
      await call('customize:file-write', { id: folderId, file, text });
      if (editor.current !== source) return;
      source.markSaved(text);
      if (source.text() === text) toast('Saved.', 'ok');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  // the editor lives as long as the file is shown
  useEffect(() => {
    if (!info || info.missing || info.tooLarge || typeof info.text !== 'string' || !host.current) return undefined;
    const made = createEditor({
      parent: host.current,
      path: file,
      text: info.text,
      readOnly,
      onChange: setDirty,
      onSave: () => saveRef.current(),
    });
    editor.current = made;
    made.focus();
    return () => {
      made.destroy();
      editor.current = null;
    };
  }, [info, file, readOnly]);

  useEffect(() => {
    const key = 'customize:' + folderId;
    setUnsaved(key, file, dirty, () => editor.current?.text());
    return () => setUnsaved(key, file, false);
  }, [folderId, file, dirty]);

  const close = () => {
    if (dirtyRef.current && !window.confirm('Leave without saving? What you changed here is lost.')) return;
    onClose();
  };
  return (
    <Dialog label={`Edit ${nameOf(file)}`} size="mid" onClose={close}>
      <div className="row between customize-editor-head">
        <h2 className="customize-editor-title">
          {nameOf(file)}
          {dirty && <span className="muted"> · not saved</span>}
        </h2>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => call('customize:reveal', { id: folderId, file }).catch((e) => toast(e.message))}
        >
          <Icon name="folder-open" /> Show in the file manager
        </button>
      </div>
      <p className="muted mono customize-editor-path">{file}</p>
      {!info ? (
        <p className="muted">Reading…</p>
      ) : info.missing ? (
        <p className="muted">This file is no longer there.</p>
      ) : info.tooLarge ? (
        <p className="muted">This file is too large to edit here. Open it in your editor.</p>
      ) : (
        <div className="file-editor customize-editor" ref={host} />
      )}
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={close}>
          Close
        </button>
        {!readOnly && info && !info.missing && !info.tooLarge && (
          <button type="button" className="btn btn-primary" disabled={!dirty || busy} onClick={save}>
            <Icon name={busy ? 'loader-circle' : 'check'} className={busy ? 'spin' : ''} /> Save
          </button>
        )}
      </div>
    </Dialog>
  );
}
