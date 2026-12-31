'use strict';

/**
 * transcript.js — a coding tool's conversation as messages, read from the file the tool itself writes while it runs.
 *
 * Claude Code keeps every conversation as one file of JSON lines and names that file in each report it sends
 * (agent-hooks.js: `transcript_path`). The app only reads it: the tool still runs in its terminal as the person's
 * own program, and what the person writes in the chat is typed into that terminal. Nothing is asked of the tool's
 * maker and no sign-in is touched.
 *
 * A file that is very long is read from its end: the chat shows the latest part of the conversation, the terminal
 * and the tool's own history hold the rest.
 *
 * The approach (the tool stays in its terminal, the chat is read from its own file, a message is typed in) is the
 * one of Orca's terminal-backed chat (https://github.com/stablyai/orca, src/main/native-chat, MIT License,
 * Copyright (c) 2026 Lovecast Inc.); the code here is this app's own.
 */

const fs = require('node:fs');
const path = require('node:path');
const { StringDecoder } = require('node:string_decoder');
const { safeModel } = require('./provider-report');
const { createCodexDecoder } = require('./transcript-codex');
const { createGeminiDecoder } = require('./transcript-gemini');
const { createCursorReader } = require('./transcript-cursor');
const { createOpencodeReader } = require('./transcript-opencode');
const { changesOf } = require('./transcript-files');
const { cut, summaryOf, detailOf, todosOf } = require('./transcript-words');
const { titleOf } = require('./chat-title');

const TAIL_BYTES = 6 * 1024 * 1024; // how much of a long file is read when a chat opens
const READ_BYTES = 4 * 1024 * 1024; // the most read in one look
const KEEP_ITEMS = 800;
const MAX_TEXT = 24000;
const MAX_RESULT = 8000;

/** The text of a message's content: a string, or the text blocks of a list. */
function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n');
}

/** What the person wrote, without what the tool added around it for itself. */
function personText(raw) {
  let text = String(raw || '');
  text = text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '');
  // a command of the tool ("/compact"): shown the way it was typed
  const command = /<command-name>([\s\S]*?)<\/command-name>/.exec(text);
  if (command) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text);
    return `${command[1].trim()} ${args ? args[1].trim() : ''}`.trim();
  }
  // what a command printed, and other notes the tool wrote to itself in the person's place
  if (/^\s*<(local-command-stdout|local-command-stderr|local-command-caveat|task-notification|bash-stdout|bash-stderr)\b/.test(text))
    return '';
  return text.trim();
}

/**
 * A sub-agent the tool started in the background: its answer only says it was started and names the agent; the
 * tool hears from it later (a `task-notification` the person never wrote, read by taskDoneOf). Null otherwise.
 * @returns {{ agentId: string, background: true } | null}
 */
function agentOf(text) {
  const m = /\bagentId:\s*([\w-]{4,80})/.exec(String(text || ''));
  if (!m || !/\b(?:background|launched|async)\b/i.test(text)) return null;
  return { agentId: m[1], background: true };
}

/** The note the tool gets when a background sub-agent or command finishes: which one, and how it ended. */
function taskDoneOf(text) {
  const s = String(text || '');
  if (!/^\s*<task-notification>/.test(s)) return null;
  const id = /<task-id>([^<]+)<\/task-id>/.exec(s);
  const status = /<status>([^<]+)<\/status>/.exec(s);
  return id ? { taskId: id[1].trim(), status: status ? status[1].trim() : 'completed' } : null;
}

