'use strict';

/**
 * stash.js — changes put aside and brought back (git's stash), in plain words: the list of what was put aside (the
 * note, when, how many files, on which branch), a new one with a note, one brought back (kept or dropped), its diff,
 * one dropped. Nothing is lost: bringing one back that would run over the person's own changes is refused before
 * git touches anything, and one that comes back with conflicts stays in the list with the files named.
 */

const { textAt, nameStatus } = require('./git-text');

const MAX_FILES = 300;

class StashError extends Error {
  /** @param {string} message @param {string} code @param {string[]} [files] */
  constructor(message, code, files = []) {
    super(message);
    this.name = 'StashError';
    this.code = code;
    this.files = files;
  }
}

/** "On main: a note" or "WIP on main: 1a2b3c subject" → the branch and the note (empty for git's own words). */
function partsOf(subject) {
  const own = /^On (.+?): (.*)$/.exec(subject);
  if (own) return { branch: own[1] === '(no branch)' ? null : own[1], note: own[2] };
  const wip = /^WIP on (.+?): [0-9a-f]+ /.exec(subject);
  if (wip) return { branch: wip[1] === '(no branch)' ? null : wip[1], note: '' };
  return { branch: null, note: subject };
}

const names = (n) => (n.length <= 4 ? n.join(', ') : `${n.slice(0, 3).join(', ')} and ${n.length - 3} more`);

/**
 * @param {{ git: { run: Function } }} deps
 */
function createStash({ git }) {
  const QUIET = ['-c', 'core.quotepath=false'];
  const run = (cwd, args, opts = {}) => git.run([...QUIET, ...args], { cwd, ...opts });
  const tryRun = (cwd, args) => git.run([...QUIET, ...args], { cwd, allowFail: true });

  /** The paths a stash holds: the tracked changes and the untracked files it took along. */
  async function pathsOf(dir, id) {
    const tracked = nameStatus(await tryRun(dir, ['diff-tree', '-r', '-z', '--name-status', '--no-renames', `${id}^1`, id]));
    const third = (await tryRun(dir, ['rev-parse', '--verify', '--quiet', `${id}^3`])).trim();
    const untracked = third
      ? (await tryRun(dir, ['ls-tree', '-r', '-z', '--name-only', third]))
          .split('\0')
          .filter(Boolean)
          .map((p) => ({ status: 'A', path: p, untracked: true }))
      : [];
    return { tracked, untracked, third };
  }

  /**
   * @returns {Promise<{ ref: string, id: string, at: string, note: string, branch: string|null, files: number }[]>} newest first
   */
  async function list(dir) {
    const out = await tryRun(dir, ['stash', 'list', '--format=%gd%x00%H%x00%ct%x00%gs']);
    const found = [];
    for (const line of out.split('\n')) {
      const [ref, id, at, subject] = line.split('\0');
      if (!ref || !id) continue;
      const { tracked, untracked } = await pathsOf(dir, id);
      found.push({
        ref,
        id,
        at: new Date(Number(at) * 1000).toISOString(),
        ...partsOf(subject || ''),
        files: tracked.length + untracked.length,
      });
    }
    return found;
  }

  /** Puts the changes of the folder aside, untracked files too, with the person's note. */
  async function push(dir, note = '') {
    const words = String(note ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);
    const before = (await list(dir)).length;
    if (!(await tryRun(dir, ['status', '--porcelain', '-z'])).trim()) throw new StashError('There is nothing to put aside.', 'NOTHING');
    await run(dir, ['stash', 'push', '-u', '-q', ...(words ? ['-m', words] : [])]);
    const now = await list(dir);
    if (now.length !== before + 1) throw new StashError('git did not put the changes aside.', 'FAILED');
    return now[0];
  }

  /** The stash with that id as git names it now ("stash@{2}"): the names shift as others go. */
  async function refOf(dir, id) {
    const found = (await list(dir)).find((s) => s.id === id);
    if (!found) throw new StashError('That is no longer in the list.', 'GONE');
    return found;
  }

  /**
   * Brings one back onto the working tree, kept in the list or dropped once it is back whole. Refused before anything
   * moves when it would run over the person's own changes; with conflicts, the files are named and it stays.
   * @returns {Promise<{ applied: true, dropped: boolean, conflicts: string[] }>}
   */
  async function apply(dir, id, { drop = false } = {}) {
    const found = await refOf(dir, id);
    const { tracked, untracked } = await pathsOf(dir, id);
    const held = new Set([...tracked, ...untracked].map((f) => f.path));
    const dirty = (await tryRun(dir, ['status', '--porcelain', '-z', '--untracked-files=all']))
      .split('\0')
      .filter(Boolean)
      .map((line) => line.slice(3));
    const clash = dirty.filter((p) => held.has(p));
    if (clash.length)
      throw new StashError(
        `Bringing it back would run over your own changes in ${names(clash)}. Keep, discard or put those aside first.`,
        'WOULD_OVERWRITE',
        clash,
      );
    try {
      await run(dir, ['stash', 'apply', '-q', found.id]);
    } catch (err) {
      const conflicts = (await tryRun(dir, ['diff', '--name-only', '-z', '--diff-filter=U'])).split('\0').filter(Boolean);
      if (conflicts.length)
        throw new StashError(
          `It came back with conflicts in ${names(conflicts)}: those files hold both versions, marked. It stays in the list until you drop it.`,
          'CONFLICTS',
          conflicts,
        );
      throw new StashError(`git could not bring it back: ${err.detail || err.message}`, 'FAILED');
    }
    if (drop) await run(dir, ['stash', 'drop', '-q', found.ref]);
    return { applied: true, dropped: drop, conflicts: [] };
  }

  async function drop(dir, id) {
    const found = await refOf(dir, id);
    await run(dir, ['stash', 'drop', '-q', found.ref]);
    return list(dir);
  }

  /** What one holds, file by file, with both texts for the diff view. */
  async function show(dir, id) {
    const found = await refOf(dir, id);
    const { tracked, untracked, third } = await pathsOf(dir, id);
    const at = (args) => tryRun(dir, args);
    const files = [];
    for (const f of [...tracked, ...untracked].slice(0, MAX_FILES)) {
      files.push({
        path: f.path,
        status: f.status,
        before: f.status === 'A' ? null : await textAt(at, `${id}^1`, f.path),
        after: f.status === 'D' ? null : await textAt(at, f.untracked ? third : id, f.path),
      });
    }
    files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    return { ...found, files, more: Math.max(0, tracked.length + untracked.length - MAX_FILES) };
  }

  return { list, push, apply, drop, show };
}

module.exports = { createStash, StashError, partsOf };
