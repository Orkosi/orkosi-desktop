'use strict';

/**
 * file-changes.js — a file or folder of a workspace made, renamed or deleted from the list of files. A name is one
 * name, never a path; nothing that exists is ever replaced; what is deleted goes to the system's trash. Every place
 * is resolved inside the workspace's folder (files.js), and a link is renamed or deleted itself, never what it
 * leads to.
 *
 * How a new entry is made without replacing one, when a new name is the same entry (a change of capitals only), and
 * which names Windows cannot use are adapted from Orca (https://github.com/stablyai/orca:
 * src/main/filesystem/local-file-io/filesystem-create-path.ts, src/main/filesystem/filesystem-rename-collision.ts,
 * src/main/filesystem/windows-entry-name.ts, src/main/ipc/filesystem/mutations/filesystem-write-handlers.ts).
 *
 * MIT License
 *
 * Copyright (c) 2026 Lovecast Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 * THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */

const fs = require('node:fs');
const path = require('node:path');
const { FileError, SKIPPED } = require('./files');

const MAX_FOLDERS = 2000;
const WINDOWS_RESERVED = /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:[.:]|$)/i;

/** The name a person gave, checked: one name, that every program of this system can open. */
function nameOf(typed, platform = process.platform) {
  const name = String(typed ?? '').trim();
  if (!name) throw new FileError('Give it a name.', 'NAME_EMPTY');
  if (/[/\\]/.test(name)) throw new FileError('A name cannot have a slash in it.', 'NAME_SLASH');
  // eslint-disable-next-line no-control-regex -- exactly the characters a name must not have
  if (name === '.' || name === '..' || /[\x00-\x1f\x7f]/.test(name)) throw new FileError('That cannot be used as a name.', 'NAME_BAD');
  if (name.toLowerCase() === '.git') throw new FileError('That name belongs to git.', 'NAME_BAD');
  if (Buffer.byteLength(name) > 255) throw new FileError('That name is too long.', 'NAME_LONG');
  if (platform === 'win32' && (WINDOWS_RESERVED.test(name) || /[. ]$|[<>:"|?*]/.test(name)))
    throw new FileError(`Windows cannot use “${name}” as a name.`, 'NAME_BAD');
  return name;
}

const entry = (full) => fs.lstatSync(full, { throwIfNoEntry: false });
const taken = (name) => new FileError(`There is already something named “${name}” here.`, 'NAME_TAKEN');

/** The system's own refusal in words. */
function inWords(err, name) {
  if (err instanceof FileError) return err;
  if (err?.code === 'EEXIST' || err?.code === 'ENOTEMPTY') return taken(name);
  if (err?.code === 'ENOENT') return new FileError(`“${name}” is no longer there.`, 'FILE_MISSING');
  if (['EACCES', 'EPERM', 'EROFS'].includes(err?.code))
    return new FileError(`This computer does not allow that for “${name}”.`, 'NOT_ALLOWED');
  if (err?.code === 'ENOSPC') return new FileError('The disk is full.', 'DISK_FULL');
  return new FileError(`That did not work for “${name}”.`, 'FAILED');
}

/** Whether two places are one entry of the disk: the same name in other capitals, where the disk knows no difference. */
function sameEntry(from, to, was, now) {
  if (was.dev !== now.dev || was.ino !== now.ino || path.dirname(from) !== path.dirname(to)) return false;
  // (two hard links of one file are two entries: the names must be one name to the disk)
  return path.basename(from).normalize('NFC').toLowerCase() === path.basename(to).normalize('NFC').toLowerCase();
}

/** The folders under `rel` that hold nothing at all: no list of files names them. */
function emptyFolders(root, rel, found = []) {
  const todo = [rel];
  let looked = 0;
  while (todo.length > 0 && found.length < MAX_FOLDERS && looked < MAX_FOLDERS * 5) {
    const at = todo.shift();
    looked += 1;
    let entries;
    try {
      entries = fs.readdirSync(path.join(root, at), { withFileTypes: true });
    } catch {
      continue;
    }
    if (entries.length === 0 && at) found.push(at);
    for (const e of entries) if (e.isDirectory() && !SKIPPED.has(e.name)) todo.push(at ? `${at}/${e.name}` : e.name);
  }
  return found;
}

/**
 * @param {{ files: { place: Function, inRepo: Function }, git: { run: Function },
 *   trash: (full: string) => Promise<void> }} deps `trash`: the system's own (Electron's shell.trashItem)
 */
function createFileChanges({ files, git, trash }) {
  /**
   * An entry of the workspace: the folder it is in is resolved and checked, its own name is not followed, so a link
   * stays a link (one that leads out of the workspace can be renamed or deleted, never what it leads to).
   */
  function locate(id, file) {
    const rel = path.posix.normalize(String(file || '').replace(/\\/g, '/')).replace(/\/$/, '');
    const name = path.posix.basename(rel);
    if (!name || name === '.' || name === '..' || name.toLowerCase() === '.git')
      throw new FileError('That file is outside the workspace.', 'OUTSIDE');
    const dir = path.posix.dirname(rel);
    const parent = dir === '.' ? '' : dir;
    const { ws, full } = folderAt(id, parent);
    return { ws, rel, name, parent, full: path.join(full, name) };
  }

  /** A folder of the workspace, '' being the workspace's own. */
  function folderAt(id, folder) {
    const at = files.place(id, folder || '', { root: true });
    if (!fs.statSync(at.full, { throwIfNoEntry: false })?.isDirectory())
      throw new FileError('That folder is no longer there.', 'FOLDER_MISSING');
    return at;
  }

  /** Whether the list of files leaves this out, so the person is told why it does not show up. */
  async function hidden(ws, rel) {
    if (await files.inRepo(ws)) return Boolean((await git.run(['check-ignore', '--', rel], { cwd: ws.dir, allowFail: true })).trim());
    return rel.split('/').some((part) => SKIPPED.has(part));
  }

  /**
   * A new, empty file or folder in a folder of the workspace.
   * @returns {Promise<{ path: string, hidden: boolean }>}
   */
  async function create(id, { folder = '', name: typed, kind }) {
    const name = nameOf(typed);
    const at = folderAt(id, folder);
    const rel = at.rel ? `${at.rel}/${name}` : name;
    const full = path.join(at.full, name);
    try {
      if (kind === 'folder') fs.mkdirSync(full);
      else fs.writeFileSync(full, '', { flag: 'wx' }); // refuses a taken name, a link's too
    } catch (err) {
      throw inWords(err, name);
    }
    return { path: rel, hidden: await hidden(at.ws, rel) };
  }

  /** Another name for a file or folder, in the folder it is in. */
  async function rename(id, file, typed) {
    const from = locate(id, file);
    const name = nameOf(typed);
    const was = entry(from.full);
    if (!was) throw new FileError(`“${from.name}” is no longer there.`, 'FILE_MISSING');
    const rel = from.parent ? `${from.parent}/${name}` : name;
    if (name === from.name) return { path: rel, from: from.rel, hidden: false };
    const to = path.join(path.dirname(from.full), name);
    const now = entry(to);
    if (now && !sameEntry(from.full, to, was, now)) throw taken(name);
    try {
      fs.renameSync(from.full, to);
    } catch (err) {
      throw inWords(err, from.name);
    }
    return { path: rel, from: from.rel, hidden: await hidden(from.ws, rel) };
  }

  /**
   * To the system's trash. Where the trash does not take it (a drive without one) nothing is deleted and the refusal
   * has the code NO_TRASH: the person may then ask for it to be deleted for good.
   */
  async function remove(id, file, { forGood = false } = {}) {
    const { full, rel, name } = locate(id, file);
    if (!entry(full)) return { path: rel, removed: false };
    if (forGood) {
      try {
        fs.rmSync(full, { recursive: true });
      } catch (err) {
        throw inWords(err, name);
      }
      return { path: rel, removed: true };
    }
    try {
      await trash(full);
    } catch {
      if (!entry(full)) return { path: rel, removed: true };
      throw new FileError(`“${name}” could not be moved to the trash.`, 'NO_TRASH');
    }
    return { path: rel, removed: true };
  }

  /** The empty folders of the workspace. @returns {Promise<string[]>} */
  async function folders(id) {
    const { ws, full: root } = folderAt(id, '');
    if (!(await files.inRepo(ws))) return emptyFolders(root, '').sort();
    // git names the folders it does not know (never one the project ignores); the empty ones are in those
    const out = await git.run(['ls-files', '-z', '--others', '--directory', '--exclude-standard'], { cwd: ws.dir, allowFail: true });
    const found = [];
    for (const name of out.split('\0')) if (name.endsWith('/') && name !== './') emptyFolders(root, name.slice(0, -1), found);
    return found.sort();
  }

  return { create, rename, remove, folders };
}

module.exports = { createFileChanges, nameOf };
