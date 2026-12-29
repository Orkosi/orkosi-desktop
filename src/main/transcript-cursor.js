'use strict';

/**
 * transcript-cursor.js — Cursor Agent's conversation as messages, read from the store Cursor Agent itself keeps
 * for each chat: `<its home>/chats/<md5 of the folder's path>/<chat id>/store.db` (SQLite) with `meta.json` beside
 * it (the folder, when it was made and last written).
 *
 * In the store, `meta` holds one JSON value (the chat's name, the id of its newest root) and `blobs` the records by
 * their hash: the root lists the hashes of the messages in order (a protocol-buffer list of 32-byte ids), each
 * message a JSON record in the shape of the AI SDK (`role` system | user | assistant | tool, `content` parts of
 * type text, reasoning, tool-call, tool-result). Nothing is written; the store is opened read-only.
 *
 * Read against real files of this computer's Cursor Agent (2026.12): a chat with a shell call sent to the
 * background, a tool result, the system message and the folder notes Cursor writes for itself.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { cut, summaryOf, detailOf, todosOf, asClaude } = require('./transcript-words');
const { openReadOnly, bytesOf, createStoreReader } = require('./transcript-store');

const MAX_TEXT = 24000;
const MAX_RESULT = 8000;
const DEFAULT_NAME = 'New Agent'; // the name Cursor gives a chat before it names it
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Where Cursor Agent keeps its files: this app's own variable for its tests, else the usual place. */
const cursorHome = (env = process.env) =>
  env.ORKOSI_ACCOUNT_CURSOR ||
  env.ORKOSI_DESKTOP_CURSOR_HOME ||
  process.env.ORKOSI_DESKTOP_CURSOR_HOME ||
  path.join(os.homedir(), '.cursor');

/** The name Cursor Agent gives the folder of a project's chats: the MD5 of the project's path. */
const cursorFolder = (cwd) => crypto.createHash('md5').update(String(cwd)).digest('hex');

/** Cursor Agent's names for its tools → the names the window knows; its argument keys → the window's. */
const AS_CLAUDE = {
  names: {
    Shell: 'Bash',
    Read: 'Read',
    ReadFile: 'Read',
    Write: 'Write',
    WriteFile: 'Write',
    StrReplace: 'Edit',
    Edit: 'Edit',
    Ls: 'LS',
    ListDir: 'LS',
    Glob: 'Glob',
    Grep: 'Grep',
    SemanticSearch: 'Grep',
    WebSearch: 'WebSearch',
    WebFetch: 'WebFetch',
    Todo: 'TodoWrite',
    TodoWrite: 'TodoWrite',
  },
  keys: { path: 'file_path', contents: 'content', globPattern: 'pattern', targetDirectory: 'path', searchTerm: 'query' },
};

/** The text of a message's content: a string, or its text parts. */
function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((p) => isObject(p) && p.type === 'text' && typeof p.text === 'string')
    .map((p) => p.text)
    .join('\n');
}

/**
 * What the person wrote: Cursor wraps it in `<user_query>`. Its own notes in the person's place (the folder, a
 * notification that a task finished, with the query Cursor writes for itself after it) are not shown.
 */
function personText(raw) {
  const text = String(raw || '');
  if (/<(system_notification|user_info)\b/.test(text)) return '';
  const query = /<user_query>([\s\S]*?)<\/user_query>/.exec(text);
  if (query) return query[1].trim();
  return /^\s*</.test(text) ? '' : text.trim();
}

/** What a call answered: its text, and whether it failed (said on the part, or on the message that holds it). */
function resultOf(part, message) {
  const high = part.providerOptions?.cursor?.highLevelToolCallResult ?? message.providerOptions?.cursor?.highLevelToolCallResult;
  const error = Boolean(isObject(high) && high.isError) || (isObject(part.result) && part.result.error !== undefined);
  let text = '';
  if (Array.isArray(part.experimental_content)) text = textOf(part.experimental_content);
  if (!text) {
    const r = part.result;
    text =
      typeof r === 'string'
        ? r
        : isObject(r)
          ? String(r.output ?? r.error ?? r.text ?? JSON.stringify(r))
          : r === undefined
            ? ''
            : String(r);
  }
  return { text: cut(text, MAX_RESULT), error };
}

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

/**
 * The items of one message record of the store. `n`: the message's place, for the names of its items.
 * @param {any} message @param {number} n
 * @returns {any[]} items in the shape of transcript.js
 */
function cursorItemsOf(message, n) {
  const m = isObject(message) ? message : {};
  const base = typeof m.id === 'string' && m.id ? m.id : `m-${n}`;
  const at = typeof m.timestamp === 'string' ? m.timestamp : null;
  if (m.role === 'user') {
    const said = personText(textOf(m.content));
    return said ? [{ kind: 'user', id: base, at, text: cut(said, MAX_TEXT) }] : [];
  }
  if (m.role === 'assistant' && Array.isArray(m.content)) {
    const out = [];
    m.content.forEach((p, i) => {
      if (!isObject(p)) return;
      if (p.type === 'text' && String(p.text || '').trim())
        out.push({ kind: 'assistant', id: `${base}:${i}`, at, text: cut(p.text, MAX_TEXT) });
      else if (p.type === 'reasoning' && String(p.text || '').trim())
        out.push({ kind: 'thinking', id: `${base}:${i}`, at, text: cut(p.text, MAX_TEXT) });
      else if (p.type === 'tool-call' && typeof p.toolCallId === 'string') {
        const { name, input } = asClaude(String(p.toolName || 'tool'), isObject(p.args) ? p.args : {}, AS_CLAUDE);
        const todos = todosOf(input);
        const files = filesOf(name, input);
        out.push({
          kind: 'tool',
          id: p.toolCallId,
          at,
          name,
          summary: summaryOf(name, input),
          detail: detailOf(name, input),
          ...(todos ? { todos } : {}),
          ...(files ? { files } : {}),
        });
      }
    });
    return out;
  }
  if (m.role === 'tool' && Array.isArray(m.content)) {
    return m.content
      .filter((p) => isObject(p) && p.type === 'tool-result' && typeof p.toolCallId === 'string')
      .map((p, i) => ({ kind: 'result', id: `${base}:r${i}`, at, toolId: p.toolCallId, ...resultOf(p, m) }));
  }
  return []; // the system message, and anything else Cursor keeps for itself
}

