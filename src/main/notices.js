'use strict';

/**
 * notices.js — the system's notices of the app, and which folders have something the person has not seen yet.
 *
 * A notice is shown when the person wants notices at all, with a sound or silently as Settings says, and never for a
 * folder they muted. A folder whose tool finished, or asked, while it was not in front is unread until it is opened;
 * that is kept with the settings, so it is still there when the app opens again. A muted folder is marked too: muting
 * silences it, it hides nothing.
 * (After the idea of Orca's notification settings and its unread workspaces: stablyai/orca, MIT: NOTICE.md.)
 */

/**
 * @param {{ store: { get: (k: string) => any }, supported: () => boolean, make: (options: object) => any,
 *   folder: (workspaceId: string) => any }} deps `make`: a notice of the system; `folder`: a folder of the list, by its id
 */
function createNotices({ store, supported, make, folder }) {
  /** Whether a notice may be shown now, about this folder when it is about one. @param {string|null} [workspaceId] */
  const may = (workspaceId = null) =>
    store.get('notices') !== false && !(workspaceId && folder(workspaceId)?.muted === true) && Boolean(supported());
  return {
    may,
    /** @param {{ title: string, body: string, workspaceId?: string|null, onClick: () => void }} a @returns {boolean} shown */
    tell({ title, body, workspaceId = null, onClick }) {
      if (!may(workspaceId)) return false;
      const note = make({ title, body, silent: store.get('noticeSound') === false });
      note.on('click', onClick);
      note.show();
      return true;
    },
  };
}

/**
 * @param {{ store: { get: (k: string) => any, set: (v: object) => void }, exists: (workspaceId: string) => boolean,
 *   onChange?: (unread: Record<string, string>) => void }} deps
 */
function createUnread({ store, exists, onChange = () => {} }) {
  let front = null; // the folder the person is looking at now
  const list = () => {
    const kept = store.get('unread');
    return Object.fromEntries(Object.entries(kept && typeof kept === 'object' ? kept : {}).filter(([id]) => exists(id)));
  };
  const save = (unread) => {
    store.set({ unread });
    onChange(unread);
  };
  return {
    /** The folders with something not seen yet: id → 'done' | 'asks' | 'waits'. */
    list,
    /** What a terminal of a folder does now, as terminals.js and direct-chat.js say it. @param {any} said */
    heard({ workspaceId, activity, why }) {
      if (activity !== 'waiting' || !workspaceId || workspaceId === front || !exists(workspaceId)) return;
      const now = list();
      const what = why === 'done' || why === 'asks' ? why : 'waits';
      if (now[workspaceId] !== what) save({ ...now, [workspaceId]: what });
    },
    /** The folder in front of the person changed (null: none, or the window is behind others). @param {string|null} id */
    inFront(id) {
      front = id || null;
      const now = list();
      if (!front || !now[front]) return;
      delete now[front];
      save(now);
    },
  };
}

module.exports = { createNotices, createUnread };
