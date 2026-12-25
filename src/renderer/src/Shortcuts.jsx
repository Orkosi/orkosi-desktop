/**
 * Shortcuts.jsx — every keyboard shortcut of the app, in Settings: each action of the menus and of "go to anything"
 * with its shortcut, which the person changes by pressing the keys they want. Found by a few letters, listed by
 * what they are about, with the standard one back for one action or for all, and a line when two actions stand in
 * each other's way. While a shortcut is being pressed the menu's own shortcuts are silent (the main process is
 * told), so the keys reach this page instead of doing what they did until now. The keys are written the way this
 * system writes them (system-words.js).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { keyWords } from './system-words.js';
import './shortcuts.css';

const isMac = /Mac/i.test(navigator.platform || navigator.userAgent);
const SIGN = {
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};
const NAMED = { Tab: 'Tab', Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
const NAMED_MORE = { Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' };

/** The shortcut a key press means, written the way the app keeps one; null while only modifiers are held. */
export function shortcutOf(event, mac = isMac) {
  const code = event.code || '';
  const key = /^Key[A-Z]$/.test(code)
    ? code.slice(3)
    : /^Digit\d$/.test(code)
      ? code.slice(5)
      : /^F\d{1,2}$/.test(code)
        ? code
        : SIGN[code] || NAMED[code] || NAMED_MORE[code] || null;
  if (!key) return null;
  const held = [];
  if (mac ? event.metaKey : event.ctrlKey) held.push('CmdOrCtrl');
  if (mac && event.ctrlKey) held.push('Ctrl');
  if (event.altKey) held.push('Alt');
  if (event.shiftKey) held.push('Shift');
  return [...held, key].join('+');
}

/** The actions whose words hold every word typed (their name, their group, their keys). Pure. */
export function filterShortcuts(list, query, platform = desktop.platform) {
  const words = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return list;
  const exact = list.filter((a) => a.keys && keyWords(a.keys, platform).toLowerCase() === words.join(' '));
  if (exact.length) return exact;
  return list.filter((a) => {
    const text =
      `${a.label} ${a.group || ''} ${a.keys || ''} ${keyWords(a.keys, platform)} ${(a.keys || '').replace(/\+/g, ' ')}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** The actions in the order of their groups, each group once. Pure. */
export const groupsOf = (list) =>
  [...new Set(list.map((a) => a.group || 'Other'))].map((group) => [group, list.filter((a) => (a.group || 'Other') === group)]);

/** A shortcut as a person reads it on this computer. */
const shown = (keys, platform = desktop.platform) => keyWords(keys, platform) || 'Not set';

export default function Shortcuts({ toast }) {
  const [list, setList] = useState(null);
  const [choosing, setChoosing] = useState(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    call('keys:list')
      .then(setList)
      .catch(() => setList([]));
  }, []);
  const stop = useCallback(() => {
    setChoosing(null);
    call('keys:choosing', false).catch(() => {});
  }, []);
  const took = useCallback((now) => {
    setList(now);
    window.dispatchEvent(new CustomEvent('orkosi:keys', { detail: now })); // a terminal knows its find keys itself
  }, []);
  const change = useCallback(
    (id, keys) =>
      call('keys:set', { id, keys })
        .then(took)
        .catch((err) => toast(err.message)),
    [toast, took],
  );
  const resetAll = () => {
    if (!window.confirm('Every shortcut back to its standard one?')) return;
    call('keys:reset-all')
      .then((now) => (took(now), toast('Every shortcut is the standard one again.', 'ok')))
      .catch((err) => toast(err.message));
  };
  // the keys pressed while one action waits for its shortcut
  useEffect(() => {
    if (!choosing) return undefined;
    const press = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') return stop();
      if (event.key === 'Backspace' || event.key === 'Delete') {
        stop();
        return change(choosing, '');
      }
      const keys = shortcutOf(event);
      if (!keys) return undefined; // only Shift, Cmd, Ctrl or Alt so far
      stop();
      return change(choosing, keys);
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [choosing, change, stop]);
  // leaving the page while one waits gives the menu its shortcuts back
  useEffect(() => () => void call('keys:choosing', false).catch(() => {}), []);

  const found = useMemo(() => (list ? filterShortcuts(list, query) : []), [list, query]);
  const changed = useMemo(() => (list ? list.filter((a) => a.keys !== a.standard).length : 0), [list]);
  if (!list) return null;
  return (
    <div className="card shortcuts-card">
      <div className="row between shortcuts-head">
        <h2>Keyboard shortcuts</h2>
        {changed > 0 && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={resetAll}>
            <Icon name="undo-2" /> Reset all
          </button>
        )}
      </div>
      <p className="muted">
        Every action of the menus and of &ldquo;go to anything&rdquo;. Press one to change it, then the keys you want; Backspace leaves the
        action without a shortcut, Escape leaves it as it is.
      </p>
      <input
        className="input shortcuts-search"
        type="search"
        placeholder="Find an action or a key"
        aria-label="Find a shortcut"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {found.length === 0 && <p className="muted">No action by those words.</p>}
      {groupsOf(found).map(([group, actions]) => (
        <section key={group} className="shortcuts-group" aria-label={group}>
          <h3 className="shortcuts-group-name">{group}</h3>
          <ul className="list shortcuts" aria-label={`Keyboard shortcuts: ${group}`}>
            {actions.map((a) => (
              <li key={a.id} className="shortcut">
                <span className="shortcut-what">
                  <span>{a.label}</span>
                  {a.conflict && (
                    <span className="shortcut-note" role="note">
                      Its standard one, {shown(a.standard)}, is now the shortcut of {a.conflict}.
                    </span>
                  )}
                  {a.shared.length > 0 && (
                    <span className="shortcut-note shortcut-warn" role="note">
                      Conflicts with {a.shared.join(', ')}: both have {shown(a.keys)}.
                    </span>
                  )}
                </span>
                {a.keys !== a.standard && (
                  <button
                    type="button"
                    className="link"
                    aria-label={`The standard shortcut for ${a.label}`}
                    onClick={() => change(a.id, null)}
                  >
                    Reset this one{a.standard ? ` (${shown(a.standard)})` : ' (none)'}
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-sm shortcut-keys ${choosing === a.id ? 'is-on' : ''} ${a.keys ? '' : 'is-unset'}`}
                  aria-label={`Shortcut for ${a.label}`}
                  onClick={() => {
                    if (choosing === a.id) return stop();
                    setChoosing(a.id);
                    return call('keys:choosing', true).catch(() => {});
                  }}
                >
                  {choosing === a.id ? 'Press the keys…' : shown(a.keys)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
