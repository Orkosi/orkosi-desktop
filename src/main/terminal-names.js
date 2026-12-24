'use strict';

/** terminal-names.js — the name of a new terminal of a folder: "Terminal", then "Terminal 2", "Terminal 3", … */

const FIRST = 'Terminal';

/**
 * The name of the next terminal beside `titles` (the names of the terminals the folder has): the lowest free one.
 * @param {string[]} titles
 */
function nextTerminalTitle(titles) {
  const taken = new Set((titles || []).map((t) => String(t || '').trim()));
  if (!taken.has(FIRST)) return FIRST;
  for (let n = 2; ; n += 1) if (!taken.has(`${FIRST} ${n}`)) return `${FIRST} ${n}`;
}

module.exports = { nextTerminalTitle };
