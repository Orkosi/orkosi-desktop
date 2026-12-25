'use strict';

/**
 * link-targets.js — where a path printed in a terminal leads: a path relative to the terminal's folder, or an
 * absolute one, is a file of the workspace when it lies inside the workspace's folder and is there on the disk.
 * A path that leaves the folder (also through `..`) is nothing the app opens. The place in the file (a line and a
 * column) is kept as it was written, within what a file can have.
 */

const fs = require('node:fs');
const path = require('node:path');

const MOST_PATHS = 40;
const MOST_LENGTH = 1000;

/**
 * The path inside `root` that `text` names from `cwd` (the terminal's folder; the root is tried when that fails),
 * as the workspace writes paths (forward slashes), or null when it leaves the root.
 * @param {string} text @param {{ cwd: string|null, root: string }} where
 */
function relativeTarget(text, { cwd, root }) {
  const written = String(text || '').trim();
  if (!written || written.length > MOST_LENGTH || written.includes('\0')) return null;
  if (written.startsWith('~')) return null; // the home folder is nobody's workspace
  const bases = path.isAbsolute(written) ? [root] : [cwd, root].filter(Boolean);
  for (const base of bases) {
    const full = path.isAbsolute(written) ? path.normalize(written) : path.resolve(base, written);
    const rel = path.relative(root, full);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  }
  return null;
}

/** A line or a column as written, as a whole number a file can have, else null. */
const placeOf = (value, most) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= most ? n : null;
};

/**
 * Which of the paths a terminal shows are files of its workspace. `locate` is the workspace's own rule for a path
 * (files.js: inside the folder, not through a link out of it, not git's own folder): it throws for one that is not.
 * @param {{ path: string, line?: any, column?: any }[]} asked
 * @param {{ cwd: string|null, root: string, locate: (rel: string) => string, exists?: (full: string) => boolean }} where
 *   `locate` answers the full path on the disk; `exists`: whether a file is there (the disk, unless a test says)
 * @returns {{ exists: boolean, rel?: string, line?: number|null, column?: number|null }[]} one answer per path, in order
 */
function targetsOf(asked, { cwd, root, locate, exists = (full) => fs.statSync(full, { throwIfNoEntry: false })?.isFile() === true }) {
  const list = Array.isArray(asked) ? asked.slice(0, MOST_PATHS) : [];
  return list.map((one) => {
    const rel = relativeTarget(one?.path, { cwd, root });
    if (!rel) return { exists: false };
    let full;
    try {
      full = locate(rel);
    } catch {
      return { exists: false };
    }
    if (!full || !exists(full)) return { exists: false };
    return { exists: true, rel, line: placeOf(one.line, 10000000), column: placeOf(one.column, 100000) };
  });
}

module.exports = { relativeTarget, targetsOf, MOST_PATHS };
