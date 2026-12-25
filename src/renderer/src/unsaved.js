/**
 * unsaved.js — the files whose edits in the app's editor are not saved yet (one per open tab, kept with its tab), so
 * that the list of files does not rename or delete one of them and lose the edits.
 */
const held = new Map(); // workspaceId → Set of paths

/** Said by the editor whenever that changes: `path` has unsaved edits (`dirty` true) or no longer (`dirty` false). */
export const setUnsaved = (workspaceId, path, dirty = Boolean(path)) => {
  if (!path) return;
  const set = held.get(workspaceId) || new Set();
  if (dirty) set.add(path);
  else set.delete(path);
  if (set.size) held.set(workspaceId, set);
  else held.delete(workspaceId);
};

/** The unsaved file of a workspace that is `path` or lies in the folder `path` ('' : anywhere), or null. */
export const unsavedIn = (workspaceId, path = '') => {
  for (const p of held.get(workspaceId) || []) if (!path || p === path || p.startsWith(`${path}/`)) return p;
  return null;
};

/** Every unsaved file of a workspace. */
export const unsavedOf = (workspaceId) => [...(held.get(workspaceId) || [])];
