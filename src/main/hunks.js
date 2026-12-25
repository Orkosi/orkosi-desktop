'use strict';

/**
 * hunks.js — a change kept or discarded one block at a time. A file's unstaged change (its index against the
 * working tree) is read as git writes it and cut into hunks; "keep" stages one hunk (git apply --cached), "discard"
 * takes one hunk out of the working tree (git apply -R) and leaves the rest of the file's edits. A whole file is
 * kept with git add and discarded by going back to what the index holds; a new file is removed, a deleted one
 * comes back. A binary file is whole-file only. The last discard can be undone: its patch, or the bytes of the file,
 * are kept in memory until the next one.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_FILES = 500;

class HunkError extends Error {
  /** @param {string} message @param {string} code */
  constructor(message, code) {
    super(message);
    this.name = 'HunkError';
    this.code = code;
  }
}

/**
 * `git diff` output cut into files and hunks.
 * @param {string} text
 * @returns {{ path: string, oldPath: string, binary: boolean, isNew: boolean, isDeleted: boolean, header: string,
 *   hunks: { id: string, oldStart: number, oldLines: number, newStart: number, newLines: number, added: number, removed: number, text: string }[] }[]}
 */
function parseDiff(text) {
  const files = [];
  let file = null;
  let hunk = null;
  const end = () => {
    if (hunk && file) file.hunks.push(hunk);
    hunk = null;
  };
  for (const line of String(text || '').split('\n')) {
    if (line.startsWith('diff --git ')) {
      end();
      file = { path: '', oldPath: '', binary: false, isNew: false, isDeleted: false, header: '', hunks: [] };
      files.push(file);
      file.header = line;
      continue;
    }
    if (!file) continue;
    if (line.startsWith('@@ ')) {
      end();
      const at = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (!at) continue;
      hunk = {
        id: '',
        oldStart: Number(at[1]),
        oldLines: at[2] === undefined ? 1 : Number(at[2]),
        newStart: Number(at[3]),
        newLines: at[4] === undefined ? 1 : Number(at[4]),
        added: 0,
        removed: 0,
        text: line,
      };
      continue;
    }
    if (hunk) {
      hunk.text += `\n${line}`;
      if (line.startsWith('+')) hunk.added += 1;
      else if (line.startsWith('-')) hunk.removed += 1;
      continue;
    }
    file.header += `\n${line}`;
    if (line.startsWith('--- ')) file.oldPath = unquote(line.slice(4));
    else if (line.startsWith('+++ ')) file.path = unquote(line.slice(4));
    else if (line.startsWith('Binary files ') || line.startsWith('GIT binary patch')) file.binary = true;
    else if (line.startsWith('new file mode')) file.isNew = true;
    else if (line.startsWith('deleted file mode')) file.isDeleted = true;
  }
  end();
  for (const f of files) {
    if (f.path === '/dev/null' || !f.path) f.path = f.oldPath;
    if (f.oldPath === '/dev/null') f.oldPath = f.path;
    // (the header a hunk's patch needs: up to and not including the first hunk, with a trailing newline)
    f.header = f.header.replace(/\n$/, '');
    // (an id that stays while earlier hunks are kept: the lines of the hunk and where they are in the working tree)
    for (const h of f.hunks) {
      h.text = h.text.replace(/\n$/, '');
      const body = h.text.slice(h.text.indexOf('\n') + 1);
      h.id = `${h.newStart}:${crypto.createHash('sha1').update(body).digest('hex').slice(0, 8)}`;
    }
  }
  return files;
}

/** "a/pages/hours.md" → "pages/hours.md"; a quoted name (spaces, unicode) read back. */
function unquote(name) {
  let s = name.trim();
  if (s.startsWith('"') && s.endsWith('"')) {
    s = s
      .slice(1, -1)
      .replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)))
      .replace(/\\(.)/g, (_, c) => ({ n: '\n', t: '\t' })[c] || c);
    s = Buffer.from(s, 'latin1').toString('utf8');
  }
  if (s === '/dev/null') return s;
  return s.replace(/^[ab]\//, '');
}

/** The patch of one hunk alone: the file's header and that hunk. */
const patchOf = (file, hunk) => `${file.header}\n${hunk.text}\n`;

