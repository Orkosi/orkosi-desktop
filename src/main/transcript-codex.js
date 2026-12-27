'use strict';

/**
 * transcript-codex.js — Codex's conversation as messages, read from the file Codex itself writes for each session
 * (a "rollout": one JSON line per record, under its own folder, sessions/<year>/<month>/<day>/rollout-*.jsonl).
 *
 * Codex is given no hook that names that file, so it is found: the newest session file written since the terminal
 * started whose first line says it runs in the terminal's folder. Nothing is written anywhere; the app only reads.
 *
 * Which records are shown, and the shapes they are read from, are adapted from Orca's decoder
 * (https://github.com/stablyai/orca: src/main/native-chat/transcript-decoding/transcript-line-decoders-codex.ts and
 * src/main/codex/history/rollouts/codex-rollout-session-meta.ts).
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

const { safeModel } = require('./provider-report');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { patchFiles, execCommandsOf, execToolsOf, keepStored } = require('./transcript-files');

const MAX_TEXT = 24000;
const MAX_RESULT = 8000;
const MAX_INPUT = 6000;
const HEAD_BYTES = 256 * 1024;

const cut = (text, max) => {
  const s = String(text ?? '');
  return s.length > max ? `${s.slice(0, max)}\n… (${s.length - max} more characters)` : s;
};
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** The text of a message's content: a string, or its text parts. */
function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((b) => isObject(b) && ['text', 'Text', 'input_text', 'output_text'].includes(b.type) && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n');
}

/** What Codex wraps around a person's message for itself (the folder, its instructions, a skill) is not shown. */
const isContext = (text) => /^\s*<[a-z_]+[\s>]/i.test(text) || /^\s*#\s*AGENTS\.md/i.test(text);

