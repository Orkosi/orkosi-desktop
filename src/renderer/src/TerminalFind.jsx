/**
 * TerminalFind.jsx — the find bar over a terminal: the words, the match before and the next one, how many there are,
 * capitals or not, a pattern. Enter goes to the next match, Shift+Enter to the one before, Escape closes the bar.
 *
 * Adapted from Orca (https://github.com/stablyai/orca:
 * src/renderer/src/components/terminal-pane/search/TerminalSearch.tsx).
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
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { shortcutOf } from './Shortcuts.jsx';
import { countWords, findOptions, safeFind, validPattern } from './terminal-find.js';
import './TerminalFind.css';

const NOTHING = { resultIndex: -1, resultCount: 0 };

// the shortcut that opens the bar, as Settings has it now: a terminal takes the keys itself, before its program does
let findKeys = 'CmdOrCtrl+F';
const take = (list) => {
  const mine = list.find((a) => a.id === 'find');
  if (mine) findKeys = mine.keys;
};
window.addEventListener('orkosi:keys', (event) => take(event.detail)); // Settings changed one
export const readFindKeys = () =>
  call('keys:list')
    .then(take)
    .catch(() => {});
export const isFindKeys = (event) => Boolean(findKeys) && shortcutOf(event) === findKeys;

/**
 * @param {{ search: import('@xterm/addon-search').SearchAddon, asked: number, colours: () => { primary: string, background: string },
 *   onClose: () => void }} props `asked`: goes up each time the shortcut is pressed again: the words are selected
 */
export default function TerminalFind({ search, asked, colours, onClose }) {
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [regex, setRegex] = useState(false);
  const [results, setResults] = useState(NOTHING);
  const input = useRef(null);
  const wrong = regex && !validPattern(query);
  const term = wrong ? '' : query;

  const options = useCallback(
    (incremental = false) => findOptions({ caseSensitive, regex, incremental, ...colours() }),
    [caseSensitive, regex, colours],
  );
  const next = () => term && safeFind((t, o) => search.findNext(t, o), term, options());
  const previous = () => term && safeFind((t, o) => search.findPrevious(t, o), term, options());

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [asked]);

  useEffect(() => {
    const counted = search.onDidChangeResults(setResults);
    return () => {
      counted.dispose();
      try {
        search.clearDecorations();
        search.findNext(''); // the match in front stays selected after its marks are gone
      } catch {
        /* the terminal itself was closed */
      }
    };
  }, [search]);

  useEffect(() => {
    // the marks of before are taken away first: the addon keeps them for the same words with other choices
    search.clearDecorations();
    if (term) safeFind((t, o) => search.findNext(t, o), term, options(true));
    else {
      search.findNext('');
      setResults(NOTHING);
    }
  }, [search, term, options]);

  const none = !term || results.resultCount === 0;
  return (
    <div
      className="term-find"
      role="search"
      aria-label="Find in this terminal"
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
        placeholder="Find in this terminal"
        aria-label="Words to find"
        aria-invalid={wrong}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          // (Enter that ends a word being composed is not a press of Enter)
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (event.shiftKey) previous();
          else next();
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
        {wrong ? 'Not a pattern' : query ? countWords(results) : ''}
      </span>
      <button type="button" className="icon-btn" aria-label="Previous match" title="Previous match" disabled={none} onClick={previous}>
        <Icon name="chevron-up" size={14} />
      </button>
      <button type="button" className="icon-btn" aria-label="Next match" title="Next match" disabled={none} onClick={next}>
        <Icon name="chevron-down" size={14} />
      </button>
      <button type="button" className="icon-btn" aria-label="Close the find bar" title="Close" onClick={onClose}>
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}
