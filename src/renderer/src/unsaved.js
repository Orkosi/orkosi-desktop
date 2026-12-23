/**
 * unsaved.js — the file whose edits in the app's editor are not saved yet, so that the list of files does not rename
 * or delete it, or open another over it, and lose them.
 */
let held = null; // { workspaceId, path }

/** Said by the editor whenever that changes; `path` null: nothing is unsaved. */
export const setUnsaved = (workspaceId, path) => {
  held = path ? { workspaceId, path } : null;
};

/** The unsaved file of a workspace that is `path` or lies in the folder `path` ('' : anywhere), or null. */
export const unsavedIn = (workspaceId, path = '') =>
  held && held.workspaceId === workspaceId && (!path || held.path === path || held.path.startsWith(`${path}/`)) ? held.path : null;
