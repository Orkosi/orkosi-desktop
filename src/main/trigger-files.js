'use strict';

/**
 * trigger-files.js — what a folder holds now, for the trigger "when a file changes" (triggers.js): every file under
 * a place of the workspace, each as one key that changes with the file (its path, when it was last written, its
 * size). Two looks compared tell which files were added, written or removed. The folders the list of files leaves
 * out (files.js SKIPPED: .git, node_modules, builds) are left out here too; a link is not followed. A place with
 * more files than MOST is refused in words: the person names a folder inside it instead.
 */

const fs = require('node:fs');
const path = require('node:path');
const { SKIPPED } = require('./files');

const MOST = 5000;

/**
 * The files under `full` (a folder, or one file), as `{ key, words }` events: the key changes when the file does.
 * @param {string} full the place on the disk, already resolved inside the workspace (files.js `place`)
 * @param {string} rel the same place as the workspace knows it ('' for the folder itself)
 * @returns {{ key: string, words: string }[]}
 */
function filesOf(full, rel) {
  const is = fs.lstatSync(full, { throwIfNoEntry: false });
  if (!is) throw new Error(`There is no ${rel || 'folder'} here any more.`);
  const item = (where, stat) => ({ key: `${where}@${Math.round(stat.mtimeMs)}:${stat.size}`, words: `${where} changed.` });
  if (is.isFile()) return [item(rel, is)];
  if (!is.isDirectory()) throw new Error(`${rel} is not a file or a folder.`);
  const found = [];
  const todo = [[full, rel]];
  while (todo.length) {
    const [dir, at] = todo.shift();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue; // a folder that cannot be read is not watched
    }
    for (const entry of entries) {
      if (SKIPPED.has(entry.name)) continue;
      const where = at ? `${at}/${entry.name}` : entry.name;
      if (entry.isDirectory()) todo.push([path.join(dir, entry.name), where]);
      else if (entry.isFile()) {
        const stat = fs.statSync(path.join(dir, entry.name), { throwIfNoEntry: false });
        if (!stat) continue;
        found.push(item(where, stat));
        if (found.length > MOST) {
          throw new Error(`${rel || 'This folder'} has more than ${MOST.toLocaleString('en-GB')} files: name a folder inside it to watch.`);
        }
      }
    }
  }
  return found.sort((a, b) => a.key.localeCompare(b.key));
}

module.exports = { filesOf, MOST };
