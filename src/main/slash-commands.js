'use strict';

/**
 * slash-commands.js — what "/" offers in the message box of a chat: the commands the person's own coding tool said
 * it has (read from its own stream, direct-chat.js), and the person's own commands and skills found in the tool's
 * folders on this computer. The folders are only read, the tool is never run to list them.
 *
 * Claude Code: `~/.claude/commands/**.md` and `<folder>/.claude/commands/**.md` (a file in a subfolder is named
 * `sub:name`), `~/.claude/skills/<name>/SKILL.md` and `<folder>/.claude/skills/<name>/SKILL.md`. The name and the
 * words about each are read from the file's front matter (`name`, `description`, `argument-hint`).
 * Codex: `~/.codex/prompts/*.md`. Any other tool: nothing.
 *
 * (The folders and the naming follow Claude Code's own documentation; Orca reads the same folders:
 * stablyai/orca src/main/claude/command-catalog, MIT, NOTICE.md. The code here is this app's own.)
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MOST_ENTRIES = 600;
const MOST_DEPTH = 3;
const HEAD_BYTES = 8 * 1024;
const MOST_NAME = 120;
const MOST_WORDS = 200;

const oneLine = (text, most) =>
  String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most);

/** A value of the front matter as it was meant: without its quotes, a folded block joined into one line. */
function valueOf(lines, at) {
  const line = lines[at];
  const colon = line.indexOf(':');
  let value = line.slice(colon + 1).trim();
  if (value === '>' || value === '|' || /^[>|][-+]?$/.test(value)) {
    const got = [];
    for (let i = at + 1; i < lines.length && /^\s+\S/.test(lines[i]); i += 1) got.push(lines[i].trim());
    return got.join(' ');
  }
  const quoted = /^"((?:[^"\\]|\\.)*)"$/.exec(value) || /^'((?:[^']|'')*)'$/.exec(value);
  if (quoted) value = value.startsWith('"') ? quoted[1].replace(/\\(.)/g, '$1') : quoted[1].replace(/''/g, "'");
  return value;
}

/**
 * The front matter of a command or skill file: `name`, `description`, `argument-hint` when they are there.
 * @param {string} text the first part of the file
 */
function frontMatter(text) {
  const out = { name: '', description: '', hint: '' };
  const lines = String(text || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  if (lines[0]?.trim() !== '---') return out;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end === -1) return out;
  for (let i = 1; i < end; i += 1) {
    const key = /^([A-Za-z][\w-]*)\s*:/.exec(lines[i])?.[1]?.toLowerCase();
    if (!key) continue;
    if (key === 'name') out.name = oneLine(valueOf(lines, i), MOST_NAME);
    else if (key === 'description') out.description = oneLine(valueOf(lines, i), MOST_WORDS);
    else if (key === 'argument-hint' || key === 'argument_hint') out.hint = oneLine(valueOf(lines, i), 100);
  }
  return out;
}

