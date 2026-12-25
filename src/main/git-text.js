'use strict';

/**
 * git-text.js — the text of a file as a tree of the repository holds it, for the diff views of a snapshot, a stash
 * or a commit: null when it is not there, not text, or too large to draw. One home for it (checkpoints.js, stash.js,
 * history.js read through here).
 */

const MAX_TEXT = 1.5 * 1024 * 1024;

const isText = (data) => !data.subarray(0, 8000).includes(0);

/**
 * @param {(args: string[]) => Promise<string>} run git in the repository, answering '' on failure
 * @param {string} tree a commit, a tree or ":" for the index
 * @param {string} file
 * @returns {Promise<string|null>}
 */
async function textAt(run, tree, file) {
  const spec = tree === ':' ? `:${file}` : `${tree}:${file}`;
  const kind = (await run(['cat-file', '-t', spec])).trim();
  if (kind !== 'blob') return null;
  const size = Number((await run(['cat-file', '-s', spec])).trim());
  if (!Number.isFinite(size) || size > MAX_TEXT) return null;
  const data = Buffer.from(await run(['cat-file', 'blob', spec]), 'utf8');
  return isText(data) ? data.toString('utf8') : null;
}

/** `git diff-tree -z --name-status` output: a letter and a path, in turns. */
function nameStatus(raw) {
  const parts = String(raw || '').split('\0');
  const found = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const letter = parts[i][0];
    if (!letter) continue;
    found.push({ status: letter === 'A' || letter === 'D' ? letter : 'M', path: parts[i + 1] });
  }
  return found;
}

module.exports = { textAt, nameStatus, MAX_TEXT };
