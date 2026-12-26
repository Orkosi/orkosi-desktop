'use strict';

/**
 * remote-chat.js — the conversation of a coding tool that runs on another computer, read as a chat here.
 *
 * The tool writes its conversation file there, where it runs (remote.js starts it through the person's own ssh).
 * This file asks that computer, through the same ssh and read-only, which file the tool started in the folder is
 * writing (Claude Code's project folder, Codex's session folders, Gemini CLI's project folder: the same places
 * sessions.js reads on this computer) and for what the file gained since the last look. What comes back is
 * appended to a mirror of the file in this app's own data folder, and the chat is read from that mirror by
 * transcript.js exactly as a conversation of this computer. The mirror is deleted when its terminal is closed.
 *
 * Cursor Agent and opencode keep their conversation in a database there, not in a file of lines; those are not
 * read from another computer (agents.js says so: no `remoteChat`), and their terminal is shown.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FILE = 'orkosi-chat:';
const SIZE = 'orkosi-size:';
const MOST_PIECE = 2 * 1024 * 1024; // the most read in one look
const REMOTE_FORMATS = Object.freeze(['claude', 'codex', 'gemini']);

/** One argument in the words of a POSIX shell, whatever it holds (as remote.js quotes). */
const quote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;
/** A file named by the other computer before, given back to it: a plain absolute path, nothing a shell could read as more. */
const cleanPath = (file) => (typeof file === 'string' && /^\/[^\n\r'"\\]{1,600}$/.test(file) ? file : null);

/** The folders of some days, as Codex names them (YYYY/MM/DD), for now, the start and the day before it. */
function codexDays(since, now) {
  const days = new Set();
  const two = (v) => String(v).padStart(2, '0');
  for (const t of [now, since, since - 86400000]) {
    const d = new Date(t);
    days.add(`${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())}`);
    days.add(`${d.getUTCFullYear()}/${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())}`);
  }
  return [...days];
}

/**
 * The sh line that finds the tool's conversation file in `dir` there and prints what it holds from `offset` on.
 * `since`: when the terminal started (ms); a file written before it is not the tool's. `file`: the one found at
 * an earlier look, read again without a search. The answer: `orkosi-chat:<file>` (empty when none), then
 * `orkosi-size:<bytes of the file>`, then the piece.
 * @param {{ dir: string, agent: string, since: number, file?: string|null, offset?: number, now?: number }} a
 */
function remoteChatLine({ dir, agent, since, file = null, offset = 0, now = Date.now() }) {
  const from = Math.max(0, Math.floor(Number(offset) || 0));
  const read = `printf '${FILE}%s\\n' "$f"; s=$(wc -c < "$f" | tr -d ' '); printf '${SIZE}%s\\n' "$s"; tail -c +${from + 1} "$f" | head -c ${MOST_PIECE}`;
  const known = cleanPath(file);
  if (known) return `f=${quote(known)}; if [ -f "$f" ]; then ${read}; else printf '${FILE}\\n'; fi`;
  const sinceS = Math.max(0, Math.floor(since / 1000) - 5);
  let candidates;
  let head = 'true';
  if (agent === 'codex') {
    const root = '${CODEX_HOME:-$HOME/.codex}/sessions';
    candidates = codexDays(since, now)
      .map((day) => `"${root}"/${day}/rollout-*.jsonl`)
      .join(' ');
    head = `head -c 65536 "$c" | head -n 1 | grep -qF ${quote(`"cwd":${JSON.stringify(dir)}`)}`;
  } else if (agent === 'gemini') {
    const hash = crypto.createHash('sha256').update(dir).digest('hex');
    candidates = '"$HOME"/.gemini/tmp/*/chats/session-*.jsonl';
    head = `head -c 65536 "$c" | head -n 1 | grep -qF ${quote(`"projectHash":"${hash}"`)}`;
  } else {
    const slug = dir.replace(/[^a-zA-Z0-9]/g, '-');
    candidates = `"\${CLAUDE_CONFIG_DIR:-$HOME/.claude}"/projects/${quote(slug)}/*.jsonl`;
  }
  // the newest candidate written since the start whose first line says it is of this folder; each file's time
  // asked of stat in the words of GNU, else of BSD
  return [
    'm() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1" 2>/dev/null || echo 0; }',
    'f=; bt=0',
    `for c in ${candidates}; do [ -f "$c" ] || continue; t=$(m "$c"); [ "$t" -ge ${sinceS} ] || continue; [ "$t" -gt "$bt" ] || continue; ${head} || continue; f=$c; bt=$t; done`,
    `if [ -n "$f" ]; then ${read}; else printf '${FILE}\\n'; fi`,
  ].join('; ');
}

/**
 * What the other computer answered: the file (null when none), its size, and the piece as bytes.
 * @param {Buffer|string} out
 * @returns {{ file: string|null, size: number, bytes: Buffer }}
 */
function remoteChatOf(out) {
  const buffer = Buffer.isBuffer(out) ? out : Buffer.from(String(out || ''), 'utf8');
  const at = buffer.indexOf(FILE);
  if (at === -1) return { file: null, size: 0, bytes: Buffer.alloc(0) };
  const fileEnd = buffer.indexOf('\n', at);
  if (fileEnd === -1) return { file: null, size: 0, bytes: Buffer.alloc(0) };
  const file = cleanPath(
    buffer
      .subarray(at + FILE.length, fileEnd)
      .toString('utf8')
      .trim(),
  );
  if (!file) return { file: null, size: 0, bytes: Buffer.alloc(0) };
  const sizeAt = buffer.indexOf(SIZE, fileEnd);
  const sizeEnd = sizeAt === -1 ? -1 : buffer.indexOf('\n', sizeAt);
  if (sizeAt === -1 || sizeEnd === -1) return { file, size: 0, bytes: Buffer.alloc(0) };
  const size =
    Number(
      buffer
        .subarray(sizeAt + SIZE.length, sizeEnd)
        .toString('utf8')
        .trim(),
    ) || 0;
  return { file, size, bytes: buffer.subarray(sizeEnd + 1) };
}

/**
 * The conversations of the terminals on other computers, mirrored here while a window shows them.
 * @param {{ remote: { chatPiece: Function }, transcripts: any, terminals: any, workspaces: any, dir: string,
 *   formatOf: (agent: string) => string, everyMs?: number, log?: (words: string) => void }} deps
 */
function createRemoteChats({ remote, transcripts, terminals, workspaces, dir, formatOf, everyMs = 2500, log = () => {} }) {
  /** @type {Map<string, any>} terminal id → what is mirrored */
  const mirrored = new Map();

  /** The terminal and the folder, when the terminal is a coding tool on another computer whose file can be read. */
  const of = (id) => {
    const t = terminals.startOf(id);
    const ws = t ? workspaces.byId(t.workspaceId) : null;
    if (!t || !ws?.remote || !REMOTE_FORMATS.includes(formatOf(t.agent))) return null;
    return { t, ws };
  };

  /** One look at the other computer: what the file gained goes into the mirror. */
  async function look(id) {
    const m = mirrored.get(id);
    const at = of(id);
    if (!m || !at || m.busy) return;
    m.busy = true;
    try {
      const { host, dir: folder } = at.ws.remote;
      const piece = await remote.chatPiece(host, folder, at.t.agent, { since: at.t.startedAt, file: m.file, offset: m.offset });
      if (!piece.file) return;
      const anew = Boolean(m.file) && piece.size < m.offset; // written anew there: read again from its start
      if (!m.file || anew) {
        m.offset = 0;
        fs.mkdirSync(path.dirname(m.mirror), { recursive: true });
        fs.writeFileSync(m.mirror, '');
        if (!m.file) {
          m.file = piece.file;
          transcripts.follow(id, m.mirror, formatOf(at.t.agent));
          terminals.setTranscript?.(id, m.mirror);
        }
        if (anew) return; // (the piece read was of the old file's offset: the next look reads from 0)
      }
      if (piece.bytes.length) {
        fs.appendFileSync(m.mirror, piece.bytes);
        m.offset += piece.bytes.length;
      }
      m.ended = !at.t.running; // one look after the tool ended takes its last lines
    } catch (err) {
      log(`The conversation on ${at.ws.remote.host} could not be read now: ${err.message}`);
    } finally {
      m.busy = false;
      if (m.ended && m.timer) stop(id);
    }
  }

  const stop = (id) => {
    const m = mirrored.get(id);
    if (m?.timer) clearInterval(m.timer);
    if (m) m.timer = null;
  };

  const entry = (id) => {
    if (!mirrored.has(id)) {
      const name = crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 24);
      mirrored.set(id, {
        file: null,
        offset: 0,
        mirror: path.join(dir, `${name}.jsonl`),
        timer: null,
        busy: false,
        shown: 0,
        ended: false,
      });
    }
    return mirrored.get(id);
  };

  return {
    /** Whether this terminal's conversation can be read from the other computer. */
    has: (id) => Boolean(of(id)),
    /** A window shows the conversation: looks begin (or go on) until it is closed. Answers the mirror, once found. */
    open(id) {
      if (!of(id)) return null;
      const m = entry(id);
      m.shown += 1;
      if (!m.timer) {
        m.ended = false;
        m.timer = setInterval(() => look(id), everyMs);
        m.timer.unref?.();
        look(id);
      }
      return m.file ? m.mirror : null;
    },
    close(id) {
      const m = mirrored.get(id);
      if (!m) return;
      m.shown = Math.max(0, m.shown - 1);
      if (!m.shown) stop(id);
    },
    /** The mirror of a terminal's conversation, when one was found. */
    fileOf: (id) => (mirrored.get(id)?.file ? mirrored.get(id).mirror : null),
    /** The terminal is gone: its mirror too. */
    forget(id) {
      stop(id);
      const m = mirrored.get(id);
      mirrored.delete(id);
      if (m) fs.rm(m.mirror, { force: true }, () => {});
    },
    /** One look now, for a test. */
    look,
  };
}

module.exports = { createRemoteChats, remoteChatLine, remoteChatOf, cleanPath, REMOTE_FORMATS };