/** The first words of a file without front matter, as what it is about. */
function firstWords(text) {
  const body = String(text || '').replace(/^\uFEFF?---\n[\s\S]*?\n---\n?/, '');
  const line = body.split('\n').find((l) => l.trim() && !/^#/.test(l.trim())) || body.split('\n').find((l) => l.trim()) || '';
  return oneLine(line.replace(/^#+\s*/, ''), MOST_WORDS);
}

async function head(file) {
  let handle;
  try {
    handle = await fs.promises.open(file, 'r');
    const buffer = Buffer.alloc(HEAD_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, HEAD_BYTES, 0);
    return buffer.subarray(0, bytesRead).toString('utf8');
  } catch {
    return '';
  } finally {
    await handle?.close().catch(() => {});
  }
}

/** A folder's entries, links followed by a look at what they lead to; nothing when it is not a folder. */
async function entriesOf(dir, budget) {
  let names;
  try {
    names = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of names.sort((a, b) => a.name.localeCompare(b.name))) {
    if (budget.left <= 0) break;
    budget.left -= 1;
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    let isDir = entry.isDirectory();
    let isFile = entry.isFile();
    if (entry.isSymbolicLink()) {
      try {
        const stat = await fs.promises.stat(full);
        isDir = stat.isDirectory();
        isFile = stat.isFile();
      } catch {
        continue;
      }
    }
    out.push({ name: entry.name, full, isDir, isFile });
  }
  return out;
}

/** `/name` for each Markdown file of a commands folder, a subfolder's as `sub:name`. */
async function commandsIn(root, kind, from, budget, prefix = [], depth = 0) {
  if (depth > MOST_DEPTH) return [];
  const out = [];
  for (const e of await entriesOf(root, budget)) {
    if (e.isDir) out.push(...(await commandsIn(e.full, kind, from, budget, [...prefix, e.name], depth + 1)));
    else if (e.isFile && e.name.endsWith('.md')) {
      const text = await head(e.full);
      const fm = frontMatter(text);
      const name = [...prefix, e.name.slice(0, -3)].join(':');
      if (!/^[\w:.-]{1,120}$/.test(name)) continue;
      out.push({ name, description: fm.description || firstWords(text), hint: fm.hint, kind, from });
    }
  }
  return out;
}

/** `/name` for each `<name>/SKILL.md` of a skills folder. */
async function skillsIn(root, from, budget) {
  const out = [];
  for (const e of await entriesOf(root, budget)) {
    if (!e.isDir) continue;
    const file = path.join(e.full, 'SKILL.md');
    const text = await head(file);
    if (!text) continue;
    const fm = frontMatter(text);
    const name = /^[\w.-]{1,120}$/.test(fm.name) ? fm.name : e.name;
    if (!/^[\w.-]{1,120}$/.test(name)) continue;
    out.push({ name, description: fm.description || firstWords(text), hint: fm.hint, kind: 'skill', from });
  }
  return out;
}

/** The homes of the tools' own files, as the rest of the app finds them (sessions.js). */
const claudeHome = (env = process.env) => env.ORKOSI_DESKTOP_CLAUDE_HOME || path.join(os.homedir(), '.claude');
const codexHome = (env = process.env) => env.ORKOSI_DESKTOP_CODEX_HOME || env.CODEX_HOME || path.join(os.homedir(), '.codex');

/**
 * Everything "/" may mean in a chat with `agent` in `cwd`: the tool's own list first, then the folder's commands,
 * the person's, the skills. One name is listed once; the folder's words win over an empty line of the tool's.
 * @param {{ agent: string, cwd: string, env?: object, toolCommands?: { name: string, description?: string, hint?: string }[] }} o
 * @returns {Promise<{ name: string, description: string, hint: string, kind: 'builtin'|'command'|'skill', from: 'tool'|'project'|'you' }[]>}
 */
async function listCommands({ agent, cwd, env = process.env, toolCommands = [] }) {
  const budget = { left: MOST_ENTRIES };
  const found = [];
  if (agent === 'claude') {
    const home = claudeHome(env);
    found.push(...(await commandsIn(path.join(cwd, '.claude', 'commands'), 'command', 'project', budget)));
    found.push(...(await commandsIn(path.join(home, 'commands'), 'command', 'you', budget)));
    found.push(...(await skillsIn(path.join(cwd, '.claude', 'skills'), 'project', budget)));
    found.push(...(await skillsIn(path.join(home, 'skills'), 'you', budget)));
  } else if (agent === 'codex') {
    found.push(...(await commandsIn(path.join(codexHome(env), 'prompts'), 'command', 'you', budget)));
  }
  const out = [];
  const seen = new Map();
  for (const c of Array.isArray(toolCommands) ? toolCommands : []) {
    const name = oneLine(c?.name, MOST_NAME);
    if (!/^[\w:.-]+$/.test(name) || seen.has(name)) continue;
    const row = { name, description: oneLine(c.description, MOST_WORDS), hint: oneLine(c.hint, 100), kind: 'builtin', from: 'tool' };
    seen.set(name, row);
    out.push(row);
  }
  for (const c of found) {
    const had = seen.get(c.name);
    if (had) {
      // the tool listed it too (it reads the same folders): it is the person's, with the first file's words; a
      // second file of the same name (the person's, shadowed by the folder's) is not listed
      if (had.from === 'tool') {
        had.kind = c.kind;
        had.from = c.from;
        if (!had.description) had.description = c.description;
        if (!had.hint) had.hint = c.hint;
      }
      continue;
    }
    seen.set(c.name, c);
    out.push(c);
  }
  return out;
}

module.exports = { listCommands, frontMatter, firstWords, claudeHome, codexHome };
