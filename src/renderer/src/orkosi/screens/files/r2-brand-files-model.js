/**
 * r2-brand-files-model.js — what the Files page says about one level of the tree, in pure functions: the kinds of
 * file there and how many of each, the rows a chosen kind and typed words leave, the words of the footer (the
 * website's OutputsPager), the page out of `meta`, and which studio a generated folder belongs to. The file rows
 * are the server's (`GET /api/customer-files`: `{ key, name, size, lastModified, type, ext, source, url? }`,
 * `type` from routes/customer-files.js getFileType: image, video, document, code, data, archive).
 */

/** The kinds a file can be, as the server names them, with their words and glyph. */
export const KINDS = Object.freeze([
  { id: 'image', label: 'Pictures', icon: 'file-image' },
  { id: 'video', label: 'Clips', icon: 'film' },
  { id: 'document', label: 'Documents', icon: 'file-text' },
  { id: 'code', label: 'Code', icon: 'file-code' },
  { id: 'data', label: 'Data', icon: 'file-spreadsheet' },
  { id: 'archive', label: 'Archives', icon: 'archive' },
]);
const OTHER = Object.freeze({ id: 'other', label: 'Other files', icon: 'file' });

/** The kind of a file: one of KINDS, else 'other'. */
export const kindOf = (file) => (KINDS.some((k) => k.id === file?.type) ? file.type : OTHER.id);

/** The glyph of a file's kind. */
export const iconOf = (file) => (KINDS.find((k) => k.id === file?.type) || OTHER).icon;

/**
 * The chips over the files: All with the count of files at this level, then every kind present with its count, in
 * the order of KINDS, Other files last. A kind with no file is not offered.
 * @param {object[]} files
 * @returns {{ id: string, label: string, count: number }[]}
 */
export function kindCounts(files) {
  const list = Array.isArray(files) ? files.filter(Boolean) : [];
  const counts = new Map();
  for (const f of list) counts.set(kindOf(f), (counts.get(kindOf(f)) || 0) + 1);
  const kinds = [...KINDS, OTHER].filter((k) => counts.has(k.id)).map((k) => ({ id: k.id, label: k.label, count: counts.get(k.id) }));
  return [{ id: 'all', label: 'All', count: list.length }, ...kinds];
}

/** The files a chosen kind and typed words leave, in the order they came. */
export function filterFiles(files, kind = 'all', words = '') {
  const wanted = String(words || '')
    .trim()
    .toLowerCase();
  return (Array.isArray(files) ? files : []).filter(
    (f) =>
      f &&
      (kind === 'all' || kindOf(f) === kind) &&
      (!wanted ||
        String(f.name || '')
          .toLowerCase()
          .includes(wanted)),
  );
}

/** The extension of a file in capitals, with or without its dot, from the name when the row has none: "PDF". */
export function extLabel(file) {
  const ext =
    String(file?.ext || '').replace(/^\./, '') ||
    String(file?.name || '')
      .split('.')
      .slice(1)
      .pop() ||
    '';
  return ext.toUpperCase().slice(0, 6);
}

/** A picture or a clip: something a tile can show. */
export const isVisual = (file) => file?.type === 'image' || file?.type === 'video';

/**
 * What the person chose, list or tiles; the list until they choose (the website's own view, and what a row-reading
 * helper expects). Tiles are offered only where the level has a picture or a clip to show.
 */
export function viewFor(files, chosen) {
  if (chosen === 'grid' && (Array.isArray(files) ? files : []).some(isVisual)) return 'grid';
  return 'list';
}

const folderWords = (n) => (n === 1 ? '1 folder' : `${n} folders`);

/**
 * The footer under the rows, as the website says it: with folders and no file at this level the reader is sent
 * into the folders instead of being shown a zero; a count of files is always "at this level".
 * @param {{ folders: number, files: number, total: number }} counts  folders and files shown, total files at this level
 */
export function footerWords({ folders = 0, files = 0, total = 0 }) {
  if (files === 0 && folders > 0)
    return folders === 1 ? '1 folder. Open it to see the files inside.' : `${folders} folders. Open one to see the files inside.`;
  const head = folders > 0 ? `${folderWords(folders)}, ` : '';
  if (total > files) return `${head}${files} of ${total} files at this level`;
  return `${head}${files === 1 ? '1 file' : `${files} files`} at this level`;
}

/** The page the level is on and how many there are, from the server's `meta: { total, limit, offset }`. */
export function pageOf(meta) {
  const limit = Math.max(1, Number(meta?.limit) || 100);
  const total = Math.max(0, Number(meta?.total) || 0);
  const offset = Math.max(0, Number(meta?.offset) || 0);
  return { page: Math.floor(offset / limit) + 1, pages: Math.max(1, Math.ceil(total / limit)), limit, offset, total };
}

/** The server's folder of what a studio kept: `generated/<product>/generated` (pictures) or `…/generated_video` (clips). */
const STUDIO_FOLDERS = Object.freeze({ generated: 'image', generated_video: 'video' });

/**
 * The studio a folder belongs to: 'image' | 'video' when `prefix` is, or is inside, the folder holding what that
 * studio kept for THIS product (`slug`); null for any other folder or another product's.
 */
export function studioOfPrefix(prefix, slug) {
  const product = String(slug || '').trim();
  const parts = String(prefix || '').split('/');
  if (!product || parts[0] !== 'generated' || parts[1] !== product) return null;
  return STUDIO_FOLDERS[parts[2]] || null;
}

/** Storage not reachable (the server answers 503): said as a state of the page, not a failed read. */
export const storageDown = (error) => Number(error?.status) === 503;
