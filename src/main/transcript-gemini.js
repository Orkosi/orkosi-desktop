'use strict';

/**
 * transcript-gemini.js — Gemini CLI's conversation as messages, read from the file Gemini CLI itself writes for each
 * session: one JSON record a line, under its own folder for the project,
 * `<its home>/tmp/<project>/chats/session-<time>-<id>.jsonl`.
 *
 * Gemini CLI is given no hook that names that file, so it is found: the newest session file of the project's folder
 * written since the terminal started. The project's folder is named by the short id its registry (`projects.json`
 * in its home) keeps for the folder's path, or (its earlier versions) by the SHA-256 of that path; a file's first
 * line names the hash of its project too. Nothing is written anywhere; the app only reads.
 *
 * The shapes are those of Gemini CLI's recording service (packages/core/src/services/chatRecordingService.ts and
 * chatRecordingTypes.ts of github.com/google-gemini/gemini-cli, Apache-2.0): a first line of metadata
 * (`sessionId`, `projectHash`, `startTime`), then one record per message (`type` 'user' or 'gemini', `content`,
 * `thoughts`, `toolCalls`, `tokens`, `model`) and the changes written after it: `{"$patch": …}` (a call got its
 * result), `{"$set": …}` (the metadata changed), `{"$rewindTo": id}` (the conversation was taken back to a message).
 * Read against the documented shapes: no Gemini CLI was installed on the computer that wrote this.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { cut, summaryOf, detailOf, todosOf, asClaude, todosAsClaude } = require('./transcript-words');

const MAX_TEXT = 24000;
const MAX_RESULT = 8000;
const HEAD_BYTES = 64 * 1024;
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Where Gemini CLI keeps its files: this app's own variable for its tests, else the usual place. */
const geminiHome = (env = process.env) =>
  env.ORKOSI_ACCOUNT_GEMINI ||
  env.ORKOSI_DESKTOP_GEMINI_HOME ||
  process.env.ORKOSI_DESKTOP_GEMINI_HOME ||
  path.join(os.homedir(), '.gemini');

/** The hash Gemini CLI gives a project's path (its first lines carry it; its earlier versions named the folder by it). */
const projectHash = (dir) => crypto.createHash('sha256').update(String(dir)).digest('hex');

/** Gemini CLI's names for its tools → the names the window knows; its argument keys → the window's. */
const AS_CLAUDE = {
  names: {
    read_file: 'Read',
    read_many_files: 'Read',
    list_directory: 'LS',
    glob: 'Glob',
    grep_search: 'Grep',
    search_file_content: 'Grep',
    write_file: 'Write',
    replace: 'Edit',
    edit: 'Edit',
    run_shell_command: 'Bash',
    google_web_search: 'WebSearch',
    web_fetch: 'WebFetch',
    write_todos: 'TodoWrite',
  },
  keys: { absolute_path: 'file_path', dir_path: 'path', file: 'file_path' },
};

