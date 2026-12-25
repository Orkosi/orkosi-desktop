/**
 * FilePane.jsx — one file of a workspace, opened over the terminals: read it, see what changed in it against the
 * base (removed lines above the new ones), edit it, save it, or take its uncommitted change back. While the coding
 * tool keeps writing the file, the pane follows it (unless the person has unsaved edits of their own).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { createEditor } from './editor.js';
import FilePreview, { PREVIEW_WORDS, firstView, previewOf } from './FilePreview.jsx';
import { setUnsaved } from './unsaved.js';
import { useNotesInEditor } from './ReviewNotes.jsx';

/**
 * @param {{ workspaceId: string, file: { path: string, view: 'changes'|'file', line?: number, asked?: number }, tick: any, toast: Function,
 *   onClose: () => void, onSaved: () => void, review?: any }} props `tick` changes whenever the workspace was read again;
 *   `review`: the notes of the folder (ReviewNotes.jsx), shown under their lines and written there
 */
export default function FilePane({
  workspaceId,
  file,
  tick,
  tool = null,
  review = null,
  toast,
  onClose,
  onSaved,
  visible = true,
  onDirty,
}) {
  const [info, setInfo] = useState(null);
  const [view, setView] = useState(firstView(file)); // 'changes', 'file' or 'preview'
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  // a note about this place in the file, for the coding tool at work in this folder: { lines, words }
  const [asking, setAsking] = useState(null);
  const notes = useNotesInEditor({ review, path: file.path });
  const host = useRef(null);
  const editor = useRef(null);
  const unsaved = useRef(false);
  unsaved.current = dirty;

  const read = useCallback(() => call('file:read', { id: workspaceId, path: file.path }), [workspaceId, file.path]);

  // another file: read it and start in the view it was opened with
  useEffect(() => {
    let gone = false;
    setInfo(null);
    setDirty(false);
    setView(firstView(file));
    read()
      .then((now) => !gone && setInfo(now))
      .catch((err) => !gone && (toast(err.message), onClose()));
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new file is the only reason to start over
  }, [read]);
  useEffect(() => {
    if (visible) setView(firstView({ path: file.path, line: file.line, view: file.view }));
  }, [file.view, file.path, file.line, file.asked, visible]);

  const text = info?.text;
  const shown = info && !info.binary && !info.tooLarge && (typeof text === 'string' || typeof info.base === 'string');
  const removed = Boolean(info?.missing);
  const hasChange = shown && !info.baseCut && info.base !== text;
  const isNew = (shown && info.base === null && !removed && !info.baseCut) || Boolean(!shown && info?.isNew);
  // a file that is not only text: a picture (its bytes are read apart, up to a size of their own), a page, a table
  const kind = info && !removed ? previewOf(file.path) : null;
  const onlyPicture = kind === 'picture' && !shown;
  const preview = shown && kind && view === 'preview';
  const asText = view === 'file' || (view === 'changes' && typeof info?.base !== 'string');

  // the list of files does not rename or delete a file whose edits are not saved
  useEffect(() => {
    setUnsaved(workspaceId, file.path, dirty, () => editor.current?.text());
    onDirty?.(file.path, dirty);
    return () => setUnsaved(workspaceId, file.path, false);
  }, [workspaceId, file.path, dirty, onDirty]);

  // the editor lives as long as the same file is shown
  useEffect(() => {
    if (!shown || !host.current) return undefined;
    const made = createEditor({
      parent: host.current,
      path: file.path,
      text: text ?? '',
      base: null,
      readOnly: removed,
      onChange: setDirty,
      onSave: () => saveRef.current(),
      extensions: review && !removed ? notes.layer : [],
    });
    editor.current = made;
    notes.show(made);
    if (file.line) made.goTo(file.line, file.column);
    made.focus();
    return () => {
      notes.show(null);
      made.destroy();
      editor.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuilt for another file only; text and base are fed below
  }, [shown, file.path, removed]);

  // another line of the file that is already open (a second result of a search in it)
  useEffect(() => {
    if (!file.line) return;
    setView((was) => (was === 'preview' ? 'file' : was));
    editor.current?.goTo(file.line, file.column);
  }, [file.line, file.column, file.asked]);

  // what the change is drawn against follows the view and what the disk says
  useEffect(() => {
    if (shown) editor.current?.setBase(view === 'changes' && typeof info.base === 'string' ? info.base : null);
  }, [shown, view, info?.base]);

  // the workspace was read again: follow the file on the disk, unless the person is editing it
  useEffect(() => {
    if (!info || unsaved.current) return;
    read()
      .then((now) => {
        if (unsaved.current) return;
        if (now.missing !== info.missing || now.binary !== info.binary || now.tooLarge !== info.tooLarge) return setInfo(now);
        if (now.text !== info.text && typeof now.text === 'string') editor.current?.setText(now.text);
        if (now.text !== info.text || now.base !== info.base || now.uncommitted !== info.uncommitted) setInfo(now);
        return undefined;
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the workspace says something may have changed
  }, [tick]);

  const save = async () => {
    if (!editor.current || !unsaved.current || busy) return;
    setBusy(true);
    try {
      const source = editor.current;
      const next = source.text();
      const saved = await call('file:write', { id: workspaceId, path: file.path, text: next });
      if (editor.current !== source) return;
      source.markSaved(next);
      if (visible) source.focus(); // typing goes on where it was, also after a press on the button
      // (on another computer a change is not taken back from here: the answer says so)
      setInfo((was) => (was ? { ...was, text: next, uncommitted: saved?.uncommitted !== false } : was));
      onSaved();
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  const discard = async () => {
    const ask = isNew
      ? `Remove ${file.path}? It is in no commit, so it cannot be brought back.`
      : `Take back the changes of ${file.path} that are in no commit? They cannot be brought back.`;
    if (!window.confirm(ask)) return;
    setBusy(true);
    try {
      await call('file:discard', { id: workspaceId, path: file.path });
      setDirty(false);
      unsaved.current = false;
      const now = await read();
      onSaved();
      if (now.missing && now.base === null) return onClose();
      if (typeof now.text === 'string') editor.current?.setText(now.text);
      setInfo(now);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  /** The note goes to the tool as a message of one line that names the file and the lines it is about. */
  const ask = async (event) => {
    event.preventDefault();
    const words = asking.words.trim();
    if (!words || !tool) return;
    try {
      await call('chat:send', { id: tool.id, text: `In ${file.path}, ${asking.lines}: ${words}` });
      toast(`Sent to ${tool.name}.`, 'ok');
      setAsking(null);
    } catch (err) {
      toast(err.message);
    }
  };
  const startAsking = () => {
    const at = editor.current?.where() || { from: 1, to: 1 };
    setAsking({ lines: at.from === at.to ? `line ${at.from}` : `lines ${at.from} to ${at.to}`, words: '' });
  };

  const close = () => {
    onClose();
  };

  return (
    <section className={visible ? 'file-pane' : 'inactive-file'} aria-label={file.path}>
      <header className="file-bar">
        <Icon name="file-diff" />
        <span className="file-name mono" title={file.path}>
          <bdi>{file.path}</bdi>
        </span>
        {removed ? (
          <span className="chip">Removed</span>
        ) : isNew ? (
          <span className="chip chip-ok">New file</span>
        ) : hasChange ? (
          <span className="chip">Changed</span>
        ) : null}
        {dirty && <span className="chip chip-warn">Not saved</span>}
        <span className="grow" />
        {shown && (typeof info.base === 'string' || kind) && !removed && (
          <div className="seg" role="group" aria-label="What to show">
            {typeof info.base === 'string' && (
              <button
                type="button"
                className={view === 'changes' ? 'is-on' : ''}
                aria-pressed={view === 'changes'}
                onClick={() => setView('changes')}
              >
                Changes
              </button>
            )}
            <button type="button" className={asText ? 'is-on' : ''} aria-pressed={asText} onClick={() => setView('file')}>
              Whole file
            </button>
            {kind && (
              <button
                type="button"
                className={view === 'preview' ? 'is-on' : ''}
                aria-pressed={view === 'preview'}
                onClick={() => setView('preview')}
              >
                {PREVIEW_WORDS[kind]}
              </button>
            )}
          </div>
        )}
        {shown && !removed && !preview && review && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Add a note"
            title="Keep a note on the lines the cursor is on, to send with the others"
            onClick={() => editor.current && notes.start(editor.current.noteLines())}
          >
            <Icon name="message-square-plus" />
          </button>
        )}
        {shown && !removed && !preview && tool && (
          <button
            type="button"
            className="btn btn-sm"
            title={`Write to ${tool.name} about the lines the cursor is on`}
            onClick={() => (asking ? setAsking(null) : startAsking())}
          >
            <Icon name="message-square" /> <span className="bar-words">Ask {tool.name}</span>
          </button>
        )}
        {info?.uncommitted && (
          <button
            type="button"
            className="btn btn-sm"
            title={isNew ? 'Remove the file' : 'Take the changes back'}
            onClick={discard}
            disabled={busy}
          >
            <Icon name="undo-2" /> <span className="bar-words">{isNew ? 'Remove the file' : 'Take the changes back'}</span>
          </button>
        )}
        {shown && !removed && (
          <button type="button" className={`btn btn-sm ${dirty ? 'btn-primary' : ''}`} onClick={save} disabled={!dirty || busy}>
            <Icon name={busy ? 'loader-circle' : 'check'} className={busy ? 'spin' : ''} /> Save
          </button>
        )}
        <button type="button" className="icon-btn" aria-label="Close the file" title="Back to the terminals" onClick={close}>
          <Icon name="x" />
        </button>
      </header>
      {asking && tool && (
        <form className="notice file-ask" onSubmit={ask}>
          <span className="file-ask-where">
            About <span className="mono">{asking.lines}</span>
          </span>
          <input
            className="input"
            autoFocus
            placeholder={`What should ${tool.name} do here?`}
            aria-label={`Message to ${tool.name} about this place`}
            value={asking.words}
            onChange={(event) => setAsking((a) => ({ ...a, words: event.target.value }))}
            onKeyDown={(event) => event.key === 'Escape' && setAsking(null)}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!asking.words.trim()}>
            <Icon name="send" /> Send
          </button>
        </form>
      )}
      {!info ? (
        <p className="muted pad">Reading…</p>
      ) : onlyPicture ? (
        <FilePreview workspaceId={workspaceId} path={file.path} tick={tick} />
      ) : !shown ? (
        <p className="muted pad">
          {info.tooLarge
            ? 'This file is too large to show here. Open the folder in your editor to read it.'
            : info.binary
              ? 'This file is not text, so it is not shown here.'
              : 'This file is no longer there.'}
        </p>
      ) : (
        <>
          {view === 'changes' && !hasChange && !isNew && <p className="file-note muted">Nothing changed in this file.</p>}
          {preview && <FilePreview workspaceId={workspaceId} path={file.path} text={editor.current?.text() ?? text} tick={tick} />}
          <div className="file-editor" ref={host} hidden={Boolean(preview)} />
          {!preview && notes.zones}
        </>
      )}
    </section>
  );
}
