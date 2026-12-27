'use strict';

/**
 * transcript-store.js — what the readers of a conversation kept in a database share (transcript-cursor.js,
 * transcript-opencode.js): the database opened for reading only, and a reader that answers what was added since the
 * last look. Such a tool rewrites a record as it goes (a call gets its answer in place), so the whole conversation
 * is read each time and only the items not told yet are answered; an item that disappeared (the conversation was
 * taken back) starts the chat again.
 *
 * The database is read with Node's own SQLite (`node:sqlite`, in the Node this app carries): no package, nothing
 * written, the file opened read-only.
 */

/** The database, for reading only; null when it cannot be opened now (not written yet, locked, gone). */
function openReadOnly(file) {
  try {
    const { DatabaseSync } = require('node:sqlite');
    return new DatabaseSync(file, { readOnly: true });
  } catch {
    return null;
  }
}

/** A value of the database as a Buffer: `node:sqlite` answers a BLOB as bytes, a TEXT as a string. */
const bytesOf = (value) => (typeof value === 'string' ? Buffer.from(value, 'utf8') : value ? Buffer.from(value) : Buffer.alloc(0));

/**
 * A reader over `readAll()`, which answers every item of the conversation as it stands now (or null when the store
 * cannot be read yet). `look()` answers the items not told before, in order; `reset: true` with all of them when
 * one told before is gone.
 * @param {() => any[]|null} readAll
 */
function createStoreReader(readAll) {
  const told = new Set();
  return {
    look() {
      let all;
      try {
        all = readAll();
      } catch {
        all = null;
      }
      if (!all) return { items: [] };
      const ids = new Set(all.map((i) => i.id));
      const gone = [...told].some((id) => id !== 'usage' && id !== 'title' && !ids.has(id));
      if (gone) told.clear();
      const items = [];
      for (const item of all) {
        if (told.has(item.id) && item.kind !== 'usage' && item.kind !== 'title') continue;
        told.add(item.id);
        items.push(item);
      }
      return gone ? { items, reset: true } : { items };
    },
  };
}

module.exports = { openReadOnly, bytesOf, createStoreReader };
