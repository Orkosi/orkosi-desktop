'use strict';

/**
 * checkpoints.js — a snapshot of a folder's files before each message to the coding tool, so the files can be put
 * back as they were before that message. A snapshot is a commit object made from a temporary index (the person's
 * own index, working tree and branch are never touched) and kept under a ref of the app's own, one series per
 * conversation: refs/worktree/orkosi/checkpoints/<series>/<n>. The refs are per working folder, so a branch folder's
 * series go with the folder, and the objects stay reachable (git's own clean-up keeps them).
 *
 * What a snapshot holds: the tracked files and the untracked ones git does not ignore. Left out, and said so: an
 * untracked file larger than MAX_FILE, and a nested repository (its files belong to its own history). A submodule
 * is kept as the commit it points at, never its files.
 *
 * Restoring puts the files of a snapshot back over the working tree and removes the files that were not there at
 * that snapshot, but only those the app holds in a snapshot (the one kept just before the restore, or a later one of
 * the series), so "undo the restore" brings every one of them back. A file the app never saw (too large, ignored, a
 * nested repository) is never removed. The person's index is left alone: git's status then shows what moved.
 *
 * The shape (a temporary index, write-tree, commit-tree, a ref namespace of the app) follows Orca's checkpoints
 * (https://github.com/stablyai/orca: src/main/native-chat/checkpoints). No code of Orca is in this file.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { textAt, nameStatus } = require('./git-text');
const { systemPath } = require('./git');

const REFS = 'refs/worktree/orkosi/checkpoints';
const MAX_FILE = 10 * 1024 * 1024; // an untracked file larger than this is not in a snapshot (the window says so)
const MAX_IN_SERIES = 60; // older snapshots of a conversation go
const MAX_SERIES = 40; // older conversations' series go
const MAX_DIFF_FILES = 300;
const IDENTITY = {
  GIT_AUTHOR_NAME: 'Orkosi',
  GIT_AUTHOR_EMAIL: 'checkpoints@orkosi.com',
  GIT_COMMITTER_NAME: 'Orkosi',
  GIT_COMMITTER_EMAIL: 'checkpoints@orkosi.com',
};

class CheckpointError extends Error {
  /** @param {string} message @param {string} code */
  constructor(message, code) {
    super(message);
    this.name = 'CheckpointError';
    this.code = code;
  }
}

