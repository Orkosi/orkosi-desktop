'use strict';

/**
 * transcript-files.js — what a tool call did to files, and what a Codex call really runs, read from the call's own
 * input so the chat can say it in plain words: the files a call changed with the lines it added and took away
 * (a card in the conversation), and the commands inside Codex's `exec` wrapper (`text((await
 * tools.exec_command({cmd: "…"})).output)`), which the person should read as "Ran …", never as that line.
 */

const MOST_FILES = 20;

const lines = (text) => (text ? String(text).split('\n').length : 0);

/**
 * The files a tool call of Claude Code changed. Edit: what was taken away and what was put; Write: the whole file
 * as new lines; a notebook edit: its cell. Null for a call that changes no file.
 * @param {string} name @param {any} input
 * @returns {Array<{ path: string, added: number, removed: number }>|null}
 */
function changesOf(name, input) {
  const i = input && typeof input === 'object' ? input : {};
  const file = typeof i.file_path === 'string' ? i.file_path : typeof i.notebook_path === 'string' ? i.notebook_path : '';
  if (!file) return null;
  if (name === 'Edit' && typeof i.new_string === 'string') {
    return [{ path: file, added: lines(i.new_string), removed: lines(i.old_string) }];
  }
  if (name === 'MultiEdit' && Array.isArray(i.edits)) {
    let added = 0;
    let removed = 0;
    for (const e of i.edits) {
      added += lines(e?.new_string);
      removed += lines(e?.old_string);
    }
    return [{ path: file, added, removed }];
  }
  if (name === 'Write' && typeof i.content === 'string') return [{ path: file, added: lines(i.content), removed: 0 }];
  if (name === 'NotebookEdit' && typeof i.new_source === 'string') return [{ path: file, added: lines(i.new_source), removed: 0 }];
  return null;
}

/**
 * The files of a patch as Codex writes one (`*** Update File: a.js`, then lines that begin with `+` or `-`).
 * @param {string} text
 * @returns {Array<{ path: string, added: number, removed: number }>|null}
 */
function patchFiles(text) {
  const out = [];
  let now = null;
  for (const line of String(text || '').split('\n')) {
    const head = /^\*\*\* (Update|Add|Delete) File: (.+)$/.exec(line);
    if (head) {
      if (out.length >= MOST_FILES) break;
      now = { path: head[2].trim(), added: 0, removed: 0 };
      out.push(now);
      continue;
    }
    if (!now || /^\*\*\* /.test(line)) continue;
    if (line.startsWith('+')) now.added += 1;
    else if (line.startsWith('-')) now.removed += 1;
  }
  return out.length ? out : null;
}

/**
 * A string of JavaScript read from `at`: "…", '…' or `…` with its escapes. Answers the text and where it ends,
 * or null when no string starts there.
 */
function stringAt(code, at) {
  const quote = code[at];
  if (!['"', "'", '`'].includes(quote)) return null;
  let out = '';
  for (let i = at + 1; i < code.length; i += 1) {
    const c = code[i];
    if (c === '\\' && i + 1 < code.length) {
      const next = code[i + 1];
      out += { n: '\n', t: '\t', r: '\r', 0: '\0' }[next] ?? next;
      i += 1;
    } else if (c === quote) return { text: out, end: i + 1 };
    else out += c;
  }
  return { text: out, end: code.length };
}

/**
 * The commands a Codex `exec` call runs: every `exec_command({cmd: "…"})` in its code, in order. Empty when the
 * code holds none (it is then shown as the code it is).
 * @param {string} code
 * @returns {string[]}
 */
function execCommandsOf(code) {
  const text = String(code || '');
  const out = [];
  const call = /exec_command\s*\(\s*\{/g;
  for (let m = call.exec(text); m; m = call.exec(text)) {
    const key = /\bcmd\s*:\s*/g;
    key.lastIndex = m.index + m[0].length;
    const k = key.exec(text);
    if (!k || k.index > m.index + m[0].length + 200) continue;
    const found = stringAt(text, k.index + k[0].length);
    if (found && found.text.trim()) {
      out.push(found.text.trim());
      call.lastIndex = found.end;
    }
  }
  return out;
}

module.exports = { changesOf, patchFiles, execCommandsOf };
