/**
 * ReviewNotes.jsx — the notes written on the lines of a folder's files while reading what changed: kept with the
 * folder (main/review-notes.js), shown under their line in the editor and in one list beside the terminals, and
 * handed to the coding tool together as one message.
 *
 * The list and its words follow Orca (https://github.com/stablyai/orca: src/renderer/src/components/right-sidebar/
 * source-control/notes, components/diff-comments and components/editor/review-note-delivery).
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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { noteLayer } from './note-layer.js';
import { lineLabel } from './review-lines.js';
import './review.css';

const NONE = { notes: [], message: '' };
const howMany = (n) => `${n} ${n === 1 ? 'note' : 'notes'}`;

/** What a note says about its place when the lines it was written on are not in the file any more. */
const lostWords = (note) =>
  note.fileMissing
    ? 'This file is no longer there'
    : note.state === 'gone'
      ? 'This line is no longer there'
      : note.state === 'changed'
        ? 'This line was changed or removed'
        : null;

/**
 * The notes of a folder and what can be done with them; null for a folder on another computer, whose files are not
 * here to follow. `tick` changes whenever the folder was read again: its files may have been written.
 */
export function useReviewNotes({ workspaceId, enabled, tick, tool, toast }) {
  const [now, setNow] = useState(NONE);
  const [sending, setSending] = useState(false);
  const asked = useRef(0); // an answer that was overtaken by a later one is not shown
  const ask = useCallback(async (channel, input) => {
    const mine = (asked.current += 1);
    const next = await call(channel, input);
    if (mine === asked.current) setNow({ notes: next.notes, message: next.message });
    return next;
  }, []);
  useEffect(() => {
    if (enabled) ask('review:notes', workspaceId).catch(() => {});
  }, [enabled, workspaceId, tick, ask]);
  const doing = useCallback(
    async (channel, input) => {
      try {
        return await ask(channel, { id: workspaceId, ...input });
      } catch (err) {
        toast(err.message);
        return null;
      }
    },
    [ask, workspaceId, toast],
  );
  const terminal = tool?.id;
  const name = tool?.name;
  const review = useMemo(
    () => ({
      ...now,
      sending,
      add: (note) => doing('review:add', note),
      edit: (note, body) => doing('review:edit', { note, body }),
      remove: (notes) => doing('review:remove', { notes }),
      send: async () => {
        setSending(true);
        const done = await doing('review:send', { terminal });
        setSending(false);
        if (done) toast(`${howMany(done.sent)} sent to ${name}.`, 'ok');
      },
    }),
    [now, sending, doing, terminal, name, toast],
  );
  return enabled ? review : null;
}

/** "Send 3 notes": all of the folder's notes to the coding tool at work in it, as one message. */
export function SendNotes({ review, tool }) {
  const count = review.notes.length;
  if (!count) return null;
  return (
    <button
      type="button"
      className="btn btn-primary btn-sm send-notes"
      disabled={!tool || review.sending}
      title={tool ? `Send them to ${tool.name} as one message` : 'Start a coding tool in this folder first'}
      onClick={review.send}
    >
      <Icon name={review.sending ? 'loader-circle' : 'send'} className={review.sending ? 'spin' : ''} /> Send {howMany(count)}
    </button>
  );
}

/** The field a note is written or changed in: Enter keeps it, Shift+Enter is a new line, Escape leaves. */
function NoteField({ label, words, onWords, action, onKeep, onCancel }) {
  const [busy, setBusy] = useState(false);
  const field = useRef(null);
  useEffect(() => field.current?.focus({ preventScroll: true }), []);
  const keep = async () => {
    if (!words.trim() || busy) return;
    setBusy(true);
    await onKeep(words);
    setBusy(false);
  };
  return (
    <div className="note-write">
      <textarea
        ref={field}
        className="input"
        rows={2}
        aria-label={label}
        placeholder="Write a note for the coding tool"
        value={words}
        onChange={(event) => onWords(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') onCancel();
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          keep();
        }}
      />
      <div className="note-actions">
        <button type="button" className="btn btn-sm" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={keep} disabled={busy || !words.trim()}>
          {action}
        </button>
      </div>
    </div>
  );
}

