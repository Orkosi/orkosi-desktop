/**
 * _r2-send-undo.jsx: the one line that lets a change of the Mailbox be taken back (an archive, a snooze, a move to
 * Spam or the Trash): what was done and the Undo, for a while. The change itself is already made at the server; Undo
 * sends the opposite change (changeNotice's `undo`).
 */
import { useEffect, useState } from 'react';
import { Icon } from '../../kit.jsx';
import './r2-send.css';

export const UNDO_SECONDS = 12;

/** Keeps the last undoable change for a while: `[undoable, keep, forget]`. */
export function useUndoable() {
  const [undoable, setUndoable] = useState(null);
  useEffect(() => {
    if (!undoable) return undefined;
    const timer = setTimeout(() => setUndoable(null), UNDO_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [undoable]);
  return [undoable, setUndoable, () => setUndoable(null)];
}

/** `undoable`: `{ text, ids, undo }` from changeNotice; `onUndo(ids, undo)`. */
export function UndoBar({ undoable, busy, onUndo }) {
  if (!undoable?.undo) return null;
  return (
    <div className="r2-undo" role="status">
      <Icon name="circle-check" />
      <span>{undoable.text}.</span>
      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onUndo(undoable.ids, undoable.undo)}>
        <Icon name="undo-2" /> Undo
      </button>
    </div>
  );
}
