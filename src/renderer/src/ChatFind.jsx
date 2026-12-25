/**
 * ChatFind.jsx — the find bar over a conversation, the same bar as the terminal's (TerminalFind.jsx): the words,
 * how many times they stand in the conversation, the match before and the next one (Enter, Shift+Enter),
 * capitals or not, a pattern. Every match is marked in the page, the one in front scrolled into view; a folded
 * step of the tool whose words match is opened so they can be seen. Escape closes the bar and gives the keys back
 * to the message box.
 *
 * The marks are the browser's own highlights (CSS.highlights): nothing of the conversation is rewritten to draw
 * them, so copying and the live text stay as they are.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { isFindKeys } from './TerminalFind.jsx';
import { countWords, matchesIn, nearest, patternOf, step, stepsHolding } from './chat-find.js';
import './TerminalFind.css';
import './ChatLoop.css';

/** The chats whose find bar may be opened from the menu (Workspace.jsx: the Build menu's "Find"). */
const finders = new Map();
export const findInChat = (id) => finders.get(id)?.();
export function useChatFinder(id, open) {
  useEffect(() => {
    finders.set(id, open);
    return () => finders.delete(id);
  }, [id, open]);
}

const EMPTY = new Set();
const MARKS = 'chat-find';
const MARK_AT = 'chat-find-at';
const canMark = () => typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined';

/** The ranges of the pattern in every piece of text under `root`, in the order of the page. */
function rangesIn(root, pattern) {
  const out = [];
  if (!root || !pattern) return out;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue?.trim()) continue;
    if (node.parentElement?.closest('button, [aria-hidden="true"]')) continue;
    for (const m of matchesIn(node.nodeValue, pattern)) {
      const range = document.createRange();
      range.setStart(node, m.start);
      range.setEnd(node, m.end);
      out.push(range);
      if (out.length >= 5000) return out;
    }
  }
  return out;
}

/**
 * @param {{ asked: number, items: any[], root: { current: HTMLElement|null }, onOpen: (ids: Set<string>) => void,
 *   onMoved?: () => void, onClose: () => void }} props `asked`: goes up each time the shortcut is pressed again (the
 *   words are selected); `root`: the scrolling list of the conversation; `onOpen`: the steps that must be open.
 */
export default function ChatFind({ asked, items, root, onOpen, onMoved = null, onClose }) {
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [regex, setRegex] = useState(false);
  const [count, setCount] = useState(0);
  const [at, setAt] = useState(-1);
  const input = useRef(null);
  const ranges = useRef([]);
  const wanted = useRef(null); // the match to go to on the next pass: 'first' | 'keep'
  const pattern = useMemo(() => patternOf(query, { caseSensitive, regex }), [query, caseSensitive, regex]);
  const wrong = Boolean(query) && regex && !pattern;

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [asked]);

  // the steps whose folded words match are opened first; the page then holds every match
  const holding = useMemo(() => (pattern ? stepsHolding(items, pattern) : EMPTY), [items, pattern]);
  useEffect(() => onOpen(holding), [holding, onOpen]);
  useEffect(() => () => onOpen(EMPTY), [onOpen]);

  const scrollTo = useCallback(
    (range) => {
      const box = root.current;
      if (!box || !range) return;
      const r = range.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      if (r.top < b.top + 24 || r.bottom > b.bottom - 24) box.scrollTop += r.top - b.top - box.clientHeight / 2;
      onMoved?.();
    },
    [root, onMoved],
  );

  /** Reads the page again and marks what it finds. */
  const mark = useCallback(() => {
    const found = rangesIn(root.current, pattern);
    ranges.current = found;
    const n = found.length;
    setCount(n);
    setAt((was) => {
      let next;
      if (!n) next = -1;
      else if (wanted.current === 'first' || was < 0) {
        // the first match at or under what is in view
        const box = root.current;
        const top = box ? box.getBoundingClientRect().top : 0;
        next = nearest(
          found.map((r) => r.getBoundingClientRect().top),
          top,
        );
      } else next = Math.min(was, n - 1);
      if (wanted.current && next >= 0) scrollTo(found[next]);
      wanted.current = null;
      if (canMark()) {
        CSS.highlights.set(MARKS, new Highlight(...found));
        CSS.highlights.set(MARK_AT, next >= 0 ? new Highlight(found[next]) : new Highlight());
      }
      return next;
    });
  }, [pattern, root, scrollTo]);

  // new words: the first match near what is in view
  useLayoutEffect(() => {
    wanted.current = 'first';
    mark();
  }, [mark]);
  // the conversation changed under the bar (the tool wrote more, a step was opened): the marks follow
  useEffect(() => {
    const box = root.current;
    if (!box || typeof MutationObserver === 'undefined') return undefined;
    let timer = null;
    const seen = new MutationObserver(() => {
      if (timer) return;
      timer = requestAnimationFrame(() => {
        timer = null;
        mark();
      });
    });
    seen.observe(box, { childList: true, characterData: true, subtree: true });
    return () => {
      seen.disconnect();
      if (timer) cancelAnimationFrame(timer);
    };
  }, [mark, root]);
  // the bar gone: no marks stay
  useEffect(
    () => () => {
      if (canMark()) {
        CSS.highlights.delete(MARKS);
        CSS.highlights.delete(MARK_AT);
      }
    },
    [],
  );

  const go = (by) => {
    const n = ranges.current.length;
    if (!n) return;
    const next = step(at, n, by);
    setAt(next);
    if (canMark()) CSS.highlights.set(MARK_AT, new Highlight(ranges.current[next]));
    scrollTo(ranges.current[next]);
  };

  const none = !pattern || count === 0;
  return (
    <div
      className="term-find chat-find"
      role="search"
      aria-label="Find in this conversation"
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        } else if (isFindKeys(event)) {
          event.preventDefault();
          input.current?.select();
        }
      }}
    >
      <input
        ref={input}
        className="input"
        value={query}
        maxLength={1000}
        spellCheck={false}
        placeholder="Find in this conversation"
        aria-label="Words to find"
        aria-invalid={wrong}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          go(event.shiftKey ? -1 : 1);
        }}
      />
      <button
        type="button"
        className={`icon-btn term-find-text ${caseSensitive ? 'is-on' : ''}`}
        aria-pressed={caseSensitive}
        aria-label="Match capitals"
        title="Match capitals"
        onClick={() => setCaseSensitive((on) => !on)}
      >
        Aa
      </button>
      <button
        type="button"
        className={`icon-btn term-find-text ${regex ? 'is-on' : ''}`}
        aria-pressed={regex}
        aria-label="Search by pattern"
        title="Search by pattern (regular expression)"
        onClick={() => setRegex((on) => !on)}
      >
        .*
      </button>
      <span className={`term-find-count ${wrong ? 'is-wrong' : ''}`} role="status">
        {wrong ? 'Not a pattern' : query ? countWords(at, count) : ''}
      </span>
      <button type="button" className="icon-btn" aria-label="Previous match" title="Previous match" disabled={none} onClick={() => go(-1)}>
        <Icon name="chevron-up" size={14} />
      </button>
      <button type="button" className="icon-btn" aria-label="Next match" title="Next match" disabled={none} onClick={() => go(1)}>
        <Icon name="chevron-down" size={14} />
      </button>
      <button type="button" className="icon-btn" aria-label="Close the find bar" title="Close" onClick={onClose}>
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}
