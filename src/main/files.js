'use strict';

/**
 * files.js — the files of a workspace, for the app's own editor and review: the list of them, one file with what it
 * was at the base (so the change can be drawn), saving an edit, and taking an uncommitted change back.
 *
 * Every path is a path inside the workspace's folder: one that leaves it, also through a link, is refused.
 */

const fs = require('node:fs');
const path = require('node:path');

const MAX_FILE = 1.5 * 1024 * 1024; // larger files are opened in the person's editor, not here
const MAX_LIST = 20000;
const MAX_FOUND = 200;
// a picture is shown as it is, so it may be larger than a text; its kind is read from the end of its name
const MAX_PICTURE = 25 * 1024 * 1024;
const PICTURES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
};
const SKIPPED = new Set(['.git', 'node_modules', '.next', 'dist', 'build', '.venv', '__pycache__']);

class FileError extends Error {
  /** @param {string} message @param {string} code */
  constructor(message, code) {
    super(message);
    this.name = 'FileError';
    this.code = code;
  }
}

/** The files of a folder that is not a repository: a bounded walk that leaves the heavy folders out. */
function walk(dir, limit = MAX_LIST) {
  const found = [];
  const todo = [''];
  while (todo.length > 0 && found.length < limit) {
    const rel = todo.shift();
    let entries;
    try {
      entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (SKIPPED.has(entry.name)) continue;
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) todo.push(child);
      else if (entry.isFile() && found.length < limit) found.push(child);
    }
  }
  return found.sort();
}

/**
 * @param {{ workspaces: { byId: (id: string) => any, baseOf: (id: string) => Promise<string|null> }, git: { run: Function } }} deps
 */