/**
 * @param {{ git: { run: Function } }} deps
 */
function createHunks({ git }) {
  const QUIET = ['--literal-pathspecs', '-c', 'core.quotepath=false'];
  const run = (cwd, args, opts = {}) => git.run([...QUIET, ...args], { cwd, ...opts });
  const tryRun = (cwd, args) => git.run([...QUIET, ...args], { cwd, allowFail: true });
  const lastDiscard = new Map(); // folder → what the last discard took, to be undone: { kind, path, patch?, data? }

  /** The one line of `git status` for a path ("XY path"), or ''. The whole status is read: a rename needs both names. */
  const statusOf = async (dir, file) => {
    const parts = (await tryRun(dir, ['status', '--porcelain=v1', '-z', '--untracked-files=all'])).split('\0');
    for (let i = 0; i < parts.length; i += 1) {
      const line = parts[i];
      if (!line) continue;
      if (/^[RC]|^.[RC]/.test(line)) i += 1; // (the name it came from follows)
      if (line.slice(3) === file) return line;
    }
    return '';
  };
  const isTracked = async (dir, file) => Boolean((await tryRun(dir, ['ls-files', '-z', '--', file])).trim());

  /**
   * The unstaged change of a file as hunks, with how much of it is kept already.
   * @returns {Promise<{ path: string, kind: 'text'|'binary'|'new'|'deleted'|'renamed'|'none', hunks: any[], kept: number, left: number, indexText: string|null }>}
   *   `kept`: lines staged; `left`: hunks (or 1 for a whole-file change) still to look at
   */
  async function fileHunks(dir, file) {
    const line = await statusOf(dir, file);
    const x = line[0] || ' ';
    const y = line[1] || ' ';
    const tracked = await isTracked(dir, file);
    const indexText = tracked && x !== 'D' ? await tryRun(dir, ['show', `:${file}`]) : null;
    if (line.startsWith('??')) return { path: file, kind: 'new', hunks: [], kept: 0, left: 1, indexText: null };
    if (y === 'D') return { path: file, kind: 'deleted', hunks: [], kept: 0, left: 1, indexText };
    const diff = parseDiff(await tryRun(dir, ['diff', '--no-color', '--no-ext-diff', '-U3', '--', file]));
    const parsed = diff[0] || null;
    const stagedNums = (await tryRun(dir, ['diff', '--cached', '--numstat', '-z', '--', file])).split('\t');
    const kept = stagedNums.length > 1 && stagedNums[0] !== '-' ? Number(stagedNums[0]) + Number(stagedNums[1]) : 0;
    if (parsed?.binary) return { path: file, kind: 'binary', hunks: [], kept, left: 1, indexText: null };
    if (!parsed || !parsed.hunks.length) {
      const renamed = x === 'R';
      return { path: file, kind: renamed ? 'renamed' : 'none', hunks: [], kept, left: 0, indexText };
    }
    const hunks = parsed.hunks.map(({ id, oldStart, oldLines, newStart, newLines, added, removed, text }) => ({
      text,
      id,
      oldStart,
      oldLines,
      newStart,
      newLines,
      added,
      removed,
    }));
    return { path: file, kind: 'text', hunks, kept, left: hunks.length, indexText };
  }

  /** How many changes are still to be looked at in the whole folder: unstaged hunks plus whole-file changes. */
  async function left(dir) {
    const diff = parseDiff(await tryRun(dir, ['diff', '--no-color', '--no-ext-diff', '-U3']));
    let count = 0;
    for (const f of diff.slice(0, MAX_FILES)) count += f.binary ? 1 : f.hunks.length;
    const news = (await tryRun(dir, ['ls-files', '-z', '--others', '--exclude-standard'])).split('\0').filter(Boolean);
    return count + news.length;
  }

  /** The hunk of a file now, by the id the window was shown (the file may have moved under it). */
  async function hunkOf(dir, file, id) {
    const parsed = parseDiff(await tryRun(dir, ['diff', '--no-color', '--no-ext-diff', '-U3', '--', file]))[0];
    const hunk = parsed?.hunks.find((h) => h.id === id);
    if (!hunk) throw new HunkError('This block changed since it was shown. Look at the file again.', 'HUNK_GONE');
    return { parsed, hunk };
  }

  async function applyPatch(dir, patch, args) {
    const at = path.join(os.tmpdir(), `orkosi-hunk-${crypto.randomUUID()}.patch`);
    fs.writeFileSync(at, patch);
    try {
      await run(dir, ['apply', ...args, at]);
    } finally {
      fs.rmSync(at, { force: true });
    }
  }

  /** Keeps a hunk (stages it), or a whole file when no hunk is named. */
  async function keep(dir, file, id = null) {
    if (!id) {
      await run(dir, ['add', '-A', '--', file]);
      return fileHunks(dir, file);
    }
    const { parsed, hunk } = await hunkOf(dir, file, id);
    await applyPatch(dir, patchOf(parsed, hunk), ['--cached']);
    return fileHunks(dir, file);
  }

  /** A kept file back to be looked at: what was staged of it is unstaged (the working tree keeps everything). */
  async function unkeep(dir, file) {
    const head = (await tryRun(dir, ['rev-parse', '--verify', '--quiet', 'HEAD'])).trim();
    if (head) await run(dir, ['reset', '-q', '--', file]);
    else await run(dir, ['rm', '-q', '--cached', '--', file]);
    return fileHunks(dir, file);
  }

  /**
   * Discards a hunk (the working tree without that block, the rest of the file's edits kept), or a whole file's
   * unstaged change: a changed file goes back to what the index holds, a new file is removed, a deleted one comes
   * back. What it took is kept for one undo.
   */
  async function discard(dir, file, id = null) {
    const full = path.join(dir, file);
    if (id) {
      const { parsed, hunk } = await hunkOf(dir, file, id);
      const patch = patchOf(parsed, hunk);
      await applyPatch(dir, patch, ['-R']);
      lastDiscard.set(dir, { kind: 'patch', path: file, patch, hunk: `${hunk.added} added, ${hunk.removed} removed` });
      return fileHunks(dir, file);
    }
    if (fs.lstatSync(full, { throwIfNoEntry: false })?.isDirectory())
      throw new HunkError('That is a folder: discard its files one by one.', 'IS_FOLDER');
    const line = await statusOf(dir, file);
    if (!line) return fileHunks(dir, file);
    if (line.startsWith('??')) {
      const is = fs.lstatSync(full, { throwIfNoEntry: false });
      const data = is ? fs.readFileSync(full) : null;
      fs.rmSync(full, { force: true });
      lastDiscard.set(dir, { kind: 'file', path: file, data, mode: is ? is.mode : null });
      return { path: file, kind: 'none', hunks: [], kept: 0, left: 0, indexText: null };
    }
    const was = fs.existsSync(full) ? fs.readFileSync(full) : null;
    await run(dir, ['checkout', '--', file]);
    lastDiscard.set(dir, { kind: 'file', path: file, data: was, mode: was ? fs.statSync(full).mode : null });
    return fileHunks(dir, file);
  }

  /** What the last discard took: in words, or null when there is nothing to undo. */
  function undoable(dir) {
    const last = lastDiscard.get(dir);
    if (!last) return null;
    return { path: last.path, what: last.kind === 'patch' ? `a block (${last.hunk})` : last.data === null ? 'the file' : 'the whole file' };
  }

  /** The last discard undone: the block applied again, or the file's bytes written back (or removed again). */
  async function undo(dir) {
    const last = lastDiscard.get(dir);
    if (!last) throw new HunkError('There is no discard to undo.', 'NOTHING');
    lastDiscard.delete(dir);
    if (last.kind === 'patch') {
      await applyPatch(dir, last.patch, []);
    } else if (last.data === null) {
      fs.rmSync(path.join(dir, last.path), { force: true });
    } else {
      fs.mkdirSync(path.dirname(path.join(dir, last.path)), { recursive: true });
      fs.writeFileSync(path.join(dir, last.path), last.data, { mode: last.mode || undefined });
    }
    return { path: last.path, ...(await fileHunks(dir, last.path)) };
  }

  return { fileHunks, left, keep, unkeep, discard, undo, undoable, forget: (dir) => lastDiscard.delete(dir) };
}

module.exports = { createHunks, HunkError, parseDiff, patchOf, unquote };
