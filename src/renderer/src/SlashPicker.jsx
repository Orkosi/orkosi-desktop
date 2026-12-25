/**
 * SlashPicker.jsx — "/" at the start of the message lists what the person's own coding tool offers: the commands
 * the tool itself named (a chat of the app, once it has spoken) and the person's own commands and skills found in
 * the tool's folders on this computer (main/slash-commands.js reads them; the tool is never run to list them).
 * Filtered as the person types, chosen with the arrows and Enter (or the mouse), closed with Escape. A tool that
 * offers nothing shows nothing.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { chosen, filterCommands, fromWords, slashQuery } from './slash-filter.js';
import './ChatLoop.css';

const FRESH_MS = 20000;

/**
 * What "/" means in the message right now, and the keys while the list is open.
 * @param {{ id: string, draft: string, setDraft: (text: string) => void, input: { current: HTMLTextAreaElement|null } }} o
 */
export function useSlash({ id, draft, setDraft, input }) {
  const [list, setList] = useState(null); // every command of this chat, or null until asked
  const [span, setSpan] = useState(null); // { from, to, q } while a command is being typed
  const [at, setAt] = useState(0);
  const asked = useRef({ id: null, at: 0, promise: null });

  /** The commands of this chat, asked for once in a while (a new file in a folder, a tool that has spoken since). */
  const load = useCallback(() => {
    const had = asked.current;
    if (had.id === id && had.promise && Date.now() - had.at < FRESH_MS) return had.promise;
    const promise = call('chat:commands', { id }).catch(() => []);
    asked.current = { id, at: Date.now(), promise };
    return promise;
  }, [id]);

  /** Called with each change of the message: the list opens or closes. */
  const look = useCallback(
    (text, caret) => {
      const found = slashQuery(text, caret);
      setSpan(found);
      if (!found) return;
      setAt(0);
      load().then((commands) => setList(commands));
    },
    [load],
  );
  useEffect(() => {
    setList(null);
    setSpan(null);
  }, [id]);

  const shown = span && list ? filterCommands(list, span.q) : [];
  const open = Boolean(span) && shown.length > 0;
  const pick = (command) => {
    const got = chosen(draft, span, command);
    setDraft(got.text);
    setSpan(null);
    requestAnimationFrame(() => {
      const el = input.current;
      el?.focus();
      el?.setSelectionRange(got.select[0], got.select[1]);
    });
  };
  /** True when the key was the list's. */
  const keyDown = (event) => {
    if (!open) return false;
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (move) setAt((a) => (a + move + shown.length) % shown.length);
    else if (event.key === 'Enter' || event.key === 'Tab') pick(shown[Math.min(at, shown.length - 1)]);
    else if (event.key === 'Escape') setSpan(null);
    else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };
  return { open, shown, at: Math.min(at, Math.max(0, shown.length - 1)), look, pick, keyDown, close: () => setSpan(null) };
}

/** The list itself, over the message box. */
export default function SlashPicker({ slash }) {
  if (!slash.open) return null;
  return (
    <div className="chat-mention chat-slash" role="listbox" aria-label="Commands">
      {slash.shown.map((c, n) => (
        <button
          key={`${c.from}:${c.name}`}
          type="button"
          role="option"
          aria-selected={n === slash.at}
          className={n === slash.at ? 'is-at' : ''}
          data-command={c.name}
          // the message keeps the keys: a press here must not take them away first
          onMouseDown={(event) => {
            event.preventDefault();
            slash.pick(c);
          }}
        >
          <span className="chat-slash-name">
            /{c.name}
            {c.hint ? <span className="chat-slash-hint"> {c.hint}</span> : null}
          </span>
          <span className="chat-slash-about">
            {c.description ? <span className="chat-slash-words">{c.description}</span> : null}
            <span className="chat-slash-from">
              {c.kind === 'skill' ? (
                <Icon name="sparkles" size={11} />
              ) : c.from === 'tool' ? (
                <Icon name="terminal" size={11} />
              ) : (
                <Icon name="file-text" size={11} />
              )}{' '}
              {fromWords(c)}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
