'use strict';

/**
 * keys.js — the keyboard shortcuts of the app, which the person can change: each action of the menus and of
 * "go to anything" has a standard shortcut (or none), and a shortcut of the person's own is kept in their settings
 * in its place. A shortcut is written the way Electron reads one ("CmdOrCtrl+Shift+T"); one the system already
 * uses is refused, and so is one another action has.
 * (After the idea of Orca's keyboard shortcut settings: stablyai/orca, MIT: NOTICE.md.)
 */

/**
 * The actions, in the order of the menus. `menu`: which menu holds it ('build', 'view'; 'app' for Settings, which
 * the system puts in the app's own menu on a Mac). `group`: how Settings lists them. `sep`: a line above it.
 * `main`: done by the main process itself (ctx[id]). `stay`: done where the person is, never by taking them to the
 * Build place. `role`: a standard item of the system's menus, whose shortcut the person may still change.
 */
const BUILD_ACTIONS = [
  { id: 'new-agent', label: 'New coding tool session', keys: 'CmdOrCtrl+T', group: 'Coding tool' },
  { id: 'resume-agent', label: 'Continue the last session', keys: 'CmdOrCtrl+Shift+R', group: 'Coding tool' },
  { id: 'new-terminal', label: 'New terminal', keys: 'CmdOrCtrl+Shift+T', group: 'Terminals' },
  { id: 'close-terminal', label: 'Close this terminal', keys: 'CmdOrCtrl+Shift+W', group: 'Terminals' },
  { id: 'split', label: 'Split the terminals', keys: 'CmdOrCtrl+D', group: 'Terminals' },
  { id: 'split-more', label: 'One more terminal beside these', keys: null, group: 'Terminals' },
  { id: 'next-terminal', label: 'Next terminal', keys: 'Ctrl+Tab', group: 'Terminals' },
  { id: 'previous-terminal', label: 'Previous terminal', keys: 'Ctrl+Shift+Tab', group: 'Terminals' },
  { id: 'toggle-chat', label: 'Chat or terminal', keys: 'CmdOrCtrl+Shift+C', group: 'Coding tool' },
  { id: 'find', label: 'Find in this terminal…', keys: 'CmdOrCtrl+F', stay: true, group: 'Terminals' },
  { id: 'sessions', label: 'Earlier conversations…', keys: 'CmdOrCtrl+Shift+E', group: 'Coding tool' },
  { id: 'search', label: 'Find in earlier conversations…', keys: 'CmdOrCtrl+Shift+F', group: 'Coding tool' },
  { id: 'fork', label: 'Continue in a new chat from here…', keys: null, group: 'Coding tool' },
  { id: 'pin', label: 'Pin or unpin this chat', keys: 'CmdOrCtrl+Alt+P', group: 'Coding tool' },
  { id: 'rename', label: 'Rename this chat', keys: 'F2', group: 'Coding tool' },
  { id: 'schedules', label: 'On a schedule…', keys: null, group: 'Coding tool' },
  { id: 'orchestrate', label: 'Tell the tool it can start others', keys: null, group: 'Coding tool', palette: true },
  { id: 'commands', label: 'Commands of this project…', keys: 'CmdOrCtrl+Shift+M', group: 'Folder' },
  { id: 'kit', label: 'Skills and servers of the coding tools…', keys: null, group: 'Coding tool' },
  { id: 'customize', label: 'Your coding tool’s setup…', keys: null, main: true, group: 'Coding tool' },
  { id: 'point', label: 'Point at something in the preview', keys: 'CmdOrCtrl+Shift+P', main: true, group: 'Folder' },
  { id: 'git-review', label: 'Git history and changes…', keys: null, group: 'Folder' },
  { id: 'browser', label: 'Browser pane', keys: 'CmdOrCtrl+Shift+L', sep: true, group: 'Folder' },
  { id: 'address', label: 'The address of the browser pane…', keys: 'CmdOrCtrl+L', stay: true, group: 'Folder' },
  { id: 'close-file', label: 'Close the file in front', keys: null, group: 'Folder' },
  { id: 'reopen-file', label: 'Reopen the last closed file', keys: null, group: 'Folder' },
  { id: 'board', label: 'All the work at a glance', keys: 'CmdOrCtrl+Shift+B', sep: true, group: 'Work' },
  { id: 'usage', label: 'How much the coding tools were used…', keys: null, group: 'Work' },
  { id: 'cleanup', label: 'Clean up finished folders…', keys: null, group: 'Work' },
  { id: 'palette', label: 'Go to anything…', keys: 'CmdOrCtrl+K', group: 'Window' },
  { id: 'add-folder', label: 'Open a folder…', keys: 'CmdOrCtrl+O', group: 'Folder' },
  { id: 'remote', label: 'Open a folder on another computer…', keys: null, group: 'Folder' },
];
const VIEW_ACTIONS = [
  { id: 'view-orkosi', label: 'Orkosi', keys: 'CmdOrCtrl+1', main: true, group: 'Window' },
  { id: 'view-build', label: 'Build on this computer', keys: 'CmdOrCtrl+2', main: true, group: 'Window' },
  { id: 'toggle-rail', label: 'Show or hide the left bar', keys: 'CmdOrCtrl+B', stay: true, sep: true, group: 'Window' },
  { id: 'reload', label: 'Reload Orkosi', keys: 'CmdOrCtrl+R', main: true, group: 'Window' },
  { id: 'back', label: 'Back', keys: 'CmdOrCtrl+[', stay: true, group: 'Window' },
  { id: 'forward', label: 'Forward', keys: 'CmdOrCtrl+]', stay: true, group: 'Window' },
  { id: 'zoom-reset', label: 'Actual size', keys: 'CmdOrCtrl+0', role: 'resetZoom', sep: true, group: 'Window' },
  { id: 'zoom-in', label: 'Zoom in', keys: 'CmdOrCtrl+=', role: 'zoomIn', group: 'Window' },
  { id: 'zoom-out', label: 'Zoom out', keys: 'CmdOrCtrl+-', role: 'zoomOut', group: 'Window' },
  { id: 'fullscreen', label: 'Full screen', keys: null, role: 'togglefullscreen', sep: true, group: 'Window' },
  { id: 'devtools', label: 'Developer tools', keys: 'CmdOrCtrl+Alt+I', main: true, group: 'Window' },
];
const APP_ACTIONS = [{ id: 'settings', label: 'Settings…', keys: 'CmdOrCtrl+,', main: true, group: 'Window' }];

