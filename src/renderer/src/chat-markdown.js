/**
 * chat-markdown.js — a conversation written out as Markdown, for the clipboard or a file: its title and date, who
 * said what, the tool's messages as the tool wrote them (their code stays fenced), the steps of the tool as short
 * lines. One message alone is its own source, as the person or the tool wrote it.
 */
import { fmt } from './orkosi/format.js';

/** The Markdown of one message: what was written, as it was written. */
export function messageMarkdown(item) {
  return typeof item?.text === 'string' ? item.text : '';
}

/** A fence long enough to hold a text that has fences of its own. */
export function fenceFor(text) {
  const longest = Math.max(2, ...[...String(text || '').matchAll(/`{3,}/g)].map((m) => m[0].length));
  return '`'.repeat(longest + 1);
}

const firstLine = (text) =>
  String(text || '')
    .split('\n')
    .find((l) => l.trim()) || '';

/** One step of the tool as a short line. */
export function stepLine(item) {
  if (item.kind === 'thinking') return `- Thought: ${firstLine(item.text).slice(0, 160)}`;
  const what = item.summary ? `: ${firstLine(item.summary).slice(0, 160)}` : '';
  const end = item.result?.error ? ' (failed)' : '';
  return `- ${item.name}${what}${end}`;
}

/** The lines that answer each tool call, folded into the call; a step is a line, a message a block. */
function rowsOf(items) {
  const out = [];
  const calls = new Map();
  for (const item of items || []) {
    if (item.kind === 'result') {
      const made = calls.get(item.toolId);
      if (made) made.result = item;
      continue;
    }
    if (item.kind === 'usage' || item.kind === 'title' || item.kind === 'done') continue;
    const row = { ...item };
    if (item.kind === 'tool') calls.set(item.id, row);
    out.push(row);
  }
  return out;
}

/**
 * The whole conversation as a Markdown document.
 * @param {{ title?: string|null, toolName: string, items: any[], at?: string|Date|null }} o
 */
export function conversationMarkdown({ title, toolName, items, at = null }) {
  const name = String(title || '').trim() || `Conversation with ${toolName}`;
  const began = at || (items || []).find((i) => i?.at)?.at || null;
  const when = began ? fmt.time(began) : '';
  const lines = [`# ${name}`, ''];
  lines.push(`${toolName}${when ? ` · ${when}` : ''}`, '');
  const rows = rowsOf(items);
  let steps = [];
  const endSteps = () => {
    if (steps.length) lines.push(...steps, '');
    steps = [];
  };
  for (const row of rows) {
    if (row.kind === 'tool' || row.kind === 'thinking') {
      steps.push(stepLine(row));
      continue;
    }
    endSteps();
    const time = row.at ? ` · ${fmt.time(row.at)}` : '';
    if (row.kind === 'user') {
      lines.push(`**You**${time}`, '', messageMarkdown(row), '');
    } else if (row.kind === 'assistant') {
      lines.push(`**${toolName}**${time}`, '', messageMarkdown(row), '');
    } else if (row.kind === 'note') {
      lines.push(`_${String(row.text || '').trim()}_`, '');
    }
  }
  endSteps();
  return `${lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()}\n`;
}

/** A file name for the conversation: its title in plain letters, `conversation` when it has none. */
export function fileNameOf(title) {
  const plain = String(title || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${plain || 'conversation'}.md`;
}
