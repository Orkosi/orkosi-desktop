'use strict';

/**
 * kit-change.js — a server Claude Code may call in a folder, added or taken away. The app never writes the tool's
 * settings itself: it runs the tool's own command for it (`claude mcp add`, `claude mcp remove`) in the folder,
 * so the tool decides where and how the server is kept, exactly as when the person types the command.
 *
 * Only what belongs to the folder is changed from here: the project's own list (`.mcp.json`, shared with whoever
 * works on the project) and the person's list for this folder. What the person keeps for every folder is theirs
 * to change in the tool.
 */

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$/;
/** Where a server is kept, in the tool's own word for it, by what the list of the folder calls it (kit.js). */
const SCOPES = Object.freeze({ project: 'project', 'yours, for this folder': 'local' });

/**
 * The words of a command as a person writes them: split at spaces, with "double" and 'single' quotes keeping
 * spaces together. Nothing is expanded or run by a shell.
 * @returns {string[] | null} null when a quote is never closed
 */
function wordsOf(line) {
  const out = [];
  let word = null;
  let quote = null;
  for (const c of String(line || '')) {
    if (quote) {
      if (c === quote) quote = null;
      else word += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      word = word ?? '';
    } else if (/\s/.test(c)) {
      if (word !== null) out.push(word);
      word = null;
    } else word = (word ?? '') + c;
  }
  if (quote) return null;
  if (word !== null) out.push(word);
  return out;
}

/** An address a server is reached at: https anywhere, http on this computer only. */
function addressOf(text) {
  try {
    const url = new URL(String(text).trim());
    const here = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol === 'https:' || (url.protocol === 'http:' && here)) return url.username || url.password ? null : url.href;
  } catch {
    /* not an address: a command */
  }
  return null;
}

/**
 * The arguments of the tool's own command that adds a server.
 * @param {{ name: string, target: string, from: string }} input  `target`: an address, or the command that starts it
 * @returns {string[]}
 */
function addArgs({ name, target, from }) {
  const scope = SCOPES[from];
  if (!scope) throw new Error('A server is added for this project, or for you in this folder.');
  if (!NAME.test(String(name || ''))) throw new Error('Name the server with letters, digits, - or _ (60 at most).');
  const text = String(target || '').trim();
  if (!text || text.length > 2000) throw new Error('Say where the server is (an address) or the command that starts it.');
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    const address = addressOf(text);
    if (!address) throw new Error('A server is reached at an https address (or http on this computer), without a name or password in it.');
    return ['mcp', 'add', '--scope', scope, '--transport', 'http', name, address];
  }
  const words = wordsOf(text);
  if (!words || !words.length) throw new Error('That command has a quote that is never closed.');
  // (after "--" nothing is read as an option of the tool, whatever the command's own words are)
  return ['mcp', 'add', '--scope', scope, name, '--', ...words];
}

/** The arguments of the tool's own command that takes a server away. @param {{ name: string, from: string }} input */
function removeArgs({ name, from }) {
  const scope = SCOPES[from];
  if (!scope) throw new Error('What you keep for every folder is changed in the tool itself.');
  if (!NAME.test(String(name || ''))) throw new Error('That is not the name of a server.');
  return ['mcp', 'remove', '--scope', scope, name];
}

/**
 * @param {{ run: (file: string, args: string[], options: object, done: (err: any, stdout: string, stderr: string) => void) => any }} deps
 */
function createKitChange({ run }) {
  /** Runs the tool's own command in the folder and gives back its last words; a refusal is said in the tool's words. */
  const ask = (file, args, { cwd, env }) =>
    new Promise((resolve, reject) => {
      run(file, args, { cwd, env, timeout: 30000, encoding: 'utf8', maxBuffer: 1 << 20, windowsHide: true }, (err, stdout, stderr) => {
        const said = (text) =>
          String(text || '')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .pop() || '';
        if (err) return reject(new Error((said(stderr) || said(stdout) || 'Claude Code did not do that.').slice(0, 300)));
        return resolve(said(stdout).slice(0, 300));
      });
    });
  return {
    add: (file, input, at) => ask(file, addArgs(input), at),
    remove: (file, input, at) => ask(file, removeArgs(input), at),
  };
}

module.exports = { createKitChange, addArgs, removeArgs, wordsOf, addressOf, SCOPES };
