/**
 * file-tabs.js — the files the person has open in the file pane, as tabs: the one in front, the others kept with
 * their unsaved edits, the last ones closed (so one can be reopened), and what is remembered of them for the next
 * time the folder is opened. Nothing here draws: FileTabs.jsx does.
 */

export const MOST_CLOSED = 10;
export const MOST_TABS = 40;

/** No file open. */
export const noTabs = () => ({ list: [], active: null, closed: [] });

/**
 * A file is opened: a file already open comes to the front (one tab per file), another is added at the end.
 * `file`: { path, view, line?, asked? } as the pane is told what to show.
 */
export function openTab(state, file) {
  if (!file?.path) return state;
  const had = state.list.find((t) => t.path === file.path);
  if (had) {
    return {
      ...state,
      active: file.path,
      list: state.list.map((t) => (t.path === file.path ? { ...t, ...file, view: file.view || t.view } : t)),
    };
  }
  const tab = { dirty: false, gone: false, view: 'file', ...file };
  // the oldest tab without edits makes room when there are too many
  let list = state.list;
  if (list.length >= MOST_TABS) {
    const spare = list.findIndex((t) => !t.dirty);
    list = spare === -1 ? list : list.filter((_, i) => i !== spare);
  }
  return { ...state, active: file.path, list: [...list, tab], closed: state.closed.filter((p) => p !== file.path) };
}

/** A tab is closed: the one to its right comes to the front, else the one to its left. */
export function closeTab(state, path) {
  const at = state.list.findIndex((t) => t.path === path);
  if (at === -1) return state;
  const list = state.list.filter((t) => t.path !== path);
  const active = state.active === path ? (list[at] || list[at - 1])?.path || null : state.active;
  return { list, active, closed: [path, ...state.closed.filter((p) => p !== path)].slice(0, MOST_CLOSED) };
}

/** The last tab that was closed is opened again. */
export function reopenTab(state) {
  const [path, ...rest] = state.closed;
  if (!path) return state;
  return openTab({ ...state, closed: rest }, { path, view: 'file' });
}

/** What the pane knows of a tab now: unsaved edits, the file gone from the disk. */
export function markTab(state, path, change) {
  const had = state.list.find((t) => t.path === path);
  if (!had || Object.entries(change).every(([k, v]) => had[k] === v)) return state;
  return { ...state, list: state.list.map((t) => (t === had ? { ...t, ...change } : t)) };
}

/** The tab after (dir 1) or before (dir -1) the one in front, around the ends. */
export function moveTab(state, dir) {
  const n = state.list.length;
  if (n < 2) return state;
  const at = Math.max(
    0,
    state.list.findIndex((t) => t.path === state.active),
  );
  return { ...state, active: state.list[(at + (dir > 0 ? 1 : n - 1)) % n].path };
}

/** A file renamed or moved (also a folder it is in): the tab follows. */
export function renameTab(state, from, to) {
  const moved = (p) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
  return {
    list: state.list.map((t) => (moved(t.path) === t.path ? t : { ...t, path: moved(t.path) })),
    active: state.active ? moved(state.active) : null,
    closed: state.closed.map(moved),
  };
}

/**
 * The name each tab shows: the file's name, and when two files share one, the folder that tells them apart
 * ("about.md" and "about.md" → "pages/about.md" and "texts/about.md").
 * @returns {Map<string, string>} path → label
 */
export function labelsOf(list) {
  const labels = new Map();
  const parts = (p) => p.split('/');
  const byName = new Map();
  for (const t of list) {
    const name = parts(t.path).pop();
    byName.set(name, [...(byName.get(name) || []), t.path]);
  }
  for (const [name, paths] of byName) {
    if (paths.length === 1) {
      labels.set(paths[0], name);
      continue;
    }
    // one more folder from the end until each path reads differently, or the whole path
    for (let depth = 2; ; depth += 1) {
      const shown = paths.map((p) => parts(p).slice(-depth).join('/'));
      if (new Set(shown).size === paths.length || paths.every((p, i) => shown[i] === p)) {
        paths.forEach((p, i) => labels.set(p, shown[i]));
        break;
      }
    }
  }
  return labels;
}

/** What is kept for the next time the folder is opened: the files, and the one in front. */
export const toSaved = (state) => ({ paths: state.list.map((t) => t.path), active: state.active });

/** The tabs as they were kept (anything else than a list of paths is no tabs). */
export function fromSaved(saved) {
  const paths = Array.isArray(saved?.paths) ? saved.paths.filter((p) => typeof p === 'string' && p).slice(0, MOST_TABS) : [];
  const list = [...new Set(paths)].map((path) => ({ path, view: 'file', dirty: false, gone: false }));
  const active = list.some((t) => t.path === saved?.active) ? saved.active : list[list.length - 1]?.path || null;
  return { list, active, closed: [] };
}