/**
 * ── Actions of the other lanes ──────────────────────────────────────────────────────────────────────────────────
 * Every action another part of the app adds (the queue, find in the conversation, fork, pin, rename, checkpoints,
 * history, stash, the branch picker, the browser pane, file tabs) is registered here, one line each, and is then
 * in the Build menu, in Settings (to be remapped, searched, reset) and refused as a duplicate. The shape of a line:
 *   { id: 'queue-message', label: 'Queue this message', keys: 'CmdOrCtrl+Shift+J', stay: true, group: 'Coding tool' },
 * `id` is what `menu:action` carries to the window; `keys` null for no standard shortcut; `stay: true` when the
 * action is done where the person is (the window hears it without being taken to the Build place); `group` is one
 * of the headings above ('Coding tool', 'Terminals', 'Folder', 'Work', 'Window') or a new one.
 */
const LANE_ACTIONS = [];

const ACTIONS = [...BUILD_ACTIONS, ...LANE_ACTIONS, ...VIEW_ACTIONS, ...APP_ACTIONS].map((a, n) => ({
  menu: n < BUILD_ACTIONS.length + LANE_ACTIONS.length ? 'build' : VIEW_ACTIONS.includes(a) ? 'view' : 'app',
  ...a,
}));

const MODS = ['CmdOrCtrl', 'Ctrl', 'Alt', 'Shift'];
const NAMED = ['Tab', 'Space', 'Up', 'Down', 'Left', 'Right', 'Home', 'End', 'PageUp', 'PageDown'];
const SIGNS = [',', '.', '/', ';', "'", '[', ']', '\\', '-', '=', '`'];
// what the system and the standard items of the menus (edit, window) do with the keyboard: never given to an action
const TAKEN = new Set(
  [
    ...['Q', 'W', 'C', 'V', 'X', 'A', 'Z', 'H', 'M', 'Tab', 'Space'].map((k) => `CmdOrCtrl+${k}`),
    'CmdOrCtrl+Shift+Z',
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

const shortLabel = (label) => label.replace(/…$/, '');

/**
 * @param {{ get: () => Record<string, string>|undefined, set: (keys: Record<string, string>) => void }} deps
 *   the person's own shortcuts, as their settings keep them: action → shortcut, '' for an action left without one
 */
function createKeys({ get, set }) {
  const chosen = () => {
    const kept = get();
    return kept && typeof kept === 'object' ? kept : {};
  };
  /** The action whose own chosen shortcut is `keys`, other than `id`; null for none. */
  const holder = (id, keys) =>
    keys
      ? ACTIONS.find((a) => a.id !== id && chosen()[a.id] && cleanKeys(chosen()[a.id])?.toLowerCase() === keys.toLowerCase()) || null
      : null;
  /** The shortcut of an action now: the person's own when they chose one, else the standard one; null for none. */
  const of = (id) => {
    const action = ACTIONS.find((a) => a.id === id);
    if (!action) return null;
    const own = chosen()[id];
    if (own === '') return null;
    const clean = typeof own === 'string' && cleanKeys(own);
    if (clean) return clean;
    // (an action added since may have a standard shortcut the person already gave to another one: theirs stays)
    return holder(id, action.keys) ? null : action.keys;
  };
  /**
   * Every action with its shortcut, its standard one, its group, and where it stands in the way of another:
   * `conflict` names the action that now holds its standard shortcut (so this one has none), `shared` the actions
   * that have the same shortcut as this one (only a settings file edited by hand can bring that about).
   */
  const list = () =>
    ACTIONS.map((a) => {
      const keys = of(a.id);
      const taken = !keys && a.keys && chosen()[a.id] !== '' ? holder(a.id, a.keys) : null;
      const shared = keys
        ? ACTIONS.filter((b) => b.id !== a.id && of(b.id)?.toLowerCase() === keys.toLowerCase()).map((b) => shortLabel(b.label))
        : [];
      return {
        id: a.id,
        label: shortLabel(a.label),
        keys,
        standard: a.keys,
        group: a.group,
        menu: a.menu,
        conflict: taken ? shortLabel(taken.label) : null,
        shared,
      };
    });
  return {
    of,
    list,
    /**
     * Changes the shortcut of an action. `keys`: a shortcut, '' for none, null for the standard one again.
     * @param {string} id @param {string|null} keys
     */
    change(id, keys) {
      const action = ACTIONS.find((a) => a.id === id);
      if (!action) throw new Error('That is not an action of the menus.');
      const next = { ...chosen() };
      if (keys === null || keys === undefined) delete next[id];
      else if (keys === '') next[id] = '';
      else {
        const clean = cleanKeys(keys);
        if (!clean) throw new Error('That is not a shortcut: hold Cmd or Ctrl (or Alt) and press one more key.');
        if (TAKEN.has(clean.toLowerCase())) throw new Error(`${clean} is already used by the system or the rest of the menu.`);
        const other = ACTIONS.find((a) => a.id !== id && of(a.id)?.toLowerCase() === clean.toLowerCase());
        if (other) throw new Error(`${clean} is already the shortcut of "${shortLabel(other.label)}".`);
        if (clean === action.keys) delete next[id];
        else next[id] = clean;
      }
      // the standard one again may be what another action took meanwhile
      if (keys === null || keys === undefined) {
        const other = holder(id, action.keys);
        if (other) throw new Error(`${action.keys} is now the shortcut of "${shortLabel(other.label)}": change that one first.`);
      }
      set(next);
      return list();
    },
    /** Every action back to its standard shortcut. */
    resetAll() {
      set({});
      return list();
    },
  };
}

/**
 * The actions whose words hold every word of `query` (in their label, their group or their shortcut), in order.
 * Pure, for the search box of Settings. @param {ReturnType<ReturnType<typeof createKeys>['list']>} list
 */
function filterActions(list, query) {
  const words = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return list;
  return list.filter((a) => {
    const text = `${a.label} ${a.group || ''} ${(a.keys || '').replace(/\+/g, ' ')} ${a.keys || ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

module.exports = { createKeys, cleanKeys, filterActions, ACTIONS, BUILD_ACTIONS, VIEW_ACTIONS, APP_ACTIONS, LANE_ACTIONS };
