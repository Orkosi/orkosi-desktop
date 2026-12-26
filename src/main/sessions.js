'use strict';

/**
 * sessions.js — the earlier conversations a coding tool had in a folder, so one can be read again or continued.
 *
 * Nothing here is the app's own record: the list is read from the files the tools themselves keep on the computer.
 *   - Claude Code: `<its home>/projects/<the folder's path with every other character made a dash>/<id>.jsonl`
 *   - Codex: `<its home>/sessions/YYYY/MM/DD/rollout-*.jsonl`, each naming the folder it ran in on its first line
 *   - Gemini CLI: `<its home>/tmp/<project>/chats/session-*.jsonl` (transcript-gemini.js says how the project is named)
 *   - Cursor Agent: `<its home>/chats/<md5 of the folder's path>/<chat id>/store.db` (transcript-cursor.js)
 *   - opencode: the sessions of the folder in its database (transcript-opencode.js)
 * Only the beginning and the end of a file are read for the list (the first words of the person, the title the
 * tool gave it); a store is asked for its conversation. Continuing one is the tool's own `--resume <id>` /
 * `resume <id>`, started in a terminal as ever.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { itemsOf, parseChunk, decoderOf, STORES } = require('./transcript');
const { sessionMeta, findCodexSession } = require('./transcript-codex');
const { geminiSessionFiles, geminiHome, findGeminiSession } = require('./transcript-gemini');
const { cursorSessions, cursorHome, readCursorStore, findCursorSession } = require('./transcript-cursor');
const { opencodeSessions, opencodeHome, readOpencodeSession, findOpencodeSession } = require('./transcript-opencode');

const HEAD_BYTES = 256 * 1024;
const TAIL_BYTES = 96 * 1024;
const MAX_FILES = 400; // of one folder, newest first
const CODEX_DAYS = 30;
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{7,79}$/;

const real = (dir) => {
  try {
    return fs.realpathSync(dir);
  } catch {
    return path.resolve(dir);
  }
};

/** The name Claude Code gives the folder that holds a project's conversations. */
const claudeFolder = (cwd) => String(cwd).replace(/[^a-zA-Z0-9]/g, '-');

/** Where Claude Code keeps its files: its own variable, else the usual place (the first name is for this app's tests). */
const claudeHome = (env = process.env) =>
  env.ORKOSI_ACCOUNT_CLAUDE || // the account the person chose for the tool (accounts.js)
  env.ORKOSI_DESKTOP_CLAUDE_HOME ||
  process.env.ORKOSI_DESKTOP_CLAUDE_HOME ||
  env.CLAUDE_CONFIG_DIR ||
  path.join(os.homedir(), '.claude');

const codexHome = (env = process.env) =>
  env.ORKOSI_ACCOUNT_CODEX ||
  env.ORKOSI_DESKTOP_CODEX_HOME ||
  process.env.ORKOSI_DESKTOP_CODEX_HOME ||
  env.CODEX_HOME ||
  path.join(os.homedir(), '.codex');

/** A part of a file as text; '' when it cannot be read. */
function slice(file, from, length) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const buffer = Buffer.alloc(length);
    return buffer.subarray(0, fs.readSync(fd, buffer, 0, length, from)).toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

const oneLine = (text) =>
  String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);

/** The whole lines of a piece of a file: a piece that starts in the middle of the file loses its first line. */
function lines(text, { fromStart, toEnd }) {
  let body = text;
  if (!fromStart) body = body.slice(body.indexOf('\n') + 1);
  if (!toEnd) body = body.slice(0, body.lastIndexOf('\n') + 1);
  return body;
}

/**
 * What a conversation file is about: the person's first words and the tool's title for it.
 * @returns {{ first: string, title: string|null } | null} null: nobody said anything in it
 */
function describe(file, size, read) {
  const head = slice(file, 0, Math.min(size, HEAD_BYTES));
  const whole = size <= HEAD_BYTES;
  const parsed = parseChunk(lines(head, { fromStart: true, toEnd: whole }), '', read).items;
  let first = null;
  let title = null;
  for (const item of parsed) {
    if (item.kind === 'user') first = first || oneLine(item.text);
    else if (item.kind === 'title') title = oneLine(item.text);
  }
  if (!whole) {
    // the title a tool gives a long conversation is written again near its end
    const tail = slice(file, size - TAIL_BYTES, TAIL_BYTES);
    for (const item of parseChunk(lines(tail, { fromStart: false, toEnd: true }), '', read).items) {
      if (item.kind === 'title') title = oneLine(item.text);
    }
  }
  return first ? { first, title } : null;
}

