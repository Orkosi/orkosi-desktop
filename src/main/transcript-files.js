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
 * A piece Codex kept between calls (`${load("d")}`) is put back when it was seen stored (`kept`), else shown as a
 * gap; the kept prefix written before the command (`load("q") + \`…\``) the same way.
 */
const clean = (command, prefixes, kept) => {
  const piece = (key) => (kept.has(key) ? kept.get(key) : '…');
  const head = prefixes.map(piece).join('');
  return `${head}${command}`
    .replace(/\$\{\s*load\((['"`])([^'"`]*)\1\)\s*\}/g, (_, q, key) => piece(key))
    .replace(/^\s*(?:…\s*)+/, '')
    .trim();
};

/**
 * The pieces a Codex `exec` call stores for later calls (`store("d", "cd ~/site; ")`): key → text, for the ones
 * that are plain text (a stored helper of code is not a piece of a command). Added to `kept`.
 * @param {string} code @param {Map<string, string>} kept
 */
function keepStored(code, kept) {
  const text = String(code || '');
  const store = /\bstore\s*\(\s*(["'`])([^"'`]*)\1\s*,\s*/g;
  for (let m = store.exec(text); m; m = store.exec(text)) {
    const s = stringAt(text, m.index + m[0].length);
    if (!s) continue;
    if (!/\btools\.|=>|\bawait\b/.test(s.text)) kept.set(m[2], s.text);
    store.lastIndex = s.end;
  }
  return kept;
}

/**
 * The commands a Codex `exec` call runs, in order: every `exec_command({cmd: "…"})` in its code, and every call of
 * a helper Codex kept for itself (`await eval(load(""))("…")`, also with a kept prefix: `load("q") + \`…\``, put
 * back from `kept` when it was seen stored). Empty when the code holds none (it is then said by the tools it uses,
 * execToolsOf, or shown as the code it is).
 * @param {string} code @param {Map<string, string>} [kept] the stored pieces of the session (keepStored)
 * @returns {string[]}
 */
function execCommandsOf(code, kept = new Map()) {
  const text = String(code || '');
  const found = []; // { at, text, prefixes }
  const call = /exec_command\s*\(\s*\{/g;
  for (let m = call.exec(text); m; m = call.exec(text)) {
    const key = /\bcmd\s*:\s*/g;
    key.lastIndex = m.index + m[0].length;
    const k = key.exec(text);
    if (!k || k.index > m.index + m[0].length + 200) continue;
    const s = stringAt(text, k.index + k[0].length);
    if (s && s.text.trim()) {
      found.push({ at: m.index, text: s.text, prefixes: [] });
      call.lastIndex = s.end;
    }
  }
  // the helper: `eval(load("…"))(` then the command, perhaps after kept prefixes (`load("q") +`)
  const helper = /eval\s*\(\s*load\s*\([^)]*\)\s*\)\s*\(\s*((?:load\s*\((["'`])[^"'`]*\2\)\s*\+\s*)*)/g;
  for (let m = helper.exec(text); m; m = helper.exec(text)) {
    const s = stringAt(text, m.index + m[0].length);
    if (s && s.text.trim()) {
      const prefixes = [...m[1].matchAll(/load\s*\((["'`])([^"'`]*)\1\)/g)].map((p) => p[2]);
      found.push({ at: m.index, text: s.text, prefixes });
      helper.lastIndex = s.end;
    }
  }
  return found
    .sort((a, b) => a.at - b.at)
    .map((f) => clean(f.text, f.prefixes, kept))
    .filter(Boolean);
}

/**
 * What else the code of a Codex `exec` call does, when it runs no command: the tools it calls, in order. Each is
 * `{ tool, arg }`: the tool's name after `tools.` (`write_stdin`, `web__run`, `view_image`, `apply_patch`,
 * `mcp__<server>__<tool>`) and, when its argument is a string or holds a string, the first string.
 * @param {string} code
 * @returns {Array<{ tool: string, arg: string }>}
 */
function execToolsOf(code) {
  const text = String(code || '');
  const out = [];
  const call = /\btools\.([A-Za-z_][\w]*)\s*\(/g;
  for (let m = call.exec(text); m; m = call.exec(text)) {
    const from = m.index + m[0].length;
    const window = text.slice(from, from + 600);
    const quote = /["'`]/.exec(window);
    const s = quote ? stringAt(text, from + quote.index) : null;
    out.push({ tool: m[1], arg: s ? s.text : '' });
  }
  return out;
}

module.exports = { changesOf, patchFiles, execCommandsOf, execToolsOf, keepStored };
