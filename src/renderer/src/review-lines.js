/**
 * review-lines.js — the lines a review note is about: a range made from two ends or from a selection, how it is
 * said, and where a note that is being written goes when the file changes under it.
 *
 * Adapted from Orca (https://github.com/stablyai/orca: src/renderer/src/components/diff-comments/
 * diff-comment-line-range.ts and diff-comment-draft-remap.ts, and src/renderer/src/lib/source-control/review/
 * comments/diff-comment-compat.ts).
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

export function orderLineRange(anchorLine, focusLine) {
  return { startLine: Math.min(anchorLine, focusLine), endLine: Math.max(anchorLine, focusLine) };
}

/** The shape a note keeps: `startLine` is left out for a single line. */
export function toLineTarget(range) {
  return { lineNumber: range.endLine, startLine: range.startLine === range.endLine ? undefined : range.startLine };
}

// A selection that ends before the first letter of a line does not take that line along.
export function getSelectionEndLine(selection) {
  if (selection.endColumn === 1 && selection.endLineNumber > selection.startLineNumber) return selection.endLineNumber - 1;
  return selection.endLineNumber;
}

export function lineLabel(note, compact = false) {
  if (note.startLine !== undefined && note.startLine !== note.lineNumber)
    return compact ? `L${note.startLine}-L${note.lineNumber}` : `lines ${note.startLine}-${note.lineNumber}`;
  return compact ? `L${note.lineNumber}` : `line ${note.lineNumber}`;
}

// A draft inside the edited lines keeps its carried position, clamped to the refreshed file.
export function remapDraft(draft, oldLines, newLines) {
  return mapDraftThroughEdit(draft, oldLines, newLines) ?? clampDraft(draft, newLines.length);
}

function clampDraft(draft, lineCount) {
  const lineNumber = Math.min(draft.lineNumber, lineCount);
  return draft.startLine === undefined ? { lineNumber } : { startLine: Math.min(draft.startLine, lineNumber), lineNumber };
}

// Treats the refresh as one edit between the common prefix and suffix, so duplicate lines never attract the draft.
function mapDraftThroughEdit(draft, oldLines, newLines) {
  const shared = Math.min(oldLines.length, newLines.length);
  let prefix = 0;
  while (prefix < shared && oldLines[prefix] === newLines[prefix]) prefix++;
  let suffix = 0;
  while (suffix < shared - prefix && oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]) suffix++;
  const suffixStart = oldLines.length - suffix;
  const delta = newLines.length - oldLines.length;
  const mapLine = (line) => (line <= prefix ? line : line > suffixStart ? line + delta : null);

  const lineNumber = mapLine(draft.lineNumber);
  if (lineNumber === null) return null;
  if (draft.startLine === undefined) return { lineNumber };
  const startLine = mapLine(draft.startLine);
  return startLine === null ? null : { startLine, lineNumber };
}
