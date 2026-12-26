'use strict';

/**
 * transcript-opencode.js — opencode's conversation as messages, read from the database opencode itself keeps for
 * every session: `<its data folder>/opencode.db` (SQLite; `OPENCODE_DB` names another), tables `session_v2` (one
 * row per session: the folder it runs in, its title), `session_message` (one row per message: its kind and its
 * JSON) and `session_part` (the parts of an assistant message: text, reasoning, a tool call with its state).
 *
 * opencode is given no hook that names its session, so it is found: the newest session of the folder made since
 * the terminal started. Nothing is written; the database is opened read-only. The "file" followed names the
 * database and the session in it: `<opencode.db>#<session id>`.
 *
 * The shapes are those of opencode's source (packages/core/src/session/sql.ts and packages/schema/src/session-
 * message.ts of github.com/anomalyco/opencode, MIT). Read against the documented shapes: no opencode was installed
 * on the computer that wrote this. Its earlier versions kept the same sessions as JSON files
 * (storage/session, storage/message, storage/part); those are not read.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { cut, summaryOf, detailOf, todosOf, asClaude } = require('./transcript-words');
const { openReadOnly, createStoreReader } = require('./transcript-store');

const MAX_TEXT = 24000;
const MAX_RESULT = 8000;
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Where opencode keeps its data: this app's own variable for its tests, else the data folder of the system. */
const opencodeHome = (env = process.env) =>
  env.ORKOSI_ACCOUNT_OPENCODE ||
  env.ORKOSI_DESKTOP_OPENCODE_HOME ||
  process.env.ORKOSI_DESKTOP_OPENCODE_HOME ||
  (env.XDG_DATA_HOME ? path.join(env.XDG_DATA_HOME, 'opencode') : path.join(os.homedir(), '.local', 'share', 'opencode'));

/** opencode's database: the one `OPENCODE_DB` names, else `opencode.db` of its data folder. Null when there is none. */
function opencodeDb(home = opencodeHome(), env = process.env) {
  const named = env.OPENCODE_DB && env.OPENCODE_DB !== ':memory:' ? path.resolve(home, env.OPENCODE_DB) : path.join(home, 'opencode.db');
  try {
    return fs.statSync(named).isFile() ? named : null;
  } catch {
    return null;
  }
}

/** opencode's names for its tools → the names the window knows; its argument keys → the window's. */
const AS_CLAUDE = {
  names: {
    bash: 'Bash',
    read: 'Read',
    write: 'Write',
    edit: 'Edit',
    multiedit: 'MultiEdit',
    patch: 'Edit',
    grep: 'Grep',
    glob: 'Glob',
    list: 'LS',
    webfetch: 'WebFetch',
    websearch: 'WebSearch',
    todowrite: 'TodoWrite',
    todoread: 'TodoRead',
    task: 'Task',
  },
  keys: { filePath: 'file_path', oldString: 'old_string', newString: 'new_string' },
};

