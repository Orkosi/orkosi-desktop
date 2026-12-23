'use strict';

/**
 * term-signals.js — what a coding tool says about itself inside its own terminal output, for the tools that are
 * given no hook (agent-hooks.js covers Claude Code):
 *
 *   the window title    most tools animate a spinner in it while they work, and several say outright that they
 *                       wait for the person (Gemini CLI's hand, Cursor Agent's "Waiting for you")
 *   program status      a report a tool writes for the terminal that runs it (OSC 7501: idle, working, blocked,
 *                       done, error); Codex sends it without being asked
 *
 * Nothing here writes to the tool or changes a file of the person: it only reads what the tool prints anyway.
 *
 * The rules that read a title, and the grammar of the program status report, are adapted from Orca
 * (https://github.com/stablyai/orca: src/shared/agent-status/title and src/shared/program-status).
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

const ESC = '\x1b';
const BEL = '\x07';
const MAX_SEQUENCE = 4096; // the cap the program status protocol sets for one whole sequence

const CLAUDE_IDLE = '\u2733'; // ✳
const GEMINI_WORKING = '\u2726'; // ✦
const GEMINI_SILENT_WORKING = '\u23f2'; // ⏲
const GEMINI_IDLE = '\u25c7'; // ◇
const GEMINI_PERMISSION = '\u270b'; // ✋

/** A frame of an animated spinner: braille, or the quarter circles newer tools draw. */
const SPINNER_RE = /[\u2800-\u28ff\u25d0-\u25d3]/;

const GEMINI_GLYPHS = `[${GEMINI_PERMISSION}${GEMINI_WORKING}${GEMINI_SILENT_WORKING}${GEMINI_IDLE}]`;
// Gemini opens its title with the glyph, or shows it right behind a prefix another program put in front
const GEMINI_STATUS_GLYPH_RE = new RegExp(String.raw`(?:^\s*| \| \s*|["'\s](?=${GEMINI_GLYPHS}  ))(${GEMINI_GLYPHS})`);

// Cursor Agent (2026.11, status indicators on): `<chat> - <emoji> <label>[ (<folder>)]`
const CURSOR_STATUS_TITLE_RE =
  /\s-\s(\u{23F3} Working(?: [.\u{B7}]{3})?|\u{2328}\u{FE0F}? Running shell command|\u{1F9ED} Planning|\u{1F4CB} Queued|\u{2753} Waiting for you|\u{1F510} Waiting for confirmation|\u{2705} Ready)(?: \(.*\))?$/u;
const CURSOR_STATUS_BY_EMOJI = {
  '\u{23F3}': 'working',
  '\u{2328}': 'working',
  '\u{1F9ED}': 'working',
  '\u{1F4CB}': 'working',
  '\u{2753}': 'permission',
  '\u{1F510}': 'permission',
  '\u{2705}': 'idle',
};

// opencode: `OC | <session>`, with one status glyph in front while it works
const OPENCODE_NATIVE_TITLE_RE = /^\s*(?:(?![\u25A3\u2800-\u28ff])[^|]+? \| )?(?:[\u25A3\u2800-\u28ff] )?OC \|[ \t]+\S/u;

const TOOL_NAME_RE = /(^|[^\w./\\-])(claude|codex|gemini|cursor|opencode|copilot|aider|amp)(?![\w-])/i;
// a word of state counts at a boundary only: a folder named "done" or a task about "permission-checks" says nothing
const IDLE_WORD_RE = /(^|[^\w./\\-])(ready|idle|done)(?![\w-])/i;
const WORKING_WORD_RE = /(^|[^\w./\\-])(working|thinking|running)(?![\w-])/i;
const PERMISSION_SUFFIX_RE = /(^|[^\w./\\-])(action required|permission|waiting)\]?\s*$/i;

/**
 * What a window title says about the tool that set it.
 * @param {string} title
 * @returns {'working'|'permission'|'idle'|null} null: the title says nothing
 */
function titleStatus(title) {
  const text = String(title || '');
  if (!text.trim()) return null;
  const cursor = text
    .trim()
    .match(CURSOR_STATUS_TITLE_RE)?.[1]
    ?.split(/[\u{FE0F} ]/u)[0];
  if (cursor && CURSOR_STATUS_BY_EMOJI[cursor]) return CURSOR_STATUS_BY_EMOJI[cursor];
  if (OPENCODE_NATIVE_TITLE_RE.test(text)) return SPINNER_RE.test(text) ? 'working' : 'idle';
  const gemini = GEMINI_STATUS_GLYPH_RE.exec(text)?.[1];
  if (gemini) return gemini === GEMINI_PERMISSION ? 'permission' : gemini === GEMINI_IDLE ? 'idle' : 'working';
  if (text === CLAUDE_IDLE || text.startsWith(`${CLAUDE_IDLE} `)) return 'idle';
  if (SPINNER_RE.test(text)) return 'working';
  if (!TOOL_NAME_RE.test(text)) return null;
  if (PERMISSION_SUFFIX_RE.test(text)) return 'permission';
  if (IDLE_WORD_RE.test(text)) return 'idle';
  if (WORKING_WORD_RE.test(text)) return 'working';
  return null;
}

const PROGRAM_STATES = new Set(['idle', 'working', 'done', 'blocked', 'error', 'clear']);
const PROGRAM_KINDS = new Set(['permission', 'question', 'auth']);

