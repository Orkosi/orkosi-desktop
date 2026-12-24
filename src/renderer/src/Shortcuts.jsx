/**
 * Shortcuts.jsx — the keyboard shortcuts of the Build menu, in Settings: each action with its shortcut, which the
 * person changes by pressing the keys they want. While a shortcut is being pressed the menu's own shortcuts are
 * silent (the main process is told), so the keys reach this page instead of doing what they did until now.
 */
import { useCallback, useEffect, useState } from 'react';
import { call } from './desktop.js';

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

/** A shortcut as a person reads it on this computer. */
const shown = (keys) => (keys ? keys.replace('CmdOrCtrl', isMac ? 'Cmd' : 'Ctrl').replace(/\+/g, ' + ') : 'Not set');

export default function Shortcuts({ toast }) {
  const [list, setList] = useState(null);
  const [choosing, setChoosing] = useState(null);
  useEffect(() => {
    call('keys:list')
      .then(setList)
      .catch(() => setList([]));
  }, []);
  const stop = useCallback(() => {
    setChoosing(null);
    call('keys:choosing', false).catch(() => {});
  }, []);
  const change = useCallback(
    (id, keys) =>
      call('keys:set', { id, keys })
        .then((now) => {
          setList(now);
          window.dispatchEvent(new CustomEvent('orkosi:keys', { detail: now })); // a terminal knows its find keys itself
        })
        .catch((err) => toast(err.message)),
    [toast],
  );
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

  if (!list) return null;
  return (
    <div className="card">
      <h2>Keyboard shortcuts</h2>
      <p className="muted">
        The shortcuts of the Build menu. Press one to change it, then the keys you want; Backspace leaves the action without a shortcut,
        Escape leaves it as it is.
      </p>
      <ul className="list shortcuts" aria-label="Keyboard shortcuts">
        {list.map((a) => (
          <li key={a.id} className="shortcut">
            <span className="shortcut-what">{a.label}</span>
            {a.keys !== a.standard && (
              <button type="button" className="link" aria-label={`The standard shortcut for ${a.label}`} onClick={() => change(a.id, null)}>
                Standard{a.standard ? ` (${shown(a.standard)})` : ' (none)'}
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
    </div>
  );
}
