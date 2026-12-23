/**
 * file-tree.js — the files of a workspace, given as paths, as the rows of a tree: folders before files, each in the
 * order of its name, and only what is in an open folder.
 */

/** @returns {{ name: string, path: string, folder: boolean, children: Map<string, any>|null }} the workspace's own folder */
export function treeOf(files, emptyFolders = []) {
  const root = { name: '', path: '', folder: true, children: new Map() };
  const folderAt = (parts) => {
    let at = root;
    for (const name of parts) {
      let next = at.children.get(name);
      if (!next?.folder) {
        next = { name, path: at.path ? `${at.path}/${name}` : name, folder: true, children: new Map() };
        at.children.set(name, next);
      }
      at = next;
    }
    return at;
  };
  for (const folder of emptyFolders) folderAt(folder.split('/'));
  for (const file of files) {
    const parts = file.split('/');
    const name = parts.pop();
    const at = folderAt(parts);
    if (!at.children.has(name)) at.children.set(name, { name, path: file, folder: false, children: null });
  }
  return root;
}

const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const byName = (a, b) => Number(b.folder) - Number(a.folder) || order.compare(a.name, b.name) || (a.name < b.name ? -1 : 1);

/** @returns {{ name: string, path: string, folder: boolean, open: boolean, depth: number }[]} the rows on screen */
export function rowsOf(root, opened) {
  const rows = [];
  const add = (node, depth) => {
    for (const child of [...node.children.values()].sort(byName)) {
      const open = child.folder && opened.has(child.path);
      rows.push({ name: child.name, path: child.path, folder: child.folder, open, depth });
      if (open) add(child, depth + 1);
    }
  };
  add(root, 0);
  return rows;
}

/** The folders a path is in, the outermost first. */
export function foldersOf(path) {
  const parts = path.split('/').slice(0, -1);
  return parts.map((_, n) => parts.slice(0, n + 1).join('/'));
}

/** A path after `from` (a file or a folder it may be in) was renamed to `to`. */
export const movedPath = (path, from, to) => (path === from ? to : path.startsWith(`${from}/`) ? to + path.slice(from.length) : path);