/** The `.jsonl` files of a folder, newest first. */
function jsonlOf(dir, test = () => true) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    if (!name.endsWith('.jsonl') || !test(name)) continue;
    try {
      const stat = fs.statSync(path.join(dir, name));
      if (stat.isFile() && stat.size > 0) out.push({ file: path.join(dir, name), at: stat.mtimeMs, size: stat.size });
    } catch {
      /* gone meanwhile */
    }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, MAX_FILES);
}

/** Claude Code's conversations of a folder. `known`: files a running session named (their folder is looked in too). */
function claudeSessions({ cwd, env, known = [], limit }) {
  const home = claudeHome(env);
  const dirs = new Set([
    path.join(home, 'projects', claudeFolder(real(cwd))),
    path.join(home, 'projects', claudeFolder(path.resolve(cwd))),
  ]);
  for (const file of known) if (file) dirs.add(path.dirname(file));
  const seen = new Set();
  const out = [];
  const files = [...dirs].flatMap((dir) => jsonlOf(dir)).sort((a, b) => b.at - a.at);
  for (const f of files) {
    const id = path.basename(f.file, '.jsonl');
    if (seen.has(id) || !SESSION_ID.test(id)) continue;
    seen.add(id);
    const about = describe(f.file, f.size, itemsOf);
    if (about) out.push({ agent: 'claude', id, file: f.file, at: f.at, ...about });
    if (out.length >= limit) break;
  }
  return out;
}

/** The day folders of Codex's sessions, newest first, `days` back from `now`. */
function codexDays(home, now, days) {
  const out = [];
  const seen = new Set();
  for (let i = 0; i <= days; i += 1) {
    const d = new Date(now - i * 86400000);
    for (const [y, m, day] of [
      [d.getFullYear(), d.getMonth() + 1, d.getDate()],
      [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()],
    ]) {
      const dir = path.join(home, 'sessions', String(y), String(m).padStart(2, '0'), String(day).padStart(2, '0'));
      if (!seen.has(dir)) {
        seen.add(dir);
        out.push(dir);
      }
    }
  }
  return out;
}

/** Codex's conversations of a folder in the last weeks. */
function codexSessions({ cwd, env, limit, now = Date.now() }) {
  const want = real(cwd);
  const out = [];
  const seen = new Set();
  for (const dir of codexDays(codexHome(env), now, CODEX_DAYS)) {
    for (const f of jsonlOf(dir, (name) => name.startsWith('rollout-'))) {
      const meta = sessionMeta(f.file);
      if (!meta?.id || !meta.cwd || real(meta.cwd) !== want || seen.has(meta.id) || !SESSION_ID.test(meta.id)) continue;
      seen.add(meta.id);
      const about = describe(f.file, f.size, decoderOf('codex'));
      if (about) out.push({ agent: 'codex', id: meta.id, file: f.file, at: f.at, ...about });
    }
    if (out.length >= limit) break;
  }
  return out.sort((a, b) => b.at - a.at).slice(0, limit);
}

/**
 * The conversation files of some folders, not yet read: for looking through them (session-search.js).
 * @param {{ folders: { id: string, dir: string }[], env?: NodeJS.ProcessEnv, now?: number }} input
 * @returns {{ agent: string, id: string, file: string, at: number, size: number, folder: string }[]} newest first
 */
