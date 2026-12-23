'use strict';

/**
 * review-notes-format.js — the words a batch of review notes reaches the coding tool with: for each note its file,
 * its line (or lines) and what the person wrote, one after the other in one message.
 *
 * Adapted from Orca (https://github.com/stablyai/orca: src/shared/file-review/diff-comments-format.ts).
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

// Keep the pasted review-note contract deterministic and quote-safe across tools.
function formatNote(c) {
  const escaped = c.body.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
  const locationLabel =
    c.lineNumber === 0
      ? 'Scope: file'
      : c.startLine !== undefined && c.startLine !== c.lineNumber
        ? `Lines: ${c.startLine}-${c.lineNumber}`
        : `Line: ${c.lineNumber}`;
  // A line number is stale once its line was changed; the text the note was left on still says what it was about.
  // (Orca gives this excerpt for the notes on a rendered Markdown page; here it is given when the line is not there.)
  const excerpt = c.state === 'changed' || c.state === 'gone' ? c.selectedText?.trim() : '';
  return [
    `File: ${c.filePath}`,
    locationLabel,
    ...(excerpt ? [`Excerpt:\n${quoteExcerpt(excerpt)}`] : []),
    `User comment: "${escaped}"`,
  ].join('\n');
}

function quoteExcerpt(text) {
  return `> ${text.replace(/\r\n|\r|\n/g, '\n> ')}`;
}

function formatNotes(notes) {
  return notes.map(formatNote).join('\n\n');
}

module.exports = { formatNote, formatNotes, quoteExcerpt };
