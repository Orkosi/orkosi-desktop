'use strict';

/**
 * keys.js — the keyboard shortcuts of the Build menu, which the person can change: each action of the menu has a
 * standard shortcut (or none), and a shortcut of the person's own is kept in their settings in its place.
 * A shortcut is written the way Electron reads one ("CmdOrCtrl+Shift+T"); one the system or the rest of the menu
 * already uses is refused, and so is one another action has.
 * (After the idea of Orca's keyboard shortcut settings: stablyai/orca, MIT: NOTICE.md.)
 */

/** The actions of the Build menu, in its order. `sep`: a line above it. `main`: done by the main process itself.
 *  `stay`: done where the person is, never by taking them to the Build place. */
const ACTIONS = [
  { id: 'new-agent', label: 'New coding tool session', keys: 'CmdOrCtrl+T' },
  { id: 'resume-agent', label: 'Continue the last session', keys: 'CmdOrCtrl+Shift+R' },
  { id: 'new-terminal', label: 'New terminal', keys: 'CmdOrCtrl+Shift+T' },
  { id: 'close-terminal', label: 'Close this terminal', keys: 'CmdOrCtrl+Shift+W' },
  { id: 'split', label: 'Split the terminals', keys: 'CmdOrCtrl+D' },
  { id: 'split-more', label: 'One more terminal beside these', keys: null },
  { id: 'next-terminal', label: 'Next terminal', keys: 'Ctrl+Tab' },
  { id: 'previous-terminal', label: 'Previous terminal', keys: 'Ctrl+Shift+Tab' },
  { id: 'toggle-chat', label: 'Chat or terminal', keys: 'CmdOrCtrl+Shift+C' },
  { id: 'find', label: 'Find in this terminal…', keys: 'CmdOrCtrl+F', stay: true },
  { id: 'sessions', label: 'Earlier conversations…', keys: 'CmdOrCtrl+Shift+E' },
  { id: 'search', label: 'Find in earlier conversations…', keys: 'CmdOrCtrl+Shift+F' },
  { id: 'schedules', label: 'On a schedule…', keys: null },
  { id: 'commands', label: 'Commands of this project…', keys: 'CmdOrCtrl+Shift+M' },
  { id: 'kit', label: 'Skills and servers of the coding tools…', keys: null },
  { id: 'point', label: 'Point at something in the preview', keys: 'CmdOrCtrl+Shift+P', main: true },
  { id: 'board', label: 'All the work at a glance', keys: 'CmdOrCtrl+Shift+B', sep: true },
  { id: 'usage', label: 'How much the coding tools were used…', keys: null },
  { id: 'cleanup', label: 'Clean up finished folders…', keys: null },
  { id: 'palette', label: 'Go to anything…', keys: 'CmdOrCtrl+K' },
  { id: 'add-folder', label: 'Open a folder…', keys: 'CmdOrCtrl+O' },
  { id: 'remote', label: 'Open a folder on another computer…', keys: null },
];

const MODS = ['CmdOrCtrl', 'Ctrl', 'Alt', 'Shift'];
const NAMED = ['Tab', 'Space', 'Up', 'Down', 'Left', 'Right', 'Home', 'End', 'PageUp', 'PageDown'];
const SIGNS = [',', '.', '/', ';', "'", '[', ']', '\\', '-', '=', '`'];
// what the system and the rest of the app's menu already do with the keyboard
const TAKEN = new Set(
  [
    ...['Q', 'W', 'C', 'V', 'X', 'A', 'Z', 'H', 'M', 'R', ',', '1', '2', '[', ']', '0', '=', '-', 'Tab', 'Space'].map(
      (k) => `CmdOrCtrl+${k}`,
    ),
    'CmdOrCtrl+Shift+Z',
    'CmdOrCtrl+Alt+I',
    'CmdOrCtrl+Shift+I',
    'CmdOrCtrl+Ctrl+F',
    'Alt+Tab',
    'Alt+F4',
  ].map((k) => k.toLowerCase()),
);

/**
 * A shortcut as it was written, in the one way it is kept: its modifiers in a fixed order, then its key. Null for
 * what is not a shortcut (no key, two keys, a letter with nothing held, a key this app does not take).
 * @param {unknown} text @returns {string|null}
 */
