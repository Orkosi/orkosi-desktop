'use strict';

/**
 * branches.js — the branches of a folder for the picker of the title line: the local ones (the current marked, the
 * recently used first), the remote ones not yet local, and a switch or a new branch from here. A switch with
 * uncommitted changes is never a silent failure: the window is told to ask (take them along, put them aside first,
 * stay); a branch checked out in another folder says where instead of failing.
 */

const fs = require('node:fs');
const { systemPath } = require('./git');

const MOST = 400;

class BranchError extends Error {
  /** @param {string} message @param {string} code @param {any} [details] */
  constructor(message, code, details = null) {
    super(message);
    this.name = 'BranchError';
    this.code = code;
    this.details = details;
  }
}

/** The branches a person moved to or from, most recent first, out of git's own log of checkouts. */
function recentOf(reflog) {
  const seen = [];
  for (const line of String(reflog || '').split('\n')) {
    const moved = /^checkout: moving from (.+?) to (.+)$/.exec(line.trim());
    if (!moved) continue;
    for (const name of [moved[2], moved[1]]) if (!seen.includes(name)) seen.push(name);
  }
  return seen;
}

const same = (a, b) => {
  try {
    return fs.realpathSync(a) === fs.realpathSync(b);
  } catch {
    return a === b;
  }
};

/**
 * @param {{ git: { run: Function } }} deps
 */