/** The text a tool answered with. */
function resultText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((b) => {
      if (!b || typeof b !== 'object') return '';
      if (b.type === 'text') return String(b.text || '');
      if (b.type === 'image') return '(a picture)';
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

/**
 * The messages one line of the file holds (none for the lines the tool keeps for itself).
 * @param {any} record a parsed line
 * @returns {any[]} items: { kind: 'user'|'assistant'|'thinking'|'tool'|'result'|'done'|'note'|'title', id, at, ... }
 *   (`done`: a sub-agent or command the tool left in the background finished: `taskId`, `status`)
 */
function itemsOf(record) {
  const r = record && typeof record === 'object' ? record : {};
  const at = typeof r.timestamp === 'string' ? r.timestamp : null;
  const id = typeof r.uuid === 'string' ? r.uuid : null;
  if (r.type === 'ai-title' && typeof r.aiTitle === 'string') return [{ kind: 'title', id: 'title', at, text: cut(r.aiTitle, 200) }];
  if (r.type === 'summary' && typeof r.summary === 'string') return [{ kind: 'title', id: 'title', at, text: cut(r.summary, 200) }];
  if (!id || r.isSidechain) return []; // a helper the tool started has its own conversation
  // a message the person wrote while the tool was at work: the tool keeps it apart until it reads it
  if (r.type === 'attachment') {
    const a = r.attachment && typeof r.attachment === 'object' ? r.attachment : {};
    if (a.type !== 'queued_command' || typeof a.prompt !== 'string' || (a.commandMode && a.commandMode !== 'prompt')) return [];
    const said = personText(a.prompt);
    return said ? [{ kind: 'user', id, at, text: cut(said, MAX_TEXT) }] : [];
  }
  if (r.type === 'system') {
    return r.subtype === 'compact_boundary' ? [{ kind: 'note', id, at, text: 'The conversation so far was summarised to make room.' }] : [];
  }
  const content = r.message?.content;
  if (r.type === 'user') {
    if (r.isMeta || r.isCompactSummary || r.isVisibleInTranscriptOnly) return [];
    const out = [];
    if (Array.isArray(content)) {
      content.forEach((b, n) => {
        if (b?.type !== 'tool_result' || typeof b.tool_use_id !== 'string') return;
        const text = resultText(b.content);
        out.push({
          kind: 'result',
          id: `${id}:${n}`,
          at,
          toolId: b.tool_use_id,
          error: Boolean(b.is_error),
          text: cut(text, MAX_RESULT),
          ...(agentOf(text) || {}),
        });
      });
    }
    const raw = textOf(content);
    const done = taskDoneOf(raw);
    if (done) out.push({ kind: 'done', id, at, ...done });
    const said = personText(raw);
    if (/^\[Request interrupted by user/.test(said)) out.push({ kind: 'note', id, at, text: 'Stopped by you.' });
    else if (said) out.push({ kind: 'user', id, at, text: cut(said, MAX_TEXT) });
    return out;
  }
  if (r.type === 'assistant' && Array.isArray(content)) {
    const out = [];
    content.forEach((b, n) => {
      if (!b || typeof b !== 'object') return;
      if (b.type === 'text' && String(b.text || '').trim()) {
        out.push({ kind: 'assistant', id: `${id}:${n}`, at, text: cut(b.text, MAX_TEXT), error: Boolean(r.isApiErrorMessage) });
      } else if (b.type === 'thinking' && String(b.thinking || '').trim()) {
        out.push({ kind: 'thinking', id: `${id}:${n}`, at, text: cut(b.thinking, MAX_TEXT) });
      } else if (b.type === 'tool_use' && typeof b.id === 'string') {
        const name = String(b.name || 'Tool');
        const todos = todosOf(b.input);
        const files = changesOf(name, b.input);
        out.push({
          kind: 'tool',
          id: b.id,
          at,
          name,
          summary: summaryOf(name, b.input),
          detail: detailOf(name, b.input),
          ...(todos ? { todos } : {}),
          ...(files ? { files } : {}),
        });
      }
    });
    const usage = usageOf(r.message);
    if (usage) out.push({ kind: 'usage', id: 'usage', at, ...usage });
    return out;
  }
  return [];
}

/** The items of a piece of the file; `rest` is the unfinished last line, kept for the next piece. */
function parseChunk(text, rest = '', read = itemsOf) {
  const lines = (rest + text).split('\n');
  const left = lines.pop() || '';
  const items = [];
  for (const line of lines) {
    if (line.length < 2) continue;
    try {
      items.push(...read(JSON.parse(line)));
    } catch {
      /* a line cut by where the reading began, or not JSON */
    }
  }
  return { items, rest: left };
}

/**
 * How much of the conversation the tool had in front of it for one answer, as the tool itself counted it.
 * @returns {{ tokens: number, model: string|null } | null}
 */
function usageOf(message) {
  const u = message?.usage;
  if (!u || typeof u !== 'object') return null;
  const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  const tokens = n(u.input_tokens) + n(u.cache_read_input_tokens) + n(u.cache_creation_input_tokens) + n(u.output_tokens);
  const model = typeof message.model === 'string' && !message.model.startsWith('<') ? message.model : null;
  return tokens > 0 ? { tokens, model } : null;
}

/**
 * A conversation file is only followed when a session of the tool names it: an absolute path to a `.jsonl` file.
 * Its name is usually the session's id, but that is the tool's business and has changed between versions.
 * @param {unknown} file @param {unknown} sessionId @returns {string|null}
 */
function transcriptFile(file, sessionId) {
  if (typeof file !== 'string' || typeof sessionId !== 'string' || !path.isAbsolute(file)) return null;
  if (!/^[\w-]{6,80}$/.test(sessionId) || !/^[\w.-]{1,160}\.jsonl$/.test(path.basename(file))) return null;
  return path.normalize(file);
}

/**
 * How the lines of a tool's file are read: Claude Code's records by default, Codex's for 'codex', Gemini CLI's for
 * 'gemini'. A new decoder each time: some keep what they have seen (a message written twice, a call answered later).
 * @param {string} format
 * @returns {(record: any) => any[]}
 */
function decoderOf(format) {
  if (format === 'codex') return createCodexDecoder();
  if (format === 'gemini') return createGeminiDecoder();
  return itemsOf;
}

/**
 * The tools that keep a conversation in a store instead of a file of lines: the "file" followed names the store
 * (and, for opencode, the session in it); its reader answers the items added since the last look.
 * @type {Record<string, (file: string) => { look: () => { items: any[], reset?: boolean } }>}
 */
const STORES = {
  cursor: createCursorReader,
  opencode: createOpencodeReader,
};

/**
 * The conversations of the terminals, read as they grow while a window shows them.
 * `onTitle(id, title)`: the conversation of a terminal got a name (the tool's own, else one made from the first
 * message): the terminal's row and tab may take it when the tool's own title gave none.
 * @param {{ emit: (channel: string, payload: any) => void, everyMs?: number, files?: typeof fs,
 *   onTitle?: (id: string, title: string) => void }} deps
 */
function createTranscripts({ emit, everyMs = 400, files = fs, onTitle = () => {} }) {
  /** @type {Map<string, any>} terminal id → what is followed */
  const followed = new Map();
  let timer = null;

  /** Nothing read yet. */
  const fresh = (format = 'claude') => ({
    offset: 0,
    rest: '',
    items: [],
    title: null, // the tool's own name for the conversation
    autoTitle: null, // the one made from the first message while the tool gives none
    usage: null, // { tokens, model, window }: what the tool last said it had in front of it
    cutStart: false,
    read: false,
    decoder: new StringDecoder('utf8'),
    format,
    itemsOf: decoderOf(format),
    store: null, // a conversation kept in a store, not in a file of lines: its reader (created when followed)
  });
  const entry = (id) => {
    if (!followed.has(id)) followed.set(id, { ...fresh(), file: null, shown: 0 });
    return followed.get(id);
  };

  /** The bytes of the file from `offset` on, at most `length`; null when it cannot be read now. */
  function readAt(file, offset, length) {
    let fd;
    try {
      fd = files.openSync(file, 'r');
      const buffer = Buffer.alloc(length);
      return buffer.subarray(0, files.readSync(fd, buffer, 0, length, offset));
    } catch {
      return null;
    } finally {
      if (fd !== undefined) files.closeSync(fd);
    }
  }

  /** Adds what the file gained since the last look; answers the new items. */
  function look(id) {
    const f = followed.get(id);
    if (!f?.file) return [];
    if (STORES[f.format]) return lookStore(f);
    let size;
    try {
      const stat = files.statSync(f.file);
      if (!stat.isFile()) return [];
      size = stat.size;
    } catch {
      return []; // not written yet, or gone
    }
    if (size < f.offset) Object.assign(f, fresh(f.format)); // written anew
    if (!f.read && size > TAIL_BYTES) {
      f.offset = size - TAIL_BYTES;
      f.cutStart = true;
    }
    const added = [];
    let first = !f.read && f.cutStart;
    f.read = true;
    while (f.offset < size) {
      const piece = readAt(f.file, f.offset, Math.min(READ_BYTES, size - f.offset));
      if (!piece || piece.length === 0) break;
      // a character cut by the end of this piece is finished by the next one
      let text = f.decoder.write(piece);
      f.offset += piece.length;
      if (first) {
        // the reading began in the middle of a line: that line is dropped
        const at = text.indexOf('\n');
        text = at === -1 ? '' : text.slice(at + 1);
        first = at === -1;
      }
      const parsed = parseChunk(text, f.rest, f.itemsOf);
      f.rest = parsed.rest;
      for (const item of parsed.items) {
        if (item.kind === 'title') f.title = item.text;
        else if (item.kind === 'usage')
          // (a record that only names the model, as Codex's turn context does, keeps the last figures)
          f.usage = {
            tokens: item.tokens ?? f.usage?.tokens ?? null,
            model: safeModel(item.model) || f.usage?.model || null,
            window: item.window || (item.tokens == null ? f.usage?.window : null) || null,
            effort: item.effort || (item.tokens == null ? f.usage?.effort : null) || null,
          };
        else {
          if (item.kind === 'user' && !f.autoTitle) f.autoTitle = titleOf(item.text) || null;
          added.push(item);
        }
      }
    }
    if (added.length) f.items = [...f.items, ...added].slice(-KEEP_ITEMS);
    return added;
  }
  /** A conversation kept in a store: its reader answers what was added since the last look, and its name. */
  function lookStore(f) {
    if (!f.store) f.store = STORES[f.format](f.file);
    f.read = true;
    const read = f.store.look();
    if (read.reset) f.items = f.previous || [];
    const added = [];
    for (const item of read.items) {
      if (item.kind === 'title') f.title = item.text;
      else if (item.kind === 'usage') {
        // (the store says it again at every look: the same figures stay the same object, so nothing is re-sent)
        const now = { tokens: item.tokens, model: item.model || f.usage?.model || null, window: item.window || null };
        if (!f.usage || f.usage.tokens !== now.tokens || f.usage.model !== now.model || f.usage.window !== now.window) f.usage = now;
      } else {
        if (item.kind === 'user' && !f.autoTitle) f.autoTitle = titleOf(item.text) || null;
        added.push(item);
      }
    }
    if (added.length) f.items = [...f.items, ...added].slice(-KEEP_ITEMS);
    return added;
  }
  /** The name of a conversation as it is shown: the tool's own, else the one made from the first message. */
  const titleShown = (f) => f.title || f.autoTitle || null;
  /** A conversation that got a name, or a better one: whoever draws the terminal is told. */
  const named = (id, f, was) => {
    const now = titleShown(f);
    if (now && now !== was) onTitle(id, now);
    return now;
  };

  function tick() {
    let shown = 0;
    for (const [id, f] of followed) {
      if (f.shown <= 0) continue;
      shown += 1;
      const was = titleShown(f);
      const had = f.usage;
      const added = look(id);
      const title = named(id, f, was);
      if (added.length || title !== was || f.usage !== had)
        emit('chat:items', { source: f.format, id, items: added, title, usage: f.usage });
    }
    if (!shown && timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    // Keep history on screen when the next process needs a fresh provider context.
    separate(id) {
      const f = entry(id);
      f.previous = f.items.length
        ? [...f.items, { kind: 'note', id: 'context-' + Date.now(), text: 'New conversation in the same folder.' }]
        : [];
      f.file = null;
    },
    /**
     * The session of a terminal names its conversation file (a new session: a new file, the chat starts again).
     * `format`: whose file it is ('claude', 'codex', 'gemini'; 'cursor' and 'opencode' name a store, see STORES).
     */
    follow(id, file, format = 'claude') {
      const f = entry(id);
      if (!file || f.file === file) return false;
      Object.assign(f, fresh(format), { file, items: f.previous || [] });
      if (f.shown > 0) {
        look(id);
        const items = f.items;
        emit('chat:items', {
          source: f.format,
          id,
          reset: true,
          known: true,
          items,
          title: named(id, f, null),
          usage: f.usage,
          cutStart: f.cutStart,
        });
      }
      return true;
    },
    fileOf: (id) => followed.get(id)?.file || null,
    /** A window shows this conversation: everything read so far, and from now on what is added. */
    open(id) {
      const f = entry(id);
      f.shown += 1;
      const was = titleShown(f);
      look(id);
      if (!timer) {
        timer = setInterval(tick, everyMs);
        timer.unref?.();
      }
      return { known: Boolean(f.file), items: f.items, title: named(id, f, was), usage: f.usage, cutStart: f.cutStart };
    },
    close(id) {
      const f = followed.get(id);
      if (f) f.shown = Math.max(0, f.shown - 1);
    },
    forget(id) {
      followed.delete(id);
    },
    /** One look now, for a test or a caller that cannot wait for the clock. */
    tick,
  };
}

module.exports = { createTranscripts, itemsOf, parseChunk, transcriptFile, personText, summaryOf, todosOf, decoderOf, STORES };
