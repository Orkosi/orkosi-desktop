/**
 * csv-parse.js — the text of a CSV file as rows of cells: quotes, doubled quotes, line breaks inside a quoted cell,
 * either kind of line end. Copied from Orca with its types removed
 * (https://github.com/stablyai/orca: src/renderer/src/components/editor/csv/document/csv-parse.ts).
 *
 * MIT License
 *
 * Copyright (c) 2026 Lovecast Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 * THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */

/** Why a table cannot be shown, in words for the person. */
export class CsvError extends Error {}

/**
 * @param {string} source @param {string} [delimiter]
 * @param {{ maxCells?: number, maxColumns?: number, maxRecordLength?: number, stripBom?: boolean, retainRows?: boolean,
 *   onField?: Function, onRecord?: Function }} [limits]
 * @returns {{ rows: string[][], maxColumns: number }}
 */
export function parseCsv(source, delimiter = ',', limits = {}) {
  const rows = [];
  let row = [];
  let start = limits.stripBom !== false && source.charCodeAt(0) === 0xfeff ? 1 : 0;
  let recordStart = start;
  let fieldStart = start;
  let parts = [];
  let fieldLength = 0;
  let inQuotes = false;
  let hasContent = false;
  let maxColumns = 0;
  let cells = 0;
  const appendSpan = (end) => {
    if (end > start) {
      parts.push(source.slice(start, end));
      fieldLength += end - start;
    }
  };
  const pushField = (end) => {
    if (row.length >= (limits.maxColumns ?? Infinity) || ++cells > (limits.maxCells ?? Infinity)) {
      throw new CsvError('This table has too many cells to show here.');
    }
    // Slice ordinary fields once; only escaped or interleaved quotes need a join.
    if (parts.length) {
      appendSpan(end);
      row.push(parts.join(''));
    } else {
      row.push(source.slice(start, end));
    }
    limits.onField?.(fieldStart, end);
    parts = [];
    fieldLength = 0;
    start = end + 1;
    fieldStart = start;
  };
  const pushRow = (end, next) => {
    if (end - recordStart > (limits.maxRecordLength ?? Infinity)) {
      throw new CsvError('A row of this table is too long to show here.');
    }
    pushField(end);
    maxColumns = Math.max(maxColumns, row.length);
    if (limits.retainRows !== false) {
      rows.push(row);
    }
    limits.onRecord?.(recordStart, end, next);
    row = [];
    hasContent = false;
    start = next;
    recordStart = next;
    fieldStart = next;
  };
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (i - recordStart >= (limits.maxRecordLength ?? Infinity) && (inQuotes || (ch !== '\r' && ch !== '\n'))) {
      throw new CsvError('A row of this table is too long to show here.');
    }
    if (inQuotes) {
      if (ch === '"') {
        appendSpan(i);
        if (source[i + 1] === '"') {
          parts.push('"');
          fieldLength += 1;
          i += 1;
        } else {
          inQuotes = false;
        }
        start = i + 1;
      }
      continue;
    }
    if (ch === '"' && fieldLength + i - start === 0) {
      inQuotes = true;
      hasContent = true;
      start = i + 1;
    } else if (ch === delimiter) {
      pushField(i);
      hasContent = true;
    } else if (ch === '\r' || ch === '\n') {
      const end = i;
      if (ch === '\r' && source[i + 1] === '\n') {
        i += 1;
      }
      pushRow(end, i + 1);
    } else {
      hasContent = true;
    }
  }
  if (hasContent || row.length) {
    pushRow(source.length, source.length);
  }
  return { rows, maxColumns };
}
