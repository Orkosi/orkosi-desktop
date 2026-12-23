'use strict';

/**
 * attachments.js — a picture pasted into a chat. A coding tool in a terminal is given pictures as files, so the app
 * keeps the pasted one in its own data folder and the chat writes its path into the message. The files of a
 * terminal go when the terminal is closed; whatever a crash left behind goes after a week.
 */

const fs = require('node:fs');
const path = require('node:path');

const KINDS = Object.freeze({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' });
const MAX_BYTES = 10 * 1024 * 1024;
const WEEK = 7 * 24 * 3600 * 1000;
const safe = (id) => /^[A-Za-z0-9_-]{1,80}$/.test(String(id));

/** @param {{ dir: string, now?: () => number }} opts */
function createAttachments({ dir, now = Date.now }) {
  let n = 0;
  return {
    /**
     * Keeps a pasted picture and answers the path of its file.
     * @param {string} id the terminal it is for @param {string} type its media type @param {Uint8Array|ArrayBuffer} data
     */
    save(id, type, data) {
      const ext = KINDS[type];
      if (!safe(id) || !ext) throw new Error('Only a picture (PNG, JPEG, GIF or WebP) can be pasted here.');
      const bytes = Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data || []);
      if (!bytes.length) throw new Error('That picture is empty.');
      if (bytes.length > MAX_BYTES) throw new Error('That picture is too large (10 MB at most).');
      const folder = path.join(dir, String(id));
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
      const file = path.join(folder, `pasted-${now()}-${(n += 1)}.${ext}`);
      fs.writeFileSync(file, bytes, { mode: 0o600 });
      return file;
    },
    /** The pictures of a terminal that was closed. */
    forget(id) {
      if (safe(id)) fs.rmSync(path.join(dir, String(id)), { recursive: true, force: true });
    },
    /** Folders nothing was added to for a week (a terminal that never got closed properly). */
    sweep() {
      let names;
      try {
        names = fs.readdirSync(dir);
      } catch {
        return 0;
      }
      let gone = 0;
      for (const name of names) {
        const folder = path.join(dir, name);
        try {
          if (safe(name) && now() - fs.statSync(folder).mtimeMs > WEEK) {
            fs.rmSync(folder, { recursive: true, force: true });
            gone += 1;
          }
        } catch {
          /* gone meanwhile */
        }
      }
      return gone;
    },
  };
}

module.exports = { createAttachments, KINDS, MAX_BYTES };
