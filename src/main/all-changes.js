'use strict';

/**
 * all-changes.js — every changed file of a workspace with how many lines came and went, for the one view that shows
 * all the changes under each other. Measured against the same commit as the change of a single file (files.js), so
 * the counts are those of what is drawn.
 */

const fs = require('node:fs');
const path = require('node:path');

const MAX_COUNTED = 1.5 * 1024 * 1024; // a new file larger than this is not shown, so its lines are not counted
const MAX_NEW = 2000; // new files counted one by one; beyond that a list like this is no longer read by a person

/** `git diff --numstat -z --no-renames`: path to counts; null counts: git says the file is not text. */
function countsOf(raw) {
  const counts = new Map();
  for (const entry of raw.split('\0')) {
    const [added, removed, ...name] = entry.split('\t');
    if (!name.length) continue;
    counts.set(name.join('\t'), added === '-' ? null : { added: Number(added), removed: Number(removed) });
  }
  return counts;
}

/** `git diff --name-status -z --no-renames`: a letter and a path, in turns. */
function statusesOf(raw) {
  const parts = raw.split('\0');
  const found = [];
  for (let i = 0; i + 1 < parts.length; i += 2) found.push({ status: parts[i][0], path: parts[i + 1] });
  return found;
}

const linesIn = (data) => {
  let lines = 0;
  for (const byte of data) if (byte === 10) lines += 1;
  return data.length > 0 && data[data.length - 1] !== 10 ? lines + 1 : lines;
};

/**
 * @param {{ workspaces: { byId: (id: string) => any }, git: { run: Function },
 *   files: { baseCommit: (ws: any, id: string) => Promise<string|null> } }} deps
 */
function createAllChanges({ workspaces, git, files }) {
  /**
   * @returns {Promise<{ path: string, status: 'A'|'M'|'D', added: number|null, removed: number|null, stamp: string }[]>}
   *   by path; null counts: not text, or too large to be read here; `stamp` is another one when the file, or what it
   *   is compared with, may have changed
   */
  return async function allChanges(id) {
    const ws = workspaces.byId(id);
    if (!ws || !fs.existsSync(ws.dir)) throw new Error('This folder is no longer on this computer.');
    if (ws.remote) throw new Error(`The files of this folder are on ${ws.remote.host}.`);
    const run = (...args) => git.run(args, { cwd: ws.dir, allowFail: true });
    if (!(await run('rev-parse', '--git-dir')).trim()) return [];
    const commit = await files.baseCommit(ws, id);
    const diff = (how) => (commit ? run('diff', how, '-z', '--no-renames', '--no-ext-diff', commit, '--') : '');
    const [numbers, names, news] = await Promise.all([
      diff('--numstat'),
      diff('--name-status'),
      // without any commit everything git knows of is new
      run('ls-files', '-z', '--others', '--exclude-standard', ...(commit ? [] : ['--cached'])),
    ]);
    const stampOf = (name) => {
      try {
        const is = fs.lstatSync(path.join(ws.dir, name));
        return `${commit}:${is.mtimeMs}:${is.size}`;
      } catch {
        return `${commit}:gone`;
      }
    };
    const counts = countsOf(numbers);
    const found = new Map();
    for (const { status, path: name } of statusesOf(names)) {
      const n = counts.get(name) || null;
      const letter = status === 'A' || status === 'D' ? status : 'M';
      found.set(name, { path: name, status: letter, added: n ? n.added : null, removed: n ? n.removed : null, stamp: stampOf(name) });
    }
    for (const name of [...new Set(news.split('\0'))].filter(Boolean).slice(0, MAX_NEW)) {
      let added = null;
      try {
        const full = path.join(ws.dir, name);
        const is = fs.lstatSync(full);
        if (is.isFile() && is.size <= MAX_COUNTED) {
          const data = fs.readFileSync(full);
          if (!data.subarray(0, 8000).includes(0)) added = linesIn(data);
        }
      } catch {
        continue; // gone since git listed it
      }
      // (a file taken out of git but still on the disk is in both lists: it is a changed file, not a removed one)
      const was = found.get(name);
      found.set(name, {
        path: name,
        status: was ? 'M' : 'A',
        added,
        removed: added === null ? null : was?.removed || 0,
        stamp: stampOf(name),
      });
    }
    return [...found.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  };
}

module.exports = { createAllChanges, countsOf, statusesOf };
