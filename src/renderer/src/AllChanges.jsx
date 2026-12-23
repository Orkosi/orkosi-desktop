/**
 * AllChanges.jsx — every changed file of a folder in one view, one under the other, each with its change drawn as in
 * the editor of a single file, its counts and a way to fold it. Notes are written on its lines as in a single file.
 * A file is read when it comes near the screen and its editor goes when it is far from it, so a change of hundreds
 * of files stays light. It is for reading: a file is edited in its own editor, one press away.
 *
 * How the files are laid out, folded and read follows Orca (https://github.com/stablyai/orca:
 * src/renderer/src/components/editor/combined-diff).
 *
 * MIT License
 *
 * Copyright (c) 2026 Lovecast Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 * THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Prec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { createEditor } from './editor.js';
import { createLoadScheduler, startsFolded } from './load-scheduler.js';
import { SendNotes, useNotesInEditor } from './ReviewNotes.jsx';

const KIND = { A: 'New file', D: 'Removed', M: 'Changed' };
const LINE = 19.4; // the height of a line of the editor, for the room a file takes before it is drawn
// the cursor goes through the lines (a note can be started from the keys), and nothing typed changes them
const FOR_READING = Prec.highest(EditorView.editable.of(true));

function Counts({ added, removed }) {
  if (added === null) return null;
  return (
    <span className="change-counts mono" aria-label={`${added} lines added, ${removed} removed`}>
      <span className="is-added">+{added}</span> <span className="is-removed">-{removed}</span>
    </span>
  );
}

/**
 * @param {{ workspaceId: string, tick: any, review: any, tool: any, toast: Function,
 *   onOpen: (path: string) => void, onClose: () => void }} props `tick` changes whenever the workspace was read again
 */
