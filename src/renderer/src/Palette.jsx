/**
 * Palette.jsx — "go to anything" of the Build place: the folders of work on this computer, what can be done in the
 * one in front, and its files, found by a few letters and chosen with the keyboard.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { openCustomize } from './customize-open.js';

const MAX_SHOWN = 12;

/** Every word of the search is in the text, in any order; an earlier match ranks higher. */
function rank(text, words) {
  const low = text.toLowerCase();
  let score = 0;
  for (const word of words) {
    const at = low.indexOf(word);
    if (at === -1) return -1;
    score += at;
  }
  return score;
}

/**
 * @param {{ workspaces: any[], current: any, toolName: string|null, canResume: boolean, onClose: () => void,
 *   onWorkspace: (id: string) => void, onAction: (action: string) => void, onFile: (path: string) => void }} props
 *   `away`: the box was opened from another place than the work (a page of Orkosi, the settings)
 */
export default function Palette({
  workspaces,
  current,
  toolName,
  canResume,
  pages = [],
  away = false,
  onClose,
  onWorkspace,
  onAction,
  onFile,
}) {
  const [query, setQuery] = useState('');
  const [files, setFiles] = useState([]);
  const [commands, setCommands] = useState({ saved: [], scripts: [] });
  const [at, setAt] = useState(0);
  const list = useRef(null);

  useEffect(() => {
    if (!current) return;
    call('file:list', current.id)
      .then(setFiles)
      .catch(() => {});
    call('cmd:list', current.id)
      .then(setCommands)
      .catch(() => {});
  }, [current]);

  const items = useMemo(() => {
    const all = [];
    if (current) {
      if (toolName) all.push({ kind: 'Do', icon: 'bot', words: `New ${toolName} session`, run: () => onAction('new-agent') });
      if (toolName && canResume)
        all.push({ kind: 'Do', icon: 'undo-2', words: `Continue the last ${toolName} session`, run: () => onAction('resume-agent') });
      all.push({ kind: 'Do', icon: 'clock', words: 'Earlier conversations', run: () => onAction('sessions') });
      if (toolName) all.push({ kind: 'Do', icon: 'calendar-clock', words: 'On a schedule', run: () => onAction('schedules') });
      if (toolName) all.push({ kind: 'Do', icon: 'bot', words: 'Tell the tool it can start others', run: () => onAction('orchestrate') });
      all.push({ kind: 'Do', icon: 'play', words: 'Commands of this project', run: () => onAction('commands') });
      all.push({ kind: 'Do', icon: 'info', words: 'Skills and servers of the coding tools', run: () => onAction('kit') });
      for (const c of commands.saved)
        all.push({ kind: 'Run', icon: 'play', words: c.name, meta: c.line, run: () => onAction(`run:id:${c.id}`) });
      for (const c of commands.scripts)
        all.push({ kind: 'Run', icon: 'play', words: c.line, meta: 'Script of the project', run: () => onAction(`run:script:${c.name}`) });
      all.push({ kind: 'Do', icon: 'terminal', words: 'New terminal', run: () => onAction('new-terminal') });
      all.push({ kind: 'Do', icon: 'copy', words: 'Two terminals side by side', run: () => onAction('split') });
      all.push({ kind: 'Do', icon: 'message-square', words: 'Chat or terminal', run: () => onAction('toggle-chat') });
    }
    all.push({ kind: 'Do', icon: 'search', words: 'Point at something in the preview', run: () => onAction('point') });
    all.push({ kind: 'Do', icon: 'search', words: 'Find in earlier conversations', run: () => onAction('search') });
    all.push({ kind: 'Do', icon: 'list-todo', words: 'All the work at a glance', run: () => onAction('board') });
    all.push({ kind: 'Do', icon: 'trash-2', words: 'Clean up finished folders', run: () => onAction('cleanup') });
    all.push({ kind: 'Do', icon: 'info', words: 'How much the coding tools were used', run: () => onAction('usage') });
    all.push({ kind: 'Do', icon: 'folder-open', words: 'Open a folder of this computer', run: () => onAction('add-folder') });
    all.push({ kind: 'Do', icon: 'plug', words: 'Open a folder on another computer (ssh)', run: () => onAction('remote') });
    all.push({ kind: 'Go to', icon: 'cog', words: 'App settings', run: () => onAction('tab:settings') });
    all.push({
      kind: 'Go to',
      icon: 'pencil',
      words: 'Your coding tool’s setup',
      meta: 'Rules, commands, hooks, servers',
      run: openCustomize,
    });
    // the pages of Orkosi, found by their name once a letter asks for them
    for (const page of pages)
      all.push({ kind: 'Page', icon: page.icon || 'house', words: page.label, meta: page.hint, run: () => onAction(`page:${page.id}`) });
    for (const w of workspaces) {
      if (w.id === current?.id && !away) continue; // (from a page of Orkosi the folder left behind is a place to go to)
      const meta = w.kind === 'folder' ? 'Folder' : `${w.product} · #${w.taskId}`;
      all.push({ kind: 'Go to', icon: w.kind === 'folder' ? 'folder-open' : 'hammer', words: w.title, meta, run: () => onWorkspace(w.id) });
    }
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    // with nothing typed: what there is to do and where to go; the commands come once a letter asks for them
    if (!words.length) return all.filter((item) => item.kind !== 'Run' && item.kind !== 'Page').slice(0, MAX_SHOWN);
    const found = [];
    for (const item of all) {
      const score = rank(`${item.words} ${item.meta || ''}`, words);
      if (score >= 0) found.push({ ...item, score });
    }
    // files only once something is typed: a folder may hold thousands
    for (const file of files) {
      const score = rank(file, words);
      if (score >= 0) found.push({ kind: 'File', icon: 'file-diff', words: file, mono: true, score: score + 50, run: () => onFile(file) });
    }
    return found.sort((a, b) => a.score - b.score || a.words.length - b.words.length).slice(0, MAX_SHOWN);
  }, [query, files, commands, workspaces, current, toolName, canResume, pages, away, onAction, onWorkspace, onFile]);

  useEffect(() => setAt(0), [query]);
  useEffect(() => {
    list.current?.querySelector('.is-at')?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const choose = (item) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div className="overlay palette-overlay" role="dialog" aria-modal="true" aria-label="Go to anything" onClick={onClose}>
      <div className="palette" onClick={(event) => event.stopPropagation()}>
        <input
          className="input palette-input"
          autoFocus
          placeholder="Go to a folder, a file, or something to do"
          aria-label="Go to a folder, a file, or something to do"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onClose();
            else if (event.key === 'ArrowDown') setAt((n) => Math.min(items.length - 1, n + 1));
            else if (event.key === 'ArrowUp') setAt((n) => Math.max(0, n - 1));
            else if (event.key === 'Enter') choose(items[at]);
            else return;
            event.preventDefault();
          }}
        />
        <div className="palette-list" role="listbox" ref={list}>
          {items.length === 0 && <p className="muted pad">Nothing here by that name.</p>}
          {items.map((item, n) => (
            <button
              key={`${item.kind}-${item.words}-${item.meta || ''}`}
              type="button"
              role="option"
              aria-selected={n === at}
              className={`palette-item ${n === at ? 'is-at' : ''}`}
              onMouseEnter={() => setAt(n)}
              onClick={() => choose(item)}
            >
              <Icon name={item.icon} />
              <span className={`palette-words ${item.mono ? 'mono' : ''}`}>
                <bdi>{item.words}</bdi>
              </span>
              {item.meta && <span className="palette-meta">{item.meta}</span>}
              <span className="palette-kind">{item.kind}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
