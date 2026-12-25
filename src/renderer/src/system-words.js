/** system-words.js — the name of the system as a person says it, from the name the runtime gives it. */
const NAMES = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };

/** @param {string} platform what `process.platform` says */
export const systemName = (platform) => NAMES[platform] || String(platform || '');

// how a Mac writes the keys that are held, in the order its menus put them (control, option, shift, command)
const MAC_HELD = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', CmdOrCtrl: '⌘' };
const MAC_ORDER = ['Ctrl', 'Alt', 'Shift', 'CmdOrCtrl'];
const MAC_NAMED = { Tab: '⇥', Space: 'Space', Up: '↑', Down: '↓', Left: '←', Right: '→', Home: '↖', End: '↘', PageUp: '⇞', PageDown: '⇟' };
// how Windows and Linux write them: words joined with plus signs, in the order they are usually said
const PC_HELD = { CmdOrCtrl: 'Ctrl', Ctrl: 'Ctrl', Alt: 'Alt', Shift: 'Shift' };
const PC_ORDER = ['CmdOrCtrl', 'Ctrl', 'Alt', 'Shift'];
const PC_NAMED = { PageUp: 'Page Up', PageDown: 'Page Down' };

/**
 * A shortcut as the app keeps it ("CmdOrCtrl+Shift+U") split into the parts the system shows: the keys held, then
 * the key. @param {string|null|undefined} keys @param {string} platform @returns {string[]}
 */
export function keyParts(keys, platform) {
  const parts = String(keys || '')
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return [];
  const mac = platform === 'darwin';
  const held = (mac ? MAC_ORDER : PC_ORDER).filter((m) => parts.includes(m));
  const key = parts.find((p) => !(p in MAC_HELD)) || '';
  const named = mac ? MAC_NAMED : PC_NAMED;
  return [...held.map((m) => (mac ? MAC_HELD[m] : PC_HELD[m])), named[key] || key];
}

/**
 * A shortcut written the way this system writes one in its menus: "⇧⌘U" on a Mac, "Ctrl+Shift+U" on Windows and
 * Linux. '' for none. @param {string|null|undefined} keys @param {string} platform
 */
export const keyWords = (keys, platform) => keyParts(keys, platform).join(platform === 'darwin' ? '' : '+');