function sessionFiles({ folders, env = process.env, now = Date.now() }) {
  const out = [];
  const seen = new Set();
  const add = (agent, id, f, folder) => {
    if (seen.has(f.file) || !SESSION_ID.test(id)) return;
    seen.add(f.file);
    out.push({ agent, id, file: f.file, at: f.at, size: f.size, folder });
  };
  const byDir = new Map();
  for (const folder of folders) {
    for (const dir of new Set([real(folder.dir), path.resolve(folder.dir)])) {
      for (const f of jsonlOf(path.join(claudeHome(env), 'projects', claudeFolder(dir))))
        add('claude', path.basename(f.file, '.jsonl'), f, folder.id);
    }
    if (!byDir.has(real(folder.dir))) byDir.set(real(folder.dir), folder.id);
  }
  for (const dir of codexDays(codexHome(env), now, CODEX_DAYS)) {
    for (const f of jsonlOf(dir, (name) => name.startsWith('rollout-'))) {
      const meta = sessionMeta(f.file);
      const folder = meta?.id && meta.cwd ? byDir.get(real(meta.cwd)) : null;
      if (folder) add('codex', meta.id, f, folder);
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Gemini CLI's conversations of a folder. */
function geminiSessions({ cwd, env, limit }) {
  const out = [];
  for (const f of geminiSessionFiles({ cwd, home: geminiHome(env) })) {
    if (!SESSION_ID.test(f.id)) continue;
    const about = describe(f.file, f.size, decoderOf('gemini'));
    if (about) out.push({ agent: 'gemini', id: f.id, file: f.file, at: f.at, ...about });
    if (out.length >= limit) break;
  }
  return out;
}

/** What a conversation kept in a store is about: the person's first words, the tool's title for it. */
function aboutStore(agent, file) {
  const read = agent === 'cursor' ? readCursorStore(file) : agent === 'opencode' ? readOpencodeSession(file) : null;
  if (!read) return null;
  const first = read.items.find((i) => i.kind === 'user');
  return first ? { first: oneLine(first.text), title: read.title ? oneLine(read.title) : null } : null;
}

/** Cursor Agent's and opencode's conversations of a folder: each a store, asked for its first words. */
function storeSessions(agent, { cwd, env, limit }) {
  const list =
    agent === 'cursor' ? cursorSessions({ cwd, home: cursorHome(env) }) : opencodeSessions({ cwd, home: opencodeHome(env), env });
  const out = [];
  for (const s of list) {
    if (!SESSION_ID.test(s.id)) continue;
    const about = aboutStore(agent, s.file);
    if (about) out.push({ agent, id: s.id, file: s.file, at: s.at, ...about });
    if (out.length >= limit) break;
  }
  return out;
}

/** What one conversation is about (its first words, its title); null when nobody said anything in it. */
const aboutSession = (file, agent) => {
  if (STORES[agent]) return aboutStore(agent, file);
  try {
    return describe(file, fs.statSync(file).size, decoderOf(agent));
  } catch {
    return null;
  }
};

/**
 * The conversation of the tool that runs in `cwd` since `since`, for a tool that names its file to nobody: found
 * where that tool keeps its files (`home`: another place, for an account of the tool or a test). Null for Claude
 * Code (it names its file itself) and when nothing was written yet.
 * @param {string} agent @param {{ cwd: string, since: number, home?: string, env?: NodeJS.ProcessEnv }} a
 * @returns {string|null}
 */
function findSession(agent, { cwd, since, home, env = process.env }) {
  if (agent === 'codex') return findCodexSession({ cwd, since, home: home || codexHome(env) });
  if (agent === 'gemini') return findGeminiSession({ cwd, since, home: home || geminiHome(env) });
  if (agent === 'cursor') return findCursorSession({ cwd, since, home: home || cursorHome(env) });
  if (agent === 'opencode') return findOpencodeSession({ cwd, since, home: home || opencodeHome(env), env });
  return null;
}

/** The tools whose earlier conversations can be read, and whose file is followed the same way (transcript.js). */
const CHAT_AGENTS = Object.freeze(['claude', 'codex', 'gemini', 'cursor', 'opencode']);
/** How a tool's conversation is followed: its own id, for the tools that have a reader; 'claude' for the rest. */
const formatOf = (agent) => (CHAT_AGENTS.includes(agent) ? agent : 'claude');

/**
 * The earlier conversations of a folder, newest first.
 * @param {{ cwd: string, agents?: string[], env?: NodeJS.ProcessEnv, known?: string[], limit?: number, now?: number }} input
 * @returns {{ agent: string, id: string, file: string, at: number, first: string, title: string|null }[]}
 */
function listSessions({ cwd, agents = CHAT_AGENTS, env = process.env, known = [], limit = 40, now }) {
  const out = [];
  if (agents.includes('claude')) out.push(...claudeSessions({ cwd, env, known, limit }));
  if (agents.includes('codex')) out.push(...codexSessions({ cwd, env, limit, now }));
  if (agents.includes('gemini')) out.push(...geminiSessions({ cwd, env, limit }));
  for (const agent of ['cursor', 'opencode']) if (agents.includes(agent)) out.push(...storeSessions(agent, { cwd, env, limit }));
  return out.sort((a, b) => b.at - a.at).slice(0, limit);
}

module.exports = {
  listSessions,
  sessionFiles,
  aboutSession,
  findSession,
  formatOf,
  CHAT_AGENTS,
  claudeFolder,
  claudeHome,
  codexHome,
  codexDays,
  jsonlOf,
  SESSION_ID,
};
