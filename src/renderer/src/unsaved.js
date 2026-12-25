/**
 * unsaved.js — the files whose edits in the app's editor are not saved yet (one per open tab, kept with its tab), so
 * that the list of files does not rename or delete one of them and lose the edits.
 */
const held = new Map(); // workspaceId → file path → read current draft

/** Said by the editor whenever that changes: `path` has unsaved edits (`dirty` true) or no longer (`dirty` false). */
export const setUnsaved = (workspaceId, path, dirty = Boolean(path), read) => {
  if (!path) return;
  const set = held.get(workspaceId) || new Map();
  if (dirty) set.set(path, read);
  else set.delete(path);
  if (set.size) held.set(workspaceId, set);
  else held.delete(workspaceId);
};

/** The unsaved file of a workspace that is `path` or lies in the folder `path` ('' : anywhere), or null. */
export const unsavedIn = (workspaceId, path = '') => {
  for (const p of held.get(workspaceId)?.keys() || []) if (!path || p === path || p.startsWith(`${path}/`)) return p;
  return null;
};

/** Every unsaved file of a workspace. */
export const unsavedOf = (workspaceId) => [...(held.get(workspaceId)?.keys() || [])];

export const hasUnsavedFiles = () => held.size > 0;

// A refresh can change workspaces without a click on this computer. Take
// the editor's last text before React tears down the old Build tab. Nothing
// is written to the project, persisted in local storage or sent to Orkosi.
export function unsavedDrafts() {
  const drafts = [];
  for (const files of held.values()) {
    for (const [path, read] of files) {
      const text = read?.();
      if (typeof text === 'string') drafts.push({ path, text });
    }
  }
  return drafts;
}