/**
 * The body of a program status report (between `OSC 7501 ;` and its end).
 * @param {string} body
 * @returns {{ state: string, kind: string|null }|null} null: the terminal's own question, a report about a part of
 *   the program (a sub-agent), or anything that does not follow the grammar
 */
function programStatus(body) {
  const text = String(body || '');
  if (text.length > MAX_SEQUENCE || text.trim() === '?') return null;
  const pairs = new Map();
  for (const pair of text.split(':')) {
    const at = pair.indexOf('=');
    if (at === -1) continue;
    const key = pair.slice(0, at).trim();
    if (/^[a-z]{1,16}$/.test(key) && !pairs.has(key)) pairs.set(key, pair.slice(at + 1).trim());
  }
  if (pairs.has('id')) return null; // a record beneath the program: only the program itself decides the state
  const state = pairs.get('state');
  if (!PROGRAM_STATES.has(state)) return null;
  const kind = pairs.get('kind');
  return { state, kind: PROGRAM_KINDS.has(kind) ? kind : null };
}

/** What a program status report means for the terminal's state. */
function programActivity(report) {
  if (report.state === 'working') return 'working';
  if (report.state === 'blocked') return 'permission';
  return 'idle'; // idle, done, error, clear: the turn is over
}

/**
 * Reads the stream of one terminal for what its program says: `feed(data)` answers the states found in that piece,
 * in order, and whether a real bell rang (the bell that only ends a title is not one).
 * @returns {(data: string) => { states: ('working'|'permission'|'idle')[], bell: boolean, title: string|null }}
 */
function createSignalReader() {
  let carry = '';
  return function feed(data) {
    const states = [];
    let title = null;
    let bell = false;
    const text = carry + String(data);
    carry = '';
    let at = 0;
    for (;;) {
      const start = text.indexOf(`${ESC}]`, at);
      const plain = text.slice(at, start === -1 ? text.length : start);
      if (plain.includes(BEL)) bell = true;
      if (start === -1) {
        if (text.endsWith(ESC)) carry = ESC; // the start of a sequence cut in two
        break;
      }
      const byBell = text.indexOf(BEL, start + 2);
      const byEnd = text.indexOf(`${ESC}\\`, start + 2);
      const end = byBell === -1 ? byEnd : byEnd === -1 ? byBell : Math.min(byBell, byEnd);
      if (end === -1) {
        const rest = text.slice(start);
        if (rest.length <= MAX_SEQUENCE) carry = rest; // the rest arrives with the next piece
        break;
      }
      const body = text.slice(start + 2, end);
      at = end + (end === byBell ? 1 : 2);
      const semi = body.indexOf(';');
      if (semi === -1) continue;
      const code = body.slice(0, semi);
      const value = body.slice(semi + 1);
      if (code === '0' || code === '2') {
        title = value.slice(0, 400);
        const status = titleStatus(title);
        if (status) states.push(status);
      } else if (code === '7501') {
        const report = programStatus(value);
        if (report) states.push(programActivity(report));
      }
    }
    return { states, bell, title };
  };
}

const NOT_A_TOPIC =
  /^(claude(\s+code)?|codex(\s+cli)?|gemini(\s+cli)?|cursor(\s+agent)?|opencode|open\s*code|ready|working|thinking|action required|waiting( for .*)?|terminal|bash|zsh|sh|fish|node|npm)\b[\s.…()\w-]*$/i;

/**
 * What a coding tool's window title says the conversation is about ("✳ fix the opening hours" → "fix the opening
 * hours"), or null when the title is only the tool's name, its state or a folder.
 * @param {string} title @returns {string|null}
 */
function topicOf(title) {
  let text = String(title || '')
    .replace(/\s+-\s+[^\p{L}\p{N}\s]+\s.*$/u, '') // "Topic - ⏳ Working ..." (Cursor Agent): the state after the dash
    .replace(/^[^\p{L}\p{N}]+/u, '') // the spinner or state mark in front
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length < 3 || text.length > 120) text = text.slice(0, 120).trim();
  if (text.length < 3 || NOT_A_TOPIC.test(text)) return null;
  if (/^[~./\\]|^[A-Za-z]:\\|^\S+@\S+:/.test(text) || (!text.includes(' ') && /[/\\]/.test(text))) return null; // a folder, user@host
  return text;
}

const SITE = /http:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):\d{2,5}(?:\/[^\s"'<>)\]}`]*)?/g;
// a colour or a cursor move in the middle of an address is taken out before it is looked for
const SEQUENCE = new RegExp(`${ESC}\\[[0-9;?]*[ -/]*[@-~]`, 'g');

/**
 * The addresses of this computer a program printed (the site a coding tool or `npm run dev` just started), last
 * one last. Only an address with a port: that is what a local server says of itself.
 * @param {string} text a piece of a terminal's output (with what was left of the piece before it)
 * @returns {string[]}
 */
function sitesIn(text) {
  const found = String(text || '')
    .replace(SEQUENCE, '')
    .match(SITE);
  // a full stop or comma that ends the sentence is not part of the address
  return (found || []).map((url) => url.replace(/[.,;:!?]+$/, '').replace('//0.0.0.0', '//localhost'));
}

module.exports = { titleStatus, programStatus, programActivity, createSignalReader, topicOf, sitesIn };
