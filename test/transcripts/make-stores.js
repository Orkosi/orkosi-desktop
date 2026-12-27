'use strict';

/**
 * make-stores.js — writes the stores the real tools write, from the recorded samples beside it, for the tests:
 * a Cursor Agent chat (`meta.json` and `store.db` with its blobs, root and meta as Cursor keeps them) and an
 * opencode database (`session_v2`, `session_message`, `session_part`). The unit tests read them back; the
 * stand-in tools of the end-to-end runs write them while the app looks on. Nothing here is the app's own code.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/** A protocol-buffer field of bytes: tag, length as a varint, the bytes. */
function field(number, bytes) {
  const tag = Buffer.from([(number << 3) | 2]);
  const len = [];
  let n = bytes.length;
  do {
    let c = n & 0x7f;
    n >>= 7;
    if (n) c |= 0x80;
    len.push(c);
  } while (n);
  return Buffer.concat([tag, Buffer.from(len), bytes]);
}

/**
 * A Cursor Agent chat folder: `meta.json` beside `store.db`. `messages`: the records in order; a later call
 * with more messages rewrites the root (as Cursor does), keeping the blobs.
 * @param {string} dir the chat's folder (`<home>/chats/<md5 of cwd>/<chat id>`)
 * @param {{ cwd: string, name?: string, messages: any[], createdAtMs?: number, updatedAtMs?: number }} chat
 */
function writeCursorStore(dir, { cwd, name = 'New Agent', messages, createdAtMs = Date.now(), updatedAtMs = Date.now() }) {
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'store.db'));
  try {
    // The app may be reading while a reply is saved. Publish each update atomically and
    // wait for a read lock to clear, as a real provider does.
    db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE;');
    db.exec(
      'CREATE TABLE IF NOT EXISTS blobs (id TEXT PRIMARY KEY, data BLOB); CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)',
    );
    const put = db.prepare('INSERT OR REPLACE INTO blobs (id, data) VALUES (?, ?)');
    const ids = [];
    for (const message of messages) {
      const bytes = Buffer.from(JSON.stringify(message), 'utf8');
      const id = sha256(bytes);
      put.run(id, bytes);
      ids.push(Buffer.from(id, 'hex'));
    }
    // the root: the ids in order (field 1), then other fields Cursor keeps (a name, a number) this reader skips
    const root = Buffer.concat([...ids.map((id) => field(1, id)), field(5, Buffer.from('composer-1')), Buffer.from([0x50, 0x01])]);
    const rootId = sha256(root);
    put.run(rootId, root);
    const meta = { agentId: path.basename(dir), latestRootBlobId: rootId, name, mode: 'default', createdAt: createdAtMs };
    db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(
      '0',
      Buffer.from(JSON.stringify(meta), 'utf8').toString('hex'),
    );
    db.exec('COMMIT');
  } finally {
    db.close();
  }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ schemaVersion: 1, createdAtMs, hasConversation: true, updatedAtMs, cwd }));
}

const TABLES = `
CREATE TABLE IF NOT EXISTS project (id TEXT PRIMARY KEY, worktree TEXT, time_created INTEGER, time_updated INTEGER);
CREATE TABLE IF NOT EXISTS session_v2 (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, workspace_id TEXT, parent_id TEXT, slug TEXT NOT NULL,
  directory TEXT NOT NULL, title TEXT, version TEXT NOT NULL, time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS session_message (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL, seq INTEGER NOT NULL,
  time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS session_part (message_id TEXT NOT NULL, session_id TEXT NOT NULL, ordinal INTEGER NOT NULL, type TEXT NOT NULL,
  call_id TEXT, time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (message_id, ordinal));
`;

/**
 * An opencode database with one session and its messages (each with its parts). Called again for the same
 * session, it puts the messages and parts in place of the ones it had (a part whose state changed).
 * @param {string} file the database
 * @param {{ session: any, messages: any[] }} what
 */
function writeOpencodeDb(file, { session, messages }) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    // The app may be reading while a reply is saved. Publish each update atomically and
    // wait for a read lock to clear, as a real provider does.
    db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE;');
    db.exec(TABLES);
    db.prepare('INSERT OR REPLACE INTO project (id, worktree, time_created, time_updated) VALUES (?, ?, ?, ?)').run(
      session.project_id,
      session.directory,
      session.time_created,
      session.time_updated,
    );
    db.prepare(
      `INSERT OR REPLACE INTO session_v2 (id, project_id, parent_id, slug, directory, title, version, time_created, time_updated)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      session.id,
      session.project_id,
      session.parent_id ?? null,
      session.slug,
      session.directory,
      session.title ?? null,
      session.version,
      session.time_created,
      session.time_updated,
    );
    const putMessage = db.prepare(
      'INSERT OR REPLACE INTO session_message (id, session_id, type, seq, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const putPart = db.prepare(
      'INSERT OR REPLACE INTO session_part (message_id, session_id, ordinal, type, call_id, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const m of messages) {
      putMessage.run(m.id, session.id, m.type, m.seq, m.time_created, m.time_created, JSON.stringify(m.data));
      for (const p of m.parts || [])
        putPart.run(m.id, session.id, p.ordinal, p.type, p.call_id ?? null, m.time_created, m.time_created, JSON.stringify(p.data));
    }
    db.exec('COMMIT');
  } finally {
    db.close();
  }
}

/** The recorded samples, with the folder written in where the sample says `@DIR@` / `@HASH@`. */
function samples(dir) {
  const here = __dirname;
  const hash = sha256(dir);
  const gemini = fs.readFileSync(path.join(here, 'gemini-session.jsonl'), 'utf8').replace(/@HASH@/g, hash);
  const cursor = JSON.parse(fs.readFileSync(path.join(here, 'cursor-chat.json'), 'utf8'));
  const opencode = JSON.parse(
    fs.readFileSync(path.join(here, 'opencode-session.json'), 'utf8').replace(/@DIR@/g, dir.replace(/\\/g, '\\\\')),
  );
  return { gemini, cursor, opencode, hash };
}

module.exports = { writeCursorStore, writeOpencodeDb, samples, sha256 };
