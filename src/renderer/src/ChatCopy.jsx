/**
 * ChatCopy.jsx — copying from a conversation: one message as the person or the tool wrote it, one block of code,
 * and the whole conversation as Markdown (to the clipboard, or saved as a file where the person says). Each is
 * confirmed with the app's quiet notice.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { conversationMarkdown, fileNameOf } from './chat-markdown.js';
import './ChatLoop.css';

/** Puts words on the clipboard; false when the system refused. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(String(text ?? ''));
    return true;
  } catch {
    return false;
  }
}

/**
 * A quiet button that copies `text`. `toast` may be absent (an earlier conversation read again): the copy still
 * happens, the button itself shows a tick for a moment.
 * @param {{ text: string, label: string, toast?: ((words: string, tone?: string) => void)|null, className?: string }} props
 */
export function CopyButton({ text, label, toast = null, className = '' }) {
  const [done, setDone] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className={`icon-btn chat-copy ${done ? 'is-done' : ''} ${className}`}
      aria-label={label}
      title={label}
      onClick={async (event) => {
        event.stopPropagation();
        const ok = await copyText(text);
        if (toast) toast(ok ? 'Copied.' : 'The clipboard could not be written.', ok ? 'ok' : 'error');
        setDone(ok);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setDone(false), 1500);
      }}
    >
      <Icon name={done ? 'check' : 'copy'} size={13} />
    </button>
  );
}

/**
 * A block of code of a message, with its copy button in the corner (the code itself is drawn as it was written).
 * `lang`: the language the fence named, shown as a small label.
 */
export function CodeBlock({ text, className = '', lang = '', toast = null }) {
  return (
    <div className={`chat-code-wrap ${lang ? 'has-lang' : ''}`}>
      {lang && <span className="chat-code-lang">{lang}</span>}
      <pre className={`chat-code ${className}`}>{text}</pre>
      <CopyButton text={text} label="Copy this code" toast={toast} className="chat-code-copy" />
    </div>
  );
}

/**
 * The menu of the whole conversation: copied as Markdown, or saved as a Markdown file.
 * @param {{ title: string|null, toolName: string, items: any[], at?: string|null, toast: (words: string, tone?: string) => void }} props
 */
export function ChatMore({ title, toolName, items, at = null, toast }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => !wrap.current?.contains(event.target) && setOpen(false);
    const key = (event) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', key);
    return () => (window.removeEventListener('mousedown', away), window.removeEventListener('keydown', key));
  }, [open]);
  const markdown = () => conversationMarkdown({ title, toolName, items, at });
  const copyAll = async () => {
    setOpen(false);
    const ok = await copyText(markdown());
    toast(ok ? 'The conversation was copied as Markdown.' : 'The clipboard could not be written.', ok ? 'ok' : 'error');
  };
  const save = async () => {
    setOpen(false);
    try {
      const where = await call('chat:save', { name: fileNameOf(title), text: markdown() });
      if (where) toast(`Saved as ${where.split(/[\\/]/).pop()}.`, 'ok');
    } catch (err) {
      toast(err.message);
    }
  };
  const none = !items.some((i) => i.kind === 'user' || i.kind === 'assistant');
  return (
    <span className="menu-wrap chat-more-wrap" ref={wrap}>
      <button
        type="button"
        className="icon-btn chat-more"
        aria-label="More about this conversation"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Copy or save the conversation"
        disabled={none}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="ellipsis" size={14} />
      </button>
      {open && (
        <div className="menu is-up is-end chat-more-menu" role="menu" aria-label="This conversation">
          <button type="button" role="menuitem" onClick={copyAll}>
            <Icon name="copy" size={14} /> Copy the conversation
          </button>
          <button type="button" role="menuitem" onClick={save}>
            <Icon name="file-down" size={14} /> Save the conversation as Markdown
          </button>
        </div>
      )}
    </span>
  );
}
