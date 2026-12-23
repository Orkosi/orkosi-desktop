'use strict';

/**
 * review-notes.js — the notes a person writes on the lines of a folder's files while reading what changed, kept until
 * they are handed to the coding tool together. They are kept on the workspace itself (settings.json, through
 * workspaces.js), so they are there again after a restart and go when the folder leaves the list.
 *
 * A note remembers the text of the lines it was written on. When the file is written again, the note follows those
 * lines to where they are now; when they are nowhere any more it stays in the list and says so.
 */

const crypto = require('node:crypto');
const { formatNotes } = require('./review-notes-format');

const MAX_BODY = 8000;
const MAX_QUOTE = 4000; // longer passages are not followed when the file changes, only counted by their lines
const MAX_NOTES = 300;
const MAX_MESSAGE = 100000; // what a terminal takes in one message (terminals.js cuts there)

const linesOf = (text) => text.split(text.includes('\r\n') ? '\r\n' : '\n');

/**
 * Where the lines of a note are now.
 * @param {{ lineNumber: number, startLine?: number, selectedText?: string }} note
 * @param {string[]|null} lines the lines of the file now; null: the file is not there
 * @returns {{ state: 'here'|'changed'|'gone', lineNumber: number, startLine?: number }} `changed`: that line of the
 *   file says something else now, and the words the note was written on are nowhere else (or in several places)
 */
function placeOf(note, lines) {
  const at = { lineNumber: note.lineNumber, ...(note.startLine === undefined ? {} : { startLine: note.startLine }) };
  if (!lines) return { ...at, state: 'gone' };
  if (note.lineNumber === 0) return { ...at, state: 'here' };
  const inFile = note.lineNumber <= lines.length;
  if (note.selectedText === undefined) return { ...at, state: inFile ? 'here' : 'gone' };
  const wanted = note.selectedText.split('\n');
  const isAt = (first) => wanted.every((text, i) => lines[first - 1 + i] === text);
  const first = note.startLine ?? note.lineNumber;
  if (isAt(first)) return { ...at, state: 'here' };
  if (note.selectedText.trim()) {
    const found = [];
    for (let line = 1; line + wanted.length - 1 <= lines.length && found.length < 2; line += 1) if (isAt(line)) found.push(line);
    if (found.length === 1) {
      const moved = { lineNumber: found[0] + wanted.length - 1, state: /** @type {const} */ ('here') };
      return wanted.length > 1 ? { ...moved, startLine: found[0] } : moved;
    }
  }
  return { ...at, state: inFile ? 'changed' : 'gone' };
}

/**
 * @param {{ workspaces: { byId: (id: string) => any, remember: (id: string, patch: any) => void },
 *   files: { textNow: (id: string, file: string) => { path: string, missing: boolean, text: string|null } },
 *   now?: () => number, newId?: () => string }} deps
 */
function createReviewNotes({ workspaces, files, now = Date.now, newId = () => crypto.randomUUID() }) {
  const must = (id) => {
    const ws = workspaces.byId(id);
    if (!ws) throw new Error('That folder is no longer in the list.');
    return ws;
  };
  const keep = (id, notes) => workspaces.remember(id, { reviewNotes: notes.length ? notes : undefined });
  const bodyOf = (words) => {
    const body = String(words ?? '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (!body) throw new Error('Write the note first.');
    if (body.length > MAX_BODY) throw new Error('This note is too long. Say it in fewer words, or in two notes.');
    return body;
  };

  /**
   * The notes of a folder by file and line, each with where its lines are now, and the message they make together.
   * @returns {{ notes: any[], message: string }}
   */
  function list(id) {
    const kept = must(id).reviewNotes || [];
    if (!kept.length) return { notes: [], message: '' };
    const read = new Map();
    const fileOf = (name) => {
      if (!read.has(name)) {
        let is;
        try {
          is = files.textNow(id, name);
        } catch {
          is = { missing: true, text: null }; // the folder itself is not there, or the path leads out of it now
        }
        read.set(name, is.missing ? null : is.text === null ? undefined : linesOf(is.text));
      }
      return read.get(name);
    };
    let moved = false;
    const next = [];
    const notes = kept.map((note) => {
      const lines = fileOf(note.filePath);
      // (a file too large to read here: the note is shown where it was written)
      const { state, ...at } =
        lines === undefined ? { state: 'here', lineNumber: note.lineNumber, startLine: note.startLine } : placeOf(note, lines);
      const placed = at.lineNumber === note.lineNumber ? note : { ...note, ...at };
      if (placed !== note) moved = true;
      next.push(placed);
      return { ...placed, state, fileMissing: lines === null };
    });
    // where the lines went is kept, so the note follows them from there the next time
    if (moved) keep(id, next);
    notes.sort(
      (a, b) =>
        (a.filePath < b.filePath ? -1 : a.filePath > b.filePath ? 1 : 0) || a.lineNumber - b.lineNumber || a.createdAt - b.createdAt,
    );
    return { notes, message: formatNotes(notes) };
  }

  /** @param {{ filePath: string, lineNumber: number, startLine?: number, selectedText?: string, body: string }} input */
  function add(id, input) {
    const ws = must(id);
    const kept = ws.reviewNotes || [];
    if (kept.length >= MAX_NOTES) throw new Error('There are very many notes on this folder already. Send them first.');
    const body = bodyOf(input?.body);
    const filePath = files.textNow(id, input?.filePath).path;
    const lineNumber = Number(input?.lineNumber);
    const startLine = input?.startLine == null ? lineNumber : Number(input.startLine);
    if (!Number.isInteger(lineNumber) || !Number.isInteger(startLine) || startLine < 1 || startLine > lineNumber)
      throw new Error('Choose the line the note is about.');
    const quoted = typeof input?.selectedText === 'string' ? input.selectedText.replace(/\r\n/g, '\n') : null;
    const follows = quoted !== null && quoted.length <= MAX_QUOTE && quoted.split('\n').length === lineNumber - startLine + 1;
    keep(id, [
      ...kept,
      {
        id: newId(),
        filePath,
        lineNumber,
        ...(startLine === lineNumber ? {} : { startLine }),
        ...(follows ? { selectedText: quoted } : {}),
        body,
        createdAt: now(),
      },
    ]);
    return list(id);
  }

  function edit(id, noteId, words) {
    const kept = must(id).reviewNotes || [];
    const body = bodyOf(words);
    if (!kept.some((n) => n.id === noteId)) throw new Error('This note is no longer there.');
    keep(
      id,
      kept.map((n) => (n.id === noteId ? { ...n, body, updatedAt: now() } : n)),
    );
    return list(id);
  }

  /** @param {string[]} noteIds */
  function remove(id, noteIds) {
    const kept = must(id).reviewNotes || [];
    const gone = new Set(noteIds);
    keep(
      id,
      kept.filter((n) => !gone.has(n.id)),
    );
    return list(id);
  }

  /**
   * All the notes of the folder as one message. They leave the list once the message was given to the tool, and stay
   * when it was not. @param {(message: string) => unknown} say answers false when the tool did not take it
   */
  function send(id, say) {
    const { notes, message } = list(id);
    if (!notes.length) throw new Error('There is no note to send.');
    if (message.length > MAX_MESSAGE) throw new Error('These notes are too long for one message. Remove or shorten some of them.');
    if (say(message) === false) throw new Error('The coding tool is no longer running. The notes are kept.');
    const ids = notes.map((n) => n.id);
    return { sent: ids.length, ...remove(id, ids) };
  }

  return { list, add, edit, remove, send };
}

module.exports = { createReviewNotes, placeOf };