/** The text of content parts (`[{ type: 'text', text }]`), or of a string. */
function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((p) => (typeof p === 'string' ? p : isObject(p) && typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('\n');
}

const whenOf = (ms) => (Number.isFinite(Number(ms)) && Number(ms) > 0 ? new Date(Number(ms)).toISOString() : null);
const lines = (text) => (text ? String(text).split('\n').length : 0);
/** The files a call changed, as a card. */
function filesOf(name, input) {
  const file = typeof input.file_path === 'string' ? input.file_path : '';
  if (!file) return null;
  if (name === 'Edit' && typeof input.new_string === 'string')
    return [{ path: file, added: lines(input.new_string), removed: lines(input.old_string) }];
  if (name === 'Write' && typeof input.content === 'string') return [{ path: file, added: lines(input.content), removed: 0 }];
  return null;
}

/** A call's input as opencode keeps it: an object, or the JSON text of one while it streams. */
function inputOf(state) {
  const raw = isObject(state) ? state.input : null;
  if (isObject(raw)) return raw;
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return isObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * The items of one message: its row (`type`, `data`, its time) and the parts of it (ordered).
 * @param {{ id: string, type: string, data: any, at: string|null }} message
 * @param {{ ordinal: number, type: string, call_id?: string|null, data: any }[]} parts
 * @returns {any[]} items in the shape of transcript.js
 */
function opencodeItemsOf(message, parts) {
  const { id, type, at } = message;
  const d = isObject(message.data) ? message.data : {};
  if (type === 'user') {
    const said = typeof d.text === 'string' ? d.text : textOf(d.content ?? d.parts);
    return said.trim() ? [{ kind: 'user', id, at, text: cut(said.trim(), MAX_TEXT) }] : [];
  }
  if (type === 'compaction') return [{ kind: 'note', id, at, text: 'The conversation so far was summarised to make room.' }];
  if (type === 'idle') return d.outcome === 'interrupted' ? [{ kind: 'note', id, at, text: 'Stopped by you.' }] : [];
  if (type !== 'assistant') return []; // what opencode writes for itself: a switch of agent or model, a skill, a shell
  const out = [];
  const content = parts.length
    ? parts.map((p) => ({ ...(isObject(p.data) ? p.data : {}), ordinal: p.ordinal }))
    : Array.isArray(d.content)
      ? d.content
      : [];
  content.forEach((p, i) => {
    if (!isObject(p)) return;
    const pid = `${id}:${p.ordinal ?? i}`;
    if (p.type === 'text' && String(p.text || '').trim())
      out.push({ kind: 'assistant', id: pid, at, text: cut(p.text, MAX_TEXT), error: false });
    else if (p.type === 'reasoning' && String(p.text || '').trim())
      out.push({ kind: 'thinking', id: pid, at, text: cut(p.text, MAX_TEXT) });
    else if (p.type === 'tool') {
      const state = isObject(p.state) ? p.state : {};
      const callId = typeof p.id === 'string' && p.id ? p.id : typeof p.callID === 'string' ? p.callID : pid;
      const { name, input } = asClaude(String(p.name || p.tool || 'tool'), inputOf(state), AS_CLAUDE);
      const todos = todosOf(input);
      const files = filesOf(name, input);
      out.push({
        kind: 'tool',
        id: callId,
        at: whenOf(p.time?.created) || at,
        name,
        summary: summaryOf(name, input),
        detail: detailOf(name, input),
        ...(todos ? { todos } : {}),
        ...(files ? { files } : {}),
      });
      if (state.status === 'completed' || state.status === 'error') {
        const text =
          state.status === 'error'
            ? isObject(state.error)
              ? state.error.message || state.error.name || JSON.stringify(state.error)
              : String(state.error ?? '')
            : textOf(state.content) || (typeof state.output === 'string' ? state.output : '');
        out.push({
          kind: 'result',
          id: `${callId}:result`,
          at: whenOf(p.time?.completed) || at,
          toolId: callId,
          error: state.status === 'error',
          text: cut(text, MAX_RESULT),
        });
      }
    } else if (p.type === 'compaction')
      out.push({ kind: 'note', id: pid, at, text: 'The conversation so far was summarised to make room.' });
  });
  if (isObject(d.error)) {
    const said = typeof d.error.message === 'string' ? d.error.message : typeof d.error.name === 'string' ? d.error.name : '';
    if (said) out.push({ kind: 'assistant', id: `${id}:error`, at, text: cut(said, MAX_TEXT), error: true });
  }
  const t = isObject(d.tokens) ? d.tokens : null;
  if (t) {
    const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
    const cache = isObject(t.cache) ? t.cache : {};
    const tokens = n(t.input) + n(t.output) + n(t.reasoning) + n(cache.read) + n(cache.write);
    const model = isObject(d.model) ? d.model.modelID || d.model.id || null : null;
    if (tokens) out.push({ kind: 'usage', id: 'usage', at, tokens, model: typeof model === 'string' ? model : null });
  }
  return out;
}

/** `<opencode.db>#<session id>` → its two parts; null when it is not one. */
function splitKey(key) {
  const at = String(key || '').lastIndexOf('#');
  if (at <= 0) return null;
  const session = String(key).slice(at + 1);
  return /^[A-Za-z0-9][A-Za-z0-9_-]{3,120}$/.test(session) ? { db: String(key).slice(0, at), session } : null;
}

/**
 * The whole conversation of one session as it stands.
 * @param {string} key `<opencode.db>#<session id>`
 * @returns {{ items: any[], title: string|null }|null} null when the database cannot be read now
 */
function readOpencodeSession(key) {
  const parts = splitKey(key);
  if (!parts) return null;
  const db = openReadOnly(parts.db);
  if (!db) return null;
  try {
    const session = db.prepare('select title from session_v2 where id = ?').get(parts.session);
    const messages = db
      .prepare('select id, type, time_created, data from session_message where session_id = ? order by seq')
      .all(parts.session);
    const rows = db
      .prepare('select message_id, ordinal, type, call_id, data from session_part where session_id = ? order by message_id, ordinal')
      .all(parts.session);
    const byMessage = new Map();
    for (const row of rows) {
      if (!byMessage.has(row.message_id)) byMessage.set(row.message_id, []);
      byMessage.get(row.message_id).push({ ...row, data: json(row.data) });
    }
    const items = [];
    for (const m of messages) {
      items.push(
        ...opencodeItemsOf(
          { id: String(m.id), type: String(m.type), at: whenOf(m.time_created), data: json(m.data) },
          byMessage.get(m.id) || [],
        ),
      );
    }
    const title = session && typeof session.title === 'string' && session.title.trim() ? cut(session.title, 200) : null;
    return { items, title };
  } finally {
    db.close();
  }
}

const json = (value) => {
  if (isObject(value)) return value;
  try {
    return JSON.parse(typeof value === 'string' ? value : Buffer.from(value).toString('utf8'));
  } catch {
    return null;
  }
};

/** The reader transcript.js follows an opencode session with. */
function createOpencodeReader(key) {
  return createStoreReader(() => {
    const read = readOpencodeSession(key);
    if (!read) return null;
    return read.title ? [...read.items, { kind: 'title', id: 'title', at: null, text: read.title }] : read.items;
  });
}

const real = (dir) => {
  try {
    return fs.realpathSync(dir);
  } catch {
    return path.resolve(dir);
  }
};

/**
 * The sessions of opencode in `cwd`, newest first (a helper's session, under another, is not listed).
 * @param {{ cwd: string, home?: string, env?: NodeJS.ProcessEnv }} a
 * @returns {{ file: string, id: string, at: number, createdAt: number, title: string|null }[]}
 */
function opencodeSessions({ cwd, home = opencodeHome(), env = process.env }) {
  const file = opencodeDb(home, env);
  if (!file) return [];
  const db = openReadOnly(file);
  if (!db) return [];
  try {
    const wanted = [...new Set([real(cwd), path.resolve(cwd)])];
    const rows = db
      .prepare(
        `select id, title, time_created, time_updated from session_v2 where parent_id is null and directory in (${wanted.map(() => '?').join(',')}) order by time_updated desc`,
      )
      .all(...wanted);
    return rows.map((r) => ({
      file: `${file}#${r.id}`,
      id: String(r.id),
      at: Number(r.time_updated) || Number(r.time_created) || 0,
      createdAt: Number(r.time_created) || 0,
      title: typeof r.title === 'string' && r.title.trim() ? cut(r.title, 200) : null,
    }));
  } catch {
    return []; // a database of another shape (an older opencode)
  } finally {
    db.close();
  }
}

/**
 * The session of the opencode that runs in `cwd` and was started at `since`: the newest made since then.
 * @param {{ cwd: string, since: number, home?: string, env?: NodeJS.ProcessEnv }} a
 * @returns {string|null} `<opencode.db>#<session id>`
 */
function findOpencodeSession({ cwd, since, home = opencodeHome(), env = process.env }) {
  const found = opencodeSessions({ cwd, home, env })
    .filter((s) => s.createdAt >= since - 5000)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  return found ? found.file : null;
}

module.exports = {
  opencodeItemsOf,
  readOpencodeSession,
  createOpencodeReader,
  opencodeSessions,
  findOpencodeSession,
  opencodeHome,
  opencodeDb,
  splitKey,
};
