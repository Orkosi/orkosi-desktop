'use strict';

/**
 * own-secrets.js — the files that look like secrets and would be swept into a commit. The hand-back of a task commits
 * everything the folder holds (`git add -A`); before it does, the files git would take that look like a key, a
 * certificate or an environment file are listed, so the person can leave them out (the repository's local exclude
 * file) or say that they belong in the work. One list, one home: the names are only here.
 */

const fs = require('node:fs');
const path = require('node:path');

const NOT_SECRET_SUFFIX = /\.(?:example|sample|template|dist)$/i;
const NPMRC_TOKEN = /^\s*(?:\/\/[^\s=]*:)?_(?:authToken|auth|password)\s*=/im;

/**
 * What a file name says. `read()` gives the file's text when a name alone cannot tell (an .npmrc with a token is a
 * secret; one that only names a registry is not).
 * @type {{ words: string, test: (name: string, read: () => string) => boolean }[]}
 */
const SECRET_FILES = [
  { words: 'an environment file', test: (name) => (name === '.env' || name.startsWith('.env.')) && !NOT_SECRET_SUFFIX.test(name) },
  { words: 'a certificate or a key', test: (name) => /\.(?:pem|key|p12|pfx|keystore|jks)$/i.test(name) },
  { words: 'an ssh key', test: (name) => /^id_(?:rsa|ed25519|ecdsa|dsa)(?:[._-].*)?$/i.test(name) && !/\.pub$/i.test(name) },
  {
    words: 'a credentials file',
    test: (name) => /^credentials$/i.test(name) || /^(?:credentials|service-account)[^/]*\.json$/i.test(name),
  },
  { words: 'a .netrc with sign-ins', test: (name) => name === '.netrc' || name === '_netrc' },
  { words: 'an .npmrc with a token', test: (name, read) => name === '.npmrc' && NPMRC_TOKEN.test(read()) },
];

/**
 * Whether a file of the repository looks like a secret. @param {string} file its path from the top of the folder
 * @param {() => string} [read] the file's text, when a name alone cannot tell
 * @returns {string|null} what it looks like, or null
 */
function secretLike(file, read = () => '') {
  const name = path.posix.basename(String(file || '').replace(/\\/g, '/'));
  if (!name) return null;
  let text = null;
  const once = () => {
    if (text === null) {
      try {
        text = read() || '';
      } catch {
        text = '';
      }
    }
    return text;
  };
  for (const rule of SECRET_FILES) if (rule.test(name, once)) return rule.words;
  return null;
}

/**
 * The files of a folder that `git add -A` would take and that look like secrets. What git ignores is never listed
 * (it would not be committed); a file that is in a commit already and changed is (its change would be).
 * @param {string} dir @param {{ run: (args: string[], opts: any) => Promise<string> }} git
 * @returns {Promise<{ path: string, words: string }[]>}
 */
async function secretFilesOf(dir, git) {
  const raw = await git.run(['status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: dir });
  const parts = raw.split('\0');
  const found = [];
  for (let i = 0; i < parts.length; i += 1) {
    const entry = parts[i];
    if (entry.length < 4) continue;
    const st = entry.slice(0, 2);
    if (st[0] === 'R' || st[0] === 'C') i += 1; // (the name it had before follows)
    if (st === ' D' || st === 'D ') continue; // a file that goes away carries nothing
    const file = entry.slice(3);
    const words = secretLike(file, () => fs.readFileSync(path.join(dir, file), 'utf8').slice(0, 64 * 1024));
    if (words) found.push({ path: file, words });
  }
  return found;
}

module.exports = { SECRET_FILES, secretLike, secretFilesOf };
