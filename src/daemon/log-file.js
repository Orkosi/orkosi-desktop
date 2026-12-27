'use strict';

/**
 * log-file.js — one log kept on this computer as lines of JSON, with a size cap and rotation. The app's main process
 * writes `logs/app.log` with it (src/main/diagnostics-log.js), the terminals' own process writes `logs/terminals.log`
 * (pty-host.js); it lives beside the daemon because that process may require only what is copied next to it
 * (electron-builder.yml, extraResources). Plain Node, no Electron.
 *
 * A file that grows past `maxBytes` is renamed to `<name>.1.log`, the older ones shift up, and the one past `keep` is
 * dropped, so a log never takes more than about (keep + 1) × maxBytes of the disk. Nothing in here is sent anywhere.
 */

const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 1024 * 1024;
const KEEP = 3;
const MOST_LINE = 16 * 1024;

/** `logs/app.log`, then `logs/app.1.log` (the newest of the rotated) … `logs/app.<keep>.log`. */
const fileNames = (dir, name, keep) => [
  path.join(dir, `${name}.log`),
  ...Array.from({ length: keep }, (_, i) => path.join(dir, `${name}.${i + 1}.log`)),
];

/**
 * @param {{ dir: string, name: string, maxBytes?: number, keep?: number, now?: () => Date,
 *   clean?: (text: string) => string }} opts
 *   `dir`: the folder of the logs (made when missing); `clean`: applied to every line before it is written, so a
 *   secret that reaches the log never lands on the disk (src/main/diagnostics-redact.js)
 */
function createLogFile({ dir, name, maxBytes = MAX_BYTES, keep = KEEP, now = () => new Date(), clean = (text) => text }) {
  const files = fileNames(dir, name, keep);
  const [current] = files;

  const sizeOf = (file) => {
    try {
      return fs.statSync(file).size;
    } catch {
      return 0;
    }
  };
  /** The current file is full: it becomes `.1`, each older one moves up, the oldest beyond `keep` goes. */
  const rotate = () => {
    for (let i = files.length - 1; i >= 1; i -= 1) {
      const older = files[i];
      const newer = files[i - 1];
      if (!fs.existsSync(newer)) continue;
      if (i === files.length - 1) fs.rmSync(older, { force: true });
      fs.renameSync(newer, older);
    }
  };

  return {
    file: current,
    /** The files of this log that exist, newest first. */
    files: () => files.filter((f) => fs.existsSync(f)),
    /** How many bytes the log takes on the disk, all its files together. */
    size: () => files.reduce((sum, f) => sum + sizeOf(f), 0),
    /**
     * One line. `entry` is any plain object; `at` is added. A line longer than 16 KB is cut, so one bad error
     * cannot fill the log by itself. Never throws: a disk that refuses is no reason for the app to stop.
     * @returns {boolean} written
     */
    write(entry) {
      try {
        fs.mkdirSync(dir, { recursive: true });
        let line = clean(JSON.stringify({ at: now().toISOString(), ...entry }));
        if (line.length > MOST_LINE) line = `${line.slice(0, MOST_LINE)}…"}`;
        if (sizeOf(current) + line.length + 1 > maxBytes) rotate();
        fs.appendFileSync(current, `${line}\n`, { mode: 0o600 });
        return true;
      } catch {
        return false;
      }
    },
    /** The lines of every file, oldest first, as text. @param {number} [mostBytes] the end of it, when it is more */
    read(mostBytes = Infinity) {
      const text = [...files]
        .reverse()
        .filter((f) => fs.existsSync(f))
        .map((f) => fs.readFileSync(f, 'utf8'))
        .join('');
      if (text.length <= mostBytes) return text;
      const cut = text.slice(-mostBytes);
      return cut.slice(cut.indexOf('\n') + 1);
    },
    /** The last line of the log as an object, or null. */
    last() {
      const lines = this.read(64 * 1024)
        .trim()
        .split('\n')
        .filter(Boolean);
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        try {
          return JSON.parse(lines[i]);
        } catch {
          /* a cut line: the one before it */
        }
      }
      return null;
    },
    /** Every file of this log removed. */
    clear() {
      for (const f of files) fs.rmSync(f, { force: true });
    },
  };
}

module.exports = { createLogFile, fileNames, MAX_BYTES, KEEP, MOST_LINE };