/** The JSON value of the store's `meta` table (Cursor writes it as hex-encoded text). */
function metaOf(db) {
  const row = db.prepare('select value from meta limit 1').get();
  if (!row) return null;
  let text = typeof row.value === 'string' ? row.value : bytesOf(row.value).toString('utf8');
  if (/^[0-9a-f]+$/i.test(text) && text.length % 2 === 0) text = Buffer.from(text, 'hex').toString('utf8');
  const meta = JSON.parse(text);
  return isObject(meta) ? meta : null;
}

/** The 32-byte ids a root record lists (its first field, repeated), as hex, in order. */
function idsOfRoot(bytes) {
  const out = [];
  let i = 0;
  while (i < bytes.length) {
    const tag = bytes[i++];
    const wire = tag & 7;
    if (wire === 0) {
      while (i < bytes.length && bytes[i++] & 0x80);
      continue;
    }
    if (wire === 1) {
      i += 8;
      continue;
    }
    if (wire === 5) {
      i += 4;
      continue;
    }
    if (wire !== 2) break; // a group or something else: nothing more can be read
    let len = 0;
    let shift = 0;
    for (;;) {
      const c = bytes[i++];
      len |= (c & 0x7f) << shift;
      if (!(c & 0x80)) break;
      shift += 7;
    }
    if (tag >> 3 === 1 && len === 32) out.push(bytes.subarray(i, i + 32).toString('hex'));
    i += len;
  }
  return out;
}

/**
 * The whole conversation of a store as it stands: its messages in order, and the name Cursor gave it.
 * @param {string} file the store.db
 * @returns {{ items: any[], title: string|null }|null} null when it cannot be read now
 */
function readCursorStore(file) {
  const db = openReadOnly(file);
  if (!db) return null;
  try {
    const meta = metaOf(db);
    if (!meta || typeof meta.latestRootBlobId !== 'string') return { items: [], title: null };
    const blob = db.prepare('select data from blobs where id = ?');
    const root = blob.get(meta.latestRootBlobId);
    if (!root) return { items: [], title: null };
    const items = [];
    idsOfRoot(bytesOf(root.data)).forEach((id, n) => {
      const row = blob.get(id);
      if (!row) return;
      try {
        items.push(...cursorItemsOf(JSON.parse(bytesOf(row.data).toString('utf8')), n));
      } catch {
        /* not a message record */
      }
    });
    const title = typeof meta.name === 'string' && meta.name.trim() && meta.name !== DEFAULT_NAME ? cut(meta.name, 200) : null;
    return { items, title };
  } finally {
    db.close();
  }
}

/** The reader transcript.js follows a Cursor Agent store with. */
function createCursorReader(file) {
  return createStoreReader(() => {
    const read = readCursorStore(file);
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
 * The chats of Cursor Agent in `cwd`, newest first: each a store with the moments its `meta.json` says.
 * @param {{ cwd: string, home?: string }} a
 * @returns {{ file: string, id: string, at: number, createdAt: number }[]}
 */
function cursorSessions({ cwd, home = cursorHome(), requireCreatedAt = false }) {
  const out = [];
  const wanted = new Set([real(cwd), path.resolve(cwd)]);
  const folders = new Set([...wanted].map((p) => path.join(home, 'chats', cursorFolder(p))));
  for (const folder of folders) {
    let names;
    try {
      names = fs.readdirSync(folder);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{7,79}$/.test(name)) continue;
      const dir = path.join(folder, name);
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
        const store = path.join(dir, 'store.db');
        if (!isObject(meta) || !fs.statSync(store).isFile()) continue;
        if (typeof meta.cwd === 'string' && !wanted.has(meta.cwd) && !wanted.has(real(meta.cwd))) continue;
        if (requireCreatedAt && !Number(meta.createdAtMs)) continue;
        const at = Number(meta.updatedAtMs) || Number(meta.createdAtMs) || fs.statSync(store).mtimeMs;
        out.push({ file: store, id: name, at, createdAt: Number(meta.createdAtMs) || at });
      } catch {
        /* no meta yet, or no store */
      }
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

/**
 * The store of the Cursor Agent that runs in `cwd` and was started at `since`: the newest chat made since then.
 * @param {{ cwd: string, since: number, home?: string }} a
 * @returns {string|null}
 */
function findCursorSession({ cwd, since, home = cursorHome() }) {
  const found = cursorSessions({ cwd, home })
    .filter((s) => s.createdAt >= since - 5000)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  return found ? found.file : null;
}

module.exports = {
  cursorItemsOf,
  readCursorStore,
  createCursorReader,
  cursorSessions,
  findCursorSession,
  cursorHome,
  cursorFolder,
  idsOfRoot,
  personText,
};