/** One note: what it says, changed in place or removed. `where`: how its line is said; `onOpen`: go to that line. */
function Note({ note, where, review, onOpen = null }) {
  const [words, setWords] = useState(null); // the changed words while it is being changed
  const lost = lostWords(note);
  const said = lineLabel(note);
  if (words !== null)
    return (
      <NoteField
        label={`Change the note on ${said}`}
        words={words}
        onWords={setWords}
        action="Save"
        onKeep={async (body) => (await review.edit(note.id, body)) && setWords(null)}
        onCancel={() => setWords(null)}
      />
    );
  const inside = (
    <>
      <span className="note-line mono">{where}</span>
      <span className="note-body">
        {note.body}
        {lost && (
          <span className="note-lost">
            <Icon name="circle-alert" size={12} /> {lost}
          </span>
        )}
      </span>
    </>
  );
  return (
    <div className={`note ${lost ? 'is-lost' : ''}`}>
      {onOpen ? (
        <button type="button" className="note-open" onClick={onOpen} title={`Open ${note.filePath}, ${said}`}>
          {inside}
        </button>
      ) : (
        <div className="note-open">{inside}</div>
      )}
      <button
        type="button"
        className="icon-btn"
        aria-label={`Change the note on ${said}`}
        title="Change it"
        onClick={() => setWords(note.body)}
      >
        <Icon name="pencil" size={13} />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Remove the note on ${said}`}
        title="Remove it"
        onClick={() => review.remove([note.id])}
      >
        <Icon name="trash-2" size={13} />
      </button>
    </div>
  );
}

/**
 * Above the list of changed files: the way to read them all in one view, and every note of the folder by its file.
 * @param {{ review: any, tool: any, changed: number, reading: boolean, onOpen: (note: any) => void, onOpenAll: () => void }} props
 */
export function ReviewShelf({ review, tool, changed, reading, onOpen, onOpenAll }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const byFile = useMemo(() => {
    const files = new Map();
    for (const note of review?.notes || []) files.set(note.filePath, [...(files.get(note.filePath) || []), note]);
    return [...files];
  }, [review?.notes]);
  const count = review?.notes.length || 0;
  const clear = () => {
    if (window.confirm(`Remove ${count === 1 ? 'the note' : `all ${count} notes`} of this folder?`))
      review.remove(review.notes.map((n) => n.id));
  };
  return (
    <>
      {changed > 0 && (
        <div className="review-all">
          <button type="button" className={`btn btn-sm ${reading ? 'is-on' : ''}`} onClick={onOpenAll}>
            <Icon name="file-diff" /> Review all changes
          </button>
        </div>
      )}
      {count > 0 && (
        <section className="review-notes" aria-label="Notes on the changes">
          <h3 className="side-title">
            <span>Notes ({count})</span>
            <span className="review-tools">
              <button
                type="button"
                className="icon-btn"
                aria-label="Copy all notes"
                title="Copy all notes"
                onClick={() =>
                  navigator.clipboard.writeText(review.message).then(
                    () => setCopied(true),
                    () => {},
                  )
                }
              >
                <Icon name={copied ? 'check' : 'copy'} size={13} />
              </button>
              <button type="button" className="icon-btn" aria-label="Remove all notes" title="Remove all notes" onClick={clear}>
                <Icon name="trash-2" size={13} />
              </button>
            </span>
          </h3>
          {byFile.map(([path, notes]) => (
            <div key={path} className="review-file">
              <span className="review-path mono" title={path}>
                <bdi>{path}</bdi>
              </span>
              {notes.map((note) => (
                <Note key={note.id} note={note} where={lineLabel(note, true)} review={review} onOpen={() => onOpen(note)} />
              ))}
            </div>
          ))}
          <SendNotes review={review} tool={tool} />
        </section>
      )}
    </>
  );
}

/**
 * The notes of one file inside its editor. Give `layer` to the editor when it is made, call `show(editor)` with it
 * (and with null when it goes), and draw `zones` anywhere in the component.
 * @param {{ review: any, path: string }} opts
 * @returns {{ layer: any[], show: (editor: any) => void, start: (lines: any) => void, writing: boolean, zones: any }}
 */
export function useNotesInEditor({ review, path }) {
  const [editor, show] = useState(null);
  const [draft, setDraft] = useState(null); // the note being written: { key, lineNumber, startLine, words }
  const [hosts] = useState(() => new Map()); // a place in the page for every zone, kept while the editor redraws
  const drafts = useRef(0);
  // the "+" on another line takes the words written so far along
  const start = useCallback((lines) => {
    drafts.current += 1;
    const key = `draft-${drafts.current}`;
    setDraft((was) => ({ ...lines, key, words: was?.words || '' }));
  }, []);
  const [layer] = useState(() => noteLayer({ onAdd: start }));
  // another file: the note that was being written was about the one before
  useEffect(() => setDraft(null), [path]);

  const notes = review?.notes;
  const here = useMemo(() => (notes || []).filter((n) => n.filePath === path && n.state !== 'gone'), [notes, path]);
  const hostOf = (key) => {
    if (!hosts.has(key)) {
      const host = document.createElement('div');
      host.className = 'note-zone';
      hosts.set(key, host);
    }
    return hosts.get(key);
  };
  const places = [
    ...here.map((n) => ({ key: n.id, line: n.lineNumber })),
    ...(draft ? [{ key: draft.key, line: draft.lineNumber, floating: true }] : []),
  ];
  const placed = JSON.stringify(places);
  useEffect(() => {
    const zones = JSON.parse(placed);
    editor?.setZones(zones.map((zone) => ({ ...zone, host: hosts.get(zone.key) })));
    const wanted = new Set(zones.map((zone) => zone.key));
    for (const key of [...hosts.keys()]) if (!wanted.has(key)) hosts.delete(key);
    // (the field was drawn before it had a place on the page: it takes the keys now)
    const last = zones.at(-1);
    if (last?.floating) hosts.get(last.key).querySelector('textarea')?.focus({ preventScroll: true });
  }, [editor, placed, hosts]);

  const keep = async (words) => {
    // the text may have moved under the field since the note was begun
    const lineNumber = editor?.lineOfZone(draft.key) ?? draft.lineNumber;
    const startLine = draft.startLine === undefined ? undefined : Math.max(1, draft.startLine + lineNumber - draft.lineNumber);
    const selectedText = editor?.linesText(startLine ?? lineNumber, lineNumber);
    if (await review.add({ filePath: path, lineNumber, startLine, selectedText, body: words })) setDraft(null);
  };
  const zones = (
    <>
      {here.map((note) => createPortal(<Note note={note} where={`Note, ${lineLabel(note)}`} review={review} />, hostOf(note.id), note.id))}
      {draft &&
        createPortal(
          <NoteField
            label={`Note on ${lineLabel(draft)}`}
            words={draft.words}
            onWords={(words) => setDraft((was) => was && { ...was, words })}
            action="Keep the note"
            onKeep={keep}
            onCancel={() => setDraft(null)}
          />,
          hostOf(draft.key),
          draft.key,
        )}
    </>
  );
  return { layer, show, start, writing: Boolean(draft), zones };
}