function cleanKeys(text) {
  const parts = String(text ?? '')
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  // "+" itself as the key is written as "Plus"
  const mods = new Set();
  let key = null;
  for (const part of parts) {
    const low = part.toLowerCase();
    const mod =
      low === 'cmdorctrl' || low === 'commandorcontrol' || low === 'cmd' || low === 'command'
        ? 'CmdOrCtrl'
        : low === 'ctrl' || low === 'control'
          ? 'Ctrl'
          : low === 'alt' || low === 'option'
            ? 'Alt'
            : low === 'shift'
              ? 'Shift'
              : null;
    if (mod) {
      mods.add(mod);
      continue;
    }
    if (key) return null;
    if (/^[a-z0-9]$/i.test(part)) key = part.toUpperCase();
    else if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(part)) key = part.toUpperCase();
    else if (SIGNS.includes(part)) key = part;
    else key = NAMED.find((n) => n.toLowerCase() === low) || null;
    if (!key) return null;
  }
  if (!key) return null;
  const held = MODS.filter((m) => mods.has(m));
  // a key alone is typing, and so is one with only Shift held; an F key needs nothing held
  const function_ = /^F\d+$/.test(key);
  if (!function_ && !held.some((m) => m !== 'Shift')) return null;
  return [...held, key].join('+');
}

/**
 * @param {{ get: () => Record<string, string>|undefined, set: (keys: Record<string, string>) => void }} deps
 *   the person's own shortcuts, as their settings keep them: action → shortcut, '' for an action left without one
 */
function createKeys({ get, set }) {
  const chosen = () => {
    const kept = get();
    return kept && typeof kept === 'object' ? kept : {};
  };
  /** The shortcut of an action now: the person's own when they chose one, else the standard one; null for none. */
  const of = (id) => {
    const action = ACTIONS.find((a) => a.id === id);
    if (!action) return null;
    const own = chosen()[id];
    if (own === '') return null;
    const clean = typeof own === 'string' && cleanKeys(own);
    if (clean) return clean;
    // (an action added since may have a standard shortcut the person already gave to another one: theirs stays)
    const theirs = action.keys && ACTIONS.some((a) => a.id !== id && chosen()[a.id] && cleanKeys(chosen()[a.id]) === action.keys);
    return theirs ? null : action.keys;
  };
  const list = () => ACTIONS.map((a) => ({ id: a.id, label: a.label.replace(/…$/, ''), keys: of(a.id), standard: a.keys }));
  return {
    of,
    list,
    /**
     * Changes the shortcut of an action. `keys`: a shortcut, '' for none, null for the standard one again.
     * @param {string} id @param {string|null} keys
     */
    change(id, keys) {
      const action = ACTIONS.find((a) => a.id === id);
      if (!action) throw new Error('That is not an action of the Build menu.');
      const next = { ...chosen() };
      if (keys === null || keys === undefined) delete next[id];
      else if (keys === '') next[id] = '';
      else {
        const clean = cleanKeys(keys);
        if (!clean) throw new Error('That is not a shortcut: hold Cmd or Ctrl (or Alt) and press one more key.');
        if (TAKEN.has(clean.toLowerCase())) throw new Error(`${clean} is already used by the system or the rest of the menu.`);
        const other = ACTIONS.find((a) => a.id !== id && of(a.id)?.toLowerCase() === clean.toLowerCase());
        if (other) throw new Error(`${clean} is already the shortcut of "${other.label.replace(/…$/, '')}".`);
        if (clean === action.keys) delete next[id];
        else next[id] = clean;
      }
      // the standard one again may be what another action took meanwhile
      if (keys === null || keys === undefined) {
        const back = action.keys;
        const other =
          back && ACTIONS.find((a) => a.id !== id && chosen()[a.id] && cleanKeys(chosen()[a.id])?.toLowerCase() === back.toLowerCase());
        if (other) throw new Error(`${back} is now the shortcut of "${other.label.replace(/…$/, '')}": change that one first.`);
      }
      set(next);
      return list();
    },
  };
}

module.exports = { createKeys, cleanKeys, ACTIONS };
