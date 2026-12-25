/**
 * ChatTodos.jsx — the to-do list the coding tool keeps while it works (Claude Code's own to-do tool), pinned above
 * the message box: what is done, what it is on, what is left, with the count. Folded to one line on a press. It
 * follows the tool's stream live and is rebuilt from the conversation when an earlier one is opened again; it is
 * gone when the conversation has none (chat-todos.js says when).
 */
import { useState } from 'react';
import { Icon } from './icons.jsx';
import { progressWords, statusWords } from './chat-todos.js';
import './ChatLoop.css';

const ICON = { done: 'circle-check', doing: 'circle-dot', todo: 'circle' };

/** @param {{ list: ReturnType<typeof import('./chat-todos.js').todoListOf>, toolName: string }} props */
export default function ChatTodos({ list, toolName }) {
  const [folded, setFolded] = useState(false);
  if (!list) return null;
  const all = list.done === list.total;
  return (
    <div className={`chat-todos ${folded ? 'is-folded' : ''}`} role="region" aria-label={`${toolName}'s to-do list`}>
      <button type="button" className="chat-todos-head" aria-expanded={!folded} onClick={() => setFolded((f) => !f)}>
        <Icon name="list-todo" size={13} />
        <span className="chat-todos-title">{all ? 'All done' : folded && list.doing ? list.doing : `${toolName}'s to-do list`}</span>
        <span className="chat-todos-count" title={`${list.done} of ${list.total} done`}>
          {progressWords(list)}
        </span>
        <Icon name={folded ? 'chevron-right' : 'chevron-down'} size={12} />
      </button>
      {!folded && (
        <ol className="chat-todos-list">
          {list.todos.map((t, n) => (
            <li key={n} className={`chat-todo is-${t.status}`} data-status={t.status}>
              <Icon name={ICON[t.status]} size={13} label={statusWords[t.status]} />
              <span className="chat-todo-words">{t.text}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
