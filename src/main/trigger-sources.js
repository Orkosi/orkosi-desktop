'use strict';

/**
 * trigger-sources.js — what each trigger of triggers.js looks at, through what the app already reads: the open pull
 * requests of the folder's repository (GitHub with gh, GitLab with glab, Bitbucket, Azure DevOps or a Gitea connected
 * in Settings), the pull request of the folder's own branch with its checks, the tasks of the person's products in
 * Orkosi (the public API, while this computer is connected), and the files of the folder on the disk
 * (trigger-files.js). Each answers the events there now, one key each, or throws in words the person can act on.
 */

// the states a task never leaves (backend/lib/task-status.js): one in them is not a task to work on
const OVER = new Set(['done', 'failed', 'cancelled', 'rejected_by_guard', 'platform_fault', 'superseded', 'archived']);
const NO_SERVICE =
  'This folder’s repository is on no service the app can read: GitHub (through gh), GitLab (through glab), or Bitbucket, Azure DevOps or Gitea connected in Settings.';

const oneLine = (text, most) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim()
    .slice(0, most);

/** Why a list of pull requests could not be read, in words; null when it was. */
function refusalOf(found, host) {
  if (!found.available) return NO_SERVICE;
  if (found.why === 'signed-out') return `${host === 'GitLab' ? 'glab' : 'gh'} is not signed in to ${host} on this computer.`;
  if (found.why && found.why !== 'none') return found.why;
  return null;
}

/**
 * @param {{
 *   workspaces: { byId: (id: string) => any },
 *   openPullsOf: (ws: any) => Promise<{ available: boolean, why?: string, host?: string, pulls: any[] }>,
 *   pullOf: (workspaceId: string) => Promise<any>,   the pull request of the folder's branch with its checks (ipc.js)
 *   connected: () => boolean,                        whether this computer is connected to Orkosi
 *   listTasks: (query: { product?: string, limit?: number }) => Promise<any[]>,
 *   place: (workspaceId: string, rel: string) => { full: string, rel: string },   a place inside the folder (files.js), or a throw
 *   filesOf: (full: string, rel: string) => { key: string, words: string }[],
 * }} deps
 */
function createTriggerSources({ workspaces, openPullsOf, pullOf, connected, listTasks, place, filesOf }) {
  const folderOf = (workspaceId) => {
    const ws = workspaces.byId(workspaceId);
    if (!ws) throw new Error('That folder is no longer on this computer.');
    if (ws.remote) throw new Error('A folder on another computer is not watched from here.');
    return ws;
  };
  return {
    /** A pull request opened or updated: one event per pull request and the commit at its head. */
    async pull(workspaceId) {
      const ws = folderOf(workspaceId);
      const found = await openPullsOf(ws);
      // (forges.js names its service; GitLab's answer says `gitlab`; the rest is GitHub, through gh)
      const host = found.host || (found.gitlab ? 'GitLab' : 'GitHub');
      const why = refusalOf(found, host);
      if (why) throw new Error(why);
      return found.pulls.map((p) => ({
        key: `${p.number}@${p.sha || oneLine(p.title, 80)}`,
        words: `Pull request #${p.number} (${oneLine(p.title, 120)}) was opened or updated on ${host}${p.url ? `: ${p.url}` : ''}.`,
      }));
    },
    /** A check of the branch's pull request failing: one event per check, gone when it passes again. */
    async checks(workspaceId) {
      folderOf(workspaceId);
      const pr = await pullOf(workspaceId);
      if (!pr.available) throw new Error(NO_SERVICE);
      if (pr.why === 'signed-out') throw new Error(`${pr.gitlab ? 'glab' : 'gh'} is not signed in on this computer.`);
      if (!pr.found) return []; // no pull request for this branch yet: nothing fails
      const what = pr.gitlab ? 'merge request !' : 'pull request #';
      return (pr.failing || []).map((name) => ({
        key: `${pr.number}:${oneLine(name, 120)}`,
        words: `The check ${oneLine(name, 120)} failed on ${what}${pr.number} of this branch${pr.url ? `: ${pr.url}` : ''}.`,
      }));
    },
    /** A new task in Orkosi: one event per task that is not over, of the folder's product when it has one. */
    async task(workspaceId) {
      const ws = folderOf(workspaceId);
      if (!connected()) throw new Error('Connect this computer to Orkosi first (Settings).');
      const rows = await listTasks({ ...(ws.product ? { product: ws.product } : {}), limit: 100 });
      return (Array.isArray(rows) ? rows : [])
        .filter((r) => Number.isInteger(Number(r?.id)) && Number(r.id) > 0 && !OVER.has(String(r.status || '')))
        .map((r) => ({
          key: String(Number(r.id)),
          words: `Task ${Number(r.id)} (${oneLine(r.title, 120) || 'no title'}) was assigned in Orkosi${r.product_slug ? `, in ${oneLine(r.product_slug, 80)}` : ''}.`,
        }));
    },
    /** A file changing: the files under the place now, each as a key that changes with it (trigger-files.js). */
    async file(workspaceId, event) {
      folderOf(workspaceId);
      const at = place(workspaceId, event?.path || '');
      return filesOf(at.full, at.rel);
    },
  };
}

module.exports = { createTriggerSources, OVER, NO_SERVICE };
