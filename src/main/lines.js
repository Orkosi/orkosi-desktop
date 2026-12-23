'use strict';

/**
 * lines.js — a file read line by line without holding it: a piece at a time, each whole line handed over.
 * The conversation files of the coding tools grow to hundreds of megabytes; this is how they are looked through.
 */

const fs = require('node:fs');
const { StringDecoder } = require('node:string_decoder');

const PIECE = 1 << 20;
const MOST_LINE = 4 << 20; // a longer line is a pasted file or a picture: passed over

/**
 * @param {string} file
 * @param {(line: string) => void} take every whole line of at most MOST_LINE characters
 * @param {{ until?: number, stop?: () => boolean, files?: typeof fs.promises }} [opts] `until`: the time to stop at;
 *   `stop`: asked after every piece, true ends the reading
 * @returns {Promise<{ partial: boolean }>} partial: the time was up before the end of the file
 */
async function eachLine(file, take, { until = Infinity, stop = () => false, files = fs.promises } = {}) {
  let handle;
  try {
    handle = await files.open(file, 'r');
  } catch {
    return { partial: false };
  }
  try {
    const buffer = Buffer.alloc(PIECE);
    const decoder = new StringDecoder('utf8');
    let rest = '';
    for (;;) {
      if (Date.now() > until) return { partial: true };
      const { bytesRead } = await handle.read(buffer, 0, PIECE, null);
      if (!bytesRead) break;
      const lines = (rest + decoder.write(buffer.subarray(0, bytesRead))).split('\n');
      rest = lines.pop() || '';
      if (rest.length > MOST_LINE) rest = '';
      for (const line of lines) if (line.length > 1 && line.length <= MOST_LINE) take(line);
      if (stop()) return { partial: false };
    }
    if (rest.length > 1) take(rest);
  } finally {
    await handle.close();
  }
  return { partial: false };
}

module.exports = { eachLine };
