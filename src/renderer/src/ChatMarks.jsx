/**
 * ChatMarks.jsx — the pins and the names of the chats in the left list (Build.jsx draws the rows): what the app
 * keeps about them (main/chat-marks.js), the "Pinned" group at the top of the list, the small pin mark on a row,
 * the row's menu (pin, move among the pinned, rename) and the name field that replaces a row's name while the
 * person changes it. A name is never written into a tool's own files; it is the app's own.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import './chat-marks.css';

const NONE = { pins: [], names: {}, forks: {} };

/** What the app keeps about the chats: the pins in order, the given names, the forks. Follows every change. */
export function useChatMarks() {
  const [marks, setMarks] = useState(NONE);
  useEffect(() => {
    call('chats:marks')
      .then(setMarks)
      .catch(() => {});
    return desktop.on('chats:changed', setMarks);
  }, []);
  return marks;
}

/** Pins or unpins a row or conversation; the list follows through `chats:changed`. */
export const togglePin = (key, pinned, toast) => call('chats:pin', { key, on: !pinned }).catch((err) => toast?.(err.message));

/** The small mark of a pinned row. (No pin among the app's icons: the bookmark is the closest.) */
export function PinMark() {
  return (
    <span className="ws-pin" title="Pinned">
      <Icon name="bookmark" size={11} label="Pinned" />
    </span>
  );
}

/**
 * The group of pinned rows at the top of the list, in the person's order. `draw` draws one line as the rest of
 * the list does. @param {{ lines: object[], draw: (line: object) => any }} props
 */
export function PinnedGroup({ lines, draw }) {
  if (!lines.length) return null;
  return (
    <div className="agent-group pinned-group" data-group="pinned">
      <h3 className="side-title pinned-title">
        <Icon name="bookmark" size={12} /> Pinned
      </h3>
      <ul className="list agent-lines">{lines.map(draw)}</ul>
    </div>
  );
}

/**
 * The menu of a row: pin or unpin, move it among the pinned ones, rename it. `visible`: the keys of the pinned rows
 * as they are shown, in order (a move is said as "before that one"). `open`/`onOpen`: one menu open at a time,
 * kept by the list; a right click on the row opens it too.
 * @param {{ rowKey: string, name: string, pins: string[], visible: string[], canRename: boolean, open: boolean,
 *   onOpen: (open: boolean) => void, onRename: () => void, toast?: (words: string) => void }} props
 */
export function RowMenu({ rowKey, name, pins, visible, canRename, open, onOpen, onRename, toast = null }) {
  const pinned = pins.includes(rowKey);
  const at = visible.indexOf(rowKey);
  const box = useRef(null);
  // a press anywhere else, or Escape, closes it
  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => {
      if (!box.current?.contains(event.target)) onOpen(false);
    };
    const key = (event) => event.key === 'Escape' && onOpen(false);
    document.addEventListener('mousedown', away, true);
    document.addEventListener('keydown', key, true);
    return () => (document.removeEventListener('mousedown', away, true), document.removeEventListener('keydown', key, true));
  }, [open, onOpen]);
  const act = (what) => {
    onOpen(false);
    what().catch((err) => toast?.(err.message));
  };
  const place = (before) => act(() => call('chats:pin-move', { key: rowKey, before }));
  return (
    <span className="row-menu-wrap" ref={box}>
      <button
        type="button"
        className="icon-btn row-more"
        aria-label={`What to do with ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => (event.stopPropagation(), onOpen(!open))}
      >
        <Icon name="ellipsis" size={14} />
      </button>
      {open && (
        <div className="menu row-menu" role="menu" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>
          <button type="button" role="menuitem" onClick={() => act(() => call('chats:pin', { key: rowKey, on: !pinned }))}>
            <Icon name="bookmark" /> {pinned ? 'Unpin' : 'Pin to the top'}
          </button>
          {pinned && at > 0 && (
            <button type="button" role="menuitem" onClick={() => place(visible[at - 1])}>
              <Icon name="arrow-up" /> Move up
            </button>
          )}
          {pinned && at >= 0 && at < visible.length - 1 && (
            <button type="button" role="menuitem" onClick={() => place(visible[at + 2] || null)}>
              <Icon name="arrow-down" /> Move down
            </button>
          )}
          {canRename && (
            <button type="button" role="menuitem" onClick={() => (onOpen(false), onRename())}>
              <Icon name="pencil" /> Rename
            </button>
          )}
        </div>
      )}
    </span>
  );
}

/**
 * The name of a row while it is changed, in place: Enter keeps it, Escape gives up, an empty name goes back to the
 * automatic one. Leaving the field keeps what was written. @param {{ was: string, onDone: (name: string|null) => void }} props
 */
export function NameField({ was, onDone, label = 'Name' }) {
  const [text, setText] = useState(was);
  const done = useRef(false);
  const finish = (value) => {
    if (done.current) return;
    done.current = true;
    onDone(value);
  };
  return (
    <input
      className="input row-name-edit"
      aria-label={label}
      value={text}
      autoFocus
      maxLength={120}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setText(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.preventDefault(), finish(text));
        else if (event.key === 'Escape') (event.preventDefault(), finish(null));
        event.stopPropagation();
      }}
      onBlur={() => finish(text)}
    />
  );
}

/** Keeps a name the person wrote (null: gave up; '': the automatic name again). */
export const keepName = (key, name, toast) =>
  name === null ? Promise.resolve() : call('chats:name', { key, name }).catch((err) => toast?.(err.message));