function createBranches({ git }) {
  const run = (cwd, args, opts = {}) => git.run(args, { cwd, ...opts });
  const tryRun = (cwd, args) => git.run(args, { cwd, allowFail: true });

  /**
   * @returns {Promise<{ current: string|null, head: string|null, detached: boolean,
   *   locals: { name: string, short: string, at: string, current: boolean, elsewhere: string|null, upstream: string|null, recent: number }[],
   *   remotes: { name: string, short: string }[] }>}
   */
  async function list(dir) {
    const top = systemPath(await tryRun(dir, ['rev-parse', '--show-toplevel']));
    if (!top) throw new BranchError('This folder is not a git repository.', 'NOT_A_REPO');
    const current = (await tryRun(dir, ['branch', '--show-current'])).trim() || null;
    const head = (await tryRun(dir, ['rev-parse', '--short', '--verify', '--quiet', 'HEAD'])).trim() || null;
    const recent = recentOf(await tryRun(dir, ['reflog', '--format=%gs', '-n', '300']));
    const rank = (name) => {
      const at = recent.indexOf(name);
      return at === -1 ? Number.MAX_SAFE_INTEGER : at;
    };
    const raw = await tryRun(dir, [
      'for-each-ref',
      '--sort=-committerdate',
      '--format=%(refname:short)%00%(objectname:short)%00%(committerdate:iso-strict)%00%(worktreepath)%00%(upstream:short)',
      'refs/heads/',
    ]);
    const locals = raw
      .split('\n')
      .filter(Boolean)
      .slice(0, MOST)
      .map((line) => {
        const [name, short, at, printed, upstream] = line.split('\0');
        const worktree = systemPath(printed);
        return {
          name,
          short,
          at,
          current: name === current,
          elsewhere: worktree && !same(worktree, top) ? worktree : null,
          upstream: upstream || null,
          recent: rank(name),
        };
      })
      .sort((a, b) => Number(b.current) - Number(a.current) || a.recent - b.recent || (a.at < b.at ? 1 : -1));
    const localNames = new Set(locals.map((b) => b.name));
    const remotes = (
      await tryRun(dir, ['for-each-ref', '--sort=-committerdate', '--format=%(refname)%00%(refname:short)', 'refs/remotes/'])
    )
      .split('\n')
      .filter((line) => line && !/\/HEAD$/.test(line.split('\0')[0]))
      .map((line) => line.split('\0')[1])
      .filter((name) => name.includes('/'))
      .map((name) => ({ name, short: name.replace(/^[^/]+\//, '') }))
      .filter((r) => !localNames.has(r.short))
      .slice(0, MOST);
    return { current, head, detached: !current && Boolean(head), locals, remotes };
  }

  /** The tracked changes of the folder (untracked files go along with any switch). */
  const dirtyOf = async (dir) =>
    (await tryRun(dir, ['status', '--porcelain', '-z', '--untracked-files=no']))
      .split('\0')
      .filter(Boolean)
      .map((l) => l.slice(3));

  /**
   * Switches to a branch, makes a new one from here (or from `from`), or takes a remote branch as a local one.
   * `changes`: what to do with uncommitted changes: 'carry' (git takes them along), 'aside' (put aside first), or
   * nothing yet (refused with the code UNCOMMITTED so the window asks).
   * @param {string} dir
   * @param {{ name: string, create?: boolean, from?: string|null, remote?: string|null, changes?: 'carry'|'aside'|null }} what
   * @returns {Promise<{ branch: string, aside: boolean, carried: number }>}
   */
  async function switchTo(dir, { name, create = false, from = null, remote = null, changes = null }) {
    const wanted = String(name || '').trim();
    if (!wanted) throw new BranchError('Name the branch.', 'NO_NAME');
    const ok = await git.run(['check-ref-format', '--branch', wanted], { cwd: dir, allowFail: false }).then(
      () => true,
      () => false,
    );
    if (!ok) throw new BranchError(`“${wanted}” is not a name git takes for a branch (no spaces, no “..”, no “~”, “^”, “:”).`, 'BAD_NAME');
    const current = (await tryRun(dir, ['branch', '--show-current'])).trim() || null;
    if (!create && !remote && wanted === current) return { branch: wanted, aside: false, carried: 0 };
    const known = await list(dir);
    const local = known.locals.find((b) => b.name === wanted);
    if (create && local) throw new BranchError(`There is a branch named “${wanted}” already. Switch to it instead.`, 'EXISTS');
    if (!create && !remote && !local) throw new BranchError(`There is no branch named “${wanted}” here.`, 'NO_BRANCH');
    if (local?.elsewhere)
      throw new BranchError(`“${wanted}” is checked out in ${local.elsewhere}. Open that folder instead.`, 'ELSEWHERE', {
        dir: local.elsewhere,
      });
    if (remote && !known.remotes.some((r) => r.name === remote))
      throw new BranchError(`The remote branch “${remote}” is not known here.`, 'NO_BRANCH');
    if (from && !(await tryRun(dir, ['rev-parse', '--verify', '--quiet', `${from}^{commit}`])).trim())
      throw new BranchError(`“${from}” is not a branch or a commit of this folder.`, 'NO_FROM');
    const dirty = await dirtyOf(dir);
    if (dirty.length && !changes)
      throw new BranchError(
        `${dirty.length} ${dirty.length === 1 ? 'file has' : 'files have'} changes that are in no commit.`,
        'UNCOMMITTED',
        { files: dirty.length },
      );
    let aside = false;
    if (dirty.length && changes === 'aside') {
      await run(dir, ['stash', 'push', '-u', '-q', '-m', `Before switching to ${wanted}`]);
      aside = true;
    }
    const args = create
      ? ['switch', '-q', '-c', wanted, ...(from ? [from] : [])]
      : remote
        ? ['switch', '-q', '-c', wanted, '--track', remote]
        : ['switch', '-q', wanted];
    try {
      await run(dir, args, { timeout: 300000 });
    } catch (err) {
      const said = `${err.detail || ''} ${err.message || ''}`;
      if (/would be overwritten|commit your changes or stash them/i.test(said))
        throw new BranchError(
          `git could not take your changes along: the files you changed are different on “${wanted}”. Put them aside first.`,
          'WOULD_OVERWRITE',
        );
      throw new BranchError(
        `git did not switch: ${err.detail || err.message}${aside ? ' Your changes are put aside, in the list.' : ''}`,
        'FAILED',
      );
    }
    return { branch: wanted, aside, carried: aside ? 0 : dirty.length };
  }

  return { list, switchTo };
}

module.exports = { createBranches, BranchError, recentOf };