/** The text of a message's content: a string, one part, or a list of parts. */
function textOf(content) {
  if (typeof content === 'string') return content;
  const parts = Array.isArray(content) ? content : content ? [content] : [];
  return parts
    .map((p) => (typeof p === 'string' ? p : isObject(p) && typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('\n');
}

/** What a call answered: Gemini keeps it as function responses; its screen text when it has one. */
function resultOf(call) {
  if (typeof call.resultDisplay === 'string' && call.resultDisplay.trim()) return call.resultDisplay;
  const parts = Array.isArray(call.result) ? call.result : call.result ? [call.result] : [];
  const texts = parts.map((p) => {
    if (!isObject(p)) return typeof p === 'string' ? p : '';
    if (typeof p.text === 'string') return p.text;
    const r = isObject(p.functionResponse) && isObject(p.functionResponse.response) ? p.functionResponse.response : null;
    if (!r) return '';
    const said = r.output ?? r.error ?? r.result ?? r.content;
    return typeof said === 'string' ? said : said === undefined ? JSON.stringify(r) : JSON.stringify(said);
  });
  return texts.filter(Boolean).join('\n');
}

/** A call is answered when it has a result, or ended without one. */
const answered = (call) => call.result !== undefined && call.result !== null;
const failed = (call) => ['error', 'cancelled'].includes(String(call.status || ''));

/**
 * Reads the records of one session file, in order. A call is shown when its message is written and its answer
 * when the record that patches it arrives; each is shown once.
 * @returns {(record: any) => any[]} items in the shape of transcript.js
 */
function createGeminiDecoder() {
  let n = 0;
  const shownCalls = new Set(); // the calls told so far
  const answeredCalls = new Set(); // the calls whose answer was told
  const next = () => `g-${(n += 1)}`;

  /** The items of a call: the call itself (once), then its answer (once it has one). */
  const callItems = (call, at) => {
    if (!isObject(call) || typeof call.id !== 'string') return [];
    const out = [];
    if (!shownCalls.has(call.id)) {
      shownCalls.add(call.id);
      const input = isObject(call.args) ? { ...call.args } : {};
      if (Array.isArray(input.todos)) input.todos = todosAsClaude(input.todos, 'description');
      const { name, input: given } = asClaude(String(call.name || 'tool'), input, AS_CLAUDE);
      const todos = todosOf(given);
      const files = filesOf(name, given);
      out.push({
        kind: 'tool',
        id: call.id,
        at: typeof call.timestamp === 'string' ? call.timestamp : at,
        name,
        summary: summaryOf(name, given),
        detail: detailOf(name, given),
        ...(todos ? { todos } : {}),
        ...(files ? { files } : {}),
      });
    }
    if (!answeredCalls.has(call.id) && (answered(call) || failed(call))) {
      answeredCalls.add(call.id);
      out.push({
        kind: 'result',
        id: next(),
        at,
        toolId: call.id,
        error: failed(call),
        text: cut(resultOf(call) || (failed(call) ? String(call.status) : ''), MAX_RESULT),
      });
    }
    return out;
  };

  return (record) => {
    const r = isObject(record) ? record : {};
    if (r.$patch !== undefined) {
      const p = isObject(r.$patch) ? r.$patch : {};
      const updates = Array.isArray(p.updates) ? p.updates : [p];
      return updates.flatMap((u) => (isObject(u) && Array.isArray(u.toolCalls) ? u.toolCalls.flatMap((c) => callItems(c, null)) : []));
    }
    if (r.$rewindTo !== undefined)
      return [{ kind: 'note', id: next(), at: null, text: 'The conversation was taken back to an earlier message.' }];
    if (r.$set !== undefined) {
      const s = isObject(r.$set) ? r.$set : {};
      return typeof s.summary === 'string' && s.summary.trim() ? [{ kind: 'title', id: 'title', at: null, text: cut(s.summary, 200) }] : [];
    }
    // the first line: the session, not a message
    if (typeof r.sessionId === 'string' && typeof r.id !== 'string') {
      return typeof r.summary === 'string' && r.summary.trim() ? [{ kind: 'title', id: 'title', at: null, text: cut(r.summary, 200) }] : [];
    }
    if (typeof r.id !== 'string') return [];
    const at = typeof r.timestamp === 'string' ? r.timestamp : null;
    const text = textOf(r.displayContent ?? r.content).trim();
    if (r.type === 'user') return text ? [{ kind: 'user', id: r.id, at, text: cut(text, MAX_TEXT) }] : [];
    if (r.type === 'error') return text ? [{ kind: 'assistant', id: r.id, at, text: cut(text, MAX_TEXT), error: true }] : [];
    if (r.type === 'info' || r.type === 'warning') return text ? [{ kind: 'note', id: r.id, at, text: cut(text, 600) }] : [];
    if (r.type !== 'gemini') return [];
    const out = [];
    for (const [i, t] of (Array.isArray(r.thoughts) ? r.thoughts : []).entries()) {
      const thought = [t?.subject, t?.description].filter((s) => typeof s === 'string' && s.trim()).join('\n');
      if (thought)
        out.push({
          kind: 'thinking',
          id: `${r.id}:t${i}`,
          at: typeof t?.timestamp === 'string' ? t.timestamp : at,
          text: cut(thought, MAX_TEXT),
        });
    }
    if (text) out.push({ kind: 'assistant', id: r.id, at, text: cut(text, MAX_TEXT) });
    for (const call of Array.isArray(r.toolCalls) ? r.toolCalls : []) out.push(...callItems(call, at));
    const total = isObject(r.tokens) ? Number(r.tokens.total) : 0;
    if (Number.isFinite(total) && total > 0)
      out.push({ kind: 'usage', id: 'usage', at, tokens: total, model: typeof r.model === 'string' ? r.model : null });
    return out;
  };
}

const lines = (text) => (text ? String(text).split('\n').length : 0);
/** The files a call changed, as a card: a replace as lines taken away and put, a written file as new lines. */
function filesOf(name, input) {
  const file = typeof input.file_path === 'string' ? input.file_path : '';
  if (!file) return null;
  if (name === 'Edit' && typeof input.new_string === 'string')
    return [{ path: file, added: lines(input.new_string), removed: lines(input.old_string) }];
  if (name === 'Write' && typeof input.content === 'string') return [{ path: file, added: lines(input.content), removed: 0 }];
  return null;
}

/** The first line of a session file: which session, which project. Null when it is not one. */
function geminiSessionMeta(file, files = fs) {
  let fd;
  try {
    fd = files.openSync(file, 'r');
    const buffer = Buffer.alloc(HEAD_BYTES);
    const head = buffer.subarray(0, files.readSync(fd, buffer, 0, HEAD_BYTES, 0)).toString('utf8');
    const end = head.indexOf('\n');
    const record = JSON.parse(end === -1 ? head : head.slice(0, end));
    if (!isObject(record) || typeof record.sessionId !== 'string') return null;
    return {
      id: record.sessionId,
      projectHash: typeof record.projectHash === 'string' ? record.projectHash : null,
      kind: record.kind || 'main',
    };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) files.closeSync(fd);
  }
}

const real = (dir) => {
  try {
    return fs.realpathSync(dir);
  } catch {
    return path.resolve(dir);
  }
};

/**
 * The folders of Gemini CLI's home that may hold the sessions of `cwd`: the one its registry names for the folder's
 * path, and the one named by the path's hash (its earlier versions).
 */
function geminiProjectDirs(home, cwd) {
  const dirs = new Set();
  const paths = new Set([real(cwd), path.resolve(cwd)]);
  try {
    const registry = JSON.parse(fs.readFileSync(path.join(home, 'projects.json'), 'utf8'));
    const projects = isObject(registry) && isObject(registry.projects) ? registry.projects : {};
    for (const [known, id] of Object.entries(projects)) {
      if (paths.has(known) && typeof id === 'string' && /^[a-z0-9-]+$/.test(id)) dirs.add(path.join(home, 'tmp', id, 'chats'));
    }
  } catch {
    /* no registry: the hash alone */
  }
  for (const p of paths) dirs.add(path.join(home, 'tmp', projectHash(p), 'chats'));
  return [...dirs];
}

/** The session files of `cwd`, newest first: `{ file, id, at, size }`. */
function geminiSessionFiles({ cwd, home = geminiHome() }) {
  const out = [];
  const seen = new Set();
  for (const dir of geminiProjectDirs(home, cwd)) {
    let names;
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!/^session-.*\.jsonl$/.test(name)) continue;
      const file = path.join(dir, name);
      let stat;
      try {
        stat = fs.statSync(file);
      } catch {
        continue;
      }
      if (!stat.isFile() || stat.size === 0 || seen.has(file)) continue;
      const meta = geminiSessionMeta(file);
      // a session of this project (the folders looked in are the project's own; a helper's session is not shown)
      if (!meta || meta.kind === 'subagent') continue;
      seen.add(file);
      out.push({ file, id: meta.id, at: stat.mtimeMs, size: stat.size });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

/**
 * The session file of the Gemini CLI that runs in `cwd` and was started at `since`: the newest file of the project
 * written since then.
 * @param {{ cwd: string, since: number, home?: string }} a
 * @returns {string|null}
 */
function findGeminiSession({ cwd, since, home = geminiHome() }) {
  const found = geminiSessionFiles({ cwd, home }).find((f) => f.at >= since - 5000);
  return found ? found.file : null;
}

module.exports = {
  createGeminiDecoder,
  findGeminiSession,
  geminiSessionFiles,
  geminiSessionMeta,
  geminiProjectDirs,
  geminiHome,
  projectHash,
};