/** A call's arguments: Codex keeps them as JSON text. */
function inputOf(payload) {
  const raw = payload.arguments !== undefined ? payload.arguments : (payload.input ?? payload.action ?? null);
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/** The first web address in a piece of code, or the words it searches for. */
function webOf(code, arg) {
  const url = /https?:\/\/[^\s"'`<>)\]]+/.exec(code);
  if (url) return url[0];
  const query = /\b(?:query|q|search)\s*:\s*(["'`])([^"'`]+)\1/.exec(code);
  return query ? query[2] : arg;
}

/**
 * The first meaningful line of a script, read as what it does rather than as Codex's wrapper: a helper it kept
 * is called by its name (`await eval(load('p'))(65431)` → `p(65431)`), a piece it stored reads as kept
 * (`store("q", …)` → `q = …`), its tools by their names. What is left is for the person to glance at.
 */
function scriptLine(code) {
  const line =
    String(code || '')
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('//')) || '';
  return cut(
    line
      .replace(/\bawait\s+eval\s*\(\s*load\s*\((["'`])([^"'`]*)\1\s*\)\s*\)/g, '$2')
      .replace(/\beval\s*\(\s*load\s*\((["'`])([^"'`]*)\1\s*\)\s*\)/g, '$2')
      .replace(/\bload\s*\((["'`])([^"'`]*)\1\s*\)/g, '$2')
      .replace(/^store\s*\((["'`])([^"'`]*)\1\s*,\s*([\s\S]*)\)\s*;?$/, '$2 = $3')
      .replace(/\bstore\s*\((["'`])([^"'`]*)\1\s*,\s*/g, '$2 = ')
      .replace(/\btools\.(\w+)\s*\(/g, '$1(')
      .replace(/^\s*await\s+/, '')
      .replace(/^\(\s*\)\s*$/, ''),
    120,
  );
}

/**
 * What the code of an `exec` call does when it runs no command, from the tools it calls: a wait on a command
 * started before, a look at the web, a picture, a patch, a tool of a server, or just a script. Answers the call
 * as the chat reads it: a `name` the words are made from (chat-steps.js) and what it is about.
 */
function describeCode(code) {
  const detail = { text: cut(code, MAX_INPUT) };
  const used = execToolsOf(code);
  const first = (test) => used.find((u) => test(u.tool));
  const patch = first((t) => t === 'apply_patch');
  if (patch) {
    const files = patchFiles(patch.arg);
    if (files) return { name: 'apply_patch', summary: cut(files.map((f) => f.path).join(', '), 300), detail, files };
  }
  const web = first((t) => /^web(?:__|_|\.)|^(?:search|fetch|browser)/.test(t));
  if (web) return { name: 'web_search', summary: cut(webOf(code, web.arg).split('\n')[0], 300), detail };
  const picture = first((t) => t === 'view_image');
  if (picture) return { name: 'view_image', summary: cut(picture.arg.split('\n')[0], 300), detail };
  if (first((t) => t === 'write_stdin')) return { name: 'wait', summary: '', detail };
  const mcp = first((t) => t.startsWith('mcp__'));
  if (mcp) return { name: mcp.tool, summary: '', detail };
  // a script of its own: its first line says what it did (two scripts in a row never read the same for nothing)
  return { name: 'script', summary: scriptLine(code), detail };
}

/**
 * One line that says what a call does, and what it was given. `commands`: what really runs, when the call is a
 * shell command (also the ones inside Codex's `exec` wrapper); `files`: what a patch changes; `name`: a plainer
 * name for the call when its own says nothing (`exec` code that waits, looks at the web, shows a picture).
 * @param {any} input @param {Map<string, string>} [kept] the pieces this session's calls stored (keepStored)
 * @returns {{ summary: string, detail: any, commands?: string[], files?: any[], name?: string }}
 */
function describeCall(input, kept = new Map()) {
  if (typeof input === 'string') {
    // a patch: the files it touches say what it is
    const files = patchFiles(input);
    if (files) return { summary: cut(files.map((f) => f.path).join(', '), 300), detail: { text: cut(input, MAX_INPUT) }, files };
    // Codex's `exec` tool wraps the command in code: the command is what the person reads (a piece it stored for
    // the next calls is remembered, so a command written as `load("q") + "…"` reads whole)
    const commands = execCommandsOf(input, keepStored(input, kept));
    if (commands.length) {
      return { summary: cut(commands[0].split('\n')[0], 300), detail: { text: cut(commands.join('\n'), MAX_INPUT) }, commands };
    }
    // code that runs no command: said by what it calls, never shown as the line it is
    if (/\btools\.\w+\s*\(|\bstore\s*\(|\bload\s*\(/.test(input)) return describeCode(input);
    return { summary: cut(input.split('\n')[0], 300), detail: { text: cut(input, MAX_INPUT) } };
  }
  if (!isObject(input)) return { summary: '', detail: null };
  const command = Array.isArray(input.command) ? input.command : typeof input.command === 'string' ? [input.command] : null;
  if (command) {
    // ["bash", "-lc", "npm test"]: the last part is what runs
    const line = command.length > 2 && /^-\w*c$/.test(String(command[1])) ? String(command[command.length - 1]) : command.join(' ');
    return { summary: cut(line.split('\n')[0], 300), detail: { text: cut(line, MAX_INPUT) }, commands: [line] };
  }
  if (typeof input.cmd === 'string' && input.cmd.trim()) {
    return { summary: cut(input.cmd.split('\n')[0], 300), detail: { text: cut(input.cmd, MAX_INPUT) }, commands: [input.cmd] };
  }
  // a question for the person, with its choices
  if (Array.isArray(input.questions)) {
    const asked = input.questions
      .filter(isObject)
      .map((q) => {
        const title = q.title || q.question || q.header || '';
        const options = (Array.isArray(q.options) ? q.options : []).map((o) => (isObject(o) ? o.label || o.title || '' : String(o)));
        return `${title}\n${options.map((o) => `  - ${o}`).join('\n')}`;
      })
      .join('\n\n');
    const title = input.questions.find(isObject);
    return { summary: cut(String(title?.title || title?.question || '').split('\n')[0], 300), detail: { text: cut(asked, MAX_INPUT) } };
  }
  const said = ['path', 'file_path', 'query', 'pattern', 'url', 'prompt']
    .map((k) => input[k])
    .find((v) => typeof v === 'string' && v.trim());
  const rest = JSON.stringify(input, null, 2);
  return { summary: said ? cut(said.split('\n')[0], 300) : '', detail: rest && rest !== '{}' ? { text: cut(rest, MAX_INPUT) } : null };
}

/** What a call answered: its text, and whether it failed. */
function resultOf(output) {
  let value = output;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (isObject(parsed)) value = parsed;
    } catch {
      /* plain text */
    }
  }
  if (!isObject(value)) return { text: cut(typeof value === 'string' ? value : '', MAX_RESULT), error: false };
  const body = value.content ?? value.output ?? '';
  const exit = value.metadata?.exit_code;
  return {
    text: cut(typeof body === 'string' ? body : textOf(body), MAX_RESULT),
    error: value.success === false || value.is_error === true || (typeof exit === 'number' && exit !== 0),
  };
}

function summaryText(summary) {
  if (!Array.isArray(summary)) return '';
  return summary
    .map((s) => (typeof s === 'string' ? s : typeof s?.text === 'string' ? s.text : ''))
    .filter(Boolean)
    .join('\n');
}

/**
 * Reads the records of one session file, in order. Codex writes a message in more than one record (the model's
 * item, and the event shown on its screen): each message is shown once.
 * @returns {(record: any) => any[]} items in the shape of transcript.js
 */
function createCodexDecoder() {
  let n = 0;
  const kept = new Map(); // the pieces Codex's exec code stored for its later calls (transcript-files keepStored)
  let context = null;
  const recent = []; // the last messages shown, to tell a second record of the same message
  const once = (kind, text, at) => {
    const key = `${kind}:${text.replace(/\s+/g, ' ').trim()}`;
    if (recent.includes(key)) return [];
    recent.push(key);
    if (recent.length > 8) recent.shift();
    return [{ kind, id: `c-${(n += 1)}`, at, text: cut(text.trim(), MAX_TEXT) }];
  };
  return (record) => {
    const r = isObject(record) ? record : {};
    const p = isObject(r.payload) ? r.payload : null;
    const at = typeof r.timestamp === 'string' ? r.timestamp : null;
    if (!p) return [];
    // the conversation made shorter (its own record, and the event when Codex sends one)
    if (r.type === 'compacted')
      return [{ kind: 'note', id: `c-${(n += 1)}`, at, text: 'The conversation so far was summarised to make room.' }];
    if (r.type === 'turn_context') context = safeModel(p.model);
    if (r.type === 'response_item') {
      if (p.type === 'message') {
        const text = textOf(p.content);
        if (!text.trim()) return [];
        if (p.role === 'assistant') return once('assistant', text, at);
        return p.role === 'user' && !isContext(text) ? once('user', text, at) : [];
      }
      if (p.type === 'reasoning') {
        // a thought Codex keeps to itself (only its sealed form is in the file) is still a thought, with its time
        const text = typeof p.text === 'string' && p.text.trim() ? p.text : summaryText(p.summary);
        if (!text.trim() && typeof p.encrypted_content !== 'string') return [];
        return [{ kind: 'thinking', id: `c-${(n += 1)}`, at, text: cut(text.trim(), MAX_TEXT) }];
      }
      if (['function_call', 'local_shell_call', 'custom_tool_call'].includes(p.type)) {
        const { summary, detail, commands, files, name } = describeCall(inputOf(p), kept);
        const id = typeof p.call_id === 'string' && p.call_id ? p.call_id : `c-${(n += 1)}`;
        return [
          {
            kind: 'tool',
            id,
            at,
            name: String(name || p.name || (p.type === 'local_shell_call' ? 'shell' : 'tool')),
            summary,
            detail,
            ...(commands ? { commands } : {}),
            ...(files ? { files } : {}),
          },
        ];
      }
      if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
        if (typeof p.call_id !== 'string') return [];
        const { text, error } = resultOf(p.output);
        return [{ kind: 'result', id: `c-${(n += 1)}`, at, toolId: p.call_id, error, text }];
      }
      return [];
    }
    if (r.type === 'turn_context') {
      // what Codex answers this turn with: the model, and how hard it thinks when it says so (its own record)
      const model = typeof p.model === 'string' && /^[\w.[\]:/-]{1,80}$/.test(p.model) ? p.model : null;
      const effort = typeof p.effort === 'string' && /^[a-z]{2,12}$/.test(p.effort) ? p.effort : null;
      return model ? [{ kind: 'usage', id: 'usage', at, tokens: null, model, effort, window: null }] : [];
    }
    if (r.type === 'event_msg') {
      if (p.type === 'turn_aborted') return [{ kind: 'note', id: `c-${(n += 1)}`, at, text: 'Stopped by you.' }];
      if (p.type === 'context_compacted') {
        return [{ kind: 'note', id: `c-${(n += 1)}`, at, text: 'The conversation so far was summarised to make room.' }];
      }
      if (p.type === 'token_count' && isObject(p.info)) {
        // what Codex says it had in front of it for its last answer, and how much its model can hold
        const last = isObject(p.info.last_token_usage) ? p.info.last_token_usage : {};
        const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
        const tokens = n(last.total_tokens) || n(last.input_tokens) + n(last.output_tokens);
        // A cumulative token count cannot stand in for the size of the latest context.
        return tokens || context
          ? [{ kind: 'usage', id: 'usage', at, tokens: tokens || null, model: context, window: n(p.info.model_context_window) || null }]
          : [];
      }
      if (p.type === 'user_message' && typeof p.message === 'string' && p.message.trim()) return once('user', p.message, at);
      if (p.type === 'agent_message' && typeof p.message === 'string' && p.message.trim()) return once('assistant', p.message, at);
      if (p.type === 'item_completed' && isObject(p.item)) {
        const item = p.item;
        if (item.type === 'ContextCompaction') {
          return [{ kind: 'note', id: `c-${(n += 1)}`, at, text: 'The conversation so far was summarised to make room.' }];
        }
        const text = textOf(item.content);
        if (!text.trim()) return [];
        if (item.type === 'UserMessage' || item.type === 'user_message') return isContext(text) ? [] : once('user', text, at);
        if (item.type === 'AgentMessage' || item.type === 'agent_message') return once('assistant', text, at);
      }
    }
    return [];
  };
}

/** The first line of a session file says which session it is and in which folder it runs. */
function sessionMeta(file, files = fs) {
  let fd;
  try {
    fd = files.openSync(file, 'r');
    const buffer = Buffer.alloc(HEAD_BYTES);
    const head = buffer.subarray(0, files.readSync(fd, buffer, 0, HEAD_BYTES, 0)).toString('utf8');
    const end = head.indexOf('\n');
    const record = JSON.parse(end === -1 ? head : head.slice(0, end));
    if (record?.type !== 'session_meta') return null;
    const p = isObject(record.payload) ? record.payload : record;
    const id = [p.id, p.session_id, p.thread_id].find((v) => typeof v === 'string' && v);
    return { id: id || null, cwd: typeof p.cwd === 'string' ? p.cwd : null };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) files.closeSync(fd);
  }
}

const real = (dir) => {
  try {
    return fs.realpathSync(dir);
  } catch {
    return path.resolve(dir);
  }
};

/**
 * The session file of the Codex that runs in `cwd` and was started at `since`: the newest file of the last days
 * that was written since then and says it runs in that folder.
 * @param {{ cwd: string, since: number, home?: string, now?: number }} a
 * @returns {string|null}
 */
function findCodexSession({ cwd, since, home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), now = Date.now() }) {
  const root = path.join(home, 'sessions');
  const wanted = real(cwd);
  // the folder of a day is named by the computer's own date; the day before covers a session begun before midnight
  const days = new Set();
  for (const t of [now, since, since - 24 * 3600 * 1000]) {
    const d = new Date(t);
    const two = (v) => String(v).padStart(2, '0');
    days.add(path.join(String(d.getFullYear()), two(d.getMonth() + 1), two(d.getDate())));
    days.add(path.join(String(d.getUTCFullYear()), two(d.getUTCMonth() + 1), two(d.getUTCDate())));
  }
  let best = null;
  for (const day of days) {
    let names;
    try {
      names = fs.readdirSync(path.join(root, day));
    } catch {
      continue;
    }
    for (const name of names) {
      if (!/^rollout-.*\.jsonl$/.test(name)) continue;
      const file = path.join(root, day, name);
      let stat;
      try {
        stat = fs.statSync(file);
      } catch {
        continue;
      }
      // written since the terminal started (a moment of slack for clocks), and newer than what was found
      if (!stat.isFile() || stat.mtimeMs < since - 5000 || (best && stat.mtimeMs <= best.at)) continue;
      const meta = sessionMeta(file);
      if (meta?.cwd && real(meta.cwd) === wanted) best = { file, at: stat.mtimeMs };
    }
  }
  return best ? best.file : null;
}

module.exports = { createCodexDecoder, findCodexSession, sessionMeta };