export default function AllChanges({ workspaceId, tick, review, tool, toast, onOpen, onClose }) {
  const [files, setFiles] = useState(null);
  const [folds, setFolds] = useState({}); // what the person folded or opened: path to true (folded) or false
  const scroller = useRef(null);
  const loaders = useRef(new Map()); // how each file that is drawn reads itself
  const near = useRef(new Set());
  const [scheduler] = useState(() =>
    createLoadScheduler({
      load: (path) => loaders.current.get(path)?.() ?? Promise.resolve(),
      rendered: () => near.current,
    }),
  );
  useEffect(() => {
    scheduler.reset();
    return () => scheduler.dispose();
  }, [scheduler]);

  useEffect(() => {
    let gone = false;
    call('review:changes', workspaceId)
      .then((now) => !gone && setFiles(now))
      .catch((err) => !gone && (toast(err.message), setFiles((was) => was || [])));
    return () => {
      gone = true;
    };
  }, [workspaceId, tick, toast]);

  const isFolded = (file) => folds[file.path] ?? startsFolded(file);
  const allFolded = Boolean(files?.length) && files.every(isFolded);
  const total = (what) => (files || []).reduce((sum, file) => sum + (file[what] || 0), 0);
  return (
    <section className="file-pane all-changes" aria-label="All changes">
      <header className="file-bar">
        <Icon name="file-diff" />
        <span className="all-title">{files ? `${files.length} changed ${files.length === 1 ? 'file' : 'files'}` : 'All changes'}</span>
        {files?.length > 0 && <Counts added={total('added')} removed={total('removed')} />}
        <span className="grow" />
        {review && <SendNotes review={review} tool={tool} />}
        {files?.length > 0 && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setFolds(Object.fromEntries(files.map((file) => [file.path, !allFolded])))}
          >
            {allFolded ? 'Unfold all' : 'Fold all'}
          </button>
        )}
        <button type="button" className="icon-btn" aria-label="Close all changes" title="Back to the terminals" onClick={onClose}>
          <Icon name="x" />
        </button>
      </header>
      {!files ? (
        <p className="muted pad">Reading…</p>
      ) : files.length === 0 ? (
        <p className="muted pad">Nothing changed yet.</p>
      ) : (
        <div className="all-scroll" ref={scroller}>
          {files.map((file) => (
            <ChangedFile
              key={file.path}
              workspaceId={workspaceId}
              file={file}
              folded={isFolded(file)}
              review={review}
              scroller={scroller}
              near={near}
              loaders={loaders}
              scheduler={scheduler}
              onFold={(folded) => setFolds((was) => ({ ...was, [file.path]: folded }))}
              onOpen={onOpen}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function ChangedFile({ workspaceId, file, folded, review, scroller, near, loaders, scheduler, onFold, onOpen }) {
  const { path, stamp } = file;
  const section = useRef(null);
  const [isNear, setNear] = useState(false);
  const [read, setRead] = useState(null); // { stamp, info } or { stamp, error }

  useEffect(() => {
    const set = near.current;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) set.add(path);
        else set.delete(path);
        setNear(entry.isIntersecting);
      },
      { root: scroller.current, rootMargin: '800px 0px' },
    );
    watch.observe(section.current);
    return () => {
      watch.disconnect();
      set.delete(path);
    };
  }, [near, path, scroller]);

  const load = useCallback(
    () =>
      call('file:read', { id: workspaceId, path }).then(
        (info) => setRead({ stamp, info }),
        (err) => setRead({ stamp, error: err.message }),
      ),
    [workspaceId, path, stamp],
  );
  useEffect(() => {
    const all = loaders.current;
    all.set(path, load);
    return () => {
      if (all.get(path) === load) all.delete(path);
    };
  }, [loaders, path, load]);
  const readStamp = read?.stamp;
  useEffect(() => {
    // git said it is not text: there is nothing to read
    if (isNear && !folded && readStamp !== stamp && file.added !== null) scheduler.rerequest(path, { viewportOnly: true });
  }, [isNear, folded, readStamp, stamp, file.added, path, scheduler]);

  const info = read?.info;
  const drawable = info && !info.binary && !info.tooLarge && (typeof info.text === 'string' || typeof info.base === 'string');
  const count = (review?.notes || []).filter((n) => n.filePath === path).length;
  return (
    <article className="change" ref={section} aria-label={path}>
      <header className="change-bar">
        <button
          type="button"
          className="change-fold"
          aria-expanded={!folded}
          aria-label={`${folded ? 'Unfold' : 'Fold'} ${path}`}
          onClick={() => onFold(!folded)}
        >
          <Icon name={folded ? 'chevron-right' : 'chevron-down'} size={13} />
          <span className="file-name mono" title={path}>
            <bdi>{path}</bdi>
          </span>
        </button>
        <span className={`chip ${file.status === 'A' ? 'chip-ok' : ''}`}>{KIND[file.status]}</span>
        <Counts added={file.added} removed={file.removed} />
        {count > 0 && (
          <span className="change-notes" title={`${count} ${count === 1 ? 'note' : 'notes'} on this file`}>
            <Icon name="message-square" size={12} label="Notes" /> {count}
          </span>
        )}
        <span className="grow" />
        {file.status !== 'D' && (
          <button type="button" className="btn btn-sm" onClick={() => onOpen(path)}>
            Open
          </button>
        )}
      </header>
      {folded ? (
        startsFolded(file) && <p className="muted change-said">A large change, folded to keep the others near. Unfold it to read it.</p>
      ) : file.added === null || (info && !drawable) ? (
        <p className="muted change-said">
          {info?.missing ? 'This file is no longer there.' : 'This file is not text, or too large to show here.'}
        </p>
      ) : read?.error ? (
        <p className="muted change-said">{read.error}</p>
      ) : (
        <Change file={file} info={info || null} isNear={isNear} review={review} />
      )}
    </article>
  );
}

/** The change of one file, drawn while it is near the screen; its room is kept while it is not. */
function Change({ file, info, isNear, review }) {
  const { path } = file;
  const host = useRef(null);
  const editor = useRef(null);
  const [room, setRoom] = useState(() => Math.round(Math.min(file.added + file.removed + 6, 60) * LINE));
  const notes = useNotesInEditor({ review, path });
  const { layer, show } = notes;
  const removed = Boolean(info?.missing);
  // a note being written stays, however far the person looks for what to write in it
  const drawn = Boolean(info) && (isNear || notes.writing);
  const latest = useRef(info);
  latest.current = info;
  useLayoutEffect(() => {
    if (!drawn) return undefined;
    const at = host.current;
    const made = createEditor({
      parent: at,
      path,
      text: latest.current.text ?? '',
      base: latest.current.base,
      readOnly: true,
      collapse: true,
      extensions: review && !removed ? [FOR_READING, layer] : [],
    });
    editor.current = made;
    show(made);
    return () => {
      setRoom(at.offsetHeight);
      show(null);
      made.destroy();
      editor.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what the file says is fed below, without a new editor
  }, [drawn, path, removed, layer, show]);
  // the coding tool wrote the file again: the same editor shows it
  const shownBase = useRef(null);
  useEffect(() => {
    if (!editor.current || !info) return;
    editor.current.setText(info.text ?? '');
    if (shownBase.current !== null && shownBase.current !== info.base) editor.current.setBase(info.base);
    shownBase.current = info.base;
  }, [info]);
  return (
    <>
      <div className="change-editor" ref={host} style={drawn ? undefined : { height: room }}>
        {!info && <p className="muted change-said">Reading…</p>}
      </div>
      {notes.zones}
    </>
  );
}