function createFiles({ workspaces, git }) {
  const must = (id) => {
    const ws = workspaces.byId(id);
    if (!ws || !fs.existsSync(ws.dir)) throw new FileError('This folder is no longer on this computer.', 'FOLDER_MISSING');
    // a folder on another computer has only an empty stand-in here: there are no files of it to list or change
    if (ws.remote) throw new FileError(`The files of this folder are on ${ws.remote.host}.`, 'FOLDER_ELSEWHERE');
    return ws;
  };

  // git's own folder, in any capitals: most disks of a Mac or of Windows know no difference
  const ofGit = (parts) => parts.some((part) => part.toLowerCase() === '.git');

  /** The place of a file of the workspace on the disk; a path that leaves the folder is refused. */
  function locate(ws, file) {
    const rel = path.normalize(String(file || '')).replace(/\\/g, '/');
    if (!rel || rel === '.' || rel.startsWith('..') || path.isAbsolute(rel) || ofGit(rel.split('/'))) {
      throw new FileError('That file is outside the workspace.', 'OUTSIDE');
    }
    const root = fs.realpathSync(ws.dir);
    const full = path.join(root, rel);
    // the nearest folder that exists decides: a link that points out of the workspace does not lead a save there
    let near = full;
    while (!fs.existsSync(near)) near = path.dirname(near);
    const real = fs.realpathSync(near);
    if (real !== root && !real.startsWith(root + path.sep)) throw new FileError('That file is outside the workspace.', 'OUTSIDE');
    // (git's own folder is no file of the workspace, by its name or through a link that leads into it)
    const inside = path.relative(root, path.join(real, path.relative(near, full)));
    if (ofGit(inside.split(path.sep))) throw new FileError('That file is outside the workspace.', 'OUTSIDE');
    return { rel, full };
  }

  const inRepo = async (ws) => Boolean((await git.run(['rev-parse', '--git-dir'], { cwd: ws.dir, allowFail: true })).trim());

  /** What the change of a workspace is drawn against: where its branch left the base, else its last commit. */
  async function baseCommit(ws, id) {
    const base = await workspaces.baseOf(id);
    const fork = base ? (await git.run(['merge-base', base, 'HEAD'], { cwd: ws.dir, allowFail: true })).trim() : '';
    return fork || (await git.run(['rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: ws.dir, allowFail: true })).trim() || null;
  }

  /** @returns {Promise<string[]>} every file of the workspace, by its path from the folder */
  async function list(id) {
    const ws = must(id);
    if (!(await inRepo(ws))) return walk(ws.dir);
    const out = await git.run(['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ws.dir, allowFail: true });
    const seen = new Set();
    for (const name of out.split('\0')) {
      if (name && seen.size < MAX_LIST && fs.existsSync(path.join(ws.dir, name))) seen.add(name);
    }
    return [...seen].sort();
  }

  /**
   * One file: its text now, and its text at the base (null: it was not there, or the folder has no history).
   * @returns {Promise<{ path: string, text: string|null, base: string|null, missing: boolean, binary: boolean, tooLarge: boolean, uncommitted: boolean, isNew: boolean }>}
   *   `isNew`: the folder has a history, and the file was not in it at the base
   */
  async function read(id, file) {
    const ws = must(id);
    const { rel, full } = locate(ws, file);
    const answer = { path: rel, text: null, base: null, missing: false, binary: false, tooLarge: false, uncommitted: false, isNew: false };
    let stat = null;
    try {
      stat = fs.statSync(full);
    } catch {
      answer.missing = true;
    }
    if (stat && !stat.isFile()) throw new FileError('That is not a file.', 'NOT_A_FILE');
    if (stat && stat.size > MAX_FILE) answer.tooLarge = true;
    else if (stat) {
      const data = fs.readFileSync(full);
      if (data.subarray(0, 8000).includes(0)) answer.binary = true;
      else answer.text = data.toString('utf8');
    }
    if (await inRepo(ws)) {
      const commit = await baseCommit(ws, id);
      const known =
        Boolean(commit) && (await git.run(['cat-file', '-t', `${commit}:./${rel}`], { cwd: ws.dir, allowFail: true })).trim() === 'blob';
      answer.isNew = !known && !answer.missing;
      if (commit && !answer.binary && !answer.tooLarge) {
        if (known) {
          const was = await git.run(['show', `${commit}:./${rel}`], { cwd: ws.dir, allowFail: true });
          if (was.length <= MAX_FILE && !was.slice(0, 8000).includes('\0')) answer.base = was;
        }
      }
      answer.uncommitted = Boolean((await git.run(['status', '--porcelain=v1', '--', rel], { cwd: ws.dir, allowFail: true })).trim());
    }
    return answer;
  }

  /**
   * A picture of the workspace, as bytes (the window opens no path itself). `known` is the `stamp` of the picture the
   * window already has: when the file is still that one, its bytes are not sent again.
   * @returns {Promise<{ path: string, type: string, size: number, stamp: string, tooLarge: boolean, data: Uint8Array|null }>}
   */
  async function picture(id, file, known = null) {
    const { rel, full } = locate(must(id), file);
    const type = PICTURES[path.extname(rel).slice(1).toLowerCase()];
    if (!type) throw new FileError('That is not a picture this app can show.', 'NOT_A_PICTURE');
    const stat = fs.statSync(full, { throwIfNoEntry: false });
    if (!stat) throw new FileError('This file is no longer there.', 'FILE_MISSING');
    if (!stat.isFile()) throw new FileError('That is not a file.', 'NOT_A_FILE');
    const answer = {
      path: rel,
      type,
      size: stat.size,
      stamp: `${stat.mtimeMs}-${stat.size}`,
      tooLarge: stat.size > MAX_PICTURE,
      data: null,
    };
    if (!answer.tooLarge && answer.stamp !== known) answer.data = await fs.promises.readFile(full);
    return answer;
  }

  /** Where a path of the workspace is on the disk (file-changes.js); `root`: the workspace's own folder ('') too. */
  function place(id, file, { root = false } = {}) {
    const ws = must(id);
    if (root && file === '') return { ws, rel: '', full: fs.realpathSync(ws.dir) };
    return { ws, ...locate(ws, file) };
  }

  /** The text of a file on the disk now, without its history (null: not text, or too large to be read here). */
  function textNow(id, file) {
    const { rel, full } = locate(must(id), file);
    const is = fs.statSync(full, { throwIfNoEntry: false });
    if (!is?.isFile()) return { path: rel, missing: true, text: null };
    const data = is.size > MAX_FILE ? null : fs.readFileSync(full);
    return { path: rel, missing: false, text: !data || data.subarray(0, 8000).includes(0) ? null : data.toString('utf8') };
  }

  /** Saves an edit of a file that exists. @returns {Promise<{ path: string, saved: true }>} */
  async function write(id, file, text, expected) {
    const ws = must(id);
    const { rel, full } = locate(ws, file);
    if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_FILE)
      throw new FileError('This file is too large to save here.', 'TOO_LARGE');
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      throw new FileError('This file is no longer there.', 'FILE_MISSING');
    }
    if (!stat.isFile()) throw new FileError('That is not a file.', 'NOT_A_FILE');
    // Compare the bytes the editor read, including line endings, on the same
    // descriptor used to write. A path replaced mid-save must not be overwritten.
    const conflict = () => new FileError('The file changed on disk. Your edits are still open.', 'FILE_CONFLICT');
    if (typeof expected !== 'string' || stat.size > MAX_FILE || stat.size !== Buffer.byteLength(expected)) throw conflict();
    const fd = fs.openSync(full, 'r+');
    try {
      const current = fs.fstatSync(fd);
      if (current.dev !== stat.dev || current.ino !== stat.ino || current.size !== stat.size) throw conflict();
      const bytes = Buffer.alloc(current.size);
      // A positional read leaves the write cursor at zero.
      if (fs.readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length || !bytes.equals(Buffer.from(expected))) throw conflict();
      fs.writeFileSync(fd, text);
      fs.ftruncateSync(fd, Buffer.byteLength(text));
      const after = fs.statSync(full, { throwIfNoEntry: false });
      if (after?.dev !== current.dev || after.ino !== current.ino) throw conflict();
    } finally {
      fs.closeSync(fd);
    }
    return { path: rel, saved: true };
  }

  /**
   * Takes the uncommitted change of one file back: a file of the last commit returns to it, a new file is removed.
   * Commits are never touched.
   */
  async function discard(id, file) {
    const ws = must(id);
    const { rel, full } = locate(ws, file);
    if (!(await inRepo(ws))) throw new FileError('This folder has no history to return to.', 'NO_HISTORY');
    const line = (await git.run(['status', '--porcelain=v1', '--', rel], { cwd: ws.dir, allowFail: true })).split('\n')[0] || '';
    if (!line) return { path: rel, discarded: false };
    const inLastCommit = (await git.run(['cat-file', '-t', `HEAD:./${rel}`], { cwd: ws.dir, allowFail: true })).trim() === 'blob';
    if (inLastCommit) {
      await git.run(['restore', '--source=HEAD', '--staged', '--worktree', '--', rel], { cwd: ws.dir });
    } else {
      await git.run(['rm', '-q', '--cached', '--force', '--ignore-unmatch', '--', rel], { cwd: ws.dir, allowFail: true });
      fs.rmSync(full, { force: true });
    }
    return { path: rel, discarded: true };
  }

  /**
   * The lines of the workspace's files that hold a piece of text (letters of either case), at most 200 of them.
   * @returns {Promise<{ path: string, line: number, text: string }[]>}
   */
  async function search(id, query) {
    const ws = must(id);
    const wanted = String(query || '').trim();
    if (wanted.length < 2 || wanted.length > 200) return [];
    const cut = (text) => text.trim().slice(0, 200);
    if (await inRepo(ws)) {
      // tracked files and new ones, never what the project ignores; binary files are left out (-I)
      const out = await git.run(
        ['grep', '-z', '-n', '-I', '-i', '--untracked', '--fixed-strings', '--max-count=5', '-e', wanted, '--', '.'],
        { cwd: ws.dir, allowFail: true, timeout: 20000 },
      );
      const found = [];
      for (const row of out.split('\n')) {
        const [file, line, ...rest] = row.split('\0');
        if (!file || !line || found.length >= MAX_FOUND) continue;
        found.push({ path: file, line: Number(line), text: cut(rest.join(' ')) });
      }
      return found;
    }
    const found = [];
    const needle = wanted.toLowerCase();
    for (const file of walk(ws.dir, 3000)) {
      if (found.length >= MAX_FOUND) break;
      let data;
      try {
        if (fs.statSync(path.join(ws.dir, file)).size > MAX_FILE) continue;
        data = fs.readFileSync(path.join(ws.dir, file));
      } catch {
        continue;
      }
      if (data.subarray(0, 8000).includes(0)) continue;
      let hits = 0;
      data
        .toString('utf8')
        .split('\n')
        .forEach((text, at) => {
          if (hits < 5 && found.length < MAX_FOUND && text.toLowerCase().includes(needle)) {
            hits += 1;
            found.push({ path: file, line: at + 1, text: cut(text) });
          }
        });
    }
    return found;
  }

  return { list, read, picture, place, inRepo, write, discard, search, textNow, baseCommit };
}

module.exports = { createFiles, FileError, walk, MAX_FILE, MAX_PICTURE, SKIPPED };
