'use strict';

/**
 * task-watch.js — the tasks this computer handed back, followed through Orkosi's checks, review and shipping while
 * the person is somewhere else. A task that was shipped, or sent back by the review, is news: the app says so.
 * Only the public API's own answer about a task is read (`GET /tasks/:id`); nothing is changed on Orkosi.
 */

/** The states worth interrupting somebody for, in the words of the notice. */
const NEWS = Object.freeze({
  fix_needed: 'was sent back by the review',
  merged: 'was shipped',
  done: 'is done',
  failed: 'failed in Orkosi',
  cancelled: 'was cancelled',
});
const MOST = 20;

/**
 * @param {{ workspaces: { list: () => any[], remember: (id: string, patch: object) => void },
 *   api: { getTask: (id: number) => Promise<any> }, connected: () => boolean,
 *   onChange: (change: { workspace: any, status: string, news: string|null }) => void, everyMs?: number }} deps
 */
function createTaskWatch({ workspaces, api, connected, onChange, everyMs = 60000 }) {
  let timer = null;
  let looking = false;

  /** Asks Orkosi about every handed-back task once. @returns {Promise<any[]>} what changed */
  async function look() {
    if (looking || !connected()) return [];
    looking = true;
    const changed = [];
    try {
      const handedBack = workspaces.list().filter((w) => w.kind !== 'folder' && w.state === 'handed_back');
      for (const ws of handedBack.slice(0, MOST)) {
        let task;
        try {
          task = await api.getTask(ws.taskId);
        } catch {
          continue; // offline, or the task is gone: asked again next time
        }
        const status = typeof task?.status === 'string' ? task.status : null;
        if (!status || status === ws.orkosiStatus) continue;
        workspaces.remember(ws.id, { orkosiStatus: status });
        changed.push({ workspace: { ...ws, orkosiStatus: status }, status, news: NEWS[status] || null });
      }
    } finally {
      looking = false;
    }
    for (const change of changed) onChange(change);
    return changed;
  }

  return {
    look,
    start() {
      if (timer) return;
      timer = setInterval(() => look().catch(() => {}), everyMs);
      timer.unref?.();
      look().catch(() => {});
    },
    stop() {
      clearInterval(timer);
      timer = null;
    },
  };
}

module.exports = { createTaskWatch, NEWS };
