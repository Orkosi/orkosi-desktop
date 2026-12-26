/**
 * ChatQueue.jsx — the messages written while the coding tool is still at work, shown above the message box in the
 * order they will go: each one can be changed, moved, removed or sent now. They are sent one by one as each turn
 * of the tool ends (main/chat-queue.js keeps them, also across a switch of chat and a restart of the app). After
 * the person stopped the tool, or after a restart, the queue waits for their word.
 */
import { useRef, useCallback, useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { Dialog } from './Dialogs.jsx';
import { call, desktop } from './desktop.js';
import './ChatLoop.css';

const NONE = { list: [], held: null };

/** The queue of a chat, followed while the chat is open. */
export function useChatQueue(id, toast) {
  const [queue, setQueue] = useState(NONE);
  useEffect(() => {
    let alive = true;
    let received = false;
    setQueue(NONE);
    // These notifications are ordered. A delayed IPC reply can describe a queue
    // that has already changed, or even a chat the person has left.
    const off = desktop.on('chat:queue', (msg) => {
      if (msg.id !== id) return;
      received = true;
      setQueue(msg);
    });
    call('chat:queue', { id, op: 'list' })
      .then((now) => alive && !received && setQueue(now))
      .catch(() => {});
    return () => {
      alive = false;
      off();
    };
  }, [id]);
  const ask = useCallback(
    (op, more = {}) =>
      call('chat:queue', { id, op, ...more }).catch((err) => {
        toast?.(err.message);
        return null;
      }),
    [id, toast],
  );
  return { queue: queue.id === id ? queue : NONE, ask };
}

/** One message waiting its turn. */
function Row({ pause, m, n, total, working, onEdit, onRemove, onMove, onSendNow }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(m.text);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (saving.current) return;
    if (text === m.text) {
      setEditing(false);
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      if (await onEdit(m.id, text)) setEditing(false);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  return (
    <li className="chat-queue-row" data-queued={m.id}>
      <span className="chat-queue-n" aria-hidden="true">
        {n + 1}
      </span>
      {editing ? (
        <textarea
          className="input chat-queue-edit"
          aria-label="The message, to change"
          value={text}
          rows={Math.min(6, text.split('\n').length + 1)}
          autoFocus
          readOnly={busy}
          onChange={(event) => setText(event.target.value)}
          aria-description="Press Enter to save or Escape to cancel."
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setText(m.text);
              setEditing(false);
            } else if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              save();
            }
          }}
        />
      ) : (
        <span className="chat-queue-words" title={m.text}>
          {m.text}
        </span>
      )}
      <span className="chat-queue-actions">
        {editing && (
          <>
            <button type="button" onClick={save}>
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setText(m.text);
                setEditing(false);
              }}
            >
              Cancel
            </button>
          </>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label="Change this message"
          title="Change"
          onClick={async () => {
            if (await pause()) {
              setText(m.text);
              setEditing(true);
            }
          }}
        >
          <Icon name="pencil" size={13} />
        </button>
        <button type="button" className="icon-btn" aria-label="Move up" title="Move up" disabled={n === 0} onClick={() => onMove(m.id, -1)}>
          <Icon name="chevron-up" size={13} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Move down"
          title="Move down"
          disabled={n === total - 1}
          onClick={() => onMove(m.id, 1)}
        >
          <Icon name="chevron-down" size={13} />
        </button>
        <button
          type="button"
          className="btn btn-sm chat-queue-send"
          title={working ? 'Send this one now: the tool is stopped first, with your yes' : 'Send this one now'}
          disabled={editing}
          onClick={() => onSendNow(m)}
        >
          <Icon name="send" size={13} /> Send now
        </button>
        <button
          type="button"
          className="icon-btn chat-queue-x"
          aria-label="Remove this message"
          title="Remove"
          onClick={() => onRemove(m.id)}
        >
          <Icon name="x" size={13} />
        </button>
      </span>
    </li>
  );
}

const heldWords = {
  stopped: 'Held since you stopped it: the next message waits for your word.',
  restart: 'Kept from last time: the next message waits for your word.',
  stale: 'The task changed. Review it and open a new chat.',
  invalid: 'Message not sent. Edit the queued text before retrying.',
  failed: 'The last message could not be given to the tool. Try again when it runs.',
};

/**
 * @param {{ queue: { list: any[], held: string|null }, working: boolean, toolName: string,
 *   ask: (op: string, more?: object) => Promise<any>, sendNow?: any, onAsked?: () => void }} props `sendNow`: a
 *   message just queued with Cmd/Ctrl+Enter, to be asked about at once (`onAsked` once it is)
 */
export default function ChatQueue({ queue, working, toolName, ask, sendNow = null, onAsked = null }) {
  const [sending, setSending] = useState(null); // the message to send now while the tool works: asked first
  useEffect(() => {
    if (!sendNow) return;
    setSending(sendNow);
    onAsked?.();
  }, [sendNow, onAsked]);
  if (!queue.list.length) return null;
  const n = queue.list.length;
  const sendOne = (m) => {
    if (working) setSending(m);
    else ask('send-now', { messageId: m.id });
  };
  return (
    <div className="chat-queue" role="region" aria-label="Messages waiting to be sent">
      <div className="chat-queue-head">
        <Icon name="list" size={13} />
        <span className="chat-queue-title">
          {queue.held ? heldWords[queue.held] || heldWords.stopped : `Next, when ${toolName} has finished`}
        </span>
        <span className="chat-queue-count">{n === 1 ? '1 message' : `${n} messages`}</span>
        {queue.held && (
          <button type="button" className="btn btn-sm" onClick={() => ask('release')}>
            <Icon name="play" size={13} /> Send the next one
          </button>
        )}
      </div>
      <ol className="chat-queue-list">
        {queue.list.map((m, i) => (
          <Row
            pause={() => ask('hold')}
            key={m.id}
            m={m}
            n={i}
            total={n}
            working={working}
            onEdit={(messageId, text) => ask('edit', { messageId, text })}
            onRemove={(messageId) => ask('remove', { messageId })}
            onMove={(messageId, by) => ask('move', { messageId, by })}
            onSendNow={sendOne}
          />
        ))}
      </ol>
      {sending && queue.list.some((message) => message.id === sending.id) && (
        <Dialog
          label="Send now"
          onClose={() => setSending(null)}
          onSubmit={(event) => {
            event.preventDefault();
            const m = sending;
            setSending(null);
            ask('send-now', { messageId: m.id, interrupt: true });
          }}
        >
          <h2>Stop what {toolName} is doing and send this now?</h2>
          <p className="muted">What it is doing in this turn is left where it is. The message goes the moment it has stopped:</p>
          <blockquote className="chat-queue-quote">{sending.text}</blockquote>
          <div className="row end">
            <button type="button" className="btn btn-ghost" onClick={() => setSending(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              <Icon name="circle-stop" /> Stop and send
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
