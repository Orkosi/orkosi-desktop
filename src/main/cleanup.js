'use strict';

/**
 * cleanup.js — the folders this app made whose work is finished, so they can be removed together: a task's folder
 * once Orkosi shipped the task, a branch's folder once its pull request was merged or every commit of it is in the
 * main line of the repository, and a branch's folder nothing was ever changed in.
 *
 * A folder is only ever a candidate when nothing in it is uncommitted and no terminal runs in it. Removing one
 * removes the folder, never the branch: the commits stay in the repository. A folder the person opened themselves
 * is never one of these (the app only forgets such a folder, and that is done from its own menu).
 */

const WHY = Object.freeze({
  shipped: 'Orkosi shipped its task',
  cancelled: 'Its task was cancelled',
  'merged-pr': 'Its pull request was merged',
  'in-main': 'Every commit of it is in the main line',
  untouched: 'Nothing was changed in it',
});
const MOST = 60;

/**
 * @param {{ workspaces: { list: () => any[], status: (id: string) => Promise<any>, remove: (id: string) => Promise<void> },
 *   git: { run: (args: string[], opts: object) => Promise<string> }, exists: (dir: string) => boolean,
 *   running: (workspaceId: string) => boolean, pullState: (workspaceId: string) => Promise<string|null>,
 *   hasScript: (workspaceId: string) => boolean, forget?: (workspaceId: string) => void, budgetMs?: number }} deps
 *   `pullState`: the state of the folder's pull request as its host says it ('MERGED', …), null when there is none
 *   `hasScript`: the project wants a script of its own run before the folder goes
 */
function createCleanup({ workspaces, git, exists, running, pullState, hasScript, forget = () => {}, budgetMs = 20000 }) {
  /** The main line of a repository as its remote names it ("origin/main"), or null. */
  async function mainLineOf(dir) {
    const head = (await git.run(['symbolic-ref', '--short', '-q', 'refs/remotes/origin/HEAD'], { cwd: dir, allowFail: true })).trim();
    if (head) return head;
    for (const name of ['origin/main', 'origin/master', 'origin/dev']) {
      if ((await git.run(['rev-parse', '--verify', '-q', `${name}^{commit}`], { cwd: dir, allowFail: true })).trim()) return name;
    }
    return null;
  }

  /**
   * Why a folder is finished, or null when it is not (or cannot be told).
   * @param {any} ws @param {{ until?: number }} [opts] `until`: after it GitHub is no longer asked
   */
  async function whyOf(ws, { until = Infinity } = {}) {
    const ours = ws.kind !== 'folder' || ws.worktree === true;
    if (!ours || ws.remote || !exists(ws.dir) || running(ws.id)) return null;
    const now = await workspaces.status(ws.id);
    if (!now || now.missing || now.uncommitted > 0) return null;
    if (ws.kind !== 'folder') {
      if (['merged', 'done'].includes(ws.orkosiStatus)) return 'shipped';
      if (ws.orkosiStatus === 'cancelled') return 'cancelled';
      return null; // a task that is still being built, or is with Orkosi's checks and review
    }
    if (!now.ahead) return 'untouched';
    const main = await mainLineOf(ws.dir);
    if (main) {
      // exit 0 says yes; git.run with allowFail answers '' either way, so the count of what is missing is asked for
      const missing = (await git.run(['rev-list', '--count', 'HEAD', `^${main}`], { cwd: ws.dir, allowFail: true })).trim();
      if (missing === '0') return 'in-main';
    }
    // a merge that squashed the commits leaves none of them in the main line: the pull request says it was merged
    if (Date.now() < until && (await pullState(ws.id).catch(() => null)) === 'MERGED') return 'merged-pr';
    return null;
  }

  /** @returns {Promise<{ folders: any[], partial: boolean }>} */
  async function look() {
    const until = Date.now() + budgetMs;
    const folders = [];
    let partial = false;
    for (const ws of workspaces.list().slice(0, MOST)) {
      if (Date.now() > until) partial = true;
      let why;
      try {
        why = await whyOf(ws, { until });
      } catch {
        why = null; // a folder git cannot read is left alone
      }
      if (!why) continue;
      // what git ignores in it (a local settings file, what a build left) is in no commit and goes with the folder
      const ignored = (await git.run(['status', '--porcelain', '--ignored', '--untracked-files=normal'], { cwd: ws.dir, allowFail: true }))
        .split('\n')
        .filter((line) => line.startsWith('!! '))
        .map((line) => line.slice(3).replace(/^"(.*)"$/, '$1'));
      folders.push({
        id: ws.id,
        title: ws.title,
        dir: ws.dir,
        why,
        words: WHY[why],
        // nothing was done in it yet, which is also how a folder made a minute ago looks: offered, not chosen
        chosen: why !== 'untouched',
        script: hasScript(ws.id),
        ignored: ignored.slice(0, 4),
        ignoredMore: Math.max(0, ignored.length - 4),
      });
    }
    return { folders, partial };
  }

  /**
   * Removes the chosen folders that are still finished. @param {string[]} ids
   * @returns {Promise<{ removed: string[], kept: { id: string, why: string }[] }>}
   */
  async function remove(ids) {
    const removed = [];
    const kept = [];
    const wanted = [...new Set((Array.isArray(ids) ? ids : []).map(String))].slice(0, MOST);
    for (const id of wanted) {
      const ws = workspaces.list().find((w) => w.id === id);
      if (!ws) continue;
      try {
        // looked at again: a tool may have started in it, or a file changed, since the list was drawn
        if (!(await whyOf(ws))) throw new Error('It is no longer finished: something runs or changed in it.');
        if (hasScript(id)) throw new Error('Its project has a clean-up script: remove it from its own menu, where the script is shown.');
        await workspaces.remove(id);
        forget(id);
        removed.push(id);
      } catch (err) {
        kept.push({ id, why: err.message });
      }
    }
    return { removed, kept };
  }

  return { look, remove, whyOf, mainLineOf };
}

module.exports = { createCleanup, WHY };
