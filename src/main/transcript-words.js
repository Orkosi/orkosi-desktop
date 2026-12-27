'use strict';

/**
 * transcript-words.js — what a tool call says of itself in plain words, shared by every reader of a tool's
 * conversation (transcript.js for Claude Code, transcript-codex.js, -gemini.js, -cursor.js, -opencode.js): the one
 * line that says what a call does, what it was given for the person who opens it, and the to-do list it keeps.
 *
 * Every reader hands its calls over in Claude Code's shapes (a `file_path`, an `old_string` and a `new_string`, a
 * `command`, a `todos` list) so the window reads them all the same way (renderer chat-steps.js).
 */

const MAX_INPUT = 6000;

/** A text cut to `max` characters, saying how much was left out. */
const cut = (text, max) => {
  const s = String(text ?? '');
  return s.length > max ? `${s.slice(0, max)}\n… (${s.length - max} more characters)` : s;
};

/** One line that says what a tool call does: the command, the file, the pattern. */
function summaryOf(name, input) {
  const i = input && typeof input === 'object' ? input : {};
  const first = (...keys) => {
    for (const key of keys) if (typeof i[key] === 'string' && i[key].trim()) return i[key].trim();
    return '';
  };
  // a search is about what it looks for, not where: the pattern before the folder it looks in
  const said = first(
    'command',
    'file_path',
    ...(/^(grep|glob|search)$/i.test(String(name || '')) ? ['pattern'] : []),
    'path',
    'notebook_path',
    'pattern',
    'query',
    'url',
    'description',
    'prompt',
    'skill',
    'subject',
  );
  if (said) return cut(said.split('\n')[0], 300);
  // a question for the person: its first question
  const question = Array.isArray(i.questions) ? i.questions.find((q) => q && typeof q === 'object') : null;
  if (question) return cut(String(question.question || question.title || question.header || '').split('\n')[0], 300);
  const any = Object.values(i).find((v) => typeof v === 'string' && v.trim());
  return any ? cut(String(any).split('\n')[0], 300) : '';
}

/** What a tool call was given, for the person who opens it: a change as before and after, anything else as it is. */
function detailOf(name, input) {
  const i = input && typeof input === 'object' ? input : {};
  if (typeof i.old_string === 'string' && typeof i.new_string === 'string') {
    return { before: cut(i.old_string, MAX_INPUT), after: cut(i.new_string, MAX_INPUT) };
  }
  if (typeof i.content === 'string' && typeof i.file_path === 'string') return { after: cut(i.content, MAX_INPUT) };
  if (typeof i.command === 'string') return { text: cut(i.command, MAX_INPUT) };
  if (Array.isArray(i.questions)) {
    const asked = i.questions
      .map((q) => `${q?.question || ''}\n${(q?.options || []).map((o) => `  - ${o?.label || ''}`).join('\n')}`)
      .join('\n\n');
    return { text: cut(asked, MAX_INPUT) };
  }
  if (Array.isArray(i.todos)) {
    const marks = { completed: '[x]', in_progress: '[>]', pending: '[ ]' };
    return { text: cut(i.todos.map((t) => `${marks[t?.status] || '[ ]'} ${t?.content || ''}`).join('\n'), MAX_INPUT) };
  }
  if (typeof i.plan === 'string') return { text: cut(i.plan, MAX_INPUT) };
  if (typeof i.prompt === 'string') return { text: cut(i.prompt, MAX_INPUT) };
  const rest = JSON.stringify(i, null, 2);
  return rest && rest !== '{}' ? { text: cut(rest, MAX_INPUT) } : null;
}

const TODO_STATUS = { completed: 'done', in_progress: 'doing', pending: 'todo' };
/**
 * The to-do list a tool call keeps (Claude Code's own to-do tool: `todos` with `content` and `status`), as the
 * window draws it: `{ text, status: 'done'|'doing'|'todo' }`. Null for a call that keeps none.
 * @param {unknown} input
 */
function todosOf(input) {
  const list = input && typeof input === 'object' ? input.todos : null;
  if (!Array.isArray(list)) return null;
  return list
    .filter((t) => t && typeof t === 'object' && typeof t.content === 'string')
    .slice(0, 60)
    .map((t) => ({ text: cut(t.content.replace(/\s+/g, ' ').trim(), 300), status: TODO_STATUS[t.status] || 'todo' }));
}

/**
 * A call of another tool in Claude Code's shape: its name as the window knows it, its arguments under the keys
 * the window reads. `names`: the tool's names → the window's; `keys`: the tool's argument keys → the window's.
 * An unknown name is kept as it is (the window says "Used <name>").
 * @param {string} name @param {any} input
 * @param {{ names: Record<string, string>, keys?: Record<string, string> }} as
 * @returns {{ name: string, input: any }}
 */
function asClaude(name, input, { names, keys = {} }) {
  const known = names[name] || names[String(name).toLowerCase()] || name;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { name: known, input };
  const out = {};
  for (const [key, value] of Object.entries(input)) out[keys[key] || key] = value;
  return { name: known, input: out };
}

/** A to-do list whose entries say `description` instead of `content` (Gemini CLI, opencode), as Claude Code's. */
function todosAsClaude(list, text = 'content') {
  if (!Array.isArray(list)) return null;
  return list.map((t) => (t && typeof t === 'object' ? { content: t[text] ?? t.content ?? '', status: t.status } : t));
}

module.exports = { cut, summaryOf, detailOf, todosOf, asClaude, todosAsClaude, MAX_INPUT };
