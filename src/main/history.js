'use strict';

/**
 * history.js — the commits of the branch in front, in pages: subject, who, when, short id, the ones not yet pushed,
 * where the branch left the main one; one commit with its files and the text of each side for the diff view; a
 * commit undone as a new commit (git revert); the message of the last unpushed commit changed. Search by the words
 * of the subject.
 */

const { textAt, nameStatus } = require('./git-text');

const PAGE = 50;
const MAX_FILES = 300;
const MAINS = ['main', 'master', 'dev', 'develop', 'trunk'];

class HistoryError extends Error {
  /** @param {string} message @param {string} code @param {string[]} [files] */
  constructor(message, code, files = []) {
    super(message);
    this.name = 'HistoryError';
    this.code = code;
    this.files = files;
  }
}

const names = (n) => (n.length <= 4 ? n.join(', ') : `${n.slice(0, 3).join(', ')} and ${n.length - 3} more`);
const wordsOf = (query) =>
  String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8);

/**
 * @param {{ git: { run: Function } }} deps
 */
function createHistory({ git }) {
  const QUIET = ['-c', 'core.quotepath=false'];
  const run = (cwd, args, opts = {}) => git.run([...QUIET, ...args], { cwd, ...opts });
  const tryRun = (cwd, args) => git.run([...QUIET, ...args], { cwd, allowFail: true });
  const has = async (dir, ref) => Boolean((await tryRun(dir, ['rev-parse', '--verify', '--quiet', ref])).trim());

  /** The branch the work is measured against: the remote's default, else the usual names; never the branch itself. */
  async function mainOf(dir, branch) {
    const remoteHead = (await tryRun(dir, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'])).trim();
    // (the local copy of the remote's default branch first, when there is one: the person knows it by that name)
    const local = remoteHead.replace(/^[^/]+\//, '');
    const candidates = [local, ...MAINS, remoteHead, ...MAINS.map((m) => `origin/${m}`)].filter(Boolean);
    for (const name of candidates) {
      if (name === branch || name === `origin/${branch}`) continue;
      if (await has(dir, name)) return name;
    }
    return null;
  }

  /** Where the branch stands: its name, its remote copy, the commits not on it, and where it left the main branch. */
  async function standing(dir) {
    const branch = (await tryRun(dir, ['branch', '--show-current'])).trim() || null;
    const upstream = (await tryRun(dir, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'])).trim() || null;
    const unpushed = new Set(
      upstream
        ? (await tryRun(dir, ['rev-list', '-n', '2000', `${upstream}..HEAD`])).split('\n').filter(Boolean)
        : (await tryRun(dir, ['rev-list', '-n', '2000', 'HEAD'])).split('\n').filter(Boolean),
    );
    const main = await mainOf(dir, branch);
    const fork = main ? (await tryRun(dir, ['merge-base', 'HEAD', main])).trim() || null : null;
    return { branch, upstream, unpushed, main, fork };
  }

  /**
   * One page of the branch's commits, newest first.
   * @param {string} dir @param {{ skip?: number, limit?: number, query?: string }} page
   */
  async function log(dir, { skip = 0, limit = PAGE, query = '' } = {}) {
    const none = { commits: [], more: false, branch: null, upstream: null, main: null, fork: null, empty: true };
    if (!(await has(dir, 'HEAD'))) return none;
    const { branch, upstream, unpushed, main, fork } = await standing(dir);
    const words = wordsOf(query);
    const take = Math.min(Math.max(1, Number(limit) || PAGE), 200);
    const from = Math.max(0, Number(skip) || 0);
    const out = await tryRun(dir, [
      'log',
      '--format=%H%x00%h%x00%an%x00%aI%x00%P%x00%s%x01',
      `-n`,
      String(take + 1),
      `--skip=${from}`,
      ...words.flatMap((w) => ['--grep', w]),
      ...(words.length ? ['-i', '--all-match'] : []),
      'HEAD',
    ]);
    const commits = out
      .split('\x01')
      .map((r) => r.replace(/^\n/, ''))
      .filter((r) => r.includes('\0'))
      .map((r) => {
        const [id, short, who, at, parents, subject] = r.split('\0');
        return {
          id,
          short,
          who,
          at,
          parents: parents ? parents.split(' ').length : 0,
          subject,
          unpushed: unpushed.has(id),
          fork: id === fork,
        };
      })
      // (git searched the whole message; the list is of subjects)
      .filter((c) => words.every((w) => c.subject.toLowerCase().includes(w)));
    return {
      commits: commits.slice(0, take),
      more: commits.length > take,
      branch,
      upstream,
      main,
      fork,
      empty: false,
    };
  }

  /** One commit: its words and its files, each with both texts for the diff view. */
  async function commit(dir, id) {
    if (!/^[0-9a-f]{7,40}$/.test(String(id))) throw new HistoryError('That commit is not known.', 'NO_COMMIT');
    const head = await tryRun(dir, ['log', '-1', '--format=%H%x00%h%x00%an%x00%aI%x00%P%x00%s%x00%b', id]);
    if (!head.trim()) throw new HistoryError('That commit is not in this folder.', 'NO_COMMIT');
    const [full, short, who, at, parents, subject, body] = head.split('\0');
    const first = parents.split(' ').filter(Boolean)[0] || null;
    const raw = first
      ? await tryRun(dir, ['diff-tree', '-r', '-z', '--name-status', '--no-renames', first, full])
      : await tryRun(dir, ['diff-tree', '-r', '-z', '--name-status', '--no-renames', '--no-commit-id', '--root', full]);
    const entries = nameStatus(raw);
    const at_ = (args) => tryRun(dir, args);
    const files = [];
    for (const f of entries.slice(0, MAX_FILES)) {
      files.push({
        path: f.path,
        status: f.status,
        before: f.status === 'A' || !first ? null : await textAt(at_, first, f.path),
        after: f.status === 'D' ? null : await textAt(at_, full, f.path),
      });
    }
    const { unpushed } = await standing(dir);
    return {
      id: full,
      short,
      who,
      at,
      subject,
      body: String(body || '').replace(/\n+$/, ''),
      merge: parents.split(' ').filter(Boolean).length > 1,
      unpushed: unpushed.has(full),
      files,
      more: Math.max(0, entries.length - MAX_FILES),
    };
  }

  /**
   * Undoes a commit as a new commit (git revert). Refused before anything moves when the person's own changes touch
   * the same files; a revert that conflicts is taken back whole and said in words.
   */
  async function revert(dir, id) {
    const about = await commit(dir, id);
    const dirty = (await tryRun(dir, ['status', '--porcelain', '-z', '--untracked-files=no']))
      .split('\0')
      .filter(Boolean)
      .map((l) => l.slice(3));
    const touched = new Set(about.files.map((f) => f.path));
    const clash = dirty.filter((p) => touched.has(p));
    if (clash.length)
      throw new HistoryError(
        `Your own changes in ${names(clash)} would be run over. Keep, discard or put them aside first.`,
        'WOULD_OVERWRITE',
        clash,
      );
    try {
      await run(dir, ['revert', '--no-edit', ...(about.merge ? ['-m', '1'] : []), about.id], { timeout: 120000 });
    } catch (err) {
      const conflicts = (await tryRun(dir, ['diff', '--name-only', '-z', '--diff-filter=U'])).split('\0').filter(Boolean);
      if (await has(dir, 'REVERT_HEAD')) await tryRun(dir, ['revert', '--abort']);
      if (conflicts.length)
        throw new HistoryError(
          `This commit cannot be undone by itself: later commits changed the same lines of ${names(conflicts)}. Nothing was changed.`,
          'CONFLICTS',
          conflicts,
        );
      throw new HistoryError(`git could not undo it: ${err.detail || err.message}. Nothing was changed.`, 'FAILED');
    }
    const made = (await tryRun(dir, ['rev-parse', 'HEAD'])).trim();
    return { reverted: about.id, commit: made, short: (await tryRun(dir, ['rev-parse', '--short', 'HEAD'])).trim() };
  }

  /** Another message for the last commit, when it was not pushed yet (the index and the files stay as they are). */
  async function reword(dir, id, message) {
    const words = String(message ?? '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (!words) throw new HistoryError('Write the message first.', 'EMPTY');
    const head = (await tryRun(dir, ['rev-parse', 'HEAD'])).trim();
    if (!head || !head.startsWith(String(id)))
      throw new HistoryError('Only the last commit can have its message changed here.', 'NOT_LAST');
    const { upstream } = await standing(dir);
    if (upstream) {
      const pushed = await git.run([...QUIET, 'merge-base', '--is-ancestor', head, upstream], { cwd: dir, allowFail: false }).then(
        () => true,
        () => false,
      );
      if (pushed)
        throw new HistoryError(
          'This commit was pushed already: its message cannot be changed without rewriting what others have.',
          'PUSHED',
        );
    }
    if (await has(dir, 'MERGE_HEAD')) throw new HistoryError('A merge is in progress: finish it first.', 'MERGING');
    await run(dir, ['commit', '--amend', '--only', '-q', '-m', words]);
    return commit(dir, (await tryRun(dir, ['rev-parse', 'HEAD'])).trim());
  }

  return { log, commit, revert, reword, standing };
}

module.exports = { createHistory, HistoryError, wordsOf, PAGE };