/** A conversation's id as a piece of a ref name: letters, digits, dot, dash and underscore only. */
function seriesName(series) {
  const clean = String(series ?? '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+|[.-]+$/g, '')
    .replace(/\.lock$/, '-lock')
    .slice(0, 80);
  if (!clean) throw new CheckpointError('A conversation is needed for a snapshot.', 'NO_SERIES');
  return clean;
}

/** The first words of a message, as the list names a snapshot. */
function wordsOf(text, most = 120) {
  const line = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return line.length > most ? `${line.slice(0, most - 1)}…` : line;
}

/** The lines `Key: value` of a snapshot's body. */
function factsOf(body) {
  const facts = {};
  for (const line of String(body || '').split('\n')) {
    const at = line.indexOf(': ');
    if (at > 0) facts[line.slice(0, at)] = line.slice(at + 2);
  }
  return facts;
}

/**
 * @param {{ git: { run: Function } }} deps
 */
function createCheckpoints({ git }) {
  const run = (cwd, args, opts = {}) => git.run(args, { cwd, allowFail: true, ...opts });

  /** The top of the working folder, and whether it has a commit yet. */
  async function repoOf(dir) {
    if (!dir || !fs.existsSync(dir)) throw new CheckpointError('This folder is no longer on this computer.', 'FOLDER_MISSING');
    const top = systemPath(await run(dir, ['rev-parse', '--show-toplevel']));
    if (!top) throw new CheckpointError('This folder is not a git repository, so no snapshot can be kept of it.', 'NOT_A_REPO');
    const head = (await run(top, ['rev-parse', '--verify', '--quiet', 'HEAD'])).trim() || null;
    return { top, head };
  }

  /** The untracked entries that stay out of a snapshot: too large, or a nested repository. */
  function leftOut(top, others) {
    const skipped = [];
    const nested = [];
    for (const name of others) {
      if (!name) continue;
      if (name.endsWith('/')) {
        // (git lists a nested repository as one folder, without looking inside it)
        if (fs.existsSync(path.join(top, name, '.git'))) nested.push(name.slice(0, -1));
        continue;
      }
      try {
        const is = fs.lstatSync(path.join(top, name));
        if (is.isFile() && is.size > MAX_FILE) skipped.push(name);
      } catch {
        // gone since git listed it
      }
    }
    return { skipped, nested };
  }

  /**
   * A tree of the folder as it is now, written into the repository's objects from a temporary index. Nothing of the
   * person's own index changes. @returns {Promise<{ tree: string, skipped: string[], nested: string[] }>}
   */
  async function treeNow(top, head) {
    const index = path.join(os.tmpdir(), `orkosi-checkpoint-${crypto.randomUUID()}.index`);
    const env = { GIT_INDEX_FILE: index };
    try {
      if (head) await git.run(['read-tree', head], { cwd: top, env });
      // (an untracked nested repository is listed as one folder, "vendor/lib/"; every other entry is a file)
      const others = (await git.run(['ls-files', '-z', '--others', '--exclude-standard'], { cwd: top })).split('\0');
      const out = leftOut(top, others);
      const excluded = [...out.skipped, ...out.nested].map((name) => `:(exclude,literal)${name}`);
      await git.run(['-c', 'core.quotepath=false', 'add', '-A', '--ignore-errors', '--', '.', ...excluded], {
        cwd: top,
        env,
        timeout: 300000,
      });
      const tree = (await git.run(['write-tree'], { cwd: top, env })).trim();
      if (!tree) throw new CheckpointError('git did not write the snapshot.', 'NO_TREE');
      return { tree, ...out };
    } finally {
      fs.rmSync(index, { force: true });
      fs.rmSync(`${index}.lock`, { force: true });
    }
  }

  /** The refs of one series, oldest first. */
  const refsOf = async (top, series) =>
    (await run(top, ['for-each-ref', '--format=%(refname)', `${REFS}/${series}/`])).split('\n').filter(Boolean).sort();

  /** Every series of the folder with when it was last added to, oldest first. */
  async function seriesOf(top) {
    const out = await run(top, ['for-each-ref', '--format=%(refname)%00%(creatordate:unix)', `${REFS}/`]);
    const last = new Map();
    for (const line of out.split('\n')) {
      const [ref, at] = line.split('\0');
      if (!ref) continue;
      const name = ref.slice(REFS.length + 1).split('/')[0];
      last.set(name, Math.max(last.get(name) || 0, Number(at) || 0));
    }
    return [...last].sort((a, b) => a[1] - b[1]).map(([name]) => name);
  }

  const dropRef = (top, ref) => run(top, ['update-ref', '-d', ref]);

  /** Old snapshots go so the repository does not grow without end: the oldest of the series, then the oldest series. */
  async function trim(top, series) {
    const refs = await refsOf(top, series);
    for (const ref of refs.slice(0, Math.max(0, refs.length - MAX_IN_SERIES))) await dropRef(top, ref);
    const all = await seriesOf(top);
    for (const old of all.slice(0, Math.max(0, all.length - MAX_SERIES))) {
      if (old === series) continue;
      for (const ref of await refsOf(top, old)) await dropRef(top, ref);
    }
  }

  /**
   * Keeps a snapshot of the folder as it is now, in the series of a conversation.
   * @param {string} dir @param {{ series: string, message?: string, kind?: 'message'|'before-restore', at?: Date }} what
   * @returns {Promise<{ ref: string, commit: string, skipped: string[], nested: string[] }>}
   */
  async function capture(dir, { series, message = '', kind = 'message', at = new Date() }) {
    const name = seriesName(series);
    const { top, head } = await repoOf(dir);
    const { tree, skipped, nested } = await treeNow(top, head);
    const refs = await refsOf(top, name);
    const last = refs.length ? Number(refs[refs.length - 1].split('/').pop()) : 0;
    const ref = `${REFS}/${name}/${String(last + 1).padStart(4, '0')}`;
    const body = [
      `Kind: ${kind}`,
      `Words: ${wordsOf(message)}`,
      `At: ${at.toISOString()}`,
      ...(skipped.length ? [`Skipped: ${JSON.stringify(skipped)}`] : []),
      ...(nested.length ? [`Nested: ${JSON.stringify(nested)}`] : []),
    ].join('\n');
    const commit = (
      await git.run(
        ['commit-tree', tree, ...(head ? ['-p', head] : []), '-m', `Snapshot before: ${wordsOf(message, 72) || kind}`, '-m', body],
        {
          cwd: top,
          env: IDENTITY,
        },
      )
    ).trim();
    await git.run(['update-ref', ref, commit], { cwd: top });
    await trim(top, name);
    return { ref, commit, skipped, nested };
  }

  /**
   * The snapshots of a conversation, newest first, each with how many files differ between it and the folder now.
   * @returns {Promise<{ snapshots: { ref: string, commit: string, at: string, words: string, kind: string, skipped: string[], nested: string[], changed: number }[], base: string|null }>}
   */
  async function list(dir, series) {
    const name = seriesName(series);
    const { top, head } = await repoOf(dir);
    const out = await run(top, ['for-each-ref', '--format=%(refname)%00%(objectname)%00%(contents:body)%01', `${REFS}/${name}/`]);
    const found = out
      .split('\x01')
      .map((record) => record.replace(/^\n/, ''))
      .filter((record) => record.includes('\0'))
      .map((record) => {
        const [ref, commit, body] = record.split('\0');
        const facts = factsOf(body);
        return {
          ref,
          commit,
          at: facts.At || null,
          words: facts.Words || '',
          kind: facts.Kind || 'message',
          skipped: facts.Skipped ? JSON.parse(facts.Skipped) : [],
          nested: facts.Nested ? JSON.parse(facts.Nested) : [],
          changed: 0,
        };
      })
      .sort((a, b) => (a.ref < b.ref ? 1 : -1));
    if (!found.length) return { snapshots: [], base: head };
    const now = await treeNow(top, head);
    for (const s of found) {
      const names = await run(top, ['diff-tree', '-r', '-z', '--name-only', s.commit, now.tree]);
      s.changed = names.split('\0').filter(Boolean).length;
    }
    return { snapshots: found, base: head };
  }

  /**
   * What differs between a snapshot and the folder now, file by file, with both texts for the diff view.
   * @returns {Promise<{ files: { path: string, status: 'A'|'M'|'D', before: string|null, after: string|null }[], more: number }>}
   */
  async function diff(dir, commit) {
    const { top, head } = await repoOf(dir);
    if (!/^[0-9a-f]{40}$/.test(String(commit))) throw new CheckpointError('That snapshot is not known.', 'NO_SNAPSHOT');
    const now = await treeNow(top, head);
    const entries = nameStatus(await run(top, ['diff-tree', '-r', '-z', '--name-status', commit, now.tree]));
    const at = (args) => run(top, args);
    const files = [];
    for (const { status, path: file } of entries.slice(0, MAX_DIFF_FILES)) {
      files.push({
        path: file,
        status,
        before: status === 'A' ? null : await textAt(at, commit, file),
        after: status === 'D' ? null : await textAt(at, now.tree, file),
      });
    }
    return { files, more: Math.max(0, entries.length - MAX_DIFF_FILES) };
  }

  /** The paths of a tree. */
  const pathsOf = async (top, tree) =>
    new Set((await git.run(['ls-tree', '-r', '-z', '--name-only', tree], { cwd: top })).split('\0').filter(Boolean));

  /**
   * Puts the files back as they were at a snapshot, after keeping a snapshot of the present in the same series (the
   * one "undo the restore" goes back to).
   * @returns {Promise<{ before: { ref: string, commit: string }, written: number, removed: string[] }>}
   */
  async function restore(dir, { series, commit }) {
    const name = seriesName(series);
    const { top } = await repoOf(dir);
    if (!/^[0-9a-f]{40}$/.test(String(commit))) throw new CheckpointError('That snapshot is not known.', 'NO_SNAPSHOT');
    // (for-each-ref lists by name, oldest first: the same order as refsOf)
    const known = (await run(top, ['for-each-ref', '--format=%(objectname)', `${REFS}/${name}/`])).split('\n').filter(Boolean);
    const pos = known.indexOf(commit);
    if (pos === -1) throw new CheckpointError('That snapshot is not of this conversation.', 'NO_SNAPSHOT');
    const before = await capture(dir, { series: name, kind: 'before-restore', message: 'Before the restore' });
    const wanted = await pathsOf(top, commit);
    // Only remove paths captured by the undo checkpoint, even if a formerly tracked path is now ignored.
    const held = await pathsOf(top, before.commit);
    const later = [...held].filter((file) => !wanted.has(file));
    for (const file of wanted) {
      if (!held.has(file) && fs.lstatSync(path.join(top, file), { throwIfNoEntry: false }))
        throw new CheckpointError('A file outside the checkpoint would be overwritten: ' + file, 'UNSAVED');
      for (let parent = path.dirname(file); parent !== '.'; parent = path.dirname(parent)) {
        if (fs.lstatSync(path.join(top, parent), { throwIfNoEntry: false })?.isSymbolicLink())
          throw new CheckpointError('A link is in the way of the restore: ' + parent, 'UNSAVED');
      }
    }
    const index = path.join(os.tmpdir(), `orkosi-restore-${crypto.randomUUID()}.index`);
    const env = { GIT_INDEX_FILE: index };
    try {
      await git.run(['read-tree', commit], { cwd: top, env });
      await git.run(['-c', 'core.quotepath=false', 'checkout-index', '-a', '-f', '-q'], { cwd: top, env, timeout: 300000 });
    } finally {
      fs.rmSync(index, { force: true });
      fs.rmSync(`${index}.lock`, { force: true });
    }
    const removed = [];
    for (const p of [...later].sort()) {
      const full = path.join(top, p);
      try {
        if (fs.realpathSync(path.dirname(full)) !== path.dirname(full)) continue;
        if (!fs.lstatSync(full, { throwIfNoEntry: false })) continue;
        fs.rmSync(full, { force: true });
        removed.push(p);
        // a folder left empty goes too, up to the top
        let up = path.dirname(full);
        while (up !== top && fs.existsSync(up) && fs.readdirSync(up).length === 0) {
          fs.rmdirSync(up);
          up = path.dirname(up);
        }
      } catch {
        // (a file another program holds: it stays, and git's status says so)
      }
    }
    return { before: { ref: before.ref, commit: before.commit }, written: wanted.size, removed };
  }

  /** Every series of the folder goes (the folder leaves the list). */
  async function forget(dir) {
    let top;
    try {
      ({ top } = await repoOf(dir));
    } catch {
      return 0;
    }
    const refs = (await run(top, ['for-each-ref', '--format=%(refname)', `${REFS}/`])).split('\n').filter(Boolean);
    for (const ref of refs) await dropRef(top, ref);
    return refs.length;
  }

  return { capture, list, diff, restore, forget };
}

module.exports = { createCheckpoints, CheckpointError, seriesName, wordsOf, factsOf, REFS, MAX_FILE, MAX_IN_SERIES, MAX_SERIES };
